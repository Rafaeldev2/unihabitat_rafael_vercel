import { NextResponse } from "next/server";
import { comprobarToken } from "@/lib/asistente/auth";
import { manifiestoHerramientas } from "@/lib/asistente/herramientas";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Catálogo de herramientas (JSON Schema) para cualquier agente. */
export async function GET(request: Request) {
  const auth = comprobarToken(request.headers.get("authorization"));
  if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  return NextResponse.json({ ok: true, herramientas: manifiestoHerramientas() });
}
