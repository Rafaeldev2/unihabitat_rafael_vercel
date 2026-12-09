/**
 * GET /api/asistente/poll — Polling rápido para el panel del asistente.
 * Devuelve estado, conversaciones, preguntas, propuestas, actualizaciones y visitas.
 * Mucho más rápido que server actions porque no pasa por el middleware de React.
 */

import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "@/lib/auth-server";
import {
  listarConversaciones,
  listarPreguntas,
  listarPropuestas,
  listarPropuestasActualizacion,
  listarSolicitudesVisita,
  motorConfigurado,
} from "@/lib/asistente/servicio";
import { createServiceClient } from "@/lib/supabase/server";
import { whatsappEnDryRun, whatsappHabilitado } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const sb = await createServiceClient();
    const motor = motorConfigurado();

    const [conversaciones, preguntas, propuestas, actualizaciones, visitas] = await Promise.all([
      listarConversaciones(sb, 100),
      listarPreguntas(sb, "pendiente"),
      listarPropuestas(sb, "pendiente"),
      listarPropuestasActualizacion(sb, "pendiente"),
      listarSolicitudesVisita(sb, "pendiente"),
    ]);

    return NextResponse.json({
      estado: {
        motor,
        modeloGrok: motor === "grok" ? (process.env.XAI_MODEL ?? "grok-3-mini-fast") : null,
        whatsappHabilitado: whatsappHabilitado(process.env),
        whatsappDryRun: whatsappEnDryRun(process.env),
        numeroConfigurado: Boolean((process.env.WHATSAPP_PHONE_NUMBER_ID ?? "").trim()),
        tokenAgente: (process.env.ASISTENTE_API_TOKEN ?? "").trim().length >= 24,
        llm: Boolean((process.env.ANTHROPIC_API_KEY ?? "").trim()),
      },
      conversaciones,
      preguntas,
      propuestas,
      actualizaciones,
      visitas,
    });
  } catch (err) {
    console.error("[poll] error:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error interno" }, { status: 500 });
  }
}
