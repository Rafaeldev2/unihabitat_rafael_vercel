import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { atenderMensaje } from "@/lib/asistente/atender";
import { verificarFirmaMeta } from "@/lib/asistente/firma-meta";
import {
  extraerMensajesWhatsapp,
  verificarWebhookWhatsapp,
  whatsappHabilitado,
} from "@/lib/whatsapp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function desactivado() {
  return NextResponse.json({ ok: false, error: "WhatsApp desactivado" }, { status: 404 });
}

/**
 * Verificación GET de Meta y alta de mensajes entrantes.
 * No responde si WHATSAPP_ENABLED no es exactamente true.
 */
export async function GET(request: Request) {
  if (!whatsappHabilitado(process.env)) return desactivado();
  const url = new URL(request.url);
  const verificado = verificarWebhookWhatsapp({
    mode: url.searchParams.get("hub.mode"),
    token: url.searchParams.get("hub.verify_token"),
    challenge: url.searchParams.get("hub.challenge"),
  }, process.env.WHATSAPP_VERIFY_TOKEN);
  if (!verificado.ok) {
    return NextResponse.json({ ok: false, error: "Verificación rechazada" }, { status: 403 });
  }
  return new NextResponse(verificado.challenge, {
    status: 200,
    headers: { "Content-Type": "text/plain" },
  });
}

export async function POST(request: Request) {
  if (!whatsappHabilitado(process.env)) return desactivado();
  const rawBody = await request.text();
  const firma = verificarFirmaMeta(rawBody, request.headers.get("x-hub-signature-256"), process.env);
  if (!firma.ok) {
    return NextResponse.json({ ok: false, error: firma.error }, { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false, error: "Cuerpo no válido" }, { status: 400 });
  }
  const mensajes = extraerMensajesWhatsapp(payload);
  if (mensajes.length === 0) return NextResponse.json({ ok: true, guardados: 0 });

  try {
    const sb = await createServiceClient();
    let guardados = 0;
    let respuestas = 0;
    for (const mensaje of mensajes) {
      // Guarda el entrante, lo enlaza al comprador por teléfono y, si la
      // conversación está en modo bot, contesta el asistente (dry-run hasta
      // que haya número de WhatsApp Business).
      const r = await atenderMensaje(sb, mensaje.telefono, mensaje.cuerpo, {
        canal: "whatsapp",
        wamid: mensaje.wamid,
        tipo: mensaje.tipo,
        raw: payload,
      });
      if (r.duplicado) continue;
      guardados += 1;
      if (r.respuesta) respuestas += 1;
    }
    return NextResponse.json({ ok: true, guardados, respuestas });
  } catch (err) {
    const message = err instanceof Error ? err.message : "No se pudo guardar el mensaje";
    console.error("[whatsapp] webhook:", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
