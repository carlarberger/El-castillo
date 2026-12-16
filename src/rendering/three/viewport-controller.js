'use strict';

(function attachViewportController(global) {
  function runtime() {
    if (global.ElCastilloThreeRuntime) return global.ElCastilloThreeRuntime;
    if (typeof require === 'function') return require('./three-runtime');
    throw new Error('three-runtime no está cargado');
  }
  function sceneManager() {
    if (global.ElCastilloSceneManager) return global.ElCastilloSceneManager;
    if (typeof require === 'function') return require('./scene-manager');
    throw new Error('scene-manager no está cargado');
  }

  // Bucle de renderizado, controles de puntero, resize y limpieza registrable.
function activate(options) {
  const { THREE, container, renderer, root, scene, camera, animateMagic, registerCleanup } = options;
  const dispose = options.disposeScene || sceneManager().disposeScene;
  let frame=0,dragging=false,lastX=0,lastY=0,disposed=false,lastFrame=0;
  const compact=runtime().isCompactDevice();
  const frameInterval=compact?1000/30:1000/45;
  const canvas=renderer.domElement;
  const onDown=e=>{dragging=true;lastX=e.clientX;lastY=e.clientY;if(canvas.setPointerCapture)canvas.setPointerCapture(e.pointerId);};
  const onMove=e=>{if(!dragging)return;root.rotation.y+=(e.clientX-lastX)*.012;root.rotation.x+=(e.clientY-lastY)*.009;root.rotation.x=Math.max(-.65,Math.min(.65,root.rotation.x));lastX=e.clientX;lastY=e.clientY;};
  const onUp=()=>{dragging=false;};
  canvas.addEventListener('pointerdown',onDown);canvas.addEventListener('pointermove',onMove);canvas.addEventListener('pointerup',onUp);canvas.addEventListener('pointercancel',onUp);canvas.addEventListener('pointerleave',onUp);
  const resize=()=>{if(disposed||!container.isConnected)return;const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();const box=new THREE.Box3().setFromObject(root);if(!box.isEmpty()){const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),tan=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));const distance=Math.max(size.y/(2*tan),size.x/(2*tan*camera.aspect))+size.z/2;camera.position.set(center.x,center.y,center.z+distance*1.22);camera.lookAt(center);}renderer.setSize(w,h,false);};
  let observer=null;if(window.ResizeObserver){observer=new ResizeObserver(resize);observer.observe(container);}else window.addEventListener('resize',resize);
  resize();
  const animate=now=>{frame=0;if(disposed||document.hidden)return;frame=requestAnimationFrame(animate);if(now-lastFrame<frameInterval)return;lastFrame=now;if(!dragging)root.rotation.y+=.002;if(typeof animateMagic==='function')animateMagic(now*.001);renderer.render(scene,camera);};
  const onVisibility=()=>{if(!document.hidden&&!disposed&&!frame)frame=requestAnimationFrame(animate);};
  document.addEventListener('visibilitychange',onVisibility);frame=requestAnimationFrame(animate);
  const cleanup=()=>{if(disposed)return;disposed=true;cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',onVisibility);if(observer)observer.disconnect();else window.removeEventListener('resize',resize);canvas.removeEventListener('pointerdown',onDown);canvas.removeEventListener('pointermove',onMove);canvas.removeEventListener('pointerup',onUp);canvas.removeEventListener('pointercancel',onUp);canvas.removeEventListener('pointerleave',onUp);dispose(renderer,scene);if(canvas.parentNode)canvas.remove();};
  (registerCleanup || function () {})(cleanup);return cleanup;
}

  const api = Object.freeze({ activate });
  global.ElCastilloViewportController = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
