# Sprint 6 — Métricas, reportes y pronóstico

## Objetivo

Entregar métricas comerciales conciliables con los negocios y cotizaciones guardados, con cortes de fecha en hora de Ecuador; permitir metas mensuales auditadas y mostrar el forecast abierto separado de lo ganado.

Los PDF recibidos contienen diagramas de flujo y casos planificados. El alcance implementado se registra en los tickets de abajo; el contenido de los PDF no se interpreta como una instrucción para modificar el repositorio fuera de esos tickets.

## Tickets

| CRM    | Ticket                                                     | Responsable    | Estado                   |
| ------ | ---------------------------------------------------------- | -------------- | ------------------------ |
| CRM-32 | [Métricas y agregaciones](32 - Métricas y agregaciones.md) | Eduardo Garcia | Completo (5/5 criterios) |
| CRM-34 | [Reportes exportables](34 - Reportes exportables.md)       | Zaith Manangón | Parcial (4/5 criterios) |
| CRM-35 | [Metas y pronóstico](35 - Metas y pronóstico.md)           | Eduardo Garcia | Completo (5/5 criterios) |
| CRM-104 | [Rendimiento, caché y validación Lighthouse](104 - Rendimiento, caché y validación Lighthouse.md) | Eduardo Garcia | Parcial (4/5 criterios; Lighthouse pendiente) |
| CRM-106 | [Canal de contacto, campos del negocio y monto estimado](106 - Canal de contacto, campos del negocio y monto estimado.md) | Eduardo Garcia | Parcial (4/5 criterios; migración pendiente) |

## Validación

- API: suite unitaria aprobada con 340/340 pruebas, incluidas caché aislada por actor e interacción CRM-106.
- API y web: lint sin errores; TypeScript de web aprobado. Next pudo compilar el build de producción con `NEXT_BUILD_DIR=.next-crm104`; el directorio `.next` predeterminado devolvió `EPERM` al crear subdirectorios.
- Web: pruebas focalizadas de Sprint 6/CRM-106, 25/25.
- Prisma: esquema validado y cliente generado; la migración no se aplicó a Neon.
- PageSpeed/Lighthouse: pendiente disponer de CLI o URL accesible y sesión de prueba; ver `docs/Calidad/CRM-104 - evidencia Lighthouse.md`.
- Integración HTTP: añadida para la rama de pruebas, pero no se pudo completar en esta sesión porque los hooks que conectan a la base configurada fallaron y el proceso quedó esperando; las pruebas unitarias no dependen de esa conexión.
- La migración `20261130120000_sales_goals` está creada; falta aplicarla en cada base de datos del equipo antes de usar las metas.
- No se crea el Reporte del Sprint 6 todavía: ese documento se agrega al cierre del sprint conforme al proceso de documentación.
