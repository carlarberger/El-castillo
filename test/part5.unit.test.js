'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { publicUser, publicState, credentialsMatch, hashCredential } = require('../server');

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
