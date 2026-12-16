'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const CharacterSystem = require('../character-system');
const CharacterEditor = require('../character-editor');
const CharacterViewer = require('../character-viewer');
const WardrobeEditor = require('../wardrobe-editor');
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
  const viewer = fs.readFileSync(path.join(__dirname, '..', 'character-viewer.js'), 'utf8');
  const wardrobeEditor = fs.readFileSync(path.join(__dirname, '..', 'wardrobe-editor.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const viewportController = fs.readFileSync(path.join(__dirname, '..', 'src/rendering/three/viewport-controller.js'), 'utf8');
  assert.match(client, /<script src="\/character-system\.js"><\/script>/);
  assert.match(client, /<script src="\/character-viewer\.js"><\/script>/);
  assert.match(client, /<script src="\/character-editor\.js"><\/script>/);
  assert.match(client, /window\.CharacterViewer\.toViewerProfile\(user,profile3DPose\)/);
  assert.match(client, /onPreview3D:\(characterSystem,host,enabled,refreshing,look\)/);
  assert.match(client, /function disposeProfileScene\(renderer,scene\)/);
  // El control de frames se movió al módulo viewport-controller (Etapa 1); index.html
  // conserva el adaptador que registra las limpiezas en profile3DCleanups.
  assert.match(viewportController, /frameInterval=compact\?1000\/30:1000\/45/);
  assert.match(client, /registerCleanup:fn=>profile3DCleanups\.add\(fn\)/);
  assert.doesNotMatch(viewer, /sync_db|socket\.emit/);
  assert.match(client, /window\.CharacterSystem\.normalizeUser\(u\)/);
  assert.match(client, /window\.CharacterEditor\.mount/);
  assert.match(server, /require\('\.\/character-system'\)/);
  assert.match(server, /CharacterSystem\.validateUser\(normalizedCharacter\)/);
  assert.match(wardrobeEditor, /data-we-rename/);
  assert.match(wardrobeEditor, /data-we-delete/);
  assert.match(wardrobeEditor, /global\.confirm/);
  assert.match(client, /wardrobe:renameOutfit/);
  assert.match(client, /wardrobe:deleteOutfit/);
});

