'use strict';

/**
 * Esquema canónico de perfil, vestimenta, equipo e inventario.
 * La migración es aditiva: conserva los campos heredados y produce una vista
 * versionada desde ellos. En servidor, la colección de compañeros/vestimentas
 * desbloqueadas se filtra además contra los datos autoritativos ya guardados.
 */
const CHARACTER_SYSTEM_VERSION = 2;
const MAX_ACTIVE_COMPANIONS = 3;
const MAX_COLLECTION_ITEMS = 64;
const VALID_LEGACY_PETS = new Set(['lechuza', 'gato', 'sapo', 'rata']);
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function isRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function boundedIndex(value, fallback = 0) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? n : fallback;
}

function boundedScore(value, fallback = 50) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : fallback;
}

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
    seen.add(id);
    ids.push(id);
    if (ids.length >= limit) break;
  }
  return ids;
}

function cloneJson(value) {
  try {
    const json = JSON.stringify(value);
    return json === undefined ? null : JSON.parse(json);
  } catch (_) {
    return null;
  }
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

function normalizeCompanion(entry, active, legacyUser) {
  const id = safeId(entry && entry.id);
  if (!id) return null;
  const careIn = isRecord(entry.care) ? entry.care : {};
  const bondIn = isRecord(entry.bond) ? entry.bond : {};
  const isLegacyActive = id === legacyUser.pet;
  const love = isLegacyActive ? boundedScore(legacyUser.petLove) : boundedScore(careIn.love, boundedScore(bondIn.score));
  const lastUse = isLegacyActive ? cleanStamp(legacyUser.petLastUse) : cleanStamp(careIn.lastUse);
  const lastPlay = isLegacyActive ? cleanStamp(legacyUser.petLastPlay) : cleanStamp(careIn.lastPlay);
  return {
    id,
    active: !!active,
    care: { love, lastUse, lastPlay },
    bond: { score: isLegacyActive ? love : boundedScore(bondIn.score, love) }
  };
}

function normalizeCompanions(user, companionSource) {
  const system = isRecord(user.characterSystem) ? user.characterSystem : {};
  const current = isRecord(system.companions) ? system.companions : {};
  const sourceCollection = Array.isArray(companionSource)
    ? companionSource
    : Array.isArray(current.collection) ? current.collection : [];
  const pet = VALID_LEGACY_PETS.has(user.pet) ? user.pet : null;
  const rawById = new Map();
  for (const item of sourceCollection.slice(0, MAX_COLLECTION_ITEMS)) {
    if (!isRecord(item)) continue;
    const id = safeId(item.id);
    if (id && !rawById.has(id)) rawById.set(id, item);
  }
  // La mascota heredada es la propiedad verificable que existe en el modelo
  // anterior; conservarla evita que una migración deje al usuario sin compañero.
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
  const legacyWardrobe = isRecord(user.characterSystem) && isRecord(user.characterSystem.wardrobe)
    ? user.characterSystem.wardrobe : {};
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
  const eyeColor = boundedIndex(legacyLook.eyeColor, boundedIndex(legacyLook.eyes));
  const facialHair = typeof legacyLook.facialHair === 'string' ? legacyLook.facialHair.slice(0, 32) : 'none';

  return {
    version: CHARACTER_SYSTEM_VERSION,
    body: {
      skin: boundedIndex(legacyLook.skin),
      baseClothing: boundedIndex(legacyLook.clothing)
    },
    face: {
      eyeColor,
      eyes: boundedIndex(legacyLook.eyes),
      features: boundedIndex(legacyLook.features),
      facialHair
    },
    hair: {
      styleIndex: boundedIndex(legacyLook.hair),
      style: typeof legacyLook.style === 'string' ? legacyLook.style.slice(0, 32) : 'corto',
      color: boundedIndex(legacyLook.hairColor)
    },
    appearance: { pacifier: legacyLook.pacifier === true },
    wardrobe: {
      unlocked,
      equipped,
      outfits: {
        owned: ownedOutfits,
        activeId: activeOutfit && ownedOutfits.includes(activeOutfit) ? activeOutfit : null
      }
    },
    equipment: {
      wand,
      title: user.title == null ? null : safeId(String(user.title)) || null
    },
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

function migrateUser(user, options = {}) {
  return normalizeUser(user, options);
}

function validateCharacterSystem(data) {
  const errors = [];
  if (!isRecord(data)) return { valid: false, errors: ['characterSystem debe ser un objeto'] };
  if (data.version !== CHARACTER_SYSTEM_VERSION) errors.push('versión de characterSystem incompatible');
  for (const key of ['body', 'face', 'hair', 'appearance', 'wardrobe', 'equipment', 'inventory', 'companions']) {
    if (!isRecord(data[key])) errors.push(`${key} debe ser un objeto`);
  }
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
  for (const [group, fields] of [[data.body, ['skin', 'baseClothing']], [data.face, ['eyeColor', 'eyes', 'features']], [data.hair, ['styleIndex', 'color']]]) {
    if (isRecord(group) && fields.some(field => !Number.isInteger(group[field]) || group[field] < 0 || group[field] > 1000)) errors.push('índice de apariencia inválido');
  }
  if (isRecord(data.appearance) && typeof data.appearance.pacifier !== 'boolean') errors.push('appearance.pacifier debe ser booleano');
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
  const out = {
    ...normalized,
    look: {
      ...oldLook,
      skin: data.body.skin,
      clothing: data.body.baseClothing,
      eyeColor: data.face.eyeColor,
      eyes: data.face.eyes,
      features: data.face.features,
      facialHair: data.face.facialHair,
      hair: data.hair.styleIndex,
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
  CHARACTER_SYSTEM_VERSION,
  MAX_ACTIVE_COMPANIONS,
  MAX_COLLECTION_ITEMS,
  normalizeCharacterSystem,
  normalizeUser,
  migrateUser,
  validateCharacterSystem,
  validateUser,
  toLegacyUser
};
if (typeof module !== 'undefined' && module.exports) module.exports = CharacterSystem;
if (typeof globalThis !== 'undefined') globalThis.CharacterSystem = CharacterSystem;
