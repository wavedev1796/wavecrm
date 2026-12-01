# CRM-106 — Canal de contacto, campos del negocio y monto estimado

**Responsable:** Eduardo Garcia · **Estado:** Parcial (4/5 criterios; falta aplicar la migración en la base compartida)

## Objetivo

Registrar el origen y contexto de los negocios, aceptar un monto estimado aún desconocido y permitir analizar resultados por canal sin romper negocios históricos.

## Criterios de aceptación

- [x] El modelo y la API aceptan canal, fecha de primer contacto, detalle, contexto, prioridad y tipo de negocio.
- [x] El monto estimado puede quedar vacío y se presenta como “Por definir”; los subtotales nulos se consideran cero en analítica y forecast.
- [x] El alta con canal, fecha y contexto crea la primera actividad completada; WhatsApp tiene su tipo propio y cumple la evidencia de interacción.
- [x] Tablero y reportes filtran por canal/prioridad; resumen de ganados y CSV exponen el canal.
- [ ] La migración se aplicó y verificó en la base compartida.

## Implementación

- `packages/database/prisma/schema.prisma`: enum y columnas del negocio, monto nullable e índices de analítica.
- `packages/database/prisma/migrations/20261130130000_deal_enrichment_and_analytics_indexes/migration.sql`: migración aditiva y compatible con valores históricos nulos.
- `packages/shared/src/catalogos.ts` y `apps/web/content/catalogos.ts`: códigos y etiquetas para canal, prioridad, tipo y WhatsApp.
- `apps/api/src/modules/pipeline/pipeline.dto.ts` y `pipeline.service.ts`: validación, fecha Ecuador, creación de actividad completada y filtros REST.
- `apps/api/src/modules/analytics/analytics.service.ts`: agregado de ganados por canal y montos nulos como cero.
- `apps/web/features/pipeline/`: formulario, badges, filtros de tablero, estado “Por definir” y validación de alta/edición.
- `apps/web/app/(dashboard)/reportes/page.tsx` y `apps/web/features/analytics/analytics-report.tsx`: filtro de canal/prioridad y exportación del desglose.

## Decisiones

- Los canales históricos permanecen nulos; la etiqueta se presenta solo cuando hay canal guardado.
- El canal es obligatorio en el formulario de alta, pero no al editar un negocio antiguo; la API mantiene compatibilidad con registros previos.
- La primera interacción se crea como completada solo si llegan canal, fecha y contexto. Si faltan, la transición conserva las validaciones actuales de etapa.
- El monto nulo se trata como cero en cálculos, y se muestra como “Por definir” en vez de aparentar un monto ingresado.
- **Coordinación con CRM-32 y CRM-35.** Los agregados y el forecast consumen el nuevo valor nullable y el índice compartido de analítica.

## Validación

- `pnpm --filter @wave/shared build`, `pnpm --filter @wave/database generate` y `pnpm --filter @wave/database validate`: correctos.
- `pnpm --filter @wave/api test`: 340/340; incluye creación sin monto y primera interacción WhatsApp como actividad completada.
- `pnpm --filter @wave/web exec tsc --noEmit`, `lint` y build de producción aislado: correctos.
- Pruebas focalizadas de web: 25/25; incluyen monto vacío y edición de negocios históricos sin canal.
- No se aplicó la migración porque la sesión no cuenta con conexión autorizada a la base compartida; Prisma valida el esquema con URL local de forma offline.

## Pendientes

- Aplicar la migración en las bases acordadas y ejecutar la integración HTTP contra una base de prueba.
