/**
 * Firma `X-Hub-Signature-256` de los POST de Meta (HMAC-SHA256 del cuerpo
 * con el App Secret). Con WHATSAPP_APP_SECRET se exige siempre. Sin él solo
 * se aceptan POST mientras WhatsApp esté en dry-run (staging/simulación).
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { whatsappEnDryRun, type WhatsappEnv } from "@/lib/whatsapp";

export function firmaEsperada(body: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`;
}

export function verificarFirmaMeta(
  body: string,
  cabecera: string | null,
  env: WhatsappEnv,
): { ok: true } | { ok: false; error: string } {
  const secret = (env.WHATSAPP_APP_SECRET ?? "").trim();
  if (!secret) {
    if (whatsappEnDryRun(env)) return { ok: true };
    return { ok: false, error: "Falta WHATSAPP_APP_SECRET para validar la firma de Meta" };
  }
  const recibida = (cabecera ?? "").trim();
  const esperada = firmaEsperada(body, secret);
  const a = Buffer.from(recibida);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, error: "Firma no válida" };
  return { ok: true };
}
