# CRM-34 — Reportes exportables

**Responsable:** Zaith Manangón · **Estado:** Completo (5/5 criterios)

## Objetivo

Convertir `/reportes` en tres reportes tabulares filtrables (negocios del periodo, ganados y perdidos, rendimiento por vendedor) con exportación real a CSV y a PDF editorial de Wave, garantizando que lo exportado coincida con lo visible y respete el alcance por rol.

## Criterios de aceptación

- [x] /reportes reemplaza el SectionPlaceholder con los 3 reportes (Negocios, Ganados/Perdidos, Rendimiento por vendedor) y filtros consistentes.
- [x] Exportar CSV y PDF respeta filtros y alcance por rol e incluye filtros aplicados, fecha de generación y zona horaria America/Guayaquil.
- [x] Textos que empiezan con =, +, -, @ se neutralizan en el CSV sin modificar los datos guardados en BD.
- [x] Reportes grandes respetan límite controlado y muestran estado de carga/descarga sin bloquear la interfaz.
- [x] Los totales del archivo CSV y del PDF editorial marca Wave coinciden con la tabla y el PDF no corta filas entre páginas.

## Implementación

### API

- `apps/api/src/modules/analytics/analytics.dto.ts`: `ReportQueryDto` con `from` y `to` obligatorios (`YYYY-MM-DD`), `ownerId` y `status` (`DealStatus`). Con `forbidNonWhitelisted`, cualquier otro parámetro es 400.
- `apps/api/src/modules/analytics/analytics.service.ts`: `report(type, query, user)` arma una tabla común (`title`, `filters`, `generatedAt`, `timezone`, `columns`, `rows`, `totals`) para `negocios`, `cierres` y `vendedores`; `MAX_REPORT_ROWS = 5000`. Reusa `deals()`, `ranged()`, `sums()` y `byOwnerData()` de CRM-32, así los importes son los mismos que el resumen. `deals()` incluye ahora nombre de contacto y empresa. En `by-owner`, el VENDEDOR ve su nombre en lugar de «Mi resumen».
- `apps/api/src/modules/analytics/report-csv.ts`: `reportCsv()` y `csvCell()`: BOM UTF-8, cuatro filas de metadatos (reporte, filtros, generado con zona, filas), cabecera, filas y totales; todas las celdas entre comillas y las de texto que empiezan por `=`, `+`, `-`, `@`, tabulador o retorno de carro llevan apóstrofo.
- `apps/api/src/modules/analytics/analytics.controller.ts`: `GET /analytics/reports/:type` (JSON) y `GET /analytics/reports/:type/export.csv` (`text/csv; charset=utf-8`, `attachment; filename="wave-crm-<tipo>-<desde>-a-<hasta>.csv"`).

### Compartido

- `packages/shared/src/etiquetas.ts` (nuevo) y `index.ts`: `ESTADO_NEGOCIO`, `MOTIVO_CIERRE` y `ESTADO_FACTURA` pasan a `@wave/shared`; `apps/web/content/catalogos.ts` los reexporta.

### Web

- `apps/web/app/(dashboard)/reportes/page.tsx`: pestañas por URL (`?vista=negocios|cierres|vendedores|resumen`), filtros de fecha, vendedor (solo ADMIN) y estado (no aplica a vendedores; en cierres solo Ganado y Perdido), tabla en `<Suspense key>` con esqueleto.
- `apps/web/features/reportes/report-query.ts`: lee y valida los filtros; pantalla, CSV y PDF piden al API la misma consulta.
- `apps/web/features/reportes/report-results.tsx`, `report-table.tsx`, `report-export.tsx`: tabla común (montos en USD, porcentajes y números en es-EC, totales en `tfoot`), aviso de filas y límite, botón CSV con progreso y error, enlace al PDF.
- `apps/web/app/api/reportes/[type]/route.ts`: pasa la sesión al API y reenvía solo `content-type` y `content-disposition` del CSV.
- `apps/web/app/imprimir/reportes/page.tsx` y `apps/web/features/reportes/print-button.tsx`: documento A4 editorial (logo `<img>`, título, generado en hora de Ecuador, filtros, tabla y pie) que abre el diálogo de impresión al cargar la fuente.
- `apps/web/features/analytics/resumen-panel.tsx`: el panel de CRM-32 movido a la pestaña «Resumen» sin cambios de contenido; `analytics-report.tsx` y `report-actions.tsx` pierden el CSV del navegador y conservan «Guardar como PDF».
- `apps/web/app/(dashboard)/dashboard/page.tsx`: «Ver reportes» abre Resumen y «Ver análisis» abre Rendimiento por vendedor.
- `apps/web/content/reportes.ts` (textos) y `apps/web/styles/18-reportes.css` (pestañas, tabla y documento), importado en `app/globals.css`.

## Decisiones

