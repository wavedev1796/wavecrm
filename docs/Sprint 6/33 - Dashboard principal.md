# CRM-33 — Dashboard principal

**Responsable:** Zaith Manangón · **Estado:** Completo (5/5 criterios; quedan decisiones abiertas en _Pendientes_)

## Objetivo

Que `/dashboard` sea la vista de inicio del CRM: indicadores reales del periodo, embudo comercial y pendientes accionables de la persona, con la misma piel que el resto de pantallas.

## Criterios de aceptación

- [x] /dashboard muestra indicadores reales del periodo y alcance del usuario (y / redirige a /dashboard).
- [x] Filtros de fecha y vendedor (solo ADMIN) sincronizan KPIs, embudo, motivos de pérdida y pronóstico con los mismos datos.
- [x] Cada KPI permite navegar al detalle que explica la cifra; incluye pendientes accionables de actividades.
- [x] Se distingue estado vacío de estado de error con opción de reintentar, y la tarjeta del sidebar ya no tiene datos quemados.
- [x] Gráficos accesibles por teclado/lector de pantalla y vista 100 % usable en móvil.

## Implementación

- `apps/web/app/(dashboard)/dashboard/page.tsx` y `loading.tsx`: filtros en la URL (`periodo`, `from`, `to`, `ownerId`) y paneles en `<Suspense key>` con esqueleto. Reemplaza la pantalla de CRM-35.
- `apps/web/features/dashboard/dashboard-query.ts`: periodos en hora de Ecuador, pronóstico, avance de la meta y pendientes accionables.
- `apps/web/features/dashboard/dashboard-panels.tsx`: cuatro KPI, embudo, meta y pronóstico, pendientes y motivos de pérdida. Cada bloque carga y falla por separado.
- `apps/web/features/dashboard/retry-alert.tsx` y `dashboard-skeleton.tsx`: error con _Reintentar_ y esqueleto con las clases reales.
- `apps/web/content/dashboard.ts` (textos) y `apps/web/styles/19-dashboard.css`, importado en `app/globals.css`.
- `apps/web/styles/17-analytics.css`: fuera las reglas que solo usaba el Dashboard anterior; `--text-muted`, que no existe, pasa a `--wave-muted-strong`.
- `apps/web/app/page.tsx`: `/` redirige a `/dashboard`.
- `apps/web/components/layout/app-shell.tsx` y `content/navegacion.ts`: textos de «Meta del mes» al diccionario y pronóstico rotulado «de todo el pipeline».

## Decisiones

- **Pronóstico calculado desde el embudo** (subtotal × probabilidad de cada etapa). `GET /analytics/forecast` ignora las fechas; con él, el pronóstico no usaría los mismos datos que los demás bloques. El del sidebar sí es de todo el pipeline y lo dice.
- **Pipeline abierto y embudo cuentan los negocios abiertos creados en el periodo**, la regla de CRM-32. A principio de mes el embudo puede salir vacío aunque haya negocios abiertos: el vacío lo explica y ofrece los últimos 90 días.
- **La meta es del mes de la fecha final** y del mes completo, aunque el periodo sea otro; el título dice el mes. Solo suma a vendedores activos (regla de CRM-35), así que lo ganado por un ADMIN aparece en _Ganado_ y no en la meta.
- **Enlaces a `/reportes`**, que acepta los mismos filtros y concilia con la cifra. El embudo va a `/pipeline`, como pide el ticket; el tablero no filtra por fecha ni vendedor.
- **Los filtros no son de JavaScript:** los periodos son enlaces y vendedor y fechas un formulario GET. Un rango invertido avisa una sola vez; una fecha que no existe vuelve al mes en curso.
- **Barras de un solo tono** (azul en embudo y meta, ámbar en pérdidas, verde al cumplir la meta) con el valor siempre en texto: no dependen del color ni del puntero. Son listas HTML, sin librería de gráficos.
- **Skills:** UI UX Pro Max, Impeccable (`polish`, `operate`, `craft-floor`) y dataviz.
- **Coordinación con CRM-35 (Eduardo Garcia).** Cambian su pantalla de Dashboard, `17-analytics.css` y la tarjeta del sidebar. El avance por vendedor se conserva dentro de _Meta_ cuando hay más de un vendedor. Falta su OK.

## Validación

- `features/dashboard/dashboard-query.test.ts` y `app/(dashboard)/dashboard/page.test.tsx`: periodos, cambio de año, filtros por rol, enlaces, vacíos, error con reintento, caída de red y límite de pendientes.
- `pnpm --filter @wave/web lint` y `tsc --noEmit`: sin errores.
- Suite web completa: 494/498. Las 3 de `features/pipeline/actions.test.ts` ya figuran en CRM-34; `invite-user-form.test.tsx` falló en la suite y pasó al repetirla sola.
- Navegador, ADMIN, base `development` (solo lectura): `/` abre `/dashboard`; _Este mes_, _Mes anterior_, _Últimos 90 días_ y vendedor recalculan y quedan en la URL; _Pipeline abierto_ ($20,00) coincide con el total del reporte enlazado; recorrido con Tab y foco visible; a 375 px, sin scroll horizontal y con controles de 44 px o más; sin errores de consola en carga limpia.
- El embudo de varias etapas, la meta con avance, el avance por vendedor y las pérdidas se vieron con filas de ejemplo inyectadas en la página, porque `development` casi no tiene datos.
- Sin probar: sesión de VENDEDOR en el navegador (cubierta en pruebas), lector de pantalla real y e2e.

