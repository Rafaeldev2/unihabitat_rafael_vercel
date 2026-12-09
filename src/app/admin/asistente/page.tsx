"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bot, Calendar, CheckCircle, FileEdit, Loader2, MessageCircle, RotateCcw, Send, Sparkles, Trash2, X, Zap } from "lucide-react";
import {
  aplicarPropuestaActualizacionAsistente,
  aprobarPropuestaAsistente,
  descartarPreguntaAsistente,
  descartarPropuestaActualizacionAsistente,
  descartarPropuestaAsistente,
  fetchConversaciones,
  fetchEstadoAsistente,
  fetchPreguntasAsistente,
  fetchPropuestasActualizacion,
  fetchPropuestasAsistente,
  fetchSolicitudesVisita,
  generarOportunidadesAsistente,
  generarUpsellAsistente,
  gestionarVisitaAsistente,
  reiniciarDemoAsistente,
  responderPreguntaAsistente,
  type EstadoAsistente,
} from "@/app/actions/asistente";
import { ConversacionWhatsapp, hora } from "@/components/asistente/ConversacionWhatsapp";
import { raiseActionError } from "@/lib/action-result";
import type { ConversacionResumen, PreguntaAsistente, PropuestaActualizacion, PropuestaAsistente, SolicitudVisita } from "@/lib/asistente/servicio";
import { toast } from "@/lib/toast";

type Pestana = "preguntas" | "propuestas" | "actualizaciones" | "visitas" | "conversaciones";

