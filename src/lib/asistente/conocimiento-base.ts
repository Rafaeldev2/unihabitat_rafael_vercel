/**
 * Base de conocimiento editable del asistente: tipos de operación (NPL, CDR,
 * REO/ocupado), preguntas frecuentes y otros temas. Se guarda en la tabla
 * asistente_conocimiento y se puede editar desde /admin/config/asistente.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { fold } from "./conocimiento";

export interface EntradaConocimiento {
  id: string;
  clave: string;
  titulo: string;
  contenido: string;
  activo: boolean;
  orden: number;
  updatedAt: string;
  updatedBy: string | null;
}

function texto(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

export async function listarConocimiento(sb: SupabaseClient): Promise<EntradaConocimiento[]> {
  const { data, error } = await sb
    .from("asistente_conocimiento")
    .select("*")
    .order("orden", { ascending: true });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<Record<string, unknown>>).map((f) => ({
    id: texto(f.id),
    clave: texto(f.clave),
    titulo: texto(f.titulo),
    contenido: texto(f.contenido),
    activo: f.activo === true,
    orden: Number(f.orden) || 0,
    updatedAt: texto(f.updated_at),
    updatedBy: texto(f.updated_by) || null,
  }));
}

export async function buscarConocimiento(
  sb: SupabaseClient,
  clave: string,
): Promise<EntradaConocimiento | null> {
  const { data, error } = await sb
    .from("asistente_conocimiento")
    .select("*")
    .eq("clave", clave.toLowerCase())
    .eq("activo", true)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const f = data as Record<string, unknown>;
  return {
    id: texto(f.id),
    clave: texto(f.clave),
    titulo: texto(f.titulo),
    contenido: texto(f.contenido),
    activo: true,
    orden: Number(f.orden) || 0,
    updatedAt: texto(f.updated_at),
    updatedBy: texto(f.updated_by) || null,
  };
}

const CLAVES_CONOCIMIENTO: Record<string, string[]> = {
  npl: ["npl", "credito", "crédito", "prestamo", "préstamo", "non performing", "non-performing"],
  cdr: ["cdr", "cesion", "cesión", "remate", "subasta", "adjudicacion", "adjudicación"],
  reo: ["reo", "real estate owned", "banco", "fondo"],
  ocupado: ["ocupado", "ocupante", "inquilino", "desalojo", "lanzamiento"],
  visita: ["visita", "visitar", "cita", "ver el", "acceso"],
};

export function detectarClaveConocimiento(texto: string): string | null {
  const t = fold(texto);
  for (const [clave, palabras] of Object.entries(CLAVES_CONOCIMIENTO)) {
    for (const palabra of palabras) {
      if (t.includes(fold(palabra))) return clave;
    }
  }
  return null;
}

export async function buscarConocimientoPorTexto(
  sb: SupabaseClient,
  textoUsuario: string,
): Promise<EntradaConocimiento | null> {
  const clave = detectarClaveConocimiento(textoUsuario);
  if (!clave) return null;
  return buscarConocimiento(sb, clave);
}

export async function actualizarConocimiento(
  sb: SupabaseClient,
  input: { id: string; titulo?: string; contenido?: string; activo?: boolean; orden?: number; updatedBy: string },
): Promise<void> {
  const cambios: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: input.updatedBy };
  if (input.titulo !== undefined) cambios.titulo = input.titulo;
  if (input.contenido !== undefined) cambios.contenido = input.contenido;
  if (input.activo !== undefined) cambios.activo = input.activo;
  if (input.orden !== undefined) cambios.orden = input.orden;
  const { error } = await sb.from("asistente_conocimiento").update(cambios).eq("id", input.id);
  if (error) throw new Error(error.message);
}

export async function crearConocimiento(
  sb: SupabaseClient,
  input: { clave: string; titulo: string; contenido: string; orden?: number; createdBy: string },
): Promise<{ id: string }> {
  const { data, error } = await sb
    .from("asistente_conocimiento")
    .insert({
      clave: input.clave.toLowerCase().replace(/[^a-z0-9_-]/g, "_"),
      titulo: input.titulo,
      contenido: input.contenido,
      orden: input.orden ?? 99,
      updated_by: input.createdBy,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { id: texto((data as { id: string }).id) };
}

export async function eliminarConocimiento(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from("asistente_conocimiento").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export const CONOCIMIENTO_FALLBACK: Record<string, { titulo: string; contenido: string }> = {
  npl: {
    titulo: "NPL (Non-Performing Loan)",
    contenido: "Un NPL es un préstamo hipotecario en situación de impago. Al comprar un NPL, adquieres el crédito, no el inmueble directamente. Te conviertes en el acreedor y puedes negociar con el deudor para recuperar la deuda o ejecutar la garantía hipotecaria para quedarte con el inmueble.",
  },
  cdr: {
    titulo: "CDR (Cesión de Remate)",
    contenido: "Una cesión de remate es la transmisión del derecho de adjudicación tras una subasta judicial. El cesionario paga el importe del remate y los gastos de adjudicación, y recibe el inmueble una vez inscrito.",
  },
  reo: {
    titulo: "REO (Real Estate Owned)",
    contenido: "Un REO es un inmueble que ha pasado a propiedad del banco o fondo tras una ejecución hipotecaria. Se vende en compraventa directa y puede estar libre u ocupado.",
  },
  ocupado: {
    titulo: "Activo ocupado",
    contenido: "Un inmueble ocupado tiene personas viviendo en él. La venta incluye la obligación de gestionar el desalojo, que puede ser negociado o judicial.",
  },
  visita: {
    titulo: "Visitas",
    contenido: "Las visitas se coordinan con el equipo de Unihabitat. Indícanos tu disponibilidad y te confirmaremos la cita.",
  },
};

export function obtenerConocimientoFallback(clave: string): { titulo: string; contenido: string } | null {
  return CONOCIMIENTO_FALLBACK[clave] ?? null;
}
