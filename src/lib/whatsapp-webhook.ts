/**
 * Respuesta del POST de Meta: valida y devuelve 200 enseguida.
 * El trabajo se ejecuta después (`after` en la ruta) y no rechaza:
 * un 500 haría que Meta reintentara el mismo wamid.
 */

import { verificarFirmaMeta } from "@/lib/asistente/firma-meta";
import { whatsappHabilitado, type WhatsappEnv } from "@/lib/whatsapp";
import { clasificarWebhookWhatsapp, type EventosWebhookWhatsapp } from "@/lib/whatsapp-eventos";

export interface PreparacionWebhook {
  status: number;
  body: Record<string, unknown>;
  trabajo: (() => Promise<void>) | null;
}

export function prepararWebhookPost(input: {
  rawBody: string;
  firmaCabecera: string | null;
  env: WhatsappEnv;
  procesar: (eventos: EventosWebhookWhatsapp, payload: unknown) => Promise<void>;
}): PreparacionWebhook {
  if (!whatsappHabilitado(input.env)) {
    return { status: 404, body: { ok: false, error: "WhatsApp desactivado" }, trabajo: null };
  }
  const firma = verificarFirmaMeta(input.rawBody, input.firmaCabecera, input.env);
  if (!firma.ok) {
    return { status: 401, body: { ok: false, error: firma.error }, trabajo: null };
  }
  let payload: unknown;
  try {
    payload = JSON.parse(input.rawBody);
  } catch {
    console.error("[whatsapp] cuerpo JSON no válido; se responde 200 para no reintentar");
    return { status: 200, body: { ok: true, ignorado: "json" }, trabajo: null };
  }
  const phoneNumberId = (input.env.WHATSAPP_PHONE_NUMBER_ID ?? "").trim();
  if (!phoneNumberId) {
    console.error("[whatsapp] Falta WHATSAPP_PHONE_NUMBER_ID: se ignoran los eventos para no mezclar staging y producción");
    return { status: 200, body: { ok: true, ignorados: "sin_phone_number_id" }, trabajo: null };
  }
  const eventos = clasificarWebhookWhatsapp(payload, phoneNumberId);
  const trabajo = async () => {
    try {
      await input.procesar(eventos, payload);
    } catch (err) {
      console.error("[whatsapp] procesamiento:", err instanceof Error ? err.message : err);
    }
  };
  return {
    status: 200,
    body: {
      ok: true,
      mensajes: eventos.mensajes.length,
      estados: eventos.estados.length,
      ecos: eventos.ecos.length,
      ignorados: eventos.ignorados.length,
    },
    trabajo,
  };
}
