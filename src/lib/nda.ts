/**
 * Compromiso de confidencialidad, no elusión y honorarios, por oportunidad
 * (activo). El texto legal vive en `legal-textos.ts`. Cambia
 * `ASSET_NDA_VERSION` cuando UniHabitat entregue un clausulado nuevo; una
 * aceptación antigua no cubre una versión nueva.
 */

import {
  COMPROMISO_PLACEHOLDERS,
  compromisoCheckboxLabel,
  compromisoPlainText,
  type CompromisoCampos,
} from "@/lib/legal-textos";

export const ASSET_NDA_VERSION = "2026-11-27";

export const NDA_NOT_ACCEPTED = "NDA no aceptado";

export interface AssetNdaLabelInput {
  id: string;
  referencia?: string | null;
  pob?: string | null;
  addr?: string | null;
}

export type AssetDocumentosGate =
  | { state: "open" }
  | { state: "denied" }
  | {
      state: "nda";
      version: string;
      text: string;
      assetLabel: string;
      identificador: string;
    };

export interface AssetNdaSignerRow {
  nombreFirma: string;
  acceptedAt: string;
  version: string;
}

function present(value: string | null | undefined): string {
  const text = value?.trim() ?? "";
  if (!text || text === "—") return "";
  return text;
}

/** Nombre y referencia que se intercalan en el texto del compromiso. */
export function assetNdaLabel(asset: AssetNdaLabelInput): string {
  const ref = present(asset.referencia) || asset.id;
  const place = [present(asset.pob), present(asset.addr)].filter(Boolean).join(", ");
  return place ? `${place} (ref. ${ref})` : ref;
}

/** Referencia real de la oportunidad, si existe; si no, el id del activo. */
export function assetNdaIdentificador(asset: AssetNdaLabelInput): string {
  return present(asset.referencia) || present(asset.id) || COMPROMISO_PLACEHOLDERS.identificador;
}

export function assetCompromisoCampos(asset: AssetNdaLabelInput): CompromisoCampos {
  const identificador = assetNdaIdentificador(asset);
  const label = assetNdaLabel(asset);
  return {
    identificador,
    activo: label,
  };
}

export { compromisoCheckboxLabel };

/**
 * Texto íntegro del Compromiso (Documento 2), con el identificador de la
 * oportunidad cuando se conoce.
 */
export function buildAssetNdaText(asset: AssetNdaLabelInput | string): string {
  if (typeof asset === "string") {
    return compromisoPlainText({
      identificador: asset,
      activo: asset,
    });
  }
  return compromisoPlainText(assetCompromisoCampos(asset));
}

/** Nombre completo escrito a mano como firma. Exige la casilla de aceptación. */
export function assertNdaSignature(nombre: string, accepted: boolean): string {
  if (!accepted) throw new Error("Marca que has leído y aceptas el Compromiso");
  const name = nombre.trim().replace(/\s+/g, " ");
  const parts = name.split(" ").filter(Boolean);
  if (parts.length < 2 || name.length < 5) {
    throw new Error("Escribe tu nombre completo");
  }
  return name;
}
