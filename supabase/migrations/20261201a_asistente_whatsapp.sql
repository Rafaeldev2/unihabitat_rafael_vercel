-- ============================================================
-- PropCRM — Asistente comercial por WhatsApp (demo staging)
-- Ejecutar en el SQL Editor de Supabase (staging). No aplicar en
-- producción sin el OK de Christian.
--
-- Idempotente: se puede lanzar más de una vez.
-- Se apoya en 20261120d_whatsapp_avisos (whatsapp_mensajes,
-- comprador_avisos, compradores.acepta_whatsapp). No los duplica.
--
-- Qué añade:
--   * asistente_conversaciones — una por teléfono. Modo `bot` o
--     `humano` (el gestor toma el control), último activo del que
--     se habló, etiquetas para el upsell y contexto (oferta por
--     confirmar).
--   * whatsapp_mensajes — columnas nuevas: conversación, autor
--     (comprador / asistente / gestor), canal (whatsapp / simulador),
--     estado de entrega, activo y metadatos.
--   * asistente_preguntas — lo que el asistente no sabe. El gestor
--     responde y la respuesta se guarda en Información Adicional.
--   * asistente_propuestas — mensajes proactivos (oportunidad,
--     upsell) que esperan la aprobación del gestor antes de salir.
--
-- RLS: solo el admin lee y escribe. La app escribe con service role.
-- ============================================================

create table if not exists public.asistente_conversaciones (
  id uuid primary key default gen_random_uuid(),
  telefono text not null,
  comprador_id text references public.compradores(id) on delete set null,
  modo text not null default 'bot',
  ultimo_asset_id text references public.assets(id) on delete set null,
  etiquetas text[] not null default '{}',
  contexto jsonb not null default '{}'::jsonb,
  tomada_por text,
  ultimo_entrante_at timestamptz,
  ultimo_mensaje_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.asistente_conversaciones add column if not exists telefono text;
alter table public.asistente_conversaciones add column if not exists comprador_id text;
alter table public.asistente_conversaciones add column if not exists modo text not null default 'bot';
alter table public.asistente_conversaciones add column if not exists ultimo_asset_id text;
alter table public.asistente_conversaciones add column if not exists etiquetas text[] not null default '{}';
alter table public.asistente_conversaciones add column if not exists contexto jsonb not null default '{}'::jsonb;
alter table public.asistente_conversaciones add column if not exists tomada_por text;
alter table public.asistente_conversaciones add column if not exists ultimo_entrante_at timestamptz;
alter table public.asistente_conversaciones add column if not exists ultimo_mensaje_at timestamptz;
alter table public.asistente_conversaciones add column if not exists created_at timestamptz not null default now();
alter table public.asistente_conversaciones add column if not exists updated_at timestamptz not null default now();

create unique index if not exists asistente_conversaciones_telefono_uidx
  on public.asistente_conversaciones (telefono);
create index if not exists idx_asistente_conversaciones_comprador
  on public.asistente_conversaciones (comprador_id);
create index if not exists idx_asistente_conversaciones_ultimo
  on public.asistente_conversaciones (ultimo_mensaje_at desc);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'asistente_conversaciones_modo_check') then
    alter table public.asistente_conversaciones
      add constraint asistente_conversaciones_modo_check check (modo in ('bot', 'humano'));
  end if;
end $$;

-- Mensajes: se amplía la tabla existente del webhook.
alter table public.whatsapp_mensajes add column if not exists conversacion_id uuid
  references public.asistente_conversaciones(id) on delete set null;
alter table public.whatsapp_mensajes add column if not exists autor text not null default 'comprador';
alter table public.whatsapp_mensajes add column if not exists canal text not null default 'whatsapp';
alter table public.whatsapp_mensajes add column if not exists estado text not null default 'recibido';
alter table public.whatsapp_mensajes add column if not exists asset_id text
  references public.assets(id) on delete set null;
alter table public.whatsapp_mensajes add column if not exists meta jsonb;

