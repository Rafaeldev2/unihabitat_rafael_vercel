/**
 * Herramientas que el CRM expone a cualquier agente (Grok Bot, otro LLM,
 * n8n…). Mismo catálogo por HTTP (`/api/asistente/herramientas/<nombre>`)
 * y por MCP (`/api/asistente/mcp`). Las propuestas proactivas nunca salen
 * sin aprobación del gestor: el agente solo puede crearlas.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { responderSobreActivo } from "./respuestas";
import { detectarTemas } from "./intenciones";
import { dentroDeVentana } from "./proveedor";
import {
  buscarActivos,
  cargarFicha,
  conversacionPorId,
  crearOfertaDesdeChat,
  enviarYGuardar,
  escalarPregunta,
  historialComprador,
  listarConversaciones,
  listarPreguntas,
  listarPropuestas,
  obtenerConversacion,
  procesarEntrante,
  proponerOportunidades,
  proponerUpsell,
  resolverActivoEnTexto,
} from "./servicio";

export interface ContextoHerramienta {
  sb: SupabaseClient;
  /** Quién llama, para la auditoría («Grok Bot», «agente externo»…). */
  agente: string;
}

type JsonSchema = {
  type: "object";
  properties: Record<string, { type: string; description: string; items?: { type: string } }>;
  required?: string[];
  additionalProperties?: boolean;
};

export interface DefinicionHerramienta {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  run(ctx: ContextoHerramienta, args: Record<string, unknown>): Promise<unknown>;
}

export class ErrorHerramienta extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function str(args: Record<string, unknown>, key: string, required = false): string {
  const v = args[key];
  const s = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
  if (required && !s) throw new ErrorHerramienta(`Falta «${key}»`);
  return s;
}

function num(args: Record<string, unknown>, key: string): number | null {
  const v = args[key];
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[.\s€]/g, "").replace(",", "."));
  if (!Number.isFinite(n)) throw new ErrorHerramienta(`«${key}» no es un número`);
  return n;
}

async function fichaPorArgs(ctx: ContextoHerramienta, args: Record<string, unknown>) {
  const id = str(args, "asset_id") || str(args, "referencia");
  if (!id) throw new ErrorHerramienta("Indica asset_id o referencia");
  const ficha = (await cargarFicha(ctx.sb, id)) ?? (await resolverActivoEnTexto(ctx.sb, id));
  if (!ficha) throw new ErrorHerramienta("Activo no encontrado", 404);
  return ficha;
}

async function compradorDeArgs(ctx: ContextoHerramienta, args: Record<string, unknown>): Promise<string> {
  const compradorId = str(args, "comprador_id");
  if (compradorId) return compradorId;
  const telefono = str(args, "telefono");
  if (!telefono) throw new ErrorHerramienta("Indica comprador_id o telefono");
  const { estado } = await obtenerConversacion(ctx.sb, telefono);
  if (!estado.compradorId) throw new ErrorHerramienta("Ese teléfono no corresponde a ningún comprador dado de alta", 404);
  return estado.compradorId;
}

function fichaPublica(f: Awaited<ReturnType<typeof cargarFicha>>) {
  if (!f) return null;
  return {
    asset_id: f.id,
    referencia: f.referencia,
    tipo: f.tipo,
    poblacion: f.poblacion,
    provincia: f.provincia,
    superficie_m2: f.superficie,
    precio: f.precio,
    deuda: f.deuda,
    modalidad: f.modalidad,
    ocupacion: f.ocupacion,
    ocupacion_detalle: f.ocupacionDetalle,
    proceso: f.proceso,
    hito_judicial: f.hitoJudicial,
    publicado: f.publicado,
    descripcion: f.descripcion,
    url: f.url,
  };
}

