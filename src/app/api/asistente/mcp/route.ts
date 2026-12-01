import { NextResponse } from "next/server";
import { comprobarToken } from "@/lib/asistente/auth";
import { respuestaMcp } from "@/lib/asistente/mcp";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Servidor MCP mínimo (Streamable HTTP, respuestas JSON sin SSE).
 * Expone las mismas herramientas que /api/asistente/herramientas.
 */
export async function POST(request: Request) {
  const auth = comprobarToken(request.headers.get("authorization"));
  if (!auth.ok) return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const agente = (request.headers.get("x-agente") ?? "agente MCP").slice(0, 60);
  const sb = await createServiceClient();
  const res = await respuestaMcp(body, { sb, agente });
  if (res == null) return new NextResponse(null, { status: 202 });
  return NextResponse.json(res);
}

export async function GET() {
  return NextResponse.json({ ok: false, error: "Usa POST (JSON-RPC)" }, { status: 405 });
}