create index if not exists idx_whatsapp_mensajes_conversacion
  on public.whatsapp_mensajes (conversacion_id, created_at);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'whatsapp_mensajes_autor_check') then
    alter table public.whatsapp_mensajes
      add constraint whatsapp_mensajes_autor_check check (autor in ('comprador', 'asistente', 'gestor'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'whatsapp_mensajes_canal_check') then
    alter table public.whatsapp_mensajes
      add constraint whatsapp_mensajes_canal_check check (canal in ('whatsapp', 'simulador'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'whatsapp_mensajes_estado_check') then
    alter table public.whatsapp_mensajes
      add constraint whatsapp_mensajes_estado_check
      check (estado in ('recibido', 'enviado', 'dry_run', 'simulado', 'error'));
  end if;
end $$;

create table if not exists public.asistente_preguntas (
  id uuid primary key default gen_random_uuid(),
  conversacion_id uuid references public.asistente_conversaciones(id) on delete set null,
  comprador_id text references public.compradores(id) on delete set null,
  asset_id text references public.assets(id) on delete set null,
  telefono text,
  pregunta text not null,
  respuesta text,
  estado text not null default 'pendiente',
  respondida_por text,
  respondida_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.asistente_preguntas add column if not exists conversacion_id uuid;
alter table public.asistente_preguntas add column if not exists comprador_id text;
alter table public.asistente_preguntas add column if not exists asset_id text;
alter table public.asistente_preguntas add column if not exists telefono text;
alter table public.asistente_preguntas add column if not exists pregunta text;
alter table public.asistente_preguntas add column if not exists respuesta text;
alter table public.asistente_preguntas add column if not exists estado text not null default 'pendiente';
alter table public.asistente_preguntas add column if not exists respondida_por text;
alter table public.asistente_preguntas add column if not exists respondida_at timestamptz;
alter table public.asistente_preguntas add column if not exists created_at timestamptz not null default now();

create index if not exists idx_asistente_preguntas_estado
  on public.asistente_preguntas (estado, created_at desc);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'asistente_preguntas_estado_check') then
    alter table public.asistente_preguntas
      add constraint asistente_preguntas_estado_check
      check (estado in ('pendiente', 'respondida', 'descartada'));
  end if;
end $$;

create table if not exists public.asistente_propuestas (
  id uuid primary key default gen_random_uuid(),
  comprador_id text not null references public.compradores(id) on delete cascade,
  asset_id text not null references public.assets(id) on delete cascade,
  tipo text not null default 'oportunidad',
  nivel text,
  motivo text not null default '',
  mensaje text not null,
  estado text not null default 'pendiente',
  creada_por text,
  revisada_por text,
  revisada_at timestamptz,
  mensaje_id uuid,
  created_at timestamptz not null default now()
);

alter table public.asistente_propuestas add column if not exists tipo text not null default 'oportunidad';
alter table public.asistente_propuestas add column if not exists nivel text;
alter table public.asistente_propuestas add column if not exists motivo text not null default '';
alter table public.asistente_propuestas add column if not exists mensaje text;
alter table public.asistente_propuestas add column if not exists estado text not null default 'pendiente';
alter table public.asistente_propuestas add column if not exists creada_por text;
alter table public.asistente_propuestas add column if not exists revisada_por text;
alter table public.asistente_propuestas add column if not exists revisada_at timestamptz;
alter table public.asistente_propuestas add column if not exists mensaje_id uuid;
alter table public.asistente_propuestas add column if not exists created_at timestamptz not null default now();

create unique index if not exists asistente_propuestas_unica_uidx
  on public.asistente_propuestas (comprador_id, asset_id, tipo);
create index if not exists idx_asistente_propuestas_estado
  on public.asistente_propuestas (estado, created_at desc);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'asistente_propuestas_tipo_check') then
    alter table public.asistente_propuestas
      add constraint asistente_propuestas_tipo_check check (tipo in ('oportunidad', 'upsell'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'asistente_propuestas_estado_check') then
    alter table public.asistente_propuestas
      add constraint asistente_propuestas_estado_check
      check (estado in ('pendiente', 'enviada', 'descartada', 'error'));
  end if;
end $$;

alter table public.asistente_conversaciones enable row level security;
alter table public.asistente_preguntas enable row level security;
alter table public.asistente_propuestas enable row level security;

drop policy if exists "asistente_conversaciones_admin" on public.asistente_conversaciones;
create policy "asistente_conversaciones_admin" on public.asistente_conversaciones
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "asistente_preguntas_admin" on public.asistente_preguntas;
create policy "asistente_preguntas_admin" on public.asistente_preguntas
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "asistente_propuestas_admin" on public.asistente_propuestas;
create policy "asistente_propuestas_admin" on public.asistente_propuestas
  for all using (public.is_admin()) with check (public.is_admin());

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.asistente_conversaciones from anon';
    execute 'revoke all on table public.asistente_preguntas from anon';
    execute 'revoke all on table public.asistente_propuestas from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select on table public.asistente_conversaciones to authenticated';
    execute 'grant select on table public.asistente_preguntas to authenticated';
    execute 'grant select on table public.asistente_propuestas to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on table public.asistente_conversaciones to service_role';
    execute 'grant select, insert, update, delete on table public.asistente_preguntas to service_role';
    execute 'grant select, insert, update, delete on table public.asistente_propuestas to service_role';
  end if;
end $$;

comment on table public.asistente_conversaciones is
  'Conversación de WhatsApp por teléfono. modo=humano: el asistente no contesta y el gestor escribe.';
comment on table public.asistente_preguntas is
  'Preguntas que el asistente no supo contestar. La respuesta del gestor se guarda en asset_informacion_adicional.';
comment on table public.asistente_propuestas is
  'Mensajes proactivos (oportunidad, upsell) pendientes de aprobación del gestor.';

notify pgrst, 'reload schema';
