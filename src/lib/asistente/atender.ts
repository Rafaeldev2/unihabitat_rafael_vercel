/**
 * Punto único de entrada de un mensaje del comprador (webhook de Meta,
 * simulador o herramienta `procesar_mensaje`). Elige el motor según
 * ASISTENTE_MOTOR: reglas (defecto), llm (con ANTHROPIC_API_KEY) o externo
 * (reenvía el evento a ASISTENTE_AGENTE_WEBHOOK_URL, p. ej. Grok Bot).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { decisorLlmDesdeEnv } from "./llm";
import { motorConfigurado, procesarEntrante, type CanalAsistente, type ResultadoEntrante } from "./servicio";

export async function avisarAgenteExterno(
  evento: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const url = (env.ASISTENTE_AGENTE_WEBHOOK_URL ?? "").trim();
  if (!url) {
    console.info("[asistente] modo externo sin ASISTENTE_AGENTE_WEBHOOK_URL: el agente debe consultar listar_pendientes");
    return;
  }
  const token = (env.ASISTENTE_AGENTE_WEBHOOK_TOKEN ?? "").trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(evento),
      signal: controller.signal,
    });
    if (!res.ok) console.error("[asistente] agente externo respondió", res.status);
  } finally {
    clearTimeout(timer);
  }
}

export async function atenderMensaje(
  sb: SupabaseClient,
  telefono: string,
  texto: string,
  opciones: { canal: CanalAsistente; wamid?: string | null; tipo?: string; raw?: unknown; compradorId?: string | null },
): Promise<ResultadoEntrante> {
  const motor = motorConfigurado();
  const decidir = motor === "llm" ? (await decisorLlmDesdeEnv(sb)) ?? undefined : undefined;
  return procesarEntrante(sb, telefono, texto, {
    ...opciones,
    motor,
    decidir,
    avisarAgente: motor === "externo" ? (evento) => avisarAgenteExterno(evento) : undefined,
  });
}
