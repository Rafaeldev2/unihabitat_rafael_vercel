/**
 * Motor de IA con la API de Grok (xAI), compatible con OpenAI.
 * Endpoint: https://api.x.ai/v1
 * Env: XAI_API_KEY (obligatoria), XAI_MODEL (opcional, default grok-3-mini).
 *
 * Usa las mismas herramientas que el motor de reglas a través de `PuertoMotor`.
 * Si la API falla o no hay clave, el pipeline vuelve al motor de reglas.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { formatearPrecio } from "@/lib/cruce-demanda";
import { resumenActivo, lugarActivo, ETIQUETA_MODALIDAD, type FichaActivoAsistente } from "./conocimiento";
import { disponibilidadDeVisita, type AccionMotor, type DecisionMotor, type EstadoConversacion, type PuertoMotor } from "./motor";
import { aFormatoWhatsapp, esAgradecimiento, RESPUESTA_AGRADECIMIENTO, sinAfirmacionDeVisita } from "./salida-grok";
import { leerMensajes } from "./servicio";

export const XAI_ENDPOINT = "https://api.x.ai/v1";
export const MODELO_GROK_POR_DEFECTO = "grok-3-mini-fast";

interface MensajeOpenAI {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
  name?: string;
}

interface RespuestaOpenAI {
  choices: Array<{
    message: {
      content: string | null;
      tool_calls?: Array<{
        id: string;
        type: "function";
        function: { name: string; arguments: string };
      }>;
    };
    finish_reason: string | null;
  }>;
  model?: string;
}

export interface ClienteGrok {
  completar(params: {
    model: string;
    messages: MensajeOpenAI[];
    tools?: unknown[];
    max_tokens?: number;
    temperature?: number;
    reasoning_effort?: "low" | "high";
  }): Promise<RespuestaOpenAI>;
}

function fichaParaContexto(f: FichaActivoAsistente): string {
  const lineas = [
    `Ref: ${f.referencia} · ${f.tipo} en ${lugarActivo(f)}`,
    `Modalidad: ${ETIQUETA_MODALIDAD[f.modalidad]}`,
  ];
  if (f.ocupacion !== "desconocida") {
    lineas.push(`Ocupación: ${f.ocupacion}${f.ocupacionDetalle ? ` (${f.ocupacionDetalle})` : ""}`);
  }
  if (f.modalidad === "npl" && f.deuda) {
    lineas.push(`Deuda: ${formatearPrecio(f.deuda)}`);
  } else if (f.precio) {
    lineas.push(`Precio: ${formatearPrecio(f.precio)}`);
  }
  if (f.superficie) lineas.push(`Superficie: ${f.superficie} m²`);
  if (f.proceso || f.hitoJudicial) {
    lineas.push(`Situación judicial: ${[f.proceso, f.hitoJudicial].filter(Boolean).join(" · ")}`);
  }
  if (f.informacionAdicional) lineas.push(`Información adicional: ${f.informacionAdicional.slice(0, 500)}`);
  if (f.url) lineas.push(`Ficha: ${f.url}`);
  return lineas.join("\n");
}

export function sistemaGrok(nombreAsistente: string): string {
  return `Eres ${nombreAsistente}, asistente de Unihabitat (activos REO, NPL, cesiones de remate en España).

REGLAS: Español, breve (3-4 líneas), cercano. USA herramientas para datos reales. NUNCA inventes. Si no sabes: escalar_pregunta. Visitas: llama solicitar_visita con disponibilidad; NO confirmes fecha. Ofertas: confirma antes de crear_oferta. Formato WhatsApp: *negrita* con un asterisco, sin # ni [texto](url).

NPL=compra crédito hipotecario. CDR=derecho de remate de subasta. REO=compraventa directa.`;
}

const HERRAMIENTAS_GROK = [
  {
    type: "function",
    function: {
      name: "ficha_activo",
      description: "Obtiene los datos de un activo (modalidad, ocupación, precio/deuda, ubicación, información adicional).",
      parameters: { type: "object", properties: { asset_id: { type: "string", description: "ID o referencia del activo" } }, required: ["asset_id"] },
    },
  },
  {
    type: "function",
    function: {
      name: "resolver_activo",
      description: "Encuentra el activo citado por referencia, ID o enlace en un texto del comprador.",
      parameters: { type: "object", properties: { texto: { type: "string", description: "Texto que menciona el activo" } }, required: ["texto"] },
    },
  },
  {
    type: "function",
    function: {
      name: "buscar_activos",
      description: "Busca activos publicados citando población, provincia o tipo.",
      parameters: { type: "object", properties: { texto: { type: "string", description: "Texto de búsqueda" } }, required: ["texto"] },
    },
  },
  {
    type: "function",
    function: {
      name: "escalar_pregunta",
      description: "Pasa la pregunta al gestor de Unihabitat cuando no sabes la respuesta o necesitas confirmación.",
      parameters: { type: "object", properties: { asset_id: { type: "string", description: "ID del activo (opcional)" }, pregunta: { type: "string", description: "Pregunta a escalar" } }, required: ["pregunta"] },
    },
  },
  {
    type: "function",
    function: {
      name: "crear_oferta",
      description: "Registra la oferta confirmada por el comprador. Solo llamar tras confirmación explícita.",
      parameters: { type: "object", properties: { asset_id: { type: "string", description: "ID del activo" }, importe: { type: "number", description: "Importe en euros" } }, required: ["asset_id", "importe"] },
    },
  },
  {
    type: "function",
    function: {
      name: "solicitar_visita",
      description: "Registra la solicitud de visita con la disponibilidad del comprador. El gestor contactará para confirmar.",
      parameters: {
        type: "object",
        properties: {
          asset_id: { type: "string", description: "ID del activo a visitar" },
          disponibilidad: { type: "string", description: "Disponibilidad indicada por el comprador (días, horarios)" },
        },
        required: ["asset_id", "disponibilidad"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "buscar_alternativas",
      description: "Busca activos parecidos que podrían encajar mejor con lo que busca el comprador.",
      parameters: {
        type: "object",
        properties: {
          asset_id: { type: "string", description: "ID del activo de referencia" },
          motivo: { type: "string", description: "Por qué buscar alternativas (precio alto, ocupado, etc.)" },
        },
        required: ["asset_id"],
      },
    },
  },
];

export function crearClienteGrok(apiKey: string, endpoint: string = XAI_ENDPOINT): ClienteGrok {
  return {
    async completar(params) {
      const res = await fetch(`${endpoint}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(params),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`Grok API error ${res.status}: ${text.slice(0, 200)}`);
      }
      return res.json() as Promise<RespuestaOpenAI>;
    },
  };
}

export interface ResultadoDecisorGrok extends DecisionMotor {
  modeloUsado?: string;
}

/**
 * Si el comprador pidió visita con disponibilidad y Grok no llamó a
 * solicitar_visita, crea la solicitud con la detección del motor de reglas.
 * Si no se creó, quita cualquier frase que la dé por registrada.
 */
