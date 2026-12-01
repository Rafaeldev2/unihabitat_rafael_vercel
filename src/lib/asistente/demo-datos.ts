/**
 * Datos ficticios de la demo del asistente (solo staging). La semilla SQL
 * está en `supabase/seeds/asistente-demo-staging.sql`; el botón «Reiniciar
 * demo» restaura esta Información Adicional.
 */

export const INFO_ADICIONAL_DEMO: Record<string, string> = {
  "DEMO-WA-101": [
    "Ocupado sin título desde 2023. No se puede visitar el interior.",
    "Comunidad: 65 €/mes. IBI: 410 €/año.",
    "Cargas: solo la hipoteca, que se cancela con la venta.",
  ].join("\n"),
  "DEMO-WA-102": [
    "Crédito hipotecario con deuda total de 182.000 €. El deudor sigue viviendo en la vivienda.",
    "Subasta señalada para marzo de 2027.",
  ].join("\n"),
  "DEMO-WA-103": [
    "Cesión de remate: el cesionario paga el remate y los gastos de adjudicación.",
    "Vivienda libre, comprobado en visita exterior de noviembre de 2026.",
  ].join("\n"),
  "DEMO-WA-104": [
    "Vivienda libre con llaves. Se puede visitar con cita previa los martes y jueves.",
    "3 dormitorios, 1 baño y ascensor. Comunidad: 80 €/mes.",
  ].join("\n"),
  "DEMO-WA-105": "Local a pie de calle, libre. Licencia de actividad anterior: comercio minorista.",
};

export const COMPRADORES_DEMO = [
  { id: "DEMO-COMP-01", nombre: "Laura", telefono: "34600000101" },
  { id: "DEMO-COMP-02", nombre: "Javier", telefono: "34600000102" },
  { id: "DEMO-COMP-03", nombre: "Marta", telefono: "34600000103" },
] as const;
