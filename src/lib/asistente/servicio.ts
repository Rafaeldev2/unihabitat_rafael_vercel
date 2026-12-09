/**
 * Servicio del asistente sobre Supabase (service role). No es una server
 * action: lo usan el webhook, las rutas de herramientas para agentes, el
 * simulador y las actions del admin. Cada entrada valida sus datos.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { getPublicAppOrigin } from "@/lib/app-public-url";
import { lunesSemanaUtc, puedeEnviarAviso } from "@/lib/aviso-comprador";
import {
  fichaPublicaOportunidad,
  formatearPrecio,
  nivelEncajeActivo,
  type ActivoCruce,
  type NivelCruce,
} from "@/lib/cruce-demanda";
import {
  fetchActivoParaCruce,
  insertarEnvios,
  listarEncajeActivo,
  listDemandasComprador,
} from "@/lib/cruce-demanda-run";
import { acuseMedia, destinoWhatsapp, etiquetaMedia, telefonoWhatsapp, telefonosEquivalentes } from "@/lib/whatsapp";
import { modoHumanoExpirado } from "@/lib/whatsapp-eventos";
import { puedeReintentarEntrante, siguienteMarcaReintento } from "./reintento-entrante";
import {
  anadirRespuestaAprendida,
  bloqueRespuestaAprendida,
  construirFicha,
  fold,
  type FichaActivoAsistente,
  type FilaActivoAsistente,
  type FilaCargaAsistente,
} from "./conocimiento";
import { decidirRespuesta, type AccionMotor, type ContextoConversacion, type EstadoConversacion, type PuertoMotor } from "./motor";
import { FueraDeVentanaError, fueraDeVentanaWhatsapp, modoEnvioPropuesta, proveedorPara, type ResultadoEnvio } from "./proveedor";
import { mensajeOportunidad, mensajeUpsell, motivoEncaje } from "./respuestas";

export type CanalAsistente = "whatsapp" | "simulador";
export type AutorMensaje = "comprador" | "asistente" | "gestor";

export interface MensajeAsistente {
  id: string;
  conversacionId: string | null;
  compradorId: string | null;
  telefono: string;
  direccion: "entrante" | "saliente";
  autor: AutorMensaje;
  canal: CanalAsistente;
  estado: string;
  cuerpo: string;
  assetId: string | null;
  createdAt: string;
  estadoEntrega: string | null;
}

export interface ConversacionResumen {
  id: string;
  telefono: string;
  compradorId: string | null;
  compradorNombre: string | null;
  modo: "bot" | "humano";
  tomadaPor: string | null;
  ultimoAssetId: string | null;
  etiquetas: string[];
  canal: CanalAsistente;
  ultimoMensaje: string | null;
  ultimoMensajeAt: string | null;
  sinResponder: boolean;
}

const ASSET_COLS = "id, referencia, public_slug, tip, pob, prov, sqm, precio, pub, descr";
const CARGA_COLS = "categoria, tipologia, deuda, proceso, hito_judicial, info_ocupantes, fase_interna";
const AUTOR_ASISTENTE = "Asistente WhatsApp";

function texto(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function telefonoNormal(raw: string): string {
  return destinoWhatsapp(raw) ?? raw.replace(/\D/g, "");
}

function origen(): string | null {
  try {
    return getPublicAppOrigin();
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/*  Activos                                                            */
/* ------------------------------------------------------------------ */

export async function cargarFicha(sb: SupabaseClient, assetId: string): Promise<FichaActivoAsistente | null> {
  const id = assetId.trim();
  if (!id) return null;
  const { data, error } = await sb.from("assets").select(ASSET_COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const [{ data: cargas, error: e2 }, { data: info, error: e3 }] = await Promise.all([
    sb.from("propiedades").select(CARGA_COLS).eq("inmueble_id", id),
    sb.from("asset_informacion_adicional").select("texto").eq("asset_id", id).maybeSingle(),
  ]);
  if (e2) throw new Error(e2.message);
  if (e3) throw new Error(e3.message);
  return construirFicha(
    data as FilaActivoAsistente,
    (cargas ?? []) as FilaCargaAsistente[],
    texto((info as { texto?: unknown } | null)?.texto),
    origen(),
  );
}

/** Candidatos a referencia en un texto libre: tokens con dígitos o slugs de enlace. */
export function candidatosReferencia(textoLibre: string): string[] {
  const out = new Set<string>();
  for (const m of textoLibre.matchAll(/\/portal\/(?:privado\/)?inmueble\/([A-Za-z0-9._~%-]+)/g)) {
    out.add(decodeURIComponent(m[1]));
  }
  for (const m of textoLibre.matchAll(/[A-Za-z0-9][A-Za-z0-9._/-]{3,}/g)) {
    const token = m[0].replace(/[.,;:)]+$/, "");
    if (/\d/.test(token) && !/^\d{1,3}([.,]\d{3})*([.,]\d+)?$/.test(token) && !/^\d+(k|K)?$/.test(token)) {
      out.add(token);
    }
  }
  return [...out].slice(0, 10);
}

export async function resolverActivoEnTexto(sb: SupabaseClient, textoLibre: string): Promise<FichaActivoAsistente | null> {
  const candidatos = candidatosReferencia(textoLibre);
  for (const c of candidatos) {
    const limpio = c.replace(/[%,()]/g, "");
    if (!limpio) continue;
    const { data, error } = await sb
      .from("assets")
      .select("id")
      .or(`id.ilike.${limpio},referencia.ilike.${limpio},public_slug.ilike.${limpio}`)
      .limit(1);
    if (error) throw new Error(error.message);
    const id = (data?.[0] as { id?: string } | undefined)?.id;
    if (id) return cargarFicha(sb, id);
  }
  return null;
}

/** Busca activos publicados por población, provincia o tipo citados en el texto. */
export async function buscarActivos(
  sb: SupabaseClient,
  filtros: { texto?: string; provincia?: string; poblacion?: string; categoria?: string; precioMax?: number | null },
  limite = 5,
): Promise<FichaActivoAsistente[]> {
  const { data, error } = await sb
    .from("assets")
    .select("id, pob, prov, tip, precio")
    .eq("pub", true)
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(5000);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Array<{ id: string; pob: string | null; prov: string | null; tip: string | null; precio: number | null }>;
  const t = fold(filtros.texto ?? "");
  const prov = fold(filtros.provincia ?? "");
  const pob = fold(filtros.poblacion ?? "");
  const cat = fold(filtros.categoria ?? "");
  const elegidos = filas.filter((row) => {
    const fp = fold(row.pob);
    const fv = fold(row.prov);
    const ft = fold(row.tip);
    if (prov && fv !== prov) return false;
    if (pob && fp !== pob) return false;
    if (cat && !ft.includes(cat)) return false;
    if (filtros.precioMax && row.precio && Number(row.precio) > filtros.precioMax) return false;
    if (t && !prov && !pob) {
      const mencion = (fp.length > 2 && t.includes(fp)) || (fv.length > 2 && t.includes(fv));
      if (!mencion) return false;
    }
    return true;
  });
  const fichas: FichaActivoAsistente[] = [];
  for (const row of elegidos.slice(0, Math.max(1, Math.min(limite, 10)))) {
    const f = await cargarFicha(sb, row.id);
    if (f) fichas.push(f);
  }
  return fichas;
}

/* ------------------------------------------------------------------ */
/*  Conversaciones y mensajes                                          */
/* ------------------------------------------------------------------ */

interface FilaConversacion {
  id: string;
  telefono: string;
  comprador_id: string | null;
  modo: string;
  ultimo_asset_id: string | null;
  etiquetas: string[] | null;
  contexto: Record<string, unknown> | null;
  tomada_por: string | null;
  ultimo_entrante_at: string | null;
  ultimo_mensaje_at: string | null;
}

async function compradorPorTelefono(
  sb: SupabaseClient,
  telefono: string,
): Promise<{ id: string; nombre: string } | null> {
  const { data, error } = await sb.from("compradores").select("id, nombre, apellidos, tel");
  if (error) throw new Error(error.message);
  const row = ((data ?? []) as Array<{ id: string; nombre: string | null; apellidos: string | null; tel: string | null }>)
    .find((r) => telefonosEquivalentes(r.tel, telefono));
  if (!row) return null;
  return { id: row.id, nombre: [row.nombre, row.apellidos].filter(Boolean).join(" ").trim() || row.id };
}