async function cerrarTurnoGrok(input: {
  texto: string;
  respuesta: string | null;
  conv: EstadoConversacion;
  puerto: PuertoMotor;
  acciones: AccionMotor[];
  assetId: string | null;
  modeloUsado?: string;
}): Promise<ResultadoDecisorGrok> {
  let assetId = input.assetId;
  const yaCreada = input.acciones.some((a) => a.tipo === "solicitud_visita_creada");
  if (!yaCreada && input.puerto.crearSolicitudVisita) {
    const disponibilidad = disponibilidadDeVisita(input.texto);
    if (disponibilidad) {
      const citado = await input.puerto.resolverActivo(input.texto);
      const activo = citado ?? (assetId ? await input.puerto.fichaActivo(assetId) : null);
      if (activo) {
        const v = await input.puerto.crearSolicitudVisita({
          conversacion: input.conv,
          assetId: activo.id,
          disponibilidad,
        });
        input.acciones.push({ tipo: "solicitud_visita_creada", visitaId: v.id, assetId: activo.id });
        assetId = activo.id;
      }
    }
  }

  const creada = input.acciones.some((a) => a.tipo === "solicitud_visita_creada");
  let respuesta = (input.respuesta ?? "").trim();
  if (respuesta && !creada) respuesta = sinAfirmacionDeVisita(respuesta);
  if (respuesta) respuesta = aFormatoWhatsapp(respuesta);

  return {
    respuesta: respuesta || null,
    assetId,
    contexto: input.conv.contexto,
    etiquetas: input.conv.etiquetas,
    acciones: input.acciones,
    intencion: "pregunta",
    modeloUsado: input.modeloUsado,
  };
}

