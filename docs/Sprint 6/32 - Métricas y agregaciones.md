# CRM-32 — Métricas y agregaciones

**Responsable:** Eduardo Garcia · **Estado:** Completo (5/5 criterios)

## Objetivo

Publicar métricas de pipeline, cierres, facturación y pérdidas que se puedan conciliar con `Deal`, `DealItem` y `BillingHandoff`, con alcance por rol y cortes de fecha de Ecuador.

## Criterios de aceptación

- [x] Existen `GET /analytics/summary`, `/analytics/funnel`, `/analytics/losses` y `/analytics/by-owner`, protegidos por JWT.
- [x] Los importes conciliables suman el subtotal y el total con IVA usando las líneas reales del negocio y `BillingHandoff.AUTHORIZED`.
- [x] Las respuestas distinguen subtotal sin IVA, total con IVA, fecha de corte, moneda USD y zona `America/Guayaquil`.
- [x] Un periodo vacío devuelve importes y cantidades en cero y `winRate: null`.
- [x] Un `VENDEDOR` queda limitado a sus negocios y recibe `403` si pide otro `ownerId`.

## Implementación

### API

- `apps/api/src/modules/analytics/analytics.module.ts`, `analytics.controller.ts`, `analytics.dto.ts` y `analytics.service.ts`: endpoints de resumen, embudo por etapa, motivos de pérdida, resultados por responsable, metas y pronóstico.
- `apps/api/src/app.module.ts`: registra el módulo.
- Los endpoints aplican el filtro de propietario antes de consultar; el vendedor no puede ampliar su alcance enviando un `ownerId` ajeno.
- El subtotal usa `dealTotals` sobre `DealItem` (descuentos y redondeo por línea/tarifa); los negocios sin productos usan `Deal.value` y no agregan IVA inexistente.
- Los negocios facturados se cuentan una vez si tienen alguna cotización con `BillingHandoff.status = AUTHORIZED`.

### Web

- `apps/web/app/(dashboard)/reportes/page.tsx` y `apps/web/features/analytics/analytics-report.tsx`: resumen, filtros de periodo y responsable, embudo, motivos, vendedor y forecast.
- `apps/web/features/analytics/report-actions.tsx`: descarga CSV y acción para imprimir/guardar como PDF desde el navegador.
- `apps/web/styles/17-analytics.css`: rejillas responsivas y estilos de impresión.

## Decisiones

- Los periodos se interpretan como días calendario de Ecuador. El inicio del día es `05:00 UTC`; el final de `to` es exclusivo al inicio del día siguiente.
- Negocios abiertos se filtran por `createdAt`; ganados, perdidos y rechazados por `closedAt`, con fallback a `updatedAt`. Los montos del pipeline abierto solo incluyen negocios que hoy siguen `OPEN`.
- La tasa de cierre es `won / (won + lost)`; si no hay cierres, es `null`. Los rechazados se informan por separado y no alteran la tasa.
- CSV reúne las tablas del reporte. PDF usa el diálogo de impresión del navegador, donde se puede elegir “Guardar como PDF”.

## Validación

- `apps/api/test/unitarias/analytics/analytics.service.test.cjs`: verifica conciliación de subtotal 120.00, total con IVA 135.00, cierres, facturación autorizada, periodo vacío y bloqueo de owner ajeno.
- `pnpm --filter @wave/api test`: 337/337 pruebas.
- `pnpm --filter @wave/api lint` y `pnpm --filter @wave/web lint`: sin errores.
- El build web alcanzó Next.js, que falló al crear una ruta en `.next` con `EPERM`; se documenta y debe repetirse una vez liberada la carpeta de salida.
- Se añadió `apps/api/test/integracion/analytics.http.test.cjs` para validación HTTP con la base `pruebas`; el hook de conexión no terminó en esta sesión.
- Web unitarias: 464/465; layout, reportes y configuración pasan 4/4. La única falla es una prueba del formulario de invitación de usuarios, fuera del alcance del ticket.

## Integración HTTP y build (2026-12-01)

Bloque añadido por Zaith Manangón.

### Implementación

- Sin cambios de código.

### Decisiones

- La integración necesitaba las migraciones del sprint en `pruebas`. Se aplicaron antes de correrla (ver CRM-35 y CRM-106).

### Validación

- `apps/api/test/integracion/analytics.http.test.cjs` contra `pruebas`: 2/2 (`/analytics/summary` con subtotal 100.00, total 115.00, zona `America/Guayaquil` y 403 a `ownerId` ajeno).
- Build web de producción completo (`NEXT_BUILD_DIR=.next-lighthouse`, 25 rutas).
