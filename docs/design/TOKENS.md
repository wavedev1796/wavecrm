# Tokens visuales de Wave CRM

La fuente de verdad ejecutable vive en `apps/web/styles/01-tokens.css`; el resto de estilos, en `apps/web/styles/`, importados en orden por `apps/web/app/globals.css`. La guía visual original está en `docs/design/crm-wave-styleguide.html`.

## Color

| Token | Valor | Uso |
| --- | --- | --- |
| `--wave-blue` | `#2F6F8F` | Acción principal, navegación activa, foco |
| `--wave-blue-dark` | `#255A74` | Hover de acción principal |
| `--wave-tint` | `#EAF2F6` | Fondos activos e informativos |
| `--wave-ink` | `#1F1F1F` | Texto y superficies de alto contraste |
| `--wave-page` | `#FAF9F5` | Fondo de aplicación |
| `--wave-cream` | `#F5F6EC` | Superficie secundaria |
| `--wave-white` | `#FFFFFF` | Superficie dominante |
| `--wave-muted` | `#8F8E85` | Texto secundario decorativo (no apto para texto pequeño: 3,4:1 sobre blanco) |
| `--wave-muted-strong` | `#6B6A63` | Texto secundario y placeholders que deben pasar AA (5,4:1 sobre blanco) |
| `--wave-success` | `#2F8F5B` | Estado positivo en iconos y fondos |
| `--wave-success-strong` | `#25744A` | Texto de estado positivo (5,7:1 sobre blanco) |
| `--wave-warning` | `#A9791B` | Estado de atención |
| `--wave-danger` | `#B44545` | Error o acción destructiva |
| `--wave-danger-soft` | `#FBEEEE` | Fondo de mensajes de error |

## Marca

El logotipo vive en `apps/web/public/logo-wave.svg` (wordmark horizontal, proporción 2.12:1). Se pinta con la clase `.brand-logo`, que lo aplica como máscara CSS sobre `currentColor`: un solo archivo sirve para cualquier color según el contexto (azul en el sidebar, blanco sobre el panel oscuro de las pantallas de acceso). Al usarlo, fijar `width`/`height` respetando la proporción y acompañarlo del descriptor `CRM` (`.brand-tag`).

## Tipografía y escala

- Familia: Plus Jakarta Sans Variable.
- Display: `2rem / 800`.
- Título de página: `1.5rem / 800`.
- Título de sección: `1.125rem / 700`.
- Cuerpo: `1rem / 400–600`.
- Etiqueta y metadato: `0.75–0.875rem / 600–700`.
- Montos usan números tabulares.

## Forma, espacio y movimiento

- Radios: `8px`, `10px`, `14px`, `18px`.
- Escala espacial: `4, 8, 12, 16, 24, 32px`.
- Borde: `#EDECE5`; foco: anillo azul de `3px`.
- Sombras bajas para separar superficies, nunca como decoración dominante.
- Transiciones funcionales de `160ms`; se desactivan con `prefers-reduced-motion`.
- Excepción, pantallas de acceso (`/login`, `/activar-cuenta`, `/recuperar-contrasena`): entrada escalonada de 200–280 ms con `cubic-bezier(.16, 1, .3, 1)`, hover y focus a 200 ms y flotación de 6 s en la tarjeta "Vista de ejemplo". Todo se desactiva con `prefers-reduced-motion`.
- Excepción, esqueletos de carga: brillo blanco al 66 % que cruza el bloque en bucle de 1,5 s (`ease-in-out`). Se desactiva con `prefers-reduced-motion` (queda el bloque fijo).
- Panel de marca de acceso: gradiente de 155° `#2F6F8F → #22536B → #172A33`; texto secundario en blanco al 90 %.

## Estados

- Hover: aumenta contraste sin mover el layout.
- Active: fondo azul suave y tinta azul.
- Focus visible: anillo exterior azul.
- Disabled: opacidad al 50 %, cursor bloqueado y sin sombra.
- Error: borde y texto de ayuda rojo.
- Cargando: esqueleto con la forma y las medidas del contenido real (`apps/web/components/layout/loading-skeletons.tsx`, estilos en `styles/14-skeleton.css`). Bloques en `--wave-line` con radio `8px`; avatares circulares; botones e inputs con el alto y el radio `10px` del control real. Los bloques de texto van dentro del elemento real (`<td>`, `<strong>`, `<h2>`…) y miden `0.75em`, así la línea conserva su alto. Solo se anuncia «Cargando …» al lector de pantalla; los bloques llevan `aria-hidden`.

