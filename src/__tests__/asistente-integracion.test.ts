import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { comprobarToken } from "@/lib/asistente/auth";
import { avisarAgenteExterno } from "@/lib/asistente/atender";
import { construirFicha } from "@/lib/asistente/conocimiento";
import { INFO_ADICIONAL_DEMO } from "@/lib/asistente/demo-datos";
import { firmaEsperada, verificarFirmaMeta } from "@/lib/asistente/firma-meta";
import { HERRAMIENTAS, manifiestoHerramientas } from "@/lib/asistente/herramientas";
import { crearDecisorLlm, type ClienteLlm } from "@/lib/asistente/llm";
import { respuestaMcp } from "@/lib/asistente/mcp";
import type { EstadoConversacion, PuertoMotor } from "@/lib/asistente/motor";
import { dentroDeVentana, modoEnvioPropuesta, payloadTexto, proveedorMeta, proveedorSimulador } from "@/lib/asistente/proveedor";
import { GRAPH_API_VERSION } from "@/lib/whatsapp";
import { candidatosReferencia, motorConfigurado } from "@/lib/asistente/servicio";

const TOKEN = "t".repeat(32);

describe("proveedor de WhatsApp del asistente", () => {
  it("en dry-run no llama a Meta", async () => {
    const fetchImpl = vi.fn();
    const p = proveedorMeta({ WHATSAPP_ENABLED: "true", WHATSAPP_DRY_RUN: "true" }, fetchImpl);
    const r = await p.enviarTexto("600000101", "hola");
    expect(r.estado).toBe("dry_run");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("desactivado tampoco llama a Meta", async () => {
    const fetchImpl = vi.fn();
    const r = await proveedorMeta({}, fetchImpl).enviarTexto("600000101", "hola");
    expect(r.estado).toBe("dry_run");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("con número real envía texto y lee el wamid", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ messages: [{ id: "wamid.X" }] }) }));
    const p = proveedorMeta({
      WHATSAPP_ENABLED: "true",
      WHATSAPP_DRY_RUN: "false",
      WHATSAPP_PHONE_NUMBER_ID: "123",
      WHATSAPP_ACCESS_TOKEN: "abc",
    }, fetchImpl);
    const r = await p.enviarTexto("600 000 101", "hola");
    expect(r).toMatchObject({ estado: "enviado", wamid: "wamid.X", modo: "texto" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, { body: string }];
    expect(url).toBe(`https://graph.facebook.com/${GRAPH_API_VERSION}/123/messages`);
    expect(GRAPH_API_VERSION).toBe("v27.0");
    expect(JSON.parse(init.body)).toEqual(payloadTexto("34600000101", "hola"));
  });

  it("marca como leído con la misma versión de Graph", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, text: async () => "" }));
    const p = proveedorMeta({
      WHATSAPP_ENABLED: "true",
      WHATSAPP_DRY_RUN: "false",
      WHATSAPP_PHONE_NUMBER_ID: "123",
      WHATSAPP_ACCESS_TOKEN: "abc",
    }, fetchImpl);
    await p.marcarLeido("wamid.LEIDO");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, { body: string }];
    expect(url).toBe(`https://graph.facebook.com/${GRAPH_API_VERSION}/123/messages`);
    expect(JSON.parse(init.body)).toEqual({ messaging_product: "whatsapp", status: "read", message_id: "wamid.LEIDO" });
  });

  it("el simulador nunca envía", async () => {
    expect((await proveedorSimulador.enviarTexto("1", "x")).estado).toBe("simulado");
  });

  it("ventana de 24 h de Meta", () => {
    const ahora = new Date("2026-12-01T12:00:00Z");
    expect(dentroDeVentana("2026-12-01T00:00:00Z", ahora)).toBe(true);
    expect(dentroDeVentana("2026-11-29T00:00:00Z", ahora)).toBe(false);
    expect(dentroDeVentana(null, ahora)).toBe(false);
  });

  it("sin ficha y fuera de 24 h no manda texto libre: hace falta plantilla", () => {
    const ahora = new Date("2026-12-09T12:00:00Z");
    const viejo = "2026-12-01T00:00:00Z";
    const reciente = "2026-12-09T10:00:00Z";
    expect(modoEnvioPropuesta({ canal: "whatsapp", ultimoEntrante: viejo, tieneFicha: false, ahora })).toBe("fuera_ventana");
    expect(modoEnvioPropuesta({ canal: "whatsapp", ultimoEntrante: viejo, tieneFicha: true, ahora })).toBe("plantilla");
    expect(modoEnvioPropuesta({ canal: "whatsapp", ultimoEntrante: reciente, tieneFicha: false, ahora })).toBe("texto");
    expect(modoEnvioPropuesta({ canal: "simulador", ultimoEntrante: null, tieneFicha: false, ahora })).toBe("texto");
    expect(modoEnvioPropuesta({ canal: "whatsapp", ultimoEntrante: null, tieneFicha: false, ahora })).toBe("fuera_ventana");
  });
});

