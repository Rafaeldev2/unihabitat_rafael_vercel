/**
 * Detección de intención por reglas (sin LLM). Pensada para mensajes
 * cortos de WhatsApp en español.
 */

import { fold } from "./conocimiento";

export type TemaPregunta =
  | "ocupacion"
  | "modalidad"
  | "precio"
  | "ubicacion"
  | "superficie"
  | "visita"
  | "documentacion"
  | "judicial";

export type Intencion =
  | { tipo: "confirmar" }
  | { tipo: "cancelar" }
  | { tipo: "oferta"; importe: number | null }
  | { tipo: "humano" }
  | { tipo: "interes" }
  | { tipo: "buscar" }
  | { tipo: "saludo" }
  | { tipo: "pregunta"; temas: TemaPregunta[] };

const TEMAS: Array<[TemaPregunta, RegExp]> = [
  ["ocupacion", /OCUPAD|OKUPA|INQUILIN|LIBRE|VACI[OA]|POSESION|ALGUIEN VIVIENDO|VIVE ALGUIEN|HABITAD|DESALOJ|LANZAMIENTO/],
  ["modalidad", /\bNPL\b|\bCDR\b|CREDITO|CESION|REMATE|MODALIDAD|TIPO DE (OPERACION|ACTIVO|VENTA)|QUE SE COMPRA|COMO SE COMPRA|HIPOTECA/],
  ["precio", /PRECIO|CUANTO|CUESTA|VALE\b|IMPORTE|DEUDA|EUROS|VALOR/],
  ["ubicacion", /DONDE|UBICACION|DIRECCION|ZONA|CALLE|BARRIO|LOCALIZACION|MAPA/],
  ["superficie", /METROS|M2|M²|SUPERFICIE|TAMANO|GRANDE|HABITACION|DORMITORIO|BANO/],
  ["visita", /VISITA|VISITAR|VERLO|VER EL|ENSENAR|LLAVES|ACCESO AL/],
  ["documentacion", /NOTA SIMPLE|CARGAS|DOCUMENT|REGISTRO|CATASTR|IBI|COMUNIDAD|CERTIFICADO/],
  ["judicial", /PROCEDIMIENTO|JUDICIAL|SUBASTA|JUZGADO|ADJUDICA|PLAZO|PROCESO/],
];

/** «150.000», «150000 €», «150k», «150 mil», «1,2 millones». */
export function extraerImporte(texto: string): number | null {
  const t = fold(texto).replace(/€/g, " EUR ");
  const millones = /(\d+(?:[.,]\d+)?)\s*(MILLONES|MILLON|M\b)/.exec(t);
  if (millones) {
    const n = Number(millones[1].replace(",", "."));
    if (Number.isFinite(n) && n > 0) return Math.round(n * 1_000_000);
  }
  const miles = /(\d+(?:[.,]\d+)?)\s*(MIL\b|K\b)/.exec(t);
  if (miles) {
    const n = Number(miles[1].replace(",", "."));
    if (Number.isFinite(n) && n > 0) return Math.round(n * 1000);
  }
  const candidatos = t.match(/\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|\d{4,}(?:,\d{1,2})?/g) ?? [];
  const valores = candidatos
    .map((c) => Number(c.replace(/[.\s]/g, "").replace(",", ".")))
    .filter((n) => Number.isFinite(n) && n >= 1000 && n < 1_000_000_000);
  if (!valores.length) return null;
  return Math.max(...valores);
}

export function detectarTemas(texto: string): TemaPregunta[] {
  const t = fold(texto);
  return TEMAS.filter(([, re]) => re.test(t)).map(([tema]) => tema);
}

export function detectarIntencion(texto: string): Intencion {
  const t = fold(texto).replace(/[¡!¿?.,]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return { tipo: "saludo" };

  if (/^(SI|SII+|VALE|OK|CONFIRMO|CONFIRMADO|DE ACUERDO|ADELANTE|CORRECTO|PERFECTO|ENVIALA|ENVIALA YA|SI CONFIRMO)( .*)?$/.test(t) && t.split(" ").length <= 4) {
    return { tipo: "confirmar" };
  }
  if (/^(NO|NO GRACIAS|CANCELA|CANCELAR|MEJOR NO|ANULA|ANULAR)( .*)?$/.test(t) && t.split(" ").length <= 4) {
    return { tipo: "cancelar" };
  }
  if (/HABLAR CON (UNA PERSONA|ALGUIEN|UN AGENTE|UN GESTOR|UN HUMANO|UNIHABITAT)|LLAMAME|LLAMADME|ME LLAMAIS|QUE ME LLAME|PERSONA REAL|AGENTE HUMANO/.test(t)) {
    return { tipo: "humano" };
  }
  const importe = extraerImporte(texto);
  if (/OFREZCO|OFRECER|OFERTA|OFERTAR|PROPONGO|PROPUESTA DE|PUJO|PUJAR|PAGARIA|PAGO|DOY\b|PONGO\b/.test(t)) {
    if (importe != null || /HACER (UNA )?OFERTA|QUIERO OFERTAR|PRESENTAR (UNA )?OFERTA/.test(t)) {
      return { tipo: "oferta", importe };
    }
  }
  if (importe != null && t.replace(/[^A-Z]/g, "").length <= 6) {
    return { tipo: "oferta", importe };
  }
  const temas = detectarTemas(texto);
  if (temas.length) return { tipo: "pregunta", temas };
  if (/ME INTERESA|ESTOY INTERESAD|MAS INFO|MAS INFORMACION|CUENTAME|INFORMACION SOBRE|DETALLES/.test(t)) {
    return { tipo: "interes" };
  }
  if (/QUE TENEIS|QUE TIENEN|BUSCO|BUSCANDO|HAY ALGO|ALGUN (PISO|ACTIVO|INMUEBLE)|OPORTUNIDADES EN|DISPONIBLE EN/.test(t)) {
    return { tipo: "buscar" };
  }
  // Un saludo corto; si trae una pregunta ("Buenas, ¿incluye garaje?") se trata como pregunta.
  if (/^(HOLA|BUENAS|BUENOS DIAS|BUENAS TARDES|BUENAS NOCHES|HEY|SALUDOS)\b/.test(t) && t.split(" ").length <= 5 && !texto.includes("?")) {
    return { tipo: "saludo" };
  }
  return { tipo: "pregunta", temas: [] };
}
