'use strict';

/**
 * Canonical version-2 character profile shared by browser and server.
 * Legacy fields remain the compatibility projection; new cosmetic attributes
 * live here and are range-normalized on every boundary.
 */
const CHARACTER_SYSTEM_VERSION = 2;
const MAX_ACTIVE_COMPANIONS = 3;
const MAX_COLLECTION_ITEMS = 64;
const VALID_LEGACY_PETS = new Set(['lechuza', 'gato', 'sapo', 'rata']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const BODY_BASES = ['estilizada', 'equilibrada', 'robusta'];
const BODY_PRESETS = Object.freeze({
  estilizada: Object.freeze({ height: 56, build: 38, shoulders: 40, torso: 43, waist: 40, hips: 44, armThickness: 38, legThickness: 42 }),
  equilibrada: Object.freeze({ height: 50, build: 50, shoulders: 50, torso: 50, waist: 50, hips: 50, armThickness: 50, legThickness: 50 }),
  robusta: Object.freeze({ height: 48, build: 68, shoulders: 64, torso: 66, waist: 62, hips: 64, armThickness: 66, legThickness: 65 })
});
const FACE_BASES = ['ovalado', 'redondeado', 'cuadrado', 'alargado', 'corazon'];
const FACE_EXPRESSIONS = ['neutral', 'sonriente', 'seria', 'sorprendida', 'molesta'];
const EYE_SHAPES = ['almendrado', 'redondeado', 'rasgado', 'caido'];
const EYEBROW_SHAPES = ['natural', 'rectas', 'arqueadas', 'finas', 'gruesas'];
const MAGICAL_MARKS = ['ninguna', 'runa', 'estrella', 'constelacion'];
const BANGS_TYPES = ['recto', 'cortina', 'lateral', 'rizado'];
const HAIR_CATEGORIES = ['cortos', 'largos', 'lisos', 'ondulados', 'rizados', 'recogidos', 'trenzados'];
const HAIR_STYLE_CATALOG = Object.freeze([
  { id: 'buzzcut', label: 'Buzzcut', categories: ['cortos'], legacyIndex: 0 },
  { id: 'fade', label: 'Degradado', categories: ['cortos'], legacyIndex: 1 },
  { id: 'shortCombover', label: 'Raya al lado', categories: ['cortos', 'lisos'], legacyIndex: 2 },
  { id: 'long', label: 'Melena larga', categories: ['largos', 'lisos'], legacyIndex: 3 },
  { id: 'extraLong', label: 'Melena extra larga', categories: ['largos', 'ondulados'], legacyIndex: 4 },
  { id: 'curly', label: 'Rizos afro', categories: ['cortos', 'rizados'], legacyIndex: 5 },
  { id: 'curlyBun', label: 'Moño rizado', categories: ['rizados', 'recogidos'], legacyIndex: 6 },
  { id: 'bunUndercut', label: 'Undercut con moño', categories: ['cortos', 'recogidos'], legacyIndex: 7 },
  { id: 'pigtails', label: 'Dos coletas', categories: ['largos', 'recogidos'], legacyIndex: 8 },
  { id: 'mohawk', label: 'Mohawk', categories: ['cortos'], legacyIndex: 9 },
  { id: 'sideShave', label: 'Rapado lateral', categories: ['cortos'], legacyIndex: 10 },
  { id: 'curlyHighTop', label: 'Rizos altos', categories: ['cortos', 'rizados'], legacyIndex: 11 },
  { id: 'bobCut', label: 'Bob clásico', categories: ['cortos', 'lisos'], legacyIndex: 12 },
  { id: 'bobBangs', label: 'Bob con flequillo', categories: ['cortos', 'lisos'], legacyIndex: 13 },
  { id: 'straightBun', label: 'Moño alto elegante', categories: ['largos', 'recogidos'], legacyIndex: 14 },
  { id: 'shortComboverChops', label: 'Despeinado buscador', categories: ['cortos', 'ondulados'], legacyIndex: 15 },
  { id: 'bald', label: 'Calvo', categories: ['cortos'], legacyIndex: 16 },
  { id: 'balding', label: 'Entradas', categories: ['cortos'], legacyIndex: 17 },
  { id: 'cap', label: 'Gorra', categories: ['cortos'], legacyIndex: 18 },
  { id: 'beanie', label: 'Gorro', categories: ['cortos'], legacyIndex: 19 },
  { id: 'braid_classic', label: 'Trenza clásica', categories: ['largos', 'trenzados'], legacyIndex: 8 },
  { id: 'braids', label: 'Trenzas dobles', categories: ['largos', 'trenzados'], legacyIndex: 8 },
  { id: 'french_braid', label: 'Trenza francesa', categories: ['largos', 'trenzados', 'recogidos'], legacyIndex: 14 },
  { id: 'braided_bun', label: 'Moño trenzado', categories: ['trenzados', 'recogidos'], legacyIndex: 14 },
  { id: 'wavy_shag', label: 'Melena ondulada', categories: ['largos', 'ondulados'], legacyIndex: 4 },
  { id: 'wavy_bob', label: 'Bob ondulado', categories: ['cortos', 'ondulados'], legacyIndex: 12 },
  { id: 'long_curls', label: 'Rizos largos', categories: ['largos', 'rizados'], legacyIndex: 5 },
  { id: 'low_ponytail', label: 'Coleta baja', categories: ['largos', 'recogidos'], legacyIndex: 3 }
]);
const HAIR_COLOR_COUNT = 10;
const EYE_COLOR_COUNT = 7;
const LEGACY_EYE_VARIANT_MAX = 5;
const FACIAL_HAIR_STYLES = ['none', 'walrus', 'shadow', 'goatee'];

function isRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
function boundedIndex(value, fallback = 0, max = 1000) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : fallback;
}
function boundedRange(value, fallback = 50, min = 0, max = 100) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}
function boundedScore(value, fallback = 50) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : fallback;
}
function enumValue(value, values, fallback) { return values.includes(value) ? value : fallback; }
function safeId(value) {
  if (typeof value !== 'string') return '';
  const id = value.trim();
  return /^[a-zA-Z0-9_-]{1,64}$/.test(id) ? id : '';
}
function cleanIds(value, limit = MAX_COLLECTION_ITEMS) {
  if (!Array.isArray(value)) return [];
  const ids = [];
  const seen = new Set();
  for (const item of value) {
    const id = safeId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id); ids.push(id);
    if (ids.length >= limit) break;
  }
  return ids;
}
function cloneJson(value) {
  try { const json = JSON.stringify(value); return json === undefined ? null : JSON.parse(json); }
  catch (_) { return null; }
}
function cloneRecord(value, maxKeys = 512) {
  if (!isRecord(value)) return {};
  const out = {};
  for (const key of Object.keys(value).slice(0, maxKeys)) {
    if (BLOCKED_KEYS.has(key)) continue;
    const cloned = cloneJson(value[key]);
    if (cloned !== null || value[key] === null) out[key] = cloned;
  }
  return out;
}
function cleanStamp(value) {
  if (typeof value === 'string') return value.slice(0, 80) || null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function legacyHairStyleId(styleIndex) {
  const entry = HAIR_STYLE_CATALOG.find(style => style.legacyIndex === styleIndex);
  return entry ? entry.id : HAIR_STYLE_CATALOG[0].id;
}
function normalizeBody(current, legacyLook) {
  const base = enumValue(current.base, BODY_BASES, 'equilibrada');
  const preset = BODY_PRESETS[base];
  return {
    base,
    skin: boundedIndex(legacyLook.skin ?? current.skin, 0, 4),
    baseClothing: boundedIndex(legacyLook.clothing ?? current.baseClothing, 0, 1000),
    height: boundedRange(current.height, preset.height),
    build: boundedRange(current.build, preset.build),
    shoulders: boundedRange(current.shoulders, preset.shoulders),
    torso: boundedRange(current.torso, preset.torso),
    waist: boundedRange(current.waist, preset.waist),
    hips: boundedRange(current.hips, preset.hips),
    armThickness: boundedRange(current.armThickness, preset.armThickness),
    legThickness: boundedRange(current.legThickness, preset.legThickness)
  };
}
function normalizeFace(current, legacyLook) {
  const eyes = isRecord(current.eyes) ? current.eyes : {};
  const oldEyeVariant = boundedIndex(legacyLook.eyes ?? eyes.variant, 0, LEGACY_EYE_VARIANT_MAX);
  const oldFeatures = boundedIndex(legacyLook.features ?? current.features, 0, 3);
  const eyebrows = isRecord(current.eyebrows) ? current.eyebrows : {};
  const nose = isRecord(current.nose) ? current.nose : {};
  const lips = isRecord(current.lips) ? current.lips : {};
  const ears = isRecord(current.ears) ? current.ears : {};
  const details = isRecord(current.details) ? current.details : {};
  const facialHair = enumValue(legacyLook.facialHair ?? current.facialHair, FACIAL_HAIR_STYLES, 'none');
  return {
    base: enumValue(current.base, FACE_BASES, 'ovalado'),
    jaw: boundedRange(current.jaw, 50),
    cheekbones: boundedRange(current.cheekbones, 50),
    eyeColor: boundedIndex(legacyLook.eyeColor ?? current.eyeColor, oldEyeVariant, EYE_COLOR_COUNT - 1),
    eyes: {
      variant: oldEyeVariant,
      shape: enumValue(eyes.shape, EYE_SHAPES, 'almendrado'),
      size: boundedRange(eyes.size, 50),
      separation: boundedRange(eyes.separation, 50),
      tilt: boundedRange(eyes.tilt, 0, -30, 30)
    },
    eyebrows: {
      shape: enumValue(eyebrows.shape, EYEBROW_SHAPES, 'natural'),
      thickness: boundedRange(eyebrows.thickness, 50),
      arch: boundedRange(eyebrows.arch, 50)
    },
    nose: { size: boundedRange(nose.size, 50), width: boundedRange(nose.width, 50) },
    lips: { size: boundedRange(lips.size, 50), fullness: boundedRange(lips.fullness, 50) },
    ears: { size: boundedRange(ears.size, 50), angle: boundedRange(ears.angle, 0, -30, 30) },
    features: oldFeatures,
    facialHair,
    details: {
      freckles: typeof details.freckles === 'boolean' ? details.freckles : oldFeatures === 1,
      moles: boundedRange(details.moles, 0, 0, 5),
      scars: boundedRange(details.scars, 0, 0, 3),
      darkCircles: boundedRange(details.darkCircles, 0),
      blush: boundedRange(details.blush, oldFeatures === 2 ? 35 : 0),
      magicalMark: enumValue(details.magicalMark, MAGICAL_MARKS, oldFeatures === 3 ? 'estrella' : 'ninguna')
    },
    expression: enumValue(current.expression, FACE_EXPRESSIONS, 'neutral')
  };
}
function normalizeHair(current, legacyLook) {
  const storedIndex = boundedIndex(current.styleIndex, boundedIndex(legacyLook.hair, 0, 19), 19);
  const legacyIndex = boundedIndex(legacyLook.hair, storedIndex, 19);
  // Old clients only edit look.hair. If it changed since the canonical mirror,
  // follow that change; otherwise preserve a newer styleId from the editor.
  const styleIndex = current.styleIndex != null && legacyIndex === storedIndex ? storedIndex : legacyIndex;
  const catalogStyle = HAIR_STYLE_CATALOG.find(item => item.id === current.styleId);
  const styleId = catalogStyle && styleIndex === storedIndex ? catalogStyle.id : legacyHairStyleId(styleIndex);
  const bangs = isRecord(current.bangs) ? current.bangs : {};
  const highlights = isRecord(current.highlights) ? current.highlights : {};
  const gradient = isRecord(current.gradient) ? current.gradient : {};
  const facialHair = enumValue(legacyLook.facialHair ?? current.facialHair, FACIAL_HAIR_STYLES, 'none');
  return {
    styleIndex,
    styleId,
    categories: [...(HAIR_STYLE_CATALOG.find(item => item.id === styleId)?.categories || [])],
    style: typeof (legacyLook.style ?? current.style) === 'string' ? (legacyLook.style ?? current.style).slice(0, 32) : 'corto',
    color: boundedIndex(legacyLook.hairColor ?? current.color, 0, HAIR_COLOR_COUNT - 1),
    bangs: { enabled: bangs.enabled === true, type: enumValue(bangs.type, BANGS_TYPES, 'recto') },
    highlights: { enabled: highlights.enabled === true, color: boundedIndex(highlights.color, 2, HAIR_COLOR_COUNT - 1) },
    gradient: { enabled: gradient.enabled === true, color: boundedIndex(gradient.color, 1, HAIR_COLOR_COUNT - 1) },
    facialHair
  };
}
function normalizeCompanion(entry, active, legacyUser) {
  const id = safeId(entry && entry.id);
  if (!id) return null;
  const careIn = isRecord(entry.care) ? entry.care : {};
  const bondIn = isRecord(entry.bond) ? entry.bond : {};
  const isLegacyActive = id === legacyUser.pet;
  const love = isLegacyActive ? boundedScore(legacyUser.petLove) : boundedScore(careIn.love, boundedScore(bondIn.score));
  const lastUse = isLegacyActive ? cleanStamp(legacyUser.petLastUse) : cleanStamp(careIn.lastUse);
  const lastPlay = isLegacyActive ? cleanStamp(legacyUser.petLastPlay) : cleanStamp(careIn.lastPlay);
  return { id, active: !!active, care: { love, lastUse, lastPlay }, bond: { score: isLegacyActive ? love : boundedScore(bondIn.score, love) } };
}
function normalizeCompanions(user, companionSource) {
  const system = isRecord(user.characterSystem) ? user.characterSystem : {};
  const current = isRecord(system.companions) ? system.companions : {};
  const sourceCollection = Array.isArray(companionSource) ? companionSource : Array.isArray(current.collection) ? current.collection : [];
  const pet = VALID_LEGACY_PETS.has(user.pet) ? user.pet : null;
  const rawById = new Map();
  for (const item of sourceCollection.slice(0, MAX_COLLECTION_ITEMS)) {
    if (!isRecord(item)) continue;
    const id = safeId(item.id);
    if (id && !rawById.has(id)) rawById.set(id, item);
  }
  if (pet && !rawById.has(pet)) rawById.set(pet, { id: pet });
  const ownedIds = [...rawById.keys()].slice(0, MAX_COLLECTION_ITEMS);
  const owned = new Set(ownedIds);
  const requestedActive = cleanIds(current.activeIds).filter(id => owned.has(id));
  if (pet && owned.has(pet) && !requestedActive.includes(pet)) requestedActive.unshift(pet);
  const activeIds = [...new Set(requestedActive)].slice(0, MAX_ACTIVE_COMPANIONS);
  const active = new Set(activeIds);
  const collection = ownedIds.map(id => normalizeCompanion(rawById.get(id), active.has(id), { ...user, pet }));
  return { maxActive: MAX_ACTIVE_COMPANIONS, collection, activeIds };
}

function normalizeCharacterSystem(user, options = {}) {
  const legacyLook = isRecord(user.look) ? user.look : {};
  const currentSystem = isRecord(user.characterSystem) ? user.characterSystem : {};
  const currentBody = isRecord(currentSystem.body) ? currentSystem.body : {};
  const currentFace = isRecord(currentSystem.face) ? currentSystem.face : {};
  const currentHair = isRecord(currentSystem.hair) ? currentSystem.hair : {};
  const currentAppearance = isRecord(currentSystem.appearance) ? currentSystem.appearance : {};
  const legacyWardrobe = isRecord(currentSystem.wardrobe) ? currentSystem.wardrobe : {};
  const legacyOutfits = isRecord(legacyWardrobe.outfits) ? legacyWardrobe.outfits : {};
  const unlocked = cleanIds(user.unlockedCosmetics);
  const equipped = cleanIds(user.equippedCosmetics).filter(id => unlocked.includes(id));
  const ownedOutfits = cleanIds(options.ownedOutfits || legacyOutfits.owned);
  const activeOutfit = safeId(legacyOutfits.activeId);
  const wand = isRecord(user.wand) ? cloneRecord(user.wand, 32) : null;
  if (wand) {
    if (wand.core != null) wand.core = safeId(String(wand.core)) || null;
    if (wand.wood != null) wand.wood = safeId(String(wand.wood)) || null;
    const length = Math.floor(Number(wand.length));
    wand.length = Number.isFinite(length) && length >= 15 && length <= 45 ? length : null;
    const chosenAt = Number(wand.chosenAt);
    wand.chosenAt = Number.isFinite(chosenAt) && chosenAt >= 0 ? chosenAt : null;
  }
  const sourcePet = VALID_LEGACY_PETS.has(user.pet) ? user.pet : null;
  const normalizedUser = { ...user, pet: sourcePet };
  const items = cloneRecord(user.inv);
  const cards = cloneRecord(user.cromos);
  const bestiary = cleanIds(user.bestiary);
  const body = normalizeBody(currentBody, legacyLook);
  const face = normalizeFace(currentFace, legacyLook);
  const hair = normalizeHair(currentHair, legacyLook);
  // Facial hair is mirrored under hair (editor ownership) and face/legacy look
  // (old avatar renderer), so either representation remains interoperable.
  face.facialHair = hair.facialHair;
  return {
    version: CHARACTER_SYSTEM_VERSION,
    body,
    face,
    hair,
    appearance: { pacifier: typeof legacyLook.pacifier === 'boolean' ? legacyLook.pacifier : currentAppearance.pacifier === true, skinTone: body.skin, clothingStyle: body.baseClothing, accessory: safeId(currentAppearance.accessory) || null },
    wardrobe: { unlocked, equipped, outfits: { owned: ownedOutfits, activeId: activeOutfit && ownedOutfits.includes(activeOutfit) ? activeOutfit : null } },
    equipment: { wand, title: user.title == null ? null : safeId(String(user.title)) || null },
    inventory: { items, cards, bestiary },
    companions: normalizeCompanions(normalizedUser, options.companions)
  };
}
function normalizeUser(user, options = {}) {
  if (!isRecord(user)) return user;
  const out = { ...user };
  out.pet = VALID_LEGACY_PETS.has(user.pet) ? user.pet : null;
  out.characterSystemVersion = CHARACTER_SYSTEM_VERSION;
  out.characterSystem = normalizeCharacterSystem(out, options);
  return out;
}
function migrateUser(user, options = {}) { return normalizeUser(user, options); }
function applyBodyPreset(characterSystem, base) {
  if (!isRecord(characterSystem)) return characterSystem;
  const selected = enumValue(base, BODY_BASES, 'equilibrada');
  const current = isRecord(characterSystem.body) ? characterSystem.body : {};
  return { ...characterSystem, body: { ...current, ...BODY_PRESETS[selected], base: selected } };
}

function validateCharacterSystem(data) {
  const errors = [];
  if (!isRecord(data)) return { valid: false, errors: ['characterSystem debe ser un objeto'] };
  if (data.version !== CHARACTER_SYSTEM_VERSION) errors.push('versión de characterSystem incompatible');
  for (const key of ['body', 'face', 'hair', 'appearance', 'wardrobe', 'equipment', 'inventory', 'companions']) {
    if (!isRecord(data[key])) errors.push(`${key} debe ser un objeto`);
  }
  if (isRecord(data.body)) {
    if (!BODY_BASES.includes(data.body.base)) errors.push('body.base inválido');
    if (!Number.isInteger(data.body.skin) || data.body.skin < 0 || data.body.skin > 4) errors.push('body.skin fuera de rango');
    if (!Number.isInteger(data.body.baseClothing) || data.body.baseClothing < 0 || data.body.baseClothing > 1000) errors.push('body.baseClothing fuera de rango');
    for (const key of ['height','build','shoulders','torso','waist','hips','armThickness','legThickness']) {
      if (!Number.isInteger(data.body[key]) || data.body[key] < 0 || data.body[key] > 100) errors.push(`body.${key} fuera de rango`);
    }
  }
  if (isRecord(data.face)) {
    if (!FACE_BASES.includes(data.face.base)) errors.push('face.base inválido');
    if (!FACE_EXPRESSIONS.includes(data.face.expression)) errors.push('face.expression inválida');
    for (const key of ['jaw','cheekbones']) if (!Number.isInteger(data.face[key]) || data.face[key] < 0 || data.face[key] > 100) errors.push(`face.${key} fuera de rango`);
    if (!Number.isInteger(data.face.eyeColor) || data.face.eyeColor < 0 || data.face.eyeColor >= EYE_COLOR_COUNT) errors.push('face.eyeColor fuera de rango');
    if (!Number.isInteger(data.face.features) || data.face.features < 0 || data.face.features > 3) errors.push('face.features fuera de rango');
    if (!FACIAL_HAIR_STYLES.includes(data.face.facialHair)) errors.push('face.facialHair inválido');
    const eyes = isRecord(data.face.eyes) ? data.face.eyes : {};
    if (!EYE_SHAPES.includes(eyes.shape)) errors.push('face.eyes.shape inválida');
    if (!Number.isInteger(eyes.variant) || eyes.variant < 0 || eyes.variant > LEGACY_EYE_VARIANT_MAX) errors.push('face.eyes.variant fuera de rango');
    for (const key of ['size','separation']) if (!Number.isInteger(eyes[key]) || eyes[key] < 0 || eyes[key] > 100) errors.push(`face.eyes.${key} fuera de rango`);
    if (!Number.isInteger(eyes.tilt) || eyes.tilt < -30 || eyes.tilt > 30) errors.push('face.eyes.tilt fuera de rango');
    const eyebrows = isRecord(data.face.eyebrows) ? data.face.eyebrows : {};
    if (!EYEBROW_SHAPES.includes(eyebrows.shape)) errors.push('face.eyebrows.shape inválida');
    for (const key of ['thickness','arch']) if (!Number.isInteger(eyebrows[key]) || eyebrows[key] < 0 || eyebrows[key] > 100) errors.push(`face.eyebrows.${key} fuera de rango`);
    const faceRanges = { nose: ['size','width'], lips: ['size','fullness'], ears: ['size','angle'] };
    for (const [groupName, fields] of Object.entries(faceRanges)) {
      const group = isRecord(data.face[groupName]) ? data.face[groupName] : {};
      for (const key of fields) {
        const min = groupName === 'ears' && key === 'angle' ? -30 : 0;
        const max = groupName === 'ears' && key === 'angle' ? 30 : 100;
        if (!Number.isInteger(group[key]) || group[key] < min || group[key] > max) errors.push(`face.${groupName}.${key} fuera de rango`);
      }
    }
    const details = isRecord(data.face.details) ? data.face.details : {};
    if (typeof details.freckles !== 'boolean') errors.push('face.details.freckles debe ser booleano');
    if (!Number.isInteger(details.moles) || details.moles < 0 || details.moles > 5) errors.push('face.details.moles fuera de rango');
    if (!Number.isInteger(details.scars) || details.scars < 0 || details.scars > 3) errors.push('face.details.scars fuera de rango');
    for (const key of ['darkCircles','blush']) if (!Number.isInteger(details[key]) || details[key] < 0 || details[key] > 100) errors.push(`face.details.${key} fuera de rango`);
    if (!MAGICAL_MARKS.includes(details.magicalMark)) errors.push('face.details.magicalMark inválida');
  }
  if (isRecord(data.hair)) {
    if (!HAIR_STYLE_CATALOG.some(style => style.id === data.hair.styleId)) errors.push('hair.styleId inválido');
    if (!Array.isArray(data.hair.categories) || data.hair.categories.some(category => !HAIR_CATEGORIES.includes(category))) errors.push('hair.categories inválidas');
    if (!Number.isInteger(data.hair.styleIndex) || data.hair.styleIndex < 0 || data.hair.styleIndex > 19) errors.push('hair.styleIndex fuera de rango');
    if (!Number.isInteger(data.hair.color) || data.hair.color < 0 || data.hair.color >= HAIR_COLOR_COUNT) errors.push('hair.color fuera de rango');
    const bangs = isRecord(data.hair.bangs) ? data.hair.bangs : {};
    if (typeof bangs.enabled !== 'boolean' || !BANGS_TYPES.includes(bangs.type)) errors.push('hair.bangs inválido');
    for (const key of ['highlights','gradient']) {
      const layer = isRecord(data.hair[key]) ? data.hair[key] : {};
      if (typeof layer.enabled !== 'boolean' || !Number.isInteger(layer.color) || layer.color < 0 || layer.color >= HAIR_COLOR_COUNT) errors.push(`hair.${key} inválido`);
    }
    if (!FACIAL_HAIR_STYLES.includes(data.hair.facialHair)) errors.push('hair.facialHair inválido');
  }
  if (isRecord(data.appearance) && typeof data.appearance.pacifier !== 'boolean') errors.push('appearance.pacifier debe ser booleano');
  const wardrobe = isRecord(data.wardrobe) ? data.wardrobe : {};
  const unlocked = cleanIds(wardrobe.unlocked);
  if (!Array.isArray(wardrobe.unlocked)) errors.push('wardrobe.unlocked debe ser un array');
  if (!Array.isArray(wardrobe.equipped)) errors.push('wardrobe.equipped debe ser un array');
  else if (cleanIds(wardrobe.equipped).some(id => !unlocked.includes(id))) errors.push('wardrobe.equipped solo puede incluir prendas desbloqueadas');
  const outfits = isRecord(wardrobe.outfits) ? wardrobe.outfits : {};
  const ownedOutfits = cleanIds(outfits.owned);
  if (!Array.isArray(outfits.owned)) errors.push('wardrobe.outfits.owned debe ser un array');
  if (outfits.activeId != null && !ownedOutfits.includes(outfits.activeId)) errors.push('activeId debe pertenecer a los conjuntos desbloqueados');
  const equipment = isRecord(data.equipment) ? data.equipment : {};
  if (equipment.wand != null && !isRecord(equipment.wand)) errors.push('equipment.wand debe ser un objeto o null');
  const companions = isRecord(data.companions) ? data.companions : {};
  const collection = Array.isArray(companions.collection) ? companions.collection : [];
  const activeIds = Array.isArray(companions.activeIds) ? cleanIds(companions.activeIds) : [];
  if (!Array.isArray(companions.collection)) errors.push('companions.collection debe ser un array');
  if (collection.length > MAX_COLLECTION_ITEMS) errors.push('companions.collection supera el límite');
  if (!Array.isArray(companions.activeIds)) errors.push('companions.activeIds debe ser un array');
  if (activeIds.length > MAX_ACTIVE_COMPANIONS) errors.push('companions.activeIds supera maxActive');
  if (Number(companions.maxActive) !== MAX_ACTIVE_COMPANIONS) errors.push('companions.maxActive inválido');
  const collectionIds = collection.filter(isRecord).map(item => safeId(item.id)).filter(Boolean);
  const owned = new Set(collectionIds);
  if (owned.size !== collectionIds.length) errors.push('companions.collection contiene ids duplicados');
  if (activeIds.length !== companions.activeIds.length) errors.push('activeIds contiene identificadores inválidos o repetidos');
  if (activeIds.some(id => !owned.has(id))) errors.push('activeIds contiene compañeros no pertenecientes a la colección');
  if (collection.some(item => !isRecord(item) || !safeId(item.id) || typeof item.active !== 'boolean' || !isRecord(item.care) || !isRecord(item.bond))) errors.push('companion tiene una estructura inválida');
  if (collection.some(item => !Number.isFinite(Number(item.care && item.care.love)) || Number(item.care.love) < 0 || Number(item.care.love) > 100 || !Number.isFinite(Number(item.bond && item.bond.score)) || Number(item.bond.score) < 0 || Number(item.bond.score) > 100)) errors.push('care.love y bond.score deben estar entre 0 y 100');
  if (isRecord(data.inventory) && ['items', 'cards'].some(field => !isRecord(data.inventory[field]))) errors.push('inventory debe contener objetos items y cards');
  if (isRecord(data.inventory) && !Array.isArray(data.inventory.bestiary)) errors.push('inventory.bestiary debe ser un array');
  return { valid: errors.length === 0, errors };
}
function validateUser(user) {
  const errors = [];
  if (!isRecord(user)) return { valid: false, errors: ['usuario debe ser un objeto'] };
  if (user.characterSystemVersion !== CHARACTER_SYSTEM_VERSION) errors.push('characterSystemVersion incompatible');
  const result = validateCharacterSystem(user.characterSystem);
  errors.push(...result.errors);
  if (user.pet != null && !VALID_LEGACY_PETS.has(user.pet)) errors.push('pet heredado inválido');
  if (user.pet && isRecord(user.characterSystem && user.characterSystem.companions)) {
    const collection = Array.isArray(user.characterSystem.companions.collection) ? user.characterSystem.companions.collection : [];
    const owned = new Set(collection.filter(isRecord).map(item => item.id));
    if (!owned.has(user.pet)) errors.push('pet heredado no pertenece a companions.collection');
  }
  return { valid: errors.length === 0, errors };
}
function toLegacyUser(user) {
  const normalized = normalizeUser(user);
  if (!isRecord(normalized) || !isRecord(normalized.characterSystem)) return normalized;
  const data = normalized.characterSystem;
  const oldLook = isRecord(normalized.look) ? normalized.look : {};
  const style = HAIR_STYLE_CATALOG.find(item => item.id === data.hair.styleId);
  const out = {
    ...normalized,
    look: {
      ...oldLook,
      skin: data.body.skin,
      clothing: data.body.baseClothing,
      eyeColor: data.face.eyeColor,
      eyes: data.face.eyes.variant,
      features: data.face.features,
      facialHair: data.hair.facialHair,
      hair: style ? style.legacyIndex : data.hair.styleIndex,
      style: data.hair.style,
      hairColor: data.hair.color,
      pacifier: data.appearance.pacifier
    },
    wand: cloneJson(data.equipment.wand),
    title: data.equipment.title,
    unlockedCosmetics: data.wardrobe.unlocked.slice(),
    equippedCosmetics: data.wardrobe.equipped.slice(),
    inv: cloneRecord(data.inventory.items),
    cromos: cloneRecord(data.inventory.cards),
    bestiary: data.inventory.bestiary.slice()
  };
  const activeId = data.companions.activeIds[0] || null;
  const activeCompanion = activeId && data.companions.collection.find(item => item.id === activeId);
  out.pet = activeId;
  if (activeCompanion) {
    out.petLove = activeCompanion.care.love;
    out.petLastUse = activeCompanion.care.lastUse;
    out.petLastPlay = activeCompanion.care.lastPlay;
  }
  return out;
}
const CharacterSystem = {
  CHARACTER_SYSTEM_VERSION, MAX_ACTIVE_COMPANIONS, MAX_COLLECTION_ITEMS,
  BODY_BASES, BODY_PRESETS, FACE_BASES, FACE_EXPRESSIONS, EYE_SHAPES,
  EYEBROW_SHAPES, MAGICAL_MARKS, BANGS_TYPES, HAIR_CATEGORIES,
  HAIR_STYLE_CATALOG, FACIAL_HAIR_STYLES, normalizeCharacterSystem, normalizeUser, migrateUser,
  applyBodyPreset, validateCharacterSystem, validateUser, toLegacyUser
};
if (typeof module !== 'undefined' && module.exports) module.exports = CharacterSystem;
if (typeof globalThis !== 'undefined') globalThis.CharacterSystem = CharacterSystem;
