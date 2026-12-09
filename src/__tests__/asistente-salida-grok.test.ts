import { describe, expect, it } from "vitest";
import { construirFicha } from "@/lib/asistente/conocimiento";
import { crearDecisorGrok, sistemaGrok } from "@/lib/asistente/llm-grok";
import { disponibilidadDeVisita } from "@/lib/asistente/motor";
import {
  aFormatoWhatsapp,
  esAgradecimiento,
  RESPUESTA_AGRADECIMIENTO,
  sinAfirmacionDeVisita,
} from "@/lib/asistente/salida-grok";
import type { ClienteGrok } from "@/lib/asistente/llm-grok";
import type { EstadoConversacion, PuertoMotor } from "@/lib/asistente/motor";

const MENSAJE_VISITA = "Quiero visitar el DEMO-WA-104, estoy libre martes y jueves por la tarde";
const AFIRMACION = "Queda registrada tu solicitud de visita.";

function fichaDemo() {
  return construirFicha(
    { id: "DEMO-WA-104", tip: "Vivienda", pob: "Getafe", prov: "Madrid", precio: 165000, pub: true },
    [],
    "",
    null,
  );
}

function conversacion(ultimoAssetId: string | null): EstadoConversacion {
  return {
    id: "c",
    modo: "bot",
    ultimoAssetId,
    contexto: {},
    etiquetas: [],
    nombreComprador: "Laura",
    compradorId: "x",
    telefono: "123",
  };
}

function clienteQueAfirma(contenido: string): { cliente: ClienteGrok; llamadas: () => number } {
  let llamadas = 0;
  const cliente: ClienteGrok = {
    completar: async () => {
      llamadas += 1;
      return {
        choices: [{ message: { content: contenido, tool_calls: undefined }, finish_reason: "stop" }],
        model: "grok-3-mini-fast",
      };
    },
  };
  return { cliente, llamadas: () => llamadas };
}

describe("salida Grok: detección reutilizada y filtro de visita", () => {
  it("reutiliza la detección del motor: visita con disponibilidad", () => {
    expect(disponibilidadDeVisita(MENSAJE_VISITA)).toMatch(/martes/i);
    expect(disponibilidadDeVisita("¿Se puede visitar?")).toBeNull();
  });

  it("quita la afirmación si la solicitud no existe y conserva el resto", () => {
    const mixto = sinAfirmacionDeVisita("El precio es 165.000 €. Queda registrada tu solicitud de visita.");
    expect(mixto).toContain("165.000");
    expect(mixto).not.toMatch(/registrad|agendad|confirmad/i);

    const solo = sinAfirmacionDeVisita(AFIRMACION);
    expect(solo).not.toMatch(/registrad|agendad|confirmad/i);
    expect(solo.length).toBeGreaterThan(20);
  });
});

describe("Grok: visita afirmada sin tool call", () => {
  it("crea la solicitud en código cuando el mensaje trae disponibilidad", async () => {
    const { cliente } = clienteQueAfirma(AFIRMACION);
    const ficha = fichaDemo();
    const llamadasVisita: Array<{ assetId: string; disponibilidad: string }> = [];
    const puerto: PuertoMotor = {
      resolverActivo: async () => ficha,
      fichaActivo: async () => ficha,
      buscarActivos: async () => [],
      escalarPregunta: async () => ({ id: "q1" }),
      crearOferta: async () => ({ ok: true, ofertaId: "o1" }),
      crearSolicitudVisita: async (input) => {
        llamadasVisita.push({ assetId: input.assetId, disponibilidad: input.disponibilidad });
        return { id: "v-simulada" };
      },
    };
    const decidir = crearDecisorGrok(null, { cliente, modelo: "grok-3-mini-fast" });

    const d = await decidir(conversacion("DEMO-WA-104"), MENSAJE_VISITA, puerto);

    expect(llamadasVisita).toEqual([
      expect.objectContaining({ assetId: "DEMO-WA-104", disponibilidad: expect.stringMatching(/martes/i) }),
    ]);
    expect(d.acciones).toEqual([
      { tipo: "solicitud_visita_creada", visitaId: "v-simulada", assetId: "DEMO-WA-104" },
    ]);
    expect(d.respuesta).toBe(AFIRMACION);
  });

  it("reescribe la afirmación si no se creó la solicitud", async () => {
    const { cliente } = clienteQueAfirma("Queda registrada tu solicitud de visita. El precio es **165.000 €**.");
    let visitas = 0;
    const puerto: PuertoMotor = {
      resolverActivo: async () => null,
      fichaActivo: async () => null,
      buscarActivos: async () => [],
      escalarPregunta: async () => ({ id: "q1" }),
      crearOferta: async () => ({ ok: true, ofertaId: "o1" }),
      crearSolicitudVisita: async () => {
        visitas += 1;
        return { id: "v1" };
      },
    };
    const decidir = crearDecisorGrok(null, { cliente, modelo: "grok-3-mini-fast" });

    const d = await decidir(conversacion(null), "¿Qué tal el día?", puerto);

    expect(visitas).toBe(0);
    expect(d.acciones).toEqual([]);
    expect(d.respuesta).not.toMatch(/registrad|agendad|confirmad/i);
    expect(d.respuesta).toContain("165.000");
  });

  it("no crea la visita si hay tema de visita pero no hay activo", async () => {
    const { cliente } = clienteQueAfirma("Queda agendada tu visita.");
    let visitas = 0;
    const puerto: PuertoMotor = {
      resolverActivo: async () => null,
      fichaActivo: async () => null,
      buscarActivos: async () => [],
      escalarPregunta: async () => ({ id: "q1" }),
      crearOferta: async () => ({ ok: true, ofertaId: "o1" }),
      crearSolicitudVisita: async () => {
        visitas += 1;
        return { id: "v1" };
      },
    };
    const decidir = crearDecisorGrok(null, { cliente, modelo: "grok-3-mini-fast" });

    const d = await decidir(conversacion(null), MENSAJE_VISITA, puerto);

    expect(visitas).toBe(0);
    expect(d.acciones).toEqual([]);
    expect(d.respuesta).not.toMatch(/registrad|agendad|confirmad/i);
  });
});

