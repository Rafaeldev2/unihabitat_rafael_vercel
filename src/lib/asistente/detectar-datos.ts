/**
 * Detección de datos nuevos en mensajes del gestor para proponer
 * actualizaciones a la ficha del activo. No escribe directamente: crea
 * propuestas que el admin aprueba o descarta.
 *
 * Ejemplos de frases que detecta:
 * - "El precio es 150.000 €"
 * - "Tiene plaza de garaje"
 * - "Está ocupado por inquilinos"
 * - "La comunidad es de 80 €/mes"
 */

import { extraerImporte } from "./intenciones";
import { fold } from "./conocimiento";

export type TipoDatoDetectado =
  | "precio"
  | "ocupacion"
  | "caracteristica"
  | "comunidad"
  | "ibi"
  | "visita"
  | "otro";

export interface DatoDetectado {
  tipo: TipoDatoDetectado;
  valor: string;
  valorNumerico?: number;
  confianza: "alta" | "media" | "baja";
  textoOriginal: string;
}

export interface ResultadoDeteccion {
  datos: DatoDetectado[];
  textoParaInformacionAdicional: string | null;
}

const PATRONES_PRECIO = [
  /(?:el\s+)?(?:nuevo\s+)?precio\s+(?:de(?:l)?\s+(?:activo\s+|inmueble\s+|piso\s+|vivienda\s+)?[A-Za-z0-9][\w-]*\s+)?(?:es|ser[aá]|queda|publicado)\s+(?:de\s+|en\s+)?(\d[\d.,]*\s*(?:€|euros?|k|mil)?)/i,
  /(?:lo\s+)?(?:vendemos|publicamos|ofrecemos)\s+(?:a|en|por)\s+(\d[\d.,]*\s*(?:€|euros?|k|mil)?)/i,
  /precio\s*:\s*(\d[\d.,]*\s*(?:€|euros?|k|mil)?)/i,
];

const PATRONES_OCUPACION = [
  { re: /est[aá]\s+(?:ocupado|habitado)/i, valor: "Ocupado", detalle: null as string | null },
  { re: /est[aá]\s+(?:libre|vac[ií]o|desocupado|deshabitado)/i, valor: "Libre", detalle: null },
  { re: /(?:tiene|hay)\s+(?:un\s+)?(?:inquilino|arrendatario|ocupante)/i, valor: "Ocupado", detalle: "con inquilino" },
  { re: /(?:sin\s+ocupantes?|sin\s+inquilinos?)/i, valor: "Libre", detalle: "sin ocupantes" },
  { re: /(?:ocupado|habitado)\s+(?:por|con)\s+([^.,:]+)/i, valor: "Ocupado", detalle: null },
];

const PATRONES_CARACTERISTICA = [
  /(?:tiene|incluye|dispone\s+de|con)\s+(?:una?\s+)?(?:plaza\s+de\s+)?(?:garaje|parking|aparcamiento)/i,
  /(?:tiene|incluye|dispone\s+de|con)\s+(?:un?\s+)?(?:trastero|almac[eé]n)/i,
  /(?:tiene|hay)\s+(?:ascensor)/i,
  /(?:no\s+tiene|sin)\s+(?:ascensor)/i,
  /(\d+)\s*(?:dormitorios?|habitaciones?)/i,
  /(\d+)\s*(?:ba[nñ]os?)/i,
  /(?:tiene|incluye|con)\s+(?:terraza|balc[oó]n|patio|jard[ií]n)/i,
  /(?:orientaci[oó]n|orient\.?)\s*:?\s*(norte|sur|este|oeste|n|s|e|o)/i,
  /(?:a[nñ]o\s+(?:de\s+)?(?:construcci[oó]n|obra)|construido\s+en)\s*:?\s*(\d{4})/i,
];

const PATRON_COMUNIDAD = /(?:comunidad|gastos?\s+(?:de\s+)?comunidad)\s*(?:es|:)?\s*(?:de\s+)?(\d[\d.,]*)\s*(?:€|euros?)?\s*(?:\/?\s*mes)?/i;
const PATRON_IBI = /ibi\s*(?:es|:)?\s*(?:de\s+)?(\d[\d.,]*)\s*(?:€|euros?)?\s*(?:\/?\s*a[nñ]o)?/i;
const PATRON_VISITA = /(?:se\s+puede|se\s+podr[aá]|es\s+posible)\s+(?:visitar|ver|acceder|entrar)/i;
const PATRON_NO_VISITA = /(?:no\s+se\s+puede|no\s+es\s+posible)\s+(?:visitar|ver|acceder|entrar)/i;

