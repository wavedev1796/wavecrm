# SonarQube y estrategia de pruebas

## Qué hace cada herramienta

SonarQube realiza análisis estático: detecta bugs probables, vulnerabilidades, security hotspots, duplicación, complejidad y mantenibilidad. No ejecuta los casos de prueba. WaveCRM genera primero cobertura LCOV con c8; el scanner envía después el código y esos reportes a SonarQube.

## Iniciar SonarQube local

El servicio usa la imagen Community oficial y el perfil quality, por lo que el comando normal de Docker Compose no arranca el contenedor de aproximadamente 1 GB.

    docker compose --profile quality up -d sonarqube
    docker compose --profile quality logs -f sonarqube

Cuando el log indique que está operativo, abrir http://localhost:9000. En el primer inicio:

1. Entrar con admin / admin.
2. Cambiar la contraseña obligatoria.
3. Crear un proyecto local con clave wavecrm, o permitir que el primer análisis lo aprovisione.
4. En My Account → Security, generar un token de análisis.

El token nunca se guarda en Git ni en .env. En una terminal de PowerShell:

    $env:SONAR_TOKEN="squ_token_generado_en_sonarqube"
    npm.cmd run sonar:scan
    Remove-Item Env:SONAR_TOKEN

El script ejecuta las pruebas con cobertura y luego el scanner contra http://localhost:9000. Para detener el servidor conservando datos:

    docker compose --profile quality stop sonarqube

Para eliminar también los datos se deben borrar explícitamente los tres volúmenes wavecrm_sonarqube_*; no forma parte del flujo normal.

## Comandos de calidad

| Comando                   | Propósito                                                                              |
| ------------------------- | -------------------------------------------------------------------------------------- |
| npm.cmd run lint             | ESLint y comprobación TypeScript del paquete de base de datos                          |
| npm.cmd run test             | Unitarias del API (node:test) y de la web (Vitest). Sin red: es lo que corre CI         |
| npm.cmd run test:integration | API real por HTTP contra la rama `pruebas` de Neon (requiere `.env.test.local`)         |
| npm.cmd run test:e2e         | Flujos de navegador con Playwright (apaga `npm run dev` antes)                             |
| npm.cmd run test:coverage    | Unitarias + integración con LCOV en coverage/api y coverage/web                         |
| npm.cmd run build            | Generación Prisma y compilación de API y web                                            |
| npm.cmd run test:quality     | Lint, pruebas y build completo                                                          |
| npm.cmd run sonar:scan       | Cobertura más análisis en SonarQube, esperando el resultado del Quality Gate            |

## Mapa de pruebas del proyecto

| Área                    | Tipo actual                  | Qué verifica                                                                                                                    |
| ----------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Usuarios e invitaciones | Unitarias + integración      | búsqueda, paginación, creación, token, activación, edición, roles, desactivar/reactivar y protecciones del último administrador |
| Correo SMTP             | Unitarias                    | construcción del transporte, autenticación, contenido seguro y errores de configuración                                         |
| Validaciones de entrada | Unitarias (API y web)        | 51 casos compartidos de correo, nombre, contraseñas y rol desde `test/casos-de-validacion.json`                                 |
| Auth y sesión           | Unitarias + integración      | login, cuenta desactivada, tiempo constante, límite por correo, rotación y revocación, guards de token/roles                    |
| Prisma                  | Validación/build             | schema válido, cliente generado y migraciones compilables                                                                       |
| API HTTP                | Integración contra Neon      | status HTTP, DTOs, guards, throttling, filtro de errores y restricciones reales (rama `pruebas`)                                |
| React/Next              | Vitest + Testing Library     | formularios, páginas, server actions, middleware y componentes de `components/ui`                                               |
| Navegador               | E2E con Playwright           | login, invitación, activación, administración y el flujo de la cuenta desactivada                                               |
| SonarQube               | Análisis estático            | bugs, vulnerabilidades, hotspots, duplicación, mantenibilidad y cobertura importada                                             |

El detalle prueba por prueba, con el paso a paso para ejecutarlas, está en [Pruebas del Sprint 1](Pruebas%20del%20Sprint%201.md) y [Pruebas del Sprint 2](Pruebas%20del%20Sprint%202.md).

Los dominios que aún no existen (empresas, contactos, negocios, cotizaciones, actividades, etc.) no tienen módulo en el API: se crean con sus pruebas cuando se implementan.

## Dónde vive cada prueba

| Ruta | Qué contiene |
| --- | --- |
| `apps/api/test/unitarias/<módulo>/` | `node:test` sin red, espejo de `src/modules/` y `src/common/` (`app.setup.test.cjs` en la raíz, como `src/app.setup.ts`). `prisma-falso.cjs` es el Prisma en memoria de contactos y empresas |
| `apps/api/test/integracion/` | API real por HTTP contra la rama `pruebas` de Neon |
| `apps/web/**/*.test.ts(x)` | Vitest junto al archivo que prueban. Los datos de prueba se llaman `*-fixture.ts`; no cuentan como código ni como cobertura |
| `test/` | Casos de validación y datos compartidos por API, web y e2e |
| `test/e2e/` | Playwright: flujos de navegador |

Desde el 2026-10-12 las rutas son estas. Los catálogos de los Sprints 1 y 2 y sus tickets citan las anteriores: `apps/api/test/<archivo>.test.cjs` está ahora en `apps/api/test/unitarias/<módulo>/`, y `e2e/` en `test/e2e/`. `contacts-companies.service.test.cjs` se partió en `contacts/contacts.service.test.cjs` y `companies/companies.service.test.cjs`.

## Orden recomendado

1. npm.cmd run lint
2. npm.cmd run test
3. npm.cmd run test:integration
4. npm.cmd run test:coverage
5. npm.cmd run build
6. npm.cmd run test:e2e (con `npm run dev` apagado)
7. npm.cmd run sonar:scan

Las pruebas que crean o borran datos corren contra la rama `pruebas` de Neon (`.env.test.local`), nunca contra `development` ni Docker compartido. La guardia `assertTestDatabase` de `test/datos-de-prueba.cjs` lo impide.

## SonarQube Cloud en CI

- El CI corre `npm run test:coverage:ci` en cada push y PR, y guarda `coverage/` como artefacto del run durante 7 días.
- Solo los push a `ZaithManangon-Dev` se analizan en SonarQube Cloud (organización `wavedev0911`, proyecto `wavedev0911_wavecrm`). El plan Free analiza solo la rama principal, y `EduardoGarcia-Dev` tiene el mismo código.
- La cobertura del CI sale solo de las unitarias. Por eso puede quedar por debajo de la local.
- En los push a `ZaithManangon-Dev`, el CI corre además las pruebas de integración contra la rama `pruebas` de Neon (secrets `NEON_PRUEBAS_DATABASE_URL` y `NEON_PRUEBAS_DIRECT_URL`). Nunca contra `development`: crean y borran datos.
- El CI espera el Quality Gate (`sonar.qualitygate.wait=true`). Si el gate sale en rojo, el check `quality` también queda en rojo.
- El token vive en el secret `SONAR_TOKEN` del repositorio. Organización y clave van por argumentos en `ci.yml`.
- El SonarQube local no cambia: `npm run sonar:scan` y la clave `WaveCRM` de `sonar-project.properties` siguen igual.
