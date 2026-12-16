'use strict';

/**
 * El Castillo — Pipeline de renderizado del personaje 3D.
 *
 * Orden de decisión:
 *  1. Si hay un modelo humanoide registrado y activo en ElCastilloModelManager → se intenta
 *     mostrar el modelo (carga validada, instancia marcada como recurso compartido).
 *  2. Si no hay modelo, o la carga/instancia falla → se notifica con onModelFallback y se
 *     usa el personaje procedural de respaldo (ElCastilloProceduralCharacter), que es el
 *     comportamiento histórico del juego.
 *  3. Si la generación de la sesión cambió o el contenedor ya no está conectado → false
 *     (el caller revierte a avatar 2D, igual que antes).
 *
 * Resultados: true = renderizado; false = cancelado (sesión/contenedor caducado);
 * null = sin modelo disponible → el caller debe usar el fallback procedural.
 */
(function attachCharacterRenderer(global) {
  function proceduralBuilder() {
    if (global.ElCastilloProceduralCharacter) return global.ElCastilloProceduralCharacter;
    if (typeof require === 'function') return require('../rendering/three/procedural-character-builder');
    throw new Error('procedural-character-builder no está cargado');
  }

  function notifyFallback(err, deps, modelId) {
    const detail = `modelo «${modelId}»: ${(err && err.message) || err}`;
    if (deps && typeof deps.onModelFallback === 'function') {
      try { deps.onModelFallback(err, modelId); return; } catch (_) { /* el aviso no debe romper el visor */ }
    }
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('Visor 3D de personaje: se usa el fallback procedural —', detail);
    }
  }

  async function renderModelCharacter(container, user, generation, deps) {
    const manager = deps.modelManager;
    if (!manager || typeof manager.load !== 'function') return null;
    const modelId = typeof deps.modelIdFor === 'function'
      ? deps.modelIdFor(user, manager)
      : (typeof manager.getCharacterModelId === 'function' ? manager.getCharacterModelId() : null);
    if (!modelId) return null;
    try {
      const THREE = await deps.viewport.loadThree();
      if (generation !== deps.getGeneration() || !container.isConnected) return false;
      const record = await manager.load(modelId);
      const instance = await manager.instantiateAsync(modelId);
      const { renderer, scene, camera } = deps.viewport.createScene(THREE, container);
      try {
        const root = new THREE.Group();
        const transform = (record && record.transform) || { scale: 1, rotationY: 0, position: [0, 0, 0] };
        if (transform.scale && transform.scale !== 1) root.scale.set(transform.scale, transform.scale, transform.scale);
        if (transform.rotationY) root.rotation.y = transform.rotationY;
        if (transform.position && transform.position.some(value => value)) {
          root.position.set(transform.position[0], transform.position[1], transform.position[2]);
        }
        root.add(instance.object);
        scene.add(root);
        deps.viewport.activateViewport(THREE, container, renderer, root, scene, camera, null);
        return true;
      } catch (err) {
        deps.viewport.disposeScene(renderer, scene);
        throw err;
      }
    } catch (err) {
      notifyFallback(err, deps, modelId);
      return null;
    }
  }

  async function renderCharacter(container, user, generation, deps) {
    if (!deps || !deps.viewport) throw new TypeError('renderCharacter requiere deps.viewport con loadThree/createScene/disposeScene/activateViewport.');
    const modelResult = await renderModelCharacter(container, user, generation, deps);
    if (modelResult === true || modelResult === false) return modelResult;
    const builder = (deps.renderProcedural && typeof deps.renderProcedural.render === 'function')
      ? deps.renderProcedural
      : proceduralBuilder();
    return builder.render(container, user, generation, deps);
  }

  const api = Object.freeze({ renderCharacter, renderModelCharacter });
  global.ElCastilloCharacterRenderer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