export function crearDecisorGrok(
  sb: SupabaseClient | null,
  opciones: { cliente: ClienteGrok; modelo?: string; maxPasos?: number; nombreAsistente?: string },
) {
  return async function decidir(conv: EstadoConversacion, texto: string, puerto: PuertoMotor): Promise<ResultadoDecisorGrok> {
    if (esAgradecimiento(texto)) {
      return {
        respuesta: aFormatoWhatsapp(RESPUESTA_AGRADECIMIENTO),
        assetId: conv.ultimoAssetId,
        contexto: conv.contexto,
        etiquetas: conv.etiquetas,
        acciones: [],
        intencion: "saludo",
      };
    }

    const acciones: AccionMotor[] = [];
    let assetId = conv.ultimoAssetId;
    let modeloUsado: string | undefined;
    const nombreAsistente = opciones.nombreAsistente ?? "Rubén";

    const historial = sb ? (await leerMensajes(sb, conv.id, 200)).slice(-12) : [];
    const mensajes: MensajeOpenAI[] = [];

    for (const m of historial) {
      const role = m.direccion === "entrante" ? "user" : "assistant";
      const prev = mensajes[mensajes.length - 1];
      if (prev && prev.role === role && typeof prev.content === "string") {
        prev.content = `${prev.content}\n${m.cuerpo}`;
      } else {
        mensajes.push({ role, content: m.cuerpo });
      }
    }

    if (!mensajes.length || mensajes[mensajes.length - 1].role !== "user") {
      mensajes.push({ role: "user", content: texto });
    }
    while (mensajes.length && mensajes[0].role !== "user") {
      mensajes.shift();
    }

    const contextoComprador = [
      conv.nombreComprador ? `Comprador: ${conv.nombreComprador} (id ${conv.compradorId}).` : "Contacto sin ficha de comprador: no puede ofertar hasta darse de alta.",
      assetId ? `Último activo del que se habló: ${assetId}.` : "",
    ].filter(Boolean).join(" ");

    const sistema = `${sistemaGrok(nombreAsistente)}\n\nContexto actual: ${contextoComprador}`;

    for (let paso = 0; paso < (opciones.maxPasos ?? 5); paso++) {
      const modelo = opciones.modelo ?? MODELO_GROK_POR_DEFECTO;
      const usaReasoning = modelo.includes("mini");
      const res = await opciones.cliente.completar({
        model: modelo,
        max_tokens: 400,
        temperature: 0.6,
        reasoning_effort: usaReasoning ? "low" : undefined,
        messages: [{ role: "system", content: sistema }, ...mensajes],
        tools: HERRAMIENTAS_GROK,
      });

      if (res.model) modeloUsado = res.model;
      const choice = res.choices[0];
      if (!choice) throw new Error("Respuesta vacía de Grok");

      const toolCalls = choice.message.tool_calls ?? [];
      if (!toolCalls.length) {
        return await cerrarTurnoGrok({
          texto,
          respuesta: choice.message.content,
          conv,
          puerto,
          acciones,
          assetId,
          modeloUsado,
        });
      }

      mensajes.push({ role: "assistant", content: choice.message.content, tool_calls: toolCalls });

      for (const tc of toolCalls) {
        let salida: unknown;
        try {
          const args = JSON.parse(tc.function.arguments) as Record<string, unknown>;
          switch (tc.function.name) {
            case "ficha_activo": {
              const f = await puerto.fichaActivo(String(args.asset_id ?? ""));
              if (f) assetId = f.id;
              salida = f ? { ficha: fichaParaContexto(f) } : { error: "Activo no encontrado" };
              break;
            }
            case "resolver_activo": {
              const f = await puerto.resolverActivo(String(args.texto ?? ""));
              if (f) assetId = f.id;
              salida = f ? { asset_id: f.id, ficha: fichaParaContexto(f) } : { error: "No encontré ningún activo en ese texto" };
              break;
            }
            case "buscar_activos": {
              const fichas = await puerto.buscarActivos(String(args.texto ?? ""), 3);
              salida = fichas.length
                ? { activos: fichas.map((f) => ({ asset_id: f.id, resumen: resumenActivo(f) })) }
                : { mensaje: "No hay activos publicados que encajen con esa búsqueda" };
              break;
            }
            case "escalar_pregunta": {
              const q = await puerto.escalarPregunta({
                conversacion: conv,
                assetId: (args.asset_id as string) || assetId,
                pregunta: String(args.pregunta ?? texto),
              });
              acciones.push({ tipo: "pregunta_escalada", preguntaId: q.id, assetId: (args.asset_id as string) || assetId });
              salida = { ok: true, mensaje: "Pregunta escalada al gestor" };
              break;
            }
            case "crear_oferta": {
              const importe = Number(args.importe);
              const id = String(args.asset_id ?? assetId ?? "");
              const r = await puerto.crearOferta({ conversacion: conv, assetId: id, importe, textoOriginal: texto });
              if (r.ok) acciones.push({ tipo: "oferta_creada", ofertaId: r.ofertaId, assetId: id, importe });
              salida = r.ok ? { ok: true, mensaje: `Oferta de ${formatearPrecio(importe)} registrada` } : r;
              break;
            }
            case "solicitar_visita": {
              const id = String(args.asset_id ?? assetId ?? "");
              const disponibilidad = String(args.disponibilidad ?? "");
              if (!disponibilidad) {
                salida = { error: "Falta la disponibilidad del comprador" };
                break;
              }
              if (puerto.crearSolicitudVisita) {
                const v = await puerto.crearSolicitudVisita({
                  conversacion: conv,
                  assetId: id,
                  disponibilidad,
                });
                acciones.push({ tipo: "solicitud_visita_creada", visitaId: v.id, assetId: id });
                salida = { ok: true, mensaje: "Solicitud de visita registrada. El gestor contactará para confirmar." };
              } else {
                const q = await puerto.escalarPregunta({
                  conversacion: conv,
                  assetId: id,
                  pregunta: `Solicitud de visita. Disponibilidad del comprador: ${disponibilidad}`,
                });
                acciones.push({ tipo: "pregunta_escalada", preguntaId: q.id, assetId: id });
                acciones.push({ tipo: "aviso_gestor", motivo: `Solicitud de visita para ${id}` });
                salida = { ok: true, mensaje: "Solicitud de visita registrada. El gestor contactará para confirmar." };
              }
              break;
            }
            case "buscar_alternativas": {
              const id = String(args.asset_id ?? assetId ?? "");
              const fichaRef = await puerto.fichaActivo(id);
              if (!fichaRef) {
                salida = { error: "Activo de referencia no encontrado" };
                break;
              }
              const fichas = await puerto.buscarActivos(fichaRef.provincia || fichaRef.poblacion || "", 5);
              const alternativas = fichas
                .filter((f) => f.id !== id)
                .slice(0, 3);
              salida = alternativas.length
                ? { alternativas: alternativas.map((f) => ({ asset_id: f.id, resumen: resumenActivo(f) })) }
                : { mensaje: "No hay alternativas publicadas en la zona" };
              break;
            }
            default:
              salida = { error: "Herramienta desconocida" };
          }
        } catch (err) {
          salida = { error: err instanceof Error ? err.message : String(err) };
        }

        mensajes.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(salida).slice(0, 8000),
        });
      }
    }

    throw new Error("Grok no terminó en los pasos permitidos");
  };
}

export async function decisorGrokDesdeEnv(
  sb: SupabaseClient,
  env: Record<string, string | undefined> = process.env,
  nombreAsistente?: string,
) {
  const key = (env.XAI_API_KEY ?? "").trim();
  if (!key) return null;

  const cliente = crearClienteGrok(key);
  const modelo = (env.XAI_MODEL ?? "").trim() || MODELO_GROK_POR_DEFECTO;

  const nombre = nombreAsistente ?? ((env.ASISTENTE_NOMBRE ?? "").trim() || "Rubén");
  return crearDecisorGrok(sb, { cliente, modelo, nombreAsistente: nombre });
}
