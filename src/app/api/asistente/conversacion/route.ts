/**
 * GET /api/asistente/conversacion?id=... — Polling rápido de una conversación.
 * Devuelve detalles de la conversación, mensajes e info del activo.
 */

import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "@/lib/auth-server";
import { fueraDeVentanaWhatsapp } from "@/lib/asistente/proveedor";
import {
  cargarFicha,
  conversacionDeComprador,
  conversacionPorId,
  leerMensajes,
} from "@/lib/asistente/servicio";
import { createServiceClient } from "@/lib/supabase/server";
import { telefonoWhatsapp } from "@/lib/whatsapp";
import type { InfoActivoConversacion } from "@/components/asistente/ConversacionWhatsapp";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const compradorId = searchParams.get("compradorId");
    const telefono = searchParams.get("telefono");

    const sb = await createServiceClient();
    let convId = id;

    if (!convId && compradorId) {
      const conv = await conversacionDeComprador(sb, compradorId);
      convId = conv?.id ?? null;
    }
    if (!convId && telefono) {
      const tel = telefonoWhatsapp(telefono) ?? telefono;
      const { data } = await sb.from("asistente_conversaciones").select("id").eq("telefono", tel).maybeSingle();
      convId = (data as { id?: string } | null)?.id ?? null;
    }

    if (!convId) {
      return NextResponse.json({ conversacion: null, infoActivo: null });
    }

    const conv = await conversacionPorId(sb, convId);
    if (!conv) {
      return NextResponse.json({ conversacion: null, infoActivo: null });
    }

    const mensajes = await leerMensajes(sb, conv.id, 500);

    let infoActivo: InfoActivoConversacion | null = null;
    if (conv.ultimoAssetId) {
      const ficha = await cargarFicha(sb, conv.ultimoAssetId);
      if (ficha) {
        infoActivo = {
          id: ficha.id,
          referencia: ficha.referencia,
          tipo: ficha.tipo,
          poblacion: ficha.poblacion,
          provincia: ficha.provincia,
          precio: ficha.precio,
          ocupacion: ficha.ocupacion,
          modalidad: ficha.modalidad,
          url: ficha.url,
        };
      }
    }

    return NextResponse.json({
      conversacion: {
        id: conv.id,
        telefono: conv.telefono,
        compradorId: conv.compradorId,
        compradorNombre: conv.nombreComprador,
        modo: conv.modo,
        ultimoAssetId: conv.ultimoAssetId,
        etiquetas: conv.etiquetas,
        mensajes,
        nombrePerfil: typeof conv.contexto.nombrePerfil === "string" ? conv.contexto.nombrePerfil : null,
        ultimoEntranteAt: conv.ultimoEntranteAt ?? null,
        canal: conv.contexto.canal === "simulador" ? "simulador" : "whatsapp",
        fueraDeVentana: fueraDeVentanaWhatsapp(conv.ultimoEntranteAt, conv.contexto.canal === "simulador" ? "simulador" : "whatsapp"),
      },
      infoActivo,
    });
  } catch (err) {
    console.error("[conversacion] error:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error interno" }, { status: 500 });
  }
}
