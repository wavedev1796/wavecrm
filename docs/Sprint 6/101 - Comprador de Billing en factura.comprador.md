# CRM-101 — [Billing] fromBilling() lee d.comprador en raíz en vez de d.factura.comprador

**Responsable:** Zaith Manangón · **Estado:** Completo (2/2 criterios)

## Objetivo

Al sincronizar un comprobante desde Wave Billing (`send`, `refresh` o `reissue`), el CRM debe guardar en `BillingHandoff.buyer` el comprador que Billing registró. `fromBilling()` lo buscaba en `d.comprador`, pero el `Comprobante` de Billing (`billing_wave/src/sri/tipos.ts`) lo guarda en `d.factura.comprador`: el campo nunca se actualizaba y, tras un `refresh()` por tiempo agotado o una reemisión con otro comprador, `buyer` quedaba desactualizado.

## Criterios de aceptación

- [x] `fromBilling()` lee `d.factura?.comprador ?? d.comprador`.
- [x] Una prueba unitaria verifica que `buyer` se actualiza con el formato real del `Comprobante` de Wave Billing.

## Implementación

- `apps/api/src/modules/billing/billing.service.ts`: `fromBilling()` toma el comprador de `d.factura?.comprador`, con `d.comprador` como respaldo; solo lo escribe si es un objeto.
- `apps/api/test/unitarias/billing/billing.service.test.cjs`: prueba nueva *CRM-101* con `{ factura: { comprador } }` en `refresh()` y con `{ nueva: { factura: { comprador } } }` en `reissue()`.

## Decisiones

- Se conserva el respaldo `d.comprador` en raíz: la prueba previa *el comprador que devuelve Billing reemplaza al elegido* sigue cubriendo ese formato y no cuesta nada mantenerlo.
- Sin comprador en la respuesta, la fila conserva el comprador enviado desde el diálogo (comportamiento previo).

## Validación

- La prueba nueva falló antes del cambio y pasa después (TDD).
- API: `billing.service.test.cjs` 26/26; suite unitaria 365/365; `pnpm lint` sin errores (2026-12-08). Con CRM-98, 366/366.
