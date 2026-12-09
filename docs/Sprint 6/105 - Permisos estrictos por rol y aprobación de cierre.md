# CRM-105 — Permisos estrictos por rol (VENDEDOR) y aprobación de ADMIN para cerrar como Ganado

**Responsable:** Zaith Manangón · **Estado:** Completo (5/5 criterios)

## Objetivo

Que un `VENDEDOR` solo vea y gestione lo suyo, y que no pueda cerrar un negocio como ganado sin que un `ADMIN` apruebe la cotización que aceptó el cliente.

## Criterios de aceptación

- [x] Un VENDEDOR solo puede ver y gestionar sus propios negocios, cotizaciones y actividades (ID ajeno: 404/403 en la API).
- [x] El backend (`winDeal`) bloquea con 409 a un VENDEDOR que intente cerrar `WON` sin aprobación vigente del ADMIN sobre la cotización aceptada.
- [x] El ADMIN cuenta con filtro y badge «Pendiente de aprobación» en pipeline y cotizaciones, puede aprobar («Correcto») u observar con motivo obligatorio (el negocio sigue `OPEN`) y recibe aviso por correo.
- [x] Aprobado por el ADMIN, el VENDEDOR puede cerrar como ganado; si cambia la cotización o versión aprobada, la aprobación se invalida automáticamente.
- [x] Todo queda en `AuditLog` y en el timeline, con pruebas unitarias y de integración de permisos y bloqueos.

## Implementación

### Base de datos y catálogos

- `packages/database/prisma/schema.prisma` y `packages/database/prisma/migrations/20261202150000_quote_win_approval/migration.sql`: `enum WinApprovalStatus` y, en `Quote`, `approvalStatus`, `approvedById`, `approvedAt` y `approvalNote`. Migración aditiva.
- `packages/shared/src/catalogos.ts`: `WIN_APPROVAL_STATUSES`.

### API

- `apps/api/src/modules/pipeline/pipeline.{service,controller,dto,module}.ts`: alcance por responsable en tablero, listado, ficha, edición, borrado y papelera; `POST /deals/:id/quotes/:quoteId/approval` (solicitar), `/approval/approve` y `/approval/reject`; filtro `approval` en `GET /deals/board` y `GET /quotes`; la vista previa de la transición devuelve `blocked`.
- `apps/api/src/modules/activities/activities.{service,controller}.ts`: un VENDEDOR ve las asignadas, las de sus negocios y las que creó sin negocio; el historial aplica el mismo alcance, también a las borradas.
- `apps/api/src/modules/contacts/` y `companies/`: la ficha es de todos, pero muestra a un VENDEDOR solo sus negocios.
- `apps/api/src/modules/mailer/mailer.service.ts`: `sendWinApprovalRequest`.

### Web

- `apps/web/features/pipeline/`: badge y filtro del tablero; en la ficha, solicitar, aprobar u observar (`deal-quotes.tsx`) y «Ganar» deshabilitado con su motivo (`deal-actions.tsx`, `transition-dialog.tsx`).
- `apps/web/features/quotes/` y `apps/web/app/(dashboard)/cotizaciones/(listado)/page.tsx`: badge y filtro de aprobación.
- `apps/web/features/timeline/entries.ts`: eventos de aprobación.
- `apps/web/content/{catalogos,pipeline,cotizaciones,timeline}.ts`: textos.
- `apps/web/styles/pipeline.css`: filtros en línea y tarjetas de cotización legibles.

### Eventos

`DEAL_WIN_APPROVAL_REQUESTED`, `DEAL_WIN_APPROVED`, `DEAL_WIN_APPROVAL_REJECTED`, `DEAL_WIN_APPROVAL_INVALIDATED` y `WON`.

## Decisiones

- La aprobación vive en `Quote`: una versión nueva nace sin aprobar, sin lógica adicional.
- Aceptar deja pedida la aprobación. El botón «Solicitar aprobación de cierre» cubre las observadas, las invalidadas y las aceptadas antes de esta regla.
- Sin cotización aceptada se mantiene el 422 `ACCEPTANCE`; con una aceptada sin aprobar, 409.
- Cambiar el importe deja la aceptada `SUPERSEDED` (regla previa: 422). Otro producto con el mismo importe la mantiene aceptada, pero sin aprobación (409).
- Un ADMIN que cierra sin aprobación previa la registra en la misma transacción.
- Reabrir un ganado conserva la aprobación de esa cotización mientras no cambie.
- El correo va a los ADMIN activos distintos de quien lo provoca, después de confirmar la transacción; si falla, solo queda en el log.
- Solo un ADMIN asigna o reasigna responsable (403). El formulario ofrece al VENDEDOR únicamente su nombre.
- Contactos y empresas siguen compartidos; se filtran los negocios de su ficha (decisión de Zaith).
- Corregido de paso: filtrar el tablero por canal o prioridad daba 500, porque el filtro llegaba a la consulta de etapas.
- **Coordinación con CRM-106.** El canal pasó a ser obligatorio y la fixture de `apps/web/features/pipeline/actions.test.ts` no lo enviaba: 3 pruebas fallaban. Se añadió `channel`.
- **Coordinación con CRM-22, CRM-23 y CRM-25.** `ActivitiesService` recibe `Actor` en lugar del id de usuario.

