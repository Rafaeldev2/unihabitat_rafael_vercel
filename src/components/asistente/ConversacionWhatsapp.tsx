"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bot, Building2, ExternalLink, Hand, Loader2, RefreshCw, Send, UserRound } from "lucide-react";
import {
  enviarMensajeGestor,
  setModoConversacion,
  type ConversacionDetalle,
} from "@/app/actions/asistente";
import { raiseActionError } from "@/lib/action-result";
import type { MensajeAsistente } from "@/lib/asistente/servicio";
import { toast } from "@/lib/toast";

export interface InfoActivoConversacion {
  id: string;
  referencia: string;
  tipo: string;
  poblacion: string;
  provincia: string;
  precio: number | null;
  ocupacion: "ocupado" | "libre" | "desconocida";
  modalidad: "npl" | "cdr" | "venta";
  url: string | null;
}

const ETIQUETA_AUTOR: Record<MensajeAsistente["autor"], string> = {
  comprador: "Comprador",
  asistente: "Asistente",
  gestor: "Gestor",
};

const ETIQUETA_ESTADO: Record<string, string> = {
  recibido: "",
  enviado: "Enviado",
  dry_run: "Dry-run (no sale)",
  simulado: "Simulador",
  error: "Error",
  pendiente_reintento: "Pendiente de reintento",
};

const ETIQUETA_ENTREGA: Record<string, string> = {
  sent: "Enviado a WhatsApp",
  delivered: "Entregado",
  read: "Leído",
  failed: "Falló la entrega",
};

