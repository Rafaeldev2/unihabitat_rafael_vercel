/**
 * Punto único de entrada de un mensaje del comprador (webhook de Meta,
 * simulador o herramienta `procesar_mensaje`). Elige el motor según
 * ASISTENTE_MOTOR:
 *   - reglas (defecto): motor de reglas determinista
 *   - llm: LLM con Anthropic (ANTHROPIC_API_KEY)
 *   - grok: LLM con Grok/xAI (XAI_API_KEY), fallback a reglas si falla
 *   - externo: reenvía evento a ASISTENTE_AGENTE_WEBHOOK_URL (p. ej. Grok Bot)
 *
 * Si hay XAI_API_KEY pero no ASISTENTE_MOTOR, se usa Grok automáticamente.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { decisorLlmDesdeEnv } from "./llm";
import { decisorGrokDesdeEnv } from "./llm-grok";
import { motorConfigurado, procesarEntrante, type CanalAsistente, type MotorAsistente, type ResultadoEntrante } from "./servicio";
import { nombreAsistenteConfigurado } from "./respuestas";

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

async function obtenerDecisor(
  sb: SupabaseClient,
  motor: MotorAsistente,
  env: Record<string, string | undefined> = process.env,
) {
  const nombreAsistente = nombreAsistenteConfigurado(env);

  if (motor === "grok") {
    return decisorGrokDesdeEnv(sb, env, nombreAsistente);
  }
  if (motor === "llm") {
    return decisorLlmDesdeEnv(sb, env);
  }
  return undefined;
}

export async function atenderMensaje(
  sb: SupabaseClient,
  telefono: string,
  texto: string,
  opciones: {
    canal: CanalAsistente;
    wamid?: string | null;
    tipo?: string;
    raw?: unknown;
    compradorId?: string | null;
    mediaId?: string | null;
    ocurridoEn?: string | null;
    nombrePerfil?: string | null;
    requiereGestor?: boolean;
  },
): Promise<ResultadoEntrante> {
  const motor = motorConfigurado();
  const decisorLlm = await obtenerDecisor(sb, motor);
  return procesarEntrante(sb, telefono, texto, {
    ...opciones,
    motor,
    decidir: decisorLlm ?? undefined,
    avisarAgente: motor === "externo" ? (evento) => avisarAgenteExterno(evento) : undefined,
  });
}