## Validación

- API: unitarias 364/364. Web: 509/509. `pnpm lint` y `pnpm build`: correctos.
- Integración: 74/74 en PostgreSQL local y 74/74 en Neon `pruebas`. Incluye permisos, 409, aprobar, observar, invalidar y cierre por ADMIN.
- Navegador (base local, cuentas del seed, sin correos): negocio ajeno 404; filtros y badges; «Ganar» bloqueado; observar con motivo, reenviar, aprobar y ganar; timeline completo.
- `migrate deploy` en `pruebas` (2026-12-02) y `development` (2026-12-03).
- E2E `pipeline.spec.ts` al cerrar (2026-12-02): no validaba este ticket, porque buscaba controles anteriores de la interfaz. Se puso al día el 2026-12-03 (bloque de abajo).

## E2E de pipeline al día (2026-12-03)

### Implementación

- `test/e2e/pipeline.spec.ts`: monto estimado con coma, canal obligatorio, pestañas y diálogos de la ficha, menú de acciones y modal de confirmación en todo movimiento (P7).
- Reglas de CRM-105: un VENDEDOR no puede elegir a otro responsable, ve el historial de lo suyo y, tras la aceptación, «Ganar» queda deshabilitado hasta que un ADMIN pulsa «Correcto, aprobar» (casos 3 y 5).
- Un VENDEDOR no arrastra un perdido (P11): el caso 6 lo comprueba y lo enmienda con el selector.

### Decisiones

- **Coordinación con CRM-104.** El API cachea pipelines y responsables 5 minutos. El spec los crea directo en la base, así que guarda después el pipeline por el API para invalidar esa caché (`refreshCatalog`).
- Los diálogos se abren con reintento: en `next dev`, un clic anterior a la hidratación se pierde.
- Solo cambió el spec; los fallos eran de expectativas viejas, no de la aplicación.

### Validación

- `pnpm exec dotenv -e .env.test.local -- playwright test test/e2e/pipeline.spec.ts` contra `pruebas`: 6/6 (6,7 min). Con la red inestable, los intentos anteriores fallaron por conexión con Neon.
- `pruebas` sin restos, comprobado después de la corrida. La corrida cortada del 2026-12-02 había dejado 3 pipelines y 13 negocios ficticios, que se borraron el 2026-12-03; la nota anterior los daba por borrados antes de tiempo.

## Registro de abonos con alcance consistente (2026-12-09)

### Implementación

- `apps/api/src/modules/pipeline/pipeline.service.ts`: `addPayment()` busca primero por ID para distinguir negocio inexistente (`404`) de negocio existente sin permiso (`403` con mensaje explícito).
- `apps/web/app/(dashboard)/pipeline/[id]/page.tsx`, `apps/web/features/pipeline/deal-detail-tabs.tsx` y `deal-payments.tsx`: el formulario solo aparece para ADMIN o responsable; el resto recibe un aviso. Se aclara que el valor de la ficha es subtotal sin IVA y el total de abonos incluye IVA.
- `apps/api/test/unitarias/pipeline/pipeline.service.test.cjs` y `apps/web/features/pipeline/deal-payments.test.tsx`: agregan casos de vendedor ajeno, negocio sin responsable, 404 real y formulario oculto.

### Decisiones

- Se conserva el alcance de CRM-105 ya aplicado a la lectura de la ficha. Para una escritura, un recurso existente fuera del alcance responde `403`, evitando el falso «Negocio no encontrado» al operar desde una ficha visible.
- La creación de negocio por vendedor ya asigna al actor como responsable cuando no se selecciona otro; esta corrección protege también registros existentes sin responsable.

### Validación

- Se añadieron pruebas unitarias del API y de la interfaz para los casos de permisos descritos.
- No se ejecutaron pruebas durante esta publicación.

## Pendientes

- Aplicar la migración en producción con el despliegue.
- Siguen sin restricción por rol, fuera del alcance: crear, editar y borrar pipelines y etapas; editar y borrar contactos y empresas.
