/**
 * Textos que el asistente envía. Sin LLM: frases fijas con los datos
 * del activo. Cortas, en español y en tono cercano.
 *
 * El nombre del asistente es configurable con ASISTENTE_NOMBRE (default: Rubén).
 */

import { formatearPrecio, etiquetaNivel, type DemandaComprador, type NivelCruce } from "@/lib/cruce-demanda";
import {
  ETIQUETA_MODALIDAD,
  buscarRespuestaAprendida,
  fold,
  lineasRelevantes,
  lugarActivo,
  palabrasClave,
  resumenActivo,
  type FichaActivoAsistente,
} from "./conocimiento";
import type { TemaPregunta } from "./intenciones";

export const NOMBRE_ASISTENTE_DEFECTO = "Rubén";

export function nombreAsistenteConfigurado(env: Record<string, string | undefined> = process.env): string {
  return (env.ASISTENTE_NOMBRE ?? "").trim() || NOMBRE_ASISTENTE_DEFECTO;
}

export interface RespuestaActivo {
  /** Frases que el asistente sabe contestar. */
  partes: string[];
  /** Temas que no sabe y debe escalar. */
  sinRespuesta: TemaPregunta[];
  /** Encontró una respuesta guardada por el gestor. */
  aprendida: boolean;
}

const CLAVES_TEMA: Record<TemaPregunta, string[]> = {
  ocupacion: ["ocup", "libre", "inquilin", "posesi", "lanzamiento", "desaloj"],
  modalidad: ["npl", "cdr", "cesion", "cesión", "remate", "credito", "crédito"],
  precio: ["precio", "deuda", "importe", "€"],
  ubicacion: ["calle", "zona", "barrio", "ubicad", "metro", "cerca"],
  superficie: ["m2", "m²", "metros", "habitacion", "dormitorio", "baño", "bano"],
  visita: ["visita", "llaves", "ver el", "enseñ", "acceso"],
  documentacion: ["nota simple", "cargas", "registro", "ibi", "comunidad", "certificado", "document"],
  judicial: ["procedimiento", "subasta", "juzgado", "adjudica", "plazo", "hito", "lanzamiento"],
};

function fraseTema(f: FichaActivoAsistente, tema: TemaPregunta): string | null {
  switch (tema) {
    case "ocupacion": {
      // Si Información Adicional ya cuenta el detalle, no se repite.
      const detalle = f.ocupacionDetalle && !fold(f.informacionAdicional).includes(fold(f.ocupacionDetalle))
        ? ` (${f.ocupacionDetalle})`
        : "";
      if (f.ocupacion === "ocupado") return `Según nuestra información está ocupado${detalle}.`;
      if (f.ocupacion === "libre") return `Según nuestra información está libre de ocupantes${detalle}.`;
      return null;
    }
    case "modalidad":
      if (f.modalidad === "npl") {
        return `Es un NPL: lo que se compra es el crédito hipotecario${f.deuda ? ` (deuda de ${formatearPrecio(f.deuda)})` : ""}, no el inmueble directamente.`;
      }
      if (f.modalidad === "cdr") {
        return "Es una cesión de remate (CDR): se adquiere el derecho de remate de la subasta y, tras la adjudicación, el inmueble.";
      }
      return "Es una compraventa directa del inmueble.";
    case "precio":
      if (f.modalidad === "npl" && f.deuda) return `La deuda del crédito es de ${formatearPrecio(f.deuda)}. El precio de compra del crédito se negocia: puedes hacernos una oferta.`;
      if (f.precio) return `El precio publicado es ${formatearPrecio(f.precio)}. Se admiten ofertas.`;
      return "No tiene precio publicado: puedes hacernos una oferta y la trasladamos a la propiedad.";
    case "ubicacion":
      return `Está en ${lugarActivo(f)}.${f.url ? ` Ficha: ${f.url}` : ""}`;
    case "superficie":
      return f.superficie ? `Tiene ${f.superficie.toLocaleString("es-ES")} m² según catastro.` : null;
    case "judicial":
      if (f.hitoJudicial || f.proceso) {
        return `Situación del procedimiento: ${[f.proceso, f.hitoJudicial].filter(Boolean).join(" · ")}.`;
      }
      return null;
    case "visita":
    case "documentacion":
      return null;
    default:
      return null;
  }
}

/**
 * Contesta lo que se pueda con datos del activo e Información Adicional.
 * Lo que no sepa vuelve en `sinRespuesta` para escalarlo al gestor.
 */
export function responderSobreActivo(
  f: FichaActivoAsistente,
  pregunta: string,
  temas: TemaPregunta[],
): RespuestaActivo {
  const aprendida = buscarRespuestaAprendida(f.informacionAdicional, pregunta);
  if (aprendida) {
    return { partes: [aprendida.respuesta], sinRespuesta: [], aprendida: true };
  }
  const partes: string[] = [];
  const sinRespuesta: TemaPregunta[] = [];
  const usadas = new Set<string>();
  for (const tema of temas) {
    const frase = fraseTema(f, tema);
    const extras = lineasRelevantes(f.informacionAdicional, CLAVES_TEMA[tema]).filter((l) => !usadas.has(l));
    if (frase) partes.push(frase);
    for (const l of extras) {
      usadas.add(l);
      partes.push(l);
    }
    if (!frase && !extras.length) sinRespuesta.push(tema);
  }
  if (!temas.length) {
    const extras = lineasRelevantes(f.informacionAdicional, palabrasClave(pregunta).map((p) => p.toLowerCase()));
    partes.push(...extras);
  }
  return { partes, sinRespuesta, aprendida: false };
}

