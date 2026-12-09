# El Castillo

Juego web multijugador en español. El frontend está en `index.html`; el backend Node.js y Socket.IO está en `server.js`. **Render ya no forma parte del flujo de despliegue** y no es necesario usar `render.yaml` para ejecutar el proyecto.

## Requisitos y desarrollo local

- Node.js 20 o superior (la configuración de producción actual usa Node 22).
- npm.
- MongoDB es opcional en local; se recomienda en producción para conservar el progreso entre reinicios.

```sh
npm ci
npm test
npm start
```

El servidor escucha en `PORT` (por defecto `3000`) y sirve también el frontend. Abre `http://localhost:3000`. Sin `MONGODB_URI`, usa `db.json` local: es útil para desarrollo, pero no debe considerarse almacenamiento persistente en un proveedor con disco efímero.

## Variables de entorno

- `PORT`: puerto HTTP.
- `MONGODB_URI`: conexión a MongoDB; se recomienda para producción.
- `ADMIN_PASS`: contraseña del Modo Admin en el servidor (el valor por defecto es `alohomora`; configura una clave propia en producción).
- `DB_FILE`: ruta alternativa para el respaldo local (útil en pruebas).
- `GROQ_API_KEY` y opcionalmente `GROQ_MODEL`: chat y generación de texto de NPCs.
- `CLOUDFLARE_ACCOUNT_ID` y `CLOUDFLARE_API_TOKEN`: generación de imágenes.
- `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`: almacenamiento de imágenes generadas.
- `NPC_LETTER_*`: límites y frecuencia del ciclo de cartas automáticas de NPCs.

No guardes claves reales en el repositorio; usa el gestor de secretos del proveedor del backend. Las contraseñas nuevas se almacenan con scrypt y salt aleatorio; los verificadores antiguos se migran al iniciar sesión correctamente. Las cuentas heredadas que no tengan contraseña configurada requieren recuperación administrativa.

## URL del backend del frontend

Por defecto, el frontend usa el mismo origen en `localhost` y el endpoint alojado configurado en el HTML en otros hosts. Para otro despliegue, define `window.EL_CASTILLO_BACKEND_URL` **antes del script principal de `index.html`** con la URL HTTPS del backend. Usa una cadena vacía si frontend y backend comparten origen. El backend acepta conexiones del frontend según su configuración CORS actual; conserva HTTPS/WSS en producción.

## Pruebas

`npm test` ejecuta pruebas unitarias y de integración de Socket.IO con una base temporal bajo el directorio del sistema; no utiliza ni modifica `db.json` del proyecto. Los subcomandos `npm run test:5unit` y `npm run test:5socket` permiten ejecutar cada conjunto por separado.

## Catálogo de Patronus

Las formas oficiales usan ilustraciones SVG locales en `assets/patronus/`; la API no invoca IA para Patronus. El catálogo `manifest.json` registra rutas, atribución y licencia CC BY 4.0. Los retratos de Animago siguen usando generación IA y su caché global. Para añadir formas, incorpora el SVG y actualiza el manifiesto, `PATRONUS_FORMS` en `index.html` y la lista de validación del servidor.