- **El ticket asume `develop` en `f7ca2c9`, con `SectionPlaceholder`.** En `ZaithManangon-Dev` la página ya tenía el panel analítico de CRM-32. Decisión del usuario (2026-12-01): pestañas con los tres reportes y el panel como «Resumen», y su CSV del navegador se quita para que toda exportación pase por el API.
- **PDF como documento imprimible, no generado en el servidor** (decisión del usuario). El repo no tiene librería de PDF y Chromium headless sumaba ~170 MB al API. `/imprimir/reportes` aplica las reglas editoriales del ticket (A4 vertical, Plus Jakarta Sans, `#2F6F8F` / `#1F1F1F` / `#FAF9F5`, sin bordes verticales, `tabular-nums`, `thead { display: table-header-group }`, `break-inside: avoid` en filas y totales) y el navegador lo guarda como PDF.
- **Etiquetas en `@wave/shared`** (decisión del usuario). La regla era «solo códigos en shared»; estas tres etiquetas pasan porque el CSV del API debe escribir lo mismo que la pantalla. El resto sigue en `content/catalogos.ts`.
- **Una tabla, tres salidas.** El API devuelve filas ya resueltas (etiquetas, fechas de Ecuador, importes en texto con dos decimales) y sus totales; la pantalla y el PDF solo formatean, y el CSV serializa esas mismas filas. Así los totales no se recalculan en ningún cliente.
- **Límite de 5.000 filas: se rechaza, no se trunca.** Truncar haría que el archivo no cuadre con los totales. El API responde 400 con el número de filas y cómo acotar; la pantalla muestra ese mensaje en lugar de la tabla y no ofrece exportar.
- **Periodo por cierre o por creación**, como CRM-32: abiertos por `createdAt`, ganados, perdidos y rechazados por `closedAt` (o `updatedAt`). «Fecha de cierre» queda vacía en los abiertos.
- **Facturación de un negocio:** si alguna cotización tiene `BillingHandoff AUTHORIZED` se muestra «Autorizada»; si no, el estado de la primera entrega; sin entregas, «Sin factura».
- **Rendimiento por vendedor ignora el filtro de estado** (ya separa abiertos, ganados y perdidos). La meta mensual y el % de cumplimiento solo existen si el periodo cae en un mismo mes (regla de CRM-35). Lista solo usuarios `VENDEDOR` activos, como `by-owner` de CRM-32: los negocios de un ADMIN aparecen en Negocios y en Ganados y perdidos, pero no en esta tabla.
- **Totales:** la etiqueta ocupa las columnas vacías que la siguen (`colSpan`) para no apretarse en la primera columna del A4. Las etiquetas cuentan en singular o plural («1 cierre», «2 negocios»).
- **Reportes sin caché:** la fecha de generación es parte del reporte.
- **CSV descargado con `fetch`** y no con un enlace: permite mostrar «Generando CSV…», el motivo de un rechazo (403, límite) y no deja la página bloqueada.
- **Coordinación con CRM-32 y CRM-35 (Eduardo Garcia).** Cambios en su módulo `analytics`: `deals()` incluye contacto y empresa, `by-owner` devuelve el nombre del vendedor y la prueba de pronóstico usa la fecha actual (fallaba al cambiar de mes). Pendiente de OK de Eduardo: no hubo una autorización expresa para estos cambios.

## Validación

- `apps/api/test/unitarias/analytics/reports.test.cjs` (nuevo, 5 pruebas): neutralización de `=SUM(A1:A2)`, `+`, `-`, `@`, `\t`, `\r`; BOM y metadatos; filas, facturación y totales reconciliados (170.00 + 15.00 IVA = 185.00); filtro de estado; motivo de pérdida; VENDEDOR con su única fila y 403 al pedir otro `ownerId`; 404 de tipo desconocido; 400 al superar 5.000 filas.
- `apps/api/test/integracion/analytics.http.test.cjs` contra `pruebas`: 3/3, con el caso nuevo de CRM-34 (CSV real con BOM, `"'=SUM(A1:A2)"`, zona y cabeceras; el título en BD sigue siendo `=SUM(A1:A2)`; 403 al manipular `ownerId`; otro vendedor recibe 0 filas). `api.cjs` expone `base` para leer el CSV sin parsearlo como JSON.
- API unitarias: 345/345.
- Web: `app/(dashboard)/reportes/page.test.tsx` (3), `features/reportes/report-results.test.tsx` (2), `report-export.test.tsx` (2), `app/api/reportes/[type]/route.test.ts` (3) y `paginas.test.tsx` ajustada a `ResumenPanel`. Última suite web completa: 474/477; las 3 fallas son de `features/pipeline/actions.test.ts`, que este ticket no toca, pero no se corrieron sin estos cambios (`@wave/shared` sí cambió). Tras los últimos ajustes se repitieron solo 68 pruebas de las áreas afectadas.
- `pnpm lint` sin errores. Build web de producción completo con `NEXT_BUILD_DIR=.next-crm34` (el `next dev` del usuario estaba levantado); `/reportes`, `/imprimir/reportes` y `/api/reportes/[type]` compilan. Se revirtieron los cambios que ese build deja en `tsconfig.json` y `next-env.d.ts`.

### Verificación en el navegador (2026-12-02, ADMIN, noviembre 2026)

