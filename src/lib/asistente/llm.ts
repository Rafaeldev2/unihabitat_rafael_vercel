/**
 * Motor opcional con LLM (Anthropic, SDK ya instalado). Se activa con
 * ANTHROPIC_API_KEY (y ASISTENTE_MOTOR=llm o vacío). Usa las mismas
 * herramientas que el motor de reglas a través de `PuertoMotor`. Si algo
 * falla, el pipeline vuelve al motor de reglas.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { formatearPrecio } from "@/lib/cruce-demanda";
import { resumenActivo } from "./conocimiento";
import type { AccionMotor, DecisionMotor, EstadoConversacion, PuertoMotor } from "./motor";
import { leerMensajes } from "./servicio";

export const MODELO_POR_DEFECTO = "claude-sonnet-4-5";

interface BloqueTexto { type: "text"; text: string }
interface BloqueTool { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
type Bloque = BloqueTexto | BloqueTool | { type: string };

export interface ClienteLlm {
  messages: {
    create(params: Record<string, unknown>): Promise<{ content: Bloque[]; stop_reason?: string | null }>;
  };
}

export const SISTEMA = `Eres el asistente comercial de Unihabitat por WhatsApp (activos REO, NPL y cesiones de remate en España).
Reglas:
- Responde en español, breve (máximo 5 líneas), cercano y profesional.
- Usa SIEMPRE las herramientas para datos del activo. No inventes ocupación, precio, cargas ni plazos.
- Si la información no está en la ficha, llama a escalar_pregunta y di que lo consultas con el equipo.
- Para ofertas: confirma importe y activo con el comprador antes de llamar a crear_oferta.
- No prometas nada en nombre de la propiedad. Unihabitat revisa cada oferta.
- No compartas datos de otros compradores ni del propietario.`;

const TOOLS = [
  {
    name: "ficha_activo",
    description: "Datos de un activo (modalidad, ocupación, precio/deuda, ubicación, información adicional).",
    input_schema: { type: "object", properties: { asset_id: { type: "string" } }, required: ["asset_id"] },
  },
  {
    name: "resolver_activo",
    description: "Encuentra el activo citado por referencia, ID o enlace en un texto.",
    input_schema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] },
  },
  {
    name: "buscar_activos",
    description: "Busca activos publicados citando población o provincia.",
    input_schema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] },
  },
  {
    name: "escalar_pregunta",
    description: "Pasa la pregunta al gestor de Unihabitat cuando no sabes la respuesta.",
    input_schema: { type: "object", properties: { asset_id: { type: "string" }, pregunta: { type: "string" } }, required: ["pregunta"] },
  },
  {
    name: "crear_oferta",
    description: "Registra la oferta confirmada por el comprador.",
    input_schema: { type: "object", properties: { asset_id: { type: "string" }, importe: { type: "number" } }, required: ["asset_id", "importe"] },
  },
];

export function crearDecisorLlm(
  sb: SupabaseClient | null,
  opciones: { cliente: ClienteLlm; modelo?: string; maxPasos?: number },
) {
  return async function decidir(conv: EstadoConversacion, texto: string, puerto: PuertoMotor): Promise<DecisionMotor> {
    const acciones: AccionMotor[] = [];
    let assetId = conv.ultimoAssetId;
    const historial = sb ? (await leerMensajes(sb, conv.id, 200)).slice(-12) : [];
    const mensajes: Array<{ role: "user" | "assistant"; content: unknown }> = [];
    for (const m of historial) {
      const role = m.direccion === "entrante" ? "user" : "assistant";
      const prev = mensajes[mensajes.length - 1];
      if (prev && prev.role === role && typeof prev.content === "string") prev.content = `${prev.content}\n${m.cuerpo}`;
      else mensajes.push({ role, content: m.cuerpo });
    }
    // El último entrante ya está guardado; si no hay historial lo añadimos.
    if (!mensajes.length || mensajes[mensajes.length - 1].role !== "user") mensajes.push({ role: "user", content: texto });
    while (mensajes.length && mensajes[0].role !== "user") mensajes.shift();

    const contextoComprador = [
      conv.nombreComprador ? `Comprador: ${conv.nombreComprador} (id ${conv.compradorId}).` : "Contacto sin ficha de comprador: no puede ofertar hasta darse de alta.",
      assetId ? `Último activo del que se habló: ${assetId}.` : "",
    ].filter(Boolean).join(" ");

    for (let paso = 0; paso < (opciones.maxPasos ?? 5); paso++) {
      const res = await opciones.cliente.messages.create({
        model: opciones.modelo ?? MODELO_POR_DEFECTO,
        max_tokens: 600,
        system: `${SISTEMA}\n${contextoComprador}`,
        tools: TOOLS,
        messages: mensajes,
      });
      const usos = res.content.filter((b): b is BloqueTool => b.type === "tool_use");
      if (!usos.length) {
        const respuesta = res.content.filter((b): b is BloqueTexto => b.type === "text").map((b) => b.text).join("\n").trim();
        return { respuesta: respuesta || null, assetId, contexto: conv.contexto, etiquetas: conv.etiquetas, acciones, intencion: "pregunta" };
      }
      mensajes.push({ role: "assistant", content: res.content });
      const resultados: unknown[] = [];
      for (const uso of usos) {
        let salida: unknown;
        try {
          const a = uso.input ?? {};
          switch (uso.name) {
            case "ficha_activo": {
              const f = await puerto.fichaActivo(String(a.asset_id ?? ""));
              if (f) assetId = f.id;
              salida = f ? { ...f, resumen: resumenActivo(f) } : { error: "no encontrado" };
              break;
            }
            case "resolver_activo": {
              const f = await puerto.resolverActivo(String(a.texto ?? ""));
              if (f) assetId = f.id;
              salida = f ? { asset_id: f.id, resumen: resumenActivo(f) } : { error: "no encontrado" };
              break;
            }
            case "buscar_activos":
              salida = (await puerto.buscarActivos(String(a.texto ?? ""), 3)).map((f) => ({ asset_id: f.id, resumen: resumenActivo(f) }));
              break;
            case "escalar_pregunta": {
              const q = await puerto.escalarPregunta({ conversacion: conv, assetId: (a.asset_id as string) || assetId, pregunta: String(a.pregunta ?? texto) });
              acciones.push({ tipo: "pregunta_escalada", preguntaId: q.id, assetId: (a.asset_id as string) || assetId });
              salida = { ok: true };
              break;
            }
            case "crear_oferta": {
              const importe = Number(a.importe);
              const id = String(a.asset_id ?? assetId ?? "");
              const r = await puerto.crearOferta({ conversacion: conv, assetId: id, importe, textoOriginal: texto });
              if (r.ok) acciones.push({ tipo: "oferta_creada", ofertaId: r.ofertaId, assetId: id, importe });
              salida = r.ok ? { ok: true, mensaje: `Oferta de ${formatearPrecio(importe)} registrada` } : r;
              break;
            }
            default:
              salida = { error: "herramienta desconocida" };
          }
        } catch (err) {
          salida = { error: err instanceof Error ? err.message : String(err) };
        }
        resultados.push({ type: "tool_result", tool_use_id: uso.id, content: JSON.stringify(salida).slice(0, 8000) });
      }
      mensajes.push({ role: "user", content: resultados });
    }
    throw new Error("El LLM no terminó en los pasos permitidos");
  };
}

/** Decisor con el SDK de Anthropic, o null si no hay clave. */
export async function decisorLlmDesdeEnv(sb: SupabaseClient, env: Record<string, string | undefined> = process.env) {
  const key = (env.ANTHROPIC_API_KEY ?? "").trim();
  if (!key) return null;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const cliente = new Anthropic({ apiKey: key }) as unknown as ClienteLlm;
  return crearDecisorLlm(sb, { cliente, modelo: (env.ASISTENTE_LLM_MODEL ?? "").trim() || MODELO_POR_DEFECTO });
}
