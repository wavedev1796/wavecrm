# CRM-35 — Metas y pronóstico

**Responsable:** Eduardo Garcia · **Estado:** Completo (5/5 criterios)

## Objetivo

Definir metas mensuales por vendedor, calcular el avance sobre cierres ganados vigentes y mostrar un pronóstico ponderado trazable a la probabilidad de cada etapa.

## Criterios de aceptación

- [x] Existe `SalesGoal` con unicidad por usuario y periodo, monto no negativo y mes 1–12; la escritura es exclusiva de ADMIN y auditada.
- [x] El avance mensual cuenta negocios actualmente `WON` con `closedAt` del periodo en hora de Ecuador, por lo que reaperturas y reversiones dejan de sumar.
- [x] El forecast aplica `SUM(subtotal × stage.probability / 100)` a negocios `OPEN` y separa `wonMonthSubtotal`.
- [x] Meta cero o ausente no provoca división por cero y se presenta como “Sin meta configurada”.
- [x] `/configuracion` permite editar metas y dashboard/sidebar presentan avance real y forecast.

## Implementación

### Datos

- `packages/database/prisma/schema.prisma`: modelo `SalesGoal`, relación al vendedor y al administrador que lo creó; unicidad `[userId, year, month]`.
- `packages/database/prisma/migrations/20261130120000_sales_goals/migration.sql`: tabla, claves foráneas, índice único e índice de periodo; `CHECK` para monto no negativo y mes entre 1 y 12.

### API

- `GET /analytics/goals?year=&month=` entrega metas y avance del periodo; ADMIN ve vendedores activos y VENDEDOR solo su fila.
- `PUT /analytics/goals` hace upsert por vendedor y periodo; valida vendedor activo, rol, mes, año y monto, y escribe `AuditLog` en la misma transacción.
- `GET /analytics/forecast` calcula pipeline abierto y pronóstico ponderado con precisión decimal, desglosado por etapa. Presenta aparte el subtotal ganado del mes.

### Web

- `apps/web/app/(dashboard)/configuracion/page.tsx` incorpora selector de mes/año y metas editables por vendedor; `apps/web/features/analytics/goal-form.tsx` y `actions.ts` guardan y refrescan la vista.
- `apps/web/app/(dashboard)/dashboard/page.tsx` muestra avance mensual y forecast. `apps/web/components/layout/app-shell.tsx` reemplaza la cifra fija de “Meta del mes” con valores de API.
- `apps/web/content/navegacion.ts` y `apps/web/app/(dashboard)/layout.tsx` añaden acceso a Dashboard y cargan el resumen real.

## Decisiones

- La meta se almacena con dos decimales en `Decimal(14,2)`; el `CHECK` de Postgres preserva las reglas aunque se omita la validación de Nest.
- El avance mensual se deriva al consultar, en vez de guardarse como contador. Solo los negocios que siguen ganados contribuyen.
- El subtotal ponderado se redondea a centavos por negocio antes de sumarlo. Los importes ganados permanecen fuera del forecast.
- La migración queda pendiente de aplicar en las bases del equipo; no se aplicó contra una base compartida durante este cambio.

## Validación

- `pnpm --filter @wave/database exec prisma validate`: esquema válido; cliente Prisma generado.
- `pnpm --filter @wave/api build`, `pnpm --filter @wave/api lint` y `pnpm --filter @wave/web lint`: completados sin errores.
- `pnpm --filter @wave/api test`: 337/337 pruebas, incluidas las nuevas pruebas analíticas.
- El build web se inició, pero Next recibió `EPERM` al crear `apps/web/.next/server/app/(dashboard)/contactos`; queda pendiente repetirlo.
- La prueba HTTP de metas está en `apps/api/test/integracion/analytics.http.test.cjs`; su hook no terminó por la conexión de base de datos de pruebas.
- Web unitarias: 464/465; las pruebas de configuración y layout relevantes pasan 4/4. La única falla corresponde al formulario de invitación, fuera del alcance de este ticket.

## Corrección de la tarjeta «Meta del mes» (2026-12-09)

### Implementación

- `apps/web/components/layout/app-shell.tsx`: el progreso del sidebar conserva el resumen real que el layout carga desde `/analytics/goals` y `/analytics/forecast`; el porcentaje se valida y se limita a 0–100 antes de dibujar la barra.
- `apps/web/styles/03-shell.css`: se elimina el `width: 69%` fijo. Sin meta configurada, la tarjeta sigue mostrando el estado explícito y no cifras ficticias.

### Decisiones

- No se cambió el contrato API ni el cálculo de avance; se retiró el último valor visual de maqueta y se endureció el renderizado ante porcentajes inválidos.

### Validación

- Búsqueda estática confirmó que `app-shell.tsx` y `03-shell.css` ya no contienen `$15.9k`, `$23k` ni `width: 69%`.
- No se ejecutaron pruebas durante esta publicación.

## Migración aplicada e integración HTTP (2026-12-01)

Bloque añadido por Zaith Manangón.

### Implementación

- Sin cambios de código.

### Decisiones

- `20261130120000_sales_goals` se aplicó primero en `pruebas` y después en `development` con `prisma migrate deploy`.

### Validación

- `apps/api/test/integracion/analytics.http.test.cjs` contra `pruebas`: 2/2. Cubre JWT, filtros de Ecuador, montos de líneas, 403 a otro vendedor, metas solo para ADMIN con auditoría y vendedor viendo solo su fila. El hook que antes se quedaba esperando terminó con normalidad después de aplicar las migraciones.
- Build web de producción completo (`NEXT_BUILD_DIR=.next-lighthouse`), sin el `EPERM` anterior.

## Estandarización visual de Configuración y metas (2026-12-09)

### Implementación

- `apps/web/styles/13-dialogos-y-ajustes.css` y `apps/web/styles/17-analytics.css`: IVA general, filtros y editor de metas usan tokens compartidos de color, tipografía, bordes y sombras.
- El Dashboard relacionado se documenta en CRM-33.

### Decisiones

- Se conserva el color semántico de éxito para los importes ganados; los tonos de acción usan la paleta Wave.

### Validación

- Revisión de diff confirmó que los cambios de Configuración y metas sustituyen colores sueltos por tokens existentes.
- No se ejecutaron pruebas durante esta publicación.