function extraerPrecio(texto: string): DatoDetectado | null {
  for (const re of PATRONES_PRECIO) {
    const m = re.exec(texto);
    if (m) {
      const importe = extraerImporte(m[1]);
      if (importe && importe >= 1000) {
        return {
          tipo: "precio",
          valor: `${importe.toLocaleString("es-ES")} €`,
          valorNumerico: importe,
          confianza: "alta",
          textoOriginal: m[0],
        };
      }
    }
  }
  return null;
}

function extraerOcupacion(texto: string): DatoDetectado | null {
  for (const { re, valor, detalle } of PATRONES_OCUPACION) {
    const m = re.exec(texto);
    if (m) {
      let det = detalle;
      if (!det && m[1]) det = m[1].trim();
      return {
        tipo: "ocupacion",
        valor: det ? `${valor} (${det})` : valor,
        confianza: "alta",
        textoOriginal: m[0],
      };
    }
  }
  return null;
}

function extraerCaracteristicas(texto: string): DatoDetectado[] {
  const datos: DatoDetectado[] = [];
  for (const re of PATRONES_CARACTERISTICA) {
    const m = re.exec(texto);
    if (m) {
      datos.push({
        tipo: "caracteristica",
        valor: m[0].trim(),
        confianza: "media",
        textoOriginal: m[0],
      });
    }
  }
  return datos;
}

function extraerComunidad(texto: string): DatoDetectado | null {
  const m = PATRON_COMUNIDAD.exec(texto);
  if (m) {
    const v = Number(m[1].replace(/\./g, "").replace(",", "."));
    if (Number.isFinite(v) && v > 0) {
      return {
        tipo: "comunidad",
        valor: `${v.toLocaleString("es-ES")} €/mes`,
        valorNumerico: v,
        confianza: "alta",
        textoOriginal: m[0],
      };
    }
  }
  return null;
}

function extraerIbi(texto: string): DatoDetectado | null {
  const m = PATRON_IBI.exec(texto);
  if (m) {
    const v = Number(m[1].replace(/\./g, "").replace(",", "."));
    if (Number.isFinite(v) && v > 0) {
      return {
        tipo: "ibi",
        valor: `${v.toLocaleString("es-ES")} €/año`,
        valorNumerico: v,
        confianza: "alta",
        textoOriginal: m[0],
      };
    }
  }
  return null;
}

function extraerVisita(texto: string): DatoDetectado | null {
  if (PATRON_NO_VISITA.test(texto)) {
    return {
      tipo: "visita",
      valor: "No se puede visitar",
      confianza: "media",
      textoOriginal: texto.match(PATRON_NO_VISITA)?.[0] ?? "",
    };
  }
  if (PATRON_VISITA.test(texto)) {
    return {
      tipo: "visita",
      valor: "Se puede visitar",
      confianza: "media",
      textoOriginal: texto.match(PATRON_VISITA)?.[0] ?? "",
    };
  }
  return null;
}

export function detectarDatosEnMensaje(texto: string): ResultadoDeteccion {
  const datos: DatoDetectado[] = [];

  const precio = extraerPrecio(texto);
  if (precio) datos.push(precio);

  const ocupacion = extraerOcupacion(texto);
  if (ocupacion) datos.push(ocupacion);

  const comunidad = extraerComunidad(texto);
  if (comunidad) datos.push(comunidad);

  const ibi = extraerIbi(texto);
  if (ibi) datos.push(ibi);

  const visita = extraerVisita(texto);
  if (visita) datos.push(visita);

  datos.push(...extraerCaracteristicas(texto));

  if (!datos.length) {
    return { datos: [], textoParaInformacionAdicional: null };
  }

  const lineas = datos
    .filter((d) => d.confianza !== "baja")
    .map((d) => {
      switch (d.tipo) {
        case "precio":
          return `Precio: ${d.valor}`;
        case "ocupacion":
          return `Ocupación: ${d.valor}`;
        case "comunidad":
          return `Comunidad: ${d.valor}`;
        case "ibi":
          return `IBI: ${d.valor}`;
        case "visita":
          return d.valor;
        case "caracteristica":
          return d.valor;
        default:
          return d.valor;
      }
    });

  return {
    datos,
    textoParaInformacionAdicional: lineas.length ? lineas.join(". ") + "." : null,
  };
}

export function tieneConfidencia(datos: DatoDetectado[], umbral: "alta" | "media" | "baja" = "media"): boolean {
  const niveles: Record<string, number> = { alta: 3, media: 2, baja: 1 };
  const min = niveles[umbral];
  return datos.some((d) => niveles[d.confianza] >= min);
}

export function formatearDatosParaPanel(datos: DatoDetectado[]): string {
  return datos.map((d) => `• ${d.tipo}: ${d.valor}`).join("\n");
}
