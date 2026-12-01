-- ============================================================
-- Datos FICTICIOS para la demo del asistente de WhatsApp.
-- SOLO STAGING (nzlmdvjarglkrvmpgerp). No ejecutar en producción.
-- Idempotente. Prefijo DEMO- en activos y compradores.
-- Teléfonos 34 600 000 1xx: ficticios; en staging nada sale a WhatsApp.
-- ============================================================
begin;

insert into public.assets (id, referencia, public_slug, prov, pob, cp, tip, tip_c, precio, sqm, descr, pub, published_at, ccaa, full_addr)
values ('DEMO-WA-101', 'DEMO-WA-101', 'demo-wa-101', 'Madrid', 'Móstoles', '28932', 'Vivienda', 'tp-viv', 98000, 72, 'Piso de 2 dormitorios en Móstoles. Activo de prueba para la demo del asistente.', true, now() - interval '20 days', 'Comunidad de Madrid', 'Móstoles, Madrid')
on conflict (id) do update set referencia = excluded.referencia, public_slug = excluded.public_slug, prov = excluded.prov, pob = excluded.pob,
  cp = excluded.cp, tip = excluded.tip, tip_c = excluded.tip_c, precio = excluded.precio, sqm = excluded.sqm, descr = excluded.descr,
  pub = true, published_at = excluded.published_at, ccaa = excluded.ccaa, full_addr = excluded.full_addr, updated_at = now();

insert into public.propiedades (id, inmueble_id, activo_id, categoria, propietario, fase_interna, fase_c, proceso, deuda, precio_publicacion, tipologia, hito_judicial, info_ocupantes)
values ('PROP-DEMO-WA-101', 'DEMO-WA-101', 'DEMO-WA-101', 'REO', 'Fondo ficticio demo', 'Disponible', 'fp-pub', '—', null, 98000, 'Vivienda', '—', 'Ocupado sin título')
on conflict (id) do update set categoria = excluded.categoria, fase_interna = excluded.fase_interna, fase_c = excluded.fase_c, proceso = excluded.proceso,
  deuda = excluded.deuda, precio_publicacion = excluded.precio_publicacion, tipologia = excluded.tipologia, hito_judicial = excluded.hito_judicial,
  info_ocupantes = excluded.info_ocupantes, updated_at = now();

insert into public.asset_informacion_adicional (asset_id, texto, updated_at, updated_by_name, updated_by_role)
values ('DEMO-WA-101', E'Ocupado sin título desde 2023. No se puede visitar el interior.\nComunidad: 65 €/mes. IBI: 410 €/año.\nCargas: solo la hipoteca, que se cancela con la venta.', now(), 'Gestor', 'admin')
on conflict (asset_id) do update set texto = excluded.texto, updated_at = now(), updated_by_name = 'Gestor', updated_by_role = 'admin';

insert into public.assets (id, referencia, public_slug, prov, pob, cp, tip, tip_c, precio, sqm, descr, pub, published_at, ccaa, full_addr)
values ('DEMO-WA-102', 'DEMO-WA-102', 'demo-wa-102', 'Madrid', 'Alcorcón', '28921', 'Vivienda', 'tp-viv', null, 85, 'Crédito hipotecario (NPL) con garantía de vivienda en Alcorcón. Activo de prueba.', true, now() - interval '15 days', 'Comunidad de Madrid', 'Alcorcón, Madrid')
on conflict (id) do update set referencia = excluded.referencia, public_slug = excluded.public_slug, prov = excluded.prov, pob = excluded.pob,
  cp = excluded.cp, tip = excluded.tip, tip_c = excluded.tip_c, precio = excluded.precio, sqm = excluded.sqm, descr = excluded.descr,
  pub = true, published_at = excluded.published_at, ccaa = excluded.ccaa, full_addr = excluded.full_addr, updated_at = now();

