"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bot, Hand, Loader2, RefreshCw, Send, UserRound } from "lucide-react";
import {
  enviarMensajeGestor,
  fetchConversacion,
  setModoConversacion,
  type ConversacionDetalle,
} from "@/app/actions/asistente";
import { raiseActionError } from "@/lib/action-result";
import type { MensajeAsistente } from "@/lib/asistente/servicio";
import { toast } from "@/lib/toast";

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
  error: "Error de envío",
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
        <span>{ETIQUETA_ESTADO[m.estado] ?? m.estado}</span>
        <span>{hora(m.createdAt)}</span>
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
  const listaRef = useRef<HTMLDivElement>(null);
  const totalMensajes = conv?.mensajes.length ?? 0;
  // Al cargar o llegar mensajes nuevos, se baja al último (como en WhatsApp).
  useEffect(() => {
    const el = listaRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [totalMensajes]);
  const [cargando, setCargando] = useState(true);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const r = await fetchConversacion({ id: conversacionId, compradorId });
    if (!r.ok) {
      setError(r.error);
    } else {
      setError(null);
      setConv(r.conversacion);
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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-white px-4 py-3">
        <div className="text-sm">
          <span className="font-semibold text-navy">{conv.compradorNombre ?? "Contacto sin ficha"}</span>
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
