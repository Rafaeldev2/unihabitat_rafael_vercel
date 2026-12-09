/**
 * Trabajo del webhook, después del 200 a Meta: estados de entrega,
 * ecos de la app de WhatsApp Business y mensajes del comprador.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { WhatsappEnv } from "@/lib/whatsapp";
import {
  cuerpoAlmacenado,
  estadoEntregaGana,
  minutosEcoHumano,
  planModoTrasEco,
  type EcoGestorWhatsapp,
  type EstadoEntregaWhatsapp,
  type EventosWebhookWhatsapp,
  type MensajeWhatsappEntrante,
} from "@/lib/whatsapp-eventos";
import { atenderMensaje } from "./atender";
import { guardarMensaje, obtenerConversacion } from "./servicio";

async function aplicarEstadoEntrega(sb: SupabaseClient, estado: EstadoEntregaWhatsapp): Promise<void> {
  const { data, error } = await sb
    .from("whatsapp_mensajes")
    .select("id, estado_entrega, meta")
    .eq("wamid", estado.wamid)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return;
  const row = data as { id: string; estado_entrega: string | null; meta: Record<string, unknown> | null };
  if (!estadoEntregaGana(row.estado_entrega, estado.estado)) return;
  const meta = {
    ...(row.meta ?? {}),
    entrega: { estado: estado.estado, timestamp: estado.timestamp, detalle: estado.detalle },
  };
  const { error: up } = await sb.from("whatsapp_mensajes").update({ estado_entrega: estado.estado, meta }).eq("id", row.id);
  if (up) throw new Error(up.message);
}

async function registrarEcoGestor(sb: SupabaseClient, eco: EcoGestorWhatsapp, env: WhatsappEnv): Promise<void> {
  const { estado } = await obtenerConversacion(sb, eco.telefono, { canal: "whatsapp" });
  await guardarMensaje(sb, {
    conversacion: estado,
    direccion: "saliente",
    autor: "gestor",
    canal: "whatsapp",
    estado: "enviado",
    cuerpo: eco.cuerpo,
    wamid: eco.wamid,
    tipo: eco.tipo,
    mediaId: eco.mediaId,
    ocurridoEn: eco.timestamp,
    meta: { origen: "smb_message_echoes" },
  });
  const plan = planModoTrasEco({
    modo: estado.modo,
    humanoAutomatico: estado.contexto.humanoAutomatico === true,
    ahora: new Date(),
    minutos: minutosEcoHumano(env),
  });
  if (!plan.cambiar) return;
  await sb
    .from("asistente_conversaciones")
    .update({
      modo: "humano",
      tomada_por: "WhatsApp Business",
      contexto: { ...estado.contexto, humanoAutomatico: true, humanoHasta: plan.humanoHasta, canal: "whatsapp" },
      updated_at: new Date().toISOString(),
    })
    .eq("id", estado.id);
}

async function atenderConReintento(sb: SupabaseClient, mensaje: MensajeWhatsappEntrante, payload: unknown): Promise<void> {
  const opciones = {
    canal: "whatsapp" as const,
    wamid: mensaje.wamid,
    tipo: mensaje.tipo,
    raw: payload,
    mediaId: mensaje.mediaId,
    ocurridoEn: mensaje.timestamp,
    nombrePerfil: mensaje.nombrePerfil,
    requiereGestor: mensaje.requiereGestor,
  };
  const texto = cuerpoAlmacenado(mensaje);
  try {
    let resultado = await atenderMensaje(sb, mensaje.telefono, texto, opciones);
    let vueltas = 0;
    while (resultado.pendienteReintento && vueltas < 2) {
      vueltas += 1;
      resultado = await atenderMensaje(sb, mensaje.telefono, texto, opciones);
    }
  } catch (err) {
    console.error("[whatsapp] fallo antes de guardar el entrante:", err instanceof Error ? err.message : err);
    try {
      await atenderMensaje(sb, mensaje.telefono, texto, opciones);
    } catch (reintento) {
      console.error("[whatsapp] reintento propio falló:", reintento instanceof Error ? reintento.message : reintento);
    }
  }
}

export async function procesarEventosWebhook(
  sb: SupabaseClient,
  eventos: EventosWebhookWhatsapp,
  payload: unknown,
  env: WhatsappEnv = process.env,
): Promise<void> {
  for (const estado of eventos.estados) {
    try {
      await aplicarEstadoEntrega(sb, estado);
    } catch (err) {
      console.error("[whatsapp] estado de entrega:", err instanceof Error ? err.message : err);
    }
  }
  for (const eco of eventos.ecos) {
    try {
      await registrarEcoGestor(sb, eco, env);
    } catch (err) {
      console.error("[whatsapp] eco de la app:", err instanceof Error ? err.message : err);
    }
  }
  for (const mensaje of eventos.mensajes) {
    await atenderConReintento(sb, mensaje, payload);
  }
}
