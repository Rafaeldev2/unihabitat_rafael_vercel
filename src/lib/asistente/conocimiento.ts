/**
 * Conocimiento del asistente sobre un activo: modalidad (NPL, cesión de
 * remate, venta), ocupación y respuestas aprendidas en Información Adicional.
 * Funciones puras: no tocan la base. Las usa el motor de reglas, las
 * herramientas para agentes externos y los tests.
 */

import { formatearPrecio } from "@/lib/cruce-demanda";

export type ModalidadActivo = "npl" | "cdr" | "venta";
export type OcupacionActivo = "ocupado" | "libre" | "desconocida";

export interface FichaActivoAsistente {
  id: string;
  referencia: string;
  publicSlug: string | null;
  tipo: string;
  poblacion: string;
  provincia: string;
  superficie: number | null;
  precio: number | null;
  deuda: number | null;
  categorias: string[];
  modalidad: ModalidadActivo;
  ocupacion: OcupacionActivo;
  ocupacionDetalle: string | null;
  proceso: string | null;
  hitoJudicial: string | null;
  situacion: string | null;
  publicado: boolean;
  descripcion: string;
  informacionAdicional: string;
  url: string | null;
}

export interface FilaActivoAsistente {
  id: string;
  referencia?: string | null;
  public_slug?: string | null;
  tip?: string | null;
  pob?: string | null;
  prov?: string | null;
  sqm?: number | string | null;
  precio?: number | string | null;
  pub?: boolean | null;
  descr?: string | null;
}

export interface FilaCargaAsistente {
  categoria?: string | null;
  tipologia?: string | null;
  deuda?: number | string | null;
  proceso?: string | null;
  hito_judicial?: string | null;
  info_ocupantes?: string | null;
  fase_interna?: string | null;
}