function Pill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${ok ? "bg-green/10 text-green" : "bg-gold/15 text-gold"}`}>{label}</span>
  );
}

export default function AsistentePage() {
  const [estado, setEstado] = useState<EstadoAsistente | null>(null);
  const [pestana, setPestana] = useState<Pestana>("preguntas");
  const [preguntas, setPreguntas] = useState<PreguntaAsistente[]>([]);
  const [propuestas, setPropuestas] = useState<PropuestaAsistente[]>([]);
  const [actualizaciones, setActualizaciones] = useState<PropuestaActualizacion[]>([]);
  const [visitas, setVisitas] = useState<SolicitudVisita[]>([]);
  const [conversaciones, setConversaciones] = useState<ConversacionResumen[]>([]);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [assetId, setAssetId] = useState("DEMO-WA-104");
  const [ocupado, setOcupado] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const [e, p, pr, act, vis, c] = await Promise.all([
      fetchEstadoAsistente(),
      fetchPreguntasAsistente("pendiente"),
      fetchPropuestasAsistente("pendiente"),
      fetchPropuestasActualizacion("pendiente"),
      fetchSolicitudesVisita("pendiente"),
      fetchConversaciones(),
    ]);
    if (e.ok) setEstado(e.estado);
    if (p.ok) setPreguntas(p.preguntas);
    if (pr.ok) setPropuestas(pr.propuestas);
    if (act.ok) setActualizaciones(act.propuestas);
    if (vis.ok) setVisitas(vis.visitas);
    if (c.ok) {
      setConversaciones(c.conversaciones);
      setSeleccion((prev) => prev ?? c.conversaciones[0]?.id ?? null);
    }
    const fallo = [e, p, pr, act, vis, c].find((r) => !r.ok);
    if (fallo && !fallo.ok) toast.error("No se pudo cargar el asistente", { description: fallo.error });
  }, []);

  useEffect(() => {
    void cargar();
    const t = setInterval(() => void cargar(), 8000);
    return () => clearInterval(t);
  }, [cargar]);

  async function ejecutar(clave: string, fn: () => Promise<void>) {
    setOcupado(clave);
    try {
      await fn();
      await cargar();
    } catch (err) {
      toast.error("No se pudo completar", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setOcupado(null);
    }
  }

  const generarOportunidades = () => ejecutar("oportunidades", async () => {
    const r = await generarOportunidadesAsistente(assetId);
    raiseActionError(r);
    const omit = r.resultado.omitidas.map((o) => `${o.compradorId}: ${o.motivo}`).join(" · ");
    toast.success(`${r.resultado.creadas} propuesta(s) para aprobar`, omit ? { description: `Omitidos — ${omit}` } : undefined);
    setPestana("propuestas");
  });

  const generarUpsell = () => ejecutar("upsell", async () => {
    const r = await generarUpsellAsistente();
    raiseActionError(r);
    toast.success(`${r.resultado.creadas} propuesta(s) de upsell para aprobar`);
    setPestana("propuestas");
  });

  const reiniciar = () => {
    if (!confirm("¿Reiniciar la demo? Borra conversaciones, preguntas, propuestas y ofertas de los compradores DEMO-*.")) return;
    void ejecutar("reiniciar", async () => {
      const r = await reiniciarDemoAsistente();
      raiseActionError(r);
      setSeleccion(null);
      toast.success("Demo reiniciada");
    });
  };

  return (
    <>
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-border bg-white px-6">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold text-navy">Asistente de WhatsApp</h1>
          {estado ? (
            <div className="flex flex-wrap items-center gap-1.5" data-testid="estado-asistente">
              <Pill ok label={`Motor: ${estado.motor === "reglas" ? "reglas" : estado.motor === "grok" ? `Grok (${estado.modeloGrok ?? "grok-3-mini"})` : estado.motor === "llm" ? "LLM" : "agente externo"}`} />
              <Pill ok={!estado.whatsappDryRun && estado.numeroConfigurado} label={estado.numeroConfigurado && !estado.whatsappDryRun ? "WhatsApp real" : "WhatsApp en dry-run"} />
              <Pill ok={estado.tokenAgente} label={estado.tokenAgente ? "API de agente activa" : "API de agente cerrada"} />
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={reiniciar} disabled={ocupado !== null} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-medium text-muted hover:bg-cream disabled:opacity-50">
            {ocupado === "reiniciar" ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />} Reiniciar demo
          </button>
          <Link href="/admin/asistente/simulador" className="flex items-center gap-1.5 rounded-lg bg-[#008069] px-3.5 py-2 text-xs font-medium text-white hover:opacity-90">
            <MessageCircle size={14} /> Abrir simulador
          </Link>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 bg-cream p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-border bg-white p-5 shadow-sm">
            <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[1.5px] text-gold"><Zap size={12} /> Activo nuevo → compradores que encajan</div>
            <p className="mb-3 text-sm text-muted">Cruce inverso con las demandas. El asistente redacta un mensaje personal para cada comprador; tú lo apruebas antes de enviarlo.</p>
            <div className="flex gap-2">
              <input value={assetId} onChange={(e) => setAssetId(e.target.value)} aria-label="ID del activo" className="flex-1 rounded-md border border-border px-2.5 py-2 text-sm" placeholder="ID del activo" />
              <button type="button" onClick={() => void generarOportunidades()} disabled={ocupado !== null || !assetId.trim()} className="flex items-center gap-1.5 rounded-md bg-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-navy3 disabled:opacity-50">
                {ocupado === "oportunidades" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Proponer a compradores
              </button>
            </div>
          </div>
          <div className="rounded-lg border border-border bg-white p-5 shadow-sm">
            <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[1.5px] text-gold"><Sparkles size={12} /> Upsell</div>
            <p className="mb-3 text-sm text-muted">A quien preguntó por un activo ocupado se le propone un NPL o una cesión de remate de su zona.</p>
            <button type="button" onClick={() => void generarUpsell()} disabled={ocupado !== null} className="flex items-center gap-1.5 rounded-md bg-navy px-3.5 py-2 text-xs font-medium text-white hover:bg-navy3 disabled:opacity-50">
              {ocupado === "upsell" ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Preparar upsell
            </button>
          </div>
        </div>

        <div className="flex gap-1 border-b border-border overflow-x-auto">
          {([
            ["preguntas", `Preguntas (${preguntas.length})`],
            ["propuestas", `Mensajes (${propuestas.length})`],
            ["actualizaciones", `Actualizar ficha (${actualizaciones.length})`],
            ["visitas", `Visitas (${visitas.length})`],
            ["conversaciones", `Conversaciones (${conversaciones.length})`],
          ] as Array<[Pestana, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPestana(id)}
              className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${pestana === id ? "border-gold text-navy" : "border-transparent text-muted hover:text-navy"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {pestana === "preguntas" ? (
          <div className="flex flex-col gap-3" data-testid="preguntas-pendientes">
            {preguntas.length === 0 ? <p className="text-sm text-muted">No hay preguntas pendientes.</p> : null}
            {preguntas.map((p) => (
              <PreguntaCard key={p.id} p={p} onHecho={cargar} />
            ))}
          </div>
        ) : null}

        {pestana === "propuestas" ? (
          <div className="flex flex-col gap-3" data-testid="propuestas-pendientes">
            {propuestas.length === 0 ? <p className="text-sm text-muted">No hay mensajes esperando aprobación.</p> : null}
            {propuestas.map((p) => (
              <PropuestaCard key={p.id} p={p} onHecho={cargar} />
            ))}
          </div>
        ) : null}

        {pestana === "actualizaciones" ? (
          <div className="flex flex-col gap-3" data-testid="actualizaciones-pendientes">
            {actualizaciones.length === 0 ? <p className="text-sm text-muted">No hay propuestas de actualización pendientes.</p> : null}
            {actualizaciones.map((a) => (
              <ActualizacionCard key={a.id} p={a} onHecho={cargar} />
            ))}
          </div>
        ) : null}

        {pestana === "visitas" ? (
          <div className="flex flex-col gap-3" data-testid="visitas-pendientes">
            {visitas.length === 0 ? <p className="text-sm text-muted">No hay solicitudes de visita pendientes.</p> : null}
            {visitas.map((v) => (
              <VisitaCard key={v.id} v={v} onHecho={cargar} />
            ))}
          </div>
        ) : null}

        {pestana === "conversaciones" ? (
          <div className="flex gap-4" data-testid="conversaciones">
            <div className="w-80 flex-shrink-0 overflow-hidden rounded-lg border border-border bg-white">
              {conversaciones.length === 0 ? <p className="p-4 text-sm text-muted">Aún no hay conversaciones.</p> : null}
              {conversaciones.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSeleccion(c.id)}
                  className={`block w-full border-b border-border px-4 py-3 text-left hover:bg-cream ${seleccion === c.id ? "bg-cream" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-navy">{c.compradorNombre ?? `+${c.telefono}`}</span>
                    <span className="text-[10px] text-muted">{hora(c.ultimoMensajeAt ?? "")}</span>
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted">{c.ultimoMensaje ?? "—"}</div>
                  <div className="mt-1 flex gap-1">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] ${c.modo === "humano" ? "bg-gold/15 text-gold" : "bg-green/10 text-green"}`}>{c.modo === "humano" ? "Gestor" : "Asistente"}</span>
                    {c.canal === "simulador" ? <span className="rounded bg-navy/10 px-1.5 py-0.5 text-[10px] text-navy">Simulador</span> : null}
                    {c.sinResponder ? <span className="rounded bg-red/10 px-1.5 py-0.5 text-[10px] text-red">Sin responder</span> : null}
                  </div>
                </button>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              {seleccion ? <ConversacionWhatsapp key={seleccion} conversacionId={seleccion} /> : <p className="text-sm text-muted">Elige una conversación.</p>}
              {seleccion ? (
                <ConversacionLinkComprador c={conversaciones.find((x) => x.id === seleccion) ?? null} />
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}

function ConversacionLinkComprador({ c }: { c: ConversacionResumen | null }) {
  if (!c?.compradorId) return null;
  return (
    <Link href={`/admin/compradores/${encodeURIComponent(c.compradorId)}`} className="mt-2 inline-block text-xs text-gold hover:underline">
      Ver ficha del comprador →
    </Link>
  );
}

function PreguntaCard({ p, onHecho }: { p: PreguntaAsistente; onHecho: () => Promise<void> }) {
  const [respuesta, setRespuesta] = useState("");
  const [guardar, setGuardar] = useState(true);
  const [enviando, setEnviando] = useState(false);

  async function responder() {
    setEnviando(true);
    try {
      const r = await responderPreguntaAsistente({ id: p.id, respuesta, guardarEnFicha: guardar });
      raiseActionError(r);
      toast.success("Respuesta enviada", { description: r.guardadaEnFicha ? "Guardada en Información Adicional: el asistente ya la sabe." : undefined });
      await onHecho();
    } catch (err) {
      toast.error("No se pudo responder", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setEnviando(false);
    }
  }

  async function descartar() {
    const r = await descartarPreguntaAsistente(p.id);
    if (!r.ok) toast.error(r.error);
    await onHecho();
  }

  return (
    <div className="rounded-lg border border-border bg-white p-4 shadow-sm" data-testid="pregunta">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="font-semibold text-navy">{p.compradorNombre ?? (p.telefono ? `+${p.telefono}` : "Contacto")}</span>
        {p.assetId ? <Link href={`/admin/assets/${encodeURIComponent(p.assetId)}`} className="rounded bg-cream px-1.5 py-0.5 text-navy hover:underline">{p.assetId}</Link> : null}
        <span>{hora(p.createdAt)}</span>
      </div>
      <p className="mb-3 text-sm text-text">«{p.pregunta}»</p>
      <textarea value={respuesta} onChange={(e) => setRespuesta(e.target.value)} rows={2} aria-label="Respuesta del gestor" placeholder="Respuesta para el comprador…" className="w-full rounded-md border border-border p-2.5 text-sm outline-none focus:border-navy" />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} disabled={!p.assetId} />
          Guardar en Información Adicional del activo (el asistente lo aprende)
        </label>
        <div className="flex gap-2">
          <button type="button" onClick={() => void descartar()} className="flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs text-muted hover:bg-cream"><Trash2 size={12} /> Descartar</button>
          <button type="button" onClick={() => void responder()} disabled={enviando || !respuesta.trim()} className="flex items-center gap-1 rounded-md bg-gold px-3.5 py-1.5 text-xs font-medium text-white hover:bg-gold2 disabled:opacity-50">
            {enviando ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />} Responder
          </button>
        </div>
      </div>
    </div>
  );
}

function PropuestaCard({ p, onHecho }: { p: PropuestaAsistente; onHecho: () => Promise<void> }) {
  const [mensaje, setMensaje] = useState(p.mensaje);
  const [enviando, setEnviando] = useState(false);

  async function aprobar() {
    setEnviando(true);
    try {
      const r = await aprobarPropuestaAsistente(p.id, mensaje);
      raiseActionError(r);
      toast.success("Mensaje aprobado y enviado", { description: r.estado === "simulado" ? "Canal simulador: no sale a WhatsApp." : r.estado === "dry_run" ? "Dry-run: no sale a WhatsApp." : undefined });
      await onHecho();
    } catch (err) {
      toast.error("No se pudo enviar", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setEnviando(false);
    }
  }

  async function descartar() {
    const r = await descartarPropuestaAsistente(p.id);
    if (!r.ok) toast.error(r.error);
    await onHecho();
  }

  return (
    <div className="rounded-lg border border-border bg-white p-4 shadow-sm" data-testid="propuesta">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${p.tipo === "upsell" ? "bg-gold/15 text-gold" : "bg-navy/10 text-navy"}`}>{p.tipo === "upsell" ? "Upsell" : "Oportunidad"}</span>
        <Link href={`/admin/compradores/${encodeURIComponent(p.compradorId)}`} className="font-semibold text-navy hover:underline">{p.compradorNombre}</Link>
        <Link href={`/admin/assets/${encodeURIComponent(p.assetId)}`} className="rounded bg-cream px-1.5 py-0.5 text-navy hover:underline">{p.assetId}</Link>
        <span className="flex items-center gap-1"><Bot size={11} /> {p.creadaPor ?? "Asistente"}</span>
      </div>
      <p className="mb-2 text-xs text-muted"><span className="font-semibold">Por qué:</span> {p.motivo}</p>
      <textarea value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={6} aria-label="Mensaje propuesto" className="w-full rounded-md border border-border p-2.5 text-sm outline-none focus:border-navy" />
      <div className="mt-2 flex justify-end gap-2">
        <button type="button" onClick={() => void descartar()} className="flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs text-muted hover:bg-cream"><Trash2 size={12} /> Descartar</button>
        <button type="button" onClick={() => void aprobar()} disabled={enviando || !mensaje.trim()} className="flex items-center gap-1 rounded-md bg-green px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50">
          {enviando ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />} Aprobar y enviar
        </button>
      </div>
    </div>
  );
}

