import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { firmaEsperada } from "@/lib/asistente/firma-meta";
import { prepararWebhookPost } from "@/lib/whatsapp-webhook";

const env = {
  WHATSAPP_ENABLED: "true",
  WHATSAPP_APP_SECRET: "s3cr3t",
  WHATSAPP_PHONE_NUMBER_ID: "123456",
  WHATSAPP_DRY_RUN: "true",
};

function cuerpo(): string {
  return JSON.stringify({
    entry: [{
      changes: [{
        field: "messages",
        value: {
          metadata: { phone_number_id: "123456" },
          messages: [{ from: "34600111222", id: "wamid.1", type: "text", text: { body: "hola" }, timestamp: "1710000000" }],
        },
      }],
    }],
  });
}

describe("POST del webhook", () => {
  it("responde 200 y el trabajo no rechaza si el procesamiento falla", async () => {
    const rawBody = cuerpo();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const prep = prepararWebhookPost({
      rawBody,
      firmaCabecera: firmaEsperada(rawBody, "s3cr3t"),
      env,
      procesar: async () => {
        throw new Error("base de datos caída");
      },
    });
    expect(prep.status).toBe(200);
    expect(prep.body).toMatchObject({ ok: true, mensajes: 1 });
    await expect(prep.trabajo?.()).resolves.toBeUndefined();
    expect(log.mock.calls.some((call) => JSON.stringify(call).includes("base de datos caída"))).toBe(true);
    log.mockRestore();
  });

  it("rechaza sin firma y no programa trabajo", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const rawBody = cuerpo();
    const sinFirma = prepararWebhookPost({
      rawBody,
      firmaCabecera: null,
      env,
      procesar: async () => undefined,
    });
    expect(sinFirma.status).toBe(401);
    expect(sinFirma.trabajo).toBeNull();
    const apagado = prepararWebhookPost({
      rawBody,
      firmaCabecera: firmaEsperada(rawBody, "s3cr3t"),
      env: { WHATSAPP_ENABLED: "false" },
      procesar: async () => undefined,
    });
    expect(apagado.status).toBe(404);
    log.mockRestore();
  });

  it("la migración deja el reintento y la entrega por wamid", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/20261209b_whatsapp_cloud_api.sql"), "utf8");
    expect(sql).toContain("pendiente_reintento");
    expect(sql).toContain("estado_entrega");
    expect(sql).toContain("media_id");
    expect(sql).toContain("add column if not exists");
    expect(sql).not.toContain("drop table");
  });
});
