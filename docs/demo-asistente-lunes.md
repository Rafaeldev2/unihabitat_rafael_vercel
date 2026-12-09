# Guion de la demo — Asistente de WhatsApp «Rubén»

Duración: ~15 min. Entorno: **preview de staging** (datos ficticios, nada sale por WhatsApp ni email).
Entrar como admin. Dejar abiertas dos pestañas: **Panel** (`/admin/asistente`) y **Simulador** (`/admin/asistente/simulador`).

## 0. Antes de empezar (1 min)
- Panel → **Reiniciar demo** (deja todo limpio).
- En el simulador, elegir **Laura Gómez (demo)**. Laura busca vivienda en Getafe/Leganés hasta 200.000 €.

## 1. Saludo y nombre (1 min)
En el simulador:
1. «Hola» → Rubén se presenta: «Hola Laura, soy Rubén, de Unihabitat…»

Mensaje: *el asistente se llama Rubén (configurable con ASISTENTE_NOMBRE).*

## 2. Preguntas sobre un activo (2 min)
Usar los chips de «Guion rápido»:
1. «Hola, ¿el DEMO-WA-101 está ocupado?» → contesta con el dato de ocupación y la Información Adicional.
2. «¿Se puede visitar?» → recuerda de qué activo hablamos.
3. «¿Es NPL o cesión de remate el DEMO-WA-102?» → explica qué es un NPL y la deuda.

Mensaje: *contesta al instante con lo que ya está en el CRM y la base de conocimiento; no inventa.*

## 3. Lo que no sabe, lo pregunta (2 min)
4. «¿El DEMO-WA-104 tiene plaza de garaje?» → «Lo consulto con el equipo…».
- Panel → **Preguntas pendientes**: aparece la pregunta. Escribir «Sí, incluye una plaza de garaje en el sótano del edificio.» → **Responder**.
- Volver al simulador: Laura ya tiene la respuesta (firmada como gestor).
- Cambiar a **Javier Ruiz (demo)** y preguntar «Buenas, ¿el DEMO-WA-104 incluye garaje?» → **contesta solo**: lo ha aprendido.
- (Opcional) Ficha del activo DEMO-WA-104 → Información Adicional: el bloque P/R guardado.

## 4. Cabecera del activo (1 min)
- En el panel, abrir la conversación de Laura.
- Arriba aparece la **cabecera del activo**: DEMO-WA-104, estado (libre/ocupado), precio, link a la ficha.

Mensaje: *el gestor siempre ve de qué activo se está hablando.*

## 5. Oferta por WhatsApp (2 min)
Volver a Laura en el simulador:
5. «Ofrezco 150.000 € por el DEMO-WA-104» → pide confirmación.
6. «Sí» → oferta registrada.
- Abrir `/admin/ofertas`: la oferta de Laura, estado *realizada*, autor «Asistente WhatsApp».

## 6. Cruce inverso + upsell, con aprobación (3 min)
- Panel → **Proponer a compradores** con `DEMO-WA-104` (el activo «nuevo»). Sale el mensaje personal para Laura con el **por qué le encaja**. Señalar que el comprador de prueba TEST-COMP-001 también encaja, pero se omite por **no aceptar WhatsApp**.
- **Preparar upsell**: como Laura preguntó por un ocupado (DEMO-WA-101), se le propone el **NPL DEMO-WA-102** en Madrid.
- Editar el texto si se quiere → **Aprobar y enviar**. Mostrar que nada sale sin este clic y que se respeta el tope de 2 avisos/semana.
- Simulador (Laura): llegan los dos mensajes.

## 7. Gestor actualiza ficha desde el chat (2 min)
- En el panel, **Tomar control** de la conversación de Laura.
- Escribir: «El precio del DEMO-WA-104 es 170.000 €» → enviar.
- Panel → **Propuestas de actualización**: aparece el dato detectado (precio: 170.000 €).
- **Aplicar** → se añade a Información Adicional del activo.

Mensaje: *el asistente detecta datos y propone actualizarlos, pero no escribe solo.*

## 8. Visitas (1 min)
En el simulador (Laura):
- «Quiero visitar el DEMO-WA-104, estoy libre martes y jueves por la tarde» → el asistente recoge la disponibilidad y deja la solicitud pendiente.
- Panel → **Solicitudes de visita**: aparece la solicitud con la disponibilidad.

Mensaje: *el asistente no confirma la visita; la deja para el gestor.*

## 9. Humano al mando e historial (2 min)
- Ficha del comprador **Laura** → pestaña **WhatsApp**: toda la conversación.
- **Tomar control** → escribir como gestor. En el simulador, Laura contesta y el asistente **no responde** («Conversación en manos del gestor»).
- **Devolver al asistente**.

## 10. Cierre: qué falta para producción (1 min)
- Número de WhatsApp Business + app de Meta + plantilla aprobada.
- Decidir motor: reglas (gratis) o **IA con Grok** (con `XAI_API_KEY`), que entiende texto libre pero anclado en datos reales.
- Confirmar que toda la Información Adicional se puede contar a compradores.

## Si algo falla
- Respuesta lenta: el simulador refresca solo cada 4 s; usar el botón de refrescar.
- Datos raros: **Reiniciar demo** y empezar de nuevo.
