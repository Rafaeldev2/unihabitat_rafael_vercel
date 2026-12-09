# Asistente comercial de WhatsApp — Rubén

Estado: **demo en staging**. Sin número de WhatsApp real todavía: todo funciona en **dry-run** y con un **simulador** dentro del CRM.

El asistente se llama **Rubén** y saluda «Hola, soy Rubén, de Unihabitat». El nombre es configurable con `ASISTENTE_NOMBRE`.

## Qué hace

| Necesidad | Cómo se resuelve | Dónde se ve |
|---|---|---|
| Contestar dudas de un activo (ocupado, NPL / cesión de remate, precio, ubicación, Información Adicional) | El asistente lee la ficha del activo + Información Adicional + base de conocimiento | Simulador / WhatsApp |
| Lo que no sabe → pregunta al admin | Crea una **pregunta pendiente** y avisa a los admins (notificación interna, sin email) | `/admin/asistente` → *Preguntas pendientes* |
| Aprender | La respuesta del admin se añade a **Información Adicional** del activo (bloque `P: … / R: …`) y se envía al comprador. La próxima vez que alguien pregunte algo parecido, contesta solo | Ficha del activo → Información Adicional |
| IA con Grok (xAI) | Con `XAI_API_KEY` responde con IA anclada en datos reales del CRM. Sin key o si falla, cae al motor de reglas | Automático |
| Cruce inverso con mensaje personal | Activo nuevo → busca compradores cuya demanda encaja (mismo motor de cruce del CRM) y redacta un mensaje con el «por qué te encaja» | *Mensajes por aprobar* |
| Ofertas por chat | «Ofrezco 150.000 € por el DEMO-WA-104» → pide confirmación → crea la oferta (estado *realizada*) con historial | `/admin/ofertas` |
| Historial por comprador | Pestaña **WhatsApp** en la ficha del comprador | `/admin/compradores/[id]` |
| Upsell | Quien preguntó por un ocupado recibe propuesta de un NPL / cesión de remate de la misma provincia | *Mensajes por aprobar* |
| Humano al mando | El admin ve las conversaciones, **toma el control** (el asistente se calla) y **aprueba** cualquier mensaje proactivo antes de que salga | Panel y ficha del comprador |
| Gestor actualiza ficha | Cuando el gestor escribe «el precio es 150.000 €» o similar, el sistema detecta el dato y propone actualizar la ficha del activo | *Propuestas de actualización* |
| Cabecera del activo | En el panel, cada conversación muestra arriba el activo actual: referencia, estado, precio y link | Panel del asistente |
| Visitas | Si el comprador pide visitar, el asistente recoge disponibilidad y deja la solicitud pendiente para el gestor. En modo Grok, si el modelo no llama a `solicitar_visita`, el CRM crea la solicitud con la misma detección del motor de reglas. Si no se crea, se reescribe cualquier frase que diga que la visita quedó registrada, agendada o confirmada | *Solicitudes de visita* |
| Cierres | «Gracias» o «Perfecto, gracias» reciben un cierre corto, sin repetir datos ni crear acciones | Conversación |
| Formato WhatsApp | La salida de Grok se guarda y se envía en formato WhatsApp: `*negrita*`, sin encabezados `#` ni enlaces Markdown. El prompt del sistema lo pide así | Mensajes |
| Ofrecer activo | El gestor puede proponer un activo a un comprador desde el panel; pasa por aprobación antes de enviarse | *Ofertas del gestor* |

Reglas de seguridad comercial:

- Los mensajes **proactivos** (oportunidades, upsell) **nunca** salen solos: siempre pasan por «Aprobar y enviar».
- Solo se proponen a compradores con **consentimiento de WhatsApp** (`acepta_whatsapp`) y teléfono; respeta el **tope de 2 avisos por semana** existente.
- Fuera de la ventana de 24 h de Meta, el envío proactivo usa la **plantilla** aprobada (`WHATSAPP_TEMPLATE_OPORTUNIDADES`).
- Las **notas internas** del activo no se citan nunca; la Información Adicional sí (pendiente de confirmar con Modesto que todo su contenido es apto para compradores).

## Arquitectura

```
WhatsApp (Meta Cloud API) ──► /api/whatsapp/webhook ─┐
Simulador (/admin/asistente/simulador) ──────────────┼─► atenderMensaje()
                                                     │      │
                                                     │      ├─ motor «reglas»  (por defecto, sin coste, determinista)
                                                     │      ├─ motor «grok»    (Grok/xAI + herramientas del CRM)
                                                     │      ├─ motor «llm»     (Anthropic + herramientas del CRM)
                                                     │      └─ motor «externo» (avisa a un agente: Grok Bot u otro)
                                                     │
Agente externo (Grok Bot…) ──► /api/asistente/mcp  ──┤
                            └► /api/asistente/herramientas/[nombre]
                                                     ▼
                         Supabase: asistente_conversaciones, whatsapp_mensajes,
                         asistente_preguntas, asistente_propuestas, ofertas,
                         asistente_conocimiento, asistente_solicitudes_visita,
                         asset_informacion_adicional, comprador_avisos…
                                                     ▼
                         Proveedor de envío: Meta (o dry-run) / simulador
```

