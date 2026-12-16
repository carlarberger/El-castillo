'use strict';

(function attachSceneManager(global) {
  function runtime() {
    if (global.ElCastilloThreeRuntime) return global.ElCastilloThreeRuntime;
    if (typeof require === 'function') return require('./three-runtime');
    throw new Error('three-runtime no está cargado');
  }

  // Crea renderer + escena + cámara + iluminación de vista previa.
function createScene(THREE, container) {
  if(!runtime().isWebGLAvailable())throw new Error('WebGL no está disponible en este navegador');
  const width=Math.max(1,container.clientWidth),height=Math.max(1,container.clientHeight);
  const compact=runtime().isCompactDevice();
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:!compact,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,compact?1.15:1.5));renderer.setSize(width,height,false);
  if(THREE.SRGBColorSpace)renderer.outputColorSpace=THREE.SRGBColorSpace;
  container.replaceChildren(renderer.domElement);
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(34,width/height,.1,100);camera.position.set(0,.45,5.4);camera.lookAt(0,.25,0);
  scene.add(new THREE.HemisphereLight(0xcbdcff,0x34264e,2.0));
  const key=new THREE.DirectionalLight(0xffe3b1,2.4);key.position.set(3,4,4);scene.add(key);
  const blue=new THREE.PointLight(0x5a8cff,2,8);blue.position.set(-2,1,2);scene.add(blue);
  return {renderer,scene,camera};
}

  // Libera geometrías, materiales, texturas y contexto WebGL de una escena.
function disposeScene(renderer, scene) {
  const geometries=new Set(),materials=new Set(),textures=new Set();
  const addTexture=value=>{if(value&&value.isTexture)textures.add(value);};
  if(scene&&scene.traverse)scene.traverse(object=>{
    // Los modelos GLB comparten recursos con la caché del model-manager; su liberación
    // corresponde a model-manager.dispose(), no a la limpieza de la escena.
    if(object.userData&&object.userData.elCastilloSharedModel)return;
    if(object.geometry)geometries.add(object.geometry);
    const list=Array.isArray(object.material)?object.material:object.material?[object.material]:[];
    list.forEach(material=>{materials.add(material);Object.values(material).forEach(addTexture);});
  });
  textures.forEach(texture=>{try{texture.dispose();}catch(_){}});
  materials.forEach(material=>{try{material.dispose();}catch(_){}});
  geometries.forEach(geometry=>{try{geometry.dispose();}catch(_){}});
  if(renderer){try{renderer.dispose();if(renderer.forceContextLoss)renderer.forceContextLoss();}catch(_){}}
}

  const api = Object.freeze({ createScene, disposeScene });
  global.ElCastilloSceneManager = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
