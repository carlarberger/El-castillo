'use strict';

(function attachCharacterViewer(global) {
  const SYSTEM = global.CharacterSystem || (typeof require === 'function' ? require('./character-system') : null);
  if (!SYSTEM) throw new Error('character-system.js debe cargarse antes de character-viewer.js');

  const POSES = Object.freeze(['neutral', 'guardia', 'celebrando']);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));

  function toViewerProfile(user, pose = 'neutral') {
    const normalized = SYSTEM.normalizeUser(user || {});
    const character = normalized && normalized.characterSystem;
    if (!character) throw new TypeError('El perfil requiere characterSystem normalizado');
    const body = character.body;
    const face = character.face;
    const hair = character.hair;
    const house = SYSTEM.VALID_HOUSES.includes(normalized.house) ? normalized.house : 'ravenclaw';
    return Object.freeze({
      version: character.version,
      house,
      pose: POSES.includes(pose) ? pose : 'neutral',
      legacyLook: Object.freeze({ ...(normalized.look || {}) }),
      body: Object.freeze({
        base: body.base,
        skin: clamp(body.skin, 0, 4),
        height: clamp(body.height, 0, 100),
        build: clamp(body.build, 0, 100),
        shoulders: clamp(body.shoulders, 0, 100),
        torso: clamp(body.torso, 0, 100),
        waist: clamp(body.waist, 0, 100),
        hips: clamp(body.hips, 0, 100),
        armThickness: clamp(body.armThickness, 0, 100),
        legThickness: clamp(body.legThickness, 0, 100)
      }),
      face: Object.freeze({
        base: face.base,
        jaw: clamp(face.jaw, 0, 100),
        cheekbones: clamp(face.cheekbones, 0, 100),
        eyeColor: clamp(face.eyeColor, 0, 6),
        eyes: Object.freeze({ ...face.eyes }),
        eyebrows: Object.freeze({ ...face.eyebrows }),
        nose: Object.freeze({ ...face.nose }),
        lips: Object.freeze({ ...face.lips }),
        ears: Object.freeze({ ...face.ears }),
        details: Object.freeze({ ...face.details }),
        expression: face.expression,
        facialHair: face.facialHair
      }),
      hair: Object.freeze({
        styleId: hair.styleId,
        styleIndex: clamp(hair.styleIndex, 0, 19),
        categories: Object.freeze(hair.categories.slice()),
        color: clamp(hair.color, 0, 9),
        bangs: Object.freeze({ ...hair.bangs }),
        highlights: Object.freeze({ ...hair.highlights }),
        gradient: Object.freeze({ ...hair.gradient }),
        facialHair: hair.facialHair
      }),
      appearance: Object.freeze({ ...character.appearance }),
      wardrobe: Object.freeze({
        presetId: character.wardrobe.presetId,
        housePalette: Object.freeze({ ...(SYSTEM.HOUSE_UNIFORMS[house] || SYSTEM.HOUSE_UNIFORMS.ravenclaw) }),
        cosmetics: Object.freeze([...new Set([...character.wardrobe.equipped, ...SYSTEM.cosmeticIdsFromLayers(character.wardrobe.layers)])]),
        layers: Object.freeze({ ...character.wardrobe.layers, accessories: Object.freeze(character.wardrobe.layers.accessories.slice()) })
      })
    });
  }

  const api = Object.freeze({ POSES, toViewerProfile });
  global.CharacterViewer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
