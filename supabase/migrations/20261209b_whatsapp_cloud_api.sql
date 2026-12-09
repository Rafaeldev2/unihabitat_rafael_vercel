-- ============================================================
-- PropCRM — WhatsApp Cloud API: entrega, media y reintento
-- Idempotente. No borra datos.
--
-- Qué añade:
--   * whatsapp_mensajes.media_id — id de media de Cloud API
--   * whatsapp_mensajes.nombre_perfil — perfil que manda Meta
--   * whatsapp_mensajes.estado_entrega — sent/delivered/read/failed
--   * estado interno pendiente_reintento, para no perder la
--     respuesta si el procesamiento falla tras guardar el wamid
-- ============================================================

alter table public.whatsapp_mensajes add column if not exists media_id text;
alter table public.whatsapp_mensajes add column if not exists nombre_perfil text;
alter table public.whatsapp_mensajes add column if not exists estado_entrega text;

alter table public.whatsapp_mensajes drop constraint if exists whatsapp_mensajes_estado_check;
alter table public.whatsapp_mensajes
  add constraint whatsapp_mensajes_estado_check
  check (estado in ('recibido', 'enviado', 'dry_run', 'simulado', 'error', 'pendiente_reintento'));

alter table public.whatsapp_mensajes drop constraint if exists whatsapp_mensajes_estado_entrega_check;
alter table public.whatsapp_mensajes
  add constraint whatsapp_mensajes_estado_entrega_check
  check (estado_entrega is null or estado_entrega in ('sent', 'delivered', 'read', 'failed'));

create index if not exists idx_whatsapp_mensajes_pendiente_reintento
  on public.whatsapp_mensajes (created_at)
  where estado = 'pendiente_reintento';

comment on column public.whatsapp_mensajes.media_id is
  'Id de media de WhatsApp Cloud API (image, audio, document, video, sticker).';
comment on column public.whatsapp_mensajes.estado_entrega is
  'Estado de entrega de Meta por wamid: sent, delivered, read o failed.';
comment on column public.whatsapp_mensajes.nombre_perfil is
  'Nombre de perfil del contacto según el webhook de Meta.';

notify pgrst, 'reload schema';