## Controles de formulario

Input (`.input`) y select (componente `Select`, clase `.select-control`) comparten la misma piel, para que un formulario se lea como un solo bloque:

- 40 px de alto, borde `--wave-line-strong`, radio `10px`, fondo blanco, texto `0.82rem`.
- Hover: borde `#C8C7BF`. Foco: borde `--wave-blue` y anillo de 3 px `--wave-blue-soft`.
- Error (`aria-invalid`): borde `--wave-danger` y, con foco, anillo `--wave-danger-soft`.
- Deshabilitado: fondo `#F1F0EB` y cursor bloqueado; el select pone el texto en `--wave-muted` y conserva su flecha.
- Select: sin la apariencia nativa del sistema; flecha propia dibujada con dos gradientes de 5 px en `--wave-muted-strong`. Donde el navegador admite `appearance: base-select`, la lista desplegable también lleva la piel de Wave: borde `--wave-line-strong`, radio `12px`, `--shadow-md` y la opción activa o elegida en `--wave-blue-soft` con texto `--wave-blue-dark`.
  - La lista mide como máximo `min(18rem, 50dvh)` (unas siete opciones) y se desplaza por dentro: países, provincias y cantones no tapan la pantalla.
  - Opción deshabilitada (por ejemplo, la etapa actual en «Mover a» del tablero): texto `--wave-muted`, fondo blanco y cursor bloqueado, sin resaltado al pasar ni al estar elegida.
  - La opción con foco de teclado lleva un contorno de 2 px `--wave-blue-line` hacia dentro, para distinguirla de la elegida.
  - El valor elegido va en una sola línea y se corta antes de la flecha (p. ej. «Emiratos Árabes Unidos (+971)» en el prefijo del teléfono).
- Todos los selects de la web (tipo de documento, prefijo del teléfono, provincia, cantón, filtros, rol de usuario y columnas de importación) usan el componente `Select`; no hay `<select>` sueltos.
- En móvil (≤ 560 px), inputs y selects de los formularios de contacto y empresa (`.contact-form`) suben a 44 px y `1rem`.
- Campo obligatorio: `*` después de la etiqueta, en el color de la etiqueta y oculto al lector de pantalla (el control lleva `aria-required`). El formulario lo explica en su cabecera.
- Ayuda bajo el campo (`.field-hint`): `0.72rem / 550`, `--wave-muted-strong`, enlazada al control con `aria-describedby`.
- Icono del campo (2026-11-11, modelo: *Registrar actividad* de la agenda): `.field-icon`, 15 px en `--wave-blue`, 7 px antes del texto de la etiqueta y alineado a su línea (`vertical-align: -3px`). Es decorativo (`aria-hidden`): el nombre del campo lo da el texto. Un solo mapa por tipo de dato, `FIELD_ICONS` en `components/form/field-icon.tsx` (correo `Mail`, teléfono `Phone`, documento `IdCard`, dinero `DollarSign`, fecha `CalendarDays`, etc.), para que el mismo dato lleve el mismo icono en toda la web. `Field` lo recibe con la prop `icon`; una etiqueta que envuelve a su control pone el icono y el texto en un `span.field-label` en fila. No llevan icono las casillas, los buscadores ni los filtros de las barras.
- Filtro por negocio de la agenda (`.activities-deal-filter`, 2026-11-13): chip «Negocio: …» en la barra de filtros cuando se llega desde una ficha. Radio 999 px, 40 px de alto, `--wave-blue-soft` con texto `--wave-blue-dark` (`0.78rem / 650`). Su botón para quitarlo es un círculo de 28 px con una `X` de 15 px que, al pasar el puntero, toma `--wave-blue-line`.
- Casilla *Ya se realizó* del diálogo de actividad (`.activity-done-field`, 2026-11-13): solo en la ficha del negocio, a todo el ancho de la rejilla, con la ayuda debajo como cualquier `.field-hint`.
- Barra de avance de la etapa (`.stage-progress`, 2026-11-11): reemplaza el selector de etapa deshabilitado al editar un negocio y va en la cabecera de su ficha. Un tramo por etapa del pipeline (8 px de alto, radio 999 px, 3 px entre tramos): hasta la etapa actual, con el color de cada etapa; después, `--wave-line-strong`. Encima, el nombre de la etapa y su probabilidad (`0.8rem / 650`, cifras tabulares). `role="progressbar"` con `aria-valuetext` «Etapa · N %».
- Aviso *En riesgo* (`.deal-risk`, 2026-11-13): en la tarjeta del tablero, bajo los datos del negocio, cuando pasó los días sin actividad de su etapa. Píldora de radio 5 px, `0.66rem / 650`, texto `--wave-warning` sobre `--wave-warning-soft`, con `TriangleAlert` de 13 px (`.deal-risk-icon`, también dentro del `Badge` `warning` de la ficha). Sin token nuevo: es el tono de aviso de siempre.
- Abonos de la ficha (`.deal-payments-*`, 2026-11-13): el resumen (total a cobrar, abonado, saldo) usa el `dl` de `.contact-data-card` con cifras tabulares. Cada abono es una fila separada por `--wave-line`: el monto en `--wave-blue` con cifras tabulares, la fecha y el autor en `0.76rem` `--wave-muted-strong`, la nota en `0.82rem` y, a la derecha, el botón de borrar (solo ADMIN). El formulario de alta usa la misma rejilla de 12 px que el de la propuesta.