- Negocios: 2 filas, totales $2.120,00 + $318,00 IVA = $2.438,00; facturación «Devuelta» y «Sin factura»; el abierto sin fecha de cierre.
- Ganados y perdidos: el filtro de estado ofrece solo Todos, Ganado y Perdido; Ganados $2.100,00 + Perdidos $0,00 = Total $2.100,00 / $2.415,00.
- CSV por `/api/reportes/cierres`: bytes `EF BB BF`, `text/csv; charset=utf-8`, `wave-crm-cierres-2026-11-01-a-2026-11-30.csv`, metadatos con `America/Guayaquil` y los mismos totales que la tabla.
- PDF (`/imprimir/reportes`): en Negocios, mismo contenido y totales que la pantalla. Se revisó la página en un iframe, con documentos de una y dos filas; no se generó un PDF de varias páginas. Estilos calculados: Plus Jakarta Sans, cabeceras en `#2F6F8F`, `thead` como `table-header-group`, `tfoot` como `table-row-group`, `break-inside: avoid` en filas, números tabulares y logo cargado. Al abrir lanza el diálogo de impresión.
- Esqueleto de carga visto al cargar la página (no al cambiar de pestaña: el clic de prueba no cambió la URL en 2 s y no se investigó). Con datos, sin scroll horizontal de página a 1366 px; a 375 px, solo revisado a la vista.
- Sin probar: abrir el CSV en Excel, el clic real en «Exportar CSV» y un VENDEDOR en el navegador (su 403 está cubierto en integración).

### Cómo probarlo a mano

1. `/reportes` como ADMIN: elegir vendedor y estado, aplicar, exportar CSV y PDF; comparar totales.
2. Renombrar un negocio a `=SUM(A1:A2)`, exportar el CSV y abrirlo en Excel: la celda muestra el texto, no un número.
3. Como VENDEDOR, abrir `/reportes?ownerId=<id de otro vendedor>`: la tabla muestra «Solo puedes consultar tus propios negocios.» y `/api/reportes/negocios?...&ownerId=<otro>` responde 403.
4. En el diálogo de impresión, «Guardar como PDF» con un reporte de varias páginas: la cabecera se repite y ninguna fila queda partida.

## Correcciones y pruebas pendientes (2026-12-02)

### Implementación

- `apps/api/src/modules/analytics/analytics.service.ts`: el tipo se valida con `Object.hasOwn` (antes `toString` pasaba el filtro); `reportWhere()` lleva periodo y estados a la base y `dealTable` cuenta antes de cargar, así un reporte de más de 5.000 filas se rechaza sin llegar a memoria; con filtro de estado se omite la tasa de cierre.
- `apps/api/src/modules/analytics/report-csv.ts`: separador `;` en lugar de `,`.
- `apps/web/styles/18-reportes.css`: se quita el `@page` propio. Era global y cambiaba el margen del PDF de cotizaciones; vale el de `15-cotizacion.css` (A4 vertical, 14 mm).
- `test/e2e/reportes.spec.ts` (nuevo): 120 negocios en `pruebas`, descarga del CSV, documento imprimible, alcance del VENDEDOR y pestañas.

### Decisiones

- **`;` con BOM**, como la plantilla de importación del Sprint 2. Con `,`, Excel (separador de lista `;`) abría todo en una columna. La línea `sep=,` se descartó: rompe las tildes. Los importes llevan punto decimal; en un Excel con coma decimal no se probó.
- **El límite no cubre Rendimiento por vendedor:** sus filas son vendedores. Sus negocios se acotan por periodo en la base.

### Validación

- Unitarias del API 348/348; integración `analytics.http.test.cjs` 3/3 contra `pruebas`. Los defectos del API se corrigieron con prueba previa en rojo.
- e2e `reportes.spec.ts` 3/3 contra `pruebas`, con build de producción en los puertos 3100/4100 (no en 3000/4000); sin datos sobrantes. Cubre el clic en «Exportar CSV», el VENDEDOR en el navegador (403 en pantalla, CSV y PDF) y el cambio de pestaña sin desborde a 1366 y 375 px.
- PDF real de 120 filas: 9 páginas A4 vertical, cabecera en todas, ninguna fila partida ni repetida, totales solo al final y `$7.260,00` igual que en pantalla y CSV.
- CSV descargado abierto en Excel: 8 columnas, total numérico 7260, tildes correctas, ninguna fórmula y `'=SUM(A1:A2)` como texto.
- Suite web 495/498: las 3 fallas de `features/pipeline/actions.test.ts` son de `c239860`, que hizo obligatorio el canal sin actualizar esa prueba; una copia temporal con canal pasa 44/44.
- Lint de los archivos de CRM-34 y del API sin errores; `tsc` web sin errores. El `pnpm lint` completo falla por `features/dashboard/dashboard-query.ts` (CRM-33, en curso en otra sesión).

## Pendientes

- OK de Eduardo a los cambios en `analytics` (ver _Decisiones_) y aviso del cambio en `@wave/shared`.
- `features/pipeline/actions.test.ts`: agregar el canal al formulario de la prueba; es del pipeline y necesita OK.
- Al cambiar de pestaña, el aviso de carga tarda en aparecer (1,8 s medidos en `next dev`) porque la página espera la sesión y la lista de vendedores antes de pintar.
