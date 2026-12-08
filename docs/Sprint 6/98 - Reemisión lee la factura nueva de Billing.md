# CRM-98 — [Billing] Reemisión de factura lee mal la respuesta de Wave Billing (falta result.data.nueva)

**Responsable:** Zaith Manangón · **Estado:** Completo (3/3 criterios)

## Objetivo

Al pulsar *Reemitir* sobre una factura rechazada, el CRM perdía la clave de acceso, el secuencial y el estado de la factura nueva: `POST /api/v1/facturas/:clave/reemitir` responde `{ nueva, rechazada }` (`billing_wave/src/sri/emitir.ts:232`, `app.ts:344`), pero `fromBilling()` leía el comprobante en la raíz. `billingStatus(undefined)` caía en `SENT` y `accessKey`/`sequential` quedaban `undefined`. Las pruebas no lo detectaban porque simulaban la respuesta sin la envoltura.

El ticket pide además (paso 2 de su solución) validar que la respuesta traiga `claveAcceso` y, si no, tratarla como error de contrato sin sobrescribir la fila; se implementó aunque no figura entre los criterios.

## Criterios de aceptación

- [x] `BillingService.reissue()` lee `result.data.nueva ?? result.data`.
- [x] Tras reemitir, `BillingHandoff` actualiza `accessKey`, `sequential`, `status`, `authorizationNumber` y `messages` con los valores de la factura nueva.
- [x] Las pruebas unitarias de `billing.service.test.cjs` simulan el payload real `{ nueva, rechazada }` de Wave Billing y pasan.

## Implementación

- `apps/api/src/modules/billing/billing.service.ts` (`reissue`): `payload = result.data?.nueva ?? result.data`. Sin `payload.claveAcceso`, sigue la misma ruta que una reemisión sin respuesta: la fila pasa a `FAILED` con el mensaje *Wave Billing no devolvió la factura reemitida.*, conserva la clave, el secuencial y el comprador anteriores, no suma intento ni audita, y responde 502. Constante nueva `NO_NEW_INVOICE`.
- `apps/api/test/unitarias/billing/billing.service.test.cjs`: ayudante `reissued(nueva)` con el contrato real; las pruebas *reissue: comprador actual…* y *dos reissue simultáneos* lo usan. La primera parte de una fila `RETURNED` con mensajes de error y sin autorización, y comprueba que la fila guardada queda con `accessKey`, `sequential`, `status`, `authorizationNumber` y `messages` de `nueva` (valores distintos de los anteriores, para que una fila sin actualizar no pase), el número de factura y `attempts` incrementado; prueba nueva *CRM-98* con tres respuestas sin clave (raíz, `nueva` sin clave y cuerpo vacío).

## Decisiones

- **Sin clave se marca `FAILED`, no se restaura el estado.** Con 200 de Billing la reemisión pudo haber ocurrido; volver a `RETURNED` ofrecería *Reemitir* sobre la clave vieja. Es la regla que ya seguía la reemisión sin respuesta, así que se reutiliza esa rama en lugar de abrir otra. Desde `FAILED`, *Consultar* (`refresh`, por `ventaId`) reconcilia la factura vigente.
- El mensaje no menciona *Consultar*: en `FAILED` la tarjeta ofrece *Reintentar*.
- El respaldo en raíz se mantiene por si Billing cambia el contrato; la validación de `claveAcceso` protege ambos casos.
- **Coordinación con CRM-101.** `fromBilling()` también lee el comprador en `factura.comprador`; su prueba cubre `nueva.factura.comprador` en la reemisión.

## Validación

- La prueba *CRM-98* falló antes del cambio y pasa después.
- Mutación: sin el desempaquetado de `nueva` fallan 3 pruebas (*reissue…*, *dos reissue simultáneos* y *CRM-101*); antes de este ticket no fallaba ninguna.
- Criterio 2 verificado campo por campo en la prueba *reissue: comprador actual…* tras recibir los criterios del ticket (2026-12-08).
- API: suite unitaria 366/366; lint sin errores (2026-12-08).
