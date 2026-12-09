/**
 * Proveedor de WhatsApp para el asistente.
 *
 * - `meta`: WhatsApp Cloud API (Graph). Respeta WHATSAPP_ENABLED y
 *   WHATSAPP_DRY_RUN del adaptador existente (`@/lib/whatsapp`): sin número
 *   configurado o en dry-run no llama a Meta, solo registra.
 * - `simulador`: el chat de /admin/asistente/simulador. Nunca sale nada.
 *
 * Para cambiar de proveedor (Twilio, 360dialog…) basta con otra
 * implementación de `ProveedorWhatsapp`.
 */

import {
  payloadPlantillaOportunidades,
  telefonoWhatsapp,
  urlGraphMensajes,
  whatsappEnDryRun,
  whatsappHabilitado,
  type OportunidadWhatsapp,
  type WhatsappEnv,
} from "@/lib/whatsapp";

/** Ventana de atención de Meta: fuera de 24 h desde el último mensaje del cliente hay que usar plantilla. */
export const VENTANA_SESION_MS = 24 * 60 * 60 * 1000;

export type EstadoEnvio = "enviado" | "dry_run" | "simulado" | "error";

export interface ResultadoEnvio {
  estado: EstadoEnvio;
  wamid: string | null;
  detalle: string | null;
  modo: "texto" | "plantilla";
}

export interface ProveedorWhatsapp {
  nombre: "meta" | "simulador";
  enviarTexto(to: string, texto: string): Promise<ResultadoEnvio>;
  enviarPlantillaOportunidades(input: {
    to: string;
    nombre: string;
    oportunidades: OportunidadWhatsapp[];
  }): Promise<ResultadoEnvio>;
  /** Marca un entrante como leído en Meta. En dry-run no llama a la API. */
  marcarLeido(wamid: string): Promise<void>;
}

type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export function payloadTexto(to: string, texto: string): Record<string, unknown> {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: { preview_url: true, body: texto.slice(0, 4096) },
  };
}

export function dentroDeVentana(ultimoEntrante: string | Date | null | undefined, ahora: Date = new Date()): boolean {
  if (!ultimoEntrante) return false;
  const t = ultimoEntrante instanceof Date ? ultimoEntrante.getTime() : Date.parse(ultimoEntrante);
  if (!Number.isFinite(t)) return false;
  return ahora.getTime() - t < VENTANA_SESION_MS;
}

export const MENSAJE_FUERA_VENTANA =
  "Fuera de la ventana de 24 h de WhatsApp: hace falta una plantilla aprobada para escribir a este contacto.";

export class FueraDeVentanaError extends Error {
  readonly codigo = "fuera_ventana" as const;
  constructor() {
    super(MENSAJE_FUERA_VENTANA);
    this.name = "FueraDeVentanaError";
  }
}

/** El simulador no tiene ventana. En WhatsApp, sin entrante reciente no cabe un texto libre. */
export function fueraDeVentanaWhatsapp(
  ultimoEntrante: string | Date | null | undefined,
  canal: "whatsapp" | "simulador",
  ahora: Date = new Date(),
): boolean {
  if (canal === "simulador") return false;
  return !dentroDeVentana(ultimoEntrante, ahora);
}

/**
 * Fuera de 24 h un texto libre solo sale si el canal es el simulador.
 * Con ficha se usa la plantilla. Sin ficha hay que avisar: no se manda el texto.
 */
export function modoEnvioPropuesta(input: {
  canal: "whatsapp" | "simulador";
  ultimoEntrante: string | Date | null | undefined;
  tieneFicha: boolean;
  ahora?: Date;
}): "texto" | "plantilla" | "fuera_ventana" {
  if (input.canal === "simulador" || dentroDeVentana(input.ultimoEntrante, input.ahora)) return "texto";
  if (!input.tieneFicha) return "fuera_ventana";
  return "plantilla";
}

