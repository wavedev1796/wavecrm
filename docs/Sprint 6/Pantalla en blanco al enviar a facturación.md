# Pantalla en blanco al enviar a facturación (sesión que caduca a mitad de una acción)

**Responsable:** Zaith Manangón · **Estado:** Completo (3/3 criterios) · Bug reportado por el usuario en una prueba E2E manual (2026-12-08)

## Objetivo

En una prueba manual (registrar la venta, ganarla y emitir la factura), al pulsar *Enviar a facturación* la pantalla quedó en blanco en `/dashboard` y el servidor registró `GET /dashboard 200` en bucle; hubo que volver atrás a mano. La factura sí se emitió (`BILLING_SENT` a las 08:41:42).

### Causa

1. El access token dura 15 min (`ACCESS_TTL`). El middleware lo daba por vigente si `/auth/me` respondía 200, aunque le quedaran segundos.
2. La server action de facturación espera a Billing (hasta 20 s) y luego revalida la ficha. Si el token caduca en medio, el API responde 401 y `authenticatedApi` hace `redirect("/login?sesion=expirada")` **dentro de la acción**.
3. Next resuelve ese redirect en el servidor pasando por el middleware: renueva la sesión y rota el refresh token en una respuesta que el navegador nunca recibe, y rebota `/login` → `/dashboard`.
4. El cliente queda con la URL de `/login` y el árbol de `/dashboard` (en Brave: página en blanco con peticiones en bucle). Pasados los 10 s de reutilización del refresh, el refresh que guarda el navegador ya está rotado y la sesión se cierra.

El ticket no trae criterios escritos; salen del reporte y de la causa encontrada.

## Criterios de aceptación

- [x] Ninguna petición entra al CRM con un access token que caduque antes de terminar: el middleware lo renueva antes.
- [x] La renovación anticipada escribe las cookies nuevas en la respuesta y en la propia petición (los Server Components y las acciones usan el token nuevo).
- [x] Prueba unitaria del middleware que falla sin el arreglo.

## Implementación

- `apps/web/middleware.ts`: `expiresSoon()` con `ACCESS_MARGIN_S = 60`. Un token con menos de 60 s de vida va por la rama de renovación (la misma que ya existía para la cookie vencida) en lugar de `/auth/me`. Un token ilegible sigue decidiéndose en `/auth/me`.
- `apps/web/lib/session.ts`: se exporta `secondsUntilExpiry()` (ya calculaba la vida de las cookies) para reutilizarla en el middleware.
- `apps/web/middleware.test.ts`: prueba *un access token a punto de caducar se renueva antes*.

## Decisiones

- **Arreglo en el middleware, no en `authenticatedApi`.** El API guarda un único hash de refresh por usuario y lo rota en cada renovación; renovar dentro del render de un Server Component (donde no se pueden escribir cookies) dejaría al navegador con un refresh revocado y cerraría la sesión. El middleware es el único punto que puede renovar y entregar las cookies nuevas.
- **Margen fijo de 60 s.** Cubre la llamada más larga (Billing, `AbortSignal.timeout(20_000)`) más la revalidación de la ficha. Si alguna petición llega a durar más, se sube la constante.
- No se toca el redirect de `authenticatedApi`: con la renovación anticipada solo se dispara cuando la sesión de verdad terminó (cuenta desactivada o refresh vencido), que es su propósito.

## Validación

### Reproducción

- Con sesión recién iniciada, un negocio nuevo pasó por Contactado → Negociación → Propuesta → Ganado (cotización, aceptación y aprobación de ADMIN) y se envió a facturación por primera vez: la página no saltó; la factura quedó *Devuelta*. Descartó el flujo de facturación como causa.
- Con instrumentación temporal en la acción de reemitir (redirect a `/login?sesion=expirada`, con y sin la cookie de acceso) se reprodujo la URL de `/login` con el contenido de `/dashboard` y, después, la sesión cerrada. La instrumentación se retiró.

### Pruebas

- Web: `middleware.test.ts` falló antes del cambio y pasa después; suite 510/510; `tsc --noEmit` sin errores; `pnpm lint` sin errores (2026-12-08).
- No se repitió en vivo con un token a punto de caducar (exige esperar ~14 min con la sesión abierta); lo cubre la prueba del middleware.

## Pendientes

- Probar en vivo: iniciar sesión, esperar ~14 min en la ficha de un negocio ganado y enviar a facturación.
- Datos de la reproducción en `development`: negocio *BUG blanco facturacion*, COT-000004 (su IVA se corrigió de 1 % a 15 % por SQL tras un error de captura) y la factura 001-001-000000006 en Billing de pruebas.
- Hallazgo aparte, sin tocar: el CRM ofrece *Reemitir* en facturas *Devueltas*, pero Billing responde «Solo se puede emitir una nueva factura si la actual está NO AUTORIZADA».
