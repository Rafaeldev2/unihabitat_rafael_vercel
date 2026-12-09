/**
 * Motor de reglas del asistente. Decide la respuesta a un mensaje
 * entrante usando herramientas inyectadas (`PuertoMotor`), así se prueba
 * sin base de datos y un agente externo puede usar las mismas piezas.
 */

import { formatearPrecio } from "@/lib/cruce-demanda";
import { fold, resumenActivo, type FichaActivoAsistente } from "./conocimiento";
import { obtenerConocimientoFallback } from "./conocimiento-base";
import { detectarIntencion, detectarTemas, type Intencion } from "./intenciones";
import {
  TEXTO_ESCALADO,
  TEXTO_HUMANO,
  TEXTO_PIDE_ACTIVO,
  responderSobreActivo,
  saludo,
  textoConfirmarOferta,
  textoFichaBreve,
  textoOfertaCreada,
} from "./respuestas";

export interface ContextoConversacion {
  ofertaPendiente?: { assetId: string; importe: number } | null;
  /** Último activo ocupado por el que preguntó (origen del upsell). */
  activoOcupadoId?: string | null;
  canal?: "whatsapp" | "simulador";
  /** Nombre de perfil que manda Meta en el webhook. */
  nombrePerfil?: string | null;
  /** La app de WhatsApp Business puso la conversación en modo humano. */
  humanoAutomatico?: boolean;
  /** ISO hasta el que el modo humano automático sigue vigente. */
  humanoHasta?: string | null;
  [key: string]: unknown;
}

export interface EstadoConversacion {
  id: string;
  telefono: string;
  compradorId: string | null;
  nombreComprador: string | null;
  modo: "bot" | "humano";
  ultimoAssetId: string | null;
  etiquetas: string[];
  contexto: ContextoConversacion;
  /** Último mensaje del comprador. Fuera de 24 h un texto libre no sale a WhatsApp. */
  ultimoEntranteAt?: string | null;
}

export type AccionMotor =
  | { tipo: "pregunta_escalada"; preguntaId: string; assetId: string | null }
  | { tipo: "oferta_creada"; ofertaId: string; assetId: string; importe: number }
  | { tipo: "oferta_pendiente_confirmacion"; assetId: string; importe: number }
  | { tipo: "aviso_gestor"; motivo: string }
  | { tipo: "interes_registrado"; assetId: string }
  | { tipo: "solicitud_visita_creada"; visitaId: string; assetId: string };

export interface PuertoMotor {
  /** Activo citado en el texto (referencia, id o enlace). */
  resolverActivo(texto: string): Promise<FichaActivoAsistente | null>;
  fichaActivo(assetId: string): Promise<FichaActivoAsistente | null>;
  buscarActivos(texto: string, limite: number): Promise<FichaActivoAsistente[]>;
  escalarPregunta(input: {
    conversacion: EstadoConversacion;
    assetId: string | null;
    pregunta: string;
  }): Promise<{ id: string }>;
  crearOferta(input: {
    conversacion: EstadoConversacion;
    assetId: string;
    importe: number;
    textoOriginal: string;
  }): Promise<{ ok: true; ofertaId: string } | { ok: false; error: string }>;
  marcarInteres?(input: { compradorId: string; assetId: string }): Promise<void>;
  /** Crea una solicitud de visita pendiente para el gestor. */
  crearSolicitudVisita?(input: {
    conversacion: EstadoConversacion;
    assetId: string;
    disponibilidad: string;
  }): Promise<{ id: string }>;
  /** Busca una entrada de conocimiento por clave (desde la tabla, con fallback). */
  buscarConocimiento?(clave: string): Promise<{ titulo: string; contenido: string } | null>;
}

export interface DecisionMotor {
  respuesta: string | null;
  assetId: string | null;
  contexto: ContextoConversacion;
  etiquetas: string[];
  acciones: AccionMotor[];
  intencion: Intencion["tipo"] | "modo_humano";
}

function conEtiqueta(etiquetas: string[], nueva: string): string[] {
  return etiquetas.includes(nueva) ? etiquetas : [...etiquetas, nueva];
}