async function nombreComprador(sb: SupabaseClient, compradorId: string | null): Promise<string | null> {
  if (!compradorId) return null;
  const { data } = await sb.from("compradores").select("nombre, apellidos").eq("id", compradorId).maybeSingle();
  if (!data) return null;
  const d = data as { nombre?: string | null; apellidos?: string | null };
  return [d.nombre, d.apellidos].filter(Boolean).join(" ").trim() || null;
}

export function estadoDesdeFila(row: FilaConversacion, nombre: string | null): EstadoConversacion {
  return {
    id: row.id,
    telefono: row.telefono,
    compradorId: row.comprador_id,
    nombreComprador: nombre,
    modo: row.modo === "humano" ? "humano" : "bot",
    ultimoAssetId: row.ultimo_asset_id,
    etiquetas: row.etiquetas ?? [],
    contexto: (row.contexto ?? {}) as ContextoConversacion,
    ultimoEntranteAt: row.ultimo_entrante_at,
  };
}

export async function obtenerConversacion(
  sb: SupabaseClient,
  telefonoRaw: string,
  opciones: { canal?: CanalAsistente; compradorId?: string | null } = {},
): Promise<{ fila: FilaConversacion; estado: EstadoConversacion }> {
  const telefono = telefonoNormal(telefonoRaw);
  if (!telefono || telefono.length < 6) throw new Error("Teléfono no válido");
  const { data: existente, error } = await sb
    .from("asistente_conversaciones")
    .select("*")
    .eq("telefono", telefono)
    .maybeSingle();
  if (error) throw new Error(error.message);
  let fila = existente as FilaConversacion | null;
  if (!fila) {
    const comprador = opciones.compradorId
      ? { id: opciones.compradorId, nombre: (await nombreComprador(sb, opciones.compradorId)) ?? "" }
      : await compradorPorTelefono(sb, telefono);
    const { data, error: insErr } = await sb
      .from("asistente_conversaciones")
      .insert({
        telefono,
        comprador_id: comprador?.id ?? null,
        contexto: { canal: opciones.canal ?? "whatsapp" },
      })
      .select("*")
      .single();
    if (insErr) {
      if (insErr.code === "23505") return obtenerConversacion(sb, telefono, opciones);
      throw new Error(insErr.message);
    }
    fila = data as FilaConversacion;
  } else if (!fila.comprador_id) {
    const comprador = await compradorPorTelefono(sb, telefono);
    if (comprador) {
      await sb.from("asistente_conversaciones").update({ comprador_id: comprador.id }).eq("id", fila.id);
      fila = { ...fila, comprador_id: comprador.id };
    }
  }
  return { fila, estado: estadoDesdeFila(fila, await nombreComprador(sb, fila.comprador_id)) };
}

export async function conversacionPorId(sb: SupabaseClient, id: string): Promise<EstadoConversacion | null> {
  const { data, error } = await sb.from("asistente_conversaciones").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const fila = data as FilaConversacion;
  return estadoDesdeFila(fila, await nombreComprador(sb, fila.comprador_id));
}

function presentMensaje(row: Record<string, unknown>): MensajeAsistente {
  return {
    id: texto(row.id),
    conversacionId: texto(row.conversacion_id) || null,
    compradorId: texto(row.comprador_id) || null,
    telefono: texto(row.telefono),
    direccion: row.direccion === "saliente" ? "saliente" : "entrante",
    autor: (["comprador", "asistente", "gestor"].includes(texto(row.autor)) ? texto(row.autor) : "comprador") as AutorMensaje,
    canal: row.canal === "simulador" ? "simulador" : "whatsapp",
    estado: texto(row.estado) || "recibido",
    cuerpo: texto(row.cuerpo),
    assetId: texto(row.asset_id) || null,
    createdAt: texto(row.created_at),
    estadoEntrega: texto(row.estado_entrega) || null,
  };
}

export async function guardarMensaje(
  sb: SupabaseClient,
  input: {
    conversacion: EstadoConversacion;
    direccion: "entrante" | "saliente";
    autor: AutorMensaje;
    canal: CanalAsistente;
    estado: string;
    cuerpo: string;
    assetId?: string | null;
    wamid?: string | null;
    tipo?: string;
    raw?: unknown;
    meta?: Record<string, unknown> | null;
    mediaId?: string | null;
    nombrePerfil?: string | null;
    /** Timestamp de Meta (ISO). En entrantes pasa a ultimo_entrante_at. */
    ocurridoEn?: string | null;
  },
): Promise<MensajeAsistente | null> {
  const ahora = new Date().toISOString();
  const ocurrido = input.ocurridoEn || ahora;
  const meta = {
    ...(input.meta ?? {}),
    ...(input.mediaId ? { mediaId: input.mediaId } : {}),
    ...(input.nombrePerfil ? { nombrePerfil: input.nombrePerfil } : {}),
  };
  const { data, error } = await sb
    .from("whatsapp_mensajes")
    .insert({
      conversacion_id: input.conversacion.id,
      comprador_id: input.conversacion.compradorId,
      telefono: input.conversacion.telefono,
      wamid: input.wamid ?? null,
      direccion: input.direccion,
      autor: input.autor,
      canal: input.canal,
      estado: input.estado,
      tipo: input.tipo ?? "text",
      cuerpo: input.cuerpo,
      asset_id: input.assetId ?? null,
      raw: input.raw ?? null,
      meta: Object.keys(meta).length ? meta : null,
      media_id: input.mediaId ?? null,
      nombre_perfil: input.nombrePerfil ?? null,
      created_at: ocurrido,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") return null;
    throw new Error(error.message);
  }
  const cambios: Record<string, unknown> = { ultimo_mensaje_at: ocurrido, updated_at: ahora };
  if (input.direccion === "entrante") cambios.ultimo_entrante_at = ocurrido;
  await sb.from("asistente_conversaciones").update(cambios).eq("id", input.conversacion.id);
  return presentMensaje(data as Record<string, unknown>);
}

export async function leerMensajes(sb: SupabaseClient, conversacionId: string, limite = 200): Promise<MensajeAsistente[]> {
  const { data, error } = await sb
    .from("whatsapp_mensajes")
    .select("*")
    .eq("conversacion_id", conversacionId)
    .order("created_at", { ascending: true })
    .limit(limite);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map(presentMensaje);
}

function canalDe(estado: EstadoConversacion): CanalAsistente {
  return estado.contexto.canal === "simulador" ? "simulador" : "whatsapp";
}

/** Envía un texto por el proveedor del canal y lo guarda en el historial. */
export async function enviarYGuardar(
  sb: SupabaseClient,
  conv: EstadoConversacion,
  cuerpo: string,
  autor: "asistente" | "gestor",
  opciones: { assetId?: string | null; meta?: Record<string, unknown> } = {},
): Promise<{ mensaje: MensajeAsistente | null; envio: ResultadoEnvio }> {
  const canal = canalDe(conv);
  const envio = await proveedorPara(canal).enviarTexto(conv.telefono, cuerpo);
  const mensaje = await guardarMensaje(sb, {
    conversacion: conv,
    direccion: "saliente",
    autor,
    canal,
    estado: envio.estado,
    cuerpo,
    assetId: opciones.assetId ?? null,
    wamid: envio.wamid,
    meta: { ...(opciones.meta ?? {}), envio: { modo: envio.modo, detalle: envio.detalle } },
  });
  if (canal === "whatsapp" && envio.estado !== "error") {
    await marcarConversacionLeida(sb, conv);
  }
  return { mensaje, envio };
}

/** Avisa a Meta de que el último entrante ya está leído. No rompe el envío si falla. */
export async function marcarConversacionLeida(sb: SupabaseClient, conv: EstadoConversacion): Promise<void> {
  try {
    const { data, error } = await sb
      .from("whatsapp_mensajes")
      .select("wamid")
      .eq("conversacion_id", conv.id)
      .eq("direccion", "entrante")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      console.error("[whatsapp] no se pudo leer el último entrante:", error.message);
      return;
    }
    const wamid = texto((data as { wamid?: unknown } | null)?.wamid);
    if (!wamid) return;
    await proveedorPara("whatsapp").marcarLeido(wamid);
  } catch (err) {
    console.error("[whatsapp] no se pudo marcar como leído:", err instanceof Error ? err.message : err);
  }
}

/* ------------------------------------------------------------------ */
/*  Avisos al gestor, preguntas y ofertas                              */
/* ------------------------------------------------------------------ */