export const HERRAMIENTAS: DefinicionHerramienta[] = [
  {
    name: "buscar_activos",
    description: "Busca activos publicados por texto libre (población/provincia citada), provincia, población, tipo o precio máximo.",
    inputSchema: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Texto libre del comprador, p. ej. «pisos en Getafe»" },
        provincia: { type: "string", description: "Provincia exacta" },
        poblacion: { type: "string", description: "Población exacta" },
        categoria: { type: "string", description: "Tipo: Vivienda, Local, Nave…" },
        precio_max: { type: "number", description: "Precio máximo en euros" },
        limite: { type: "number", description: "Máximo de resultados (1-10, por defecto 5)" },
      },
    },
    async run(ctx, args) {
      const lista = await buscarActivos(ctx.sb, {
        texto: str(args, "texto"),
        provincia: str(args, "provincia"),
        poblacion: str(args, "poblacion"),
        categoria: str(args, "categoria"),
        precioMax: num(args, "precio_max"),
      }, num(args, "limite") ?? 5);
      return { activos: lista.map(fichaPublica) };
    },
  },
  {
    name: "ficha_activo",
    description: "Datos de un activo para contestar al comprador: modalidad (npl/cdr/venta), ocupación, precio o deuda, ubicación, procedimiento e Información Adicional (incluye respuestas que el gestor ya dio).",
    inputSchema: {
      type: "object",
      properties: {
        asset_id: { type: "string", description: "ID del activo" },
        referencia: { type: "string", description: "Referencia, slug o enlace de la ficha" },
      },
    },
    async run(ctx, args) {
      const f = await fichaPorArgs(ctx, args);
      return { ...fichaPublica(f), informacion_adicional: f.informacionAdicional };
    },
  },
  {
    name: "responder_pregunta_activo",
    description: "Intenta contestar una pregunta sobre un activo con datos del CRM y respuestas aprendidas. Si `sabe` es false, usa escalar_pregunta.",
    inputSchema: {
      type: "object",
      properties: {
        asset_id: { type: "string", description: "ID o referencia del activo" },
        pregunta: { type: "string", description: "Pregunta literal del comprador" },
      },
      required: ["asset_id", "pregunta"],
    },
    async run(ctx, args) {
      const f = await fichaPorArgs(ctx, args);
      const pregunta = str(args, "pregunta", true);
      const r = responderSobreActivo(f, pregunta, detectarTemas(pregunta));
      const sabe = r.partes.length > 0 && r.sinRespuesta.length === 0;
      return { sabe, respuesta: r.partes.join("\n") || null, temas_sin_respuesta: r.sinRespuesta, aprendida: r.aprendida };
    },
  },
  {
    name: "escalar_pregunta",
    description: "Crea una pregunta pendiente para el gestor de Unihabitat cuando el asistente no sabe la respuesta. La respuesta del gestor se guarda en la Información Adicional del activo.",
    inputSchema: {
      type: "object",
      properties: {
        telefono: { type: "string", description: "Teléfono WhatsApp del comprador" },
        conversacion_id: { type: "string", description: "ID de conversación (alternativa al teléfono)" },
        asset_id: { type: "string", description: "Activo al que se refiere (opcional)" },
        pregunta: { type: "string", description: "Pregunta literal" },
      },
      required: ["pregunta"],
    },
    async run(ctx, args) {
      const convId = str(args, "conversacion_id");
      const tel = str(args, "telefono");
      const conv = convId ? await conversacionPorId(ctx.sb, convId) : tel ? (await obtenerConversacion(ctx.sb, tel)).estado : null;
      const r = await escalarPregunta(ctx.sb, { conversacion: conv, telefono: tel || null, assetId: str(args, "asset_id") || null, pregunta: str(args, "pregunta", true) });
      return { pregunta_id: r.id, estado: "pendiente" };
    },
  },
  {
    name: "crear_oferta",
    description: "Registra una oferta del comprador por un activo en el flujo de ofertas (estado «realizada»). Solo tras confirmar el importe con el comprador.",
    inputSchema: {
      type: "object",
      properties: {
        comprador_id: { type: "string", description: "ID del comprador" },
        telefono: { type: "string", description: "Teléfono (alternativa a comprador_id)" },
        asset_id: { type: "string", description: "ID o referencia del activo" },
        importe: { type: "number", description: "Importe en euros" },
        comentario: { type: "string", description: "Condiciones o comentario del comprador" },
      },
      required: ["asset_id", "importe"],
    },
    async run(ctx, args) {
      const compradorId = await compradorDeArgs(ctx, args);
      const f = await fichaPorArgs(ctx, args);
      const importe = num(args, "importe");
      if (importe == null) throw new ErrorHerramienta("Falta «importe»");
      const r = await crearOfertaDesdeChat(ctx.sb, {
        compradorId,
        assetId: f.id,
        importe,
        comentario: str(args, "comentario") || null,
        origen: ctx.agente,
      });
      if (!r.ok) throw new ErrorHerramienta(r.error, 409);
      return { oferta_id: r.ofertaId, estado: "realizada" };
    },
  },
  {
    name: "historial_comprador",
    description: "Historial del comprador: mensajes de WhatsApp, ofertas, oportunidades enviadas y demandas activas.",
    inputSchema: {
      type: "object",
      properties: {
        comprador_id: { type: "string", description: "ID del comprador" },
        telefono: { type: "string", description: "Teléfono (alternativa)" },
        limite: { type: "number", description: "Mensajes a devolver (por defecto 50)" },
      },
    },
    async run(ctx, args) {
      const compradorId = str(args, "comprador_id");
      const telefono = str(args, "telefono");
      if (!compradorId && !telefono) throw new ErrorHerramienta("Indica comprador_id o telefono");
      return historialComprador(ctx.sb, { compradorId, telefono }, num(args, "limite") ?? 50);
    },
  },
  {
    name: "proponer_oportunidades",
    description: "Cruce inverso: para un activo nuevo, prepara un mensaje personal a cada comprador cuya demanda encaja. Quedan pendientes de aprobación del gestor; no se envía nada.",
    inputSchema: {
      type: "object",
      properties: { asset_id: { type: "string", description: "ID del activo publicado" } },
      required: ["asset_id"],
    },
    async run(ctx, args) {
      return proponerOportunidades(ctx.sb, str(args, "asset_id", true), ctx.agente);
    },
  },
  {
    name: "proponer_upsell",
    description: "Prepara propuestas de NPL o cesión de remate para compradores que preguntaron por activos ocupados. Pendientes de aprobación.",
    inputSchema: { type: "object", properties: {} },
    async run(ctx) {
      return proponerUpsell(ctx.sb, ctx.agente);
    },
  },
  {
    name: "enviar_respuesta",
    description: "Envía una respuesta al comprador dentro de una conversación abierta (ventana de 24 h). Falla si el gestor ha tomado el control. Para mensajes proactivos usa proponer_*.",
    inputSchema: {
      type: "object",
      properties: {
        conversacion_id: { type: "string", description: "ID de conversación" },
        telefono: { type: "string", description: "Teléfono (alternativa)" },
        texto: { type: "string", description: "Mensaje" },
        asset_id: { type: "string", description: "Activo del que se habla (opcional)" },
      },
      required: ["texto"],
    },
    async run(ctx, args) {
      const convId = str(args, "conversacion_id");
      const tel = str(args, "telefono");
      const conv = convId ? await conversacionPorId(ctx.sb, convId) : tel ? (await obtenerConversacion(ctx.sb, tel)).estado : null;
      if (!conv) throw new ErrorHerramienta("Conversación no encontrada", 404);
      if (conv.modo === "humano") throw new ErrorHerramienta("El gestor ha tomado esta conversación", 409);
      const { data } = await ctx.sb.from("asistente_conversaciones").select("ultimo_entrante_at").eq("id", conv.id).maybeSingle();
      if (!dentroDeVentana((data as { ultimo_entrante_at?: string | null } | null)?.ultimo_entrante_at)) {
        throw new ErrorHerramienta("Fuera de la ventana de 24 h: usa una propuesta aprobada por el gestor", 409);
      }
      const assetId = str(args, "asset_id") || null;
      const { mensaje, envio } = await enviarYGuardar(ctx.sb, conv, str(args, "texto", true), "asistente", { assetId, meta: { agente: ctx.agente } });
      if (assetId) await ctx.sb.from("asistente_conversaciones").update({ ultimo_asset_id: assetId }).eq("id", conv.id);
      return { mensaje_id: mensaje?.id ?? null, estado: envio.estado };
    },
  },
  {
    name: "procesar_mensaje",
    description: "Pasa un mensaje entrante por el asistente integrado (reglas o LLM) y devuelve su respuesta. Útil para probar o para canales sin webhook propio.",
    inputSchema: {
      type: "object",
      properties: {
        telefono: { type: "string", description: "Teléfono del comprador" },
        texto: { type: "string", description: "Mensaje del comprador" },
        canal: { type: "string", description: "whatsapp o simulador (por defecto simulador)" },
      },
      required: ["telefono", "texto"],
    },
    async run(ctx, args) {
      const canal = str(args, "canal") === "whatsapp" ? "whatsapp" : "simulador";
      const r = await procesarEntrante(ctx.sb, str(args, "telefono", true), str(args, "texto", true), { canal, motor: "reglas" });
      return r;
    },
  },
  {
    name: "listar_pendientes",
    description: "Trabajo pendiente para el agente o el gestor: preguntas sin responder, propuestas por aprobar y conversaciones con el último mensaje del comprador sin contestar.",
    inputSchema: { type: "object", properties: {} },
    async run(ctx) {
      const [preguntas, propuestas, conversaciones] = await Promise.all([
        listarPreguntas(ctx.sb, "pendiente"),
        listarPropuestas(ctx.sb, "pendiente"),
        listarConversaciones(ctx.sb, 30),
      ]);
      return { preguntas, propuestas, conversaciones_sin_responder: conversaciones.filter((c) => c.sinResponder) };
    },
  },
];

export function buscarHerramienta(nombre: string): DefinicionHerramienta | null {
  return HERRAMIENTAS.find((h) => h.name === nombre) ?? null;
}

export function manifiestoHerramientas() {
  return HERRAMIENTAS.map((h) => ({ name: h.name, description: h.description, inputSchema: h.inputSchema }));
}

export async function ejecutarHerramienta(ctx: ContextoHerramienta, nombre: string, args: unknown): Promise<unknown> {
  const h = buscarHerramienta(nombre);
  if (!h) throw new ErrorHerramienta(`Herramienta desconocida: ${nombre}`, 404);
  const obj = args && typeof args === "object" && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
  return h.run(ctx, obj);
}
