import { describe, expect, it, vi } from "vitest";
import { construirFicha, type FichaActivoAsistente } from "@/lib/asistente/conocimiento";
import { decidirRespuesta, type EstadoConversacion, type PuertoMotor } from "@/lib/asistente/motor";
import { mensajeOportunidad, motivoEncaje, mensajeUpsell } from "@/lib/asistente/respuestas";
import { detectarIntencion } from "@/lib/asistente/intenciones";

const ocupado = construirFicha(
  { id: "DEMO-WA-101", referencia: "DEMO-WA-101", tip: "Vivienda", pob: "Móstoles", prov: "Madrid", precio: 98000, sqm: 72, pub: true },
  [{ categoria: "REO", info_ocupantes: "Ocupado sin título" }],
  "Ocupado sin título desde 2023. No se puede visitar el interior.\nComunidad: 65 €/mes.",
  null,
);
const libre = construirFicha(
  { id: "DEMO-WA-104", referencia: "DEMO-WA-104", tip: "Vivienda", pob: "Getafe", prov: "Madrid", precio: 165000, sqm: 92, pub: true },
  [{ categoria: "REO", info_ocupantes: "Libre, con llaves" }],
  "Vivienda libre con llaves. Se puede visitar con cita previa los martes y jueves.",
  null,
);

function conv(extra: Partial<EstadoConversacion> = {}): EstadoConversacion {
  return {
    id: "conv-1",
    telefono: "34600000101",
    compradorId: "DEMO-COMP-01",
    nombreComprador: "Laura Gómez",
    modo: "bot",
    ultimoAssetId: null,
    etiquetas: [],
    contexto: {},
    ...extra,
  };
}

function puerto(fichas: FichaActivoAsistente[] = [ocupado, libre]) {
  const p = {
    resolverActivo: vi.fn(async (t: string) => fichas.find((f) => t.toUpperCase().includes(f.referencia)) ?? null),
    fichaActivo: vi.fn(async (id: string) => fichas.find((f) => f.id === id) ?? null),
    buscarActivos: vi.fn(async () => fichas.slice(0, 2)),
    escalarPregunta: vi.fn(async () => ({ id: "preg-1" })),
    crearOferta: vi.fn(async () => ({ ok: true as const, ofertaId: "of-1" })),
    marcarInteres: vi.fn(async () => undefined),
  } satisfies PuertoMotor;
  return p;
}

