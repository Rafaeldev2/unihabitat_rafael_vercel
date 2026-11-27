import { describe, expect, it } from "vitest";
import {
  ASSET_NDA_VERSION,
  assertNdaSignature,
  assetNdaIdentificador,
  assetNdaLabel,
  buildAssetNdaText,
  compromisoCheckboxLabel,
} from "@/lib/nda";
import {
  COMPROMISO_BUTTON,
  COMPROMISO_PLACEHOLDERS,
  CONDICIONES_REGISTRO_BUTTON,
  CONDICIONES_REGISTRO_CHECKBOX,
  CONDICIONES_REGISTRO_TITLE,
  condicionesRegistroPlainText,
} from "@/lib/legal-textos";

describe("texto del Compromiso por oportunidad", () => {
  it("incluye el identificador real, el clausulado y la versión", () => {
    const asset = {
      id: "TEST-DOC-001",
      referencia: "RC-001",
      pob: "Valdemoro",
      addr: "Calle Mayor 1",
    };
    const label = assetNdaLabel(asset);
    const identificador = assetNdaIdentificador(asset);
    const text = buildAssetNdaText(asset);

    expect(label).toBe("Valdemoro, Calle Mayor 1 (ref. RC-001)");
    expect(identificador).toBe("RC-001");
    expect(text).toContain("Compromiso de confidencialidad, no elusión y honorarios");
    expect(text).toContain("Identificador o denominación: RC-001.");
    expect(text).toContain("Valdemoro, Calle Mayor 1 (ref. RC-001)");
    expect(text).toContain(COMPROMISO_PLACEHOLDERS.modalidad);
    expect(text).toContain("no elusión");
    expect(text).toContain("10 % del Precio de Compra");
    expect(text).not.toContain("TEXTO PROVISIONAL");
    expect(ASSET_NDA_VERSION).toBe("2026-11-27");
    expect(compromisoCheckboxLabel(identificador)).toContain("oportunidad RC-001");
    expect(compromisoCheckboxLabel(identificador)).not.toContain("[IDENTIFICADOR]");
    expect(COMPROMISO_BUTTON).toBe("Aceptar el compromiso y acceder a la información");
  });

  it("si no hay referencia, usa el id del activo", () => {
    expect(assetNdaIdentificador({ id: "TEST-DOC-001" })).toBe("TEST-DOC-001");
    expect(buildAssetNdaText({ id: "TEST-DOC-001" })).toContain(
      "Identificador o denominación: TEST-DOC-001.",
    );
  });

  it("exige la casilla y un nombre completo", () => {
    expect(() => assertNdaSignature("Ana", false)).toThrow(/aceptas el Compromiso/);
    expect(() => assertNdaSignature("Ana", true)).toThrow(/nombre completo/);
    expect(assertNdaSignature("  Ana   López  ", true)).toBe("Ana López");
  });
});

describe("condiciones de registro", () => {
  it("conserva el título, la casilla y el botón del documento", () => {
    const text = condicionesRegistroPlainText();
    expect(CONDICIONES_REGISTRO_TITLE).toBe("Condiciones de registro y uso de la plataforma");
    expect(text).toContain(CONDICIONES_REGISTRO_TITLE);
    expect(text).toContain("UNIHABITAT SERVICIOS INMOBILIARIOS, S. L.");
    expect(text).toContain("acción afirmativa, expresa y no premarcada");
    expect(text).toContain("Compromiso de confidencialidad, no elusión y honorarios");
    expect(CONDICIONES_REGISTRO_CHECKBOX).toContain("He leído y acepto las Condiciones de registro y uso de la plataforma de UNIHABITAT.");
    expect(CONDICIONES_REGISTRO_BUTTON).toBe("Aceptar las condiciones y crear cuenta");
  });
});
