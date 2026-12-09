"use server";

/**
 * Actions del panel del asistente de WhatsApp. Solo admin: el gestor ve
 * conversaciones, toma el control, responde preguntas escaladas y aprueba
 * los mensajes proactivos antes de que salgan.
 */

import { getServerSession } from "@/lib/auth-server";
import { actionError, type ActionResult } from "@/lib/action-result";
import { atenderMensaje } from "@/lib/asistente/atender";
import { fueraDeVentanaWhatsapp } from "@/lib/asistente/proveedor";
import { cargarFicha } from "@/lib/asistente/servicio";
import type { InfoActivoConversacion } from "@/components/asistente/ConversacionWhatsapp";
import {
  aplicarPropuestaActualizacion,
  aprobarPropuesta,
  cambiarModo,
  conversacionDeComprador,
  conversacionPorId,
  descartarPregunta,
  descartarPropuesta,
  descartarPropuestaActualizacion,
  enviarComoGestor,
  gestionarSolicitudVisita,
  leerMensajes,
  listarConversaciones,
  listarPreguntas,
  listarPropuestas,
  listarPropuestasActualizacion,
  listarSolicitudesVisita,
  motorConfigurado,
  proponerOportunidades,
  proponerUpsell,
  responderPregunta,
  type ConversacionResumen,
  type MensajeAsistente,
  type PreguntaAsistente,
  type PropuestaActualizacion,
  type PropuestaAsistente,
  type ResultadoEntrante,
  type ResultadoPropuestas,
  type SolicitudVisita,
} from "@/lib/asistente/servicio";
import { createServiceClient } from "@/lib/supabase/server";
import { telefonoWhatsapp, whatsappEnDryRun, whatsappHabilitado } from "@/lib/whatsapp";

async function exigirAdmin() {
  const session = await getServerSession();
  if (!session || session.role !== "admin") throw new Error("Solo el administrador puede usar el asistente");
  const gestor = session.nombre?.trim() || "Gestor";
  return { session, gestor };
}

export interface EstadoAsistente {
  motor: string;
  modeloGrok: string | null;
  whatsappHabilitado: boolean;
  whatsappDryRun: boolean;
  numeroConfigurado: boolean;
  tokenAgente: boolean;
  llm: boolean;
}

export async function fetchEstadoAsistente(): Promise<ActionResult<{ estado: EstadoAsistente }>> {
  try {
    await exigirAdmin();
    const motor = motorConfigurado();
    return {
      ok: true,
      estado: {
        motor,
        modeloGrok: motor === "grok" ? (process.env.XAI_MODEL ?? "grok-3-mini") : null,
        whatsappHabilitado: whatsappHabilitado(process.env),
        whatsappDryRun: whatsappEnDryRun(process.env),
        numeroConfigurado: Boolean((process.env.WHATSAPP_PHONE_NUMBER_ID ?? "").trim()),
        tokenAgente: (process.env.ASISTENTE_API_TOKEN ?? "").trim().length >= 24,
        llm: Boolean((process.env.ANTHROPIC_API_KEY ?? "").trim()),
      },
    };
  } catch (err) {
    return actionError(err, "No se pudo leer el estado");
  }
}

export interface CompradorSimulable {
  id: string;
  nombre: string;
  telefono: string;
  aceptaWhatsapp: boolean;
}

/** Compradores con teléfono, para elegir con quién simular. Los DEMO primero. */
export async function fetchCompradoresSimulador(): Promise<ActionResult<{ compradores: CompradorSimulable[] }>> {
  try {
    await exigirAdmin();
    const sb = await createServiceClient();
    const { data, error } = await sb
      .from("compradores")
      .select("id, nombre, apellidos, tel, acepta_whatsapp")
      .order("id")
      .limit(500);
    if (error) throw new Error(error.message);
    const compradores = ((data ?? []) as Array<{ id: string; nombre: string | null; apellidos: string | null; tel: string | null; acepta_whatsapp: boolean | null }>)
      .filter((c) => telefonoWhatsapp(c.tel))
      .map((c) => ({
        id: c.id,
        nombre: [c.nombre, c.apellidos].filter(Boolean).join(" ").trim() || c.id,
        telefono: telefonoWhatsapp(c.tel) ?? "",
        aceptaWhatsapp: c.acepta_whatsapp === true,
      }))
      .sort((a, b) => Number(b.id.startsWith("DEMO-")) - Number(a.id.startsWith("DEMO-")) || a.nombre.localeCompare(b.nombre, "es"));
    return { ok: true, compradores };
  } catch (err) {
    return actionError(err, "No se pudieron cargar los compradores");
  }
}

