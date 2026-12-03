# Visor RETO Ingeniería

Visor web para abrir archivos **KMZ, KML y Shapefile (ZIP)** desde el celular, sin instalar programas.
Los archivos se procesan en el dispositivo: no se suben a ningún servidor.

Funciones: mapa satelital (Esri) y de calles (OpenStreetMap), atributos de cada elemento, área (ha y m²) y perímetro, medición de distancias y áreas, ubicación GPS, coordenadas de cualquier punto (WGS84 y CTM12) y exportación a KMZ, KML, GeoJSON y Shapefile (WGS84 o CTM12 EPSG:9377).

Si un Shapefile llega sin `.prj`, el visor revisa el rango de las coordenadas, asume un sistema (normalmente CTM12 Origen Nacional), lo avisa y permite cambiarlo en **Capas**.

## Publicarlo gratis en GitHub Pages (unos 10 minutos, desde un computador)

1. Entra a GitHub con tu cuenta y crea un repositorio nuevo: botón **+** (arriba a la derecha) → **New repository**.
   - Nombre: `visor-reto` (o el que prefieras).
   - Visibilidad: **Public** (GitHub Pages gratis requiere repositorio público).
   - Marca **Add a README file** y pulsa **Create repository**.
2. Descomprime `visor-reto.zip` en tu computador.
3. En el repositorio: **Add file → Upload files**. Arrastra **todo el contenido** de la carpeta descomprimida (los archivos `index.html`, `app.js`, `app.css`, `sw.js`, `manifest.webmanifest` y las carpetas `lib` e `icons`). Pulsa **Commit changes**.
   - Si quedó una carpeta extra (por ejemplo `visor-reto/index.html`), el enlace terminará en `/visor-reto/visor-reto/`. Lo ideal es que `index.html` quede en la raíz del repositorio.
4. Ve a **Settings → Pages**. En **Build and deployment**, Source: **Deploy from a branch**; Branch: **main** y carpeta **/ (root)**. Pulsa **Save**.
5. Espera 1 o 2 minutos y recarga esa página. Aparecerá el enlace, por ejemplo:
   `https://TU-USUARIO.github.io/visor-reto/`

## Las dos formas de usarlo

**A. Enlace (sin instalar nada).** Comparte el enlace por WhatsApp. Quien lo reciba lo abre, toca **Abrir** y elige el KMZ, KML o ZIP que descargó.

**B. App instalada (PWA).** Abre el mismo enlace en el celular y:
- Android (Chrome): menú ⋮ → **Instalar aplicación** o **Añadir a pantalla de inicio**.
- iPhone (Safari): botón Compartir → **Añadir a pantalla de inicio**.

Ventajas de la app instalada: abre como una aplicación con el logo de RETO, funciona sin internet (las capas se ven; el mapa de fondo solo aparece en zonas ya vistas) y en **Android** aparece en el menú **Compartir** de WhatsApp: mantén presionado el archivo en el chat → Compartir → **Visor RETO**, y se abre directo.

## Actualizar

Sube los archivos nuevos con **Add file → Upload files** (reemplazan a los anteriores). Si cambias `app.js` o `app.css`, sube también `sw.js` con el número de versión aumentado (`reto-v1` → `reto-v2`) para que los celulares con la app instalada tomen la versión nueva.

## Créditos

Leaflet, JSZip, togeojson, shapefile.js, proj4js y GeographicLib (licencias libres, incluidas en `lib/`). Imágenes satelitales © Esri y sus proveedores. Calles © colaboradores de OpenStreetMap.
