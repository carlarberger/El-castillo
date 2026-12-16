# El Castillo — Etapa 1: Arquitectura de personajes 3D (nueva base)

Este documento describe la arquitectura **resultante** de la Etapa 1, qué cambió respecto a la
anterior, cómo funciona el cargador de modelos GLB/glTF y qué se necesita para incorporar un
modelo humanoide real en la Etapa 2.

## 1. Arquitectura anterior (pre-Etapa 1)

```
index.html (script principal, 12.505 líneas)
 ├─ loadThreeForProfile()            ← import CDN three@0.160.0 (cacheado en window)
 ├─ profileWebGLAvailable() / profileCompactDevice()
 ├─ createProfileScene()             ← renderer + escena + cámara + luces
 ├─ disposeProfileScene()            ← libera geometrías/materiales/texturas/contexto
 ├─ activateProfile3D()              ← rAF + puntero + resize + registro en profile3DCleanups
 ├─ renderCharacter3D()              ← personaje procedural completo (~243 líneas)
 ├─ renderWand3D()                   ← varita 3D (LatheGeometry + partículas)
 └─ toggleProfile3D/setProfile3DPose/cleanupProfile3D (ciclo de vida, se conservan)

character-system.js ──► index.html, character-editor.js, character-viewer.js,
                        wardrobe-editor.js, server.js   (sin cambios en esta etapa)
```

Problemas: todo el render 3D vivía inline, no había forma de cargar un modelo real, no existía
import map para `GLTFLoader`, y el personaje procedural era el único resultado visual posible.

## 2. Arquitectura nueva (Etapa 1)

```
index.html
 ├─ <script type="importmap">  three / three/addons → CDN fijado 0.160.0
 ├─ <script src> de los 6 módulos nuevos (antes del script principal)
 └─ ADAPTADORES (mismos nombres públicos que siempre):
      loadThreeForProfile(), profileWebGLAvailable(), profileCompactDevice(),
      createProfileScene(), disposeProfileScene(), activateProfile3D(),
      threeViewportDeps(), renderCharacter3D(), renderWand3D()
      → delegan en ElCastillo* pasando todas las dependencias explícitas

src/
├─ rendering/
│  ├─ three/
│  │  ├─ three-runtime.js                 ElCastilloThreeRuntime
│  │  ├─ scene-manager.js                 ElCastilloSceneManager
│  │  ├─ viewport-controller.js           ElCastilloViewportController
│  │  └─ procedural-character-builder.js  ElCastilloProceduralCharacter
│  └─ model-manager.js                    ElCastilloModelManager      ← NUEVO (GLB/glTF)
└─ character/
   └─ character-renderer.js               ElCastilloCharacterRenderer ← NUEVO (pipeline)
```

### 2.1 Módulos creados y responsabilidades

| Archivo | Global (navegador) / export (Node) | Responsabilidad | Dependencias |
|---|---|---|---|
| `src/rendering/three/three-runtime.js` | `ElCastilloThreeRuntime` | Carga perezosa y cacheada de three.js (URL fijada en `THREE_MODULE_URL`), detección `isWebGLAvailable()` e `isCompactDevice()` (nunca lanzan) | Solo CDN + DOM en tiempo de uso |
| `src/rendering/three/scene-manager.js` | `ElCastilloSceneManager` | `createScene(THREE,container)` (renderer/escena/cámara/luces, límites por dispositivo) y `disposeScene(renderer,scene)` (liberación única de recursos; **omite** los marcados `userData.elCastilloSharedModel`) | `three-runtime` (resolución perezosa) |
| `src/rendering/three/viewport-controller.js` | `ElCastilloViewportController` | `activate({…})`: bucle rAF con límite de FPS (45/30), arrastre, `ResizeObserver`, pausa con `document.hidden`, devuelve cleanup y lo registra vía `registerCleanup` inyectado | `three-runtime`, `scene-manager` |
| `src/rendering/three/procedural-character-builder.js` | `ElCastilloProceduralCharacter` | `render(container,user,generation,deps)` y `renderWand(container,wand,generation,deps)`: el personaje y la varita procedurales **movidos intactos** desde `index.html`; todas sus dependencias llegan en `deps` | Solo `deps` (inyección) |
| `src/rendering/model-manager.js` | `ElCastilloModelManager` | Registro, carga asíncrona sin duplicados, inspección de estructura, validación de expectativas, instanciado con marcado de recursos compartidos, disposición, modelo activo, clonador inyectable | GLTFLoader (CDN, perezoso) o loader inyectado |
| `src/character/character-renderer.js` | `ElCastilloCharacterRenderer` | `renderCharacter(…)`: decide modelo GLB → fallback procedural con notificación de error; devuelve `true` (renderizado), `false` (sesión caducada) o internamente delega | `deps.viewport`, `deps.modelManager`, builder |

