/**
 * Firma `X-Hub-Signature-256` de los POST de Meta (HMAC-SHA256 del cuerpo
 * con el App Secret). Con WHATSAPP_ENABLED=true es obligatoria, también en
 * dry-run: sin WHATSAPP_APP_SECRET se rechaza el POST.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import type { WhatsappEnv } from "@/lib/whatsapp";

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
    const error = "Falta WHATSAPP_APP_SECRET: con WHATSAPP_ENABLED=true la firma X-Hub-Signature-256 es obligatoria (también en dry-run)";
    console.error("[whatsapp]", error);
    return { ok: false, error };
  }
  const recibida = (cabecera ?? "").trim();
  const esperada = firmaEsperada(body, secret);
  const a = Buffer.from(recibida);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, error: "Firma no válida" };
  return { ok: true };
}
