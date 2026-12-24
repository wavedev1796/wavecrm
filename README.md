# Wave CRM

Base del CRM de Wave: frontend en Next.js, API en NestJS y PostgreSQL con Prisma.

## Requisitos

- Node.js 22+
- npm 11
- Docker Desktop (para crear migraciones en PostgreSQL local)

## Inicio local en Windows

Instala primero [Node.js 22 LTS](https://nodejs.org/) y [Docker Desktop](https://www.docker.com/products/docker-desktop/). Luego abre PowerShell en la raíz del repositorio:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }   # por defecto usa PostgreSQL y SMTP locales
npm ci
npm run db:generate
docker compose up -d --wait
npm run db:migrate
npm run db:seed
npm run dev
```

Para crear migraciones: `docker compose up -d` y `npm run db:migrate` (usa `.env.docker`, nunca Neon).

Si PowerShell bloquea npm.ps1, usa npm.cmd en los comandos anteriores.

`npm run dev` mantiene web y API ejecutándose en la misma terminal. Detén ambos con `Ctrl+C`. Para levantarlos por separado usa `npm run dev:web` y `npm run dev:api` en dos terminales.

- Web: http://localhost:3000
- API: http://localhost:4000/api/v1
- Swagger: http://localhost:4000/docs
- Healthcheck: http://localhost:4000/api/v1/health
- Correos locales (Mailpit): http://localhost:8025

## Estructura

```text
apps/
  web/        Next.js App Router y sistema visual
    app/         rutas y archivos especiales de Next; globals.css importa los estilos globales
    features/    auth/, contactos/, empresas/, usuarios/, pipeline/ e importacion-csv/
    components/  ui/ primitivas, form/ campos, data/ listados y fichas, layout/ shell y esqueletos
    content/     textos visibles de la interfaz
    lib/         infraestructura y validacion compartida
    styles/      CSS global en 14 tramos en orden de cascada (01-tokens.css a 14-skeleton.css), importados por app/globals.css
  api/        NestJS, Swagger y convenciones HTTP
packages/
  database/   Prisma, migraciones y seed
docs/design/  tokens y guía visual original
```

En `apps/web`, las dependencias siguen `app/` → `features/` → `components/`, `content/` y `lib/`. ESLint impide que el codigo compartido importe desde `app/` o `features/` en sentido contrario.

Estilos: un ajuste a un componente existente va en el tramo de `apps/web/styles/` donde ya viven sus reglas. Los estilos de un componente nuevo van en un archivo nuevo al final (`15-nombre.css`), importado al final de `app/globals.css`.

La documentación funcional se organiza por sprint. Consulta [Sprint 0](docs/Sprint%200/README.md).

## Base de datos

El proyecto puede ejecutarse completamente en Docker local o usar la rama compartida `development` de Neon mediante `.env`. Incluso al usar Neon, Docker se conserva para crear migraciones (`npm run db:migrate` siempre lee `.env.docker`). En Render se configuran `DATABASE_URL` (pooled) y `DIRECT_URL` (directa) de la rama `production` como secretos. Nunca se versiona `.env`. Detalle y protocolo: `docs/Infraestructura/Neon - base de datos compartida.md`.

Para comprobar el contenedor local:

```powershell
docker compose ps
```

## Calidad y pruebas

Ejecuta las comprobaciones principales desde la raíz:

```powershell
npm.cmd run test             # unitarias del API y de la web (sin red)
npm.cmd run test:integration # API real contra la rama "pruebas" de Neon (.env.test.local)
npm.cmd run test:e2e         # navegador con Playwright (apaga npm run dev antes)
npm.cmd run test:coverage    # pruebas y reportes LCOV
npm.cmd run test:quality     # lint, pruebas y compilación completa
```

SonarQube se ejecuta en un perfil Docker independiente para no afectar el entorno normal. La instalación, el análisis y la estrategia de pruebas están documentados en [SonarQube y estrategia de pruebas](docs/Calidad/SonarQube%20y%20estrategia%20de%20pruebas.md).

## Despliegue

`render.yaml` declara dos servicios: `wavecrm-web` y `wavecrm-api`. Conecta el repositorio a Render, crea el Blueprint y completa las variables marcadas como `sync: false`.
