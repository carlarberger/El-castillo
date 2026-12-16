'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { publicUser, publicState, credentialsMatch, hashCredential, timingSafeTextEqual, defaultDb, sanitizeState } = require('../server');
const fs = require('node:fs');
const path = require('node:path');

test('publicUser removes the credential verifier and exposes only its presence', () => {
  const source = { id: 9, username: 'Ariadna', pass: 'hp_private_verifier', points: 12 };
  const result = publicUser(source);
  assert.equal(result.hasPass, true);
  assert.equal(Object.hasOwn(result, 'pass'), false);
  assert.equal(source.pass, 'hp_private_verifier', 'sanitizing must not mutate persisted state');
});

test('new and sanitized users initialize a nonnegative profile view counter', () => {
  const initial = defaultDb();
  assert.ok(initial.users.every(user => user.profileViews === 0));
  const state = sanitizeState({ users: [{ id: 987, username: 'Visita', points: 0, flight_xp: 0, profileViews: -8 }], schoolYear: 1 });
  assert.equal(state.users.find(user => user.id === 987).profileViews, 0);
});

test('publicState sanitizes every user without mutating the original state', () => {
  const source = { users: [{ id: 1, pass: 'secret' }, { id: 2, pass: '' }], schoolYear: 3 };
  const result = publicState(source);
  assert.equal(result.schoolYear, 3);
  assert.deepEqual(result.users.map(user => user.hasPass), [true, false]);
  assert.equal(result.users.some(user => Object.hasOwn(user, 'pass')), false);
  assert.equal(source.users[0].pass, 'secret');
});

test('credential comparison supports legacy verifiers without leaking timing details', async () => {
  assert.equal(await credentialsMatch('same-verifier', 'same-verifier'), true);
  assert.equal(await credentialsMatch('same-verifier', 'other-verifier'), false);
  assert.equal(await credentialsMatch('', ''), false);
  assert.equal(await credentialsMatch('one', null), false);
});

