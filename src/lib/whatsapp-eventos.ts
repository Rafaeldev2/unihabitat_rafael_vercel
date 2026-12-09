/**
 * Lectura del POST de Meta: mensajes, estados de entrega y ecos de la app
 * de WhatsApp Business. No llama a la API ni toca la base de datos.
 */

export interface MensajeWhatsappEntrante {
  telefono: string;
  wamid: string;
  cuerpo: string;
  tipo: string;
  mediaId: string | null;
  timestamp: string | null;
  nombrePerfil: string | null;
  phoneNumberId: string | null;
  /** Foto, audio, documento, ubicación…: no debe pasar al LLM. */
  requiereGestor: boolean;
}

export interface EstadoEntregaWhatsapp {
  wamid: string;
  estado: "sent" | "delivered" | "read" | "failed";
  timestamp: string | null;
  destinatario: string | null;
  detalle: string | null;
  phoneNumberId: string | null;
}

export interface EcoGestorWhatsapp {
  telefono: string;
  wamid: string;
  cuerpo: string;
  tipo: string;
  mediaId: string | null;
  timestamp: string | null;
  phoneNumberId: string | null;
}

export interface EventosWebhookWhatsapp {
  mensajes: MensajeWhatsappEntrante[];
  estados: EstadoEntregaWhatsapp[];
  ecos: EcoGestorWhatsapp[];
  ignorados: string[];
}

const TIPOS_TEXTO = new Set(["text", "button", "interactive"]);
const ESTADOS_ENTREGA = new Set(["sent", "delivered", "read", "failed"]);

const ETIQUETA_MEDIA: Record<string, string> = {
  image: "Foto",
  audio: "Audio",
  document: "Documento",
  video: "Vídeo",
  location: "Ubicación",
  contacts: "Contacto",
  sticker: "Sticker",
};

const ACUSE_MEDIA: Record<string, string> = {
  image: "He recibido tu foto. Un gestor la revisa y te escribe enseguida.",
  audio: "He recibido tu audio. Un gestor lo escucha y te escribe enseguida.",
  document: "He recibido tu documento. Un gestor lo revisa y te escribe enseguida.",
  video: "He recibido tu vídeo. Un gestor lo revisa y te escribe enseguida.",
  location: "He recibido tu ubicación. Un gestor la revisa y te escribe enseguida.",
  contacts: "He recibido el contacto. Un gestor lo revisa y te escribe enseguida.",
  sticker: "He recibido tu sticker. Un gestor lo ve y te escribe enseguida.",
};

