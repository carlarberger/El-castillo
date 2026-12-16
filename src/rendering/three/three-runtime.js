'use strict';

(function attachThreeRuntime(global) {
  let threePromise = null;

  // Carga perezosa y cacheada de three.js (módulo ES desde CDN, versión fijada).
function loadThree(){
  if(global.THREE)return Promise.resolve(global.THREE);
  if(threePromise)return threePromise;
  threePromise=import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js')
    .then(mod=>{global.THREE=mod;return mod;})
    .catch(err=>{threePromise=null;throw err;});
  return threePromise;
}

  // Detección de capacidades: se consultan en tiempo de uso, nunca en carga.
function isWebGLAvailable(){
  try{const canvas=document.createElement('canvas');return !!(window.WebGLRenderingContext&&(canvas.getContext('webgl2')||canvas.getContext('webgl')));}catch(_){return false;}
}
function isCompactDevice(){
  try{return !!(window.matchMedia&&(window.matchMedia('(max-width: 700px)').matches||window.matchMedia('(pointer: coarse)').matches));}catch(_){return false;}
}

  const THREE_MODULE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
  const api = Object.freeze({ THREE_MODULE_URL, loadThree, isWebGLAvailable, isCompactDevice });
  global.ElCastilloThreeRuntime = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
