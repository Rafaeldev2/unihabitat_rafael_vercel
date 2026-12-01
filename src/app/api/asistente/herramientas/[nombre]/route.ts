import { NextResponse } from "next/server";
import { comprobarToken } from "@/lib/asistente/auth";
import { ErrorHerramienta, ejecutarHerramienta } from "@/lib/asistente/herramientas";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/asistente/herramientas/<nombre>
 * Authorization: Bearer <ASISTENTE_API_TOKEN>
 * X-Agente: nombre del agente (auditoría, opcional)
 * Cuerpo: argumentos JSON de la herramienta.
 */
export async function POST(request: Request, { params }: { params: Promise<{ nombre: string }> }) {
  const auth = comprobarToken(request.headers.get("authorization"));
  if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  const { nombre } = await params;
  let args: unknown = {};
  try {
    const raw = await request.text();
    args = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return NextResponse.json({ ok: false, error: "JSON no válido" }, { status: 400 });
  }
  const agente = (request.headers.get("x-agente") ?? "agente externo").slice(0, 60);
  try {
    const sb = await createServiceClient();
    const resultado = await ejecutarHerramienta({ sb, agente }, nombre, args);
    return NextResponse.json({ ok: true, resultado });
  } catch (err) {
    const status = err instanceof ErrorHerramienta ? err.status : 500;
    const message = err instanceof Error ? err.message : "Error";
    if (status >= 500) console.error("[asistente] herramienta", nombre, message);
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