describe("seguridad de las rutas", () => {
  it("token del agente: cerrado sin configurar, 401 si no coincide", () => {
    expect(comprobarToken(`Bearer ${TOKEN}`, {})).toMatchObject({ ok: false, status: 503 });
    expect(comprobarToken("Bearer corto", { ASISTENTE_API_TOKEN: "corto" })).toMatchObject({ ok: false, status: 503 });
    expect(comprobarToken("Bearer otro", { ASISTENTE_API_TOKEN: TOKEN })).toMatchObject({ ok: false, status: 401 });
    expect(comprobarToken(null, { ASISTENTE_API_TOKEN: TOKEN })).toMatchObject({ ok: false, status: 401 });
    expect(comprobarToken(`Bearer ${TOKEN}`, { ASISTENTE_API_TOKEN: TOKEN })).toEqual({ ok: true });
  });

  it("firma de Meta: obligatoria con WHATSAPP_ENABLED, también en dry-run", () => {
    const body = '{"entry":[]}';
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sinSecreto = verificarFirmaMeta(body, null, { WHATSAPP_ENABLED: "true", WHATSAPP_DRY_RUN: "true" });
    expect(sinSecreto.ok).toBe(false);
    if (!sinSecreto.ok) expect(sinSecreto.error).toContain("WHATSAPP_APP_SECRET");
    expect(log.mock.calls.some((call) => JSON.stringify(call).includes("WHATSAPP_APP_SECRET"))).toBe(true);
    log.mockRestore();
    const env = { WHATSAPP_ENABLED: "true", WHATSAPP_APP_SECRET: "s3cr3t", WHATSAPP_DRY_RUN: "true" };
    expect(verificarFirmaMeta(body, firmaEsperada(body, "s3cr3t"), env).ok).toBe(true);
    expect(verificarFirmaMeta(body, firmaEsperada(body, "otro"), env).ok).toBe(false);
    expect(verificarFirmaMeta(body, null, env).ok).toBe(false);
  });
});

describe("herramientas y MCP", () => {
  it("el manifiesto expone las herramientas con JSON Schema", () => {
    const nombres = manifiestoHerramientas().map((h) => h.name);
    expect(nombres).toEqual(expect.arrayContaining([
      "buscar_activos", "ficha_activo", "responder_pregunta_activo", "escalar_pregunta",
      "crear_oferta", "historial_comprador", "proponer_oportunidades", "proponer_upsell",
      "enviar_respuesta", "procesar_mensaje", "listar_pendientes",
    ]));
    for (const h of HERRAMIENTAS) expect(h.inputSchema.type).toBe("object");
  });

  it("MCP: initialize, tools/list, notificaciones y método desconocido", async () => {
    const ctx = { sb: {} as never, agente: "test" };
    const init = await respuestaMcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, ctx) as { result: { serverInfo: { name: string } } };
    expect(init.result.serverInfo.name).toBe("unihabitat-asistente");
    const list = await respuestaMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" }, ctx) as { result: { tools: unknown[] } };
    expect(list.result.tools.length).toBe(HERRAMIENTAS.length);
    expect(await respuestaMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, ctx)).toBeNull();
    const desconocido = await respuestaMcp({ jsonrpc: "2.0", id: 3, method: "foo" }, ctx) as { error: { code: number } };
    expect(desconocido.error.code).toBe(-32601);
    const tool = await respuestaMcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "nope", arguments: {} } }, ctx) as { error: { code: number } };
    expect(tool.error.code).toBe(-32602);
  });

  it("MCP: un error de la herramienta vuelve como isError", async () => {
    const ctx = { sb: {} as never, agente: "test" };
    const res = await respuestaMcp({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "ficha_activo", arguments: {} } }, ctx) as { result: { isError: boolean; content: Array<{ text: string }> } };
    expect(res.result.isError).toBe(true);
    expect(res.result.content[0].text).toContain("asset_id");
  });

  it("detecta referencias y enlaces en el texto, no importes", () => {
    const c = candidatosReferencia("Me interesa https://x.app/portal/inmueble/demo-wa-104 y la DEMO-WA-101, ofrezco 150.000");
    expect(c).toContain("demo-wa-104");
    expect(c).toContain("DEMO-WA-101");
    expect(c).not.toContain("150.000");
  });
});

