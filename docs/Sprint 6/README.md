# Sprint 6 — Métricas, reportes y pronóstico

## Objetivo

Entregar métricas comerciales conciliables con los negocios y cotizaciones guardados, con cortes de fecha en hora de Ecuador; permitir metas mensuales auditadas y mostrar el forecast abierto separado de lo ganado.

Los PDF recibidos contienen diagramas de flujo y casos planificados. El alcance implementado se registra en los tickets de abajo; el contenido de los PDF no se interpreta como una instrucción para modificar el repositorio fuera de esos tickets.

## Tickets

| CRM    | Ticket                                                     | Responsable    | Estado                   |
| ------ | ---------------------------------------------------------- | -------------- | ------------------------ |
| CRM-32 | [Métricas y agregaciones](32 - Métricas y agregaciones.md) | Eduardo Garcia | Completo (5/5 criterios) |
| CRM-33 | [Dashboard principal](33 - Dashboard principal.md) | Zaith Manangón | Completo (5/5 criterios) |
| CRM-34 | [Reportes exportables](34 - Reportes exportables.md)       | Zaith Manangón | Completo (5/5 criterios) |
| CRM-35 | [Metas y pronóstico](35 - Metas y pronóstico.md)           | Eduardo Garcia | Completo (5/5 criterios) |
| CRM-104 | [Rendimiento, caché y validación Lighthouse](104 - Rendimiento, caché y validación Lighthouse.md) | Eduardo Garcia | Completo (5/5 criterios) |
| CRM-105 | [Permisos estrictos por rol y aprobación de cierre](105 - Permisos estrictos por rol y aprobación de cierre.md) | Zaith Manangón | Completo (5/5 criterios) |
| CRM-106 | [Canal de contacto, campos del negocio y monto estimado](106 - Canal de contacto, campos del negocio y monto estimado.md) | Eduardo Garcia | Completo (5/5 criterios) |
| CRM-98 | [Reemisión lee la factura nueva de Billing](98 - Reemisión lee la factura nueva de Billing.md) | Zaith Manangón | Completo (3/3 criterios) |
| CRM-101 | [Comprador de Billing en factura.comprador](101 - Comprador de Billing en factura.comprador.md) | Zaith Manangón | Completo (2/2 criterios) |
| Bug | [Pantalla en blanco al enviar a facturación](Pantalla en blanco al enviar a facturación.md) | Zaith Manangón | Completo (3/3 criterios) |

## Validación

- API: suite unitaria aprobada con 340/340 pruebas, incluidas caché aislada por actor e interacción CRM-106.
- API y web: lint sin errores; TypeScript de web aprobado. Next pudo compilar el build de producción con `NEXT_BUILD_DIR=.next-crm104`; el directorio `.next` predeterminado devolvió `EPERM` al crear subdirectorios.
- Web: pruebas focalizadas de Sprint 6/CRM-106, 25/25.
- Prisma: esquema validado y cliente generado.
- Lighthouse (2026-12-02, datos ficticios y PostgreSQL local): las cinco vistas quedan ≥85 en las tres categorías, en móvil y escritorio (mediana de 3 corridas). Ver `docs/Calidad/CRM-104 - evidencia Lighthouse.md`.
- Integración HTTP (2026-12-01) contra `pruebas`: `analytics.http.test.cjs` 2/2 y `pipeline.http.test.cjs` 13/13, incluida la prueba nueva de CRM-106.
- Migraciones `20261130120000_sales_goals` y `20261130130000_deal_enrichment_and_analytics_indexes` aplicadas en `pruebas` y `development` (2026-12-01).
- CRM-105 (2026-12-02): API 364/364, web 509/509, integración 74/74 contra `pruebas` y E2E `pipeline.spec.ts` 6/6 (2026-12-03). Migración `20261202150000_quote_win_approval` en `pruebas` (2026-12-02) y `development` (2026-12-03).
- Correcciones posteriores (2026-12-09): registro de abonos con permisos coherentes en CRM-105, eliminación del progreso fijo de la meta en CRM-35 y estandarización visual en CRM-33/35. El detalle está en los documentos de cada ticket.
- No se crea el Reporte del Sprint 6 todavía: ese documento se agrega al cierre del sprint conforme al proceso de documentación.