async function idsAdmins(sb: SupabaseClient): Promise<string[]> {
  try {
    const { data, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (error) return [];
    return (data?.users ?? [])
      .filter((u) => (u.user_metadata?.role as string | undefined) === "admin")
      .map((u) => u.id);
  } catch {
    return [];
  }
}

/** Notificación interna (campana del admin). No envía email. */
export async function notificarAdmins(sb: SupabaseClient, tipo: string, mensaje: string, referenciaId: string | null): Promise<void> {
  const admins = await idsAdmins(sb);
  if (!admins.length) return;
  await sb.from("notificaciones").insert(admins.map((userId) => ({
    user_id: userId,
    tipo,
    mensaje: mensaje.slice(0, 500),
    referencia_id: referenciaId,
  })));
}

export async function escalarPregunta(
  sb: SupabaseClient,
  input: { conversacion: EstadoConversacion | null; telefono?: string | null; assetId: string | null; pregunta: string },
): Promise<{ id: string }> {
  const pregunta = input.pregunta.trim().slice(0, 2000);
  if (!pregunta) throw new Error("Pregunta vacía");
  const { data, error } = await sb
    .from("asistente_preguntas")
    .insert({
      conversacion_id: input.conversacion?.id ?? null,
      comprador_id: input.conversacion?.compradorId ?? null,
      telefono: input.conversacion?.telefono ?? input.telefono ?? null,
      asset_id: input.assetId,
      pregunta,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const quien = input.conversacion?.nombreComprador ?? input.conversacion?.telefono ?? "Un comprador";
  await notificarAdmins(
    sb,
    "asistente_pregunta",
    `${quien} pregunta por WhatsApp${input.assetId ? ` (activo ${input.assetId})` : ""}: ${pregunta}`,
    texto((data as { id: string }).id),
  );
  return { id: texto((data as { id: string }).id) };
}

export async function crearOfertaDesdeChat(
  sb: SupabaseClient,
  input: { compradorId: string; assetId: string; importe: number; comentario?: string | null; origen?: string },
): Promise<{ ok: true; ofertaId: string } | { ok: false; error: string }> {
  if (!Number.isFinite(input.importe) || input.importe <= 0) return { ok: false, error: "Importe no válido" };
  const { data: previa, error: e1 } = await sb
    .from("ofertas")
    .select("id, propuesta_euros")
    .eq("comprador_id", input.compradorId)
    .eq("asset_id", input.assetId)
    .maybeSingle();
  if (e1) return { ok: false, error: e1.message };
  if (previa) {
    return { ok: false, error: `ya tienes una oferta registrada por este activo (${formatearPrecio(Number((previa as { propuesta_euros: number }).propuesta_euros))})` };
  }
  const comentarios = (input.comentario?.trim() || `Oferta recibida por WhatsApp (${input.origen ?? "asistente"}).`).slice(0, 2000);
  const { data, error } = await sb
    .from("ofertas")
    .insert({
      comprador_id: input.compradorId,
      asset_id: input.assetId,
      propuesta_euros: input.importe,
      comentarios,
      comentarios_author: AUTOR_ASISTENTE,
      comentarios_author_role: "cliente",
      estado: "realizada",
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  const ofertaId = texto((data as { id: string }).id);
  await sb.from("oferta_historial").insert({
    oferta_id: ofertaId,
    estado_desde: null,
    estado_hasta: "realizada",
    importe_anterior: null,
    importe_nuevo: input.importe,
    nota: "Recibida por el asistente de WhatsApp",
    author: AUTOR_ASISTENTE,
    author_role: "cliente",
  });
  const nombre = (await nombreComprador(sb, input.compradorId)) ?? input.compradorId;
  await notificarAdmins(
    sb,
    "oferta",
    `Nueva oferta por WhatsApp: ${nombre} ofrece ${formatearPrecio(input.importe)} por ${input.assetId}`,
    ofertaId,
  );
  return { ok: true, ofertaId };
}

async function marcarInteres(sb: SupabaseClient, compradorId: string, assetId: string): Promise<void> {
  await sb
    .from("comprador_oportunidades")
    .update({ estado: "interesado", updated_at: new Date().toISOString() })
    .eq("comprador_id", compradorId)
    .eq("asset_id", assetId)
    .in("estado", ["ofrecida", "vista"]);
}

export function puertoSupabase(sb: SupabaseClient): PuertoMotor {
  return {
    resolverActivo: (t) => resolverActivoEnTexto(sb, t),
    fichaActivo: (id) => cargarFicha(sb, id),
    buscarActivos: (t, limite) => buscarActivos(sb, { texto: t }, limite),
    escalarPregunta: ({ conversacion, assetId, pregunta }) => escalarPregunta(sb, { conversacion, assetId, pregunta }),
    crearOferta: ({ conversacion, assetId, importe, textoOriginal }) => {
      if (!conversacion.compradorId) return Promise.resolve({ ok: false as const, error: "contacto sin ficha de comprador" });
      return crearOfertaDesdeChat(sb, {
        compradorId: conversacion.compradorId,
        assetId,
        importe,
        comentario: `Oferta recibida por WhatsApp. Confirmación del comprador: «${textoOriginal.trim().slice(0, 200)}»`,
      });
    },
    marcarInteres: ({ compradorId, assetId }) => marcarInteres(sb, compradorId, assetId),
    crearSolicitudVisita: async ({ conversacion, assetId, disponibilidad }) => {
      return crearSolicitudVisita(sb, {
        conversacionId: conversacion.id,
        compradorId: conversacion.compradorId ?? undefined,
        assetId,
        disponibilidad,
      });
    },
    buscarConocimiento: async (clave) => {
      const { buscarConocimiento, obtenerConocimientoFallback } = await import("./conocimiento-base");
      const entrada = await buscarConocimiento(sb, clave);
      if (entrada) return { titulo: entrada.titulo, contenido: entrada.contenido };
      return obtenerConocimientoFallback(clave);
    },
  };
}

/* ------------------------------------------------------------------ */
/*  Pipeline de mensaje entrante                                       */
/* ------------------------------------------------------------------ */

export type MotorAsistente = "reglas" | "llm" | "grok" | "externo";

export function motorConfigurado(env: Record<string, string | undefined> = process.env): MotorAsistente {
  const v = (env.ASISTENTE_MOTOR ?? "").trim().toLowerCase();
  if (v === "externo") return "externo";
  if (v === "grok" && (env.XAI_API_KEY ?? "").trim()) return "grok";
  if (v === "llm" && (env.ANTHROPIC_API_KEY ?? "").trim()) return "llm";
  if (!v && (env.XAI_API_KEY ?? "").trim()) return "grok";
  if (!v && (env.ANTHROPIC_API_KEY ?? "").trim()) return "llm";
  return "reglas";
}

export interface ResultadoEntrante {
  conversacionId: string;
  duplicado: boolean;
  modo: "bot" | "humano";
  motor: MotorAsistente;
  respuesta: string | null;
  acciones: AccionMotor[];
  envio: ResultadoEnvio | null;
  /** El entrante quedó guardado y el procesamiento falló: hay que reintentarlo. */
  pendienteReintento: boolean;
}

export interface OpcionesEntrante {
  canal: CanalAsistente;
  wamid?: string | null;
  tipo?: string;
  raw?: unknown;
  mediaId?: string | null;
  ocurridoEn?: string | null;
  nombrePerfil?: string | null;
  /** Foto, audio, ubicación…: acuse y escalado, sin pasar el marcador al LLM. */
  requiereGestor?: boolean;
  compradorId?: string | null;
  /** Motor alternativo (LLM). Si falla, se usa el de reglas. */
  decidir?: (conv: EstadoConversacion, textoEntrante: string, puerto: PuertoMotor) => ReturnType<typeof decidirRespuesta>;
  /** Aviso a un agente externo (modo `externo`). */
  avisarAgente?: (evento: Record<string, unknown>) => Promise<void>;
  motor?: MotorAsistente;
}

export async function procesarEntrante(
  sb: SupabaseClient,
  telefono: string,
  cuerpo: string,
  opciones: OpcionesEntrante,
): Promise<ResultadoEntrante> {
  const { estado } = await obtenerConversacion(sb, telefono, { canal: opciones.canal, compradorId: opciones.compradorId });
  let conv = await liberarHumanoExpirado(sb, estado);
  if (conv.contexto.canal !== opciones.canal || (opciones.nombrePerfil && conv.contexto.nombrePerfil !== opciones.nombrePerfil)) {
    conv = {
      ...conv,
      contexto: {
        ...conv.contexto,
        canal: opciones.canal,
        ...(opciones.nombrePerfil ? { nombrePerfil: opciones.nombrePerfil } : {}),
      },
    };
    await sb.from("asistente_conversaciones").update({ contexto: conv.contexto }).eq("id", conv.id);
  }
  const entrante = await guardarMensaje(sb, {
    conversacion: conv,
    direccion: "entrante",
    autor: "comprador",
    canal: opciones.canal,
    estado: "recibido",
    cuerpo,
    wamid: opciones.wamid ?? null,
    tipo: opciones.tipo,
    raw: opciones.raw,
    mediaId: opciones.mediaId,
    nombrePerfil: opciones.nombrePerfil,
    ocurridoEn: opciones.ocurridoEn,
  });
  const motor = opciones.motor ?? motorConfigurado();
  let mensajeId = entrante?.id ?? null;
  let createdAt = entrante?.createdAt ?? null;
  let reintento = false;
  if (!mensajeId && opciones.wamid) {
    const previo = await filaPorWamid(sb, opciones.wamid);
    if (previo && puedeReintentarEntrante(previo.estado, previo.meta)) {
      mensajeId = previo.id;
      createdAt = previo.createdAt;
      reintento = true;
    }
  }
  const base: ResultadoEntrante = {
    conversacionId: conv.id,
    duplicado: !reintento && entrante == null,
    modo: conv.modo,
    motor,
    respuesta: null,
    acciones: [],
    envio: null,
    pendienteReintento: false,
  };
  if (!mensajeId || !createdAt) return base;

  try {
    if (reintento && await haySalientePosterior(sb, conv.id, createdAt)) {
      await sb.from("whatsapp_mensajes").update({ estado: "recibido" }).eq("id", mensajeId);
      return { ...base, duplicado: true };
    }
    const resultado = await continuarEntrante(sb, conv, cuerpo, opciones, motor, mensajeId);
    if (reintento) {
      await sb.from("whatsapp_mensajes").update({ estado: "recibido" }).eq("id", mensajeId);
    }
    return { ...base, ...resultado, duplicado: false };
  } catch (err) {
    const pendienteReintento = await marcarFalloProceso(sb, mensajeId, err);
    return { ...base, duplicado: false, pendienteReintento };
  }
}

async function continuarEntrante(
  sb: SupabaseClient,
  conv: EstadoConversacion,
  cuerpo: string,
  opciones: OpcionesEntrante,
  motor: MotorAsistente,
  mensajeId: string,
): Promise<Pick<ResultadoEntrante, "modo" | "respuesta" | "acciones" | "envio">> {
  if (conv.modo === "humano") {
    await notificarAdmins(sb, "asistente_mensaje", `${conv.nombreComprador ?? conv.telefono} escribió (modo gestor): ${cuerpo}`, conv.id);
    return { modo: conv.modo, respuesta: null, acciones: [], envio: null };
  }
  if (opciones.requiereGestor) {
    const tipo = opciones.tipo ?? "desconocido";
    const acuse = acuseMedia(tipo);
    const pregunta = `El comprador envió ${etiquetaMedia(tipo).toLowerCase()} por WhatsApp${opciones.mediaId ? ` (media ${opciones.mediaId})` : ""}${cuerpo ? `: ${cuerpo}` : ""}`;
    const escalada = await escalarPregunta(sb, { conversacion: conv, assetId: conv.ultimoAssetId, pregunta });
    const res = await enviarYGuardar(sb, conv, acuse, "asistente", {
      meta: { intencion: "media", tipo, mediaId: opciones.mediaId ?? null },
    });
    return {
      modo: conv.modo,
      respuesta: acuse,
      acciones: [{ tipo: "pregunta_escalada", preguntaId: escalada.id, assetId: conv.ultimoAssetId }, { tipo: "aviso_gestor", motivo: "media" }],
      envio: res.envio,
    };
  }
  if (motor === "externo") {
    if (opciones.avisarAgente) {
      await opciones.avisarAgente({
        tipo: "mensaje_entrante",
        conversacion_id: conv.id,
        telefono: conv.telefono,
        comprador_id: conv.compradorId,
        comprador_nombre: conv.nombreComprador,
        ultimo_asset_id: conv.ultimoAssetId,
        texto: cuerpo,
        mensaje_id: mensajeId,
      }).catch((err) => console.error("[asistente] aviso agente:", err instanceof Error ? err.message : err));
    }
    return { modo: conv.modo, respuesta: null, acciones: [], envio: null };
  }

  const puerto = puertoSupabase(sb);
  let decision;
  try {
    decision = opciones.decidir ? await opciones.decidir(conv, cuerpo, puerto) : await decidirRespuesta(conv, cuerpo, puerto);
  } catch (err) {
    console.error("[asistente] motor alternativo falló, uso reglas:", err instanceof Error ? err.message : err);
    decision = await decidirRespuesta(conv, cuerpo, puerto);
  }

  const contexto = { ...decision.contexto, canal: opciones.canal, nombrePerfil: conv.contexto.nombrePerfil ?? decision.contexto.nombrePerfil };
  await sb
    .from("asistente_conversaciones")
    .update({
      ultimo_asset_id: decision.assetId,
      etiquetas: decision.etiquetas,
      contexto,
      updated_at: new Date().toISOString(),
    })
    .eq("id", conv.id);
  const actualizada = { ...conv, ultimoAssetId: decision.assetId, etiquetas: decision.etiquetas, contexto };

  let envio: ResultadoEnvio | null = null;
  if (decision.respuesta) {
    const res = await enviarYGuardar(sb, actualizada, decision.respuesta, "asistente", {
      assetId: decision.assetId,
      meta: { intencion: decision.intencion, acciones: decision.acciones, motor },
    });
    envio = res.envio;
  }
  return { modo: conv.modo, respuesta: decision.respuesta, acciones: decision.acciones, envio };
}

async function liberarHumanoExpirado(sb: SupabaseClient, conv: EstadoConversacion): Promise<EstadoConversacion> {
  const humanoHasta = typeof conv.contexto.humanoHasta === "string" ? conv.contexto.humanoHasta : null;
  if (!modoHumanoExpirado({
    modo: conv.modo,
    humanoAutomatico: conv.contexto.humanoAutomatico === true,
    humanoHasta,
    ahora: new Date(),
  })) return conv;
  const contexto = { ...conv.contexto, humanoAutomatico: false, humanoHasta: null };
  const { error } = await sb.from("asistente_conversaciones").update({
    modo: "bot",
    tomada_por: null,
    contexto,
    updated_at: new Date().toISOString(),
  }).eq("id", conv.id);
  if (error) throw new Error(error.message);
  return { ...conv, modo: "bot", contexto };
}

async function filaPorWamid(
  sb: SupabaseClient,
  wamid: string,
): Promise<{ id: string; estado: string; meta: unknown; createdAt: string } | null> {
  const { data, error } = await sb.from("whatsapp_mensajes").select("id, estado, meta, created_at").eq("wamid", wamid).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = data as { id: string; estado: string; meta: unknown; created_at: string };
  return { id: row.id, estado: row.estado, meta: row.meta, createdAt: row.created_at };
}

async function haySalientePosterior(sb: SupabaseClient, conversacionId: string, desde: string): Promise<boolean> {
  const { data, error } = await sb
    .from("whatsapp_mensajes")
    .select("id")
    .eq("conversacion_id", conversacionId)
    .eq("direccion", "saliente")
    .gt("created_at", desde)
    .limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown[]).length > 0;
}

async function marcarFalloProceso(sb: SupabaseClient, id: string, err: unknown): Promise<boolean> {
  const message = err instanceof Error ? err.message : String(err);
  const { data } = await sb.from("whatsapp_mensajes").select("meta").eq("id", id).maybeSingle();
  const marca = siguienteMarcaReintento((data as { meta?: unknown } | null)?.meta, message);
  const { error } = await sb.from("whatsapp_mensajes").update({ estado: marca.estado, meta: marca.meta }).eq("id", id);
  if (error) console.error("[whatsapp] no se pudo marcar el reintento:", error.message);
  console.error("[whatsapp] procesamiento del entrante:", message);
  return marca.estado === "pendiente_reintento";
}

/* ------------------------------------------------------------------ */
/*  Control humano                                                     */
/* ------------------------------------------------------------------ */

export async function cambiarModo(sb: SupabaseClient, conversacionId: string, modo: "bot" | "humano", gestor: string): Promise<void> {
  const { data: actual, error: lectura } = await sb.from("asistente_conversaciones").select("contexto").eq("id", conversacionId).maybeSingle();
  if (lectura) throw new Error(lectura.message);
  const previo = ((actual as { contexto?: Record<string, unknown> } | null)?.contexto ?? {});
  const { data, error } = await sb
    .from("asistente_conversaciones")
    .update({
      modo,
      tomada_por: modo === "humano" ? gestor : null,
      contexto: { ...previo, humanoAutomatico: false, humanoHasta: null },
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversacionId)
    .select("id, modo")
    .single();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Conversación no encontrada");
  if ((data as { modo: string }).modo !== modo) {
    throw new Error(`No se pudo cambiar el modo a ${modo}`);
  }
}

export async function enviarComoGestor(
  sb: SupabaseClient,
  conversacionId: string,
  cuerpo: string,
  gestor: string,
  opciones: { detectarDatos?: boolean } = {},
) {
  const t = cuerpo.trim();
  if (!t) throw new Error("Mensaje vacío");
  const conv = await conversacionPorId(sb, conversacionId);
  if (!conv) throw new Error("Conversación no encontrada");
  if (fueraDeVentanaWhatsapp(conv.ultimoEntranteAt, canalDe(conv))) throw new FueraDeVentanaError();
  const resultado = await enviarYGuardar(sb, conv, t.slice(0, 4000), "gestor", { meta: { gestor } });

  if (opciones.detectarDatos !== false && conv.ultimoAssetId) {
    const { detectarDatosEnMensaje, tieneConfidencia } = await import("./detectar-datos");
    const deteccion = detectarDatosEnMensaje(t);
    if (deteccion.datos.length && tieneConfidencia(deteccion.datos, "media")) {
      await crearPropuestaActualizacion(sb, {
        conversacionId,
        assetId: conv.ultimoAssetId,
        gestor,
        datosDetectados: deteccion.datos,
        textoOriginal: t,
        textoParaFicha: deteccion.textoParaInformacionAdicional,
      }).catch((err) => {
        console.error("[asistente] no se pudo crear propuesta de actualización:", err instanceof Error ? err.message : err);
      });
    }
  }

  return resultado;
}

/* ------------------------------------------------------------------ */
/*  Preguntas pendientes                                               */
/* ------------------------------------------------------------------ */

export interface PreguntaAsistente {
  id: string;
  conversacionId: string | null;
  compradorId: string | null;
  compradorNombre: string | null;
  telefono: string | null;
  assetId: string | null;
  pregunta: string;
  respuesta: string | null;
  estado: string;
  respondidaPor: string | null;
  createdAt: string;
}

export async function listarPreguntas(sb: SupabaseClient, estado: "pendiente" | "todas" = "pendiente"): Promise<PreguntaAsistente[]> {
  let q = sb.from("asistente_preguntas").select("*").order("created_at", { ascending: false }).limit(100);
  if (estado === "pendiente") q = q.eq("estado", "pendiente");
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Record<string, unknown>[];
  const nombres = new Map<string, string>();
  for (const id of new Set(filas.map((f) => texto(f.comprador_id)).filter(Boolean))) {
    nombres.set(id, (await nombreComprador(sb, id)) ?? id);
  }
  return filas.map((f) => ({
    id: texto(f.id),
    conversacionId: texto(f.conversacion_id) || null,
    compradorId: texto(f.comprador_id) || null,
    compradorNombre: nombres.get(texto(f.comprador_id)) ?? null,
    telefono: texto(f.telefono) || null,
    assetId: texto(f.asset_id) || null,
    pregunta: texto(f.pregunta),
    respuesta: texto(f.respuesta) || null,
    estado: texto(f.estado),
    respondidaPor: texto(f.respondida_por) || null,
    createdAt: texto(f.created_at),
  }));
}

/**
 * El gestor contesta: la respuesta se guarda en Información Adicional del
 * activo (bloque P/R que el asistente reutiliza) y se envía al comprador.
 */
export async function responderPregunta(
  sb: SupabaseClient,
  input: { preguntaId: string; respuesta: string; gestor: string; gestorUserId?: string | null; guardarEnFicha?: boolean; enviar?: boolean },
): Promise<{ guardadaEnFicha: boolean; enviada: boolean }> {
  const respuesta = input.respuesta.trim();
  if (!respuesta) throw new Error("La respuesta está vacía");
  const { data, error } = await sb.from("asistente_preguntas").select("*").eq("id", input.preguntaId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Pregunta no encontrada");
  const p = data as Record<string, unknown>;
  if (p.estado !== "pendiente") throw new Error("La pregunta ya está cerrada");
  const assetId = texto(p.asset_id) || null;
  const convId = texto(p.conversacion_id);
  const conv = convId ? await conversacionPorId(sb, convId) : null;
  if (conv && input.enviar !== false && fueraDeVentanaWhatsapp(conv.ultimoEntranteAt, canalDe(conv))) {
    throw new FueraDeVentanaError();
  }

  let guardadaEnFicha = false;
  if (assetId && input.guardarEnFicha !== false) {
    const { data: info, error: infoErr } = await sb
      .from("asset_informacion_adicional")
      .select("texto")
      .eq("asset_id", assetId)
      .maybeSingle();
    if (infoErr) throw new Error(infoErr.message);
    const actual = texto((info as { texto?: unknown } | null)?.texto);
    const nuevo = anadirRespuestaAprendida(
      actual,
      bloqueRespuestaAprendida({ pregunta: texto(p.pregunta), respuesta, autor: input.gestor, fecha: new Date() }),
    );
    const { error: upErr } = await sb.from("asset_informacion_adicional").upsert(
      {
        asset_id: assetId,
        texto: nuevo,
        updated_at: new Date().toISOString(),
        updated_by: input.gestorUserId ?? null,
        updated_by_name: input.gestor,
        updated_by_role: "admin",
      },
      { onConflict: "asset_id" },
    );
    if (upErr) throw new Error(upErr.message);
    guardadaEnFicha = true;
  }

  let enviada = false;
  if (conv && input.enviar !== false) {
    await enviarYGuardar(sb, conv, respuesta, "gestor", { assetId, meta: { preguntaId: input.preguntaId, gestor: input.gestor } });
    enviada = true;
  }

  const { error: e2 } = await sb
    .from("asistente_preguntas")
    .update({ estado: "respondida", respuesta, respondida_por: input.gestor, respondida_at: new Date().toISOString() })
    .eq("id", input.preguntaId);
  if (e2) throw new Error(e2.message);
  return { guardadaEnFicha, enviada };
}

export async function descartarPregunta(sb: SupabaseClient, preguntaId: string, gestor: string): Promise<void> {
  const { error } = await sb
    .from("asistente_preguntas")
    .update({ estado: "descartada", respondida_por: gestor, respondida_at: new Date().toISOString() })
    .eq("id", preguntaId)
    .eq("estado", "pendiente");
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------------------------ */
/*  Propuestas proactivas (oportunidad / upsell) con aprobación        */
/* ------------------------------------------------------------------ */

export interface PropuestaAsistente {
  id: string;
  compradorId: string;
  compradorNombre: string;
  assetId: string;
  tipo: "oportunidad" | "upsell";
  nivel: string | null;
  motivo: string;
  mensaje: string;
  estado: string;
  creadaPor: string | null;
  revisadaPor: string | null;
  createdAt: string;
}

async function compradorContacto(sb: SupabaseClient, compradorId: string) {
  const { data, error } = await sb
    .from("compradores")
    .select("id, nombre, apellidos, tel, acepta_whatsapp")
    .eq("id", compradorId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const d = data as { id: string; nombre: string | null; apellidos: string | null; tel: string | null; acepta_whatsapp: boolean | null };
  return {
    id: d.id,
    nombre: [d.nombre, d.apellidos].filter(Boolean).join(" ").trim(),
    tel: d.tel ?? "",
    aceptaWhatsapp: d.acepta_whatsapp === true,
  };
}

export interface ResultadoPropuestas {
  creadas: number;
  omitidas: Array<{ compradorId: string; motivo: string }>;
  propuestas: Array<{ compradorId: string; assetId: string; tipo: string }>;
}

async function insertarPropuesta(
  sb: SupabaseClient,
  row: { comprador_id: string; asset_id: string; tipo: "oportunidad" | "upsell"; nivel: string | null; motivo: string; mensaje: string; creada_por: string },
): Promise<boolean> {
  const { error } = await sb.from("asistente_propuestas").insert(row);
  if (error) {
    if (error.code === "23505") return false;
    throw new Error(error.message);
  }
  return true;
}

/**
 * Cruce inverso: un activo nuevo contra todas las demandas activas.
 * Crea propuestas pendientes de aprobación (no envía nada).
 */
export async function proponerOportunidades(sb: SupabaseClient, assetId: string, creadaPor: string): Promise<ResultadoPropuestas> {
  const activo: ActivoCruce | null = await fetchActivoParaCruce(sb, assetId);
  if (!activo) throw new Error("Activo no encontrado");
  if (!activo.publicado) throw new Error("El activo no está publicado");
  const ficha = await cargarFicha(sb, assetId);
  if (!ficha) throw new Error("Activo no encontrado");
  const encajes = await listarEncajeActivo(sb, activo);
  const out: ResultadoPropuestas = { creadas: 0, omitidas: [], propuestas: [] };
  for (const encaje of encajes) {
    const comprador = await compradorContacto(sb, encaje.compradorId);
    if (!comprador) continue;
    if (!comprador.aceptaWhatsapp) {
      out.omitidas.push({ compradorId: comprador.id, motivo: "no acepta WhatsApp" });
      continue;
    }
    if (!telefonoWhatsapp(comprador.tel)) {
      out.omitidas.push({ compradorId: comprador.id, motivo: "sin teléfono válido" });
      continue;
    }
    const demandas = (await listDemandasComprador(sb, comprador.id)).filter((d) => d.estado !== "archivada");
    const demanda = demandas.find((d) => nivelEncajeActivo(d, activo) === encaje.nivel) ?? demandas[0];
    const motivo = demanda ? motivoEncaje(ficha, demanda, encaje.nivel) : "encaja con tu búsqueda";
    const ok = await insertarPropuesta(sb, {
      comprador_id: comprador.id,
      asset_id: assetId,
      tipo: "oportunidad",
      nivel: encaje.nivel,
      motivo,
      mensaje: mensajeOportunidad(comprador.nombre, ficha, motivo),
      creada_por: creadaPor,
    });
    if (ok) {
      out.creadas += 1;
      out.propuestas.push({ compradorId: comprador.id, assetId, tipo: "oportunidad" });
    } else {
      out.omitidas.push({ compradorId: comprador.id, motivo: "ya propuesto antes" });
    }
  }
  return out;
}

/**
 * Upsell: compradores que preguntaron por un activo ocupado reciben una
 * propuesta de NPL o cesión de remate en la misma provincia.
 */
export async function proponerUpsell(sb: SupabaseClient, creadaPor: string, limitePorComprador = 1): Promise<ResultadoPropuestas> {
  const { data, error } = await sb
    .from("asistente_conversaciones")
    .select("id, comprador_id, ultimo_asset_id, etiquetas, contexto")
    .contains("etiquetas", ["interes_ocupado"])
    .not("comprador_id", "is", null);
  if (error) throw new Error(error.message);
  const out: ResultadoPropuestas = { creadas: 0, omitidas: [], propuestas: [] };
  const { data: pubs, error: e2 } = await sb.from("assets").select("id, prov").eq("pub", true).limit(5000);
  if (e2) throw new Error(e2.message);
  const publicados = (pubs ?? []) as Array<{ id: string; prov: string | null }>;
  for (const conv of (data ?? []) as Array<{ comprador_id: string; ultimo_asset_id: string | null; contexto: Record<string, unknown> | null }>) {
    const comprador = await compradorContacto(sb, conv.comprador_id);
    if (!comprador) continue;
    if (!comprador.aceptaWhatsapp || !telefonoWhatsapp(comprador.tel)) {
      out.omitidas.push({ compradorId: comprador.id, motivo: "sin consentimiento o teléfono" });
      continue;
    }
    const origenId = texto(conv.contexto?.activoOcupadoId) || conv.ultimo_asset_id;
    const origenFicha = origenId ? await cargarFicha(sb, origenId) : null;
    const provincia = fold(origenFicha?.provincia ?? "");
    let creadas = 0;
    for (const row of publicados) {
      if (creadas >= limitePorComprador) break;
      if (row.id === origenId) continue;
      if (provincia && fold(row.prov) !== provincia) continue;
      const ficha = await cargarFicha(sb, row.id);
      if (!ficha || ficha.modalidad === "venta") continue;
      const motivo = `preguntó por un activo ocupado${origenFicha ? ` (${origenFicha.referencia})` : ""}; alternativa ${ficha.modalidad === "npl" ? "NPL" : "cesión de remate"} en ${ficha.provincia || "la zona"}`;
      const ok = await insertarPropuesta(sb, {
        comprador_id: comprador.id,
        asset_id: ficha.id,
        tipo: "upsell",
        nivel: ficha.provincia ? "provincia" : "sin_categoria",
        motivo,
        mensaje: mensajeUpsell(comprador.nombre, ficha, origenFicha),
        creada_por: creadaPor,
      });
      if (ok) {
        creadas += 1;
        out.creadas += 1;
        out.propuestas.push({ compradorId: comprador.id, assetId: ficha.id, tipo: "upsell" });
      }
    }
    if (!creadas) out.omitidas.push({ compradorId: comprador.id, motivo: "sin NPL/CDR nuevo en su zona" });
  }
  return out;
}

export async function listarPropuestas(sb: SupabaseClient, estado: "pendiente" | "todas" = "pendiente"): Promise<PropuestaAsistente[]> {
  let q = sb.from("asistente_propuestas").select("*").order("created_at", { ascending: false }).limit(100);
  if (estado === "pendiente") q = q.eq("estado", "pendiente");
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Record<string, unknown>[];
  const nombres = new Map<string, string>();
  for (const id of new Set(filas.map((f) => texto(f.comprador_id)))) {
    nombres.set(id, (await nombreComprador(sb, id)) ?? id);
  }
  return filas.map((f) => ({
    id: texto(f.id),
    compradorId: texto(f.comprador_id),
    compradorNombre: nombres.get(texto(f.comprador_id)) ?? texto(f.comprador_id),
    assetId: texto(f.asset_id),
    tipo: f.tipo === "upsell" ? "upsell" : "oportunidad",
    nivel: texto(f.nivel) || null,
    motivo: texto(f.motivo),
    mensaje: texto(f.mensaje),
    estado: texto(f.estado),
    creadaPor: texto(f.creada_por) || null,
    revisadaPor: texto(f.revisada_por) || null,
    createdAt: texto(f.created_at),
  }));
}

function canalProactivoPorDefecto(env: Record<string, string | undefined> = process.env): CanalAsistente {
  const v = (env.ASISTENTE_CANAL_PROACTIVO ?? "").trim().toLowerCase();
  if (v === "whatsapp" || v === "simulador") return v;
  const real = (env.WHATSAPP_PHONE_NUMBER_ID ?? "").trim() && (env.WHATSAPP_DRY_RUN ?? "").trim().toLowerCase() === "false";
  return real ? "whatsapp" : "simulador";
}

/**
 * El gestor aprueba: respeta consentimiento y el cupo de 2 avisos por
 * semana, envía (texto dentro de la ventana de 24 h, plantilla fuera) y
 * deja rastro en oportunidades, envíos y avisos.
 */
export async function aprobarPropuesta(
  sb: SupabaseClient,
  input: { propuestaId: string; gestor: string; mensajeEditado?: string | null },
): Promise<{ estado: "enviada" | "error"; envio: ResultadoEnvio | null; detalle: string | null }> {
  const { data, error } = await sb.from("asistente_propuestas").select("*").eq("id", input.propuestaId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Propuesta no encontrada");
  const p = data as Record<string, unknown>;
  if (p.estado !== "pendiente") throw new Error("La propuesta ya fue revisada");
  const compradorId = texto(p.comprador_id);
  const assetId = texto(p.asset_id);
  const comprador = await compradorContacto(sb, compradorId);
  if (!comprador) throw new Error("Comprador no encontrado");
  if (!comprador.aceptaWhatsapp) throw new Error("El comprador no acepta WhatsApp");
  const tel = telefonoWhatsapp(comprador.tel);
  if (!tel) throw new Error("El comprador no tiene un teléfono válido");

  const semana = lunesSemanaUtc(new Date());
  const { count } = await sb
    .from("comprador_avisos")
    .select("id", { count: "exact", head: true })
    .eq("comprador_id", compradorId)
    .eq("semana", semana);
  if (!puedeEnviarAviso(count ?? 0)) throw new Error("Este comprador ya tiene 2 avisos esta semana");

  const { estado: convBase } = await obtenerConversacion(sb, tel, { canal: canalProactivoPorDefecto(), compradorId });
  const conv: EstadoConversacion = convBase.contexto.canal ? convBase : { ...convBase, contexto: { ...convBase.contexto, canal: canalProactivoPorDefecto() } };
  const mensaje = (input.mensajeEditado?.trim() || texto(p.mensaje)).slice(0, 4000);
  const canal = canalDe(conv);
  const proveedor = proveedorPara(canal);
  const ficha = await cargarFicha(sb, assetId);
  const modoEnvio = modoEnvioPropuesta({ canal, ultimoEntrante: conv.ultimoEntranteAt, tieneFicha: Boolean(ficha) });
  if (modoEnvio === "fuera_ventana") throw new FueraDeVentanaError();
  const envio = modoEnvio === "texto" || !ficha
    ? await proveedor.enviarTexto(tel, mensaje)
    : await proveedor.enviarPlantillaOportunidades({
        to: tel,
        nombre: comprador.nombre.split(" ")[0] ?? "",
        oportunidades: [fichaPublicaOportunidad(
          { id: ficha.id, publicado: true, provincia: ficha.provincia, poblacion: ficha.poblacion, precio: ficha.precio, categorias: ficha.categorias, tip: ficha.tipo, publicSlug: ficha.publicSlug ?? undefined },
          (texto(p.nivel) || "provincia") as NivelCruce,
          origen() ?? "",
        )].map((o) => ({ titulo: o.titulo, lugar: o.lugar, precioLabel: o.precioLabel })),
      });

  const guardado = await guardarMensaje(sb, {
    conversacion: conv,
    direccion: "saliente",
    autor: "asistente",
    canal,
    estado: envio.estado,
    cuerpo: mensaje,
    assetId,
    wamid: envio.wamid,
    meta: { propuestaId: input.propuestaId, tipo: texto(p.tipo), aprobadaPor: input.gestor, envio: { modo: envio.modo, detalle: envio.detalle } },
  });

  const ahora = new Date().toISOString();
  if (envio.estado === "error") {
    await sb.from("asistente_propuestas").update({ estado: "error", revisada_por: input.gestor, revisada_at: ahora, mensaje }).eq("id", input.propuestaId);
    return { estado: "error", envio, detalle: envio.detalle };
  }

  await sb.from("asistente_conversaciones").update({ ultimo_asset_id: assetId, updated_at: ahora }).eq("id", conv.id);
  await sb.from("asistente_propuestas").update({
    estado: "enviada",
    revisada_por: input.gestor,
    revisada_at: ahora,
    mensaje,
    mensaje_id: guardado?.id ?? null,
  }).eq("id", input.propuestaId);
  const nivel = (texto(p.nivel) || "provincia") as NivelCruce;
  await sb.from("comprador_oportunidades").upsert(
    { comprador_id: compradorId, asset_id: assetId, nivel, canal: "manual", estado: "ofrecida", updated_at: ahora },
    { onConflict: "comprador_id,asset_id", ignoreDuplicates: true },
  );
  await insertarEnvios(sb, compradorId, [assetId], ["whatsapp"], input.gestor, `Asistente WhatsApp (${texto(p.tipo)})`).catch((err) => {
    console.error("[asistente] envío no registrado:", err instanceof Error ? err.message : err);
  });
  await sb.from("comprador_avisos").insert({ comprador_id: compradorId, semana, canales: ["whatsapp"] }).then(({ error: e }) => {
    if (e) console.error("[asistente] aviso no registrado:", e.message);
  });
  return { estado: "enviada", envio, detalle: envio.detalle };
}

export async function descartarPropuesta(sb: SupabaseClient, propuestaId: string, gestor: string): Promise<void> {
  const { error } = await sb
    .from("asistente_propuestas")
    .update({ estado: "descartada", revisada_por: gestor, revisada_at: new Date().toISOString() })
    .eq("id", propuestaId)
    .eq("estado", "pendiente");
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------------------------ */
/*  Propuestas de actualización de ficha (datos detectados del gestor) */
/* ------------------------------------------------------------------ */

import type { DatoDetectado } from "./detectar-datos";

export interface PropuestaActualizacion {
  id: string;
  conversacionId: string | null;
  assetId: string;
  assetReferencia: string | null;
  gestor: string;
  datosDetectados: DatoDetectado[];
  textoOriginal: string;
  textoParaFicha: string | null;
  estado: "pendiente" | "aplicada" | "descartada";
  revisadaPor: string | null;
  createdAt: string;
}

export async function crearPropuestaActualizacion(
  sb: SupabaseClient,
  input: {
    conversacionId: string;
    assetId: string;
    gestor: string;
    datosDetectados: DatoDetectado[];
    textoOriginal: string;
    textoParaFicha: string | null;
  },
): Promise<{ id: string }> {
  const { data, error } = await sb
    .from("asistente_propuestas_actualizacion")
    .insert({
      conversacion_id: input.conversacionId,
      asset_id: input.assetId,
      gestor: input.gestor,
      datos_detectados: input.datosDetectados,
      texto_original: input.textoOriginal.slice(0, 2000),
      texto_para_ficha: input.textoParaFicha,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  await notificarAdmins(
    sb,
    "asistente_actualizacion",
    `${input.gestor} escribió sobre ${input.assetId}: se detectaron datos para actualizar la ficha`,
    texto((data as { id: string }).id),
  );
  return { id: texto((data as { id: string }).id) };
}

export async function listarPropuestasActualizacion(
  sb: SupabaseClient,
  estado: "pendiente" | "todas" = "pendiente",
): Promise<PropuestaActualizacion[]> {
  let q = sb
    .from("asistente_propuestas_actualizacion")
    .select("*, assets:asset_id(referencia)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (estado === "pendiente") q = q.eq("estado", "pendiente");
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((f) => ({
    id: texto(f.id),
    conversacionId: texto(f.conversacion_id) || null,
    assetId: texto(f.asset_id),
    assetReferencia: (f.assets as { referencia?: string } | null)?.referencia ?? null,
    gestor: texto(f.gestor),
    datosDetectados: (f.datos_detectados ?? []) as DatoDetectado[],
    textoOriginal: texto(f.texto_original),
    textoParaFicha: texto(f.texto_para_ficha) || null,
    estado: texto(f.estado) as "pendiente" | "aplicada" | "descartada",
    revisadaPor: texto(f.revisada_por) || null,
    createdAt: texto(f.created_at),
  }));
}

export async function aplicarPropuestaActualizacion(
  sb: SupabaseClient,
  input: { propuestaId: string; gestor: string; gestorUserId?: string | null; textoEditado?: string | null },
): Promise<{ aplicada: boolean; camposActualizados: string[] }> {
  const { data, error } = await sb
    .from("asistente_propuestas_actualizacion")
    .select("*")
    .eq("id", input.propuestaId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Propuesta no encontrada");
  const p = data as Record<string, unknown>;
  if (p.estado !== "pendiente") throw new Error("La propuesta ya fue revisada");

  const assetId = texto(p.asset_id);
  const datosDetectados = (p.datos_detectados ?? []) as Array<{ tipo: string; valor: string; valorNumerico?: number }>;
  const camposActualizados: string[] = [];
  const textoAdicional: string[] = [];

  for (const dato of datosDetectados) {
    if (dato.tipo === "precio" && dato.valorNumerico) {
      await sb.from("assets").update({ precio: dato.valorNumerico, updated_at: new Date().toISOString() }).eq("id", assetId);
      camposActualizados.push("precio");
    } else if (dato.tipo === "ocupacion") {
      const valorLower = dato.valor.toLowerCase();
      const ocupacion = valorLower.includes("libre") || valorLower.includes("desocupado") || valorLower.includes("vacío") || valorLower.includes("vacio")
        ? "libre"
        : valorLower.includes("ocupado") || valorLower.includes("inquilino") || valorLower.includes("habitado")
          ? "ocupado"
          : null;
      if (ocupacion) {
        await sb.from("propiedades").update({ info_ocupantes: ocupacion, updated_at: new Date().toISOString() }).eq("inmueble_id", assetId);
        camposActualizados.push("ocupacion");
      } else {
        textoAdicional.push(`Ocupación: ${dato.valor}.`);
      }
    } else {
      textoAdicional.push(`${dato.tipo.charAt(0).toUpperCase() + dato.tipo.slice(1)}: ${dato.valor}.`);
    }
  }

  const textoNuevo = input.textoEditado?.trim() || textoAdicional.join(" ");
  if (textoNuevo) {
    const { data: info, error: infoErr } = await sb
      .from("asset_informacion_adicional")
      .select("texto")
      .eq("asset_id", assetId)
      .maybeSingle();
    if (infoErr) throw new Error(infoErr.message);

    const actual = texto((info as { texto?: unknown } | null)?.texto);
    const nuevo = actual ? `${actual.trimEnd()}\n\n${textoNuevo}` : textoNuevo;

    const { error: upErr } = await sb.from("asset_informacion_adicional").upsert(
      {
        asset_id: assetId,
        texto: nuevo,
        updated_at: new Date().toISOString(),
        updated_by: input.gestorUserId ?? null,
        updated_by_name: input.gestor,
        updated_by_role: "admin",
      },
      { onConflict: "asset_id" },
    );
    if (upErr) throw new Error(upErr.message);
    camposActualizados.push("informacion_adicional");
  }

  await sb
    .from("asistente_propuestas_actualizacion")
    .update({ estado: "aplicada", revisada_por: input.gestor, revisada_at: new Date().toISOString() })
    .eq("id", input.propuestaId);

  return { aplicada: true, camposActualizados };
}

export async function descartarPropuestaActualizacion(
  sb: SupabaseClient,
  propuestaId: string,
  gestor: string,
): Promise<void> {
  const { error } = await sb
    .from("asistente_propuestas_actualizacion")
    .update({ estado: "descartada", revisada_por: gestor, revisada_at: new Date().toISOString() })
    .eq("id", propuestaId)
    .eq("estado", "pendiente");
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------------------------ */
/*  Solicitudes de visita                                              */
/* ------------------------------------------------------------------ */

export interface SolicitudVisita {
  id: string;
  conversacionId: string | null;
  compradorId: string | null;
  compradorNombre: string | null;
  assetId: string;
  assetReferencia: string | null;
  disponibilidad: string;
  estado: "pendiente" | "confirmada" | "cancelada" | "realizada";
  notas: string | null;
  gestionadaPor: string | null;
  createdAt: string;
}

export async function crearSolicitudVisita(
  sb: SupabaseClient,
  input: { conversacionId?: string; compradorId?: string; assetId: string; disponibilidad: string },
): Promise<{ id: string }> {
  const { data, error } = await sb
    .from("asistente_solicitudes_visita")
    .insert({
      conversacion_id: input.conversacionId ?? null,
      comprador_id: input.compradorId ?? null,
      asset_id: input.assetId,
      disponibilidad: input.disponibilidad.slice(0, 1000),
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const nombre = input.compradorId ? await nombreComprador(sb, input.compradorId) : "Contacto";
  await notificarAdmins(
    sb,
    "asistente_visita",
    `${nombre ?? "Contacto"} quiere visitar ${input.assetId}. Disponibilidad: ${input.disponibilidad.slice(0, 100)}`,
    texto((data as { id: string }).id),
  );
  return { id: texto((data as { id: string }).id) };
}

export async function listarSolicitudesVisita(
  sb: SupabaseClient,
  estado: "pendiente" | "todas" = "pendiente",
): Promise<SolicitudVisita[]> {
  let q = sb
    .from("asistente_solicitudes_visita")
    .select("*, assets:asset_id(referencia)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (estado === "pendiente") q = q.eq("estado", "pendiente");
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as Array<Record<string, unknown>>;
  const nombres = new Map<string, string>();
  for (const id of new Set(filas.map((f) => texto(f.comprador_id)).filter(Boolean))) {
    nombres.set(id, (await nombreComprador(sb, id)) ?? id);
  }
  return filas.map((f) => ({
    id: texto(f.id),
    conversacionId: texto(f.conversacion_id) || null,
    compradorId: texto(f.comprador_id) || null,
    compradorNombre: nombres.get(texto(f.comprador_id)) ?? null,
    assetId: texto(f.asset_id),
    assetReferencia: (f.assets as { referencia?: string } | null)?.referencia ?? null,
    disponibilidad: texto(f.disponibilidad),
    estado: texto(f.estado) as SolicitudVisita["estado"],
    notas: texto(f.notas) || null,
    gestionadaPor: texto(f.gestionada_por) || null,
    createdAt: texto(f.created_at),
  }));
}

export async function gestionarSolicitudVisita(
  sb: SupabaseClient,
  input: { id: string; estado: SolicitudVisita["estado"]; notas?: string; gestor: string },
): Promise<void> {
  const { error } = await sb
    .from("asistente_solicitudes_visita")
    .update({
      estado: input.estado,
      notas: input.notas ?? null,
      gestionada_por: input.gestor,
      gestionada_at: new Date().toISOString(),
    })
    .eq("id", input.id);
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------------------------ */
/*  Ofertas propuestas por el gestor — ELIMINADO                       */
/*  La funcionalidad de ofrecer activo a un comprador usa la vía de    */
/*  propuestas proactivas (proponerOportunidades, aprobarPropuesta).   */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Listados para el admin y el agente                                 */
/* ------------------------------------------------------------------ */

export async function listarConversaciones(sb: SupabaseClient, limite = 50): Promise<ConversacionResumen[]> {
  const { data, error } = await sb
    .from("asistente_conversaciones")
    .select("*")
    .order("ultimo_mensaje_at", { ascending: false, nullsFirst: false })
    .limit(limite);
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as FilaConversacion[];
  const out: ConversacionResumen[] = [];
  for (const f of filas) {
    const { data: ultimo } = await sb
      .from("whatsapp_mensajes")
      .select("cuerpo, direccion, created_at")
      .eq("conversacion_id", f.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const u = ultimo as { cuerpo?: string; direccion?: string; created_at?: string } | null;
    out.push({
      id: f.id,
      telefono: f.telefono,
      compradorId: f.comprador_id,
      compradorNombre: await nombreComprador(sb, f.comprador_id),
      modo: f.modo === "humano" ? "humano" : "bot",
      tomadaPor: f.tomada_por,
      ultimoAssetId: f.ultimo_asset_id,
      etiquetas: f.etiquetas ?? [],
      canal: (f.contexto as { canal?: string } | null)?.canal === "simulador" ? "simulador" : "whatsapp",
      ultimoMensaje: u?.cuerpo ?? null,
      ultimoMensajeAt: u?.created_at ?? f.ultimo_mensaje_at,
      sinResponder: u?.direccion === "entrante",
    });
  }
  return out;
}

export async function conversacionDeComprador(sb: SupabaseClient, compradorId: string): Promise<EstadoConversacion | null> {
  const { data, error } = await sb
    .from("asistente_conversaciones")
    .select("*")
    .eq("comprador_id", compradorId)
    .order("ultimo_mensaje_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const fila = data as FilaConversacion;
  return estadoDesdeFila(fila, await nombreComprador(sb, fila.comprador_id));
}

export async function historialComprador(sb: SupabaseClient, input: { compradorId?: string | null; telefono?: string | null }, limite = 50) {
  let compradorId = input.compradorId?.trim() || null;
  let conv: EstadoConversacion | null = null;
  if (!compradorId && input.telefono) {
    const tel = telefonoNormal(input.telefono);
    const { data } = await sb.from("asistente_conversaciones").select("*").eq("telefono", tel).maybeSingle();
    if (data) {
      const fila = data as FilaConversacion;
      conv = estadoDesdeFila(fila, await nombreComprador(sb, fila.comprador_id));
      compradorId = fila.comprador_id;
    } else {
      const c = await compradorPorTelefono(sb, tel);
      compradorId = c?.id ?? null;
    }
  }
  if (compradorId && !conv) conv = await conversacionDeComprador(sb, compradorId);
  const mensajes = conv ? (await leerMensajes(sb, conv.id, 500)).slice(-limite) : [];
  let ofertas: unknown[] = [];
  let oportunidades: unknown[] = [];
  let demandas: unknown[] = [];
  if (compradorId) {
    const [o, op, d] = await Promise.all([
      sb.from("ofertas").select("id, asset_id, propuesta_euros, estado, seguimiento, created_at").eq("comprador_id", compradorId).order("created_at", { ascending: false }),
      sb.from("comprador_oportunidades").select("asset_id, nivel, canal, estado, created_at").eq("comprador_id", compradorId).order("created_at", { ascending: false }),
      listDemandasComprador(sb, compradorId),
    ]);
    ofertas = o.data ?? [];
    oportunidades = op.data ?? [];
    demandas = d;
  }
  return {
    comprador_id: compradorId,
    comprador_nombre: conv?.nombreComprador ?? (compradorId ? await nombreComprador(sb, compradorId) : null),
    conversacion: conv ? { id: conv.id, modo: conv.modo, telefono: conv.telefono, ultimo_asset_id: conv.ultimoAssetId, etiquetas: conv.etiquetas } : null,
    mensajes,
    ofertas,
    oportunidades,
    demandas,
  };
}
