'use strict';

/**
 * El Castillo — Gestor de modelos humanoides (GLB/glTF).
 *
 * Responsabilidades:
 *  - Registrar modelos disponibles con su URL, transformación y expectativas de validación.
 *  - Cargar de forma perezosa, asíncrona y SIN duplicados (la promesa de carga se cachea).
 *  - Inspeccionar la estructura real del modelo: nodos, esqueletos, animaciones, materiales.
 *  - Validar que el modelo cumple lo esperado antes de entregarlo.
 *  - Instanciar copias marcadas como "recursos compartidos" para que la limpieza de escena
 *    no libere la caché (ver scene-manager.disposeScene y userData.elCastilloSharedModel).
 *  - Liberar memoria de forma explícita (dispose/disposeAll).
 *
 * GLTFLoader se inyecta o se importa de forma perezosa desde CDN (requiere import map
 * con el alias "three"; ver index.html). En Node no hay loader por defecto: las pruebas
 * inyectan uno falso con setLoader().
 */
(function attachModelManager(global) {
  const GLTFLOADER_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';
  const ID_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_-]{0,63}$/;
  const records = new Map();
  let loaderOverride = null;
  let clonerOverride = null;
  let activeCharacterModelId = null;

  function modelError(code, message, cause) {
    const error = new Error(message);
    error.code = code;
    if (cause) error.cause = cause;
    return error;
  }

  function assertSafeUrl(url) {
    if (typeof url !== 'string' || !url.trim()) {
      throw modelError('MODEL_INVALID_URL', 'La URL del modelo debe ser una cadena no vacía.');
    }
    const trimmed = url.trim();
    if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(trimmed)) {
      const scheme = trimmed.slice(0, trimmed.indexOf(':')).toLowerCase();
      const localHttp = scheme === 'http' && /^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(trimmed.slice(trimmed.indexOf(':') + 3));
      if (scheme !== 'https' && !localHttp) {
        throw modelError('MODEL_INVALID_URL', `Esquema de URL no permitido para modelos: «${scheme}:». Usa rutas relativas o https.`);
      }
    }
    return trimmed;
  }

  function normalizeTransform(transform) {
    const input = transform && typeof transform === 'object' ? transform : {};
    const scale = Number(input.scale);
    const rotationY = Number(input.rotationY);
    const position = Array.isArray(input.position) ? input.position.map(Number) : null;
    return {
      scale: Number.isFinite(scale) && scale > 0 ? Math.min(scale, 1000) : 1,
      rotationY: Number.isFinite(rotationY) ? rotationY : 0,
      position: position && position.length === 3 && position.every(Number.isFinite) ? position : [0, 0, 0]
    };
  }

  function normalizeExpectations(expect) {
    const input = expect && typeof expect === 'object' ? expect : {};
    const requiredNodes = (Array.isArray(input.requiredNodes) ? input.requiredNodes : [])
      .filter(name => typeof name === 'string' && name.trim())
      .map(name => name.trim())
      .slice(0, 64);
    const requiredAnimations = (Array.isArray(input.requiredAnimations) ? input.requiredAnimations : [])
      .filter(name => typeof name === 'string' && name.trim())
      .map(name => name.trim())
      .slice(0, 64);
    const minAnimations = Number(input.minAnimations);
    return {
      requiredNodes,
      requiredAnimations,
      requireSkeleton: !!input.requireSkeleton,
      minAnimations: Number.isFinite(minAnimations) && minAnimations > 0 ? Math.floor(minAnimations) : 0
    };
  }

  function collectMaterialResources(material, bag) {
    if (!material) return;
    const list = Array.isArray(material) ? material : [material];
    list.forEach(entry => {
      if (!entry) return;
      bag.materials.add(entry);
      Object.values(entry).forEach(value => { if (value && value.isTexture) bag.textures.add(value); });
    });
  }

  function disposeObjectResources(root) {
    const bag = { geometries: new Set(), materials: new Set(), textures: new Set() };
    if (root && typeof root.traverse === 'function') {
      root.traverse(object => {
        if (object.userData && object.userData.elCastilloSharedModel) return;
        if (object.geometry) bag.geometries.add(object.geometry);
        collectMaterialResources(object.material, bag);
      });
    }
    bag.textures.forEach(texture => { try { texture.dispose(); } catch (_) { /* ya liberada */ } });
    bag.materials.forEach(material => { try { material.dispose(); } catch (_) { /* ya liberado */ } });
    bag.geometries.forEach(geometry => { try { geometry.dispose(); } catch (_) { /* ya liberada */ } });
  }

  function markSharedResources(object, id) {
    if (object && typeof object.traverse === 'function') {
      object.traverse(node => {
        if (!node.userData) node.userData = {};
        node.userData.elCastilloSharedModel = id;
      });
    }
    return object;
  }

  function inspect(gltf) {
    if (!gltf || !gltf.scene || typeof gltf.scene.traverse !== 'function') {
      throw modelError('MODEL_INVALID', 'glTF inválido: falta scene.traverse (estructura de modelo no reconocida).');
    }
    const bag = { geometries: new Set(), materials: new Set(), textures: new Set() };
    const nodes = [];
    const skinnedMeshes = [];
    let boneCount = 0;
    gltf.scene.traverse(node => {
      if (node.name) nodes.push(node.name);
      if (node.isSkinnedMesh) {
        skinnedMeshes.push(node.name || '(sin nombre)');
        const bones = node.skeleton && Array.isArray(node.skeleton.bones) ? node.skeleton.bones.length : 0;
        boneCount = Math.max(boneCount, bones);
      }
      if (node.geometry) bag.geometries.add(node.geometry);
      collectMaterialResources(node.material, bag);
    });
    const animations = (Array.isArray(gltf.animations) ? gltf.animations : [])
      .map(clip => (clip && clip.name) ? clip.name : '(sin nombre)');
    return Object.freeze({
      nodeCount: nodes.length,
      nodes: Object.freeze(nodes.slice().sort()),
      skinnedMeshes: Object.freeze(skinnedMeshes.slice().sort()),
      boneCount,
      hasSkeleton: boneCount > 0,
      animations: Object.freeze(animations.slice().sort()),
      animationCount: animations.length,
      materialCount: bag.materials.size,
      textureCount: bag.textures.size,
      geometryCount: bag.geometries.size
    });
  }

  function validate(record, inspection) {
    const expect = record.expect;
    const errors = [];
    expect.requiredNodes.forEach(name => {
      if (inspection.nodes.indexOf(name) === -1) errors.push(`falta el nodo requerido «${name}»`);
    });
    if (expect.requireSkeleton && !inspection.hasSkeleton) {
      errors.push('no tiene esqueleto (SkinnedMesh con bones) y se exige rig');
    }
    if (inspection.animationCount < expect.minAnimations) {
      errors.push(`se exigen al menos ${expect.minAnimations} animaciones y el modelo tiene ${inspection.animationCount}`);
    }
    expect.requiredAnimations.forEach(name => {
      if (inspection.animations.indexOf(name) === -1) errors.push(`falta la animación requerida «${name}»`);
    });
    return Object.freeze({ valid: errors.length === 0, errors: Object.freeze(errors.slice()) });
  }

  async function defaultLoadGltf(url) {
    if (typeof document === 'undefined') {
      throw modelError('MODEL_NO_LOADER', 'GLTFLoader solo está disponible en el navegador; inyecta un loader con setLoader() en pruebas.');
    }
    let mod;
    try {
      mod = await import(GLTFLOADER_URL);
    } catch (err) {
      throw modelError('MODEL_NO_LOADER', 'No se pudo importar GLTFLoader desde el CDN (¿falta el import map de "three"?).', err);
    }
    const GLTFLoader = mod && mod.GLTFLoader;
    if (typeof GLTFLoader !== 'function') {
      throw modelError('MODEL_NO_LOADER', 'El módulo GLTFLoader no expone la clase GLTFLoader.');
    }
    return new GLTFLoader().loadAsync(url);
  }

  function register(id, config) {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
      throw modelError('MODEL_INVALID_ID', 'Identificador de modelo inválido (letras, dígitos, «_» y «-», máx. 64).');
    }
    if (records.has(id)) {
      throw modelError('MODEL_DUPLICATE', `El modelo «${id}» ya está registrado; usa unregister() antes de volver a registrarlo.`);
    }
    const input = config && typeof config === 'object' ? config : {};
    const url = assertSafeUrl(input.url);
    const record = {
      id,
      url,
      kind: typeof input.kind === 'string' && input.kind.trim() ? input.kind.trim() : 'character',
      label: typeof input.label === 'string' && input.label.trim() ? input.label.trim() : id,
      transform: normalizeTransform(input.transform),
      expect: normalizeExpectations(input.expect),
      source: null,
      inspection: null,
      validation: null,
      loadPromise: null
    };
    records.set(id, record);
    return { id: record.id, url: record.url, kind: record.kind };
  }

  function unregister(id) {
    const record = records.get(id);
    if (!record) return false;
    dispose(id);
    records.delete(id);
    if (activeCharacterModelId === id) activeCharacterModelId = null;
    return true;
  }

  async function load(id, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const record = records.get(id);
    if (!record) throw modelError('MODEL_UNKNOWN', `Modelo no registrado: «${id}».`);
    if (record.source && !opts.reload) return record;
    if (record.loadPromise && !opts.reload) return record.loadPromise;
    record.loadPromise = (async () => {
      const loader = loaderOverride || defaultLoadGltf;
      let gltf;
      try {
        gltf = await loader(record.url, record);
      } catch (err) {
        record.loadPromise = null;
        if (err && err.code) throw err;
        throw modelError('MODEL_LOAD_FAILED', `No se pudo cargar el modelo «${id}» desde ${record.url}: ${(err && err.message) || err}`, err);
      }
      let inspection;
      try {
        inspection = inspect(gltf);
      } catch (err) {
        record.loadPromise = null;
        throw err;
      }
      const validation = validate(record, inspection);
      if (!validation.valid && !opts.skipValidation) {
        record.loadPromise = null;
        disposeObjectResources(gltf.scene);
        throw modelError('MODEL_INVALID', `Modelo «${id}» no válido: ${validation.errors.join('; ')}.`);
      }
      record.source = gltf;
      record.inspection = inspection;
      record.validation = validation;
      record.loadPromise = null;
      return record;
    })();
    return record.loadPromise;
  }

  function getRecord(id) {
    return records.get(id) || null;
  }

  function isLoaded(id) {
    const record = records.get(id);
    return !!(record && record.source);
  }

  function list() {
    return [...records.values()].map(record => Object.freeze({
      id: record.id,
      url: record.url,
      kind: record.kind,
      label: record.label,
      loaded: !!record.source,
      inspection: record.inspection,
      validation: record.validation
    }));
  }

  function instantiate(id) {
    const record = records.get(id);
    if (!record) throw modelError('MODEL_UNKNOWN', `Modelo no registrado: «${id}».`);
    if (!record.source) throw modelError('MODEL_NOT_LOADED', `El modelo «${id}» no está cargado; llama a load() antes de instanciarlo.`);
    const source = record.source.scene;
    let object;
    if (clonerOverride) {
      object = clonerOverride(source, record);
    } else if (typeof source.clone === 'function') {
      object = source.clone(true);
    } else {
      object = source;
    }
    markSharedResources(object, id);
    return Object.freeze({
      object,
      animations: (Array.isArray(record.source.animations) ? record.source.animations : []).slice()
    });
  }

  async function instantiateAsync(id, options) {
    await load(id, options);
    return instantiate(id);
  }

  function dispose(id) {
    const record = records.get(id);
    if (!record) return false;
    if (record.source && record.source.scene) disposeObjectResources(record.source.scene);
    record.source = null;
    record.inspection = null;
    record.validation = null;
    record.loadPromise = null;
    return true;
  }

  function disposeAll() {
    let count = 0;
    for (const id of [...records.keys()]) if (dispose(id)) count += 1;
    return count;
  }

  function setLoader(fn) {
    if (fn !== null && typeof fn !== 'function') throw new TypeError('setLoader espera una función o null.');
    loaderOverride = fn;
  }

  function setCloner(fn) {
    if (fn !== null && typeof fn !== 'function') throw new TypeError('setCloner espera una función o null.');
    clonerOverride = fn;
  }

  function setCharacterModel(id) {
    if (id !== null && !records.has(id)) {
      throw modelError('MODEL_UNKNOWN', `No se puede activar el modelo no registrado «${id}».`);
    }
    activeCharacterModelId = id;
  }

  function getCharacterModelId() {
    return activeCharacterModelId;
  }

  const api = Object.freeze({
    GLTFLOADER_URL,
    register,
    unregister,
    load,
    instantiate,
    instantiateAsync,
    inspect,
    validate,
    getRecord,
    isLoaded,
    list,
    dispose,
    disposeAll,
    setLoader,
    setCloner,
    setCharacterModel,
    getCharacterModelId
  });
  global.ElCastilloModelManager = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