/** El admin escribe como si fuera el comprador. Nada sale a WhatsApp. */
export async function simularMensaje(input: { telefono: string; texto: string }): Promise<ActionResult<{ resultado: ResultadoEntrante; mensajes: MensajeAsistente[] }>> {
  try {
    await exigirAdmin();
    const texto = input.texto.trim();
    if (!texto) throw new Error("Escribe un mensaje");
    const sb = await createServiceClient();
    const resultado = await atenderMensaje(sb, input.telefono, texto.slice(0, 2000), { canal: "simulador" });
    const mensajes = await leerMensajes(sb, resultado.conversacionId);
    return { ok: true, resultado, mensajes };
  } catch (err) {
    return actionError(err, "No se pudo simular el mensaje");
  }
}

export async function fetchConversaciones(): Promise<ActionResult<{ conversaciones: ConversacionResumen[] }>> {
  try {
    await exigirAdmin();
    const sb = await createServiceClient();
    return { ok: true, conversaciones: await listarConversaciones(sb, 100) };
  } catch (err) {
    return actionError(err, "No se pudieron cargar las conversaciones");
  }
}

export interface ConversacionDetalle {
  id: string;
  telefono: string;
  compradorId: string | null;
  compradorNombre: string | null;
  modo: "bot" | "humano";
  ultimoAssetId: string | null;
  etiquetas: string[];
  mensajes: MensajeAsistente[];
  nombrePerfil: string | null;
  ultimoEntranteAt: string | null;
  fueraDeVentana: boolean;
  canal: "whatsapp" | "simulador";
}

async function detalle(sb: Awaited<ReturnType<typeof createServiceClient>>, id: string): Promise<ConversacionDetalle | null> {
  const conv = await conversacionPorId(sb, id);
  if (!conv) return null;
  return {
    id: conv.id,
    telefono: conv.telefono,
    compradorId: conv.compradorId,
    compradorNombre: conv.nombreComprador,
    modo: conv.modo,
    ultimoAssetId: conv.ultimoAssetId,
    etiquetas: conv.etiquetas,
    mensajes: await leerMensajes(sb, conv.id, 500),
    nombrePerfil: typeof conv.contexto.nombrePerfil === "string" ? conv.contexto.nombrePerfil : null,
    ultimoEntranteAt: conv.ultimoEntranteAt ?? null,
    canal: conv.contexto.canal === "simulador" ? "simulador" : "whatsapp",
    fueraDeVentana: fueraDeVentanaWhatsapp(conv.ultimoEntranteAt, conv.contexto.canal === "simulador" ? "simulador" : "whatsapp"),
  };
}

export async function fetchConversacion(input: { id?: string; compradorId?: string; telefono?: string }): Promise<ActionResult<{ conversacion: ConversacionDetalle | null; infoActivo: InfoActivoConversacion | null }>> {
  try {
    await exigirAdmin();
    const sb = await createServiceClient();
    let id = input.id ?? null;
    if (!id && input.compradorId) id = (await conversacionDeComprador(sb, input.compradorId))?.id ?? null;
    if (!id && input.telefono) {
      const tel = telefonoWhatsapp(input.telefono) ?? input.telefono;
      const { data } = await sb.from("asistente_conversaciones").select("id").eq("telefono", tel).maybeSingle();
      id = (data as { id?: string } | null)?.id ?? null;
    }
    const conversacion = id ? await detalle(sb, id) : null;
    let infoActivo: InfoActivoConversacion | null = null;
    if (conversacion?.ultimoAssetId) {
      const ficha = await cargarFicha(sb, conversacion.ultimoAssetId);
      if (ficha) {
        infoActivo = {
          id: ficha.id,
          referencia: ficha.referencia,
          tipo: ficha.tipo,
          poblacion: ficha.poblacion,
          provincia: ficha.provincia,
          precio: ficha.precio,
          ocupacion: ficha.ocupacion,
          modalidad: ficha.modalidad,
          url: ficha.url,
        };
      }
    }
    return { ok: true, conversacion, infoActivo };
  } catch (err) {
    return actionError(err, "No se pudo cargar la conversación");
  }
}

