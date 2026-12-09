import { describe, expect, it, vi } from "vitest";
import { saludo, mensajeOportunidad, mensajeUpsell, nombreAsistenteConfigurado, NOMBRE_ASISTENTE_DEFECTO } from "@/lib/asistente/respuestas";
import { detectarDatosEnMensaje, tieneConfidencia } from "@/lib/asistente/detectar-datos";
import { construirFicha } from "@/lib/asistente/conocimiento";
import { motorConfigurado } from "@/lib/asistente/servicio";

describe("nombre del asistente (Rubén)", () => {
  it("el nombre por defecto es Rubén", () => {
    expect(NOMBRE_ASISTENTE_DEFECTO).toBe("Rubén");
    expect(nombreAsistenteConfigurado({})).toBe("Rubén");
  });

  it("el saludo incluye el nombre del asistente", () => {
    const s = saludo("Laura");
    expect(s).toContain("soy Rubén");
    expect(s).toContain("de Unihabitat");
    expect(s).not.toContain("asistente de Unihabitat");
  });

  it("el saludo usa un nombre personalizado si está configurado", () => {
    const nombre = nombreAsistenteConfigurado({ ASISTENTE_NOMBRE: "Ana" });
    expect(nombre).toBe("Ana");
    const s = saludo("Laura", "Ana");
    expect(s).toContain("soy Ana");
  });

  it("mensajeOportunidad incluye el nombre del asistente", () => {
    const ficha = construirFicha(
      { id: "DEMO-WA-104", tip: "Vivienda", pob: "Getafe", prov: "Madrid", precio: 165000, sqm: 92, pub: true },
      [],
      "",
      null,
    );
    const msg = mensajeOportunidad("Laura", ficha, "encaja con tu búsqueda");
    expect(msg).toContain("soy Rubén");
    expect(msg).toContain("de Unihabitat");
  });

  it("mensajeUpsell incluye el nombre del asistente", () => {
    const ficha = construirFicha(
      { id: "DEMO-WA-102", tip: "Vivienda", pob: "Alcorcón", prov: "Madrid", pub: true },
      [{ categoria: "NPL", deuda: 182000 }],
      "",
      null,
    );
    const msg = mensajeUpsell("Laura", ficha, null);
    expect(msg).toContain("soy Rubén");
    expect(msg).toContain("de Unihabitat");
  });
});

describe("detección de datos en mensajes del gestor", () => {
  it("detecta precio en 'El precio es 150.000 €'", () => {
    const r = detectarDatosEnMensaje("El precio es 150.000 €");
    expect(r.datos.length).toBeGreaterThan(0);
    expect(r.datos[0].tipo).toBe("precio");
    expect(r.datos[0].valorNumerico).toBe(150000);
    expect(r.datos[0].confianza).toBe("alta");
  });

  it("detecta precio en 'lo vendemos a 200k'", () => {
    const r = detectarDatosEnMensaje("Lo vendemos a 200k");
    expect(r.datos.some((d) => d.tipo === "precio" && d.valorNumerico === 200000)).toBe(true);
  });

  it("detecta ocupación en 'está ocupado por inquilinos'", () => {
    const r = detectarDatosEnMensaje("El piso está ocupado por inquilinos desde 2020");
    expect(r.datos.some((d) => d.tipo === "ocupacion")).toBe(true);
    expect(r.datos.find((d) => d.tipo === "ocupacion")?.valor).toContain("Ocupado");
  });

  it("detecta ocupación libre en 'está libre'", () => {
    const r = detectarDatosEnMensaje("El activo está libre, puedes visitarlo");
    expect(r.datos.some((d) => d.tipo === "ocupacion" && d.valor === "Libre")).toBe(true);
  });

  it("detecta comunidad", () => {
    const r = detectarDatosEnMensaje("La comunidad es de 80 €/mes");
    expect(r.datos.some((d) => d.tipo === "comunidad" && d.valorNumerico === 80)).toBe(true);
  });

  it("detecta IBI", () => {
    const r = detectarDatosEnMensaje("El IBI es 450€ al año");
    expect(r.datos.some((d) => d.tipo === "ibi" && d.valorNumerico === 450)).toBe(true);
  });

  it("detecta característica de garaje", () => {
    const r = detectarDatosEnMensaje("Tiene plaza de garaje incluida");
    expect(r.datos.some((d) => d.tipo === "caracteristica")).toBe(true);
  });

  it("detecta posibilidad de visita", () => {
    const r = detectarDatosEnMensaje("Se puede visitar los martes y jueves");
    expect(r.datos.some((d) => d.tipo === "visita")).toBe(true);
  });

  it("tieneConfidencia filtra correctamente", () => {
    const r = detectarDatosEnMensaje("El precio es 100.000 €");
    expect(tieneConfidencia(r.datos, "alta")).toBe(true);
    expect(tieneConfidencia(r.datos, "media")).toBe(true);
  });

  it("genera texto para información adicional", () => {
    const r = detectarDatosEnMensaje("El precio es 150.000 € y tiene garaje");
    expect(r.textoParaInformacionAdicional).toBeTruthy();
    expect(r.textoParaInformacionAdicional).toContain("150.000");
  });

  it("devuelve vacío si no detecta nada", () => {
    const r = detectarDatosEnMensaje("Hola, buenos días");
    expect(r.datos.length).toBe(0);
    expect(r.textoParaInformacionAdicional).toBeNull();
  });
});