Código:

| Fichero | Qué contiene |
|---|---|
| `src/lib/asistente/conocimiento.ts` | Ficha del activo para el asistente, modalidad (NPL/CDR/venta), ocupación, respuestas aprendidas |
| `src/lib/asistente/intenciones.ts` | Detección de intención (pregunta, oferta, confirmar, humano…) e importes («150k», «140 mil») |
| `src/lib/asistente/respuestas.ts` | Textos: respuestas, escalado, oferta, oportunidad, upsell |
| `src/lib/asistente/motor.ts` | Motor de reglas (`decidirRespuesta`), puro y testeado |
| `src/lib/asistente/servicio.ts` | Capa Supabase: conversaciones, escalado, ofertas, propuestas, aprobación |
| `src/lib/asistente/proveedor.ts` | Abstracción de envío: Meta Cloud API (con dry-run) y simulador; ventana de 24 h |
| `src/lib/asistente/herramientas.ts` | Catálogo de herramientas para agentes (JSON Schema) |
| `src/lib/asistente/mcp.ts` | Servidor MCP mínimo (JSON-RPC sobre HTTP) |
| `src/lib/asistente/llm.ts` | Motor LLM (Anthropic, bucle de herramientas) |
| `src/lib/asistente/llm-grok.ts` | Motor Grok/xAI (compatible OpenAI, con fallback a reglas) |
| `src/lib/asistente/salida-grok.ts` | Cierres, filtro de visita no creada y formato WhatsApp de la salida de Grok |
| `src/lib/asistente/detectar-datos.ts` | Detecta datos nuevos en mensajes del gestor (precio, ocupación…) |
| `src/lib/asistente/conocimiento-base.ts` | Base de conocimiento editable (tipos de operación, FAQs) |
| `src/lib/asistente/atender.ts` | Elige motor y avisa al agente externo |
| `src/app/actions/asistente.ts` | Server actions del panel (solo admin) |
| `src/app/admin/asistente/` | Panel y simulador |
| `src/components/asistente/ConversacionWhatsapp.tsx` | Conversación con «Tomar control» (panel y ficha del comprador) |
| `supabase/migrations/20261201a_asistente_whatsapp.sql` | Tablas nuevas (RLS solo admin) |
| `supabase/seeds/asistente-demo-staging.sql` | Datos ficticios de la demo (**solo staging**) |

## Endpoints

Todos los endpoints de agente exigen `Authorization: Bearer <ASISTENTE_API_TOKEN>` (sin token configurado devuelven 503). Cabecera opcional `X-Agente: grok-bot` para la auditoría (queda en `creada_por`, comentarios de oferta, etc.).

| Método y ruta | Uso |
|---|---|
| `GET /api/asistente/herramientas` | Manifiesto de herramientas (nombre, descripción, JSON Schema) |
| `POST /api/asistente/herramientas/{nombre}` | Ejecuta una herramienta. Cuerpo = argumentos JSON. Respuesta `{ ok, resultado }` o `{ ok:false, error }` |
| `POST /api/asistente/mcp` | Servidor **MCP** (Streamable HTTP, JSON-RPC: `initialize`, `tools/list`, `tools/call`, `ping`) |
| `GET /api/whatsapp/webhook` | Verificación de Meta (`hub.challenge`) |
| `POST /api/whatsapp/webhook` | Mensajes entrantes de Meta. Comprueba `X-Hub-Signature-256` con `WHATSAPP_APP_SECRET` (obligatoria siempre que `WHATSAPP_ENABLED=true`, también en dry-run) y responde **200** antes de procesar (`after`). Graph API `v27.0`. Ignora otro `phone_number_id`, `history` y `smb_app_state_sync`. Los ecos `smb_message_echoes` se guardan como mensajes del gestor. |

Herramientas:

| Herramienta | Qué hace |
|---|---|
| `buscar_activos` | Activos publicados por texto, provincia, población, tipo, precio máximo |
| `ficha_activo` | Ficha + Información Adicional |
| `responder_pregunta_activo` | Contesta con datos del CRM; `sabe:false` → escalar |
| `escalar_pregunta` | Pregunta pendiente para el admin |
| `crear_oferta` | Oferta en el flujo normal (solo tras confirmar con el comprador) |
| `historial_comprador` | Mensajes, ofertas, oportunidades y demandas |
| `proponer_oportunidades` | Cruce inverso para un activo → propuestas **pendientes de aprobar** |
| `proponer_upsell` | NPL / cesión de remate a quien preguntó por ocupados → pendientes |
| `enviar_respuesta` | Responde dentro de la ventana de 24 h; falla si el gestor tiene el control |
| `procesar_mensaje` | Pasa un mensaje por el motor de reglas (pruebas) |
| `listar_pendientes` | Preguntas, propuestas y conversaciones sin contestar |

