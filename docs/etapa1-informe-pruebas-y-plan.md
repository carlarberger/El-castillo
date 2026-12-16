# El Castillo — Etapa 1: Informe de pruebas, riesgos y siguientes etapas

## 1. Pruebas ejecutadas y resultados reales

### 1.1 Estado inicial (antes de tocar nada)

```
npm install        → ok (sin node_modules, npm test fallaba por MODULE_NOT_FOUND: preexistente)
npm test           → 19/19 pass, 0 fail
```

Archivos: `test/character-system.test.js`, `test/part5.unit.test.js`, `test/part5.socket.test.js`.

### 1.2 Estado final (tras la Etapa 1)

```
npm test           → 40/40 pass, 0 fail  (19 originales + 21 nuevas)
node --check       → OK en los 6 módulos nuevos y en los 2 scripts inline de index.html
servidor de humo   → 200 en / y en los 6 módulos nuevos servidos por express.static
```

Detalle de las 21 pruebas nuevas (`test/rendering-system.test.js`):

| # | Cubre |
|---|---|
| 1 | Cableado: orden de scripts, import map, adaptadores públicos, ausencia de `new THREE.` inline |
| 2–3 | three-runtime: caché de THREE, URL fijada, detección WebGL/compacto, errores de `matchMedia` |
| 4–5 | scene-manager: creación (fov, luces, ratio por dispositivo), error sin WebGL, liberación única + recursos compartidos |
| 6 | viewport-controller: bucle rAF, `animateMagic`, resize, listeners, cleanup idempotente y completo |
| 7 | builder: personaje legacy real (CharacterSystem+CharacterViewer) con stack completo, >45 nodos, liberación total al limpiar |
| 8 | builder: datos v2 (cuerpo/rostro/cabello/vestimenta) y propagación de poses (neutral vs celebrando cambia la malla facial) |
| 9 | builder: generación caducada → `false`; sin WebGL → `false` + aviso de fallback 2D |
| 10 | builder: varita 3D (LatheGeometry, anillos, partículas, núcleo) |
| 11 | model-manager: ids/URLs inseguras/duplicados rechazados |
| 12 | model-manager: carga única (concurrente y secundaria), inspección, validación, instancia marcada |
| 13 | model-manager: modelo inválido → error + liberación + reintento |
| 14 | model-manager: `MODEL_LOAD_FAILED` con `cause`, `MODEL_NO_LOADER` en Node, `MODEL_UNKNOWN` |
| 15 | model-manager: dispose/disposeAll, modelo activo y limpieza al desregistrar |
| 16 | model-manager: clonador inyectable (preparado para `SkeletonUtils`) |
| 17 | pipeline: sin modelo activo → procedural |
| 18 | pipeline: modelo activo → render del modelo, transform aplicado, caché sobrevive a `disposeScene` |
| 19 | pipeline: modelo falla → `onModelFallback` + procedural; generación caducada → `false` sin tocar procedural |
| 20 | integración: migración → proyección → render real → limpieza → re-render → datos intactos |

### 1.3 Aserciones de código existente que hubo que re-apuntar (y por qué)

Cuatro aserciones de los tests originales apuntaban al **texto** de `index.html` dentro del
bloque movido. Se re-apuntaron al archivo nuevo **con el mismo regex** (cobertura conservada) y
se añadieron aserciones nuevas de cableado para `index.html`:

| Aserción original (index.html) | Nueva ubicación | Añadida además |
|---|---|---|
| `frameInterval=compact?1000/30:1000/45` | `viewport-controller.js` | `registerCleanup:fn=>profile3DCleanups.add(fn)` en index.html |
| `import('…three.module.min.js')` | `three-runtime.js` | import map con la misma URL en index.html |
| `new THREE.LatheGeometry` | `procedural-character-builder.js` | adaptador `renderWand3D` presente |
| `heldGlow.intensity=1.2+pulse*1.7` | `procedural-character-builder.js` | adaptador `renderCharacter3D` presente |

También se ajustaron las secciones que “rebanaban” el código 3D desde `index.html`
(`wandRenderer`, `characterRenderer`, `framing`): ahora leen el módulo correspondiente y
comprueban además que el adaptador sigue definido en `index.html`. **Ninguna prueba fue
desactivada ni debilitada.**

### 1.4 Comprobaciones manuales pendientes (no automatizables aquí)

La suite es unitaria/integración en Node; **no** demuestra que el juego esté completo ni
probado en navegador. Falta verificar manualmente en un navegador real:

1. Login → perfil → “VER EN 3D” (personaje) y “GIRARLA EN 3D” (varita): igual que antes.
2. Editor de apariencia → vista previa 3D (`onPreview3D`), guardar/cancelar.
3. Cambio de pose (neutral/guardia/celebrando) y cierre del modal (cleanup sin fugas).
4. Dispositivo móvil (30 fps, sin antialias) y navegador sin WebGL (avatar 2D + aviso).
5. Consola: verificar que el import map no lanza errores y que `ElCastilloModelManager`
   existe (`typeof ElCastilloModelManager`).
6. Red cerrada (CDN caído): el juego debe degradar como antes (2D), sin excepciones no
   capturadas.
7. Flujo completo de juego preservado: registro/login, guardarropa, inventario, economía,
   relaciones, lechuzas, mascotas/compañeros, exploración, clases, multijugador (Socket.IO).

## 2. Funcionalidades preservadas (evidencia)

