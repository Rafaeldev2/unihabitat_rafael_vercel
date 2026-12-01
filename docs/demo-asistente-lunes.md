# Guion de la demo — Asistente de WhatsApp (lunes 7 dic)

Duración: ~12 min. Entorno: **preview de staging** (datos ficticios, nada sale por WhatsApp ni email).
Entrar como admin. Dejar abiertas dos pestañas: **Panel** (`/admin/asistente`) y **Simulador** (`/admin/asistente/simulador`).

## 0. Antes de empezar (1 min)
- Panel → **Reiniciar demo** (deja todo limpio).
- En el simulador, elegir **Laura Gómez (demo)**. Laura busca vivienda en Getafe/Leganés hasta 200.000 €.

## 1. Preguntas sobre un activo (2 min)
En el simulador (los chips de «Guion rápido» ya tienen los textos):
1. «Hola, ¿el DEMO-WA-101 está ocupado?» → contesta con el dato de ocupación y la Información Adicional.
2. «¿Se puede visitar?» → recuerda de qué activo hablamos.
3. «¿Es NPL o cesión de remate el DEMO-WA-102?» → explica qué es un NPL y la deuda.

Mensaje: *contesta al instante con lo que ya está en el CRM; no inventa.*

## 2. Lo que no sabe, lo pregunta (2 min)
4. «¿El DEMO-WA-104 tiene plaza de garaje?» → «Lo consulto con el equipo…».
- Panel → **Preguntas pendientes**: aparece la pregunta. Escribir «Sí, incluye una plaza de garaje en el sótano del edificio.» → **Responder**.
- Volver al simulador: Laura ya tiene la respuesta (firmada como gestor).
- Cambiar a **Javier Ruiz (demo)** y preguntar «Buenas, ¿el DEMO-WA-104 incluye garaje?» → **contesta solo**: lo ha aprendido.
- (Opcional) Ficha del activo DEMO-WA-104 → Información Adicional: el bloque P/R guardado.

## 3. Oferta por WhatsApp (2 min)
Volver a Laura:
5. «Ofrezco 150.000 € por el DEMO-WA-104» → pide confirmación.
6. «Sí» → oferta registrada.
- Abrir `/admin/ofertas`: la oferta de Laura, estado *realizada*, autor «Asistente WhatsApp».

## 4. Cruce inverso + upsell, con aprobación (3 min)
- Panel → **Proponer a compradores** con `DEMO-WA-104` (el activo «nuevo»). Sale el mensaje personal para Laura con el **por qué le encaja**. Señalar que el comprador de prueba TEST-COMP-001 también encaja, pero se omite por **no aceptar WhatsApp**.
- **Preparar upsell**: como Laura preguntó por un ocupado (DEMO-WA-101), se le propone el **NPL DEMO-WA-102** en Madrid.
- Editar el texto si se quiere → **Aprobar y enviar**. Mostrar que nada sale sin este clic y que se respeta el tope de 2 avisos/semana.
- Simulador (Laura): llegan los dos mensajes.

## 5. Humano al mando e historial (2 min)
- Ficha del comprador **Laura** → pestaña **WhatsApp**: toda la conversación.
- **Tomar control** → escribir como gestor. En el simulador, Laura contesta y el asistente **no responde** («Conversación en manos del gestor»).
- **Devolver al asistente**.

## 6. Cierre: qué falta para producción (1 min)
- Número de WhatsApp Business + app de Meta + plantilla aprobada.
- Decidir agente: asistente integrado (reglas o IA) o **Grok Bot** conectado por MCP.
- Confirmar que toda la Información Adicional se puede contar a compradores.

## Si algo falla
- Respuesta lenta: el simulador refresca solo cada 4 s; usar el botón de refrescar.
- Datos raros: **Reiniciar demo** y empezar de nuevo.
