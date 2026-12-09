/**
 * Ajustes deterministas de la salida de Grok: visitas que el modelo
 * afirma sin herramienta, cierres y formato de WhatsApp.
 */

import { fold } from "./conocimiento";

export const RESPUESTA_AGRADECIMIENTO = "¡A ti! Cualquier cosa me escribes por aquí.";

const TEXTO_VISITA_NO_REGISTRADA =
  "Para dejar la visita apuntada necesito el activo y tu disponibilidad (días y horario). Un gestor te dirá cuándo puede ser.";

/**
 * Cierre corto: «Gracias», «Perfecto, gracias», «Muchas gracias».
 * No cubre una petición nueva ni una pregunta.
 */
export function esAgradecimiento(texto: string): boolean {
  const crudo = texto.trim();
  if (!crudo || crudo.includes("?")) return false;
  const t = fold(crudo).replace(/[¡!.,;:]/g, " ").replace(/\s+/g, " ").trim();
  const palabras = t.split(" ").filter(Boolean);
  if (!palabras.length || palabras.length > 8) return false;
  if (/^NO\b/.test(t)) return false;
  if (!/\b(GRACIAS|AGRADECID[OA]|AGRADEZCO)\b/.test(t)) return false;
  if (/\b(QUIERO|NECESITO|PUEDES|PUEDO|DIME|CUENTAME|VISITAR|VERLO|OFREZCO|OFERTA|OFERTAR|CUANTO|CUESTA|BUSCO|ESTOY LIBRE)\b/.test(t)) {
    return false;
  }
  return true;
}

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

/**
 * Markdown de chat → formato de WhatsApp.
 * `**negrita**` pasa a `*negrita*`, se quitan encabezados `#` y
 * `[texto](url)` pasa a `texto url`. Las listas con «- » se dejan igual.
 */
export function aFormatoWhatsapp(texto: string): string {
  let s = texto.replace(/\r\n/g, "\n");
  s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1 $2");
  s = s.replace(/^#{1,6}\s+/gm, "");
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "*$1*");
  return s;
}