insert into public.propiedades (id, inmueble_id, activo_id, categoria, propietario, fase_interna, fase_c, proceso, deuda, precio_publicacion, tipologia, hito_judicial, info_ocupantes)
values ('PROP-DEMO-WA-102', 'DEMO-WA-102', 'DEMO-WA-102', 'NPL', 'Fondo ficticio demo', 'Disponible', 'fp-pub', 'Ejecución hipotecaria', 182000, null, 'Vivienda', 'Subasta señalada', 'Ocupado por el deudor')
on conflict (id) do update set categoria = excluded.categoria, fase_interna = excluded.fase_interna, fase_c = excluded.fase_c, proceso = excluded.proceso,
  deuda = excluded.deuda, precio_publicacion = excluded.precio_publicacion, tipologia = excluded.tipologia, hito_judicial = excluded.hito_judicial,
  info_ocupantes = excluded.info_ocupantes, updated_at = now();

insert into public.asset_informacion_adicional (asset_id, texto, updated_at, updated_by_name, updated_by_role)
values ('DEMO-WA-102', E'Crédito hipotecario con deuda total de 182.000 €. El deudor sigue viviendo en la vivienda.\nSubasta señalada para marzo de 2027.', now(), 'Gestor', 'admin')
on conflict (asset_id) do update set texto = excluded.texto, updated_at = now(), updated_by_name = 'Gestor', updated_by_role = 'admin';

insert into public.assets (id, referencia, public_slug, prov, pob, cp, tip, tip_c, precio, sqm, descr, pub, published_at, ccaa, full_addr)
values ('DEMO-WA-103', 'DEMO-WA-103', 'demo-wa-103', 'Madrid', 'Leganés', '28911', 'Vivienda', 'tp-viv', 120000, 80, 'Cesión de remate de vivienda en Leganés. Activo de prueba.', true, now() - interval '10 days', 'Comunidad de Madrid', 'Leganés, Madrid')
on conflict (id) do update set referencia = excluded.referencia, public_slug = excluded.public_slug, prov = excluded.prov, pob = excluded.pob,
  cp = excluded.cp, tip = excluded.tip, tip_c = excluded.tip_c, precio = excluded.precio, sqm = excluded.sqm, descr = excluded.descr,
  pub = true, published_at = excluded.published_at, ccaa = excluded.ccaa, full_addr = excluded.full_addr, updated_at = now();

insert into public.propiedades (id, inmueble_id, activo_id, categoria, propietario, fase_interna, fase_c, proceso, deuda, precio_publicacion, tipologia, hito_judicial, info_ocupantes)
values ('PROP-DEMO-WA-103', 'DEMO-WA-103', 'DEMO-WA-103', 'CDR', 'Fondo ficticio demo', 'Disponible', 'fp-pub', 'Subasta', null, 120000, 'Vivienda', 'Adjudicación pendiente de decreto', 'Libre')
on conflict (id) do update set categoria = excluded.categoria, fase_interna = excluded.fase_interna, fase_c = excluded.fase_c, proceso = excluded.proceso,
  deuda = excluded.deuda, precio_publicacion = excluded.precio_publicacion, tipologia = excluded.tipologia, hito_judicial = excluded.hito_judicial,
  info_ocupantes = excluded.info_ocupantes, updated_at = now();

insert into public.asset_informacion_adicional (asset_id, texto, updated_at, updated_by_name, updated_by_role)
values ('DEMO-WA-103', E'Cesión de remate: el cesionario paga el remate y los gastos de adjudicación.\nVivienda libre, comprobado en visita exterior de noviembre de 2026.', now(), 'Gestor', 'admin')
on conflict (asset_id) do update set texto = excluded.texto, updated_at = now(), updated_by_name = 'Gestor', updated_by_role = 'admin';

