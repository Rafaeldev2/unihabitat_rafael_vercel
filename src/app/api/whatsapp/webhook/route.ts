import { after, NextResponse } from "next/server";
import { procesarEventosWebhook } from "@/lib/asistente/webhook-procesar";
import { createServiceClient } from "@/lib/supabase/server";
import { verificarWebhookWhatsapp, whatsappHabilitado } from "@/lib/whatsapp";
import { prepararWebhookPost } from "@/lib/whatsapp-webhook";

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

/**
 * Responde 200 en cuanto la firma es válida. El procesamiento va en
 * `after`: un 500 haría que Meta reintentara y la deduplicación por
 * wamid se comería la respuesta.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const prep = prepararWebhookPost({
    rawBody,
    firmaCabecera: request.headers.get("x-hub-signature-256"),
    env: process.env,
    procesar: async (eventos, payload) => {
      const sb = await createServiceClient();
      await procesarEventosWebhook(sb, eventos, payload);
    },
  });
  if (prep.trabajo) after(prep.trabajo);
  return NextResponse.json(prep.body, { status: prep.status });
}
