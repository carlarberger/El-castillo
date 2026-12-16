# El Castillo — Etapa 1: Auditoría y mapa de dependencias

Fecha de auditoría: 2026-12-16 · Rama: `arena/dacf645c-el-castillo` (commit base `bbbb934`).
Esta auditoría se realizó **antes** de modificar cualquier archivo y refleja el estado real del
código, no suposiciones por nombres de funciones.

## 1. Estado inicial de la rama

| Aspecto | Valor |
|---|---|
| Commits en la rama | 1 (`bbbb934 Completa gestión de conjuntos y amplía el catálogo`) |
| Árbol de trabajo (inicio) | Limpio |
| `main` | No tocada (solo existe localmente + `origin/main`) |
| Pruebas iniciales | 19/19 en verde **tras `npm install`** |
| Fallo preexistente | Sin `node_modules`, los 3 archivos de prueba fallan por `MODULE_NOT_FOUND` (`server.js:4 require('express')`). El CI (`.github/workflows/test.yml`) ejecuta `npm ci` y no lo padece. |

Tamaño de los monolitos (líneas): `index.html` 12.505 → 12.214 tras la etapa; `server.js` 7.862;
`character-system.js` 708; `character-editor.js` 386; `wardrobe-editor.js` 192;
`character-viewer.js` 72.

## 2. Mapa de dependencias del subsistema de personajes y renderizado 3D

| Sistema | Archivo actual (pre-etapa) | Responsabilidad real | Dependencias reales | Riesgo de modificación |
|---|---|---|---|---|
| Inicialización de Three.js | `index.html` `loadThreeForProfile()` | Import perezoso y cacheado de three@0.160.0 desde CDN (`window.THREE`, `window.__elCastilloThreePromise`) | CDN jsdelivr, `window` | **Bajo** — función aislada de 8 líneas |
| Detección de capacidades | `index.html` `profileWebGLAvailable()`, `profileCompactDevice()` | WebGL disponible; dispositivo compacto (≤700px o puntero grueso) | `document`, `window.matchMedia` | **Bajo** |
| Creación de escena | `index.html` `createProfileScene(THREE,container)` | `WebGLRenderer` (alpha, antialias según dispositivo, pixelRatio ≤1.5/1.15), `Scene`, cámara perspectiva fov 34, 3 luces (hemisphere + direccional + puntual) | THREE, detección de capacidades | **Medio** — usado por los dos visores |
| Liberación de recursos | `index.html` `disposeProfileScene(renderer,scene)` | Recorre la escena y dispone geometrías, materiales y texturas únicos; libera el contexto WebGL | THREE | **Medio** — correctness de memoria |
| Bucle y controles | `index.html` `activateProfile3D(...)` | rAF con límite de FPS (45/30), arrastre de puntero, `ResizeObserver`, pausa con `document.hidden`, registro de limpieza en `profile3DCleanups` | `profile3DCleanups`, `disposeProfileScene`, `requestAnimationFrame` | **Medio** — ciclo de vida compartido con `cleanupProfile3D()` |
| Construcción del personaje | `index.html` `renderCharacter3D(...)` (~243 líneas) | Cuerpo, rostro, cabello, vestimenta por capas, accesorios, cosméticos, crest de casa (canvas), varita en mano, animación de brillo mágico — todo con geometrías primitivas | `CharacterViewer.toViewerProfile`, `SKIN`, `HAIR_COLORS`, `EYE_COLORS`, `profile3DPose`, `profile3DGeneration`, `profileWoodColor`, `wandCoreOf`, `document` | **Alto** — el bloque más acoplado y el objetivo principal de la extracción |
| Personalización corporal/facial/cabello (datos) | `character-system.js` | Normalización v2 acotada, migración legacy (`look` → `characterSystem`), validación, catálogos (peinados, rasgos, cuerpo) | Ninguno fuera de sí mismo (compartido cliente/servidor) | **Alto** si se toca: lo consumen `index.html`, los 4 módulos de UI **y** `server.js` (`sanitizeState`, `mergeServerAuthority`, guardarropas) |
| Editor de apariencia (UI) | `character-editor.js` | Pestañas cuerpo/rostro/cabello/apariencia, avatar SVG de vista previa, `mount()` con `onPreview3D`/`onSave` | `CharacterSystem`, callback `onPreview3D` → `renderCharacter3D` de `index.html` | **Medio** — el único puente editor↔visor 3D |
| Visor de perfil (proyección) | `character-viewer.js` | `toViewerProfile(user,pose)`: proyección congelada y acotada del personaje v2 para render | `CharacterSystem` | **Bajo** — ya modular y probado |
| Vestuario y conjuntos (UI) | `wardrobe-editor.js` | Preview SVG por capas, renombrar/borrar conjuntos | `CharacterSystem` | **Bajo** |
| Guardarropa (datos) | `character-system.js` (`WARDROBE_*`, `OUTFIT_*`) | Slots por capas, presets de casa, compatibilidad entre prendas, conjuntos guardados | `CharacterSystem` | **Alto** (compartido) |
| Equipamiento y accesorios | `character-system.js` + catálogos en `index.html` | Cosméticos desbloqueables, objetos equipados (equippedCosmetics), integración con capas | `CharacterSystem` | **Alto** (compartido) |
| Animaciones y poses | `index.html` (`profile3DPose`, `setProfile3DPose`) + `character-viewer.js` (`POSES`) | 3 poses locales (neutral/guardia/celebrando) aplicadas por geometría; sin esqueleto ni clips | Visor 3D | **Medio** — sustituir por AnimationMixer es Etapa 2 |
| Visualización (perfil/perfil público) | `index.html` `toggleProfile3D`, `openParchmentProfile`, `onPreview3D` | Alterna 2D/3D, genera perfiles, integra el visor en modales | `renderCharacter3D`, `renderWand3D`, `cleanupProfile3D` | **Medio** |
| Guardado/carga de apariencia | `server.js` `sanitizeState`, `mergeServerAuthority`, `api editChar` + socket `wardrobe:*` | Persistencia autoritativa en servidor; el cliente nunca es fuente de verdad | `CharacterSystem` en servidor | **Alto — NO tocado en esta etapa** |
| Integración personaje↔juego | `index.html` (`me()`, `db.users`, `sync_db`, `API.*`) | Sincronización, sesión, render global | Socket.IO, `CharacterSystem.normalizeUser` | **Alto — NO tocado** |

