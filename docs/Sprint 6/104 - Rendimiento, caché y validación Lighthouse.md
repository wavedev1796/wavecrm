# CRM-104 — Rendimiento, estrategia de caché y validación Lighthouse

**Responsable:** Eduardo Garcia · **Estado:** Parcial (4/5 criterios; falta evidencia PageSpeed/Lighthouse ≥85)

## Objetivo

Reducir consultas repetidas en navegación y reportes, invalidar datos cacheados después de cambios y mantener bajo control el coste de consultas a Neon.

## Criterios de aceptación

- [x] API con caché TTL e invalidación para configuración, pipelines/etapas, productos, usuarios activos y analítica particionada por rol, usuario y filtros.
- [x] Autenticación, sesiones, operaciones transaccionales y auditoría permanecen fuera de caché.
- [x] React.cache memoiza `/auth/me` y `/settings` durante el render; las cargas independientes de dashboard y páginas usan `Promise.all`.
- [x] Índice PostgreSQL compuesto `Deal(status, closedAt, ownerId)` incluido en migración.
- [ ] Reporte de Login, Dashboard, Pipeline, Contactos/Empresas y Cotizaciones con Performance, Accessibility y Best Practices ≥85.

## Implementación

- `apps/api/src/modules/cache/api-cache.service.ts`: interfaz `CacheStore`, almacén en memoria con TTL, deduplicación concurrente y borrado por clave/prefijo.
- `apps/api/src/modules/prisma/prisma.module.ts`: registra el proveedor global que permite reemplazar el almacén por Redis.
- `apps/api/src/modules/pipeline/pipeline.service.ts`: cachea catálogos y limpia catálogos/analítica después de transacciones exitosas.
- `apps/api/src/modules/settings/settings.service.ts` y `apps/api/src/modules/users/users.service.ts`: TTL de IVA y borrado inmediato al mutar los datos de selectores.
- `apps/api/src/modules/analytics/analytics.service.ts`: TTL de 45 s; las claves incluyen endpoint, rol, `sub` y filtros. Guardar metas invalida agregados.
- `apps/api/src/modules/billing/billing.service.ts`: los cambios de BillingHandoff invalidan agregados derivados; los endpoints transaccionales de factura siguen sin caché.
- `apps/web/lib/server-data.ts`: `React.cache()` de usuario y configuración por render; las llamadas HTTP siguen con `cache: no-store` por sesión.
- `apps/web/app/layout.tsx`: Plus Jakarta Sans ya declara `font-display: swap` en el CSS distribuido.
- `packages/database/prisma/migrations/20261130130000_deal_enrichment_and_analytics_indexes/migration.sql`: crea el índice solicitado.
- `docs/Calidad/CRM-104 - evidencia Lighthouse.md`: estado y procedimiento de evidencia pendiente.

## Decisiones

- Se usa caché de memoria como almacén inicial detrás de `CacheStore`; cambiar a Redis requiere sustituir el proveedor, no reescribir los consumidores.
- Las claves analíticas particionan también a `ADMIN` por actor, evitando compartir resultados entre sesiones y filtros.
- La invalidación de negocios se hace al confirmar la transacción; las fallas de escritura no eliminan datos vigentes.
- Se conserva `no-store` en fetch HTTP autenticado. `React.cache()` solo comparte resultados dentro del render del servidor.
- El CSS declara `font-display: swap`; el repositorio ya carga la fuente localmente. No se atribuyen mejoras cuantitativas sin auditoría.

## Validación

- Pruebas de caché: expiración TTL, deduplicación, invalidación por prefijo y aislamiento `ADMIN`/`VENDEDOR`/usuario, con rechazo 403 al filtrar dueño ajeno.
- API: `pnpm --filter @wave/api test` aprobó 340/340, incluidos los cambios finales de invalidación en Billing.
- Web: `pnpm --filter @wave/web exec tsc --noEmit`, `lint`, build de producción aislado y pruebas focalizadas (25/25) aprobados.
- Prisma: `prisma validate` aprobado con URLs locales ficticias, sin conexión ni escritura a Neon.
- No se generaron puntajes ni un reporte Lighthouse: no hay CLI Lighthouse instalada en dependencias y el entorno no ofrece un URL público para PageSpeed. El build local no basta para validar los cinco flujos autenticados; no se adjunta una evidencia simulada.

## Pendientes

- Ejecutar Lighthouse/PageSpeed en un entorno accesible con sesión de prueba para las cinco vistas, exportar HTML/PDF y guardar el reporte en `docs/Calidad/`.
- Mejorar las vistas que queden por debajo de 85 y repetir hasta satisfacer las tres métricas.
- Aplicar la migración del índice en el entorno objetivo.
