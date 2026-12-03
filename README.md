# Visor RETO Ingeniería

Visor web para abrir archivos **KMZ, KML y Shapefile (ZIP)** desde el celular, sin instalar programas.
Los archivos se procesan en el dispositivo: no se suben a ningún servidor.

Funciones: mapa satelital (Esri) y de calles (OpenStreetMap), atributos de cada elemento, área (ha y m²) y perímetro, medición de distancias y áreas, ubicación GPS, coordenadas de cualquier punto (WGS84 y CTM12) y exportación a KMZ, KML, GeoJSON y Shapefile (WGS84 o CTM12 EPSG:9377).

Si un Shapefile llega sin `.prj`, el visor revisa el rango de las coordenadas, asume un sistema (normalmente CTM12 Origen Nacional), lo avisa y permite cambiarlo en **Capas**.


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
