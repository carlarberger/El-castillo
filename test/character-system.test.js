'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const CharacterSystem = require('../character-system');
const { sanitizeState, mergeServerAuthority } = require('../server');

function legacyProfile(overrides = {}) {
  return {
    id: 987654321,
    username: 'Ariadna',
    house: 'ravenclaw',
    is_npc: false,
    look: {
      skin: 2, hair: 4, hairColor: 6, eyeColor: 3, eyes: 2,
      features: 1, clothing: 5, style: 'rizado', facialHair: 'none',
      pacifier: true, legacyMarker: 'kept'
    },
    wand: { core: 'phoenix', wood: 'oak', length: 30, chosenAt: 1234 },
    title: 'prefecto',
    pet: 'lechuza', petLove: 87, petLastUse: '2026-11-01', petLastPlay: 123456,
    unlockedCosmetics: ['bufanda_weasley', 'tunica_gala'],
    equippedCosmetics: ['bufanda_weasley'],
    inv: { potion: 3 },
    cromos: { harry: { count: 2 } },
    bestiary: ['niffler'],
    ...overrides
  };
}

test('client and server integrate the same versioned character module', () => {
  const client = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(client, /<script src="\/character-system\.js"><\/script>/);
  assert.match(client, /window\.CharacterSystem\.normalizeUser\(u\)/);
  assert.match(server, /require\('\.\/character-system'\)/);
  assert.match(server, /CharacterSystem\.validateUser\(normalizedCharacter\)/);
});

test('migrates legacy appearance, equipment, inventory and companion fields without dropping old fields', () => {
  const legacy = legacyProfile();
  const before = JSON.stringify(legacy);
  const migrated = CharacterSystem.normalizeUser(legacy);
  assert.equal(JSON.stringify(legacy), before, 'migration does not mutate the source profile');
  assert.equal(migrated.characterSystemVersion, 2);
  assert.deepEqual(migrated.characterSystem.body, { skin: 2, baseClothing: 5 });
  assert.deepEqual(migrated.characterSystem.face, { eyeColor: 3, eyes: 2, features: 1, facialHair: 'none' });
  assert.deepEqual(migrated.characterSystem.hair, { styleIndex: 4, style: 'rizado', color: 6 });
  assert.deepEqual(migrated.characterSystem.appearance, { pacifier: true });
  assert.deepEqual(migrated.characterSystem.wardrobe.unlocked, ['bufanda_weasley', 'tunica_gala']);
  assert.deepEqual(migrated.characterSystem.wardrobe.equipped, ['bufanda_weasley']);
  assert.deepEqual(migrated.characterSystem.equipment.wand, legacy.wand);
  assert.deepEqual(migrated.characterSystem.inventory.items, legacy.inv);
  assert.deepEqual(migrated.characterSystem.inventory.cards, legacy.cromos);
  assert.deepEqual(migrated.characterSystem.inventory.bestiary, legacy.bestiary);
  assert.deepEqual(migrated.characterSystem.companions.activeIds, ['lechuza']);
  assert.equal(migrated.characterSystem.companions.maxActive, 3);
  assert.equal(migrated.characterSystem.companions.collection[0].care.love, 87);
  assert.equal(migrated.characterSystem.companions.collection[0].bond.score, 87);
  assert.equal(migrated.look.legacyMarker, 'kept');
  for (const key of ['look', 'pet', 'petLove', 'wand', 'unlockedCosmetics', 'equippedCosmetics', 'inv', 'cromos', 'bestiary']) {
    assert.ok(Object.hasOwn(migrated, key), `legacy field ${key} remains available`);
  }
  assert.deepEqual(CharacterSystem.validateUser(migrated), { valid: true, errors: [] });
});

test('migration is idempotent and its legacy projection round-trips fields used by current gameplay', () => {
  const migrated = CharacterSystem.normalizeUser(legacyProfile());
  const normalizedAgain = CharacterSystem.normalizeUser(migrated);
  assert.deepEqual(normalizedAgain.characterSystem, migrated.characterSystem);
  const restored = CharacterSystem.toLegacyUser(migrated);
  for (const key of ['look', 'wand', 'title', 'pet', 'petLove', 'petLastUse', 'petLastPlay', 'unlockedCosmetics', 'equippedCosmetics', 'inv', 'cromos', 'bestiary']) {
    assert.deepEqual(restored[key], migrated[key], `legacy projection preserves ${key}`);
  }
});

