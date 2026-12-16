'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const CharacterSystem = require('../character-system');
const CharacterViewer = require('../character-viewer');
const threeRuntime = require('../src/rendering/three/three-runtime');
const sceneManager = require('../src/rendering/three/scene-manager');
const viewportController = require('../src/rendering/three/viewport-controller');
const builder = require('../src/rendering/three/procedural-character-builder');
const modelManager = require('../src/rendering/model-manager');
const characterRenderer = require('../src/character/character-renderer');

// ---------------------------------------------------------------------------
// Fakes de entorno (DOM + THREE) para ejecutar el stack real de render en Node.
// ---------------------------------------------------------------------------

function makeVec3(x = 0, y = 0, z = 0) {
  return { x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }, copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; } };
}
function makeEuler(x = 0, y = 0, z = 0) { return { x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } }; }

class FakeObject3D {
  constructor() {
    this.type = this.constructor.name;
    this.children = [];
    this.parent = null;
    this.position = makeVec3();
    this.rotation = makeEuler();
    this.scale = makeVec3(1, 1, 1);
    this.userData = {};
    this.name = '';
  }
  add(...objects) { objects.forEach(object => { object.parent = this; this.children.push(object); }); return this; }
  remove(object) { const index = this.children.indexOf(object); if (index >= 0) this.children.splice(index, 1); object.parent = null; return this; }
  traverse(callback) { callback(this); this.children.forEach(child => child.traverse(callback)); }
  clone(recursive = true) {
    const copy = new this.constructor();
    if ('geometry' in this) copy.geometry = this.geometry;
    if ('material' in this) copy.material = this.material;
    copy.name = this.name;
    copy.position.set(this.position.x, this.position.y, this.position.z);
    copy.rotation.set(this.rotation.x, this.rotation.y, this.rotation.z);
    copy.scale.set(this.scale.x, this.scale.y, this.scale.z);
    copy.userData = { ...this.userData };
    if (recursive) this.children.forEach(child => copy.add(child.clone(true)));
    return copy;
  }
}

class FakeGeometry {
  constructor(...args) {
    this.type = this.constructor.name;
    this.parameters = { args: args.map(value => {
      if (value === null || ['number', 'string', 'boolean', 'undefined'].includes(typeof value)) return value;
      if (Array.isArray(value)) return 'Array';
      return (value && value.constructor && value.constructor.name) || 'object';
    }) };
    this.disposeCount = 0;
  }
  dispose() { this.disposeCount += 1; }
}
class FakeTexture { constructor() { this.isTexture = true; this.disposeCount = 0; } dispose() { this.disposeCount += 1; } }
class FakeMaterial {
  constructor(options = {}) { Object.assign(this, options); this.isMaterial = true; this.userData = {}; this.disposeCount = 0; }
  dispose() { this.disposeCount += 1; }
}

function makeCanvas(webgl) {
  const canvas = {
    width: 0,
    height: 0,
    parentNode: null,
    listeners: {},
    getContext(type) {
      if (type === '2d') return { textAlign: '', textBaseline: '', font: '', fillText() {} };
      if (webgl && (type === 'webgl2' || type === 'webgl')) return {};
      return null;
    },
    addEventListener() {},
    removeEventListener() {},
    setPointerCapture() {},
    remove() {
      if (!this.parentNode) return;
      const parent = this.parentNode;
      const index = parent.children.indexOf(this);
      if (index >= 0) parent.children.splice(index, 1);
      this.parentNode = null;
    }
  };
  return canvas;
}

function makeFakeTHREE() {
  class Scene extends FakeObject3D {}
  class Group extends FakeObject3D {}
  class Mesh extends FakeObject3D {
    constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; this.isMesh = true; }
  }
  class Sprite extends FakeObject3D { constructor(material) { super(); this.material = material; } }
  class Points extends FakeObject3D { constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; } }
  class PerspectiveCamera extends FakeObject3D {
    constructor(fov, aspect, near, far) { super(); this.fov = fov; this.aspect = aspect; this.near = near; this.far = far; }
    updateProjectionMatrix() { this.projectionUpdated = true; }
    lookAt() {}
  }
  class Light extends FakeObject3D { constructor(color, intensity, distance) { super(); this.color = color; this.intensity = intensity; this.distance = distance; } }
  class WebGLRenderer {
    constructor(options) {
      this.options = options;
      this.domElement = makeCanvas(true);
      this.renderCount = 0;
      this.disposed = false;
      this.lost = false;
    }
    setPixelRatio(value) { this.pixelRatio = value; }
    setSize(width, height) { this.width = width; this.height = height; }
    render() { this.renderCount += 1; }
    dispose() { this.disposed = true; }
    forceContextLoss() { this.lost = true; }
  }
  class Box3 {
    setFromObject() { return this; }
    isEmpty() { return false; }
    getSize(target) { return target.set(2, 4, 1); }
    getCenter(target) { return target.set(0, 1, 0); }
  }
  class BufferGeometry {
    constructor() { this.attributes = {}; this.userData = {}; this.disposeCount = 0; this.type = 'BufferGeometry'; }
    setAttribute(name, attribute) { this.attributes[name] = attribute; return this; }
    dispose() { this.disposeCount += 1; }
  }
  class CatmullRomCurve3 { constructor(points) { this.points = points; } }
  class Vector2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } }
  class Shape { constructor() { this.curves = []; } moveTo() {} lineTo() {} quadraticCurveTo() {} closePath() {} }
  class Float32BufferAttribute { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; } }

  const namedGeometry = name => { const C = class extends FakeGeometry {}; Object.defineProperty(C, 'name', { value: name }); return C; };

  return {
    SRGBColorSpace: 'srgb',
    DoubleSide: 2,
    MathUtils: { degToRad: degrees => degrees * Math.PI / 180 },
    Scene, Group, Mesh, Sprite, Points, PerspectiveCamera,
    HemisphereLight: class extends Light {}, DirectionalLight: class extends Light {}, PointLight: class extends Light {},
    WebGLRenderer, Box3, BufferGeometry, CatmullRomCurve3, Vector2, Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } }, Shape, Float32BufferAttribute,
    SphereGeometry: namedGeometry('SphereGeometry'),
    CapsuleGeometry: namedGeometry('CapsuleGeometry'),
    CylinderGeometry: namedGeometry('CylinderGeometry'),
    TorusGeometry: namedGeometry('TorusGeometry'),
    BoxGeometry: namedGeometry('BoxGeometry'),
    ConeGeometry: namedGeometry('ConeGeometry'),
    CircleGeometry: namedGeometry('CircleGeometry'),
    ShapeGeometry: namedGeometry('ShapeGeometry'),
    OctahedronGeometry: namedGeometry('OctahedronGeometry'),
    TubeGeometry: namedGeometry('TubeGeometry'),
    LatheGeometry: namedGeometry('LatheGeometry'),
    MeshStandardMaterial: class extends FakeMaterial {},
    MeshBasicMaterial: class extends FakeMaterial {},
    SpriteMaterial: class extends FakeMaterial {},
    PointsMaterial: class extends FakeMaterial {},
    CanvasTexture: class extends FakeTexture {}
  };
}