test('migrates legacy appearance, equipment, inventory and companion fields without dropping old fields', () => {
  const legacy = legacyProfile();
  const before = JSON.stringify(legacy);
  const migrated = CharacterSystem.normalizeUser(legacy);
  assert.equal(JSON.stringify(legacy), before, 'migration does not mutate the source profile');
  assert.equal(migrated.characterSystemVersion, 2);
  assert.deepEqual(migrated.characterSystem.body, { base: 'equilibrada', skin: 2, baseClothing: 5, height: 50, build: 50, shoulders: 50, torso: 50, waist: 50, hips: 50, armThickness: 50, legThickness: 50 });
  assert.equal(migrated.characterSystem.face.eyeColor, 3);
  assert.equal(migrated.characterSystem.face.eyes.variant, 2);
  assert.equal(migrated.characterSystem.face.eyes.size, 50);
  assert.equal(migrated.characterSystem.face.features, 1);
  assert.equal(migrated.characterSystem.face.details.freckles, true);
  assert.equal(migrated.characterSystem.face.expression, 'neutral');
  assert.equal(migrated.characterSystem.hair.styleIndex, 4);
  assert.equal(migrated.characterSystem.hair.styleId, 'extraLong');
  assert.equal(migrated.characterSystem.hair.style, 'rizado');
  assert.equal(migrated.characterSystem.hair.color, 6);
  assert.deepEqual(migrated.characterSystem.appearance, { pacifier: true, skinTone: 2, clothingStyle: 5, accessory: null });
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

test('extended body, face and hair fields have bounded defaults, ranges and reversible legacy mappings', () => {
  const migrated = CharacterSystem.migrateUser(legacyProfile());
  const c = migrated.characterSystem;
  assert.equal(c.body.base, 'equilibrada');
  for (const field of ['height','build','shoulders','torso','waist','hips','armThickness','legThickness']) assert.equal(c.body[field], 50);
  assert.deepEqual(CharacterSystem.BODY_BASES, ['estilizada','equilibrada','robusta']);
  assert.deepEqual(CharacterSystem.FACE_BASES, ['ovalado','redondeado','cuadrado','alargado','corazon']);
  assert.deepEqual(CharacterSystem.FACE_EXPRESSIONS, ['neutral','sonriente','seria','sorprendida','molesta']);
  assert.ok(CharacterSystem.HAIR_STYLE_CATALOG.some(style => style.categories.includes('trenzados')));
  assert.ok(CharacterSystem.HAIR_STYLE_CATALOG.some(style => style.categories.includes('ondulados')));
  const preset = CharacterSystem.applyBodyPreset(c, 'robusta');
  assert.equal(preset.body.base, 'robusta');
  assert.equal(preset.body.build, CharacterSystem.BODY_PRESETS.robusta.build);
  const canonicalOnly = CharacterSystem.normalizeUser({ id: 3, username: 'V2', look: {}, characterSystem: {
    body: { skin: 4, baseClothing: 2, height: 70 }, face: { eyeColor: 6, eyes: { variant: 5 }, facialHair: 'goatee' },
    hair: { styleId: 'wavy_shag', styleIndex: 4, color: 8, facialHair: 'goatee' }, appearance: { pacifier: true }
  } }).characterSystem;
  assert.equal(canonicalOnly.body.skin, 4);
  assert.equal(canonicalOnly.face.eyeColor, 6);
  assert.equal(canonicalOnly.hair.color, 8);
  assert.equal(canonicalOnly.hair.styleId, 'wavy_shag');
  assert.equal(canonicalOnly.appearance.pacifier, true);

  const corrupt = CharacterSystem.normalizeUser(legacyProfile({ look: { ...legacyProfile().look, skin: -8, clothing: 1001, eyeColor: 40, hairColor: -2, hair: 99, eyes: 99, features: 99, facialHair: 'invalid' }, characterSystem: {
    body: { base: 'gigante', height: -40, build: 140, shoulders: 51.4, torso: 'x', waist: 50, hips: 50, armThickness: 50, legThickness: 50 },
    face: { base: 'alien', jaw: -10, cheekbones: 400, eyes: { shape: 'laser', size: 200, separation: -4, tilt: 90 }, eyebrows: { shape: 'horns', thickness: 120, arch: -2 }, nose: { size: 200, width: -10 }, lips: { size: 44, fullness: 150 }, ears: { size: -1, angle: -90 }, details: { freckles: 'yes', moles: 50, scars: -2, darkCircles: 999, blush: -1, magicalMark: 'dragon' }, expression: 'furious' },
    hair: { styleId: 'unknown', styleIndex: 120, color: -2, bangs: { enabled: 1, type: 'sideways' }, highlights: { enabled: true, color: 999 }, gradient: { enabled: false, color: -5 }, facialHair: 'invalid' }
  } }));
  const safe = corrupt.characterSystem;
  assert.equal(safe.body.base, 'equilibrada');
  assert.equal(safe.body.height, 0);
  assert.equal(safe.body.build, 100);
  assert.equal(safe.body.shoulders, 51);
  assert.equal(safe.face.base, 'ovalado');
  assert.equal(safe.face.jaw, 0);
  assert.equal(safe.face.cheekbones, 100);
  assert.equal(safe.face.eyes.size, 100);
  assert.equal(safe.face.eyes.separation, 0);
  assert.equal(safe.face.eyes.tilt, 30);
  assert.equal(safe.face.details.moles, 5);
  assert.equal(safe.face.details.scars, 0);
  assert.equal(safe.face.details.darkCircles, 100);
  assert.equal(safe.face.expression, 'neutral');
  assert.equal(safe.hair.styleId, 'buzzcut');
  assert.equal(safe.hair.color, 0);
  assert.equal(safe.hair.bangs.enabled, false);
  assert.equal(safe.hair.bangs.type, 'recto');
  assert.equal(safe.hair.highlights.color, 2);
  assert.deepEqual(CharacterSystem.validateUser(corrupt), { valid: true, errors: [] });
  const legacy = CharacterSystem.toLegacyUser(corrupt);
  assert.equal(legacy.look.hair, safe.hair.styleIndex);
  assert.equal(legacy.look.hairColor, safe.hair.color);
  assert.equal(legacy.look.eyes, safe.face.eyes.variant);
  const preview = CharacterEditor.avatarSvg(safe, {
    skinColors: ['#f6d7bd','#e8b98f','#c98e63','#9a6440','#6b4128'].map(color => ({ color })),
    hairColors: Array.from({ length: 10 }, (_, i) => ({ color: `#${String(i).repeat(6)}` })),
    eyeColors: Array.from({ length: 7 }, () => ({ color: '#332211' }))
  });
  assert.match(preview, /<svg[\s\S]*?aria-label="Vista previa"/);
  assert.match(preview, /viewBox="0 0 120 184"/);
});

test('profile viewer projection consumes v2 shape, hair, face and local pose while retaining legacy migration', () => {
  const oldViewer = CharacterViewer.toViewerProfile(legacyProfile(), 'invalid-pose');
  assert.equal(oldViewer.version, 2);
  assert.equal(oldViewer.pose, 'neutral');
  assert.equal(oldViewer.body.skin, 2);
  assert.equal(oldViewer.hair.styleIndex, 4);
  assert.equal(oldViewer.face.eyeColor, 3);

  const base = CharacterSystem.normalizeUser(legacyProfile());
  const modern = {
    ...base,
    look: { ...base.look, hair: 14, hairColor: 7, eyeColor: 5 },
    characterSystem: {
      ...base.characterSystem,
      body: { ...base.characterSystem.body, base: 'robusta', height: 82, build: 74, shoulders: 69, waist: 63 },
      face: { ...base.characterSystem.face, expression: 'sorprendida', eyeColor: 5, eyes: { ...base.characterSystem.face.eyes, size: 76, separation: 62 } },
      hair: {
        ...base.characterSystem.hair, styleId: 'french_braid', styleIndex: 14, color: 7,
        bangs: { enabled: true, type: 'cortina' }, highlights: { enabled: true, color: 4 }, gradient: { enabled: true, color: 8 }
      }
    }
  };
  const viewer = CharacterViewer.toViewerProfile(modern, 'guardia');
  assert.equal(viewer.pose, 'guardia');
  assert.equal(viewer.body.base, 'robusta');
  assert.equal(viewer.body.height, 82);
  assert.equal(viewer.body.shoulders, 69);
  assert.equal(viewer.face.expression, 'sorprendida');
  assert.equal(viewer.face.eyeColor, 5);
  assert.equal(viewer.hair.styleId, 'french_braid');
  assert.equal(viewer.hair.color, 7);
  assert.deepEqual(viewer.hair.bangs, { enabled: true, type: 'cortina' });
  assert.deepEqual(viewer.hair.highlights, { enabled: true, color: 4 });
  assert.deepEqual(viewer.hair.gradient, { enabled: true, color: 8 });
  assert.equal(viewer.wardrobe.presetId, 'uniforme_habitual');
  assert.deepEqual(viewer.wardrobe.layers, CharacterSystem.OUTFIT_PRESETS[0].layers);
  assert.equal(viewer.wardrobe.housePalette.primary, CharacterSystem.HOUSE_UNIFORMS[viewer.house].primary);
  assert.ok(viewer.wardrobe.cosmetics.includes('bufanda_weasley'));
  assert.ok(Object.isFrozen(viewer) && Object.isFrozen(viewer.hair.categories) && Object.isFrozen(viewer.wardrobe.layers.accessories));
});

test('wardrobe presets, house uniforms, owned layers and saved outfits normalize and validate safely', () => {
  assert.deepEqual(CharacterSystem.OUTFIT_PRESETS.map(preset => preset.name), [
    'Uniforme habitual','Atuendo informal','Atuendo ceremonial','Ropa de invierno','Conjunto personalizado'
  ]);
  assert.deepEqual(Object.keys(CharacterSystem.HOUSE_UNIFORMS).sort(), ['gryffindor','hufflepuff','ravenclaw','slytherin']);
  assert.ok(CharacterSystem.WARDROBE_LAYER_CATALOG.length >= 45, 'the catalog covers expanded layers and accessories');
  assert.ok(['uniforme','informal','ceremonial','invierno','quidditch'].every(occasion => CharacterSystem.WARDROBE_LAYER_CATALOG.some(item => item.occasion === occasion)));
  for (const cosmetic of ['mascara_navidad','anillo_blaise','cinta_hannah','escudo_ernie']) assert.ok(CharacterSystem.WARDROBE_LAYER_CATALOG.some(item => item.cosmeticId === cosmetic));
  const visualWinter = CharacterSystem.normalizeUser(legacyProfile({
    unlockedCosmetics: ['mascara_navidad'], equippedCosmetics: ['mascara_navidad'],
    characterSystem: { wardrobe: { presetId: 'ropa_invierno', layers: { ...CharacterSystem.OUTFIT_PRESETS[3].layers, robe: 'tunica_gala', accessories: ['mascara_navidad'] } } }
  }));
  const visualSvg = CharacterEditor.avatarSvg(visualWinter.characterSystem, { house: 'gryffindor' });
  assert.match(visualSvg, /#37455b/, 'the SVG preview renders the winter cloak');
  assert.match(visualSvg, /#875d9b/, 'the character editor SVG preview renders the unlocked Yule mask');
  const wardrobeSvg = WardrobeEditor.previewSvg(visualWinter.characterSystem.wardrobe.layers, 'gryffindor');
  assert.match(wardrobeSvg, /#37455b/, 'the wardrobe SVG preview renders the winter cloak');
  assert.match(wardrobeSvg, /#875d9b/, 'the wardrobe SVG preview renders the unlocked Yule mask');
  const old = CharacterSystem.normalizeUser(legacyProfile());
  assert.equal(old.characterSystem.wardrobe.layers.robe, 'tunica_casa');
  assert.deepEqual(old.characterSystem.wardrobe.outfits.saved, []);
  assert.deepEqual(CharacterSystem.toLegacyUser(old).equippedCosmetics, ['bufanda_weasley']);
  assert.deepEqual(CharacterSystem.toLegacyUser(old).unlockedCosmetics, ['bufanda_weasley','tunica_gala']);

  const unlocked = ['gafas_harry','bufanda_weasley','tunica_gala','mascara_navidad'];
  const winter = CharacterSystem.OUTFIT_PRESETS.find(preset => preset.id === 'ropa_invierno');
  const outfit = CharacterSystem.normalizeOutfit({
    id: 'outfit_test', name: 'Invierno de casa', presetId: winter.id, house: 'gryffindor', clothingIndex: 3,
    layers: { ...winter.layers, neckwear: 'bufanda_weasley', accessories: ['gafas_harry'] },
    cosmetics: ['bufanda_weasley','gafas_harry'], createdAt: 100
  }, { unlockedCosmetics: unlocked, house: 'gryffindor' });
  assert.deepEqual(CharacterSystem.validateOutfit(outfit, { unlockedCosmetics: unlocked, house: 'gryffindor' }), { valid: true, errors: [] });
  assert.deepEqual(CharacterSystem.cosmeticIdsFromLayers(outfit.layers).sort(), ['bufanda_weasley','gafas_harry']);

  const locked = CharacterSystem.validateOutfit({ ...outfit, layers: { ...outfit.layers, accessories: ['gafas_luna'] }, cosmetics: [] }, { unlockedCosmetics: unlocked, house: 'gryffindor' });
  assert.equal(locked.valid, false);
  assert.ok(locked.errors.some(error => error.includes('no desbloqueado')));
  const intersecting = CharacterSystem.validateWardrobeLayers({ ...winter.layers, robe: 'tunica_formal', cloak: 'capa_invierno' }, unlocked);
  assert.equal(intersecting.valid, false);
  assert.ok(intersecting.errors.some(error => error.includes('túnica ceremonial')));
  const wrongSlot = CharacterSystem.validateWardrobeLayers({ ...winter.layers, upper: 'bufanda_weasley' }, unlocked);
  assert.equal(wrongSlot.valid, false);
  const handConflict = CharacterSystem.validateWardrobeLayers({ ...winter.layers, accessories: ['libro_hermione','pluma_cho'] }, ['libro_hermione','pluma_cho']);
  assert.equal(handConflict.valid, false);
  const wrongHouse = CharacterSystem.validateOutfit(outfit, { unlockedCosmetics: unlocked, house: 'ravenclaw' });
  assert.ok(wrongHouse.errors.some(error => error.includes('respetar la casa')));

  const profile = CharacterSystem.normalizeUser(legacyProfile({
    unlockedCosmetics: unlocked, equippedCosmetics: ['gafas_harry'],
    characterSystem: { wardrobe: { layers: outfit.layers, outfits: { owned: [outfit.id], activeId: outfit.id, saved: [outfit] } } }
  }));
  assert.equal(profile.characterSystem.wardrobe.outfits.saved.length, 1);
  assert.equal(profile.characterSystem.wardrobe.outfits.activeId, outfit.id);
  assert.deepEqual(CharacterSystem.validateUser(profile), { valid: true, errors: [] });
  const renamed = CharacterSystem.renameSavedOutfit(profile.characterSystem.wardrobe, outfit.id, 'Invierno de Ariadna Ágil');
  assert.equal(renamed.ok, true);
  assert.equal(renamed.outfit.name, 'Invierno de Ariadna Ágil');
  assert.equal(renamed.wardrobe.outfits.activeId, outfit.id, 'renaming preserves the active outfit');
  assert.equal(CharacterSystem.renameSavedOutfit(profile.characterSystem.wardrobe, outfit.id, 'Nombre <inseguro>').ok, false);
  assert.equal(CharacterSystem.renameSavedOutfit(profile.characterSystem.wardrobe, outfit.id, 'x'.repeat(33)).ok, false);
  assert.equal(CharacterSystem.renameSavedOutfit(profile.characterSystem.wardrobe, 'outfit_other', 'Ajeno').ok, false);
  const deleted = CharacterSystem.deleteSavedOutfit(renamed.wardrobe, outfit.id);
  assert.equal(deleted.ok, true);
  assert.equal(deleted.wardrobe.outfits.activeId, null, 'deleting the active outfit clears activeId');
  assert.deepEqual(deleted.wardrobe.outfits.saved, []);
  assert.deepEqual(deleted.wardrobe.outfits.owned, []);
  assert.deepEqual(CharacterSystem.deleteSavedOutfit(profile.characterSystem.wardrobe, 'outfit_other').ok, false);
  const legacy = CharacterSystem.toLegacyUser(profile);
  assert.deepEqual(legacy.unlockedCosmetics, unlocked);
  assert.deepEqual(legacy.equippedCosmetics, ['gafas_harry']);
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
  malformed.body.height = 101;
  malformed.face.eyes.size = 101;
  malformed.hair.color = 99;
  const validation = CharacterSystem.validateCharacterSystem(malformed);
  assert.equal(validation.valid, false);
  assert.ok(validation.errors.some(error => error.includes('no pertenecientes')));
  assert.ok(validation.errors.some(error => error.includes('prendas desbloqueadas')));
  assert.ok(validation.errors.some(error => error.includes('conjuntos desbloqueados')));
  assert.ok(validation.errors.some(error => error.includes('body.height fuera de rango')));
  assert.ok(validation.errors.some(error => error.includes('face.eyes.size fuera de rango')));
  assert.ok(validation.errors.some(error => error.includes('hair.color fuera de rango')));
});

test('server sanitization migrates old users and server authority rejects forged companion/set ownership', () => {
  const legacy = legacyProfile({ pet: 'gato', petLove: 73, characterSystem: {
    body: { height: 900 }, face: { eyes: { size: -30 } }, hair: { bangs: { enabled: true, type: 'impossible' } }
  } });
  const state = sanitizeState({ users: [legacy], schoolYear: 1 });
  const sanitized = state.users.find(user => user.id === legacy.id);
  assert.equal(sanitized.characterSystemVersion, 2);
  assert.equal(sanitized.characterSystem.companions.collection[0].id, 'gato');
  assert.equal(sanitized.characterSystem.companions.collection[0].care.love, 73);
  assert.equal(sanitized.characterSystem.body.height, 100, 'server sanitizer bounds body proportions');
  assert.equal(sanitized.characterSystem.face.eyes.size, 0, 'server sanitizer bounds facial parameters');
  assert.equal(sanitized.characterSystem.hair.bangs.type, 'recto', 'server sanitizer replaces unsupported hair variants');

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