export const proveedorSimulador: ProveedorWhatsapp = {
  nombre: "simulador",
  async enviarTexto() {
    return { estado: "simulado", wamid: null, detalle: null, modo: "texto" };
  },
  async enviarPlantillaOportunidades() {
    return { estado: "simulado", wamid: null, detalle: null, modo: "plantilla" };
  },
  async marcarLeido() {},
};

function wamidDeRespuesta(raw: string): string | null {
  try {
    const json = JSON.parse(raw) as { messages?: Array<{ id?: string }> };
    return json.messages?.[0]?.id ?? null;
  } catch {
    return null;
  }
}

export function proveedorMeta(env: WhatsappEnv = process.env, fetchImpl: FetchLike = fetch): ProveedorWhatsapp {
  async function post(body: Record<string, unknown>, modo: ResultadoEnvio["modo"]): Promise<ResultadoEnvio> {
    if (!whatsappHabilitado(env) || whatsappEnDryRun(env)) {
      console.info("[asistente:whatsapp:dry-run]", { to: body.to, type: body.type });
      return {
        estado: "dry_run",
        wamid: null,
        detalle: whatsappHabilitado(env) ? "WHATSAPP_DRY_RUN" : "WHATSAPP_ENABLED desactivado",
        modo,
      };
    }
    const phoneNumberId = (env.WHATSAPP_PHONE_NUMBER_ID ?? "").trim();
    const token = (env.WHATSAPP_ACCESS_TOKEN ?? "").trim();
    if (!phoneNumberId || !token) {
      return { estado: "error", wamid: null, detalle: "Falta WHATSAPP_PHONE_NUMBER_ID o WHATSAPP_ACCESS_TOKEN", modo };
    }
    try {
      const res = await fetchImpl(urlGraphMensajes(phoneNumberId), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const raw = await res.text();
      if (!res.ok) return { estado: "error", wamid: null, detalle: `HTTP ${res.status}: ${raw.slice(0, 300)}`, modo };
      return { estado: "enviado", wamid: wamidDeRespuesta(raw), detalle: null, modo };
    } catch (err) {
      return { estado: "error", wamid: null, detalle: err instanceof Error ? err.message : String(err), modo };
    }
  }

  return {
    nombre: "meta",
    async marcarLeido(wamid) {
      const id = wamid.trim();
      if (!id || !whatsappHabilitado(env) || whatsappEnDryRun(env)) return;
      const phoneNumberId = (env.WHATSAPP_PHONE_NUMBER_ID ?? "").trim();
      const token = (env.WHATSAPP_ACCESS_TOKEN ?? "").trim();
      if (!phoneNumberId || !token) return;
      try {
        const res = await fetchImpl(urlGraphMensajes(phoneNumberId), {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: id }),
        });
        if (!res.ok) {
          const raw = await res.text();
          console.error("[whatsapp] no se pudo marcar como leído", res.status, raw.slice(0, 200));
        }
      } catch (err) {
        console.error("[whatsapp] no se pudo marcar como leído", err instanceof Error ? err.message : err);
      }
    },
    async enviarTexto(to, texto) {
      const dest = telefonoWhatsapp(to);
      if (!dest) return { estado: "error", wamid: null, detalle: "Teléfono no válido", modo: "texto" };
      return post(payloadTexto(dest, texto), "texto");
    },
    async enviarPlantillaOportunidades({ to, nombre, oportunidades }) {
      const dest = telefonoWhatsapp(to);
      if (!dest) return { estado: "error", wamid: null, detalle: "Teléfono no válido", modo: "plantilla" };
      const template = (env.WHATSAPP_TEMPLATE_OPORTUNIDADES ?? "").trim() || "oportunidades_unihabitat";
      return post(payloadPlantillaOportunidades({ to: dest, template, nombre, oportunidades }), "plantilla");
    },
  };
}

export function proveedorPara(canal: "whatsapp" | "simulador", env: WhatsappEnv = process.env): ProveedorWhatsapp {
  return canal === "simulador" ? proveedorSimulador : proveedorMeta(env);
}