export function textoFichaBreve(f: FichaActivoAsistente): string {
  const lineas = [
    `${f.tipo} en ${lugarActivo(f)} (Ref. ${f.referencia}).`,
    `Modalidad: ${ETIQUETA_MODALIDAD[f.modalidad]}.`,
  ];
  if (f.ocupacion !== "desconocida") lineas.push(f.ocupacion === "ocupado" ? "Situación: ocupado." : "Situación: libre.");
  if (f.modalidad === "npl" && f.deuda) lineas.push(`Deuda: ${formatearPrecio(f.deuda)}.`);
  else if (f.precio) lineas.push(`Precio: ${formatearPrecio(f.precio)}.`);
  if (f.superficie) lineas.push(`Superficie: ${f.superficie.toLocaleString("es-ES")} m².`);
  if (f.url) lineas.push(f.url);
  return lineas.join("\n");
}

export function saludo(nombre: string | null, nombreAsistente?: string): string {
  const asistente = nombreAsistente ?? nombreAsistenteConfigurado();
  const quien = nombre ? `Hola ${nombre.split(" ")[0]}` : "Hola";
  return `${quien}, soy ${asistente}, de Unihabitat. Puedo contarte cualquier detalle de nuestros activos (si está ocupado, si es NPL o cesión de remate, precio, ubicación…) y tramitar tu oferta. ¿Sobre qué activo quieres información? Puedes pasarme la referencia o el enlace.`;
}

export const TEXTO_ESCALADO =
  "Eso no lo tengo confirmado. Lo consulto con el equipo de Unihabitat y te respondo por aquí en cuanto lo tengan.";

export const TEXTO_PIDE_ACTIVO =
  "¿De qué activo me hablas? Pásame la referencia (por ejemplo DEMO-WA-101) o el enlace de la ficha.";

export const TEXTO_HUMANO =
  "Claro. He avisado a un gestor de Unihabitat para que continúe contigo por aquí lo antes posible.";

export function textoConfirmarOferta(f: FichaActivoAsistente, importe: number): string {
  return `Para confirmar: quieres presentar una oferta de ${formatearPrecio(importe)} por ${f.tipo} en ${lugarActivo(f)} (Ref. ${f.referencia}). Unihabitat la revisará y la trasladará a la propiedad. ¿La envío? Responde SÍ o NO.`;
}

export function textoOfertaCreada(f: FichaActivoAsistente, importe: number): string {
  return `Hecho. Tu oferta de ${formatearPrecio(importe)} por la Ref. ${f.referencia} ya está registrada. Un gestor de Unihabitat la revisa y te contactará con la respuesta de la propiedad.`;
}

/* ------------------------------------------------------------------ */
/*  Mensajes proactivos                                                */
/* ------------------------------------------------------------------ */

/** Explica en una frase por qué el activo encaja con la demanda. */
export function motivoEncaje(f: FichaActivoAsistente, demanda: DemandaComprador, nivel: NivelCruce): string {
  const razones: string[] = [];
  const cats = demanda.categorias.filter((c) => f.categorias.concat(f.tipo).some((x) => fold(x).includes(fold(c)) || fold(c).includes(fold(x))));
  if (cats.length) razones.push(`buscas ${cats.map((c) => c.toLowerCase()).join(" / ")}`);
  if (nivel === "poblacion" && f.poblacion) razones.push(`en ${f.poblacion}`);
  else if ((nivel === "provincia" || nivel === "sin_categoria") && f.provincia) razones.push(`en la provincia de ${f.provincia}`);
  const importe = f.modalidad === "npl" ? f.deuda ?? f.precio : f.precio;
  if (importe && demanda.precioMax) razones.push(`y está dentro de tu presupuesto (hasta ${formatearPrecio(demanda.precioMax)})`);
  if (!razones.length) return etiquetaNivel(nivel);
  return razones.join(" ");
}

export function mensajeOportunidad(nombre: string, f: FichaActivoAsistente, motivo: string, nombreAsistente?: string): string {
  const asistente = nombreAsistente ?? nombreAsistenteConfigurado();
  const quien = nombre ? nombre.split(" ")[0] : "";
  return [
    `Hola${quien ? ` ${quien}` : ""}, soy ${asistente}, de Unihabitat. Acaba de entrar un activo que encaja con lo que buscas:`,
    resumenActivo(f),
    `Te lo propongo porque ${motivo}.`,
    "¿Quieres más detalles o presentar una oferta? Contesta a este mensaje.",
  ].join("\n");
}

export function mensajeUpsell(nombre: string, f: FichaActivoAsistente, origen: FichaActivoAsistente | null, nombreAsistente?: string): string {
  const asistente = nombreAsistente ?? nombreAsistenteConfigurado();
  const quien = nombre ? nombre.split(" ")[0] : "";
  const via = f.modalidad === "npl"
    ? "comprando el crédito (NPL), con un precio de entrada normalmente más bajo"
    : "mediante cesión de remate, adquiriendo el derecho de la subasta";
  const intro = origen
    ? `Hace poco preguntaste por el activo ocupado de ${lugarActivo(origen)} (Ref. ${origen.referencia}).`
    : "Hace poco te interesaste por un activo ocupado.";
  return [
    `Hola${quien ? ` ${quien}` : ""}, soy ${asistente}, de Unihabitat. ${intro}`,
    `Si te encaja ese perfil de inversión, tenemos otra vía en la misma zona: ${via}.`,
    resumenActivo(f),
    "¿Te cuento cómo funciona?",
  ].join("\n");
}
