# CRM-104 — Evidencia Lighthouse

**Estado:** Pendiente de auditoría válida

No se asignan puntajes sintéticos. El build de producción de Next compila, pero en esta sesión no se dispone de Lighthouse CLI ni de una URL pública que PageSpeed Insights pueda alcanzar. Login es medible localmente; Dashboard, Pipeline, Contactos/Empresas y Cotizaciones requieren iniciar sesión contra una API y una base de prueba accesibles.

## Procedimiento al contar con el entorno

1. Desplegar el build de producción y cargar datos de prueba sin PII.
2. Autenticar una cuenta de prueba en el navegador de auditoría.
3. Ejecutar Lighthouse en las cinco vistas: Login, Dashboard, Pipeline, Contactos/Empresas y Cotizaciones.
4. Guardar los reportes HTML o PDF originales en esta carpeta, con Performance, Accessibility y Best Practices visibles.
5. Registrar URL/entorno, fecha, modo de auditoría y resultados; repetir optimizaciones hasta obtener ≥85 en cada categoría.