export async function setModoConversacion(id: string, modo: "bot" | "humano"): Promise<ActionResult<{ conversacion: ConversacionDetalle | null }>> {
  try {
    const { gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    await cambiarModo(sb, id, modo, gestor);
    return { ok: true, conversacion: await detalle(sb, id) };
  } catch (err) {
    return actionError(err, "No se pudo cambiar el modo");
  }
}

export async function enviarMensajeGestor(id: string, texto: string): Promise<ActionResult<{ conversacion: ConversacionDetalle | null }>> {
  try {
    const { gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    await enviarComoGestor(sb, id, texto, gestor);
    return { ok: true, conversacion: await detalle(sb, id) };
  } catch (err) {
    return actionError(err, "No se pudo enviar el mensaje");
  }
}

export async function fetchPreguntasAsistente(estado: "pendiente" | "todas" = "pendiente"): Promise<ActionResult<{ preguntas: PreguntaAsistente[] }>> {
  try {
    await exigirAdmin();
    const sb = await createServiceClient();
    return { ok: true, preguntas: await listarPreguntas(sb, estado) };
  } catch (err) {
    return actionError(err, "No se pudieron cargar las preguntas");
  }
}

export async function responderPreguntaAsistente(input: { id: string; respuesta: string; guardarEnFicha?: boolean }): Promise<ActionResult<{ guardadaEnFicha: boolean; enviada: boolean }>> {
  try {
    const { session, gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    const r = await responderPregunta(sb, {
      preguntaId: input.id,
      respuesta: input.respuesta,
      gestor,
      gestorUserId: session.userId ?? null,
      guardarEnFicha: input.guardarEnFicha,
    });
    return { ok: true, ...r };
  } catch (err) {
    return actionError(err, "No se pudo responder");
  }
}

export async function descartarPreguntaAsistente(id: string): Promise<ActionResult> {
  try {
    const { gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    await descartarPregunta(sb, id, gestor);
    return { ok: true };
  } catch (err) {
    return actionError(err, "No se pudo descartar");
  }
}

export async function fetchPropuestasAsistente(estado: "pendiente" | "todas" = "pendiente"): Promise<ActionResult<{ propuestas: PropuestaAsistente[] }>> {
  try {
    await exigirAdmin();
    const sb = await createServiceClient();
    return { ok: true, propuestas: await listarPropuestas(sb, estado) };
  } catch (err) {
    return actionError(err, "No se pudieron cargar las propuestas");
  }
}

export async function generarOportunidadesAsistente(assetId: string): Promise<ActionResult<{ resultado: ResultadoPropuestas }>> {
  try {
    const { gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    return { ok: true, resultado: await proponerOportunidades(sb, assetId.trim(), gestor) };
  } catch (err) {
    return actionError(err, "No se pudieron generar las oportunidades");
  }
}

export async function generarUpsellAsistente(): Promise<ActionResult<{ resultado: ResultadoPropuestas }>> {
  try {
    const { gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    return { ok: true, resultado: await proponerUpsell(sb, gestor) };
  } catch (err) {
    return actionError(err, "No se pudo generar el upsell");
  }
}

export async function aprobarPropuestaAsistente(id: string, mensajeEditado?: string): Promise<ActionResult<{ estado: string; detalle: string | null }>> {
  try {
    const { gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    const r = await aprobarPropuesta(sb, { propuestaId: id, gestor, mensajeEditado });
    if (r.estado === "error") return { ok: false, error: r.detalle ?? "No se pudo enviar" };
    return { ok: true, estado: r.envio?.estado ?? "enviada", detalle: r.detalle };
  } catch (err) {
    return actionError(err, "No se pudo aprobar");
  }
}

export async function descartarPropuestaAsistente(id: string): Promise<ActionResult> {
  try {
    const { gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    await descartarPropuesta(sb, id, gestor);
    return { ok: true };
  } catch (err) {
    return actionError(err, "No se pudo descartar");
  }
}

/* ------------------------------------------------------------------ */
/*  Propuestas de actualización de ficha                               */
/* ------------------------------------------------------------------ */

export async function fetchPropuestasActualizacion(
  estado: "pendiente" | "todas" = "pendiente",
): Promise<ActionResult<{ propuestas: PropuestaActualizacion[] }>> {
  try {
    await exigirAdmin();
    const sb = await createServiceClient();
    return { ok: true, propuestas: await listarPropuestasActualizacion(sb, estado) };
  } catch (err) {
    return actionError(err, "No se pudieron cargar las propuestas de actualización");
  }
}

export async function aplicarPropuestaActualizacionAsistente(
  id: string,
  textoEditado?: string,
): Promise<ActionResult<{ aplicada: boolean; camposActualizados: string[] }>> {
  try {
    const { session, gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    const r = await aplicarPropuestaActualizacion(sb, {
      propuestaId: id,
      gestor,
      gestorUserId: session.userId ?? null,
      textoEditado,
    });
    return { ok: true, aplicada: r.aplicada, camposActualizados: r.camposActualizados };
  } catch (err) {
    return actionError(err, "No se pudo aplicar la actualización");
  }
}

export async function descartarPropuestaActualizacionAsistente(id: string): Promise<ActionResult> {
  try {
    const { gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    await descartarPropuestaActualizacion(sb, id, gestor);
    return { ok: true };
  } catch (err) {
    return actionError(err, "No se pudo descartar");
  }
}

/* ------------------------------------------------------------------ */
/*  Solicitudes de visita                                              */
/* ------------------------------------------------------------------ */

export async function fetchSolicitudesVisita(
  estado: "pendiente" | "todas" = "pendiente",
): Promise<ActionResult<{ visitas: SolicitudVisita[] }>> {
  try {
    await exigirAdmin();
    const sb = await createServiceClient();
    return { ok: true, visitas: await listarSolicitudesVisita(sb, estado) };
  } catch (err) {
    return actionError(err, "No se pudieron cargar las solicitudes de visita");
  }
}

export async function gestionarVisitaAsistente(
  id: string,
  nuevoEstado: SolicitudVisita["estado"],
  notas?: string,
): Promise<ActionResult> {
  try {
    const { gestor } = await exigirAdmin();
    const sb = await createServiceClient();
    await gestionarSolicitudVisita(sb, { id, estado: nuevoEstado, notas, gestor });
    return { ok: true };
  } catch (err) {
    return actionError(err, "No se pudo gestionar la visita");
  }
}

/**
 * Deja la demo como al principio: borra conversaciones, preguntas,
 * propuestas, ofertas, avisos y oportunidades de los compradores DEMO-*
 * y restaura la Información Adicional sembrada. No toca otros datos.
 */
export async function reiniciarDemoAsistente(): Promise<ActionResult<{ borradas: number }>> {
  try {
    await exigirAdmin();
    const sb = await createServiceClient();
    const { data: comps, error } = await sb.from("compradores").select("id, tel").like("id", "DEMO-%");
    if (error) throw new Error(error.message);
    const ids = ((comps ?? []) as Array<{ id: string; tel: string | null }>).map((c) => c.id);
    const tels = ((comps ?? []) as Array<{ id: string; tel: string | null }>).map((c) => telefonoWhatsapp(c.tel)).filter((t): t is string => Boolean(t));
    let borradas = 0;
    if (tels.length) {
      const { data: convs } = await sb.from("asistente_conversaciones").select("id").in("telefono", tels);
      const convIds = ((convs ?? []) as Array<{ id: string }>).map((c) => c.id);
      if (convIds.length) {
        await sb.from("whatsapp_mensajes").delete().in("conversacion_id", convIds);
        await sb.from("asistente_preguntas").delete().in("conversacion_id", convIds);
        await sb.from("asistente_propuestas_actualizacion").delete().in("conversacion_id", convIds);
        const { count } = await sb.from("asistente_conversaciones").delete({ count: "exact" }).in("id", convIds);
        borradas += count ?? 0;
      }
    }
    if (ids.length) {
      await sb.from("asistente_propuestas").delete().in("comprador_id", ids);
      await sb.from("ofertas").delete().in("comprador_id", ids);
      await sb.from("comprador_avisos").delete().in("comprador_id", ids);
      await sb.from("comprador_oportunidades").delete().in("comprador_id", ids);
      await sb.from("comprador_envios").delete().in("comprador_id", ids);
    }
    const { INFO_ADICIONAL_DEMO } = await import("@/lib/asistente/demo-datos");
    for (const [assetId, texto] of Object.entries(INFO_ADICIONAL_DEMO)) {
      await sb.from("asset_informacion_adicional").upsert(
        { asset_id: assetId, texto, updated_at: new Date().toISOString(), updated_by_name: "Gestor", updated_by_role: "admin" },
        { onConflict: "asset_id" },
      );
    }
    return { ok: true, borradas };
  } catch (err) {
    return actionError(err, "No se pudo reiniciar la demo");
  }
}