### 2.2 Funciones trasladadas (de `index.html` al módulo)

| Función original | Destino | Transformación |
|---|---|---|
| `loadThreeForProfile()` | `three-runtime.js` → `loadThree()` | `window.__elCastilloThreePromise` → promesa interna; conserva la URL literal del CDN |
| `profileWebGLAvailable()` | `three-runtime.js` → `isWebGLAvailable()` | idéntico |
| `profileCompactDevice()` | `three-runtime.js` → `isCompactDevice()` | idéntico |
| `createProfileScene()` | `scene-manager.js` → `createScene()` | llama a la detección vía `runtime()` |
| `disposeProfileScene()` | `scene-manager.js` → `disposeScene()` | + salto de recursos compartidos de modelos |
| `activateProfile3D()` | `viewport-controller.js` → `activate(options)` | `profile3DCleanups.add` → `registerCleanup` inyectado; `disposeProfileScene` → `dispose` resuelto |
| `renderCharacter3D()` (cuerpo) | `procedural-character-builder.js` → `render()` | ver §3 |
| `renderWand3D()` (cuerpo) | `procedural-character-builder.js` → `renderWand()` | ver §3 |

### 2.3 Adaptadores de compatibilidad (en `index.html`)

Se conservan **exactamente** los nombres y firmas públicos que el resto del juego ya usa:
`loadThreeForProfile`, `profileWebGLAvailable`, `profileCompactDevice`, `createProfileScene`,
`disposeProfileScene`, `activateProfile3D`, `renderCharacter3D(container,user,generation)`,
`renderWand3D(container,wand,generation)`, `threeViewportDeps()`. Además siguen intactos
`toggleProfile3D`, `setProfile3DPose`, `cleanupProfile3D`, `resetProfile3DTo2D`,
`profile3DGeneration`, `profile3DCleanups`, `profile3DPose` y `profileWoodColor`.
Ningún otro archivo del juego necesita cambios para seguir funcionando.

## 3. Contrato de inyección del constructor procedural (`deps`)

```js
deps = {
  viewport: {
    loadThree:  () => Promise<THREE>,           // three-runtime.loadThree
    createScene:(THREE, container) => {renderer, scene, camera},
    disposeScene:(renderer, scene) => void,
    activateViewport:(THREE, container, renderer, root, scene, camera, animateMagic) => cleanup
  },
  getGeneration: () => number,                  // protección contra carreras al cambiar de pantalla
  palettes: { skin: string[5], hair: string[10], eye: string[7] },   // SKIN/HAIR_COLORS/EYE_COLORS
  profileWoodColor: (woodId) => string,
  wandCoreOf: (user) => string|null,
  viewerProfile: (user) => {pose, body, face, hair, wardrobe, legacyLook, …},
  // —— solo character-renderer (pipeline):
  modelManager?: ElCastilloModelManager,
  modelIdFor?: (user, manager) => string|null,   // default: manager.getCharacterModelId()
  onModelFallback?: (error, modelId) => void,
  renderProcedural?: { render }                  // default: procedural-character-builder
}
```

El adaptador de `index.html` lo construye así:

```js
async function renderCharacter3D(container,user,generation=profile3DGeneration){
  return ElCastilloCharacterRenderer.renderCharacter(container,user,generation,{
    viewport:threeViewportDeps(),
    getGeneration:()=>profile3DGeneration,
    palettes:{skin:SKIN,hair:HAIR_COLORS,eye:EYE_COLORS},
    profileWoodColor, wandCoreOf,
    viewerProfile:user=>window.CharacterViewer.toViewerProfile(user,profile3DPose),
    modelManager:window.ElCastilloModelManager,
    onModelFallback:err=>console.warn('Visor 3D de personaje: se usa el fallback procedural —',err&&err.message||err)
  });
}
```

**Cero dependencias circulares**: `builder → (deps)`, `character-renderer → (deps + builder por
resolución perezosa)`, `scene-manager → three-runtime`, `viewport-controller → three-runtime +
scene-manager`. Los módulos se registran en `globalThis`/`window` con el patrón UMD ya usado por
`character-system.js` (navegador: global; Node: `module.exports`), y se resuelven entre sí de
forma perezosa para no crear órdenes de carga frágiles.

## 4. Pipeline de decisión (fallback conservado)