### Código mezclado en `index.html` (extraer en etapas posteriores, no ahora)

- ~80 funciones `render*` de UI (hero, mapa, casas, horario, chat, admin, clases, eventos…).
- Capa de cliente API/Socket (`API.*`, `emitWardrobeAction`, listeners de `sync_db`).
- Minijuegos, eventos dinámicos, quiz, professor interruptions.
- Visores 3D (ya extraídos en esta etapa), diploma en canvas, espejo de Oesed.
- Constantes de juego (hechizas, casas, ACTS, looks) usadas por múltiples renderizados.

**Regla aplicada**: la modularización respeta límites funcionales reales; no se extrajo nada
que tuviera más de un consumidor sin adaptador, ni se crearon módulos vacíos.

### Código mezclado en `server.js` (extraer en etapas posteriores)

App Express + estáticos + CORS + API REST + más de 50 handlers Socket.IO + reglas de juego
(puntos, clases, quidditch, eventos) + economía + `sanitizeState`/`mergeServerAuthority` +
admin + generación de imágenes IA/R2 + persistencia MongoDB/`db.json`.

> Observación: la consigna menciona Firestore, pero **este repositorio no usa Firestore**:
> la persistencia real es MongoDB (opcional) con respaldo local en `db.json` (`DB_FILE`),
> y el esquema de usuario se valida con `CharacterSystem`. No se modificó ningún esquema.

## 3. Hallazgos y problemas preexistentes (no atribuibles a esta etapa)

1. `npm test` sin instalar dependencias falla por `MODULE_NOT_FOUND` (documentado; CI usa `npm ci`).
2. El personaje 3D es 100 % procedural (esferas/cápsulas/cilindros): no hay modelo humanoide,
   rig, esqueletos, clips de animación ni assets GLB/glTF en el repositorio.
3. No existía import map: `GLTFLoader` (que importa el specifier bare `three`) no era cargable.
4. No hay cabeceras CSP en el servidor; three.js se carga desde CDN de terceros (riesgo
   conocido, fuera del alcance de esta etapa: no se añadieron dependencias ni se cambiaron
   cabeceras).
5. `disposeProfileScene` no es idempotente por diseño (una segunda llamada vuelve a disponer);
   en el flujo real solo se invoca una vez por sesión gracias al guard `disposed` de
   `activateProfile3D`. Se documentó y se testea que re-invocar es seguro.
6. El proyecto depende de CDN en runtime (`cdn.socket.io`, Google Fonts, jsdelivr): sin red el
   juego degrada. Preexistente; se conservó el mismo patrón para GLTFLoader.

## 4. Dependencias identificadas para la extracción

El bloque 3D completo (líneas 5238–5566 pre-etapa) solo dependía de:
`SKIN`, `HAIR_COLORS`, `EYE_COLORS` (lexicales del script principal), `profile3DPose`,
`profile3DGeneration`, `profile3DCleanups`, `profileWoodColor`, `wandCoreOf`,
`window.CharacterViewer`, `document`, `window` y las funciones internas del propio bloque.
**Ningún otro sistema del juego lo llamaba por dentro**: todos los consumidores externos usan
`renderCharacter3D` / `renderWand3D` / `toggleProfile3D` / `cleanupProfile3D`, que se
conservaron con los mismos nombres. Esto hizo la extracción segura mediante inyección de
dependencias explícita (ver `docs/etapa1-arquitectura-3d.md`).