describe("motor de reglas del asistente", () => {
  it("contesta si está ocupado con datos del activo y etiqueta para upsell", async () => {
    const p = puerto();
    const d = await decidirRespuesta(conv(), "Hola, ¿el DEMO-WA-101 está ocupado?", p);
    expect(d.respuesta).toContain("ocupado");
    expect(d.assetId).toBe("DEMO-WA-101");
    expect(d.etiquetas).toContain("interes_ocupado");
    expect(d.contexto.activoOcupadoId).toBe("DEMO-WA-101");
    expect(d.respuesta?.match(/Ocupado sin título/g)?.length).toBe(1);
    expect(p.escalarPregunta).not.toHaveBeenCalled();
  });

  it("usa Información Adicional para la visita", async () => {
    const d = await decidirRespuesta(conv({ ultimoAssetId: "DEMO-WA-104" }), "¿Se puede visitar?", puerto());
    expect(d.respuesta).toContain("cita previa");
  });

  it("escala lo que no sabe y avisa al comprador", async () => {
    const p = puerto();
    const d = await decidirRespuesta(conv({ ultimoAssetId: "DEMO-WA-104" }), "¿Tiene plaza de garaje?", p);
    expect(p.escalarPregunta).toHaveBeenCalledWith(expect.objectContaining({ assetId: "DEMO-WA-104" }));
    expect(d.acciones).toContainEqual({ tipo: "pregunta_escalada", preguntaId: "preg-1", assetId: "DEMO-WA-104" });
    expect(d.respuesta).toContain("Lo consulto con el equipo");
  });

  it("tras la respuesta del gestor ya no escala la misma pregunta", async () => {
    const aprendido = { ...libre, informacionAdicional: `${libre.informacionAdicional}\n\nP: ¿Tiene plaza de garaje?\nR: Sí, plaza en el sótano incluida en el precio.` };
    const p = puerto([ocupado, aprendido]);
    const d = await decidirRespuesta(conv({ ultimoAssetId: "DEMO-WA-104" }), "¿incluye garaje?", p);
    expect(d.respuesta).toContain("plaza en el sótano");
    expect(p.escalarPregunta).not.toHaveBeenCalled();
  });

  it("oferta: pide confirmación y crea la oferta solo tras el SÍ", async () => {
    const p = puerto();
    const d1 = await decidirRespuesta(conv({ ultimoAssetId: "DEMO-WA-104" }), "Ofrezco 150.000 €", p);
    expect(d1.respuesta).toContain("¿La envío?");
    expect(d1.contexto.ofertaPendiente).toEqual({ assetId: "DEMO-WA-104", importe: 150000 });
    expect(p.crearOferta).not.toHaveBeenCalled();

    const d2 = await decidirRespuesta(conv({ ultimoAssetId: "DEMO-WA-104", contexto: d1.contexto }), "Sí", p);
    expect(p.crearOferta).toHaveBeenCalledWith(expect.objectContaining({ assetId: "DEMO-WA-104", importe: 150000 }));
    expect(d2.contexto.ofertaPendiente).toBeNull();
    expect(d2.respuesta).toContain("registrada");
  });

  it("oferta cancelada no se registra", async () => {
    const p = puerto();
    const d = await decidirRespuesta(conv({ contexto: { ofertaPendiente: { assetId: "DEMO-WA-104", importe: 1000 } } }), "No", p);
    expect(p.crearOferta).not.toHaveBeenCalled();
    expect(d.contexto.ofertaPendiente).toBeNull();
  });

  it("un contacto sin ficha no puede ofertar: se escala al gestor", async () => {
    const p = puerto();
    const d = await decidirRespuesta(conv({ compradorId: null, nombreComprador: null, ultimoAssetId: "DEMO-WA-104" }), "ofrezco 120.000", p);
    expect(p.escalarPregunta).toHaveBeenCalled();
    expect(d.contexto.ofertaPendiente ?? null).toBeNull();
  });

  it("en modo humano el asistente no contesta", async () => {
    const d = await decidirRespuesta(conv({ modo: "humano" }), "¿Está ocupado?", puerto());
    expect(d.respuesta).toBeNull();
    expect(d.intencion).toBe("modo_humano");
  });

  it("pedir una persona escala y avisa", async () => {
    const p = puerto();
    const d = await decidirRespuesta(conv(), "Quiero hablar con una persona", p);
    expect(p.escalarPregunta).toHaveBeenCalled();
    expect(d.acciones.some((a) => a.tipo === "aviso_gestor")).toBe(true);
  });
});

describe("mensajes proactivos", () => {
  it("explica por qué encaja la oportunidad", () => {
    const motivo = motivoEncaje(libre, {
      compradorId: "DEMO-COMP-01",
      categorias: ["Vivienda"],
      provincias: ["Madrid"],
      poblaciones: ["Getafe"],
      precioMin: 100000,
      precioMax: 200000,
    }, "poblacion");
    expect(motivo).toContain("vivienda");
    expect(motivo).toContain("Getafe");
    expect(motivo).toContain("200.000");
    const msg = mensajeOportunidad("Laura Gómez", libre, motivo);
    expect(msg.startsWith("Hola Laura")).toBe(true);
    expect(msg).toContain("DEMO-WA-104");
  });

  it("el upsell cita el activo ocupado que preguntó", () => {
    const npl = construirFicha({ id: "DEMO-WA-102", tip: "Vivienda", pob: "Alcorcón", prov: "Madrid", pub: true }, [{ categoria: "NPL", deuda: 182000 }], "", null);
    const msg = mensajeUpsell("Laura", npl, ocupado);
    expect(msg).toContain("DEMO-WA-101");
    expect(msg).toContain("NPL");
  });
});

describe("saludo con pregunta", () => {
  it("'Buenas, ¿incluye garaje?' es una pregunta, no un saludo", () => {
    expect(detectarIntencion("Buenas, ¿el DEMO-WA-104 incluye garaje?").tipo).toBe("pregunta");
    expect(detectarIntencion("Buenas tardes").tipo).toBe("saludo");
  });
});
