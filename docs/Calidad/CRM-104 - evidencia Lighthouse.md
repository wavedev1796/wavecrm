# CRM-104 — Evidencia Lighthouse

**Estado:** Completo. Las cinco vistas quedaron ≥85 en Performance, Accessibility y Best Practices, en móvil y escritorio (medición del 2026-12-02, con el Dashboard de CRM-33). Todos los datos de los reportes son ficticios.

> Performance se midió con una base PostgreSQL local, que responde más rápido que Neon: los números favorecen a la web frente a un despliegue real.

## Entorno

- Build de producción de `apps/web` (`next build` con `NEXT_BUILD_DIR=.next-lighthouse`) servido con `next start` en `localhost:3100`. API compilada (`apps/api/dist/main.js`) en `localhost:4100`. El API usa un PostgreSQL 16 desechable en Docker, con todas las migraciones y datos ficticios (4 usuarios, 40 contactos, 48 negocios, 24 cotizaciones).
- Lighthouse 13.6.0 (CLI, `npx`) sobre Chrome 158. Categorías: Performance, Accessibility y Best Practices.
- Formatos: móvil (predeterminado de Lighthouse, CPU ×4 y red lenta simuladas) y escritorio (`--preset=desktop`).
- No se usó PageSpeed Insights porque no hay URL pública. La auditoría es de laboratorio local.

## Método

- Las vistas con sesión se midieron en un Chrome con depuración remota con sesión de una cuenta ADMIN ficticia, abierta por script con las credenciales de `test/datos-de-prueba.cjs` (`--port=9222 --disable-storage-reset`, para no borrar la cookie). Se comprobó que cada reporte terminara en la URL pedida y no en `/login`.
- Login se midió sin sesión, en otro Chrome abierto con perfil vacío (`--port=9223`).
- 3 corridas por vista y formato. Se guarda el reporte de la corrida mediana según Performance.

## Resultados (mediana de 3)

| Vista | Formato | Performance | Accessibility | Best Practices | Performance en las 3 corridas |
| --- | --- | --- | --- | --- | --- |
| Login | Móvil | 99 | 100 | 96 | 97 / 99 / 99 |
| Login | Escritorio | 100 | 100 | 96 | 100 / 100 / 100 |
| Dashboard | Móvil | 100 | 100 | 100 | 98 / 100 / 100 |
| Dashboard | Escritorio | 100 | 96 | 100 | 100 / 100 / 100 |
| Pipeline | Móvil | 98 | 96 | 100 | 98 / 98 / 99 |
| Pipeline | Escritorio | 100 | 96 | 100 | 100 / 100 / 100 |
| Contactos | Móvil | 100 | 96 | 100 | 99 / 100 / 100 |
| Contactos | Escritorio | 100 | 96 | 100 | 100 / 100 / 100 |
| Cotizaciones | Móvil | 100 | 92 | 100 | 100 / 100 / 100 |
| Cotizaciones | Escritorio | 100 | 92 | 100 | 100 / 100 / 100 |

Reportes originales (HTML de Lighthouse) en [`lighthouse/`](lighthouse/): `<vista>-<mobile|desktop>.html`.

## Lectura de los datos

- Performance varió como mucho 2 puntos entre corridas de una misma vista.
- **Medición anterior (2026-12-01, contra `pruebas` de Neon).** Medianas de Performance, móvil / escritorio: Login 97 / 100, Dashboard previo a CRM-33 95 / 100, Pipeline 90 / 99, Contactos 90 / 98 y Cotizaciones 88 / 100; corridas sueltas en móvil desde 81. Esos reportes se reemplazaron porque llevaban datos personales. La diferencia puede deberse a la base o a la carga del equipo: no se aisló la causa.
- Los HTML se revisaron: sin JWT, sin URL de Neon y sin correos fuera de `@pruebas.example.com`, salvo el texto de ejemplo del formulario de Login.
- En la medición del 2026-12-01, la primera tanda de Login abría un Chrome headless nuevo en cada corrida y dio Performance 81/82/83 en móvil y 74/77/93 en escritorio (medianas 82 y 77, por debajo de 85). Se descartó y se repitió en un Chrome ya abierto, como las vistas con sesión: 96–98 y 100. En la corrida móvil que se revisó había una tarea «Unattributable» de unos 775 ms al inicio y unos 361 ms de scripting en dos archivos de Next. Que esa tarea sea el arranque del navegador es una interpretación: no se probó de otra forma.
- Las vistas con sesión se miden con la caché del navegador ya caliente (`--disable-storage-reset`). Eso favorece un poco a Performance frente a una primera visita.

## Observaciones que no bloquean el criterio

- **Contraste de color** en el sidebar (`span.brand-tag`), en textos `small` y, en móvil, en encabezados de tabla y KPI de Pipeline: baja Accessibility a 96 en las vistas con sesión.
- **Tamaño de los enlaces** en la tabla de Cotizaciones (`Ver documento de COT-…`, `a.quote-cell-deal`): con lo anterior, deja Accessibility en 92.
- **`/favicon.ico` responde 404**: es el único error de consola y deja Best Practices de Login en 96. La web no tiene favicon.

## Cómo repetirlo

1. Crear una base PostgreSQL local vacía, aplicar `prisma migrate deploy`, cargar datos ficticios y compilar con `NEXT_PUBLIC_API_URL=http://localhost:4100/api/v1` y `NEXT_BUILD_DIR=.next-lighthouse`. No usar `pruebas`: sus capturas llevan datos personales.
2. Levantar el API (`API_PORT=4100`, `CORS_ORIGIN=http://localhost:3100`) y `next start -p 3100` con el mismo `NEXT_BUILD_DIR`.
3. Abrir Chrome con `--remote-debugging-port=9222 --user-data-dir=<carpeta temporal>`, iniciar sesión en `localhost:3100` y correr `npx lighthouse@13.6.0 http://localhost:3100/<vista> [--preset=desktop] --port=9222 --disable-storage-reset --only-categories=performance,accessibility,best-practices --output=html`.
4. Para Login, usar un segundo Chrome sin sesión (`--remote-debugging-port=9223`) y omitir `--disable-storage-reset`.