describe("motor configurable", () => {
  it("reglas por defecto; llm con clave; externo explícito", () => {
    expect(motorConfigurado({})).toBe("reglas");
    expect(motorConfigurado({ ANTHROPIC_API_KEY: "k" })).toBe("llm");
    expect(motorConfigurado({ ASISTENTE_MOTOR: "llm" })).toBe("reglas");
    expect(motorConfigurado({ ASISTENTE_MOTOR: "reglas", ANTHROPIC_API_KEY: "k" })).toBe("reglas");
    expect(motorConfigurado({ ASISTENTE_MOTOR: "externo" })).toBe("externo");
  });

  it("modo externo: reenvía el evento al agente con su token", async () => {
    const fetchImpl = vi.fn(async () => new Response("ok"));
    await avisarAgenteExterno({ tipo: "mensaje_entrante", texto: "hola" }, {
      ASISTENTE_AGENTE_WEBHOOK_URL: "https://agente.example/hook",
      ASISTENTE_AGENTE_WEBHOOK_TOKEN: "tok",
    }, fetchImpl as unknown as typeof fetch);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }];
    expect(url).toBe("https://agente.example/hook");
    expect(init.headers.Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body).texto).toBe("hola");
  });

  it("decisor LLM: usa herramientas y devuelve el texto final", async () => {
    const ficha = construirFicha({ id: "DEMO-WA-104", tip: "Vivienda", pob: "Getafe", prov: "Madrid", precio: 165000, pub: true }, [{ categoria: "REO", info_ocupantes: "Libre" }], "", null);
    const create = vi.fn()
      .mockResolvedValueOnce({ content: [{ type: "tool_use", id: "t1", name: "ficha_activo", input: { asset_id: "DEMO-WA-104" } }] })
      .mockResolvedValueOnce({ content: [{ type: "text", text: "Está libre y cuesta 165.000 €." }] });
    const cliente: ClienteLlm = { messages: { create } };
    const puerto: PuertoMotor = {
      resolverActivo: async () => null,
      fichaActivo: async () => ficha,
      buscarActivos: async () => [],
      escalarPregunta: async () => ({ id: "q" }),
      crearOferta: async () => ({ ok: true, ofertaId: "o" }),
    };
    const conv: EstadoConversacion = { id: "c", telefono: "34600000101", compradorId: "DEMO-COMP-01", nombreComprador: "Laura", modo: "bot", ultimoAssetId: null, etiquetas: [], contexto: {} };
    const d = await crearDecisorLlm(null, { cliente })(conv, "¿Está libre el DEMO-WA-104?", puerto);
    expect(d.respuesta).toBe("Está libre y cuesta 165.000 €.");
    expect(d.assetId).toBe("DEMO-WA-104");
    expect(create).toHaveBeenCalledTimes(2);
    const segunda = create.mock.calls[1][0] as { messages: Array<{ role: string; content: unknown }> };
    expect(segunda.messages.at(-1)?.role).toBe("user");
  });
});

describe("migración y semilla de la demo", () => {
  const raiz = path.resolve(__dirname, "../..");
  const sql = readFileSync(path.join(raiz, "supabase/migrations/20261201a_asistente_whatsapp.sql"), "utf8");
  const seed = readFileSync(path.join(raiz, "supabase/seeds/asistente-demo-staging.sql"), "utf8");

  it("la migración es idempotente, con RLS de admin y sin tocar datos existentes", () => {
    for (const t of ["asistente_conversaciones", "asistente_preguntas", "asistente_propuestas"]) {
      expect(sql).toContain(`create table if not exists public.${t}`);
      expect(sql).toContain(`alter table public.${t} enable row level security`);
      expect(sql).toContain(`revoke all on table public.${t} from anon`);
    }
    expect(sql).toContain("alter table public.whatsapp_mensajes add column if not exists conversacion_id");
    expect(sql).not.toMatch(/\bdrop table\b/i);
    expect(sql).not.toMatch(/\bdelete from\b/i);
    expect(sql).not.toMatch(/\btruncate\b/i);
  });

  it("la semilla solo crea datos DEMO y su Información Adicional coincide con el reinicio", () => {
    expect(seed).toContain("SOLO STAGING");
    const ids = [...seed.matchAll(/values \('([^']+)'/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(id.startsWith("DEMO-") || id.startsWith("PROP-DEMO-")).toBe(true);
    for (const [assetId, texto] of Object.entries(INFO_ADICIONAL_DEMO)) {
      const linea = texto.split("\n")[0].replace(/'/g, "\\'");
      expect(seed).toContain(`'${assetId}', E'${linea}`);
    }
  });
});
