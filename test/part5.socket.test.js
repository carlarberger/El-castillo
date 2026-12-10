'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'el-castillo-socket-test-'));
process.env.DB_FILE = path.join(tempDir, 'db.json');
process.env.ADMIN_PASS = 'test-admin-secret';
fs.writeFileSync(process.env.DB_FILE, JSON.stringify({
  schoolYear: 1,
  users: [{
    id: 987654321, username: 'SocketTest', house: 'gryffindor', points: 7,
    flight_xp: 0, role: 'student', is_admin: false, is_npc: false,
    pass: 'test-verifier', look: {}, loc: 'comedor'
  }]
}));

const { server, io, getMemoryState, credentialsMatch, publicState } = require('../server');
const CharacterSystem = require('../character-system');
const { io: createClient } = require('socket.io-client');

function emitAck(socket, event, payload) {
  return new Promise(resolve => socket.emit(event, payload, resolve));
}

test('Socket.IO hides credentials and rejects identity spoofing and unauthenticated writes', async t => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  let peerSocket = null;
  const socket = createClient(`http://127.0.0.1:${address.port}`, {
    transports: ['websocket'],
    reconnection: false,
    timeout: 3000
  });
  t.after(async () => {
    socket.disconnect();
    if (peerSocket) peerSocket.disconnect();
    await new Promise(resolve => io.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const initial = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('init_db timeout')), 3000);
    socket.once('init_db', state => { clearTimeout(timeout); resolve(state); });
    socket.once('connect_error', reject);
  });
  const manifestResponse = await fetch(`http://127.0.0.1:${address.port}/manifest.json`);
  assert.equal(manifestResponse.status, 200);
  assert.equal((await manifestResponse.json()).display, 'standalone');
  const patronusResponse = await fetch(`http://127.0.0.1:${address.port}/api/generate-spirit`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'patronus', formId: 'ciervo', formName: 'Ciervo de Plata', gender: 'f' })
  });
  assert.equal(patronusResponse.status, 500, 'a cache miss needs configured AI and R2, not local assets');
  assert.match((await patronusResponse.json()).error, /generación de imágenes no está configurada/);
  const unauthorizedMirror = await fetch(`http://127.0.0.1:${address.port}/api/mirror-of-erised`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId: 987654321 })
  });
  assert.equal(unauthorizedMirror.status, 401, 'mirror vision requires the existing account credential');
  const mirrorResponse = await fetch(`http://127.0.0.1:${address.port}/api/mirror-of-erised`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId: 987654321, credential: 'test-verifier' })
  });
  assert.equal(mirrorResponse.status, 200, 'the local vision fallback works without Groq');
  const mirrorData = await mirrorResponse.json();
  assert.equal(mirrorData.vision.split(/(?<=[.!?])\s+/).length, 2);
  const mirrorCooldown = await fetch(`http://127.0.0.1:${address.port}/api/mirror-of-erised`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId: 987654321, credential: 'test-verifier' })
  });
  assert.equal(mirrorCooldown.status, 429, 'the one-hour mirror cooldown is enforced server-side');
  const state = getMemoryState();
  state.spiritCache = {
    patronus_ciervo_f: 'https://images.example.test/patronus-ciervo.jpg',
    animagus_zorro_m: 'https://images.example.test/animagus-zorro.jpg'
  };
  const cachedPatronus = await fetch(`http://127.0.0.1:${address.port}/api/generate-spirit`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'patronus', formId: 'ciervo', formName: 'Ciervo de Plata', gender: 'f' })
  });
  assert.deepEqual(await cachedPatronus.json(), {
    ok: true, image: 'https://images.example.test/patronus-ciervo.jpg', type: 'patronus', cached: true
  });
  const cachedAnimagus = await fetch(`http://127.0.0.1:${address.port}/api/generate-spirit`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'animagus', formId: 'zorro', formName: 'Zorro', gender: 'm' })
  });
  assert.deepEqual(await cachedAnimagus.json(), {
    ok: true, image: 'https://images.example.test/animagus-zorro.jpg', type: 'animagus', cached: true
  });

  const publicPlayer = initial.users.find(user => user.id === 987654321);
  assert.ok(publicPlayer);
  assert.equal(publicPlayer.characterSystemVersion, 2);
  assert.equal(publicPlayer.characterSystem.companions.maxActive, 3);
  const characterModuleResponse = await fetch(`http://127.0.0.1:${address.port}/character-system.js`);
  assert.equal(characterModuleResponse.status, 200, 'the browser and server share the versioned schema module');
  assert.equal(publicPlayer.hasPass, true);
  assert.equal(Object.hasOwn(publicPlayer, 'pass'), false);

  const denied = await emitAck(socket, 'identify', { userId: 987654321 });
  assert.equal(denied.ok, false);
  const wrongCredential = await emitAck(socket, 'identify', { userId: 987654321, credential: 'wrong' });
  assert.equal(wrongCredential.ok, false);
  const missingLogin = await emitAck(socket, 'user:register', { username: 'NoExiste', pass: 'valid-looking', loginOnly: true });
  assert.equal(missingLogin.ok, false);
  assert.equal(getMemoryState().users.some(user => user.username === 'NoExiste'), false);

  const stateBefore = getMemoryState().users.find(user => user.id === 987654321).points;
  const malicious = { ...initial, users: initial.users.map(user =>
    user.id === 987654321 ? {
      ...user,
      points: 999999,
      timeTurnerOwned: true,
      characterSystem: {
        ...user.characterSystem,
        wardrobe: { ...user.characterSystem.wardrobe, outfits: { owned: ['forged_set'], activeId: 'forged_set' } },
        companions: { ...user.characterSystem.companions, collection: [{ id: 'dragon_legendario', active: true, care: { love: 100 }, bond: { score: 100 } }], activeIds: ['dragon_legendario'] }
      }
    } : user
  ) };
  socket.emit('sync_db', { db: malicious });
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).points, stateBefore);
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).timeTurnerOwned, false, 'clients cannot forge Giratiempo ownership');
  const protectedCharacter = getMemoryState().users.find(user => user.id === 987654321).characterSystem;
  assert.deepEqual(protectedCharacter.companions.collection, [], 'sync_db drops companions not already owned by the server');
  assert.deepEqual(protectedCharacter.wardrobe.outfits.owned, [], 'sync_db drops outfit sets not already owned by the server');

  const accepted = await emitAck(socket, 'identify', {
    userId: 987654321,
    credential: 'test-verifier'
  });
  assert.equal(accepted.ok, true);
  const uniform = CharacterSystem.OUTFIT_PRESETS.find(preset => preset.id === 'uniforme_habitual');
  const invalidLockedOutfit = await emitAck(socket, 'wardrobe:saveOutfit', { outfit: {
    name: 'Gafas ajenas', presetId: 'uniforme_habitual', house: 'gryffindor', clothingIndex: 0,
    layers: { ...uniform.layers, accessories: ['gafas_harry'] }, cosmetics: ['gafas_harry']
  } });
  assert.equal(invalidLockedOutfit.ok, false, 'the server rejects cosmetics that are not unlocked by this account');
  const incompatibleOutfit = await emitAck(socket, 'wardrobe:saveOutfit', { outfit: {
    name: 'Capas incompatibles', presetId: 'atuendo_ceremonial', house: 'gryffindor', clothingIndex: 2,
    layers: { ...uniform.layers, robe: 'tunica_formal', cloak: 'capa_invierno' }, cosmetics: []
  } });
  assert.equal(incompatibleOutfit.ok, false, 'the server rejects severe outerwear intersections');
  const savedOutfit = await emitAck(socket, 'wardrobe:saveOutfit', { outfit: {
    name: 'Uniforme de Socket', presetId: 'uniforme_habitual', house: 'gryffindor', clothingIndex: 0,
    layers: { ...uniform.layers }, cosmetics: []
  } });
  assert.equal(savedOutfit.ok, true);
  assert.match(savedOutfit.outfit.id, /^outfit_[a-f0-9-]+$/);
  let closetUser = getMemoryState().users.find(user => user.id === 987654321);
  assert.deepEqual(closetUser.characterSystem.wardrobe.outfits.saved.map(item => item.id), [savedOutfit.outfit.id]);
  const outfitSnapshot = publicState(getMemoryState());
  const forgedOutfitSync = { ...outfitSnapshot, users: outfitSnapshot.users.map(user => user.id === 987654321 ? {
    ...user, characterSystem: { ...user.characterSystem, wardrobe: { ...user.characterSystem.wardrobe, outfits: {
      owned: ['forged'], activeId: 'forged', saved: [{ ...savedOutfit.outfit, id: 'forged', name: 'Conjunto forjado' }]
    }, layers: CharacterSystem.normalizeWardrobeLayers(null) } }
  } : user) };
  socket.emit('sync_db', { db: forgedOutfitSync });
  await new Promise(resolve => setTimeout(resolve, 80));
  closetUser = getMemoryState().users.find(user => user.id === 987654321);
  assert.deepEqual(closetUser.characterSystem.wardrobe.outfits.saved.map(item => item.id), [savedOutfit.outfit.id], 'sync_db cannot forge or replace server-owned saved outfits');
  assert.equal(closetUser.characterSystem.wardrobe.outfits.activeId, null, 'sync_db cannot alter the active outfit outside the authorized wardrobe action');
  const appliedOutfit = await emitAck(socket, 'wardrobe:applyOutfit', { outfitId: savedOutfit.outfit.id });
  assert.equal(appliedOutfit.ok, true);
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).characterSystem.wardrobe.outfits.activeId, savedOutfit.outfit.id);
  const rejectedRename = await emitAck(socket, 'wardrobe:renameOutfit', { outfitId: savedOutfit.outfit.id, name: 'Nombre <inseguro>' });
  assert.equal(rejectedRename.ok, false, 'the server rejects unsafe outfit names');
  const tooLongRename = await emitAck(socket, 'wardrobe:renameOutfit', { outfitId: savedOutfit.outfit.id, name: 'x'.repeat(33) });
  assert.equal(tooLongRename.ok, false, 'the server enforces the 32-character limit');
  const forgedRename = await emitAck(socket, 'wardrobe:renameOutfit', { outfitId: 'outfit_not_owned', name: 'Ajeno' });
  assert.equal(forgedRename.ok, false, 'renaming requires ownership');
  const renamedOutfit = await emitAck(socket, 'wardrobe:renameOutfit', { outfitId: savedOutfit.outfit.id, name: 'Uniforme de Socket II' });
  assert.equal(renamedOutfit.ok, true);
  assert.equal(renamedOutfit.outfit.name, 'Uniforme de Socket II');
  assert.equal(renamedOutfit.wardrobe.outfits.activeId, savedOutfit.outfit.id, 'renaming preserves activeId');
  const forgedDelete = await emitAck(socket, 'wardrobe:deleteOutfit', { outfitId: 'outfit_not_owned' });
  assert.equal(forgedDelete.ok, false, 'deleting requires ownership');
  const deletedActive = await emitAck(socket, 'wardrobe:deleteOutfit', { outfitId: savedOutfit.outfit.id });
  assert.equal(deletedActive.ok, true);
  assert.equal(deletedActive.wardrobe.outfits.activeId, null, 'deleting an active outfit clears activeId');
  assert.deepEqual(deletedActive.wardrobe.outfits.saved, []);
  assert.deepEqual(deletedActive.wardrobe.outfits.owned, []);
  const forgedApply = await emitAck(socket, 'wardrobe:applyOutfit', { outfitId: 'outfit_not_owned' });
  assert.equal(forgedApply.ok, false, 'the server only applies sets owned by the authenticated character');
  const winterPreset = CharacterSystem.OUTFIT_PRESETS.find(preset => preset.id === 'ropa_invierno');
  const appliedTemplate = await emitAck(socket, 'wardrobe:applyOutfit', { presetId: winterPreset.id, layers: winterPreset.layers, cosmetics: [] });
  assert.equal(appliedTemplate.ok, true);
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).characterSystem.wardrobe.layers.cloak, 'capa_invierno');
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).look.clothing, 3, 'legacy clothing index remains synchronized with the applied preset');
  for (let index = 0; index < CharacterSystem.MAX_SAVED_OUTFITS; index++) {
    const saved = await emitAck(socket, 'wardrobe:saveOutfit', { outfit: {
      name: `Conjunto ${index + 1}`, presetId: 'uniforme_habitual', house: 'gryffindor', clothingIndex: 0,
      layers: { ...uniform.layers }, cosmetics: []
    } });
    assert.equal(saved.ok, true, `slot ${index + 1} of ${CharacterSystem.MAX_SAVED_OUTFITS} should be accepted`);
  }
  const overLimit = await emitAck(socket, 'wardrobe:saveOutfit', { outfit: {
    name: 'Conjunto extra', presetId: 'uniforme_habitual', house: 'gryffindor', clothingIndex: 0,
    layers: { ...uniform.layers }, cosmetics: []
  } });
  assert.equal(overLimit.ok, false, 'the server enforces the twelve-outfit maximum');
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).characterSystem.wardrobe.outfits.saved.length, CharacterSystem.MAX_SAVED_OUTFITS);
  socket.emit('event:ball', { action: 'start' });
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(getMemoryState().ball.active, false, 'a normal character cannot start the ball');

  const withForgedCredential = { ...initial, users: initial.users.map(user =>
    user.id === 987654321 ? { ...user, points: 8, pass: 'attacker-controlled' } : user
  ) };
  socket.emit('sync_db', { db: withForgedCredential });
  await new Promise(resolve => setTimeout(resolve, 80));
  const storedUser = getMemoryState().users.find(user => user.id === 987654321);
  assert.match(storedUser.pass, /^scrypt\$/, 'legacy credential should be upgraded at login');
  assert.equal(await credentialsMatch(storedUser.pass, 'test-verifier'), true, 'sync must preserve the server credential');

  const created = await emitAck(socket, 'user:register', { username: 'SocketNew', pass: 'new-user-verifier' });
  assert.equal(created.ok, true);
  assert.equal(created.user.hasPass, true);
  assert.equal(Object.hasOwn(created.user, 'pass'), false);
  let newUser = getMemoryState().users.find(user => user.username === 'SocketNew');
  assert.match(newUser.pass, /^scrypt\$/);
  assert.equal(await credentialsMatch(newUser.pass, 'new-user-verifier'), true);

  const changed = await emitAck(socket, 'user:changePassword', { pass: 'rotated-verifier' });
  assert.equal(changed.ok, true);
  newUser = getMemoryState().users.find(user => user.username === 'SocketNew');
  assert.equal(await credentialsMatch(newUser.pass, 'new-user-verifier'), false);
  assert.equal(await credentialsMatch(newUser.pass, 'rotated-verifier'), true);

  const disconnectedFromStudent = await emitAck(socket, 'identify', { userId: 0 });
  assert.equal(disconnectedFromStudent.ok, true);
  const adminBefore = getMemoryState().users.find(user => user.id === 987654321).points;
  const unauthorizedAdminState = publicState(getMemoryState());
  unauthorizedAdminState.users.find(user => user.id === 987654321).points = adminBefore + 100;
  socket.emit('sync_db', { db: unauthorizedAdminState });
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).points, adminBefore);
  getMemoryState().matches = [
    { id: 'delete-friendly-waiting', a: 'gryffindor', b: 'ravenclaw', type: 'amistoso', status: 'waiting', players: [] },
    { id: 'delete-active-tournament', a: 'slytherin', b: 'hufflepuff', type: 'eliminatoria', status: 'active', players: [] }
  ];
  const staleMatchesSnapshot = publicState(getMemoryState());
  const deniedMatchDelete = await emitAck(socket, 'quidditch:deleteMatch', { matchId: 'delete-friendly-waiting' });
  assert.equal(deniedMatchDelete.ok, false, 'unverified sockets cannot delete matches');

  const badAdmin = await emitAck(socket, 'admin:auth', { password: 'incorrect' });
  assert.equal(badAdmin.ok, false);
  const adminAuth = await emitAck(socket, 'admin:auth', { password: 'test-admin-secret' });
  assert.equal(adminAuth.ok, true);
  peerSocket = createClient(`http://127.0.0.1:${address.port}`, { transports: ['websocket'], reconnection: false, timeout: 3000 });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('peer init_db timeout')), 3000);
    peerSocket.once('init_db', () => { clearTimeout(timeout); resolve(); });
    peerSocket.once('connect_error', reject);
  });
  const friendlySyncPromise = new Promise(resolve => peerSocket.once('sync_db', resolve));
  const friendlyDelete = await emitAck(socket, 'quidditch:deleteMatch', { matchId: 'delete-friendly-waiting' });
  const friendlySync = await friendlySyncPromise;
  assert.equal(friendlyDelete.ok, true, 'Admin can delete a waiting friendly match without an active student');
  assert.equal(getMemoryState().matches.some(match => match.id === 'delete-friendly-waiting'), false);
  assert.equal(friendlySync.db.matches.some(match => match.id === 'delete-friendly-waiting'), false, 'deletion broadcasts the new authoritative state');
  const activeSyncPromise = new Promise(resolve => peerSocket.once('sync_db', resolve));
  const activeDelete = await emitAck(socket, 'quidditch:deleteMatch', { matchId: 'delete-active-tournament' });
  const activeSync = await activeSyncPromise;
  assert.equal(activeDelete.ok, true, 'Admin can delete an active match');
  assert.equal(getMemoryState().matches.some(match => match.id === 'delete-active-tournament'), false);
  assert.equal(activeSync.db.matches.some(match => match.id === 'delete-active-tournament'), false);
  assert.deepEqual([...getMemoryState().deletedMatchIds].sort(), ['delete-active-tournament', 'delete-friendly-waiting']);
  socket.emit('sync_db', { db: staleMatchesSnapshot });
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(getMemoryState().matches.some(match => ['delete-friendly-waiting', 'delete-active-tournament'].includes(match.id)), false, 'stale Admin snapshots cannot restore deleted matches');
  const announcement = await emitAck(socket, 'admin:announce', { message: 'Las velas del Gran Comedor se tiñen de azul.' });
  assert.equal(announcement.ok, true);
  const npcSpeaker = getMemoryState().users.find(user => user.is_npc);
  const npcSay = await emitAck(socket, 'admin:npcSay', { name: npcSpeaker.username, message: 'La biblioteca cierra al anochecer.' });
  assert.equal(npcSay.ok, true);
  assert.equal(getMemoryState().chat.at(-1).u, npcSpeaker.username);
  const weatherSet = await emitAck(socket, 'admin:setWeather', { weather: 'luna_llena' });
  assert.equal(weatherSet.ok, true);
  assert.equal(getMemoryState().weather, 'luna_llena');

  socket.emit('event:ball', { action: 'start' });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(getMemoryState().ball.active, true, 'socket Admin can start the ball without an active character');
  assert.equal(getMemoryState().ball.startedBy, null);
  assert.equal(getMemoryState().ball.startedByName, 'Dirección de Hogwarts');
  socket.emit('event:ball', { action: 'stop' });
  await new Promise(resolve => setTimeout(resolve, 80));
  socket.emit('treasure:start', {});
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(getMemoryState().treasureHunt.active, true, 'socket Admin can start the treasure event');
  socket.emit('raid:start', {});
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(getMemoryState().dementorRaid.active, true, 'socket Admin can start a raid');
  socket.emit('quidditch:ceremony');
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.ok(getMemoryState().closure, 'socket Admin can close the Quidditch season');

  const authorizedAdminState = publicState(getMemoryState());
  authorizedAdminState.users.find(user => user.id === 987654321).points = adminBefore + 25;
  socket.emit('sync_db', { db: authorizedAdminState });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).points, adminBefore + 25);

  getMemoryState().schoolYear = 4;
  const tournamentOpened = await emitAck(socket, 'triwizard:start', {});
  assert.equal(tournamentOpened.ok, true);
  const tournamentLogin = await emitAck(socket, 'identify', { userId: 987654321, credential: 'test-verifier' });
  assert.equal(tournamentLogin.ok, true);
  const enteredCup = await emitAck(socket, 'triwizard:enter', {});
  assert.equal(enteredCup.ok, true, 'fourth-year student can enter the Goblet');
  const drawnChampions = await emitAck(socket, 'triwizard:draw', {});
  assert.equal(drawnChampions.ok, true);
  assert.equal(Object.hasOwn(getMemoryState().triwizard.challenges[0], 'answer'), false, 'correct answers stay server-side');
  for (const answer of ['protego', 'branquialgas', 'lumos']) {
    const solved = await emitAck(socket, 'triwizard:solve', { answer });
    assert.equal(solved.ok, true);
  }
  assert.equal(getMemoryState().triwizard.completed, true);

  const timeTurnerUser = getMemoryState().users.find(user => user.id === 987654321);
  timeTurnerUser.timeTurnerOwned = true;
  getMemoryState().cooldowns[timeTurnerUser.id] = { defensa: Date.now(), gossip: Date.now() };
  const timeTurner = await emitAck(socket, 'item:timeTurner', {});
  assert.equal(timeTurner.ok, true);
  assert.deepEqual(getMemoryState().cooldowns[timeTurnerUser.id], { gossip: getMemoryState().cooldowns[timeTurnerUser.id].gossip }, 'class cooldowns reset without erasing unrelated cooldowns');
  const timeTurnerAgain = await emitAck(socket, 'item:timeTurner', {});
  assert.equal(timeTurnerAgain.ok, false, 'Giratiempo is limited to once per real day');
  const trustedPointsAfterEvents = getMemoryState().users.find(user => user.id === 987654321).points;

  const adminLogout = await emitAck(socket, 'admin:logout', {});
  assert.equal(adminLogout.ok, true);
  const disconnectedAfterAdmin = await emitAck(socket, 'identify', { userId: 0 });
  assert.equal(disconnectedAfterAdmin.ok, true);
  const afterLogout = publicState(getMemoryState());
  afterLogout.users.find(user => user.id === 987654321).points = adminBefore + 50;
  socket.emit('sync_db', { db: afterLogout });
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).points, trustedPointsAfterEvents);

  const identifiedAgain = await emitAck(socket, 'identify', { userId: 987654321, credential: 'test-verifier' });
  assert.equal(identifiedAgain.ok, true);
  const profileTarget = getMemoryState().users.find(user => user.username === 'SocketNew');
  const profileUpdatePromise = new Promise(resolve => socket.once('profile:viewsUpdated', resolve));
  const profileView = await emitAck(socket, 'profile:view', { targetId: profileTarget.id });
  const profileUpdate = await profileUpdatePromise;
  assert.equal(profileView.ok, true);
  assert.equal(profileView.counted, true);
  assert.equal(profileView.profileViews, 1);
  assert.equal(profileUpdate.targetId, profileTarget.id);
  assert.equal(profileUpdate.profileViews, 1);
  const selfProfileView = await emitAck(socket, 'profile:view', { targetId: 987654321 });
  assert.equal(selfProfileView.ok, false, 'profile views only count when another student opens the profile');
  const stateForMatch = getMemoryState();
  const quidditchPartner = stateForMatch.users.find(user => user.username === 'SocketNew');
  quidditchPartner.house = 'ravenclaw';
  stateForMatch.matches.push({
    id: 'authoritative-round-test', a: 'gryffindor', b: 'ravenclaw', type: 'amistoso',
    sa: 0, sb: 0, round: 1, max: 10, status: 'active', snitch: 20, caught: null,
    winner: null, log: [], last: 0, deadline: Date.now() + 10000, resolving: false,
    players: [
      { uid: 987654321, username: 'SocketTest', house: 'gryffindor', pos: 'Cazador', action: null, is_npc: false },
      { uid: quidditchPartner.id, username: quidditchPartner.username, house: 'ravenclaw', pos: 'Cazador', action: 'attack', is_npc: false }
    ], bets: [], betsSettled: false
  });
  const roundAction = await emitAck(socket, 'quidditch:act', { matchId: 'authoritative-round-test', action: 'attack' });
  assert.equal(roundAction.ok, true);
  const resolvedMatch = getMemoryState().matches.find(match => match.id === 'authoritative-round-test');
  assert.equal(resolvedMatch.round, 2, 'the server advances the round after validating both actions');
  assert.ok(resolvedMatch.sa + resolvedMatch.sb <= 20, 'the client cannot submit a forged round score');
});