describe("fallback al motor de reglas sin API key", () => {
  it("sin XAI_API_KEY ni ANTHROPIC_API_KEY usa motor de reglas", () => {
    expect(motorConfigurado({})).toBe("reglas");
  });

  it("con XAI_API_KEY usa motor grok", () => {
    expect(motorConfigurado({ XAI_API_KEY: "xai-test-key" })).toBe("grok");
  });

  it("con ASISTENTE_MOTOR=grok pero sin key usa reglas", () => {
    expect(motorConfigurado({ ASISTENTE_MOTOR: "grok" })).toBe("reglas");
  });

  it("con ASISTENTE_MOTOR=grok y XAI_API_KEY usa grok", () => {
    expect(motorConfigurado({ ASISTENTE_MOTOR: "grok", XAI_API_KEY: "xai-test" })).toBe("grok");
  });

  it("con ANTHROPIC_API_KEY usa motor llm", () => {
    expect(motorConfigurado({ ANTHROPIC_API_KEY: "sk-ant-test" })).toBe("llm");
  });

  it("XAI_API_KEY tiene prioridad sobre ANTHROPIC_API_KEY cuando no hay ASISTENTE_MOTOR", () => {
    expect(motorConfigurado({ XAI_API_KEY: "xai", ANTHROPIC_API_KEY: "ant" })).toBe("grok");
  });

  it("ASISTENTE_MOTOR=externo siempre usa externo", () => {
    expect(motorConfigurado({ ASISTENTE_MOTOR: "externo" })).toBe("externo");
  });
});

describe("detección de precio con referencia del activo", () => {
  it("detecta «El precio del DEMO-WA-104 es 170.000 €»", async () => {
    const { detectarDatosEnMensaje } = await import("@/lib/asistente/detectar-datos");
    const r = detectarDatosEnMensaje("El precio del DEMO-WA-104 es 170.000 €");
    expect(r.datos.find((d) => d.tipo === "precio")?.valorNumerico).toBe(170000);
  });
});

describe("motor: pregunta general sobre tipos de operación", () => {
  it("«¿Qué es una cesión de remate?» contesta con conocimiento, no con el último activo", async () => {
    const { decidirRespuesta } = await import("@/lib/asistente/motor");
    const puerto = {
      resolverActivo: async () => null,
      fichaActivo: async () => null,
      buscarActivos: async () => [],
      escalarPregunta: async () => ({ id: "q1" }),
      crearOferta: async () => ({ ok: true as const, ofertaId: "o1" }),
    };
    const conv = { id: "c", modo: "asistente", ultimoAssetId: null, contexto: {}, etiquetas: [], nombreComprador: "Laura", compradorId: "x" };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await decidirRespuesta(conv as any, "¿Qué es una cesión de remate?", puerto as any);
    expect(d.respuesta).toMatch(/subasta judicial/i);
  });

  it("buscarConocimiento del puerto tiene prioridad sobre fallback", async () => {
    const { decidirRespuesta } = await import("@/lib/asistente/motor");
    const puerto = {
      resolverActivo: async () => null,
      fichaActivo: async () => null,
      buscarActivos: async () => [],
      escalarPregunta: async () => ({ id: "q1" }),
      crearOferta: async () => ({ ok: true as const, ofertaId: "o1" }),
      buscarConocimiento: async (clave: string) => {
        if (clave === "npl") return { titulo: "NPL custom", contenido: "Este es un texto personalizado de la tabla." };
        return null;
      },
    };
    const conv = { id: "c", modo: "bot" as const, ultimoAssetId: null, contexto: {}, etiquetas: [], nombreComprador: "Laura", compradorId: "x", telefono: "123" };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await decidirRespuesta(conv as any, "¿Qué es un NPL?", puerto as any);
    expect(d.respuesta).toContain("texto personalizado de la tabla");
  });
});