Ejemplo:

```bash
curl -s -X POST "$BASE/api/asistente/herramientas/ficha_activo" \
  -H "Authorization: Bearer $ASISTENTE_API_TOKEN" -H "X-Agente: grok-bot" \
  -H "Content-Type: application/json" -d '{"referencia":"DEMO-WA-102"}'
```

En previews de Vercel con protección hay que añadir además la cabecera de bypass/OIDC de Vercel.

## Conectar Grok Bot (o cualquier agente)

Hay tres formas; se puede empezar por la 1 y pasar a la 2 sin tocar código.

1. **Asistente integrado (por defecto).** `ASISTENTE_MOTOR=reglas`. No hace falta agente: contesta con reglas y datos del CRM.
   - Con `XAI_API_KEY` y `ASISTENTE_MOTOR=grok` (o solo la key, ya que grok tiene prioridad) redacta con Grok de xAI. Si falla, vuelve a reglas.
   - Con `ANTHROPIC_API_KEY` y `ASISTENTE_MOTOR=llm` redacta con Anthropic. Si falla, vuelve a reglas.
2. **Agente externo conversando (Grok Bot).** `ASISTENTE_MOTOR=externo` + `ASISTENTE_AGENTE_WEBHOOK_URL` (+ `ASISTENTE_AGENTE_WEBHOOK_TOKEN`). Por cada mensaje entrante el CRM hace `POST` al agente con:
   ```json
   { "tipo": "mensaje_entrante", "conversacion_id": "…", "telefono": "34600000101",
     "comprador_id": "DEMO-COMP-01", "comprador_nombre": "Laura Gómez (demo)",
     "ultimo_asset_id": "DEMO-WA-104", "texto": "¿Tiene garaje?", "mensaje_id": "…" }
   ```
   El agente decide con las herramientas (`ficha_activo`, `responder_pregunta_activo`, `escalar_pregunta`, `crear_oferta`…) y contesta con `enviar_respuesta`. Si no hay URL, el agente puede sondear `listar_pendientes`.
3. **Agente como copiloto del gestor.** Con el motor integrado contestando, el agente usa MCP para tareas de fondo: `proponer_oportunidades` cuando entra un activo, `proponer_upsell` cada mañana, resúmenes con `historial_comprador`. Todo lo proactivo queda en *Mensajes por aprobar*.

Para Grok Bot vía **MCP**: añadir un conector MCP HTTP con URL `https://<dominio>/api/asistente/mcp` y cabecera `Authorization: Bearer <ASISTENTE_API_TOKEN>`. Expone las mismas 11 herramientas.

## Enchufar el número real (Meta WhatsApp Cloud API)

1. En Meta Business: crear **app** (tipo Business) → producto **WhatsApp** → añadir y verificar el **número** de Unihabitat.
2. Crear un **usuario de sistema** con token permanente (`whatsapp_business_messaging`) → `WHATSAPP_ACCESS_TOKEN`.
3. Copiar el **Phone number ID** → `WHATSAPP_PHONE_NUMBER_ID`; el **App Secret** → `WHATSAPP_APP_SECRET`.
4. Elegir un `WHATSAPP_VERIFY_TOKEN` (cadena aleatoria) y configurar el webhook en Meta:
   URL `https://<dominio>/api/whatsapp/webhook`, token = `WHATSAPP_VERIFY_TOKEN`, suscribir el campo **messages**.
5. Aprobar en Meta una **plantilla** de marketing en español (`es`) para oportunidades fuera de 24 h, con dos parámetros en el cuerpo: `{{1}}` nombre del comprador y `{{2}}` resumen del activo → `WHATSAPP_TEMPLATE_OPORTUNIDADES` (por defecto `oportunidades_unihabitat`). Ejemplo de cuerpo: «Hola {{1}}, en Unihabitat tenemos una oportunidad que encaja con lo que buscas: {{2}}. ¿Te interesa? Responde a este mensaje.»
6. Probar primero con `WHATSAPP_DRY_RUN=true` (todo se guarda como *dry_run*, nada sale) y un número de prueba de Meta.
7. Pasar a `WHATSAPP_DRY_RUN=false` **solo con el OK de Christian**. A partir de ahí `ASISTENTE_CANAL_PROACTIVO` pasa a `whatsapp` automáticamente.

## Variables de entorno