/** Mayúsculas sin tildes, para comparar textos libres del Excel. */
export function fold(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

function limpio(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (!v || v === "—" || v === "-" || v === "–") return "";
  return v;
}

function numero(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function modalidadDesdeCategorias(categorias: string[]): ModalidadActivo {
  const folded = categorias.map(fold);
  if (folded.some((c) => c === "NPL" || c.includes("CREDITO") || c.includes("NPL"))) return "npl";
  if (folded.some((c) => c === "CDR" || c.includes("CESION") || c.includes("REMATE"))) return "cdr";
  return "venta";
}

const RE_OCUPADO = /OCUPAD|OKUPA|INQUILIN|ARRENDAT|CON OCUPANTES|MORADOR/;
const RE_LIBRE = /LIBRE|VACI[OA]|DESOCUPAD|SIN OCUPANTES|DESHABITAD/;

export function ocupacionDesdeDatos(
  infoOcupantes: string[],
  categorias: string[],
): { ocupacion: OcupacionActivo; detalle: string | null } {
  for (const raw of infoOcupantes) {
    const texto = limpio(raw);
    if (!texto) continue;
    const f = fold(texto);
    if (/SIN OCUPANTES|DESOCUPAD/.test(f)) return { ocupacion: "libre", detalle: texto };
    if (RE_OCUPADO.test(f)) return { ocupacion: "ocupado", detalle: texto };
    if (RE_LIBRE.test(f)) return { ocupacion: "libre", detalle: texto };
  }
  const cats = categorias.map(fold);
  if (cats.some((c) => RE_OCUPADO.test(c))) return { ocupacion: "ocupado", detalle: null };
  if (cats.some((c) => c === "LIBRE")) return { ocupacion: "libre", detalle: null };
  return { ocupacion: "desconocida", detalle: null };
}

export function construirFicha(
  row: FilaActivoAsistente,
  cargas: FilaCargaAsistente[],
  informacionAdicional: string,
  origenPublico: string | null,
): FichaActivoAsistente {
  const categorias = cargas
    .flatMap((c) => [limpio(c.categoria), limpio(c.tipologia)])
    .filter(Boolean);
  const { ocupacion, detalle } = ocupacionDesdeDatos(
    cargas.map((c) => c.info_ocupantes ?? ""),
    categorias,
  );
  const deudas = cargas.map((c) => numero(c.deuda)).filter((n): n is number => n != null && n > 0);
  const primera = cargas[0];
  const slug = limpio(row.public_slug) || null;
  const base = (origenPublico ?? "").replace(/\/+$/, "");
  return {
    id: row.id,
    referencia: limpio(row.referencia) || row.id,
    publicSlug: slug,
    tipo: limpio(row.tip) || "Inmueble",
    poblacion: limpio(row.pob),
    provincia: limpio(row.prov),
    superficie: numero(row.sqm),
    precio: numero(row.precio),
    deuda: deudas.length ? deudas.reduce((a, b) => a + b, 0) : null,
    categorias,
    modalidad: modalidadDesdeCategorias(categorias),
    ocupacion,
    ocupacionDetalle: detalle,
    proceso: limpio(primera?.proceso) || null,
    hitoJudicial: limpio(primera?.hito_judicial) || null,
    situacion: limpio(primera?.fase_interna) || null,
    publicado: row.pub === true,
    descripcion: limpio(row.descr),
    informacionAdicional: informacionAdicional ?? "",
    url: base ? `${base}/portal/inmueble/${encodeURIComponent(slug ?? row.id)}` : null,
  };
}

export const ETIQUETA_MODALIDAD: Record<ModalidadActivo, string> = {
  npl: "NPL (compra del crédito)",
  cdr: "Cesión de remate (CDR)",
  venta: "Compraventa directa",
};

export function lugarActivo(f: Pick<FichaActivoAsistente, "poblacion" | "provincia">): string {
  const pob = f.poblacion.trim();
  const prov = f.provincia.trim();
  if (pob && prov && fold(pob) !== fold(prov)) return `${pob} (${prov})`;
  return pob || prov || "España";
}

/** Línea corta para listar el activo en un chat. */
export function resumenActivo(f: FichaActivoAsistente): string {
  const importe = f.modalidad === "npl" && f.deuda
    ? `deuda ${formatearPrecio(f.deuda)}`
    : f.precio
      ? formatearPrecio(f.precio)
      : "precio a consultar";
  const ocup = f.ocupacion === "ocupado" ? ", ocupado" : f.ocupacion === "libre" ? ", libre" : "";
  return `${f.tipo} en ${lugarActivo(f)} · ${ETIQUETA_MODALIDAD[f.modalidad]}${ocup} · ${importe} · Ref. ${f.referencia}`;
}

/* ------------------------------------------------------------------ */
/*  Respuestas aprendidas (bloques P:/R: en Información Adicional)     */
/* ------------------------------------------------------------------ */

export interface RespuestaAprendida {
  pregunta: string;
  respuesta: string;
}

const STOPWORDS = new Set([
  "EL", "LA", "LOS", "LAS", "UN", "UNA", "UNOS", "UNAS", "DE", "DEL", "AL", "A", "Y", "O", "U",
  "EN", "ES", "SE", "QUE", "QUE?", "POR", "PARA", "CON", "SIN", "SU", "SUS", "LO", "LE", "LES",
  "ME", "MI", "TE", "TU", "HAY", "ESTE", "ESTA", "ESO", "ESA", "ESE", "ESTO", "COMO", "CUAL",
  "PISO", "ACTIVO", "INMUEBLE", "VIVIENDA", "HOLA", "BUENAS", "GRACIAS", "PUEDO", "PUEDE",
  "SABER", "QUERIA", "QUISIERA", "TIENE", "TIENEN", "ESTA", "SI", "NO", "MAS", "MUY", "YA",
  "REF", "REFERENCIA", "DONDE", "CUANDO",
]);

/** Palabras con contenido, normalizadas. Raíz simple para plurales. */
export function palabrasClave(texto: string): string[] {
  const tokens = fold(texto)
    .replace(/[^A-Z0-9Ñ ]/g, " ")
    .split(" ")
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
    .map((t) => (t.length > 4 && t.endsWith("ES") ? t.slice(0, -2) : t.length > 3 && t.endsWith("S") ? t.slice(0, -1) : t));
  return [...new Set(tokens)];
}

/**
 * Bloques «P: … / R: …» guardados cuando el gestor responde una pregunta
 * escalada. Es la memoria del asistente.
 */
export function extraerRespuestasAprendidas(info: string): RespuestaAprendida[] {
  const out: RespuestaAprendida[] = [];
  const lineas = (info ?? "").split(/\r?\n/);
  let pregunta: string | null = null;
  let respuesta: string[] = [];
  const cerrar = () => {
    if (pregunta && respuesta.length) {
      out.push({ pregunta, respuesta: respuesta.join(" ").trim() });
    }
    pregunta = null;
    respuesta = [];
  };
  for (const linea of lineas) {
    const t = linea.trim();
    const p = /^P:\s*(.+)$/i.exec(t);
    const r = /^R:\s*(.+)$/i.exec(t);
    if (p) {
      cerrar();
      pregunta = p[1].trim();
      continue;
    }
    if (r && pregunta) {
      respuesta.push(r[1].trim());
      continue;
    }
    if (pregunta && respuesta.length && t && !t.startsWith("(")) {
      respuesta.push(t);
      continue;
    }
    if (!t) cerrar();
  }
  cerrar();
  return out;
}

export function similitud(a: string, b: string): number {
  const pa = new Set(palabrasClave(a));
  const pb = new Set(palabrasClave(b));
  if (!pa.size || !pb.size) return 0;
  let comunes = 0;
  for (const p of pa) if (pb.has(p)) comunes += 1;
  return comunes / Math.min(pa.size, pb.size);
}

/** Respuesta aprendida que encaja con la pregunta (umbral 0,5 sobre la pregunta más corta). */
export function buscarRespuestaAprendida(info: string, pregunta: string): RespuestaAprendida | null {
  let mejor: { r: RespuestaAprendida; score: number } | null = null;
  for (const r of extraerRespuestasAprendidas(info)) {
    const score = similitud(r.pregunta, pregunta);
    if (score >= 0.5 && (!mejor || score > mejor.score)) mejor = { r, score };
  }
  return mejor?.r ?? null;
}

/** Líneas de Información Adicional (sin los bloques P/R) que mencionan alguna palabra. */
export function lineasRelevantes(info: string, claves: string[]): string[] {
  if (!claves.length) return [];
  const raices = claves.map(fold);
  return (info ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^[PR]:/i.test(l) && !l.startsWith("("))
    .filter((l) => {
      const f = fold(l);
      return raices.some((r) => f.includes(r));
    })
    .slice(0, 3);
}

/** Texto que se añade a Información Adicional cuando el gestor responde. */
export function bloqueRespuestaAprendida(input: {
  pregunta: string;
  respuesta: string;
  autor: string;
  fecha: Date;
}): string {
  const fecha = input.fecha.toISOString().slice(0, 10);
  const p = input.pregunta.replace(/\s+/g, " ").trim();
  const r = input.respuesta.replace(/\s+/g, " ").trim();
  return `P: ${p}\nR: ${r}\n(Respondido por ${input.autor} el ${fecha} vía asistente WhatsApp)`;
}

export function anadirRespuestaAprendida(infoActual: string, bloque: string): string {
  const base = (infoActual ?? "").trimEnd();
  return base ? `${base}\n\n${bloque}` : bloque;
}
