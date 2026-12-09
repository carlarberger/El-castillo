'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { publicUser, publicState, credentialsMatch, hashCredential, timingSafeTextEqual } = require('../server');
const fs = require('node:fs');
const path = require('node:path');

test('publicUser removes the credential verifier and exposes only its presence', () => {
  const source = { id: 9, username: 'Ariadna', pass: 'hp_private_verifier', points: 12 };
  const result = publicUser(source);
  assert.equal(result.hasPass, true);
  assert.equal(Object.hasOwn(result, 'pass'), false);
  assert.equal(source.pass, 'hp_private_verifier', 'sanitizing must not mutate persisted state');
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
  assert.match(clientSource, /profileYear>=3&&u\.timeTurnerOwned/);
  assert.match(clientSource, /if\(Number\(db\.schoolYear\)===4\)/);
  assert.match(serverSource, /Date\.now\(\) - \(Number\(memoryState\.weatherChangedAt\)/);
  assert.match(serverSource, /socket\.on\('item:timeTurner'/);
  assert.match(serverSource, /socket\.on\('triwizard:solve'/);
  assert.doesNotMatch(clientSource, /API\.resolve\(m\.id\)/, 'client no longer resolves Quidditch rounds');
});

test('admin password comparison handles both matching and mismatching values', () => {
  assert.equal(timingSafeTextEqual('admin-key', 'admin-key'), true);
  assert.equal(timingSafeTextEqual('admin-key', 'wrong-key'), false);
});