test('invalid schema data is bounded and normalized; validation rejects malformed ownership and limits', () => {
  const profile = legacyProfile({
    pet: 'dragón-falso',
    petLove: 999,
    unlockedCosmetics: ['owned_hat'],
    equippedCosmetics: ['owned_hat', 'not_owned'],
    inv: JSON.parse('{"potion":2,"__proto__":{"injected":true}}'),
    characterSystem: {
      wardrobe: { outfits: { owned: ['set_good', 'bad id'], activeId: 'not_owned' } },
      companions: {
        maxActive: 99,
        activeIds: ['not_owned', 'comp_1', 'comp_2', 'comp_3', 'comp_4'],
        collection: [
          { id: 'comp_1', care: { love: 40 }, bond: { score: 40 } },
          { id: 'comp_2', care: { love: 50 }, bond: { score: 50 } },
          { id: 'comp_3', care: { love: 60 }, bond: { score: 60 } },
          { id: 'comp_4', care: { love: 70 }, bond: { score: 70 } },
          { id: 'not valid!', care: {}, bond: {} }
        ]
      }
    }
  });
  const normalized = CharacterSystem.normalizeUser(profile);
  assert.equal(normalized.pet, null);
  assert.deepEqual(normalized.characterSystem.wardrobe.equipped, ['owned_hat']);
  assert.deepEqual(normalized.characterSystem.wardrobe.outfits.owned, ['set_good']);
  assert.equal(normalized.characterSystem.wardrobe.outfits.activeId, null);
  assert.deepEqual(normalized.characterSystem.inventory.items, { potion: 2 }, 'dangerous object keys are discarded without losing safe entries');
  assert.equal(normalized.characterSystem.companions.maxActive, 3);
  assert.deepEqual(normalized.characterSystem.companions.activeIds, ['comp_1', 'comp_2', 'comp_3']);
  assert.equal(normalized.characterSystem.companions.collection.length, 4);
  assert.equal(CharacterSystem.validateUser(normalized).valid, true);

  const malformed = structuredClone(normalized.characterSystem);
  malformed.companions.activeIds = ['ghost', 'comp_1', 'comp_2', 'comp_3'];
  malformed.wardrobe.equipped = ['not_owned'];
  malformed.wardrobe.outfits.activeId = 'set_not_owned';
  malformed.body.skin = -1;
  const validation = CharacterSystem.validateCharacterSystem(malformed);
  assert.equal(validation.valid, false);
  assert.ok(validation.errors.some(error => error.includes('no pertenecientes')));
  assert.ok(validation.errors.some(error => error.includes('prendas desbloqueadas')));
  assert.ok(validation.errors.some(error => error.includes('conjuntos desbloqueados')));
  assert.ok(validation.errors.some(error => error.includes('índice')));
});

test('server sanitization migrates old users and server authority rejects forged companion/set ownership', () => {
  const legacy = legacyProfile({ pet: 'gato', petLove: 73 });
  const state = sanitizeState({ users: [legacy], schoolYear: 1 });
  const sanitized = state.users.find(user => user.id === legacy.id);
  assert.equal(sanitized.characterSystemVersion, 2);
  assert.equal(sanitized.characterSystem.companions.collection[0].id, 'gato');
  assert.equal(sanitized.characterSystem.companions.collection[0].care.love, 73);

  const serverUser = CharacterSystem.normalizeUser(legacyProfile({
    characterSystem: {
      companions: { collection: [{ id: 'lechuza', care: { love: 80 }, bond: { score: 80 } }] },
      wardrobe: { outfits: { owned: ['uniforme_base'], activeId: 'uniforme_base' } }
    }
  }));
  const attacker = legacyProfile({
    characterSystem: {
      companions: { collection: [{ id: 'dragon_legendario', care: { love: 100 }, bond: { score: 100 } }], activeIds: ['dragon_legendario'] },
      wardrobe: { outfits: { owned: ['vestido_restringido'], activeId: 'vestido_restringido' } }
    }
  });
  const merged = mergeServerAuthority(serverUser, attacker);
  const checked = sanitizeState({ users: [merged], schoolYear: 1 }).users.find(user => user.id === legacy.id);
  assert.deepEqual(checked.characterSystem.companions.collection.map(item => item.id), ['lechuza']);
  assert.deepEqual(checked.characterSystem.wardrobe.outfits.owned, ['uniforme_base']);
  assert.equal(checked.characterSystem.companions.activeIds.includes('dragon_legendario'), false);
});
