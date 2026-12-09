-- ============================================================
-- PropCRM — Mejoras del asistente: propuestas de actualización,
-- base de conocimiento, propuestas de ofertas y visitas
--
-- Ejecutar en el SQL Editor de Supabase (staging). No aplicar en
-- producción sin el OK de Christian.
--
-- Idempotente: se puede lanzar más de una vez.
--
-- Qué añade:
--   * asistente_propuestas_actualizacion — cuando el gestor escribe
--     un dato nuevo en el chat ("el precio es 150.000 €"), el sistema
--     lo detecta y propone actualizar la ficha del activo.
--   * asistente_conocimiento — base de conocimiento editable para
--     tipos de operación (NPL, CDR, REO/ocupado) y otros temas.
--   * asistente_solicitudes_visita — solicitudes de visita pendientes
--     para el gestor.
--   * asistente_ofertas_gestor — ofertas propuestas por el gestor
--     desde el panel, pendientes de aprobación.
--
-- RLS: solo admin. La app usa service role.
-- ============================================================

create table if not exists public.asistente_propuestas_actualizacion (
  id uuid primary key default gen_random_uuid(),
  conversacion_id uuid references public.asistente_conversaciones(id) on delete set null,
  asset_id text not null references public.assets(id) on delete cascade,
  gestor text not null,
  datos_detectados jsonb not null default '[]'::jsonb,
  texto_original text not null,
  texto_para_ficha text,
  estado text not null default 'pendiente',
  revisada_por text,
  revisada_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.asistente_propuestas_actualizacion add column if not exists conversacion_id uuid;
alter table public.asistente_propuestas_actualizacion add column if not exists asset_id text;
alter table public.asistente_propuestas_actualizacion add column if not exists gestor text;
alter table public.asistente_propuestas_actualizacion add column if not exists datos_detectados jsonb not null default '[]'::jsonb;
alter table public.asistente_propuestas_actualizacion add column if not exists texto_original text;
alter table public.asistente_propuestas_actualizacion add column if not exists texto_para_ficha text;
alter table public.asistente_propuestas_actualizacion add column if not exists estado text not null default 'pendiente';
alter table public.asistente_propuestas_actualizacion add column if not exists revisada_por text;
alter table public.asistente_propuestas_actualizacion add column if not exists revisada_at timestamptz;
alter table public.asistente_propuestas_actualizacion add column if not exists created_at timestamptz not null default now();

create index if not exists idx_asistente_propuestas_actualizacion_estado
  on public.asistente_propuestas_actualizacion (estado, created_at desc);
create index if not exists idx_asistente_propuestas_actualizacion_asset
  on public.asistente_propuestas_actualizacion (asset_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'asistente_propuestas_actualizacion_estado_check') then
    alter table public.asistente_propuestas_actualizacion
      add constraint asistente_propuestas_actualizacion_estado_check
      check (estado in ('pendiente', 'aplicada', 'descartada'));
  end if;
end $$;

alter table public.asistente_propuestas_actualizacion enable row level security;

drop policy if exists "asistente_propuestas_actualizacion_admin" on public.asistente_propuestas_actualizacion;
create policy "asistente_propuestas_actualizacion_admin" on public.asistente_propuestas_actualizacion
  for all using (public.is_admin()) with check (public.is_admin());

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.asistente_propuestas_actualizacion from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select on table public.asistente_propuestas_actualizacion to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on table public.asistente_propuestas_actualizacion to service_role';
  end if;
end $$;

comment on table public.asistente_propuestas_actualizacion is
  'Propuestas de actualización de la ficha de un activo, detectadas en mensajes del gestor.';

-- ============================================================
-- Base de conocimiento editable
-- ============================================================

create table if not exists public.asistente_conocimiento (
  id uuid primary key default gen_random_uuid(),
  clave text not null,
  titulo text not null,
  contenido text not null,
  activo boolean not null default true,
  orden int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.asistente_conocimiento add column if not exists clave text;
alter table public.asistente_conocimiento add column if not exists titulo text;
alter table public.asistente_conocimiento add column if not exists contenido text;
alter table public.asistente_conocimiento add column if not exists activo boolean not null default true;
alter table public.asistente_conocimiento add column if not exists orden int not null default 0;
alter table public.asistente_conocimiento add column if not exists created_at timestamptz not null default now();
alter table public.asistente_conocimiento add column if not exists updated_at timestamptz not null default now();
alter table public.asistente_conocimiento add column if not exists updated_by text;

create unique index if not exists asistente_conocimiento_clave_uidx
  on public.asistente_conocimiento (clave);
create index if not exists idx_asistente_conocimiento_activo
  on public.asistente_conocimiento (activo, orden);

alter table public.asistente_conocimiento enable row level security;

drop policy if exists "asistente_conocimiento_admin" on public.asistente_conocimiento;
create policy "asistente_conocimiento_admin" on public.asistente_conocimiento
  for all using (public.is_admin()) with check (public.is_admin());

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.asistente_conocimiento from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select on table public.asistente_conocimiento to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on table public.asistente_conocimiento to service_role';
  end if;
end $$;

comment on table public.asistente_conocimiento is
  'Base de conocimiento editable del asistente: tipos de operación (NPL, CDR, REO/ocupado), preguntas frecuentes, etc.';

-- Datos iniciales de la base de conocimiento
insert into public.asistente_conocimiento (clave, titulo, contenido, orden) values
  ('npl', 'NPL (Non-Performing Loan)',
   'Un NPL es un préstamo hipotecario en situación de impago. Al comprar un NPL, adquieres el crédito, no el inmueble directamente. Te conviertes en el acreedor y puedes negociar con el deudor para recuperar la deuda o ejecutar la garantía hipotecaria para quedarte con el inmueble. El precio de entrada suele ser inferior al valor del inmueble porque asumes el riesgo y la gestión del cobro.',
   1),
  ('cdr', 'CDR (Cesión de Remate)',
   'Una cesión de remate es la transmisión del derecho de adjudicación tras una subasta judicial. El cesionario paga el importe del remate y los gastos de adjudicación, y recibe el inmueble una vez inscrito. Es una vía para adquirir inmuebles a precios competitivos, aunque implica asumir los plazos judiciales y posibles ocupantes.',
   2),
  ('reo', 'REO (Real Estate Owned)',
   'Un REO es un inmueble que ha pasado a propiedad del banco o fondo tras una ejecución hipotecaria. Se vende en compraventa directa. Puede estar libre u ocupado; si está ocupado, el comprador asume la gestión del desalojo. Los precios suelen ser competitivos porque el vendedor quiere liquidar el activo.',
   3),
  ('ocupado', 'Activo ocupado',
   'Un inmueble ocupado tiene personas viviendo en él (propietarios anteriores, inquilinos con contrato, o sin título). La venta incluye la obligación de gestionar el desalojo, que puede ser negociado o judicial. El precio suele ser inferior al de un inmueble libre para compensar el riesgo y el coste del proceso.',
   4),
  ('visita', 'Visitas a inmuebles',
   'Las visitas se coordinan con el equipo de Unihabitat. Para inmuebles libres, podemos concertar cita en pocos días. Para inmuebles ocupados, puede que solo sea posible ver el exterior o no sea posible acceder. Indícanos tu disponibilidad y te confirmaremos la cita.',
   5)
on conflict (clave) do nothing;

-- ============================================================
-- Solicitudes de visita
-- ============================================================

create table if not exists public.asistente_solicitudes_visita (
  id uuid primary key default gen_random_uuid(),
  conversacion_id uuid references public.asistente_conversaciones(id) on delete set null,
  comprador_id text references public.compradores(id) on delete set null,
  asset_id text not null references public.assets(id) on delete cascade,
  disponibilidad text not null,
  estado text not null default 'pendiente',
  notas text,
  gestionada_por text,
  gestionada_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.asistente_solicitudes_visita add column if not exists conversacion_id uuid;
alter table public.asistente_solicitudes_visita add column if not exists comprador_id text;
alter table public.asistente_solicitudes_visita add column if not exists asset_id text;
alter table public.asistente_solicitudes_visita add column if not exists disponibilidad text;
alter table public.asistente_solicitudes_visita add column if not exists estado text not null default 'pendiente';
alter table public.asistente_solicitudes_visita add column if not exists notas text;
alter table public.asistente_solicitudes_visita add column if not exists gestionada_por text;
alter table public.asistente_solicitudes_visita add column if not exists gestionada_at timestamptz;
alter table public.asistente_solicitudes_visita add column if not exists created_at timestamptz not null default now();

create index if not exists idx_asistente_solicitudes_visita_estado
  on public.asistente_solicitudes_visita (estado, created_at desc);
create index if not exists idx_asistente_solicitudes_visita_asset
  on public.asistente_solicitudes_visita (asset_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'asistente_solicitudes_visita_estado_check') then
    alter table public.asistente_solicitudes_visita
      add constraint asistente_solicitudes_visita_estado_check
      check (estado in ('pendiente', 'confirmada', 'cancelada', 'realizada'));
  end if;
end $$;

alter table public.asistente_solicitudes_visita enable row level security;

drop policy if exists "asistente_solicitudes_visita_admin" on public.asistente_solicitudes_visita;
create policy "asistente_solicitudes_visita_admin" on public.asistente_solicitudes_visita
  for all using (public.is_admin()) with check (public.is_admin());

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.asistente_solicitudes_visita from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select on table public.asistente_solicitudes_visita to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on table public.asistente_solicitudes_visita to service_role';
  end if;
end $$;

comment on table public.asistente_solicitudes_visita is
  'Solicitudes de visita recibidas por WhatsApp, pendientes de gestión.';

-- ============================================================
-- Propuestas de oferta desde el panel (gestor → comprador)
-- NOTA: Esta tabla NO se usa actualmente. La funcionalidad de
-- ofrecer activo a un comprador usa la vía existente de propuestas
-- proactivas (asistente_propuestas + proponerOportunidades).
-- Se deja la tabla por si se aplicó la migración, pero el código
-- que la usaba ha sido eliminado.
-- ============================================================

create table if not exists public.asistente_ofertas_gestor (
  id uuid primary key default gen_random_uuid(),
  comprador_id text not null references public.compradores(id) on delete cascade,
  asset_id text not null references public.assets(id) on delete cascade,
  mensaje text not null,
  estado text not null default 'pendiente',
  creada_por text not null,
  aprobada_por text,
  aprobada_at timestamptz,
  mensaje_id uuid,
  created_at timestamptz not null default now()
);

alter table public.asistente_ofertas_gestor add column if not exists comprador_id text;
alter table public.asistente_ofertas_gestor add column if not exists asset_id text;
alter table public.asistente_ofertas_gestor add column if not exists mensaje text;
alter table public.asistente_ofertas_gestor add column if not exists estado text not null default 'pendiente';
alter table public.asistente_ofertas_gestor add column if not exists creada_por text;
alter table public.asistente_ofertas_gestor add column if not exists aprobada_por text;
alter table public.asistente_ofertas_gestor add column if not exists aprobada_at timestamptz;
alter table public.asistente_ofertas_gestor add column if not exists mensaje_id uuid;
alter table public.asistente_ofertas_gestor add column if not exists created_at timestamptz not null default now();

create index if not exists idx_asistente_ofertas_gestor_estado
  on public.asistente_ofertas_gestor (estado, created_at desc);
create index if not exists idx_asistente_ofertas_gestor_comprador
  on public.asistente_ofertas_gestor (comprador_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'asistente_ofertas_gestor_estado_check') then
    alter table public.asistente_ofertas_gestor
      add constraint asistente_ofertas_gestor_estado_check
      check (estado in ('pendiente', 'aprobada', 'enviada', 'descartada'));
  end if;
end $$;

alter table public.asistente_ofertas_gestor enable row level security;

drop policy if exists "asistente_ofertas_gestor_admin" on public.asistente_ofertas_gestor;
create policy "asistente_ofertas_gestor_admin" on public.asistente_ofertas_gestor
  for all using (public.is_admin()) with check (public.is_admin());

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table public.asistente_ofertas_gestor from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select on table public.asistente_ofertas_gestor to authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant select, insert, update, delete on table public.asistente_ofertas_gestor to service_role';
  end if;
end $$;

comment on table public.asistente_ofertas_gestor is
  'Ofertas de activo propuestas por el gestor a un comprador, pendientes de aprobación antes de enviar.';

notify pgrst, 'reload schema';