function texto(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function objeto(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function timestampMetaAIso(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const fecha = new Date(ms);
    return Number.isFinite(fecha.getTime()) ? fecha.toISOString() : null;
  }
  const crudo = texto(value);
  if (!crudo) return null;
  if (/^\d+$/.test(crudo)) return timestampMetaAIso(Number(crudo));
  const parsed = Date.parse(crudo);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

export function etiquetaMedia(tipo: string): string {
  return ETIQUETA_MEDIA[tipo] ?? "Mensaje";
}

export function acuseMedia(tipo: string): string {
  return ACUSE_MEDIA[tipo] ?? "He recibido tu mensaje. Un gestor lo revisa y te escribe enseguida.";
}

export function requiereGestor(tipo: string): boolean {
  return !TIPOS_TEXTO.has(tipo);
}

/** Lo que se guarda y se enseña. Nunca el marcador `[image]` que iría al LLM. */
export function cuerpoAlmacenado(mensaje: Pick<MensajeWhatsappEntrante, "tipo" | "cuerpo" | "requiereGestor">): string {
  if (!mensaje.requiereGestor) return mensaje.cuerpo;
  const etiqueta = etiquetaMedia(mensaje.tipo);
  return mensaje.cuerpo ? `${etiqueta}: ${mensaje.cuerpo}` : etiqueta;
}

function idDeBloque(row: Record<string, unknown>, tipo: string): string | null {
  const bloque = objeto(row[tipo]);
  const id = texto(bloque?.id);
  return id || null;
}

function captionDe(row: Record<string, unknown>, tipo: string): string {
  return texto(objeto(row[tipo])?.caption);
}

function cuerpoDe(row: Record<string, unknown>, tipo: string): string {
  if (tipo === "text") return texto(objeto(row.text)?.body);
  if (tipo === "button") {
    const button = objeto(row.button);
    return texto(button?.text) || texto(button?.payload);
  }
  if (tipo === "interactive") {
    const inter = objeto(row.interactive);
    const boton = objeto(inter?.button_reply);
    const lista = objeto(inter?.list_reply);
    return texto(boton?.title) || texto(lista?.title) || texto(lista?.description) || texto(boton?.id) || texto(lista?.id);
  }
  if (tipo === "location") {
    const loc = objeto(row.location);
    const nombre = texto(loc?.name) || texto(loc?.address);
    if (nombre) return nombre;
    const lat = loc?.latitude;
    const lng = loc?.longitude;
    if (typeof lat === "number" && typeof lng === "number") return `${lat},${lng}`;
    return "";
  }
  if (tipo === "contacts") {
    const lista = Array.isArray(row.contacts) ? row.contacts : [];
    const primero = objeto(lista[0]);
    const nombre = objeto(primero?.name);
    return texto(nombre?.formatted_name);
  }
  return captionDe(row, tipo);
}

interface ContactoMeta {
  waId: string;
  userId: string;
  nombre: string;
}

function contactosDe(value: Record<string, unknown>): ContactoMeta[] {
  const lista = Array.isArray(value.contacts) ? value.contacts : [];
  const out: ContactoMeta[] = [];
  for (const item of lista) {
    const row = objeto(item);
    if (!row) continue;
    const perfil = objeto(row.profile);
    out.push({
      waId: texto(row.wa_id),
      userId: texto(row.user_id),
      nombre: texto(perfil?.name),
    });
  }
  return out;
}

function identidadDe(row: Record<string, unknown>, contactos: ContactoMeta[]): { telefono: string; nombrePerfil: string | null } {
  const from = texto(row.from);
  const fromUser = texto(row.from_user_id) || texto(row.user_id);
  const coincidente = contactos.find((c) => (from && (c.waId === from || c.userId === from)) || (fromUser && (c.userId === fromUser || c.waId === fromUser)));
  const nombre = coincidente?.nombre || contactos.find((c) => c.nombre)?.nombre || "";
  const telefono = from || coincidente?.waId || contactos.find((c) => c.waId)?.waId || fromUser || coincidente?.userId || contactos.find((c) => c.userId)?.userId || "";
  return { telefono, nombrePerfil: nombre || null };
}

function phoneNumberIdDe(value: Record<string, unknown>): string | null {
  const metadata = objeto(value.metadata);
  return texto(metadata?.phone_number_id) || null;
}

function mensajeDe(row: Record<string, unknown>, value: Record<string, unknown>, contactos: ContactoMeta[]): MensajeWhatsappEntrante | null {
  const tipo = texto(row.type) || "desconocido";
  const { telefono, nombrePerfil } = identidadDe(row, contactos);
  const wamid = texto(row.id);
  if (!telefono || !wamid) return null;
  const gestor = requiereGestor(tipo);
  return {
    telefono,
    wamid,
    cuerpo: cuerpoDe(row, tipo),
    tipo,
    mediaId: gestor ? idDeBloque(row, tipo) : null,
    timestamp: timestampMetaAIso(row.timestamp),
    nombrePerfil,
    phoneNumberId: phoneNumberIdDe(value),
    requiereGestor: gestor,
  };
}

function estadosDe(value: Record<string, unknown>): EstadoEntregaWhatsapp[] {
  const lista = Array.isArray(value.statuses) ? value.statuses : [];
  const phoneNumberId = phoneNumberIdDe(value);
  const out: EstadoEntregaWhatsapp[] = [];
  for (const item of lista) {
    const row = objeto(item);
    if (!row) continue;
    const estado = texto(row.status);
    const wamid = texto(row.id);
    if (!ESTADOS_ENTREGA.has(estado) || !wamid) continue;
    const errores = Array.isArray(row.errors) ? row.errors : [];
    const primero = objeto(errores[0]);
    const detalle = texto(primero?.message) || texto(primero?.title) || texto(primero?.code) || null;
    out.push({
      wamid,
      estado: estado as EstadoEntregaWhatsapp["estado"],
      timestamp: timestampMetaAIso(row.timestamp),
      destinatario: texto(row.recipient_id) || null,
      detalle,
      phoneNumberId,
    });
  }
  return out;
}

function ecosDe(value: Record<string, unknown>): EcoGestorWhatsapp[] {
  const lista = Array.isArray(value.message_echoes) ? value.message_echoes : [];
  const phoneNumberId = phoneNumberIdDe(value);
  const out: EcoGestorWhatsapp[] = [];
  for (const item of lista) {
    const row = objeto(item);
    if (!row) continue;
    const tipo = texto(row.type) || "text";
    const telefono = texto(row.to) || texto(row.recipient_id);
    const wamid = texto(row.id);
    if (!telefono || !wamid) continue;
    out.push({
      telefono,
      wamid,
      cuerpo: cuerpoAlmacenado({
        tipo,
        cuerpo: cuerpoDe(row, tipo),
        requiereGestor: requiereGestor(tipo),
      }),
      tipo,
      mediaId: idDeBloque(row, tipo),
      timestamp: timestampMetaAIso(row.timestamp),
      phoneNumberId,
    });
  }
  return out;
}

/**
 * Separa el POST de Meta. Si `phoneNumberIdEsperado` tiene valor, descarta
 * los cambios de otro número (staging y producción no se mezclan).
 */
export function clasificarWebhookWhatsapp(payload: unknown, phoneNumberIdEsperado?: string | null): EventosWebhookWhatsapp {
  const eventos: EventosWebhookWhatsapp = { mensajes: [], estados: [], ecos: [], ignorados: [] };
  const raiz = objeto(payload);
  const entry = raiz && Array.isArray(raiz.entry) ? raiz.entry : [];
  const esperado = (phoneNumberIdEsperado ?? "").trim();
  for (const item of entry) {
    const entryRow = objeto(item);
    const changes = entryRow && Array.isArray(entryRow.changes) ? entryRow.changes : [];
    for (const change of changes) {
      const changeRow = objeto(change);
      if (!changeRow) continue;
      const field = texto(changeRow.field);
      const value = objeto(changeRow.value);
      if (!value) {
        if (field) eventos.ignorados.push(field);
        continue;
      }
      const phoneNumberId = phoneNumberIdDe(value);
      if (esperado && phoneNumberId !== esperado) {
        eventos.ignorados.push(phoneNumberId ? `phone_number_id:${phoneNumberId}` : "phone_number_id");
        continue;
      }
      if (field === "history" || field === "smb_app_state_sync") {
        eventos.ignorados.push(field);
        continue;
      }
      if (field === "smb_message_echoes") {
        eventos.ecos.push(...ecosDe(value));
        continue;
      }
      if (field && field !== "messages") {
        eventos.ignorados.push(field);
        continue;
      }
      const contactos = contactosDe(value);
      const lista = Array.isArray(value.messages) ? value.messages : [];
      for (const mensaje of lista) {
        const row = objeto(mensaje);
        if (!row) continue;
        const parsed = mensajeDe(row, value, contactos);
        if (parsed) eventos.mensajes.push(parsed);
      }
      eventos.estados.push(...estadosDe(value));
    }
  }
  return eventos;
}

export function extraerMensajesWhatsapp(payload: unknown, phoneNumberIdEsperado?: string | null): MensajeWhatsappEntrante[] {
  return clasificarWebhookWhatsapp(payload, phoneNumberIdEsperado).mensajes;
}

const RANGO_ENTREGA: Record<string, number> = { sent: 1, delivered: 2, read: 3 };

/** Un acuse posterior no pisa uno anterior (read no vuelve a sent). failed no pisa read. */
export function estadoEntregaGana(actual: string | null | undefined, incoming: string): boolean {
  if (incoming === "failed") return actual !== "read";
  const previo = actual ? RANGO_ENTREGA[actual] ?? 0 : 0;
  const nuevo = RANGO_ENTREGA[incoming] ?? 0;
  return nuevo > 0 && nuevo >= previo;
}

export function minutosEcoHumano(env: Record<string, string | undefined>): number {
  const n = Number((env.WHATSAPP_ECO_HUMANO_MINUTOS ?? "").trim());
  if (!Number.isFinite(n) || n <= 0) return 120;
  return Math.min(Math.floor(n), 24 * 60);
}

export function planModoTrasEco(input: {
  modo: "bot" | "humano";
  humanoAutomatico: boolean;
  ahora: Date;
  minutos: number;
}): { cambiar: false } | { cambiar: true; humanoHasta: string } {
  if (input.modo === "humano" && !input.humanoAutomatico) return { cambiar: false };
  return {
    cambiar: true,
    humanoHasta: new Date(input.ahora.getTime() + input.minutos * 60_000).toISOString(),
  };
}

export function modoHumanoExpirado(input: {
  modo: "bot" | "humano";
  humanoAutomatico: boolean;
  humanoHasta: string | null | undefined;
  ahora: Date;
}): boolean {
  if (input.modo !== "humano" || !input.humanoAutomatico || !input.humanoHasta) return false;
  const t = Date.parse(input.humanoHasta);
  return Number.isFinite(t) && t <= input.ahora.getTime();
}