export function hora(iso: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

export function BurbujaGestor({ m }: { m: MensajeAsistente }) {
  const entrante = m.direccion === "entrante";
  const color = entrante
    ? "self-start bg-white text-text border border-border"
    : m.autor === "gestor"
      ? "self-end bg-gold/15 text-navy border border-gold/30"
      : "self-end bg-navy text-white";
  const sub = entrante || m.autor === "gestor" ? "text-muted" : "text-white/60";
  return (
    <div className={`max-w-[78%] rounded-lg px-3 py-2 text-sm leading-relaxed ${color}`} data-autor={m.autor}>
      <div className={`mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide ${m.autor === "gestor" ? "text-gold" : sub}`}>
        {m.autor === "asistente" ? <Bot size={11} /> : m.autor === "gestor" ? <Hand size={11} /> : <UserRound size={11} />}
        {ETIQUETA_AUTOR[m.autor]}
        {m.assetId ? <span className="normal-case tracking-normal opacity-80">· {m.assetId}</span> : null}
      </div>
      <div className="whitespace-pre-wrap break-words">{m.cuerpo}</div>
      <div className={`mt-1 flex justify-between gap-3 text-[10px] ${sub}`}>
        <span>{[ETIQUETA_ESTADO[m.estado] ?? m.estado, m.estadoEntrega ? (ETIQUETA_ENTREGA[m.estadoEntrega] ?? m.estadoEntrega) : ""].filter(Boolean).join(" · ")}</span>
        <span>{hora(m.createdAt)}</span>
      </div>
    </div>
  );
}

function formatearPrecio(precio: number | null): string {
  if (precio == null) return "Precio a consultar";
  return `${precio.toLocaleString("es-ES")} €`;
}

function etiquetaOcupacion(ocupacion: "ocupado" | "libre" | "desconocida"): { texto: string; clase: string } {
  switch (ocupacion) {
    case "ocupado":
      return { texto: "Ocupado", clase: "bg-red/10 text-red" };
    case "libre":
      return { texto: "Libre", clase: "bg-green/10 text-green" };
    default:
      return { texto: "Sin datos", clase: "bg-muted/10 text-muted" };
  }
}

function etiquetaModalidad(modalidad: "npl" | "cdr" | "venta"): string {
  switch (modalidad) {
    case "npl":
      return "NPL";
    case "cdr":
      return "CDR";
    default:
      return "Venta";
  }
}

function CabeceraActivo({ activo }: { activo: InfoActivoConversacion }) {
  const ocup = etiquetaOcupacion(activo.ocupacion);
  const lugar = activo.poblacion && activo.provincia && activo.poblacion !== activo.provincia
    ? `${activo.poblacion} (${activo.provincia})`
    : activo.poblacion || activo.provincia || "España";

  return (
    <div className="flex items-start gap-3 rounded-lg border border-gold/30 bg-gold/5 px-4 py-3" data-testid="cabecera-activo">
      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-gold/15 text-gold">
        <Building2 size={20} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-navy">{activo.referencia}</span>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${ocup.clase}`}>{ocup.texto}</span>
          <span className="rounded bg-navy/10 px-1.5 py-0.5 text-[10px] font-medium text-navy">{etiquetaModalidad(activo.modalidad)}</span>
        </div>
        <div className="mt-0.5 text-sm text-muted">
          {activo.tipo} en {lugar} · <span className="font-medium text-navy">{formatearPrecio(activo.precio)}</span>
        </div>
      </div>
      <div className="flex gap-2">
        <Link
          href={`/admin/assets/${encodeURIComponent(activo.id)}`}
          className="flex items-center gap-1 rounded-md border border-border bg-white px-2.5 py-1.5 text-xs font-medium text-navy hover:bg-cream"
        >
          Ver ficha <ExternalLink size={11} />
        </Link>
      </div>
    </div>
  );
}

/**
 * Historial de WhatsApp con control humano: el gestor toma la conversación
 * (el asistente deja de contestar), escribe y la devuelve al asistente.
 */
export function ConversacionWhatsapp({
  compradorId,
  conversacionId,
  compacto = false,
}: {
  compradorId?: string;
  conversacionId?: string;
  compacto?: boolean;
}) {
  const [conv, setConv] = useState<ConversacionDetalle | null>(null);
  const [activo, setActivo] = useState<InfoActivoConversacion | null>(null);
  const listaRef = useRef<HTMLDivElement>(null);
  const totalMensajes = conv?.mensajes.length ?? 0;
  useEffect(() => {
    const el = listaRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [totalMensajes]);
  const [cargando, setCargando] = useState(true);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (conversacionId) params.set("id", conversacionId);
      else if (compradorId) params.set("compradorId", compradorId);
      const res = await fetch(`/api/asistente/conversacion?${params}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? `Error ${res.status}`);
        setCargando(false);
        return;
      }
      const data = await res.json();
      setError(null);
      setConv(data.conversacion);
      setActivo(data.infoActivo ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de red");
    }
    setCargando(false);
  }, [compradorId, conversacionId]);

  useEffect(() => {
    setCargando(true);
    void cargar();
    const t = setInterval(() => void cargar(), 5000);
    return () => clearInterval(t);
  }, [cargar]);

  async function cambiarModo(modo: "bot" | "humano") {
    if (!conv) return;
    try {
      const r = await setModoConversacion(conv.id, modo);
      raiseActionError(r);
      setConv(r.conversacion);
      toast.success(modo === "humano" ? "Has tomado la conversación" : "El asistente vuelve a contestar");
    } catch (err) {
      toast.error("No se pudo cambiar", { description: err instanceof Error ? err.message : String(err) });
    }
  }

  async function enviar() {
    if (!conv || !texto.trim()) return;
    setEnviando(true);
    try {
      const r = await enviarMensajeGestor(conv.id, texto);
      raiseActionError(r);
      setConv(r.conversacion);
      setTexto("");
    } catch (err) {
      toast.error("No se pudo enviar", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setEnviando(false);
    }
  }

  if (cargando) {
    return <div className="flex items-center gap-2 text-sm text-muted"><Loader2 size={14} className="animate-spin" /> Cargando conversación…</div>;
  }
  if (error) return <p className="text-sm text-red">{error}</p>;
  if (!conv) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-white p-6 text-center text-sm text-muted">
        Este comprador aún no ha escrito por WhatsApp.
        <div className="mt-2">
          <Link href="/admin/asistente/simulador" className="text-gold hover:underline">Probar en el simulador</Link>
        </div>
      </div>
    );
  }

  const humano = conv.modo === "humano";
  return (
    <div className="flex flex-col gap-3" data-testid="conversacion-whatsapp">
      {activo ? <CabeceraActivo activo={activo} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-white px-4 py-3">
        <div className="text-sm">
          <span className="font-semibold text-navy">{conv.compradorNombre ?? conv.nombrePerfil ?? "Contacto sin ficha"}</span>
          <span className="ml-2 text-muted">+{conv.telefono}</span>
          {conv.etiquetas.includes("interes_ocupado") ? (
            <span className="ml-2 rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-medium text-gold">Preguntó por ocupado → upsell</span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${humano ? "bg-gold/15 text-gold" : "bg-green/10 text-green"}`}>
            {humano ? "Gestor al mando" : "Asistente activo"}
          </span>
          <button
            type="button"
            onClick={() => void cambiarModo(humano ? "bot" : "humano")}
            className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-navy hover:bg-cream"
          >
            {humano ? <Bot size={12} /> : <Hand size={12} />}
            {humano ? "Devolver al asistente" : "Tomar control"}
          </button>
          <button type="button" onClick={() => void cargar()} className="rounded-md border border-border p-1.5 text-muted hover:bg-cream" title="Actualizar">
            <RefreshCw size={12} />
          </button>
        </div>
      </div>
      {conv.fueraDeVentana ? (
        <p className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-navy" data-testid="aviso-ventana-24h">
          Han pasado más de 24 h desde el último mensaje de este contacto. Un texto libre no se entregará: hace falta una plantilla de WhatsApp.
        </p>
      ) : null}
      <div ref={listaRef} className={`flex flex-col gap-2 overflow-y-auto rounded-lg bg-cream/60 p-3 ${compacto ? "max-h-[360px]" : "max-h-[520px]"}`}>
        {conv.mensajes.length === 0 ? <p className="text-sm text-muted">Sin mensajes.</p> : conv.mensajes.map((m) => <BurbujaGestor key={m.id} m={m} />)}
      </div>
      <div className="flex gap-2">
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="flex-1 rounded-md border border-border p-2.5 text-sm outline-none focus:border-navy"
          rows={2}
          placeholder={humano ? "Escribe como gestor…" : "Escribe como gestor (para pausar al asistente, toma el control)…"}
        />
        <button
          type="button"
          onClick={() => void enviar()}
          disabled={enviando || !texto.trim()}
          className="flex items-center gap-1 self-end rounded-md bg-gold px-3.5 py-2.5 text-xs font-medium text-white hover:bg-gold2 disabled:opacity-50"
        >
          {enviando ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />} Enviar
        </button>
      </div>
    </div>
  );
}