insert into public.assets (id, referencia, public_slug, prov, pob, cp, tip, tip_c, precio, sqm, descr, pub, published_at, ccaa, full_addr)
values ('DEMO-WA-104', 'DEMO-WA-104', 'demo-wa-104', 'Madrid', 'Getafe', '28901', 'Vivienda', 'tp-viv', 165000, 92, 'Vivienda libre de 3 dormitorios en Getafe. Activo de prueba recién publicado.', true, now() - interval '0 days', 'Comunidad de Madrid', 'Getafe, Madrid')
on conflict (id) do update set referencia = excluded.referencia, public_slug = excluded.public_slug, prov = excluded.prov, pob = excluded.pob,
  cp = excluded.cp, tip = excluded.tip, tip_c = excluded.tip_c, precio = excluded.precio, sqm = excluded.sqm, descr = excluded.descr,
  pub = true, published_at = excluded.published_at, ccaa = excluded.ccaa, full_addr = excluded.full_addr, updated_at = now();

insert into public.propiedades (id, inmueble_id, activo_id, categoria, propietario, fase_interna, fase_c, proceso, deuda, precio_publicacion, tipologia, hito_judicial, info_ocupantes)
values ('PROP-DEMO-WA-104', 'DEMO-WA-104', 'DEMO-WA-104', 'REO', 'Fondo ficticio demo', 'Disponible', 'fp-pub', '—', null, 165000, 'Vivienda', '—', 'Libre, con llaves')
on conflict (id) do update set categoria = excluded.categoria, fase_interna = excluded.fase_interna, fase_c = excluded.fase_c, proceso = excluded.proceso,
  deuda = excluded.deuda, precio_publicacion = excluded.precio_publicacion, tipologia = excluded.tipologia, hito_judicial = excluded.hito_judicial,
  info_ocupantes = excluded.info_ocupantes, updated_at = now();

insert into public.asset_informacion_adicional (asset_id, texto, updated_at, updated_by_name, updated_by_role)
values ('DEMO-WA-104', E'Vivienda libre con llaves. Se puede visitar con cita previa los martes y jueves.\n3 dormitorios, 1 baño y ascensor. Comunidad: 80 €/mes.', now(), 'Gestor', 'admin')
on conflict (asset_id) do update set texto = excluded.texto, updated_at = now(), updated_by_name = 'Gestor', updated_by_role = 'admin';

insert into public.assets (id, referencia, public_slug, prov, pob, cp, tip, tip_c, precio, sqm, descr, pub, published_at, ccaa, full_addr)
values ('DEMO-WA-105', 'DEMO-WA-105', 'demo-wa-105', 'Valencia', 'Valencia', '46001', 'Local', 'tp-loc', 89000, 110, 'Local comercial en Valencia. Activo de prueba.', true, now() - interval '5 days', 'Comunitat Valenciana', 'Valencia, Valencia')
on conflict (id) do update set referencia = excluded.referencia, public_slug = excluded.public_slug, prov = excluded.prov, pob = excluded.pob,
  cp = excluded.cp, tip = excluded.tip, tip_c = excluded.tip_c, precio = excluded.precio, sqm = excluded.sqm, descr = excluded.descr,
  pub = true, published_at = excluded.published_at, ccaa = excluded.ccaa, full_addr = excluded.full_addr, updated_at = now();

insert into public.propiedades (id, inmueble_id, activo_id, categoria, propietario, fase_interna, fase_c, proceso, deuda, precio_publicacion, tipologia, hito_judicial, info_ocupantes)
values ('PROP-DEMO-WA-105', 'DEMO-WA-105', 'DEMO-WA-105', 'REO', 'Fondo ficticio demo', 'Disponible', 'fp-pub', '—', null, 89000, 'Local', '—', 'Libre')
on conflict (id) do update set categoria = excluded.categoria, fase_interna = excluded.fase_interna, fase_c = excluded.fase_c, proceso = excluded.proceso,
  deuda = excluded.deuda, precio_publicacion = excluded.precio_publicacion, tipologia = excluded.tipologia, hito_judicial = excluded.hito_judicial,
  info_ocupantes = excluded.info_ocupantes, updated_at = now();