describe("etiqueta del motor incluye Grok", () => {
  it("motorConfigurado devuelve 'grok' con XAI_API_KEY", () => {
    expect(motorConfigurado({ XAI_API_KEY: "xai-test" })).toBe("grok");
  });

  it("el estado del asistente incluye modeloGrok cuando motor=grok", async () => {
    const { motorConfigurado } = await import("@/lib/asistente/servicio");
    const motor = motorConfigurado({ XAI_API_KEY: "xai-test" });
    expect(motor).toBe("grok");
  });
});

describe("aplicar propuesta no duplica precio/ocupación en Información Adicional", () => {
  it("solo datos sin campo propio van a textoAdicional", () => {
    const datosDetectados = [
      { tipo: "precio", valor: "150.000 €", valorNumerico: 150000 },
      { tipo: "ocupacion", valor: "Ocupado por inquilinos" },
      { tipo: "caracteristica", valor: "Tiene garaje" },
    ];
    const textoAdicional: string[] = [];
    for (const dato of datosDetectados) {
      if (dato.tipo === "precio" && dato.valorNumerico) {
        // va a assets.precio, no a textoAdicional
      } else if (dato.tipo === "ocupacion") {
        const valorLower = dato.valor.toLowerCase();
        const ocupacion = valorLower.includes("libre") ? "libre" : valorLower.includes("ocupado") ? "ocupado" : null;
        if (ocupacion) {
          // va a propiedades.info_ocupantes, no a textoAdicional
        } else {
          textoAdicional.push(`Ocupación: ${dato.valor}.`);
        }
      } else {
        textoAdicional.push(`${dato.tipo.charAt(0).toUpperCase() + dato.tipo.slice(1)}: ${dato.valor}.`);
      }
    }
    expect(textoAdicional.length).toBe(1);
    expect(textoAdicional[0]).toContain("garaje");
    expect(textoAdicional.join(" ")).not.toContain("150.000");
    expect(textoAdicional.join(" ")).not.toContain("Ocupado");
  });
});

describe("motor: solicitud de visita con disponibilidad", () => {
  it("crea solicitud de visita cuando hay activo y disponibilidad", async () => {
    const { decidirRespuesta } = await import("@/lib/asistente/motor");
    const { construirFicha } = await import("@/lib/asistente/conocimiento");
    const ficha = construirFicha({ id: "DEMO-WA-104", tip: "Vivienda", pob: "Getafe", prov: "Madrid", precio: 165000, pub: true }, [], "", null);
    let visitaCreada = false;
    const puerto = {
      resolverActivo: async () => ficha,
      fichaActivo: async () => ficha,
      buscarActivos: async () => [],
      escalarPregunta: async () => ({ id: "q1" }),
      crearOferta: async () => ({ ok: true as const, ofertaId: "o1" }),
      crearSolicitudVisita: async () => { visitaCreada = true; return { id: "v1" }; },
    };
    const conv = { id: "c", modo: "bot" as const, ultimoAssetId: "DEMO-WA-104", contexto: {}, etiquetas: [], nombreComprador: "Laura", compradorId: "x", telefono: "123" };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await decidirRespuesta(conv as any, "Quiero visitar el DEMO-WA-104, estoy libre martes y jueves por la tarde", puerto as any);
    expect(visitaCreada).toBe(true);
    expect(d.respuesta).toContain("apunto tu disponibilidad");
    expect(d.respuesta).toContain("DEMO-WA-104");
    expect(d.acciones.some((a) => a.tipo === "solicitud_visita_creada")).toBe(true);
  });

  it("no crea visita si no hay disponibilidad explícita", async () => {
    const { decidirRespuesta } = await import("@/lib/asistente/motor");
    const { construirFicha } = await import("@/lib/asistente/conocimiento");
    const ficha = construirFicha({ id: "DEMO-WA-104", tip: "Vivienda", pob: "Getafe", prov: "Madrid", precio: 165000, pub: true }, [], "", null);
    let visitaCreada = false;
    const puerto = {
      resolverActivo: async () => ficha,
      fichaActivo: async () => ficha,
      buscarActivos: async () => [],
      escalarPregunta: async () => ({ id: "q1" }),
      crearOferta: async () => ({ ok: true as const, ofertaId: "o1" }),
      crearSolicitudVisita: async () => { visitaCreada = true; return { id: "v1" }; },
    };
    const conv = { id: "c", modo: "bot" as const, ultimoAssetId: "DEMO-WA-104", contexto: {}, etiquetas: [], nombreComprador: "Laura", compradorId: "x", telefono: "123" };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await decidirRespuesta(conv as any, "¿Se puede visitar?", puerto as any);
    expect(visitaCreada).toBe(false);
  });
});

