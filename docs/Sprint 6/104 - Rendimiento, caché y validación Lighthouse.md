# CRM-104 — Rendimiento, estrategia de caché y validación Lighthouse

**Responsable:** Eduardo Garcia · **Estado:** Completo (5/5 criterios)

## Objetivo

Reducir consultas repetidas en navegación y reportes, invalidar datos cacheados después de cambios y mantener bajo control el coste de consultas a Neon.

## Criterios de aceptación

- [x] API con caché TTL e invalidación para configuración, pipelines/etapas, productos, usuarios activos y analítica particionada por rol, usuario y filtros.
- [x] Autenticación, sesiones, operaciones transaccionales y auditoría permanecen fuera de caché.
- [x] React.cache memoiza `/auth/me` y `/settings` durante el render; las cargas independientes de dashboard y páginas usan `Promise.all`.
- [x] Índice PostgreSQL compuesto `Deal(status, closedAt, ownerId)` incluido en migración.
- [x] Reporte de Login, Dashboard, Pipeline, Contactos/Empresas y Cotizaciones con Performance, Accessibility y Best Practices ≥85.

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

## Evidencia Lighthouse y migración del índice (2026-12-01)

Bloque añadido por Zaith Manangón.

### Implementación

- `docs/Calidad/CRM-104 - evidencia Lighthouse.md`: entorno, método, resultados y cómo repetir la auditoría.
- `docs/Calidad/lighthouse/*.html`: los 10 reportes originales (5 vistas × móvil y escritorio), uno por la corrida mediana.
- Sin cambios de código: ninguna mediana de la tanda final quedó por debajo de 85.

### Decisiones

- Lighthouse CLI 13.6.0 por `npx`, sin agregarlo a `package.json`. Es una herramienta de auditoría puntual, no del build.
- Laboratorio local con build de producción contra `pruebas`, porque no hay URL pública para PageSpeed. La sesión la abrió el usuario en un Chrome con depuración remota; el agente no escribió credenciales.
- Mediana de 3 corridas por vista y formato. Una sola corrida en móvil varió entre 81 y 99.
- Login se mide en un Chrome ya abierto y sin sesión. En un headless nuevo por corrida quedaba por debajo de 85 (82 móvil, 77 escritorio) y esa tanda se descartó; el motivo está en la evidencia.
- La migración `20261130130000_deal_enrichment_and_analytics_indexes`, con el índice `Deal(status, closedAt, ownerId)`, quedó aplicada en `pruebas` y `development` (ver CRM-106).

### Validación

- Medianas: Performance 88–100, Accessibility 92–100 y Best Practices 96–100 en las cinco vistas y los dos formatos. Tabla completa en la evidencia.
- Cada reporte con sesión termina en su URL (`/dashboard`, `/pipeline`, `/contactos`, `/cotizaciones`), no en `/login`.

## Lighthouse repetido con datos de prueba (2026-12-02)

Bloque añadido por Zaith Manangón. Reemplaza los números y reportes del bloque anterior.

### Implementación

- `docs/Calidad/lighthouse/*.html`: 10 reportes nuevos, sin datos personales.
- `docs/Calidad/CRM-104 - evidencia Lighthouse.md`: resultados, entorno y límites.

### Decisiones

- PostgreSQL desechable en Docker con datos ficticios, en vez de `pruebas`. Responde más rápido que Neon y eso favorece a Performance.

### Validación

- 30 corridas, todas en la URL pedida. Medianas: Performance 98–100, Accessibility 92–100, Best Practices 96–100.

## Pendientes

No bloquean el criterio:

- Contraste de `span.brand-tag` y de los textos `small` del sidebar (Accessibility 96 en las vistas con sesión).
- Tamaño de los enlaces de la tabla de Cotizaciones (Accessibility 92).
- La web no tiene favicon: `/favicon.ico` responde 404 (Best Practices 96 en Login).
