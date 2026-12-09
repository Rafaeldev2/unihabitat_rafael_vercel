/**
 * Ajustes deterministas de la salida de Grok cuando afirma una visita
 * que no llegó a crearse.
 */

import { fold } from "./conocimiento";

const TEXTO_VISITA_NO_REGISTRADA =
  "Para dejar la visita apuntada necesito el activo y tu disponibilidad (días y horario). Un gestor te dirá cuándo puede ser.";

/** Palabras que dan la visita por hecha (registrada, agendada, confirmada). */
function marcaCierreVisita(texto: string): boolean {
  const t = fold(texto);
  if (/\b(REGISTRAD[OA]S?|AGENDAD[OA]S?|CONFIRMAD[OA]S?)\b/.test(t)) return true;
  return /\bVISITA\b/.test(t) && /\bCONFIRMO\b/.test(t);
}

/** La frase dice que la visita ya quedó registrada, agendada o confirmada. */
export function afirmaVisitaCerrada(texto: string): boolean {
  const t = fold(texto);
  return /\bVISITA\b/.test(t) && marcaCierreVisita(texto);
}

/**
 * Quita las frases que dan la visita por hecha. Si no queda nada, pide
 * los datos sin afirmar que ya está registrada.
 */
export function sinAfirmacionDeVisita(texto: string): string {
  if (!afirmaVisitaCerrada(texto)) return texto;
  const trozos = texto.split(/(?<=[.!?])\s+|\n+/);
  const limpios = trozos.map((t) => t.trim()).filter((t) => t && !marcaCierreVisita(t));
  if (limpios.length) return limpios.join("\n");
  return TEXTO_VISITA_NO_REGISTRADA;
}