## Destino tras login y sidebar (2026-12-02)

### Implementación

- `apps/web/features/auth/actions.ts` y `apps/web/middleware.ts`: login exitoso y sesión activa o renovada al visitar `/login` dirigen a `/dashboard`.
- `apps/web/middleware.test.ts`: comprueba los dos casos de sesión en `/login`.
- `apps/web/styles/03-shell.css`: la sidebar permite desplazamiento vertical cuando su contenido excede la altura disponible.
- `test/e2e/acceso.spec.ts`, `activities.spec.ts`, `contactos.spec.ts`, `empresas.spec.ts`, `limite.spec.ts`, `pipeline.spec.ts`, `reportes.spec.ts` y `usuarios.spec.ts`: actualizadas las 24 comprobaciones del destino post-login; se conserva `/pipeline` para el rechazo de acceso de VENDEDOR a `/usuarios`.
- `test/e2e/acceso.spec.ts`: prueba adicional de logout en una ventana de poca altura.

### Decisiones

- `/dashboard` es el destino común tras autenticarse, incluso si la sesión ya existía o se renovó al entrar a `/login`; las rutas privadas y el flujo de permisos no cambian.
- La sidebar completa se desplaza si no cabe en el viewport. Así el perfil y cerrar sesión siguen alcanzables sin rediseñar ni ocultar navegación, y no hacen falta tokens nuevos.

### Validación

- Pruebas web dirigidas: 3 archivos, 12 pruebas aprobadas.
- `apps/web/features/auth/actions.test.ts` actualizado al nuevo destino. Suite web antes del commit: 495/498; las 3 restantes son las de `features/pipeline/actions.test.ts`. API 348/348, lint y `pnpm build` aprobados.
- ESLint dirigido a `features/auth/actions.ts`, `middleware.ts` y `middleware.test.ts`: aprobado. TypeScript web (`tsc --noEmit`): aprobado.
- ESLint web completo aprobado al excluir `.next-lighthouse/**`; sin esa exclusión, los artefactos locales preexistentes reportan 8199 hallazgos (1146 errores y 7053 avisos).
- Playwright descubre 33 pruebas en 8 archivos. E2E no ejecutadas: Playwright no pudo iniciar la API porque el puerto 4000 ya está ocupado; no se reutilizó para evitar mezclar la base de desarrollo con los datos que las pruebas crean y borran.

## Ajustes visuales tras Lighthouse (2026-12-02)

### Implementación

- `apps/web/styles/03-shell.css`: la columna del nombre en `.profile-card` usa `minmax(0, 1fr)`; el nombre largo se recorta y el botón de cerrar sesión ya no se sale de la sidebar.
- `apps/web/styles/17-analytics.css`: avance y pronóstico de «Meta del mes» van en líneas separadas.
- `apps/web/features/dashboard/dashboard-panels.tsx` y `apps/web/styles/19-dashboard.css`: la nota del pronóstico pasa dentro del grupo de su `dl`.

### Decisiones

- Sin tokens ni textos nuevos.

### Validación

- Navegador a 1400 × 844 y 1400 × 560: sin barra horizontal en la sidebar y botón de cerrar sesión dentro de ella.
- Lighthouse de `/dashboard`: Accessibility 100 móvil y 96 escritorio (antes 96 y 93), Performance 100 en ambos.
- Lint y `tsc --noEmit` sin errores; 40/40 pruebas de dashboard, shell, portada y middleware; build de producción aislado aprobado.

## Estandarización visual de Dashboard, metas y Configuración (2026-12-09)

### Implementación

- `apps/web/styles/13-dialogos-y-ajustes.css`, `17-analytics.css` y `19-dashboard.css`: se sustituyen colores aislados por tokens Wave y se unifican jerarquías tipográficas, bordes, fondos y sombras en Configuración, metas y Dashboard.
- `apps/web/features/dashboard/dashboard-panels.tsx`: los KPI de tasa de cierre y facturado usan el tono azul estándar en lugar de violet/teal.
- La configuración visual de metas pertenece a CRM-35; el Dashboard, a CRM-33.

### Decisiones

- Se mantiene la paleta definida en `docs/design/TOKENS.md`; el color de estado de «Ganado este mes» conserva el token semántico de éxito.

### Validación

- Revisión de diff: los estilos modificados usan tokens compartidos para la paleta y las sombras, sin valores de color dispersos en los componentes indicados.
- No se ejecutaron pruebas durante esta publicación.

## Pendientes

- Confirmar si _Pipeline abierto_ debe limitarse a los negocios creados en el periodo (ver _Decisiones_).
- OK de Eduardo a los cambios de CRM-35.
