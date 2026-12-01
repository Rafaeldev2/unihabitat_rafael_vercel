"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bot, CheckCheck, Loader2, Phone, SendHorizontal } from "lucide-react";
import {
  fetchCompradoresSimulador,
  fetchConversacion,
  simularMensaje,
  type CompradorSimulable,
} from "@/app/actions/asistente";
import type { AccionMotor } from "@/lib/asistente/motor";
import type { MensajeAsistente } from "@/lib/asistente/servicio";
import { toast } from "@/lib/toast";

const SUGERENCIAS = [
  "Hola, ¿el DEMO-WA-101 está ocupado?",
  "¿Se puede visitar?",
  "¿Es NPL o cesión de remate el DEMO-WA-102?",
  "¿El DEMO-WA-104 tiene plaza de garaje?",
  "Ofrezco 150.000 € por el DEMO-WA-104",
  "Sí",
  "Me interesa",
  "Quiero hablar con una persona",
];

function horaCorta(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function describirAccion(a: AccionMotor): string {
  switch (a.tipo) {
    case "pregunta_escalada":
      return `Pregunta escalada al gestor${a.assetId ? ` (${a.assetId})` : ""}`;
    case "oferta_creada":
      return `Oferta creada en Ofertas: ${a.importe.toLocaleString("es-ES")} € por ${a.assetId}`;
    case "oferta_pendiente_confirmacion":
      return `Oferta pendiente de confirmar: ${a.importe.toLocaleString("es-ES")} € por ${a.assetId}`;
    case "aviso_gestor":
      return `Aviso al gestor: ${a.motivo}`;
    case "interes_registrado":
      return `Interés registrado en la oportunidad ${a.assetId}`;
    default:
      return "Acción";
  }
}

/** Burbuja estilo WhatsApp visto desde el móvil del comprador. */
function Burbuja({ m }: { m: MensajeAsistente }) {
  const mio = m.direccion === "entrante";
  return (
    <div className={`flex ${mio ? "justify-end" : "justify-start"}`}>
      <div
        className={`relative max-w-[82%] rounded-lg px-2.5 pb-1 pt-1.5 text-[13.5px] leading-snug shadow-sm ${mio ? "rounded-tr-none bg-[#d9fdd3]" : "rounded-tl-none bg-white"}`}
        data-direccion={m.direccion}
      >
        {!mio && m.autor === "gestor" ? <div className="mb-0.5 text-[11px] font-semibold text-[#b8933a]">Gestor Unihabitat</div> : null}
        <div className="whitespace-pre-wrap break-words text-[#111b21]">{m.cuerpo}</div>
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] text-[#667781]">
          {horaCorta(m.createdAt)}
          {mio ? <CheckCheck size={13} className="text-[#53bdeb]" /> : null}
        </div>
      </div>
    </div>
  );
}

export default function SimuladorAsistentePage() {
  const [compradores, setCompradores] = useState<CompradorSimulable[]>([]);
  const [telefono, setTelefono] = useState("");
  const [telefonoLibre, setTelefonoLibre] = useState("");
  const [mensajes, setMensajes] = useState<MensajeAsistente[]>([]);
  const [acciones, setAcciones] = useState<Array<{ texto: string; hora: string }>>([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const finRef = useRef<HTMLDivElement>(null);

  const tel = telefono === "otro" ? telefonoLibre.replace(/\D/g, "") : telefono;
  const comprador = compradores.find((c) => c.telefono === telefono) ?? null;

  useEffect(() => {
    void fetchCompradoresSimulador().then((r) => {
      if (!r.ok) {
        toast.error("No se pudieron cargar los compradores", { description: r.error });
        return;
      }
      setCompradores(r.compradores);
      if (r.compradores[0]) setTelefono(r.compradores[0].telefono);
    });
  }, []);

  const recargar = useCallback(async () => {
    if (!tel || tel.length < 9) {
      setMensajes([]);
      return;
    }
    const r = await fetchConversacion({ telefono: tel });
    if (r.ok) setMensajes(r.conversacion?.mensajes ?? []);
  }, [tel]);

  useEffect(() => {
    setAcciones([]);
    void recargar();
    const t = setInterval(() => void recargar(), 4000);
    return () => clearInterval(t);
  }, [recargar]);

  useEffect(() => {
    finRef.current?.scrollIntoView({ block: "end" });
  }, [mensajes.length]);

  async function enviar(valor?: string) {
    const cuerpo = (valor ?? texto).trim();
    if (!cuerpo || !tel) return;
    setEnviando(true);
    try {
      const r = await simularMensaje({ telefono: tel, texto: cuerpo });
      if (!r.ok) throw new Error(r.error);
      setMensajes(r.mensajes);
      setTexto("");
      const ahora = new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
      const nuevas = r.resultado.acciones.map((a) => ({ texto: describirAccion(a), hora: ahora }));
      if (r.resultado.modo === "humano") nuevas.push({ texto: "Conversación en manos del gestor: el asistente no contesta", hora: ahora });
      if (nuevas.length) setAcciones((prev) => [...nuevas, ...prev].slice(0, 20));
    } catch (err) {
      toast.error("No se pudo enviar", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border bg-white px-6">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold text-navy">Simulador de WhatsApp</h1>
          <span className="rounded-md bg-gold/15 px-2 py-0.5 text-[11px] font-medium text-gold">Nada sale a WhatsApp</span>
        </div>
        <Link href="/admin/asistente" className="flex items-center gap-1.5 rounded-lg border border-border bg-white px-3.5 py-2 text-xs font-medium text-navy hover:bg-cream">
          <ArrowLeft size={14} /> Panel del asistente
        </Link>
      </div>

      <div className="flex flex-1 gap-6 bg-cream p-6">
        <div className="w-[380px] flex-shrink-0">
          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-[1.5px] text-gold">Escribo como</label>
          <select
            aria-label="Comprador simulado"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            className="mb-2 w-full rounded-md border border-border bg-white px-2 py-2 text-sm"
          >
            {compradores.map((c) => (
              <option key={c.id} value={c.telefono}>
                {c.nombre} · +{c.telefono}{c.aceptaWhatsapp ? "" : " (sin consentimiento)"}
              </option>
            ))}
            <option value="otro">Otro número (contacto nuevo)…</option>
          </select>
          {telefono === "otro" ? (
            <input
              value={telefonoLibre}
              onChange={(e) => setTelefonoLibre(e.target.value)}
              placeholder="34600000999"
              className="mb-2 w-full rounded-md border border-border bg-white px-2 py-2 text-sm"
            />
          ) : null}

          <div className="overflow-hidden rounded-[28px] border-[10px] border-[#111b21] bg-[#efeae2] shadow-xl" data-testid="telefono-simulado">
            <div className="flex items-center gap-2 bg-[#008069] px-3 py-2.5 text-white">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.jpg" alt="" className="h-6 w-6 object-contain" width={24} height={24} />
              </div>
              <div className="leading-tight">
                <div className="text-sm font-semibold">Unihabitat</div>
                <div className="text-[11px] text-white/80">Cuenta de empresa · asistente</div>
              </div>
              <Phone size={16} className="ml-auto opacity-80" />
            </div>
            <div className="flex h-[520px] flex-col gap-1.5 overflow-y-auto px-2.5 py-3" data-testid="chat-simulado">
              <div className="mx-auto mb-1 rounded-md bg-[#ffeecd] px-2 py-1 text-center text-[11px] text-[#54656f]">
                Simulación en staging. {comprador ? `Comprador: ${comprador.nombre}` : "Contacto sin ficha"}
              </div>
              {mensajes.map((m) => <Burbuja key={m.id} m={m} />)}
              {enviando ? (
                <div className="flex justify-start"><div className="rounded-lg bg-white px-3 py-1.5 text-xs text-[#667781] shadow-sm">escribiendo…</div></div>
              ) : null}
              <div ref={finRef} />
            </div>
            <div className="flex items-center gap-2 bg-[#f0f2f5] px-2 py-2">
              <input
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void enviar();
                  }
                }}
                placeholder="Mensaje"
                aria-label="Mensaje"
                className="flex-1 rounded-full bg-white px-3.5 py-2 text-sm outline-none"
              />
              <button
                type="button"
                aria-label="Enviar"
                onClick={() => void enviar()}
                disabled={enviando || !texto.trim()}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#008069] text-white disabled:opacity-50"
              >
                {enviando ? <Loader2 size={16} className="animate-spin" /> : <SendHorizontal size={16} />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="rounded-lg border border-border bg-white p-5 shadow-sm">
            <div className="mb-3 text-[10px] font-semibold uppercase tracking-[1.5px] text-gold">Guion rápido</div>
            <div className="flex flex-wrap gap-2">
              {SUGERENCIAS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void enviar(s)}
                  disabled={enviando || !tel}
                  className="rounded-full border border-border bg-cream px-3 py-1.5 text-xs text-navy hover:border-gold disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-white p-5 shadow-sm" data-testid="acciones-asistente">
            <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[1.5px] text-gold">
              <Bot size={12} /> Lo que hizo el asistente en el CRM
            </div>
            {acciones.length === 0 ? (
              <p className="text-sm text-muted">Aquí aparecen las preguntas escaladas, ofertas creadas y avisos al gestor.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {acciones.map((a, i) => (
                  <li key={`${a.hora}-${i}`} className="flex gap-2"><span className="text-muted">{a.hora}</span><span className="text-navy">{a.texto}</span></li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-lg border border-border bg-white p-5 text-sm text-muted shadow-sm">
            Las respuestas del gestor y los mensajes proactivos aprobados en el{" "}
            <Link href="/admin/asistente" className="text-gold hover:underline">panel del asistente</Link>{" "}
            aparecen en este chat en unos segundos.
          </div>
        </div>
      </div>
    </>
  );
}
