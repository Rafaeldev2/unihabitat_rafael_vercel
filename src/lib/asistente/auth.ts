/**
 * Autenticación de las rutas para agentes: `Authorization: Bearer <ASISTENTE_API_TOKEN>`.
 * Sin token configurado las rutas responden 503 (cerradas por defecto).
 */

import { timingSafeEqual } from "node:crypto";

export type ResultadoAuth = { ok: true } | { ok: false; status: 401 | 503; error: string };

export function tokenAsistente(env: Record<string, string | undefined> = process.env): string {
  return (env.ASISTENTE_API_TOKEN ?? "").trim();
}

export function comprobarToken(cabecera: string | null, env: Record<string, string | undefined> = process.env): ResultadoAuth {
  const esperado = tokenAsistente(env);
  if (!esperado || esperado.length < 24) {
    return { ok: false, status: 503, error: "Asistente sin ASISTENTE_API_TOKEN configurado" };
  }
  const m = /^Bearer\s+(.+)$/i.exec((cabecera ?? "").trim());
  const recibido = m?.[1]?.trim() ?? "";
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "Token no válido" };
  }
  return { ok: true };
}
