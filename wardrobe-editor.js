'use strict';

(function attachWardrobeEditor(global) {
  const SYSTEM = global.CharacterSystem || (typeof require === 'function' ? require('./character-system') : null);
  if (!SYSTEM) throw new Error('character-system.js debe cargarse antes de wardrobe-editor.js');
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[ch]));
  const copy = value => JSON.parse(JSON.stringify(value));
  const SINGLE_SLOTS = SYSTEM.WARDROBE_SLOTS.filter(slot => slot !== 'accessories');
  const LAYER_COSMETICS = new Set(SYSTEM.WARDROBE_LAYER_CATALOG.map(item => item.cosmeticId).filter(Boolean));
  const selectedCosmetics = (layers, legacy = []) => [...new Set([
    ...legacy.filter(id => !LAYER_COSMETICS.has(id)),
    ...SYSTEM.cosmeticIdsFromLayers(layers)
  ])];

  function previewSvg(layers, house) {
    const colors = SYSTEM.HOUSE_UNIFORMS[house] || SYSTEM.HOUSE_UNIFORMS.ravenclaw;
    const upper = ['jersey_casa','jersey_invierno'].includes(layers.upper) ? colors.primary : layers.upper === 'camisa_gala' ? '#ead9b9' : '#eee5d5';
    const robe = ['tunica_formal','tunica_gala'].includes(layers.robe) ? '#554464' : ['tunica_invierno','capa_invierno'].includes(layers.robe) ? '#35465b' : colors.primary;
    const cloak = layers.cloak === 'capa_ceremonial' ? '#4e3d58' : layers.cloak === 'capa_quidditch' ? colors.primary : layers.cloak ? '#37455b' : 'transparent';
    const shoes = ['botas_invierno','botas_quidditch'].includes(layers.footwear) ? '#70513b' : ['zapatos_formales','botines_gala'].includes(layers.footwear) ? '#17171e' : '#28252e';
    const scarf = layers.neckwear && (layers.neckwear.includes('bufanda') || layers.neckwear === 'bufanda_gala') ? colors.accent : colors.tie;
    const accessories = (layers.accessories || []).map(id => SYSTEM.WARDROBE_LAYER_CATALOG.find(item => item.id === id)?.label).filter(Boolean);
    const accessoryIds = layers.accessories || [];
    const lowerColor = layers.lower === 'leggings_invierno' ? '#41485a' : layers.lower === 'pantalon_formal' ? '#282631' : '#33303b';
    const scarfLayer = layers.neckwear && (layers.neckwear.includes('bufanda') || layers.neckwear === 'bufanda_gala');
    return `<svg viewBox="0 0 120 150" role="img" aria-label="Vista previa de conjunto" class="we-preview">
      <ellipse cx="60" cy="140" rx="28" ry="4" fill="rgba(0,0,0,.2)"/>
      ${layers.cloak ? `<path d="M38 48 L82 48 L91 126 L29 126Z" fill="${cloak}" stroke="${colors.accent}" stroke-width="2"/>` : ''}
      <path d="M46 112 L56 112 L54 137 L44 137Z M64 112 L74 112 L76 137 L66 137Z" fill="#33303b"/>
      <path d="M42 134 Q50 131 56 135 L56 141 L39 141Z M64 135 Q71 131 79 134 L82 141 L64 141Z" fill="${shoes}"/>
      ${['falda_uniforme','falda_gala'].includes(layers.lower) ? `<path d="M38 83 L82 83 L88 117 L32 117Z" fill="${layers.lower==='falda_gala'?'#554464':'#30303b'}" stroke="${colors.accent}"/>` : `<path d="M43 81 L77 81 L74 116 L46 116Z" fill="${lowerColor}"/>`}
      ${layers.robe ? `<path d="M39 48 Q60 39 81 48 L86 104 Q60 116 34 104Z" fill="${robe}" stroke="${colors.accent}" stroke-width="2"/>` : `<path d="M42 48 Q60 40 78 48 L81 85 Q60 94 39 85Z" fill="${upper}" stroke="${colors.accent}" stroke-width="2"/>`}
      <path d="M45 48 Q60 43 75 48 L72 66 L48 66Z" fill="${upper}"/>
      ${layers.neckwear ? (scarfLayer ? `<path d="M49 47 Q60 41 71 47 L74 54 L68 57 L64 51 L63 87 L56 87 L55 52 L50 56 L46 51Z" fill="${scarf}" stroke="${colors.accent}" stroke-width="1"/>` : `<path d="M56 48 L64 48 L61 78 L59 78Z" fill="${colors.tie}"/>`) : ''}
      ${['jersey_casa','jersey_invierno'].includes(layers.upper) ? `<path d="M43 64 L77 64" stroke="${colors.accent}" stroke-width="2"/>` : ''}
      ${layers.robe==='tunica_gala' ? `<path d="M44 62 L76 62 M44 68 L76 68" stroke="#e4c56e" stroke-width="1.5"/>` : ''}
      ${layers.gloves ? `<circle cx="34" cy="93" r="5" fill="${layers.gloves==='guantes_invierno'?'#8795a6':'#8d7656'}"/><circle cx="86" cy="93" r="5" fill="${layers.gloves==='guantes_invierno'?'#8795a6':'#8d7656'}"/>` : ''}
      <circle cx="60" cy="29" r="16" fill="#d6aa88"/><path d="M44 27 Q45 9 60 10 Q76 10 76 27 L70 22 L49 22Z" fill="#604226"/>
      ${accessoryIds.some(id=>id.startsWith('gafas_')) ? `<circle cx="54" cy="29" r="5" fill="none" stroke="#261e27" stroke-width="1.5"/><circle cx="66" cy="29" r="5" fill="none" stroke="#261e27" stroke-width="1.5"/><path d="M59 29 L61 29" stroke="#261e27" stroke-width="1.5"/>` : ''}
      ${accessoryIds.includes('mascara_navidad') ? `<path d="M44 28 Q52 22 59 28 L57 35 Q51 38 46 34Z M61 28 Q68 22 76 28 L74 34 Q68 38 63 35Z" fill="#875d9b" stroke="#e3c470" stroke-width="1.5"/>` : ''}
      ${accessoryIds.some(id=>id.startsWith('insignia_')||id==='escudo_ernie') ? `<path d="M77 68 L83 70 L82 78 L77 82 L72 78 L71 70Z" fill="#e4c56e" stroke="#493c25"/>` : ''}
      ${accessoryIds.includes('sombrero_ginny') ? `<path d="M43 17 Q60 10 77 17 L80 19 L40 19Z" fill="#332b3a" stroke="${colors.accent}"/>` : ''}
      ${accessories.length ? `<text x="60" y="148" text-anchor="middle" font-size="5" fill="#fff">${escape(accessories.join(' · '))}</text>` : ''}
    </svg>`;
  }

  function mount(root, options = {}) {
    if (!root) return null;
    let user = options.user || {};
    let house = SYSTEM.VALID_HOUSES.includes(user.house) ? user.house : 'ravenclaw';
    let unlocked = Array.isArray(user.unlockedCosmetics) ? user.unlockedCosmetics : [];
    let layers = copy(user.characterSystem?.wardrobe?.layers || SYSTEM.normalizeWardrobeLayers(null, unlocked));
    let presetId = SYSTEM.OUTFIT_PRESETS.some(item=>item.id===user.characterSystem?.wardrobe?.presetId) ? user.characterSystem.wardrobe.presetId : 'uniforme_habitual';
    let draftName = SYSTEM.OUTFIT_PRESETS.find(item=>item.id===presetId)?.name || 'Conjunto personalizado';
    let pending = false;

    const renderSelect = (slot, title) => {
      const choices = SYSTEM.WARDROBE_LAYER_CATALOG.filter(item => item.slot === slot && (!item.cosmeticId || unlocked.includes(item.cosmeticId)));
      const value = slot === 'accessories' ? '' : (layers[slot] || '');
      return `<label class="we-field"><span>${escape(title)}</span><select data-we-slot="${slot}" ${pending ? 'disabled' : ''}><option value="">Sin capa</option>${choices.map(item => `<option value="${item.id}" ${item.id === value ? 'selected' : ''}>${escape(item.label)}</option>`).join('')}</select></label>`;
    };
    const renderAccessories = () => [0,1,2].map(index => {
      const value = layers.accessories[index] || '';
      const choices = SYSTEM.WARDROBE_LAYER_CATALOG.filter(item => item.slot === 'accessories' && (!item.cosmeticId || unlocked.includes(item.cosmeticId)));
      return `<label class="we-field"><span>Accesorio ${index+1}</span><select data-we-accessory="${index}" ${pending ? 'disabled' : ''}><option value="">Ninguno</option>${choices.map(item => `<option value="${item.id}" ${item.id === value ? 'selected' : ''}>${escape(item.label)}</option>`).join('')}</select></label>`;
    }).join('');
    const render = () => {
      const outfitState = user.characterSystem?.wardrobe?.outfits || { saved: [] };
      const saved = Array.isArray(outfitState.saved) ? outfitState.saved : [];
      const preset = SYSTEM.OUTFIT_PRESETS.find(item => item.id === presetId) || SYSTEM.OUTFIT_PRESETS[0];
      const check = SYSTEM.validateWardrobeLayers(layers, unlocked);
      const palette = SYSTEM.HOUSE_UNIFORMS[house] || SYSTEM.HOUSE_UNIFORMS.ravenclaw;
      root.innerHTML = `<style>
        .we-wrap{display:grid;gap:10px}.we-layout{display:grid;grid-template-columns:minmax(120px,160px) minmax(0,1fr);gap:12px;align-items:start}.we-preview-card{min-height:176px;display:grid;place-items:center;border:1px solid var(--line);border-radius:10px;background:linear-gradient(155deg,${palette.primary}55,#141225)}.we-preview{width:120px;height:150px}.we-controls{display:grid;gap:7px}.we-field{display:grid;grid-template-columns:minmax(90px,.7fr) minmax(130px,1.3fr);gap:8px;align-items:center;font-size:12px}.we-field select,.we-field input{min-width:0;width:100%;padding:7px;border:1px solid var(--line);border-radius:7px;background:var(--surface-2);color:var(--fg)}.we-presets{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:7px}.we-preset{display:grid;gap:5px;padding:9px;border:1px solid var(--line);border-radius:9px;background:var(--surface-2)}.we-preset small,.we-note{color:var(--muted);font-size:11px}.we-error{color:#ffb7b0;font-size:12px;min-height:14px;margin:0}.we-saved{display:grid;gap:6px}.we-saved-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:7px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2)}.we-saved-actions{display:flex;gap:5px;flex-wrap:wrap}.we-layer-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.we-preview-actions{display:flex;flex-wrap:wrap;gap:6px}.we-preview-actions .btn{flex:1}@media(max-width:520px){.we-layout{grid-template-columns:1fr}.we-preview-card{min-height:150px}.we-field{grid-template-columns:1fr;gap:3px}.we-layer-grid{grid-template-columns:1fr}}
      </style><div class="we-wrap">
        <p class="we-note">Los conjuntos y capas son visuales y locales al perfil; el uniforme usa automáticamente los colores de ${escape(palette.label)}. Los cosméticos especiales solo aparecen si ya están desbloqueados.</p>
        <div class="we-layout"><div><div class="we-preview-card">${previewSvg(layers, house)}</div><p class="we-note">${escape(palette.label)} · tonos de casa</p></div>
          <div class="we-controls"><label class="we-field"><span>Base de conjunto</span><select data-we-preset ${pending ? 'disabled' : ''}>${SYSTEM.OUTFIT_PRESETS.map(item => `<option value="${item.id}" ${item.id===presetId?'selected':''}>${escape(item.name)}</option>`).join('')}</select></label>
            <div class="we-layer-grid">${SINGLE_SLOTS.map(slot => renderSelect(slot, ({upper:'Superior',lower:'Inferior',robe:'Túnica',cloak:'Capa',footwear:'Calzado',neckwear:'Corbata o bufanda',gloves:'Guantes'})[slot])).join('')}${renderAccessories()}</div>
            <div class="we-preview-actions"><button class="btn" type="button" data-we-apply-template ${pending?'disabled':''}>Aplicar este conjunto</button></div>
          </div></div>
        <p class="we-error" data-we-error role="alert" aria-live="polite">${check.valid?'':escape(check.errors.join('. '))}</p>
        <div class="we-preset"><strong>Guardar selección actual</strong><label class="we-field"><span>Nombre</span><input data-we-name maxlength="32" value="${escape(draftName)}" ${pending || saved.length>=SYSTEM.MAX_SAVED_OUTFITS?'disabled':''}></label><button class="btn gold" type="button" data-we-save ${pending || saved.length>=SYSTEM.MAX_SAVED_OUTFITS || !check.valid?'disabled':''}>Guardar conjunto ${saved.length}/${SYSTEM.MAX_SAVED_OUTFITS}</button></div>
        <div><strong>Mis conjuntos guardados (${saved.length})</strong><div class="we-saved">${saved.length ? saved.map(outfit=>`<div class="we-saved-row"><span>${escape(outfit.name)}${outfit.id===outfitState.activeId?' · Activo':''}</span><div class="we-saved-actions"><button class="btn sm" type="button" data-we-apply="${escape(outfit.id)}" ${pending?'disabled':''}>Aplicar</button><button class="btn sm" type="button" data-we-rename="${escape(outfit.id)}" ${pending?'disabled':''}>Renombrar</button><button class="btn sm" type="button" data-we-delete="${escape(outfit.id)}" ${pending?'disabled':''}>Eliminar</button></div></div>`).join('') : '<span class="we-note">Aún no has guardado conjuntos.</span>'}</div></div>
      </div>`;
    };
    const setPending = value => { pending = value; render(); };
    const submit = async (kind, outfit) => {
      if (pending) return;
      let check;
      if (kind === 'save') check = SYSTEM.validateOutfit(outfit, { unlockedCosmetics: unlocked, house });
      else if (kind === 'rename') {
        const result = SYSTEM.renameSavedOutfit(user.characterSystem?.wardrobe, outfit.id, outfit.name);
        check = { valid: result.ok, errors: result.ok ? [] : [result.error] };
      } else if (kind === 'delete') {
        const result = SYSTEM.deleteSavedOutfit(user.characterSystem?.wardrobe, outfit.id);
        check = { valid: result.ok, errors: result.ok ? [] : [result.error] };
      } else check = outfit.id ? { valid: true, errors: [] } : SYSTEM.validateWardrobeLayers(outfit.layers, unlocked);
      if (!check.valid) { const error = root.querySelector('[data-we-error]'); if(error) error.textContent = check.errors.join('. '); return; }
      const callbacks = { save: options.onSave, apply: options.onApply, rename: options.onRename, delete: options.onDelete };
      const callback = callbacks[kind];
      if (typeof callback !== 'function') return;
      setPending(true);
      try {
        const result = await callback(copy(outfit));
        if (!result || result.ok === false) throw new Error(result?.error || 'No se pudo actualizar el guardarropa.');
        if (result.user) user = result.user;
        else if (result.wardrobe) user = { ...user, characterSystem: { ...user.characterSystem, body: { ...user.characterSystem?.body, ...(result.look ? { baseClothing: Number(result.look.clothing) || 0 } : {}) }, wardrobe: result.wardrobe }, ...(result.look ? { look: result.look } : {}), ...(result.equippedCosmetics ? { equippedCosmetics: result.equippedCosmetics } : {}) };
        if (kind === 'apply' && result.wardrobe) {
          layers = copy(result.wardrobe.layers || layers);
          presetId = result.wardrobe.presetId || presetId;
          draftName = (SYSTEM.OUTFIT_PRESETS.find(item=>item.id===presetId)?.name) || draftName;
        }
        setPending(false);
        const messages = { save: 'Conjunto guardado.', rename: 'Conjunto renombrado.', delete: 'Conjunto eliminado.', apply: 'Conjunto aplicado.' };
        const status=root.querySelector('[data-we-error]');if(status)status.textContent=messages[kind]||'';
      } catch(error) {
        setPending(false);
        const status=root.querySelector('[data-we-error]');if(status)status.textContent=error.message||'No se pudo completar la acción.';
      }
    };
    root.addEventListener('input', event => {
      if (event.target.matches('[data-we-name]')) draftName = event.target.value;
    });
    root.addEventListener('change', event => {
      const presetSelect = event.target.closest('[data-we-preset]');
      if (presetSelect) {
        presetId = presetSelect.value;
        draftName = SYSTEM.OUTFIT_PRESETS.find(preset=>preset.id===presetId)?.name || 'Conjunto personalizado';
        layers = copy(SYSTEM.normalizeWardrobeLayers(SYSTEM.OUTFIT_PRESETS.find(preset=>preset.id===presetId)?.layers, unlocked, presetId));
        render(); return;
      }
      const select = event.target.closest('[data-we-slot]');
      if (select) { layers[select.dataset.weSlot] = select.value || null; render(); return; }
      const accessory = event.target.closest('[data-we-accessory]');
      if (accessory) {
        const next=layers.accessories.slice(),index=Number(accessory.dataset.weAccessory),id=accessory.value||null;
        if(id&&!next.includes(id))next[index]=id;else if(!id)next[index]=null;
        layers.accessories=next.filter(Boolean).slice(0,3);render();
      }
    });
    root.addEventListener('click', event => {
      const applySaved = event.target.closest('[data-we-apply]');
      if (applySaved) {
        const outfit = (user.characterSystem?.wardrobe?.outfits?.saved || []).find(item=>item.id===applySaved.dataset.weApply);
        if (outfit) submit('apply', { id: outfit.id, house: outfit.house });
        return;
      }
      const renameButton = event.target.closest('[data-we-rename]');
      if (renameButton) {
        const outfit = (user.characterSystem?.wardrobe?.outfits?.saved || []).find(item=>item.id===renameButton.dataset.weRename);
        if (!outfit) return;
        if (typeof global.prompt !== 'function') return;
        const name = global.prompt('Nuevo nombre (máximo 32 caracteres):', outfit.name);
        if (name !== null) submit('rename', { id: outfit.id, name });
        return;
      }
      const deleteButton = event.target.closest('[data-we-delete]');
      if (deleteButton) {
        const outfit = (user.characterSystem?.wardrobe?.outfits?.saved || []).find(item=>item.id===deleteButton.dataset.weDelete);
        if (!outfit || typeof global.confirm !== 'function') return;
        if (global.confirm(`¿Eliminar el conjunto «${outfit.name}»?${outfit.id===user.characterSystem?.wardrobe?.outfits?.activeId?' También se desactivará.':''}`)) submit('delete', { id: outfit.id });
        return;
      }
      if (event.target.closest('[data-we-apply-template]')) {
        submit('apply', { presetId, house, layers: copy(layers), cosmetics: selectedCosmetics(layers, user.equippedCosmetics || []), clothingIndex: SYSTEM.OUTFIT_PRESETS.find(item=>item.id===presetId)?.clothingIndex ?? 0 });
        return;
      }
      if (event.target.closest('[data-we-save]')) {
        const preset = SYSTEM.OUTFIT_PRESETS.find(item=>item.id===presetId) || SYSTEM.OUTFIT_PRESETS.at(-1);
        const outfit = SYSTEM.normalizeOutfit({ name: draftName, presetId, house, layers, cosmetics: selectedCosmetics(layers, user.equippedCosmetics || []), clothingIndex: preset.clothingIndex }, { house, unlockedCosmetics: unlocked });
        submit('save', outfit);
      }
    });
    render();
    return {
      refresh(nextUser = user) {
        user = nextUser || user; house = SYSTEM.VALID_HOUSES.includes(user.house) ? user.house : 'ravenclaw';
        unlocked = Array.isArray(user.unlockedCosmetics) ? user.unlockedCosmetics : [];
        layers = copy(user.characterSystem?.wardrobe?.layers || SYSTEM.normalizeWardrobeLayers(null, unlocked));
        presetId = SYSTEM.OUTFIT_PRESETS.some(item=>item.id===user.characterSystem?.wardrobe?.presetId) ? user.characterSystem.wardrobe.presetId : 'uniforme_habitual';
        draftName = SYSTEM.OUTFIT_PRESETS.find(item=>item.id===presetId)?.name || 'Conjunto personalizado';
        render();
      },
      destroy() { root.replaceChildren(); }
    };
  }

  const api = Object.freeze({ mount, previewSvg });
  global.WardrobeEditor = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