## Estados del negocio y papelera (2026-10-25)

- `Badge` tiene cinco tonos: `blue`, `success`, `warning`, `danger` y `neutral`. `danger` (texto `--wave-danger` sobre `--wave-danger-soft`) marca un negocio **Rechazado**; Perdido sigue en `warning`.
- Zona **Rechazado** del tablero: última columna, fondo `--wave-page`, borde discontinuo `#F1D4D4` y punto `--wave-danger`. Solo recibe tarjetas (no las lista) y cierra con *Ver papelera*, un enlace con la piel de *Ver más*.
- Seguimiento opcional del modal (`.transition-followup`): el mismo `fieldset` de los requisitos de etapa (borde `--wave-line`, radio `10px`), con `10px` entre campos.
- Productos de una propuesta (`.deal-quote-lines`): `<details>` nativo bajo la fila, resumen azul `0.82rem / 600`; cada línea en tres columnas (cantidad × descripción, precio con IVA, subtotal) a `0.86rem`, con el detalle en `--wave-muted`.
- Documento de cotización (`.quote-document`, CRM-30, `styles/15-cotizacion.css`): hoja blanca con borde `--wave-line`, radio `14px` y `32px` de relleno; cabecera con el logotipo en `<img>` de 106 × 50 px y filete inferior de 2 px `--wave-blue`; tabla con encabezado `--wave-blue-soft`/`--wave-blue-dark` `0.75rem / 700` e importes tabulares a la derecha; total en `--wave-blue-dark` `1rem / 800`. Al imprimir: A4, 14 mm de margen, 10 pt, sin bordes ni sombra. El enlace *Ver PDF* de cada propuesta (`.quote-history-pdf`) usa la piel del resumen de productos.
- Documento de reporte (`.report-doc`, CRM-34, `styles/18-reportes.css`): misma hoja que la cotización, con el logotipo en `<img>` de 34 px de alto y filete inferior de 2 px `--wave-blue`; filtros sobre `--wave-page`, cabecera de tabla en `--wave-blue` y totales sobre `--wave-page`, sin bordes verticales. Al imprimir repite la cabecera y no parte filas. Las pestañas `.report-tab` usan la piel de `.deal-tab`.
- Papelera: la tabla lleva una columna de casillas de 44 px (`accent-color: --wave-blue`) y una barra de selección de alto fijo (68 px) para que el aviso del resultado no mueva la tabla. El icono de la cabecera usa la piel de `.contact-list-mark` en `--wave-danger`.

## Dashboard (CRM-33, 2026-12-02)

Sin tokens nuevos; estilos en `styles/19-dashboard.css`.

- Indicadores: `.kpi-card` del pipeline como enlace, cuatro por fila (dos por debajo de 1180 px). Detalle en `--wave-muted-strong`, no en verde, porque no siempre es positivo. Solo _Ganado_ usa `.kpi-card--accent`.
- Periodos (`.dash-presets`): pista `--wave-page` con borde `--wave-line` y radio `12px`; opción activa en `--wave-blue` con texto blanco.
- Barras (`.dash-track`): 10 px, radio 999 px, pista `--wave-line`. Relleno `--wave-blue`; `--wave-warning` en pérdidas y `--wave-success` en meta cumplida. Son decorativas: el valor va en texto, con cifras tabulares.
- Pendientes: icono de 36 px en `--wave-blue-soft`; _Vencida_ en `Badge` `danger` y _Hoy_ en `blue`.
- Error de un bloque (`.dash-error`): piel de `.alert--error` con botón _Reintentar_.