export async function decidirRespuesta(
  conv: EstadoConversacion,
  texto: string,
  puerto: PuertoMotor,
): Promise<DecisionMotor> {
  const contexto: ContextoConversacion = { ...conv.contexto };
  let etiquetas = [...conv.etiquetas];
  const acciones: AccionMotor[] = [];

  if (conv.modo === "humano") {
    return { respuesta: null, assetId: conv.ultimoAssetId, contexto, etiquetas, acciones, intencion: "modo_humano" };
  }

  const intencion = detectarIntencion(texto);
  const citado = await puerto.resolverActivo(texto);
  let activo: FichaActivoAsistente | null = citado;
  if (!activo && conv.ultimoAssetId) activo = await puerto.fichaActivo(conv.ultimoAssetId);
  const assetId = activo?.id ?? null;

  const fin = (respuesta: string | null, tipo: DecisionMotor["intencion"] = intencion.tipo): DecisionMotor => ({
    respuesta,
    assetId,
    contexto,
    etiquetas,
    acciones,
    intencion: tipo,
  });

  // 1) Oferta pendiente de confirmar.
  const pendiente = contexto.ofertaPendiente ?? null;
  if (pendiente && intencion.tipo === "confirmar") {
    contexto.ofertaPendiente = null;
    const ficha = await puerto.fichaActivo(pendiente.assetId);
    if (!ficha) return fin("No encuentro ese activo. Un gestor revisará tu oferta y te escribirá.");
    const res = await puerto.crearOferta({
      conversacion: conv,
      assetId: ficha.id,
      importe: pendiente.importe,
      textoOriginal: texto,
    });
    if (!res.ok) {
      acciones.push({ tipo: "aviso_gestor", motivo: res.error });
      return { ...fin(`No he podido registrarla: ${res.error}. Un gestor de Unihabitat te escribirá.`), assetId: ficha.id };
    }
    acciones.push({ tipo: "oferta_creada", ofertaId: res.ofertaId, assetId: ficha.id, importe: pendiente.importe });
    return { ...fin(textoOfertaCreada(ficha, pendiente.importe)), assetId: ficha.id };
  }
  if (pendiente && intencion.tipo === "cancelar") {
    contexto.ofertaPendiente = null;
    return fin("De acuerdo, no la envío. Si quieres otra cifra, dímela.");
  }
  if (pendiente && intencion.tipo !== "oferta") contexto.ofertaPendiente = null;

  switch (intencion.tipo) {
    case "saludo":
      if (citado) return fin(`${saludo(conv.nombreComprador)}\n\n${textoFichaBreve(citado)}`);
      return fin(saludo(conv.nombreComprador));

    case "confirmar":
    case "cancelar":
      return fin("Perfecto. ¿Quieres algo más sobre este u otro activo?");

    case "humano": {
      const q = await puerto.escalarPregunta({
        conversacion: conv,
        assetId,
        pregunta: `El comprador pide hablar con una persona: «${texto.trim()}»`,
      });
      acciones.push({ tipo: "pregunta_escalada", preguntaId: q.id, assetId });
      acciones.push({ tipo: "aviso_gestor", motivo: "pide hablar con una persona" });
      return fin(TEXTO_HUMANO);
    }

    case "oferta": {
      if (!activo) return fin(`Genial. ${TEXTO_PIDE_ACTIVO}`);
      if (intencion.importe == null) {
        return fin(`¿Qué importe quieres ofrecer por la Ref. ${activo.referencia}? Por ejemplo: «ofrezco 120.000 €».`);
      }
      if (!conv.compradorId) {
        const q = await puerto.escalarPregunta({
          conversacion: conv,
          assetId: activo.id,
          pregunta: `Contacto sin ficha de comprador quiere ofertar ${formatearPrecio(intencion.importe)} por ${activo.referencia}`,
        });
        acciones.push({ tipo: "pregunta_escalada", preguntaId: q.id, assetId: activo.id });
        return fin("Para presentar una oferta necesitamos darte de alta como comprador. Un gestor de Unihabitat te escribe ahora mismo para completarlo.");
      }
      contexto.ofertaPendiente = { assetId: activo.id, importe: intencion.importe };
      acciones.push({ tipo: "oferta_pendiente_confirmacion", assetId: activo.id, importe: intencion.importe });
      return fin(textoConfirmarOferta(activo, intencion.importe));
    }

    case "interes": {
      if (!activo) return fin(TEXTO_PIDE_ACTIVO);
      if (conv.compradorId && puerto.marcarInteres) {
        await puerto.marcarInteres({ compradorId: conv.compradorId, assetId: activo.id });
        acciones.push({ tipo: "interes_registrado", assetId: activo.id });
      }
      if (activo.ocupacion === "ocupado") {
        etiquetas = conEtiqueta(etiquetas, "interes_ocupado");
        contexto.activoOcupadoId = activo.id;
      }
      return fin(`${textoFichaBreve(activo)}\n\n¿Tienes alguna pregunta o quieres presentar una oferta?`);
    }

    case "buscar": {
      const lista = await puerto.buscarActivos(texto, 3);
      if (!lista.length) {
        return fin("Ahora mismo no tengo publicado nada que encaje con eso. Si me dices zona, tipo de activo y presupuesto, se lo paso al equipo para avisarte.");
      }
      return fin(`Esto es lo que tenemos ahora:\n${lista.map((f) => `• ${resumenActivo(f)}`).join("\n")}\n\n¿Te cuento más de alguno?`);
    }

    case "pregunta":
    default: {
      // Pregunta general («¿qué es una cesión de remate?») sin activo citado: se
      // contesta con la base de conocimiento, no con el último activo.
      if (!citado) {
        const t = fold(texto);
        const general = /\b(QUE (ES|SON|SIGNIFICA)|EXPLICA|EXPLICAME|EN QUE CONSISTE)\b/.test(t);
        const clave = /\bNPL\b/.test(t) ? "npl" : /\b(CDR|CESION DE REMATE)\b/.test(t) ? "cdr" : /\bREO\b/.test(t) ? "reo" : null;
        if (general && clave) {
          const conocimiento = puerto.buscarConocimiento
            ? await puerto.buscarConocimiento(clave)
            : obtenerConocimientoFallback(clave);
          if (conocimiento) return fin(`${conocimiento.contenido}\n\n¿Quieres que te cuente algún activo de este tipo?`);
        }
      }
      const temas = intencion.tipo === "pregunta" ? intencion.temas : detectarTemas(texto);

      // Detectar solicitud de visita con disponibilidad
      if (temas.includes("visita") && activo && puerto.crearSolicitudVisita) {
        const disponibilidad = extraerDisponibilidad(texto);
        if (disponibilidad) {
          const v = await puerto.crearSolicitudVisita({
            conversacion: conv,
            assetId: activo.id,
            disponibilidad,
          });
          acciones.push({ tipo: "solicitud_visita_creada", visitaId: v.id, assetId: activo.id });
          return fin(`Perfecto, apunto tu disponibilidad: ${disponibilidad}. Un gestor de Unihabitat te confirma la visita a la Ref. ${activo.referencia} lo antes posible.`);
        }
      }

      if (!activo) {
        if (!temas.length) {
          const q = await puerto.escalarPregunta({ conversacion: conv, assetId: null, pregunta: texto.trim() });
          acciones.push({ tipo: "pregunta_escalada", preguntaId: q.id, assetId: null });
          return fin(TEXTO_ESCALADO);
        }
        return fin(TEXTO_PIDE_ACTIVO);
      }
      if (temas.includes("ocupacion") && activo.ocupacion === "ocupado") {
        etiquetas = conEtiqueta(etiquetas, "interes_ocupado");
        contexto.activoOcupadoId = activo.id;
      }
      const r = responderSobreActivo(activo, texto, temas);
      const partes = [...r.partes];
      if (r.sinRespuesta.length || !partes.length) {
        const q = await puerto.escalarPregunta({ conversacion: conv, assetId: activo.id, pregunta: texto.trim() });
        acciones.push({ tipo: "pregunta_escalada", preguntaId: q.id, assetId: activo.id });
        partes.push(TEXTO_ESCALADO);
      }
      const cabecera = citado && citado.id !== conv.ultimoAssetId ? `Sobre la Ref. ${activo.referencia}: ` : "";
      return fin(`${cabecera}${partes.join("\n")}`);
    }
  }
}