insert into public.asset_informacion_adicional (asset_id, texto, updated_at, updated_by_name, updated_by_role)
values ('DEMO-WA-105', E'Local a pie de calle, libre. Licencia de actividad anterior: comercio minorista.', now(), 'Gestor', 'admin')
on conflict (asset_id) do update set texto = excluded.texto, updated_at = now(), updated_by_name = 'Gestor', updated_by_role = 'admin';

insert into public.compradores (id, nombre, apellidos, email, tel, acceso, nda, acepta_whatsapp, intereses, tipo, agente, estado)
values ('DEMO-COMP-01', 'Laura', 'Gómez (demo)', 'laura.demo@example.com', '600000101', 'activo', 'Firmada', true, 'Busca vivienda para entrar a vivir en el sur de Madrid.', 'Privado', 'Admin', 'Activo')
on conflict (id) do update set nombre = excluded.nombre, apellidos = excluded.apellidos, email = excluded.email, tel = excluded.tel,
  acceso = 'activo', acepta_whatsapp = excluded.acepta_whatsapp, intereses = excluded.intereses, updated_at = now();

delete from public.comprador_demanda where comprador_id = 'DEMO-COMP-01';
insert into public.comprador_demanda (comprador_id, categorias, provincias, poblaciones, precio_min, precio_max, estado, autor, autor_rol)
values ('DEMO-COMP-01', array['Vivienda']::text[], array['Madrid']::text[], array['Getafe','Leganés']::text[], 100000, 200000, 'activa', 'Gestor', 'admin');

insert into public.compradores (id, nombre, apellidos, email, tel, acceso, nda, acepta_whatsapp, intereses, tipo, agente, estado)
values ('DEMO-COMP-02', 'Javier', 'Ruiz (demo)', 'javier.demo@example.com', '600000102', 'activo', 'Firmada', true, 'Inversor: NPL y cesiones de remate.', 'Privado', 'Admin', 'Activo')
on conflict (id) do update set nombre = excluded.nombre, apellidos = excluded.apellidos, email = excluded.email, tel = excluded.tel,
  acceso = 'activo', acepta_whatsapp = excluded.acepta_whatsapp, intereses = excluded.intereses, updated_at = now();

delete from public.comprador_demanda where comprador_id = 'DEMO-COMP-02';
insert into public.comprador_demanda (comprador_id, categorias, provincias, poblaciones, precio_min, precio_max, estado, autor, autor_rol)
values ('DEMO-COMP-02', array['NPL','CDR']::text[], '{}'::text[], '{}'::text[], null, 250000, 'activa', 'Gestor', 'admin');

insert into public.compradores (id, nombre, apellidos, email, tel, acceso, nda, acepta_whatsapp, intereses, tipo, agente, estado)
values ('DEMO-COMP-03', 'Marta', 'Sanz (demo)', 'marta.demo@example.com', '600000103', 'activo', 'Firmada', false, 'Busca local comercial en Valencia. No acepta WhatsApp.', 'Privado', 'Admin', 'Activo')
on conflict (id) do update set nombre = excluded.nombre, apellidos = excluded.apellidos, email = excluded.email, tel = excluded.tel,
  acceso = 'activo', acepta_whatsapp = excluded.acepta_whatsapp, intereses = excluded.intereses, updated_at = now();

delete from public.comprador_demanda where comprador_id = 'DEMO-COMP-03';
insert into public.comprador_demanda (comprador_id, categorias, provincias, poblaciones, precio_min, precio_max, estado, autor, autor_rol)
values ('DEMO-COMP-03', array['Local']::text[], array['Valencia']::text[], array['Valencia']::text[], 50000, 150000, 'activa', 'Gestor', 'admin');

commit;
