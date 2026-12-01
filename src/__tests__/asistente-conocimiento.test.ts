import { describe, expect, it } from "vitest";
import {
  anadirRespuestaAprendida,
  bloqueRespuestaAprendida,
  buscarRespuestaAprendida,
  construirFicha,
  extraerRespuestasAprendidas,
  modalidadDesdeCategorias,
  ocupacionDesdeDatos,
  resumenActivo,
} from "@/lib/asistente/conocimiento";
import { detectarIntencion, extraerImporte } from "@/lib/asistente/intenciones";

describe("conocimiento del activo", () => {
  it("deduce la modalidad de las categorías de las cargas", () => {
    expect(modalidadDesdeCategorias(["NPL", "Vivienda"])).toBe("npl");
    expect(modalidadDesdeCategorias(["CDR"])).toBe("cdr");
    expect(modalidadDesdeCategorias(["Cesión de remate"])).toBe("cdr");
    expect(modalidadDesdeCategorias(["REO", "Vivienda"])).toBe("venta");
  });

  it("deduce la ocupación de info_ocupantes y, si no hay, de la categoría", () => {
    expect(ocupacionDesdeDatos(["Ocupado sin título"], []).ocupacion).toBe("ocupado");
    expect(ocupacionDesdeDatos(["Libre, con llaves"], []).ocupacion).toBe("libre");
    expect(ocupacionDesdeDatos(["Sin ocupantes"], []).ocupacion).toBe("libre");
    expect(ocupacionDesdeDatos(["—"], ["OCUPADO"]).ocupacion).toBe("ocupado");
    expect(ocupacionDesdeDatos([""], ["CDR"]).ocupacion).toBe("desconocida");
  });

  it("construye la ficha con deuda sumada, URL pública y resumen", () => {
    const f = construirFicha(
      { id: "DEMO-WA-102", referencia: "DEMO-WA-102", public_slug: "demo-wa-102", tip: "Vivienda", pob: "Alcorcón", prov: "Madrid", sqm: 85, precio: null, pub: true },
      [{ categoria: "NPL", deuda: 150000, info_ocupantes: "Ocupado por el deudor" }, { categoria: "NPL", deuda: "32000" }],
      "",
      "https://staging.example/",
    );
    expect(f.modalidad).toBe("npl");
    expect(f.deuda).toBe(182000);
    expect(f.ocupacion).toBe("ocupado");
    expect(f.url).toBe("https://staging.example/portal/inmueble/demo-wa-102");
    expect(resumenActivo(f)).toContain("NPL");
    expect(resumenActivo(f)).toContain("Alcorcón (Madrid)");
  });

  it("aprende: el bloque P/R del gestor se recupera con otra redacción", () => {
    const bloque = bloqueRespuestaAprendida({
      pregunta: "¿Tiene plaza de garaje?",
      respuesta: "Sí, incluye una plaza de garaje en el sótano.",
      autor: "Modesto",
      fecha: new Date("2026-12-01T10:00:00Z"),
    });
    const info = anadirRespuestaAprendida("Vivienda libre con llaves.", bloque);
    expect(extraerRespuestasAprendidas(info)).toHaveLength(1);
    expect(buscarRespuestaAprendida(info, "hola, ¿el piso tiene garaje?")?.respuesta).toContain("plaza de garaje");
    expect(buscarRespuestaAprendida(info, "¿cuánto paga de comunidad?")).toBeNull();
  });
});

describe("intenciones por reglas", () => {
  it("lee importes en formatos habituales", () => {
    expect(extraerImporte("ofrezco 150.000 €")).toBe(150000);
    expect(extraerImporte("te doy 150k")).toBe(150000);
    expect(extraerImporte("140 mil")).toBe(140000);
    expect(extraerImporte("1,2 millones")).toBe(1200000);
    expect(extraerImporte("ref DEMO-WA-101")).toBeNull();
  });

  it("distingue oferta, confirmación, pregunta y petición de persona", () => {
    expect(detectarIntencion("Ofrezco 150.000 € por el piso")).toEqual({ tipo: "oferta", importe: 150000 });
    expect(detectarIntencion("Quiero hacer una oferta")).toEqual({ tipo: "oferta", importe: null });
    expect(detectarIntencion("Sí")).toEqual({ tipo: "confirmar" });
    expect(detectarIntencion("no, cancela")).toEqual({ tipo: "cancelar" });
    expect(detectarIntencion("¿Está ocupado?")).toMatchObject({ tipo: "pregunta", temas: ["ocupacion"] });
    expect(detectarIntencion("¿Es NPL o cesión de remate?")).toMatchObject({ tipo: "pregunta" });
    expect(detectarIntencion("Prefiero hablar con una persona")).toEqual({ tipo: "humano" });
    expect(detectarIntencion("Hola")).toEqual({ tipo: "saludo" });
  });
});
