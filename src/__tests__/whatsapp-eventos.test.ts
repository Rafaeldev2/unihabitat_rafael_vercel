import { describe, expect, it } from "vitest";
import {
  acuseMedia,
  clasificarWebhookWhatsapp,
  cuerpoAlmacenado,
  estadoEntregaGana,
  minutosEcoHumano,
  modoHumanoExpirado,
  planModoTrasEco,
  timestampMetaAIso,
} from "@/lib/whatsapp-eventos";
import { puedeReintentarEntrante, siguienteMarcaReintento } from "@/lib/asistente/reintento-entrante";

const PHONE = "123456";

function cambio(field: string, value: Record<string, unknown>) {
  return {
    entry: [{
      changes: [{ field, value: { messaging_product: "whatsapp", metadata: { phone_number_id: PHONE }, ...value } }],
    }],
  };
}

describe("webhook de Meta", () => {
  it("ignora otro phone_number_id y acepta el configurado", () => {
    const payload = cambio("messages", {
      messages: [{ from: "34600111222", id: "wamid.1", type: "text", text: { body: "hola" }, timestamp: "1710000000" }],
    });
    expect(clasificarWebhookWhatsapp(payload, "otro").mensajes).toEqual([]);
    expect(clasificarWebhookWhatsapp(payload, "otro").ignorados).toEqual([`phone_number_id:${PHONE}`]);
    expect(clasificarWebhookWhatsapp(payload, PHONE).mensajes).toHaveLength(1);
  });

  it("no pasa la foto al texto del LLM, guarda el media id y acusa", () => {
    const [foto] = clasificarWebhookWhatsapp(cambio("messages", {
      contacts: [{ profile: { name: "Laura" }, wa_id: "34600111222" }],
      messages: [{
        from: "34600111222",
        id: "wamid.foto",
        timestamp: "1710000000",
        type: "image",
        image: { id: "media-9", caption: "la fachada" },
      }],
    }), PHONE).mensajes;
    expect(foto.cuerpo).toBe("la fachada");
    expect(foto.cuerpo).not.toBe("[image]");
    expect(foto.requiereGestor).toBe(true);
    expect(foto.mediaId).toBe("media-9");
    expect(foto.nombrePerfil).toBe("Laura");
    expect(foto.timestamp).toBe(timestampMetaAIso("1710000000"));
    expect(cuerpoAlmacenado(foto)).toBe("Foto: la fachada");
    expect(acuseMedia("image")).toContain("foto");
    expect(acuseMedia("audio")).toContain("audio");
  });

  it("extrae el texto de botones e interactive", () => {
    const eventos = clasificarWebhookWhatsapp(cambio("messages", {
      messages: [
        { from: "34600111222", id: "wamid.b", type: "button", button: { text: "Me interesa", payload: "SI" } },
        {
          from: "34600111222",
          id: "wamid.i",
          type: "interactive",
          interactive: { type: "list_reply", list_reply: { id: "1", title: "Piso de Getafe", description: "90 m²" } },
        },
      ],
    }), PHONE);
    expect(eventos.mensajes.map((m) => m.cuerpo)).toEqual(["Me interesa", "Piso de Getafe"]);
    expect(eventos.mensajes.every((m) => !m.requiereGestor)).toBe(true);
  });

  it("si falta from usa wa_id y, si tampoco, user_id", () => {
    const conWa = clasificarWebhookWhatsapp(cambio("messages", {
      contacts: [{ wa_id: "34600999888", user_id: "US.oculto", profile: { name: "Ana" } }],
      messages: [{ id: "wamid.u", type: "text", text: { body: "hola" }, from_user_id: "US.oculto" }],
    }), PHONE).mensajes[0];
    expect(conWa.telefono).toBe("34600999888");
    expect(conWa.nombrePerfil).toBe("Ana");

    const soloUser = clasificarWebhookWhatsapp(cambio("messages", {
      contacts: [{ user_id: "US.abc123xyz", profile: { name: "Nora" } }],
      messages: [{ id: "wamid.u2", type: "text", text: { body: "hola" } }],
    }), PHONE).mensajes[0];
    expect(soloUser.telefono).toBe("US.abc123xyz");
    expect(soloUser.nombrePerfil).toBe("Nora");
  });

  it("guarda estados de entrega y ecos, e ignora history y smb_app_state_sync", () => {
    const payload = {
      entry: [{
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: PHONE },
              statuses: [{ id: "wamid.out", status: "read", timestamp: "1710000001", recipient_id: "34600111222" }, { id: "wamid.fail", status: "failed", timestamp: "1710000002", errors: [{ message: "Plantilla rechazada" }] }],
            },
          },
          {
            field: "smb_message_echoes",
            value: {
              metadata: { phone_number_id: PHONE },
              message_echoes: [{ from: "34910000000", to: "34600111222", id: "wamid.eco", timestamp: "1710000003", type: "text", text: { body: "Te escribo desde la app" } }],
            },
          },
          { field: "history", value: { metadata: { phone_number_id: PHONE }, history: [{ id: "viejo" }] } },
          { field: "smb_app_state_sync", value: { metadata: { phone_number_id: PHONE }, state: "CONNECTED" } },
          { field: "messages", value: { metadata: { phone_number_id: "otro-numero" }, messages: [{ from: "34600000000", id: "wamid.ajeno", type: "text", text: { body: "no" } }] } },
        ],
      }],
    };
    const eventos = clasificarWebhookWhatsapp(payload, PHONE);
    expect(eventos.estados.map((e) => [e.wamid, e.estado, e.detalle])).toEqual([
      ["wamid.out", "read", null],
      ["wamid.fail", "failed", "Plantilla rechazada"],
    ]);
    expect(eventos.ecos).toEqual([expect.objectContaining({ telefono: "34600111222", wamid: "wamid.eco", cuerpo: "Te escribo desde la app" })]);
    expect(eventos.mensajes).toEqual([]);
    expect(eventos.ignorados).toEqual(["history", "smb_app_state_sync", "phone_number_id:otro-numero"]);
  });

  it("no degrada un acuse de lectura y deja reintentar un entrante a medias", () => {
    expect(estadoEntregaGana(null, "sent")).toBe(true);
    expect(estadoEntregaGana("sent", "delivered")).toBe(true);
    expect(estadoEntregaGana("read", "delivered")).toBe(false);
    expect(estadoEntregaGana("read", "failed")).toBe(false);
    expect(estadoEntregaGana("sent", "failed")).toBe(true);

    expect(puedeReintentarEntrante("pendiente_reintento", { intentos: 1 })).toBe(true);
    expect(puedeReintentarEntrante("pendiente_reintento", { intentos: 3 })).toBe(false);
    expect(puedeReintentarEntrante("recibido", { intentos: 0 })).toBe(false);
    expect(siguienteMarcaReintento({ mediaId: "m1" }, "boom").estado).toBe("pendiente_reintento");
    expect(siguienteMarcaReintento({ intentos: 2 }, "boom").estado).toBe("error");
  });

  it("el eco de la app pasa a modo humano un tiempo configurable y luego caduca", () => {
    const ahora = new Date("2026-12-09T12:00:00.000Z");
    expect(minutosEcoHumano({})).toBe(120);
    expect(minutosEcoHumano({ WHATSAPP_ECO_HUMANO_MINUTOS: "30" })).toBe(30);
    const manual = planModoTrasEco({ modo: "humano", humanoAutomatico: false, ahora, minutos: 30 });
    expect(manual).toEqual({ cambiar: false });
    const auto = planModoTrasEco({ modo: "bot", humanoAutomatico: false, ahora, minutos: 30 });
    expect(auto).toEqual({ cambiar: true, humanoHasta: "2026-12-09T12:30:00.000Z" });
    expect(modoHumanoExpirado({
      modo: "humano",
      humanoAutomatico: true,
      humanoHasta: "2026-12-09T12:30:00.000Z",
      ahora: new Date("2026-12-09T12:30:00.000Z"),
    })).toBe(true);
    expect(modoHumanoExpirado({
      modo: "humano",
      humanoAutomatico: false,
      humanoHasta: "2026-12-09T12:00:00.000Z",
      ahora,
    })).toBe(false);
  });

  it("convierte el timestamp de Meta a ISO", () => {
    expect(timestampMetaAIso("1710000000")).toBe("2024-03-09T16:00:00.000Z");
    expect(timestampMetaAIso("")).toBeNull();
    expect(timestampMetaAIso("no-es-fecha")).toBeNull();
  });
});