function ActualizacionCard({ p, onHecho }: { p: PropuestaActualizacion; onHecho: () => Promise<void> }) {
  const [enviando, setEnviando] = useState(false);

  async function aplicar() {
    setEnviando(true);
    try {
      const r = await aplicarPropuestaActualizacionAsistente(p.id);
      raiseActionError(r);
      const campos = r.camposActualizados.join(", ");
      toast.success("Actualización aplicada", { description: campos ? `Campos: ${campos}` : undefined });
      await onHecho();
    } catch (err) {
      toast.error("No se pudo aplicar", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setEnviando(false);
    }
  }

  async function descartar() {
    const r = await descartarPropuestaActualizacionAsistente(p.id);
    if (!r.ok) toast.error(r.error);
    await onHecho();
  }

  return (
    <div className="rounded-lg border border-border bg-white p-4 shadow-sm" data-testid="actualizacion">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-blue-700">
          <FileEdit size={10} className="mr-1 inline" />Actualizar ficha
        </span>
        <Link href={`/admin/assets/${encodeURIComponent(p.assetId)}`} className="rounded bg-cream px-1.5 py-0.5 font-semibold text-navy hover:underline">
          {p.assetReferencia ?? p.assetId}
        </Link>
        <span>por {p.gestor}</span>
        <span>{hora(p.createdAt)}</span>
      </div>
      <p className="mb-2 text-sm text-text">«{p.textoOriginal}»</p>
      <div className="mb-3 rounded bg-cream p-2">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Datos detectados</p>
        <ul className="text-sm">
          {p.datosDetectados.map((d, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="font-medium text-navy">{d.tipo}:</span>
              <span>{d.valor}</span>
              {d.valorNumerico ? <span className="text-xs text-muted">({d.valorNumerico.toLocaleString("es-ES")})</span> : null}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => void descartar()} className="flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs text-muted hover:bg-cream">
          <Trash2 size={12} /> Descartar
        </button>
        <button type="button" onClick={() => void aplicar()} disabled={enviando} className="flex items-center gap-1 rounded-md bg-green px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50">
          {enviando ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />} Aplicar
        </button>
      </div>
    </div>
  );
}

function VisitaCard({ v, onHecho }: { v: SolicitudVisita; onHecho: () => Promise<void> }) {
  const [enviando, setEnviando] = useState(false);

  async function gestionar(nuevoEstado: SolicitudVisita["estado"]) {
    setEnviando(true);
    try {
      const r = await gestionarVisitaAsistente(v.id, nuevoEstado);
      raiseActionError(r);
      toast.success(nuevoEstado === "confirmada" ? "Visita confirmada" : "Visita cancelada");
      await onHecho();
    } catch (err) {
      toast.error("No se pudo gestionar", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="rounded-lg border border-border bg-white p-4 shadow-sm" data-testid="visita">
      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-purple-700">
          <Calendar size={10} className="mr-1 inline" />Visita
        </span>
        {v.compradorId ? (
          <Link href={`/admin/compradores/${encodeURIComponent(v.compradorId)}`} className="font-semibold text-navy hover:underline">
            {v.compradorNombre ?? v.compradorId}
          </Link>
        ) : (
          <span className="font-semibold text-navy">Contacto sin ficha</span>
        )}
        <Link href={`/admin/assets/${encodeURIComponent(v.assetId)}`} className="rounded bg-cream px-1.5 py-0.5 text-navy hover:underline">
          {v.assetReferencia ?? v.assetId}
        </Link>
        <span>{hora(v.createdAt)}</span>
      </div>
      <div className="mb-3 rounded bg-cream p-2">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Disponibilidad</p>
        <p className="text-sm">{v.disponibilidad}</p>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => void gestionar("cancelada")} disabled={enviando} className="flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs text-muted hover:bg-cream">
          <X size={12} /> Cancelar
        </button>
        <button type="button" onClick={() => void gestionar("confirmada")} disabled={enviando} className="flex items-center gap-1 rounded-md bg-green px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50">
          {enviando ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />} Confirmar
        </button>
      </div>
    </div>
  );
}