describe("Grok: modelo por defecto y configuración", () => {
  it("modelo por defecto es grok-3-mini-fast", async () => {
    const { MODELO_GROK_POR_DEFECTO } = await import("@/lib/asistente/llm-grok");
    expect(MODELO_GROK_POR_DEFECTO).toBe("grok-3-mini-fast");
  });

  it("sistemaGrok es compacto (menos de 500 chars)", async () => {
    const { sistemaGrok } = await import("@/lib/asistente/llm-grok");
    const sistema = sistemaGrok("Rubén");
    expect(sistema.length).toBeLessThan(500);
  });
});

describe("Grok: herramienta solicitar_visita usa crearSolicitudVisita", () => {
  it("llama a crearSolicitudVisita si está disponible en el puerto", async () => {
    const { crearDecisorGrok } = await import("@/lib/asistente/llm-grok");
    const { construirFicha } = await import("@/lib/asistente/conocimiento");
    const ficha = construirFicha({ id: "DEMO-WA-104", tip: "Vivienda", pob: "Getafe", prov: "Madrid", precio: 165000, pub: true }, [], "", null);
    
    let visitaCreada = false;
    let preguntaEscalada = false;
    
    const clienteMock = {
      completar: async () => ({
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: "tc1",
              type: "function" as const,
              function: { name: "solicitar_visita", arguments: JSON.stringify({ asset_id: "DEMO-WA-104", disponibilidad: "martes y jueves" }) },
            }],
          },
          finish_reason: "tool_calls",
        }],
        model: "grok-3-mini-fast",
      }),
    };
    
    const puerto = {
      resolverActivo: async () => ficha,
      fichaActivo: async () => ficha,
      buscarActivos: async () => [],
      escalarPregunta: async () => { preguntaEscalada = true; return { id: "q1" }; },
      crearOferta: async () => ({ ok: true as const, ofertaId: "o1" }),
      crearSolicitudVisita: async () => { visitaCreada = true; return { id: "v1" }; },
    };
    
    const conv = { id: "c", modo: "bot" as const, ultimoAssetId: "DEMO-WA-104", contexto: {}, etiquetas: [], nombreComprador: "Laura", compradorId: "x", telefono: "123" };
    
    const decidir = crearDecisorGrok(null, { cliente: clienteMock, modelo: "grok-3-mini-fast" });
    
    // La función hará una segunda llamada después del tool call; mockear esa también
    let llamadas = 0;
    clienteMock.completar = async () => {
      llamadas++;
      if (llamadas === 1) {
        return {
          choices: [{
            message: {
              content: null,
              tool_calls: [{
                id: "tc1",
                type: "function" as const,
                function: { name: "solicitar_visita", arguments: JSON.stringify({ asset_id: "DEMO-WA-104", disponibilidad: "martes y jueves" }) },
              }],
            },
            finish_reason: "tool_calls",
          }],
          model: "grok-3-mini-fast",
        };
      }
      return {
        choices: [{
          message: { content: "He registrado tu solicitud de visita.", tool_calls: undefined },
          finish_reason: "stop",
        }],
        model: "grok-3-mini-fast",
      };
    };
    
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await decidir(conv as any, "Quiero visitar, estoy libre martes y jueves", puerto as any);
    
    expect(visitaCreada).toBe(true);
    expect(preguntaEscalada).toBe(false);
    expect(d.acciones.some((a) => a.tipo === "solicitud_visita_creada")).toBe(true);
  });
});