| Variable | Obligatoria | Valor demo staging | Para qué |
|---|---|---|---|
| `ASISTENTE_API_TOKEN` | Sí (para agentes) | aleatorio ≥ 24 caracteres | Bearer de `/api/asistente/*` |
| `ASISTENTE_MOTOR` | No | `reglas` | `reglas` · `grok` · `llm` · `externo` |
| `ASISTENTE_NOMBRE` | No | `Rubén` | Nombre del asistente en saludos y mensajes |
| `XAI_API_KEY` | Solo motor `grok` | — | Clave de xAI (Grok) |
| `XAI_MODEL` | No | `grok-3-mini` | Modelo de Grok a usar |
| `ANTHROPIC_API_KEY` | Solo motor `llm` | — | Clave de Anthropic |
| `ASISTENTE_LLM_MODEL` | No | `claude-sonnet-4-5` | Modelo de Anthropic |
| `ASISTENTE_AGENTE_WEBHOOK_URL` | Solo `externo` | — | Dónde avisar al agente |
| `ASISTENTE_AGENTE_WEBHOOK_TOKEN` | No | — | Bearer hacia el agente |
| `ASISTENTE_CANAL_PROACTIVO` | No | `simulador` | Dónde salen las propuestas aprobadas |
| `WHATSAPP_ENABLED` | Sí | `true` | Activa webhook y asistente |
| `WHATSAPP_DRY_RUN` | Sí | `true` | `true` = no sale nada a Meta |
| `WHATSAPP_PHONE_NUMBER_ID` | Para número real | — | Meta |
| `WHATSAPP_ACCESS_TOKEN` | Para número real | — | Meta |
| `WHATSAPP_VERIFY_TOKEN` | Para número real | — | Verificación del webhook |
| `WHATSAPP_APP_SECRET` | Sí, si `WHATSAPP_ENABLED=true` | — | Firma `X-Hub-Signature-256`. Sin ella el POST se rechaza, también en dry-run |
| `WHATSAPP_ECO_HUMANO_MINUTOS` | No | `120` | Minutos en modo humano tras un mensaje enviado desde la app de WhatsApp Business |
| `WHATSAPP_TEMPLATE_OPORTUNIDADES` | Para proactivos reales | — | Plantilla fuera de 24 h. También la exige el panel si el gestor escribe, responde una pregunta o aprueba una propuesta sin ficha pasadas 24 h |

## Base de datos

Migraciones (idempotentes, aplicar en orden):

**`20261201a_asistente_whatsapp.sql`** (base):
- `asistente_conversaciones`: una por teléfono; `modo` (`bot`/`humano`), último activo, etiquetas (`interes_ocupado`…), contexto.
- `whatsapp_mensajes` (ampliada): `conversacion_id`, `autor` (comprador/asistente/gestor), `canal`, `estado`, `asset_id`.
- `asistente_preguntas`: preguntas escaladas y su respuesta.
- `asistente_propuestas`: mensajes proactivos pendientes / enviados / descartados.

**`20261209a_asistente_actualizaciones_ficha.sql`** (mejoras Rubén):
- `asistente_propuestas_actualizacion`: datos detectados en mensajes del gestor, pendientes de aplicar a la ficha.
- `asistente_conocimiento`: base de conocimiento editable (NPL, CDR, REO, visitas…).
- `asistente_solicitudes_visita`: solicitudes de visita pendientes de gestión.
- `asistente_ofertas_gestor`: ofertas de activo propuestas por el gestor a un comprador.

**`20261209b_whatsapp_cloud_api.sql`**:
- `whatsapp_mensajes.media_id`, `nombre_perfil` y `estado_entrega` (`sent` / `delivered` / `read` / `failed`).
- Estado interno `pendiente_reintento` para no perder la respuesta si el procesamiento falla después de guardar el `wamid`.

RLS: solo admin (`public.is_admin()`); `anon` sin acceso; el backend usa service role.

## Demo en staging

- Datos: `supabase/seeds/asistente-demo-staging.sql` (activos `DEMO-WA-101…105`, compradores `DEMO-COMP-01…03`, emails `@example.com`, teléfonos `6000001xx`). **No aplicar en producción.**
- Guion: [`docs/demo-asistente-lunes.md`](demo-asistente-lunes.md).
- «Reiniciar demo» en `/admin/asistente` borra conversaciones, preguntas, propuestas, ofertas y avisos de los `DEMO-*` y restaura su Información Adicional.

## Pruebas

`npx vitest run src/__tests__/asistente-*.test.ts src/__tests__/whatsapp*.test.ts` — motor, intenciones, importes, respuestas aprendidas, firma de Meta, proveedor/dry-run, ventana 24 h, webhook (200 + `after`), media, MCP, autenticación del API y LLM con cliente simulado.
