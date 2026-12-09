/** Reintento propio de un entrante guardado cuyo procesamiento falló. */

export const MAX_REINTENTOS_ENTRANTE = 3;

export function intentosDe(meta: unknown): number {
  if (!meta || typeof meta !== "object" || !("intentos" in meta)) return 0;
  const n = Number((meta as { intentos?: unknown }).intentos);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function puedeReintentarEntrante(estado: string, meta: unknown): boolean {
  return estado === "pendiente_reintento" && intentosDe(meta) < MAX_REINTENTOS_ENTRANTE;
}

export function siguienteMarcaReintento(
  meta: unknown,
  error: string,
): { estado: "pendiente_reintento" | "error"; meta: Record<string, unknown> } {
  const base = meta && typeof meta === "object" ? { ...(meta as Record<string, unknown>) } : {};
  const intentos = intentosDe(meta) + 1;
  return {
    estado: intentos >= MAX_REINTENTOS_ENTRANTE ? "error" : "pendiente_reintento",
    meta: { ...base, intentos, errorProceso: error.slice(0, 300) },
  };
}