/**
 * Solicitud de visita con disponibilidad, la misma detección que usa el
 * motor de reglas antes de crear la fila.
 */
export function disponibilidadDeVisita(texto: string): string | null {
  if (!detectarTemas(texto).includes("visita")) return null;
  return extraerDisponibilidad(texto);
}

/** Extrae texto de disponibilidad del usuario (días, horas, etc.). */
export function extraerDisponibilidad(texto: string): string | null {
  const t = texto.toLowerCase();
  const patrones = [
    /estoy\s+libre\s+(.+?)(?:\.|$)/i,
    /puedo\s+(?:el|los|la|las)?\s*(.+?)(?:\.|$)/i,
    /(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)[\s,yeo]+(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|por la ma[nñ]ana|por la tarde|por la noche|a partir de|antes de|despu[eé]s de|de \d|a las \d|\d{1,2}[:.h]\d{0,2})*/i,
    /(?:ma[nñ]ana|tarde|noche)s?\s+(?:de\s+)?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|cualquier d[ií]a|todos los d[ií]as)/i,
    /cualquier\s+(?:d[ií]a|momento|hora)/i,
    /(?:a\s+partir\s+de\s+las?\s+)?\d{1,2}[:.h]?\d{0,2}\s*(?:de la ma[nñ]ana|de la tarde)?/i,
  ];
  for (const p of patrones) {
    const m = p.exec(t);
    if (m) return m[0].trim();
  }
  if (/\b(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|ma[nñ]ana|tarde)\b/.test(t)) {
    const frases = t.split(/[,.;]+/).filter((f) => /\b(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|ma[nñ]ana|tarde|libre|puedo|estoy)\b/.test(f));
    if (frases.length) return frases.join(", ").trim();
  }
  return null;
}
