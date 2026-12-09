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
const { io: createClient } = require('socket.io-client');

function emitAck(socket, event, payload) {
  return new Promise(resolve => socket.emit(event, payload, resolve));
}

test('Socket.IO hides credentials and rejects identity spoofing and unauthenticated writes', async t => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const socket = createClient(`http://127.0.0.1:${address.port}`, {
    transports: ['websocket'],
    reconnection: false,
    timeout: 3000
  });
  t.after(async () => {
    socket.disconnect();
    await new Promise(resolve => io.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const initial = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('init_db timeout')), 3000);
    socket.once('init_db', state => { clearTimeout(timeout); resolve(state); });
    socket.once('connect_error', reject);
  });
  const patronusResponse = await fetch(`http://127.0.0.1:${address.port}/api/generate-spirit`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'patronus', formId: 'ciervo', formName: 'Ciervo de Plata', gender: 'f' })
  });
  assert.equal(patronusResponse.status, 500, 'a cache miss needs configured AI and R2, not local assets');
  assert.match((await patronusResponse.json()).error, /generación de imágenes no está configurada/);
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
    user.id === 987654321 ? { ...user, points: 999999 } : user
  ) };
  socket.emit('sync_db', { db: malicious });
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).points, stateBefore);

  const accepted = await emitAck(socket, 'identify', {
    userId: 987654321,
    credential: 'test-verifier'
  });
  assert.equal(accepted.ok, true);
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

  const badAdmin = await emitAck(socket, 'admin:auth', { password: 'incorrect' });
  assert.equal(badAdmin.ok, false);
  const adminAuth = await emitAck(socket, 'admin:auth', { password: 'test-admin-secret' });
  assert.equal(adminAuth.ok, true);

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

  const adminLogout = await emitAck(socket, 'admin:logout', {});
  assert.equal(adminLogout.ok, true);
  const afterLogout = publicState(getMemoryState());
  afterLogout.users.find(user => user.id === 987654321).points = adminBefore + 50;
  socket.emit('sync_db', { db: afterLogout });
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(getMemoryState().users.find(user => user.id === 987654321).points, adminBefore + 25);
});