test('stored credentials use salted scrypt and verify successfully', async () => {
  const encoded = await hashCredential('client-verifier');
  assert.match(encoded, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
  assert.equal(await credentialsMatch(encoded, 'client-verifier'), true);
  assert.equal(await credentialsMatch(encoded, 'wrong'), false);
  assert.notEqual(await hashCredential('client-verifier'), encoded, 'each account hash should use a fresh salt');
});

test('spirit generation is independent of the local Patronus asset catalog', () => {
  const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const clientSource = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.doesNotMatch(serverSource, /PATRONUS_IMAGE_CATALOG|assets\/patronus\/manifest\.json/);
  assert.doesNotMatch(clientSource, /patronusAssetUrl|assets\/patronus\//);
  assert.match(serverSource, /state\.spiritCache\[cacheKey\]/);
  assert.match(serverSource, /type === 'patronus' \? 'patronus' : 'animagus'/);
  assert.match(clientSource, /body:JSON\.stringify\(\{type,formId:form\.id,formName:form\.name,gender:normGender\(u\.gender\),userId:u\.id\}\)/);
});

test('canon mechanics have strict year guards and PWA metadata is wired', () => {
  const clientSource = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
  assert.equal(manifest.name, 'El Castillo');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#0b0a1f');
  assert.ok(manifest.icons.some(icon => icon.src === 'app-icon.svg' && icon.sizes === 'any'));
  assert.match(clientSource, /profileYear>=1/);
  assert.match(clientSource, /profileYear>=4/);
  assert.match(clientSource, /isOwn&&profileYear>=3&&user\.timeTurnerOwned/);
  assert.match(clientSource, /if\(Number\(db\.schoolYear\)===4\)/);
  assert.match(serverSource, /Date\.now\(\) - \(Number\(memoryState\.weatherChangedAt\)/);
  assert.match(serverSource, /socket\.on\('item:timeTurner'/);
  assert.match(serverSource, /socket\.on\('triwizard:solve'/);
  assert.doesNotMatch(clientSource, /API\.resolve\(m\.id\)/, 'client no longer resolves Quidditch rounds');
});

test('parchment profile, diploma, 3D viewers and connection/auth safeguards are wired', () => {
  const clientSource = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const threeRuntime = fs.readFileSync(path.join(__dirname, '..', 'src/rendering/three/three-runtime.js'), 'utf8');
  const builderSource = fs.readFileSync(path.join(__dirname, '..', 'src/rendering/three/procedural-character-builder.js'), 'utf8');
  assert.match(clientSource, /openModal\(html,true,'parchment-modal'\)/);
  for (const tab of ['PERSONAJE', 'MAGIA', 'EVENTOS', 'EXPEDIENTE']) assert.ok(clientSource.includes(tab));
  assert.match(clientSource, /function renderCharacter3D\(/);
  assert.match(clientSource, /function renderWand3D\(/);
  assert.match(threeRuntime, /import\('https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.160\.0\/build\/three\.module\.min\.js'\)/);
  assert.doesNotMatch(clientSource, /three@0\.160\.0\/build\/three\.min\.js/);
  assert.doesNotMatch(threeRuntime, /three@0\.160\.0\/build\/three\.min\.js/);
  assert.match(builderSource, /new THREE\.LatheGeometry/);
  const classListStart = clientSource.indexOf('Object.entries(ACTS).map(([k,a])=>{');
  const classListEnd = clientSource.indexOf('function renderTeams()', classListStart);
  const classList = classListStart >= 0 && classListEnd >= 0 ? clientSource.slice(classListStart, classListEnd) : '';
  assert.ok(classList.includes("${k==='defensa'&&db.weather==='luna_llena'&&userYear(u)>=3?'<span class=\"pill gold\">🌕 Lupin: +5 pts extra"));
  assert.doesNotMatch(classList, /\$\{key==='defensa'/);
  assert.match(clientSource, /toDataURL\('image\/png'\)/);
  assert.match(clientSource, /socket\.emit\('profile:view'/);
  assert.match(serverSource, /socket\.on\('profile:view'/);
  assert.match(serverSource, /profileViews = Math\.max/);
  assert.match(serverSource, /currentState = memoryState/);
  assert.match(serverSource, /loadErr[\s\S]*currentState = memoryState/);
  assert.match(serverSource, /socket\.on\('admin:auth'/);
  assert.match(serverSource, /generateImageWithAI\(prompt\)/);
  assert.match(serverSource, /uploadImageToR2\(base64Image\)/);
  const loginEnterStart = clientSource.indexOf("if(e.key==='Enter'&&$('loginPass')");
  const loginEnterListener = loginEnterStart >= 0 ? clientSource.slice(clientSource.lastIndexOf("document.addEventListener('keydown'", loginEnterStart), clientSource.indexOf('\n});', loginEnterStart) + 4) : '';
  assert.match(loginEnterListener, /API\.login\(\$\('loginName'\)\.value,\$\('loginPass'\)\.value\)/);
  assert.doesNotMatch(loginEnterListener, /closeModal\(\)/, 'Enter keeps the login modal open until the server confirms success');
});

test('3D profile framing, top-bar clock placement and authoritative match deletion are wired', () => {
  const clientSource = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const builderSource = fs.readFileSync(path.join(__dirname, '..', 'src/rendering/three/procedural-character-builder.js'), 'utf8');
  const viewportController = fs.readFileSync(path.join(__dirname, '..', 'src/rendering/three/viewport-controller.js'), 'utf8');
  const navStart = clientSource.indexOf('<nav class="nav"');
  const navEnd = clientSource.indexOf('</nav>', navStart);
  const nav = clientSource.slice(navStart, navEnd);
  assert.ok(nav.indexOf('class="brand"') < nav.indexOf('class="clock"'));
  assert.ok(nav.indexOf('class="clock"') < nav.indexOf('class="nav-tools"'));
  const sideMenu = clientSource.slice(clientSource.indexOf('<aside class="sidemenu"'), clientSource.indexOf('</aside>'));
  assert.doesNotMatch(sideMenu, /id="clockTime"/);
  assert.match(clientSource, /@media \(max-width:380px\)[\s\S]*?\.nav \.nav-in \.clock i\{display:none\}/);
  const wandStart = clientSource.indexOf('async function renderWand3D(');
  const wandEnd = clientSource.indexOf('function toggleProfile3D(', wandStart);
  const wandRenderer = builderSource;
  // El cuerpo del visor de la varita vive en procedural-character-builder (Etapa 1);
  // index.html conserva el adaptador renderWand3D que lo invoca.
  assert.ok(wandStart >= 0 && wandEnd > wandStart, 'el adaptador renderWand3D sigue definido en index.html');
  assert.match(wandRenderer, /new THREE\.LatheGeometry\(wandProfile,28\)/);
  assert.doesNotMatch(wandRenderer, /handleProfile|shaftProfile/);
  assert.ok(wandRenderer.includes('new THREE.TorusGeometry(y<-.9?.066:.075,.008,8,24)'));
  assert.match(wandRenderer, /deps\.viewport\.activateViewport\(THREE, container, renderer, root, scene, camera, animateMagic\)/);
  assert.match(wandRenderer, /particles\.position\.y=Math\.sin/);
  const characterStart = clientSource.indexOf('async function renderCharacter3D(');
  const characterEnd = clientSource.indexOf('async function renderWand3D(', characterStart);
  const characterRenderer = builderSource;
  assert.ok(characterStart >= 0 && characterEnd > characterStart, 'el adaptador renderCharacter3D sigue definido en index.html');
  assert.match(characterRenderer, /new THREE\.CapsuleGeometry/);
  assert.match(characterRenderer, /deps\.viewerProfile\(user\)/);
  assert.match(characterRenderer, /deps\.palettes\.hair\[hair\.color\]/);
  assert.match(characterRenderer, /gafas_harry/);
  const framingStart = clientSource.indexOf('function activateProfile3D(');
  const framingEnd = clientSource.indexOf('async function renderCharacter3D(', framingStart);
  const framing = viewportController;
  assert.ok(framingStart >= 0 && framingEnd > framingStart, 'el adaptador activateProfile3D sigue definido en index.html');
  assert.match(framing, /new THREE\.Box3\(\)\.setFromObject\(root\)/);
  assert.match(framing, /camera\.position\.set\(center\.x,center\.y,center\.z\+distance\*1\.22\)/);
  assert.match(framing, /pointerdown[\s\S]*?pointermove/);
  for (const control of ['mapZoomIn','mapZoomOut','mapCenter','mapFullscreen']) assert.ok(clientSource.includes(`data-do="${control}"`));
  for (const room of ['comedor','mazmorras','biblioteca','quidditch','escalera','patio','terrenos']) assert.ok(clientSource.includes(`${room}:`));
  assert.match(clientSource, /function centerMapOnPlayer\(/);
  assert.match(clientSource, /function toggleMapFullscreen\(/);
  assert.match(clientSource, /id="mapZoomLabel"/);
  assert.match(clientSource, /room-long-label \.rn\{font-size:8px/);
  for (const weather of ['despejado','lluvia','nieve','tormenta','luna_llena']) assert.ok(clientSource.includes(`weather-${weather}`));
  assert.match(clientSource, /function renderRoomQuickAction\(/);
  assert.match(clientSource, /function performRoomQuickAction\(/);
  assert.match(clientSource, /must\(canRoam\(\),'Las interacciones contextuales solo están disponibles en tiempo libre'\)/);
  assert.match(clientSource, /data-do="roomQuickAction"/);
  assert.match(clientSource, /id="profilePoseSelect"/);
  for (const pose of ['neutral','guardia','celebrando']) assert.ok(clientSource.includes(`value="${pose}"`));
  assert.match(clientSource, /function setProfile3DPose\(/);
  assert.match(builderSource, /heldGlow\.intensity=1\.2\+pulse\*1\.7/);
  assert.match(clientSource, /function renderQuidditchHistory\(/);
  assert.match(clientSource, /Crónica de Lee Jordan/);
  assert.match(clientSource, /Eliminar partido finalizado/);
  assert.match(clientSource, /deleteMatch\(id\)\{ must\(session\.isAdmin,'Solo admin'\); socket\.emit\('quidditch:deleteMatch'/);
  assert.match(clientSource, /m\.status!=='finished'&&\(session\.isAdmin\|\|!u/);
  assert.match(serverSource, /socket\.on\('quidditch:deleteMatch'/);
  assert.match(serverSource, /socket\.data\.isAdmin \|\| \(u && u\.is_admin\)/);
  assert.match(serverSource, /io\.emit\('sync_db', \{ db: publicState\(memoryState\), reason: `Partido/);
});

test('admin password comparison handles both matching and mismatching values', () => {
  assert.equal(timingSafeTextEqual('admin-key', 'admin-key'), true);
  assert.equal(timingSafeTextEqual('admin-key', 'wrong-key'), false);
});
