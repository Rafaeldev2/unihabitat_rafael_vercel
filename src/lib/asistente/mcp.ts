/**
 * JSON-RPC de MCP: initialize, tools/list, tools/call y ping.
 * Las notificaciones (sin id) no tienen respuesta.
 */

import { ErrorHerramienta, ejecutarHerramienta, manifiestoHerramientas, type ContextoHerramienta } from "./herramientas";

export const PROTOCOLO_MCP = "2025-06-18";

interface PeticionRpc {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

async function una(peticion: PeticionRpc, ctx: ContextoHerramienta): Promise<Record<string, unknown> | null> {
  const id = peticion.id ?? null;
  const esNotificacion = peticion.id === undefined;
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const fallo = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
  switch (peticion.method) {
    case "initialize":
      return ok({
        protocolVersion: (peticion.params?.protocolVersion as string) || PROTOCOLO_MCP,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "unihabitat-asistente", version: "1.0.0" },
        instructions: "Herramientas del CRM de Unihabitat para el asistente comercial de WhatsApp. Los mensajes proactivos requieren aprobación del gestor.",
      });
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: manifiestoHerramientas() });
    case "tools/call": {
      const nombre = String(peticion.params?.name ?? "");
      try {
        const resultado = await ejecutarHerramienta(ctx, nombre, peticion.params?.arguments ?? {});
        return ok({ content: [{ type: "text", text: JSON.stringify(resultado) }], structuredContent: resultado as Record<string, unknown>, isError: false });
      } catch (err) {
        if (err instanceof ErrorHerramienta && err.status === 404 && err.message.startsWith("Herramienta desconocida")) {
          return fallo(-32602, err.message);
        }
        return ok({ content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }], isError: true });
      }
    }
    default:
      if (esNotificacion) return null;
      return fallo(-32601, `Método no soportado: ${peticion.method ?? ""}`);
  }
}

export async function respuestaMcp(body: unknown, ctx: ContextoHerramienta): Promise<unknown> {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((p) => una(p as PeticionRpc, ctx)))).filter(Boolean);
    return out.length ? out : null;
  }
  if (!body || typeof body !== "object") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } };
  }
  return una(body as PeticionRpc, ctx);
}