function makeContainer() {
  return {
    clientWidth: 320,
    clientHeight: 400,
    isConnected: true,
    children: [],
    replaceChildren(...nodes) {
      this.children.forEach(node => { node.parentNode = null; });
      this.children = nodes;
      nodes.forEach(node => { node.parentNode = this; });
    }
  };
}

function installEnv(t, options = {}) {
  const env = {
    compact: !!options.compact,
    webgl: options.webgl !== false,
    documentListeners: {},
    rafQueue: new Map(),
    rafId: 0,
    resizeObservers: []
  };
  const previous = {
    window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
    document: Object.getOwnPropertyDescriptor(globalThis, 'document'),
    ResizeObserver: Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver'),
    requestAnimationFrame: Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame'),
    cancelAnimationFrame: Object.getOwnPropertyDescriptor(globalThis, 'cancelAnimationFrame')
  };
  const documentFake = {
    hidden: false,
    createElement: () => makeCanvas(env.webgl),
    addEventListener(event, handler) { (env.documentListeners[event] = env.documentListeners[event] || []).push(handler); },
    removeEventListener(event, handler) {
      const list = env.documentListeners[event] || [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    }
  };
  const windowFake = {
    devicePixelRatio: 2,
    matchMedia: () => ({ matches: env.compact }),
    addEventListener() {},
    removeEventListener() {},
    ResizeObserver: class { constructor(callback) { this.callback = callback; env.resizeObservers.push(this); } observe() {} disconnect() { this.disconnected = true; } }
  };
  if (env.webgl) windowFake.WebGLRenderingContext = function WebGLRenderingContext() {};
  globalThis.window = windowFake;
  globalThis.document = documentFake;
  globalThis.ResizeObserver = windowFake.ResizeObserver;
  globalThis.requestAnimationFrame = callback => { env.rafId += 1; env.rafQueue.set(env.rafId, callback); return env.rafId; };
  globalThis.cancelAnimationFrame = id => { env.rafQueue.delete(id); };
  t.after(() => {
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  env.now = 1000;
  env.flushFrames = (count = 3) => {
    let rendered = 0;
    for (let i = 0; i < count; i += 1) {
      const entry = env.rafQueue.entries().next();
      if (entry.done) break;
      const [id, callback] = entry.value;
      env.rafQueue.delete(id);
      env.now += 100;
      callback(env.now);
      rendered += 1;
    }
    return rendered;
  };
  env.THREE = makeFakeTHREE();
  return env;
}

function legacyUser(overrides = {}) {
  return {
    id: 4242,
    username: 'Ariadna',
    house: 'gryffindor',
    is_npc: false,
    look: {
      skin: 2, hair: 4, hairColor: 6, eyeColor: 3, eyes: 2,
      features: 1, clothing: 5, style: 'rizado', facialHair: 'none', pacifier: false
    },
    wand: { core: 'fenix', wood: 'roble', length: 30, chosenAt: 1234 },
    pet: 'lechuza',
    unlockedCosmetics: ['gafas_harry', 'bufanda_weasley'],
    equippedCosmetics: ['gafas_harry'],
    inv: { potion: 2 },
    ...overrides
  };
}

function baseDeps(env, hooks = {}) {
  const cleanups = hooks.cleanups || [];
  return {
    viewport: {
      loadThree: async () => env.THREE,
      createScene: sceneManager.createScene,
      disposeScene: sceneManager.disposeScene,
      activateViewport: (THREE, container, renderer, root, scene, camera, animateMagic) => {
        if (hooks.onActivate) hooks.onActivate({ root, scene, camera, renderer });
        return viewportController.activate({
          THREE, container, renderer, root, scene, camera, animateMagic,
          registerCleanup: cleanup => cleanups.push(cleanup),
          disposeScene: sceneManager.disposeScene
        });
      }
    },
    getGeneration: () => (hooks.getGeneration ? hooks.getGeneration() : 0),
    palettes: {
      skin: ['#f6d7bd', '#e8b98f', '#c98e63', '#9a6440', '#6b4128'],
      hair: ['#1d1a22', '#5a3820', '#e0b552', '#c4472d', '#ffffff', '#c0c0c0', '#ff69b4', '#4a6ee0', '#2f9a5d', '#9a5ec4'],
      eye: ['#3a2a1d', '#2f6bd0', '#2f9a5d', '#7a8a96', '#e8b930', '#c43b34', '#9a5ec4']
    },
    profileWoodColor: () => '#70401f',
    wandCoreOf: user => (user && user.wand && user.wand.core) || null,
    viewerProfile: user => CharacterViewer.toViewerProfile(user, hooks.pose || 'neutral'),
    modelManager,
    cleanups
  };
}

function collectResources(root) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse(object => {
    if (object.userData && object.userData.elCastilloSharedModel) return;
    if (object.geometry) geometries.add(object.geometry);
    const list = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
    list.forEach(material => {
      materials.add(material);
      Object.values(material).forEach(value => { if (value && value.isTexture) textures.add(value); });
    });
  });
  return { geometries, materials, textures };
}

// ---------------------------------------------------------------------------
// Cableado de index.html hacia los módulos nuevos
// ---------------------------------------------------------------------------

test('index.html carga los módulos de renderizado en orden y conserva los adaptadores públicos', () => {
  const client = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const scripts = [...client.matchAll(/<script src="([^"]+)"><\/script>/g)].map(match => match[1]);
  const order = [
    '/character-system.js',
    '/character-viewer.js',
    '/character-editor.js',
    '/src/rendering/three/three-runtime.js',
    '/src/rendering/three/scene-manager.js',
    '/src/rendering/three/viewport-controller.js',
    '/src/rendering/three/procedural-character-builder.js',
    '/src/rendering/model-manager.js',
    '/src/character/character-renderer.js'
  ];
  let cursor = -1;
  for (const script of order) {
    const index = scripts.indexOf(script);
    assert.ok(index > cursor, `el script ${script} debe cargarse después de ${order[order.indexOf(script) - 1]}`);
    cursor = index;
  }
  const importMapAt = client.indexOf('<script type="importmap">');
  const rendererScriptAt = client.indexOf('/src/character/character-renderer.js');
  const mainInlineAt = client.lastIndexOf('<script>');
  assert.ok(importMapAt > 0 && importMapAt < mainInlineAt, 'el import map debe preceder al script principal');
  assert.match(client, /"three":"https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.160\.0\/build\/three\.module\.min\.js"/);
  assert.match(client, /"three\/addons\/":"https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.160\.0\/examples\/jsm\/"/);
  assert.ok(rendererScriptAt < mainInlineAt, 'los módulos deben cargarse antes del script principal');
  // Adaptadores: mismos nombres públicos que antes de la Etapa 1.
  for (const adapter of [
    'function loadThreeForProfile(){return ElCastilloThreeRuntime.load();}',
    'function disposeProfileScene(renderer,scene){ElCastilloSceneManager.disposeScene(renderer,scene);}',
    'function renderCharacter3D(container,user,generation=profile3DGeneration){',
    'async function renderWand3D(container,wand,generation=profile3DGeneration){',
    'registerCleanup:fn=>profile3DCleanups.add(fn)'
  ]) assert.ok(client.includes(adapter), `falta el adaptador: ${adapter}`);
  // La construcción geométrica ya no vive inline en index.html.
  assert.doesNotMatch(client, /new THREE\./);
  assert.doesNotMatch(client, /frameInterval=compact/);
});

// ---------------------------------------------------------------------------
// three-runtime: carga de three.js y detección de capacidades
// ---------------------------------------------------------------------------

test('three-runtime resuelve THREE ya cargado y detecta WebGL y dispositivos compactos', async t => {
  installEnv(t, {});
  const fakeThree = makeFakeTHREE();
  globalThis.THREE = fakeThree;
  t.after(() => { delete globalThis.THREE; });
  assert.equal(await threeRuntime.loadThree(), fakeThree, 'reutiliza THREE sin volver a importar');
  assert.equal(threeRuntime.isWebGLAvailable(), true);
  assert.equal(threeRuntime.isCompactDevice(), false);
  assert.equal(threeRuntime.THREE_MODULE_URL, 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js');
});

test('three-runtime reporta WebGL no disponible sin lanzar excepciones', async t => {
  installEnv(t, { webgl: false });
  assert.equal(threeRuntime.isWebGLAvailable(), false);
  globalThis.window.matchMedia = () => ({ matches: true });
  assert.equal(threeRuntime.isCompactDevice(), true);
  globalThis.window.matchMedia = () => { throw new Error('matchMedia roto'); };
  assert.equal(threeRuntime.isCompactDevice(), false, 'un error en matchMedia no rompe la detección');
});

// ---------------------------------------------------------------------------
// scene-manager: creación y liberación de escenas
// ---------------------------------------------------------------------------

test('scene-manager crea renderer, escena, cámara e iluminación y aplica límites de dispositivo', async t => {
  const env = installEnv(t, {});
  const container = makeContainer();
  const { renderer, scene, camera } = sceneManager.createScene(env.THREE, container);
  assert.equal(camera.fov, 34);
  assert.equal(renderer.pixelRatio, 1.5, 'ratio limitado a 1.5 en escritorio');
  assert.equal(renderer.options.antialias, true);
  assert.ok(renderer.options.powerPreference === 'low-power');
  let lights = 0;
  scene.traverse(object => { if (object.isLight || object.color !== undefined && object.intensity !== undefined && !object.geometry) lights += 1; });
  assert.equal(lights, 3, 'hemisphere + direccional + puntual');
  assert.equal(container.children[0], renderer.domElement, 'el canvas se inserta en el contenedor');
});

test('scene-manager lanza error claro sin WebGL y respeta dispositivos compactos', async t => {
  const compactEnv = installEnv(t, { compact: true });
  const { renderer } = sceneManager.createScene(compactEnv.THREE, makeContainer());
  assert.equal(renderer.pixelRatio, 1.15, 'ratio reducido en móvil');
  assert.equal(renderer.options.antialias, false, 'antialias desactivado en móvil');
  delete globalThis.window.WebGLRenderingContext;
  assert.throws(() => sceneManager.createScene(compactEnv.THREE, makeContainer()), /WebGL no está disponible/);
});

test('scene-manager libera geometrías, materiales y texturas una sola vez y respeta recursos compartidos', async t => {
  const env = installEnv(t, {});
  const { renderer, scene } = sceneManager.createScene(env.THREE, makeContainer());
  const localGeometry = new env.THREE.SphereGeometry(1, 8, 8);
  const localTexture = new env.THREE.CanvasTexture();
  const localMaterial = new env.THREE.MeshStandardMaterial({ map: localTexture });
  const localMesh = new env.THREE.Mesh(localGeometry, localMaterial);
  const sharedGeometry = new env.THREE.BoxGeometry(1, 1, 1);
  const sharedMaterial = new env.THREE.MeshStandardMaterial({});
  const sharedMesh = new env.THREE.Mesh(sharedGeometry, sharedMaterial);
  sharedMesh.userData.elCastilloSharedModel = 'hero_glb';
  scene.add(localMesh, sharedMesh);
  sceneManager.disposeScene(renderer, scene);
  assert.equal(localGeometry.disposeCount, 1);
  assert.equal(localMaterial.disposeCount, 1);
  assert.equal(localTexture.disposeCount, 1);
  assert.equal(sharedGeometry.disposeCount, 0, 'los recursos del modelo GLB no se liberan desde la escena');
  assert.equal(sharedMaterial.disposeCount, 0);
  assert.equal(renderer.disposed, true);
  assert.equal(renderer.lost, true);
  assert.doesNotThrow(() => sceneManager.disposeScene(renderer, scene), 'una segunda limpieza es segura (el flujo real solo limpia una vez por sesión)');
});

// ---------------------------------------------------------------------------
// viewport-controller: bucle, entradas, resize y limpieza
// ---------------------------------------------------------------------------

test('viewport-controller anima, redimensiona y limpia todo lo registrado', async t => {
  const env = installEnv(t, {});
  const container = makeContainer();
  const { renderer, scene, camera } = sceneManager.createScene(env.THREE, container);
  const root = new env.THREE.Group();
  scene.add(root);
  const registered = [];
  let animated = 0;
  viewportController.activate({
    THREE: env.THREE, container, renderer, root, scene, camera,
    animateMagic: () => { animated += 1; },
    registerCleanup: cleanup => registered.push(cleanup),
    disposeScene: sceneManager.disposeScene
  });
  assert.equal(registered.length, 1, 'la limpieza queda registrada para cleanupProfile3D');
  assert.equal((env.documentListeners.visibilitychange || []).length, 1);
  env.flushFrames(4);
  assert.ok(renderer.renderCount >= 2, 'el bucle renderiza tras el intervalo de frames');
  assert.ok(animated >= 2, 'animateMagic se ejecuta junto al render');
  const rotationBefore = root.rotation.y;
  env.flushFrames(1);
  assert.ok(root.rotation.y > rotationBefore, 'la escena gira suavemente sin arrastre');
  container.clientWidth = 640;
  env.resizeObservers[0].callback();
  assert.equal(camera.aspect, 1.6, 'el resize recalcula la relación de aspecto (640/400)');
  assert.ok(camera.projectionUpdated);
  const localGeometry = new env.THREE.SphereGeometry(1, 8, 8);
  const localMaterial = new env.THREE.MeshStandardMaterial({});
  root.add(new env.THREE.Mesh(localGeometry, localMaterial));
  const cleanup = registered[0];
  cleanup();
  cleanup();
  assert.equal(localGeometry.disposeCount, 1, 'las geometrías de la escena se liberan una sola vez');
  assert.equal(localMaterial.disposeCount, 1);
  assert.equal(renderer.disposed, true, 'el renderer se libera');
  assert.equal((env.documentListeners.visibilitychange || []).length, 0, 'los listeners se retiran');
  assert.equal(env.rafQueue.size, 0, 'la animación se cancela');
  assert.ok(env.resizeObservers[0].disconnected, 'el observer de resize se desconecta');
});

// ---------------------------------------------------------------------------
// procedural-character-builder: personaje y varita con el stack real
// ---------------------------------------------------------------------------

test('el constructor procedural dibuja un personaje legacy con el stack real y libera al limpiar', async t => {
  const env = installEnv(t, {});
  const container = makeContainer();
  const deps = baseDeps(env, {});
  const ok = await builder.render(container, legacyUser(), 0, deps);
  assert.equal(ok, true);
  assert.equal(container.children.length, 1, 'el canvas queda montado');
  assert.equal(deps.cleanups.length, 1);
  let meshCount = 0;
  // capturar la escena a través de la activación
  const captured = {};
  const deps2 = baseDeps(env, { onActivate: scene => Object.assign(captured, scene) });
  assert.equal(await builder.render(container, legacyUser(), 0, deps2), true);
  captured.root.traverse(object => { if (object.geometry) meshCount += 1; });
  assert.ok(meshCount > 45, `el personaje procedural construye la malla completa (nodos con geometría: ${meshCount})`);
  env.flushFrames(2);
  assert.ok(captured.renderer.renderCount >= 1, 'el visor entra en el bucle de render');
  const before = collectResources(captured.root);
  assert.ok(before.geometries.size > 10 && before.materials.size > 5);
  deps2.cleanups[0]();
  for (const geometry of before.geometries) assert.equal(geometry.disposeCount, 1, 'todas las geometrías se liberan');
  for (const material of before.materials) assert.equal(material.disposeCount, 1, 'todos los materiales se liberan');
  for (const texture of before.textures) assert.equal(texture.disposeCount, 1, 'todas las texturas se liberan');
  assert.equal(captured.renderer.disposed, true);
});

test('el constructor procedural consume datos v2 (cuerpo, rostro, cabello y vestimenta) y aplica poses', async t => {
  const env = installEnv(t, {});
  const container = makeContainer();
  const base = CharacterSystem.normalizeUser(legacyUser());
  const modern = CharacterSystem.normalizeUser({
    ...base,
    characterSystem: {
      ...base.characterSystem,
      body: { ...base.characterSystem.body, base: 'robusta', height: 84, build: 71, shoulders: 66 },
      face: { ...base.characterSystem.face, expression: 'sorprendida', eyes: { ...base.characterSystem.face.eyes, size: 78 } },
      hair: { ...base.characterSystem.hair, styleId: 'french_braid', styleIndex: 14, color: 7, bangs: { enabled: true, type: 'cortina' } },
      wardrobe: { ...base.characterSystem.wardrobe, layers: { ...base.characterSystem.wardrobe.layers, robe: 'tunica_gala', neckwear: 'bufanda_weasley' } }
    }
  });
  const captured = {};
  const deps = baseDeps(env, { onActivate: scene => Object.assign(captured, scene) });
  assert.equal(await builder.render(container, modern, 0, deps), true);
  assert.ok(captured.root, 'la escena v2 se construyó');
  let meshCount = 0;
  captured.root.traverse(object => { if (object.geometry) meshCount += 1; });
  assert.ok(meshCount > 60);

  // La pose llega al constructor: "celebrando" cierra los ojos y reduce piezas faciales.
  const capturedNeutral = {};
  const neutralDeps = baseDeps(env, { onActivate: scene => Object.assign(capturedNeutral, scene), pose: 'neutral' });
  await builder.render(container, modern, 0, neutralDeps);
  let neutralMeshes = 0;
  capturedNeutral.root.traverse(object => { if (object.geometry) neutralMeshes += 1; });
  const capturedCelebrating = {};
  const celebratingDeps = baseDeps(env, { onActivate: scene => Object.assign(capturedCelebrating, scene), pose: 'celebrando' });
  await builder.render(container, modern, 0, celebratingDeps);
  let celebratingMeshes = 0;
  capturedCelebrating.root.traverse(object => { if (object.geometry) celebratingMeshes += 1; });
  assert.ok(neutralMeshes > celebratingMeshes, 'la pose "celebrando" cierra los ojos y cambia la malla facial');
});

test('el constructor procedural cancela con generación caducada y degrada sin WebGL', async t => {
  const env = installEnv(t, {});
  const container = makeContainer();
  const stale = baseDeps(env, { getGeneration: () => 7 });
  assert.equal(await builder.render(container, legacyUser(), 6, stale), false, 'generación caducada → false sin montar escena');
  assert.equal(container.children.length, 0);
  assert.equal(stale.cleanups.length, 0);

  delete globalThis.window.WebGLRenderingContext;
  const noWebglDeps = baseDeps(env, {});
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(' '));
  t.after(() => { console.warn = originalWarn; });
  assert.equal(await builder.render(makeContainer(), legacyUser(), 0, noWebglDeps), false, 'sin WebGL → false (el caller cae a avatar 2D)');
  assert.ok(warnings.some(message => message.includes('modo 2D')), 'el aviso de fallback a 2D se emite');
});

test('el constructor procedural dibuja la varita 3D con partículas y núcleo', async t => {
  const env = installEnv(t, {});
  const container = makeContainer();
  const captured = {};
  const deps = baseDeps(env, { onActivate: scene => Object.assign(captured, scene) });
  assert.equal(await builder.renderWand(container, { core: 'dragon', wood: 'tejo', length: 33 }, 0, deps), true);
  let points = 0;
  let geometries = 0;
  captured.root.traverse(object => {
    if (object.geometry) geometries += 1;
    if (object.children && object.children.some(child => child.type === 'Points')) points += 1;
  });
  assert.ok(geometries >= 3, 'fusto, anillos y punta');
  assert.ok(points >= 1, 'nube de partículas del núcleo');
  env.flushFrames(2);
  assert.ok(captured.renderer.renderCount >= 1);
  deps.cleanups[0]();
  assert.equal(captured.renderer.disposed, true);
});

// ---------------------------------------------------------------------------
// model-manager: registro, carga, validación, caché y liberación GLB/glTF
// ---------------------------------------------------------------------------

function fakeGltf(options = {}) {
  const scene = new FakeObject3D();
  const nodes = options.nodes || ['Armature', 'Hips', 'Spine'];
  const root = new FakeObject3D();
  root.name = nodes[0];
  scene.add(root);
  nodes.slice(1).forEach(name => { const node = new FakeObject3D(); node.name = name; root.add(node); });
  const geometry = new FakeGeometry();
  const material = new FakeMaterial({ map: new FakeTexture() });
  const mesh = new FakeObject3D();
  mesh.name = 'Body';
  mesh.geometry = geometry;
  mesh.material = material;
  if (options.skeleton) {
    mesh.isSkinnedMesh = true;
    mesh.skeleton = { bones: Array.from({ length: options.skeleton }, (_, index) => ({ name: `Bone${index}` })) };
  }
  root.add(mesh);
  const animations = (options.animations || []).map(name => ({ name }));
  return { scene, animations, geometry, material };
}

test('model-manager valida registros, URLs inseguras y duplicados', () => {
  assert.throws(() => modelManager.register('', { url: '/models/a.glb' }), /Identificador de modelo inválido/);
  assert.throws(() => modelManager.register('bad id!', { url: '/models/a.glb' }), /Identificador de modelo inválido/);
  assert.throws(() => modelManager.register('xss', { url: 'javascript:alert(1)' }), /Esquema de URL no permitido/);
  assert.throws(() => modelManager.register('insecure', { url: 'http://evil.example/x.glb' }), /Esquema de URL no permitido/);
  const id = `reg_${Date.now().toString(36)}`;
  const registered = modelManager.register(id, { url: '/models/hero.glb', label: 'Héroe', transform: { scale: 2, rotationY: 0.5 }, expect: { requiredNodes: ['Hips'], requireSkeleton: true } });
  assert.equal(registered.url, '/models/hero.glb');
  assert.throws(() => modelManager.register(id, { url: '/models/other.glb' }), /ya está registrado/);
  const record = modelManager.getRecord(id);
  assert.equal(record.transform.scale, 2);
  assert.equal(record.transform.rotationY, 0.5);
  assert.equal(record.expect.requireSkeleton, true);
  modelManager.unregister(id);
  assert.equal(modelManager.getRecord(id), null);
});

test('model-manager carga una sola vez, inspecciona estructura y valida expectativas', async () => {
  const id = `load_${Date.now().toString(36)}`;
  modelManager.register(id, {
    url: '/models/hero.glb',
    expect: { requiredNodes: ['Hips', 'Spine'], requireSkeleton: true, minAnimations: 1, requiredAnimations: ['idle'] }
  });
  let calls = 0;
  const gltf = fakeGltf({ nodes: ['Armature', 'Hips', 'Spine'], skeleton: 12, animations: ['idle', 'walk'] });
  modelManager.setLoader(async () => { calls += 1; return gltf; });
  try {
    const [first, second] = await Promise.all([modelManager.load(id), modelManager.load(id)]);
    assert.equal(calls, 1, 'cargas concurrentes comparten la misma promesa');
    assert.equal(first, second);
    assert.equal(await modelManager.load(id), first, 'la carga secundaria reutiliza la caché');
    assert.equal(calls, 1, 'no se vuelve a descargar el mismo recurso');
    const record = modelManager.getRecord(id);
    assert.equal(record.inspection.nodeCount, 4);
    assert.ok(record.inspection.nodes.includes('Hips'));
    assert.equal(record.inspection.hasSkeleton, true);
    assert.equal(record.inspection.boneCount, 12);
    assert.deepEqual([...record.inspection.animations], ['idle', 'walk']);
    assert.equal(record.inspection.materialCount, 1);
    assert.equal(record.inspection.textureCount, 1);
    assert.deepEqual(record.validation, { valid: true, errors: [] });
    assert.equal(modelManager.isLoaded(id), true);

    const instance = modelManager.instantiate(id);
    assert.ok(instance.object.userData.elCastilloSharedModel, 'la instancia queda marcada como recurso compartido');
    assert.equal(instance.animations.length, 2);
    assert.notEqual(instance.object, gltf.scene, 'la instancia es una copia, no la fuente cacheada');
    assert.equal(instance.object.children[0].children[2].geometry, gltf.scene.children[0].children[2].geometry, 'por defecto comparte geometría con la caché (marcada para no liberarla)');
  } finally {
    modelManager.setLoader(null);
    modelManager.unregister(id);
  }
});

test('model-manager rechaza modelos inválidos, libera lo cargado y permite reintentar', async () => {
  const id = `invalid_${Date.now().toString(36)}`;
  modelManager.register(id, { url: '/models/broken.glb', expect: { requiredNodes: ['Hips_Missing'], requireSkeleton: true } });
  let calls = 0;
  modelManager.setLoader(async () => { calls += 1; return fakeGltf({ nodes: ['Solo'], animations: [] }); });
  try {
    await assert.rejects(() => modelManager.load(id), error => error.code === 'MODEL_INVALID' && /Hips_Missing/.test(error.message));
    const record = modelManager.getRecord(id);
    assert.equal(record.source, null, 'el modelo inválido no queda en caché');
    assert.equal(record.loadPromise, null, 'el fallo limpia la promesa para poder reintentar');
    await assert.rejects(() => modelManager.load(id), error => error.code === 'MODEL_INVALID');
    assert.equal(calls, 2, 'tras un fallo se puede reintentar la carga');
  } finally {
    modelManager.setLoader(null);
    modelManager.unregister(id);
  }
});

test('model-manager envuelve errores de carga y distingue loader ausente en Node', async () => {
  const id = `fail_${Date.now().toString(36)}`;
  modelManager.register(id, { url: '/models/missing.glb' });
  modelManager.setLoader(async () => { throw new Error('404 de red'); });
  try {
    await assert.rejects(() => modelManager.load(id), error => {
      assert.equal(error.code, 'MODEL_LOAD_FAILED');
      assert.match(error.message, /404 de red/);
      assert.ok(error.cause, 'el error original se conserva como causa');
      return true;
    });
  } finally {
    modelManager.setLoader(null);
    modelManager.unregister(id);
  }
  const id2 = `noloader_${Date.now().toString(36)}`;
  modelManager.register(id2, { url: '/models/x.glb' });
  try {
    await assert.rejects(() => modelManager.load(id2), error => error.code === 'MODEL_NO_LOADER' && /navegador/.test(error.message));
  } finally {
    modelManager.unregister(id2);
  }
  await assert.rejects(() => modelManager.load('no_existe'), error => error.code === 'MODEL_UNKNOWN');
});

test('model-manager libera recursos con dispose/disposeAll y administra el modelo activo', async () => {
  const id = `dispose_${Date.now().toString(36)}`;
  modelManager.register(id, { url: '/models/hero.glb' });
  const gltf = fakeGltf({ nodes: ['Hips'], skeleton: 4 });
  modelManager.setLoader(async () => gltf);
  try {
    await modelManager.load(id);
    assert.equal(modelManager.dispose(id), true);
    assert.equal(gltf.geometry.disposeCount, 1, 'la geometría cacheada se libera');
    assert.equal(gltf.material.disposeCount, 1);
    assert.equal(modelManager.isLoaded(id), false);
    assert.equal(modelManager.dispose(id), true, 'dispose sobre recurso ya limpio es seguro');
    await modelManager.load(id);
    assert.equal(modelManager.disposeAll(), 1);
    assert.equal(modelManager.list().find(item => item.id === id).loaded, false);
  } finally {
    modelManager.setLoader(null);
    modelManager.unregister(id);
  }

  const id2 = `active_${Date.now().toString(36)}`;
  modelManager.register(id2, { url: '/models/active.glb' });
  try {
    assert.throws(() => modelManager.setCharacterModel('no_register'), /no registrado/);
    modelManager.setCharacterModel(id2);
    assert.equal(modelManager.getCharacterModelId(), id2);
    modelManager.setCharacterModel(null);
    assert.equal(modelManager.getCharacterModelId(), null);
    modelManager.setCharacterModel(id2);
    modelManager.unregister(id2);
    assert.equal(modelManager.getCharacterModelId(), null, 'desregistrar limpia el modelo activo');
  } finally {
    modelManager.setCharacterModel(null);
  }
});

test('model-manager inyecta clonador personalizado (preparado para SkeletonUtils)', async () => {
  const id = `clone_${Date.now().toString(36)}`;
  modelManager.register(id, { url: '/models/rigged.glb' });
  const gltf = fakeGltf({ nodes: ['Hips'], skeleton: 8 });
  modelManager.setLoader(async () => gltf);
  let clonerCalls = 0;
  modelManager.setCloner(source => { clonerCalls += 1; return source.clone(true); });
  try {
    const instance = await modelManager.instantiateAsync(id);
    assert.equal(clonerCalls, 1);
    assert.ok(instance.object);
    assert.equal(instance.object.userData.elCastilloSharedModel, id);
  } finally {
    modelManager.setCloner(null);
    modelManager.setLoader(null);
    modelManager.unregister(id);
  }
});

// ---------------------------------------------------------------------------
// character-renderer: pipeline modelo → fallback procedural
// ---------------------------------------------------------------------------

test('el pipeline usa el fallback procedural cuando no hay modelo activo', async t => {
  const env = installEnv(t, {});
  const container = makeContainer();
  let proceduralCalls = 0;
  const deps = baseDeps(env, {});
  deps.renderProcedural = { render: async () => { proceduralCalls += 1; return 'PROCEDURAL'; } };
  const previousActive = modelManager.getCharacterModelId();
  modelManager.setCharacterModel(null);
  t.after(() => modelManager.setCharacterModel(previousActive));
  const result = await characterRenderer.renderCharacter(container, legacyUser(), 0, deps);
  assert.equal(result, 'PROCEDURAL');
  assert.equal(proceduralCalls, 1);
});

test('el pipeline muestra el modelo GLB registrado y respeta su transformación', async t => {
  const env = installEnv(t, {});
  const container = makeContainer();
  const id = `pipeline_${Date.now().toString(36)}`;
  modelManager.register(id, { url: '/models/hero.glb', transform: { scale: 2, rotationY: 0.4, position: [0, 1, 0] } });
  const gltf = fakeGltf({ nodes: ['Hips'], skeleton: 6, animations: ['idle'] });
  modelManager.setLoader(async () => gltf);
  const previousActive = modelManager.getCharacterModelId();
  modelManager.setCharacterModel(id);
  let proceduralCalls = 0;
  let fallbackCalls = 0;
  const captured = {};
  const deps = baseDeps(env, { onActivate: scene => Object.assign(captured, scene) });
  deps.renderProcedural = { render: async () => { proceduralCalls += 1; return 'PROCEDURAL'; } };
  deps.onModelFallback = () => { fallbackCalls += 1; };
  try {
    const result = await characterRenderer.renderCharacter(container, legacyUser(), 0, deps);
    assert.equal(result, true, 'el modelo se renderiza');
    assert.equal(proceduralCalls, 0, 'el fallback procedural no se invoca');
    assert.equal(fallbackCalls, 0);
    assert.equal(captured.root.scale.x, 2, 'escala del registro aplicada');
    assert.equal(captured.root.rotation.y, 0.4, 'rotación del registro aplicada');
    assert.equal(captured.root.position.y, 1, 'posición del registro aplicada');
    const instanceNode = captured.root.children[0];
    assert.equal(instanceNode.userData.elCastilloSharedModel, id);
    // La limpieza de escena NO debe liberar la caché del modelo.
    sceneManager.disposeScene(captured.renderer, captured.scene);
    assert.equal(gltf.geometry.disposeCount, 0, 'la caché del modelo sobrevive a la limpieza de escena');
    assert.equal(gltf.material.disposeCount, 0, 'los materiales cacheados sobreviven');
    assert.equal(modelManager.isLoaded(id), true);
  } finally {
    modelManager.setLoader(null);
    modelManager.unregister(id);
    modelManager.setCharacterModel(previousActive);
  }
});

test('el pipeline cae al procedural si el modelo falla y cancela con generación caducada', async t => {
  const env = installEnv(t, {});
  const container = makeContainer();
  const id = `fallback_${Date.now().toString(36)}`;
  modelManager.register(id, { url: '/models/broken.glb' });
  modelManager.setLoader(async () => { throw new Error('GLB corrupto'); });
  const previousActive = modelManager.getCharacterModelId();
  modelManager.setCharacterModel(id);
  const fallbackErrors = [];
  let proceduralCalls = 0;
  const deps = baseDeps(env, {});
  deps.onModelFallback = error => fallbackErrors.push(error);
  deps.renderProcedural = { render: async () => { proceduralCalls += 1; return 'PROCEDURAL'; } };
  try {
    const result = await characterRenderer.renderCharacter(container, legacyUser(), 0, deps);
    assert.equal(result, 'PROCEDURAL', 'si el modelo falla se usa el personaje procedural');
    assert.equal(proceduralCalls, 1);
    assert.equal(fallbackErrors.length, 1);
    assert.match(fallbackErrors[0].message, /GLB corrupto/);

    // Generación caducada dentro del intento de modelo → false sin tocar el procedural.
    const staleDeps = baseDeps(env, { getGeneration: () => 9 });
    staleDeps.renderProcedural = { render: async () => { throw new Error('no debería llamarse'); } };
    modelManager.setLoader(async () => gltfOk());
    const staleResult = await characterRenderer.renderCharacter(container, legacyUser(), 8, staleDeps);
    assert.equal(staleResult, false);
  } finally {
    modelManager.setLoader(null);
    modelManager.unregister(id);
    modelManager.setCharacterModel(previousActive);
  }
  function gltfOk() { return fakeGltf({ nodes: ['Hips'] }); }
});

test('la integración completa: login-state de personaje → visor 3D → limpieza no rompe datos', async t => {
  const env = installEnv(t, {});
  const container = makeContainer();
  // 1) Migración y validación del usuario (persistencia intacta).
  const migrated = CharacterSystem.normalizeUser(legacyUser());
  assert.deepEqual(CharacterSystem.validateUser(migrated), { valid: true, errors: [] });
  // 2) Proyección al visor.
  const profile = CharacterViewer.toViewerProfile(migrated, 'guardia');
  assert.equal(profile.pose, 'guardia');
  // 3) Render real con el stack extraído.
  const captured = {};
  const deps = baseDeps(env, { onActivate: scene => Object.assign(captured, scene), pose: 'guardia' });
  assert.equal(await builder.render(container, migrated, 0, deps), true);
  env.flushFrames(2);
  assert.ok(captured.renderer.renderCount >= 1);
  // 4) Limpieza total y nuevo render (cambio de pantalla/personaje).
  deps.cleanups[0]();
  assert.equal(captured.renderer.disposed, true);
  const secondContainer = makeContainer();
  const secondDeps = baseDeps(env, { getGeneration: () => 1 });
  assert.equal(await builder.render(secondContainer, migrated, 1, secondDeps), true, 'se puede volver a renderizar tras limpiar');
  secondDeps.cleanups[0]();
  // 5) Los datos del personaje no mutaron.
  assert.deepEqual(CharacterSystem.validateUser(migrated), { valid: true, errors: [] });
  assert.equal(migrated.characterSystemVersion, 2);
});