```
renderCharacter3D(container, user, generation)
  └─ ElCastilloCharacterRenderer.renderCharacter
       ├─ ¿modelManager con modelo activo?  ── NO ───────────────────────────► builder procedural (como siempre)
       ├─ loadThree() → comprobar generation/isConnected ── caducado ───────► false (caller ⇒ avatar 2D)
       ├─ modelManager.load(id)  [validación incluida]
       │     └─ error ──► onModelFallback(err) ──► builder procedural
       ├─ instantiate(id) → copia marcada userData.elCastilloSharedModel
       ├─ createScene → añadir instancia con transform del registro → activateViewport
       │     └─ error ──► disposeScene + onModelFallback ──► builder procedural
       └─ true
```

Estado actual: **no hay ningún modelo registrado**, así que el flujo real sigue siendo 100 %
idéntico al anterior (procedural). El camino del modelo está implementado y probado con loader
falso, listo para el primer GLB real.

## 5. Cómo funciona el cargador GLB/glTF (`model-manager`)

### 5.1 API

```js
register(id, { url, kind?, label?, transform?, expect? })   // valida id, URL y duplicados
unregister(id)                                               // libera + limpia modelo activo
load(id, { reload?, skipValidation? })                       // perezoso, deduplica cargas concurrentes
instantiate(id) / instantiateAsync(id)                       // copia marcada como compartida
inspect(gltf) / validate(record, inspection)                 // estructura y expectativas
getRecord(id) / isLoaded(id) / list()
dispose(id) / disposeAll()                                   // libera geometrías/materiales/texturas
setLoader(fn) / setCloner(fn)                                // inyección (pruebas / SkeletonUtils)
setCharacterModel(id|null) / getCharacterModelId()           // modelo activo de personaje
```

- **Carga sin duplicados**: la promesa se cachea en `record.loadPromise`; dos llamadas
  simultáneas comparten un solo `loader()` (test: “cargas concurrentes comparten la misma promesa”).
- **Errores tipados** (`error.code`): `MODEL_INVALID_ID`, `MODEL_DUPLICATE`, `MODEL_INVALID_URL`,
  `MODEL_UNKNOWN`, `MODEL_NOT_LOADED`, `MODEL_LOAD_FAILED` (conserva `error.cause`),
  `MODEL_INVALID`, `MODEL_NO_LOADER` (Node o import map ausente).
- **Validación**: `expect.requiredNodes`, `expect.requireSkeleton`, `expect.minAnimations`,
  `expect.requiredAnimations`. Si falla, se libera lo cargado y no queda en caché (reintento posible).
- **Inspección**: nodos (nombres ordenados), SkinnedMesh, nº de huesos, animaciones (nombres),
  materiales, texturas y geometrías únicos.
- **Seguridad**: solo se aceptan URLs relativas o `https` (y `http` en localhost); se rechazan
  `javascript:`, `data:` y demás esquemas.
- **Memoria**: `dispose/disposeAll` recorren el recurso cacheado. Las instancias comparten
  geometría/materiales/texturas con la caché y quedan marcadas con
  `userData.elCastilloSharedModel`; `scene-manager.disposeScene` **no** las libera (si no, la
  siguiente instancia quedaría rota). La liberación de modelos es responsabilidad exclusiva del
  model-manager.

### 5.2 GLTFLoader en navegador

- `index.html` incluye un **import map** con `three` → `three@0.160.0/build/three.module.min.js`
  (misma URL exacta que usa `loadThree.load()`, garantizando una única instancia del módulo) y
  `three/addons/` → `examples/jsm/`.
- `model-manager` importa perezosamente
  `https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js`;
  sus imports bare (`'three'`) se resuelven con el import map.
- Sin import map o sin red, la importación falla → `MODEL_NO_LOADER` → fallback procedural:
  **el visor nunca se rompe por un problema del cargador**.
- En Node (pruebas) no hay loader por defecto: se inyecta con `setLoader(fn)`.

## 6. Estructura esperada de los modelos GLB/glTF

Requisitos para que un modelo supere la validación y funcione con la personalización futura:

| Aspecto | Requisito |
|---|---|
| Formato | `.glb` (binario, preferido) o `.gltf` con recursos embebidos. URL relativa (`/assets/models/…`) o `https`. |
| Escala | Unidades en metros; altura aproximada 1,6–1,8 m. El `transform.scale` del registro corrige desviaciones. |
| Orientación | +Y arriba, mirando hacia +Z (convención three.js/glTF). `transform.rotationY` corrige si el modelo viene rotado. |
| Raíz | Escena con un nodo raíz nombrado (p. ej. `Armature` o el nombre del personaje). |
| Esqueleto | `SkinnedMesh` con `skeleton.bones`; nombres de huesos en inglés canónico: `Hips`, `Spine`, `Chest`, `Neck`, `Head`, `ShoulderL/R`, `UpperArmL/R`, `LowerArmL/R`, `HandL/R`, `UpperLegL/R`, `LowerLegL/R`, `FootL/R`. |
| Materiales | PBR metallic-roughness; texturas (albedo/normal/roughness) embebidas o rutas relativas válidas. |
| Animaciones | Clips con nombre en `snake_case` o `lowerCamel` reconocible (`idle`, `walk`, `run`, `talk`, `wave`…). Se declaran en `expect`. |
| Animación de rostro | Opcional en Etapa 2: morph targets faciales (blend shapes) con nombres tipo `mouthSmile`, `eyeBlink`, `browUp`. |
| Licencia | **Obligatoria**: asset propio o con licencia que permita uso comercial/distribución web. Prohibido incorporar assets de procedencia o licencia desconocida. |
| Tamaño | Recomendado < 8 MB con texturas comprimidas; sin Draco/KTX2 por ahora (no se añadieron dependencias). |

## 7. Cómo incorporar un modelo humanoide real (instrucciones para Etapa 2)

1. **Obtener el asset** con licencia verificable (por ejemplo: creado internamente, o una
   licencia CC0/comercial que lo permita). Colocarlo en `/assets/models/<nombre>.glb`
   (carpeta `assets/` ya existe y se sirve con `express.static`).
2. **Verificar la estructura** (Blender: File → Export → glTF 2.0, “+Y Up”, “Apply Modifiers”,
   animaciones incluidas si las hay).
3. **Registrar y activar** (una sola vez, al arrancar o desde la consola mientras se prueba):

   ```js
   ElCastilloModelManager.register('personaje_base', {
     url: '/assets/models/personaje_base.glb',
     kind: 'character',
     label: 'Personaje base',
     transform: { scale: 1, rotationY: 0, position: [0, 0, 0] },
     expect: {
       requiredNodes: ['Hips', 'Head'],
       requireSkeleton: true,
       minAnimations: 1,
       requiredAnimations: ['idle']
     }
   });
   ElCastilloModelManager.setCharacterModel('personaje_base');
   ```

4. **Probar**: abrir el perfil → “VER EN 3D”. Con modelo activo se usa el modelo; si la carga o
   validación falla, la consola avisa (`onModelFallback`) y se muestra el personaje procedural.
   Para volver al comportamiento actual: `ElCastilloModelManager.setCharacterModel(null)`.
5. **Inspeccionar** desde consola:
   `ElCastilloModelManager.list()` → `inspection` (nodos, huesos, animaciones) y `validation`.
6. **Paso siguiente (Etapa 2)** — aún NO implementado, planificado:
   - Reparentar huesos de vestimenta/accesorios al esqueleto (sistema por capas, opción B).
   - `AnimationMixer` + clips (idle/hablar/poses) reemplazando las poses geométricas.
   - Morph targets faciales (sistema facial híbrido, opción C).
   - `SkeletonUtils.clone` (vía `setCloner`) para instancias con rig correcto: el clonador
     por defecto es `scene.clone(true)` — **suficiente para mostrar el modelo, no para
     animarlo de forma independiente**; es un límite conocido y documentado.
   - Material/piel por `body.skin` y tonos de ojo/cabello vía morphs o texturas alternativas
     (sistema corporal opción C).

## 8. Decisiones arquitectónicas criticadas / justificadas

| Decisión | Por qué |
|---|---|
| No reescribir `index.html` completo | Prohibido por la consigna y de riesgo alto (12k líneas con reglas de negocio). Se extrajo únicamente el subsistema 3D con adaptadores. |
| Inyección de dependencias explícita en vez de globals entre módulos | El constructor procedural necesitaba `SKIN/HAIR_COLORS/…` que son lexicales de `index.html`: pasarlos como `deps` elimina el acoplamiento oculto y permite probarlo en Node. |
| Un solo módulo `procedural-character-builder` en vez de scene/camera/lighting separados por archivo | La creación de escena ya es una función cohesiva de 15 líneas; escindirla en 3 archivos habría sido modularización cosmética (prohibida). `viewport-controller` sí tiene responsabilidad propia (ciclo de vida). |
| `character/` contiene solo `character-renderer.js` | `character-manager/data/appearance/customization` ya existen hoy como `character-system.js` (datos), `character-viewer.js` (proyección) y `character-editor.js` (UI). Crear archivos vacíos con esos nombres habría sido falso progreso. |
| Mantener three.js + CDN | Ya era la base del juego; sustituirlo sin justificación técnica violaría la consigna. El import map añadido es el mínimo para habilitar GLTFLoader. |
| Fallback procedural conservado como norma | Sin modelo real con licencia, retirar el procedural dejaría el juego sin visor 3D. |