describe("Grok: agradecimientos", () => {
  it.each(["Gracias", "Perfecto, gracias", "Muchas gracias"])(
    "responde corto a %s y no llama al modelo",
    async (mensaje) => {
      expect(esAgradecimiento(mensaje)).toBe(true);
      let llamadas = 0;
      const cliente: ClienteGrok = {
        completar: async () => {
          llamadas += 1;
          throw new Error("no debería llamar a Grok");
        },
      };
      const puerto: PuertoMotor = {
        resolverActivo: async () => null,
        fichaActivo: async () => null,
        buscarActivos: async () => [],
        escalarPregunta: async () => ({ id: "q1" }),
        crearOferta: async () => ({ ok: true, ofertaId: "o1" }),
        crearSolicitudVisita: async () => ({ id: "v1" }),
      };
      const decidir = crearDecisorGrok(null, { cliente, modelo: "grok-3-mini-fast" });

      const d = await decidir(conversacion("DEMO-WA-104"), mensaje, puerto);

      expect(llamadas).toBe(0);
      expect(d.acciones).toEqual([]);
      expect(d.respuesta).toBe(RESPUESTA_AGRADECIMIENTO);
    },
  );

  it("no trata como cierre una petición ni una pregunta", () => {
    expect(esAgradecimiento("Gracias, ¿cuál es el precio?")).toBe(false);
    expect(esAgradecimiento("Quiero visitar el martes, gracias")).toBe(false);
    expect(esAgradecimiento("No, gracias")).toBe(false);
  });
});

describe("Grok: formato WhatsApp", () => {
  it("convierte negrita, encabezados y enlaces, y deja las listas con guion", () => {
    const salida = aFormatoWhatsapp(
      "# Ficha\nEl **precio** es 165.000 €.\nMira [la ficha](https://unihabitat.es/a)\n- martes\n- jueves",
    );
    expect(salida).toBe(
      "Ficha\nEl *precio* es 165.000 €.\nMira la ficha https://unihabitat.es/a\n- martes\n- jueves",
    );
    expect(salida).not.toContain("**");
    expect(salida).not.toMatch(/^#/m);
  });

  it("el prompt pide formato WhatsApp y sigue siendo compacto", () => {
    const sistema = sistemaGrok("Rubén");
    expect(sistema).toMatch(/formato WhatsApp/i);
    expect(sistema).toContain("*negrita*");
    expect(sistema.length).toBeLessThan(500);
  });

  it("formatea la respuesta del modelo antes de devolverla", async () => {
    const { cliente } = clienteQueAfirma(
      "**Precio:** 165.000 €\n# Nota\nMira [la ficha](https://unihabitat.es/a)\n- uno",
    );
    const puerto: PuertoMotor = {
      resolverActivo: async () => null,
      fichaActivo: async () => null,
      buscarActivos: async () => [],
      escalarPregunta: async () => ({ id: "q1" }),
      crearOferta: async () => ({ ok: true, ofertaId: "o1" }),
    };
    const decidir = crearDecisorGrok(null, { cliente, modelo: "grok-3-mini-fast" });

    const d = await decidir(conversacion("DEMO-WA-104"), "¿Me lo resumes?", puerto);

    expect(d.respuesta).toBe("*Precio:* 165.000 €\nNota\nMira la ficha https://unihabitat.es/a\n- uno");
    expect(d.acciones).toEqual([]);
  });
});