| Funcionalidad | Evidencia |
|---|---|
| Módulo de personajes cliente/servidor | `character-system.js` **sin cambios** (`git diff` lo confirma) |
| Editor/visor/guardarropa | `character-editor.js`, `character-viewer.js`, `wardrobe-editor.js` sin cambios |
| Persistencia y autoridad de servidor | `server.js` **sin cambios**; tests 8–14 originales en verde |
| Inicio de sesión, perfiles, socket | tests 9, 10, 17, 18 originales en verde + `part5.socket.test.js` (servidor real) |
| Visores 3D de perfil y varita | tests 7, 10, 17, 18, 19, 20 nuevos + aserciones de cableado originales |
| Editor con vista previa 3D | aserción `onPreview3D` + integración `renderCharacter3D` |
| Guardarropa, inventario, economía, relaciones, lechuzas, mascotas, exploración, clases, multijugador | cubiertos por los tests originales de `character-system`/`part5` (sin cambios en esos subsistemas) y por `part5.socket.test.js` |

## 3. Problemas encontrados (preexistentes, sin corregir por estar fuera de alcance)

1. `npm test` requiere `npm install` previo (documentado; CI lo resuelve con `npm ci`).
2. No hay CSP ni cabeceras de seguridad nuevas (no se tocaron; riesgo conocido).
3. Personaje 100 % procedural: sin modelo humanoide, rig ni animaciones (motivo de la Etapa 2).
4. El proyecto depende de CDNs en runtime (socket.io client, fonts, three.js).
5. `disposeProfileScene`/`disposeScene` no son idempotentes (seguro en el flujo actual por el
   guard `disposed`; documentado y testeado que re-invocar no lanza excepciones).
6. La consigna menciona Firestore, pero la persistencia real es MongoDB + `db.json`: no hay
   esquema Firestore que preservar; el esquema de usuario no se modificó.
7. Sin tests de navegador (Playwright u otro): la verificación visual es manual (§1.4).

## 4. Riesgos conocidos

| Riesgo | Mitigation |
|---|---|
| Import map no soportado en navegadores muy antiguos (Safari <16.4) | GLTFLoader fallaría → `MODEL_NO_LOADER` → fallback procedural. El juego sigue funcionando. |
| CDN de three.js caído | Mismo comportamiento preexistente (visor 2D). URL fijada y testeada. |
| `scene.clone(true)` comparte geometría/materiales con la caché | Marcado `userData.elCastilloSharedModel` + `disposeScene` los omite + tests que lo verifican. Para rigs animados en Etapa 2: inyectar `SkeletonUtils.clone` con `setCloner`. |
| Re-apuntar 4 aserciones de código podía ocultar regresiones | Se conservó el mismo regex sobre el archivo nuevo + nuevas aserciones de adaptador/cableado + pruebas de comportamiento reales (no solo de fuente). |
| Cambios en `index.html` podrían romper el script principal | Verificado con `node --check` sobre los scripts inline extraídos y suite completa en verde. |

## 5. Recomendaciones para la siguiente etapa (Etapa 2 — personajes 3D definitivos)

1. Seleccionar/comprar/crear un modelo humanoide con licencia (§6–7 de
   `docs/etapa1-arquitectura-3d.md`) y registrarlo como primer GLB real.
2. Inyectar `SkeletonUtils.clone` como clonador y validar instancias animadas.
3. `AnimationMixer` + clips `idle/talk/...`; sustituir progresivamente las poses geométricas.
4. Conectar expresiones faciales (morph targets) con `face.expression`.
5. Plan de personalización sobre el rig: capas de ropa ancladas a huesos (opción B) y
   materiales por `body.skin`/ojos/cabello (opción C).
6. Añadir pruebas de navegador (Playwright) para el ciclo 2D↔3D y fallback sin WebGL.
7. Considerar vendorizar three.js (copia local) para eliminar la dependencia de CDN.

## 6. Criterios de aceptación de la Etapa 1

- [x] Se inspeccionó el estado inicial de la rama (log, tests, archivos, dependencias).
- [x] Se documentó la arquitectura y las dependencias (`docs/etapa1-auditoria.md`, `docs/etapa1-arquitectura-3d.md`).
- [x] Se identificaron los riesgos de modularización (tabla de riesgos + §3/§4 de este informe).
- [x] Se separaron responsabilidades reales de personajes/renderizado cuando fue seguro (6 módulos + adaptadores).
- [x] Se mantuvo la compatibilidad con el código antiguo (mismos nombres/firmas; sin cambios en consumidores).
- [x] Se preparó una arquitectura funcional de carga de modelos GLB/glTF (registro, carga, validación, caché, errores, disposal; probada con loader falso).
- [x] Se contempló la gestión de rig, materiales y animaciones (inspección de esqueleto/animaciones, expectativas de validación, clonador inyectable, documentación de requisitos).
- [x] Se conservó el fallback actual (procedural intacto y por defecto; pipeline con aviso de error).
- [x] No se eliminaron funcionalidades existentes (diff revisado: solo extracción + adaptadores).
- [x] Se añadieron o ampliaron pruebas (21 nuevas; 4 aserciones re-apuntadas con cobertura igual o mayor).
- [x] Se ejecutaron las pruebas disponibles (40/40 + smoke de servidor + `node --check`).
- [x] Se documentaron los resultados (este informe).
- [x] No se modificó `main`.
- [x] No se integraron cambios de otras ramas sin revisión.

**Limitación honesta**: esto NO significa que el juego esté “completamente probado”: las
pruebas son unitarias/integración en Node. La verificación visual y de navegador sigue siendo
manual (§1.4), y el modelo humanoide real aún no existe en el repositorio (la Etapa 2 lo
requiere; no se fabricó ningún “modelo” con primitivas para simular avance).
