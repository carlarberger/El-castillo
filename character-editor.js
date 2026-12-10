'use strict';

(function attachCharacterEditor(global) {
  const SYSTEM = global.CharacterSystem;
  if (!SYSTEM) throw new Error('character-system.js debe cargarse antes de character-editor.js');

  const TABS = [
    ['body', 'Cuerpo'], ['face', 'Rostro'], ['hair', 'Cabello'], ['appearance', 'Apariencia']
  ];
  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const clone = value => JSON.parse(JSON.stringify(value));
  const getPath = (object, path) => path.split('.').reduce((value, key) => value && value[key], object);
  const setPath = (object, path, value) => {
    const parts = path.split('.');
    let target = object;
    for (const part of parts.slice(0, -1)) target = target[part] = target[part] && typeof target[part] === 'object' ? target[part] : {};
    target[parts.at(-1)] = value;
  };
  const asRange = (value, min, max) => Math.max(min, Math.min(max, Math.round(Number(value) || 0)));

  function renderSelect(label, path, options, value, valueType = 'string') {
    return `<label class="ce-field"><span>${escapeHtml(label)}</span><select data-path="${escapeHtml(path)}" data-value-type="${valueType}">${options.map(option => {
      const item = Array.isArray(option) ? option : [option.id, option.label];
      return `<option value="${escapeHtml(item[0])}" ${String(value) === String(item[0]) ? 'selected' : ''}>${escapeHtml(item[1])}</option>`;
    }).join('')}</select></label>`;
  }
  function renderRange(label, path, value, min = 0, max = 100, unit = '') {
    const n = asRange(value, min, max);
    return `<label class="ce-range"><span>${escapeHtml(label)} <output data-value-for="${escapeHtml(path)}">${n}${escapeHtml(unit)}</output></span><input type="range" data-path="${escapeHtml(path)}" min="${min}" max="${max}" value="${n}" aria-label="${escapeHtml(label)}"></label>`;
  }
  function renderToggle(label, path, value) {
    return `<label class="ce-toggle"><input type="checkbox" data-path="${escapeHtml(path)}" ${value ? 'checked' : ''}><span>${escapeHtml(label)}</span></label>`;
  }
  function renderStyles(profile) {
    const groupFor = style => ['lisos','ondulados','rizados','recogidos','trenzados','cortos','largos'].find(category => style.categories.includes(category)) || 'cortos';
    const groups = SYSTEM.HAIR_CATEGORIES.map(category => {
      const styles = SYSTEM.HAIR_STYLE_CATALOG.filter(style => groupFor(style) === category);
      return styles.length ? `<optgroup label="${escapeHtml(category)}">${styles.map(style => `<option value="${escapeHtml(style.id)}" ${profile.hair.styleId === style.id ? 'selected' : ''}>${escapeHtml(style.label)}${style.categories.length > 1 ? ` · ${escapeHtml(style.categories.filter(item => item !== category).join(', '))}` : ''}</option>`).join('')}</optgroup>` : '';
    }).join('');
    return `<label class="ce-field"><span>Peinado</span><select data-path="hair.styleId">${groups}</select></label>`;
  }
  function renderRangeGroup(fields) { return `<div class="ce-range-grid">${fields.join('')}</div>`; }

  function controlsMarkup(profile, options, tab) {
    const value = path => getPath(profile, path);
    if (tab === 'body') {
      return `<p class="ce-intro">Ajusta las proporciones del modelo de vista previa. Los valores están limitados y no afectan estadísticas ni hitboxes del juego.</p>
        ${renderSelect('Estructura base', 'body.base', SYSTEM.BODY_BASES.map(id => [id, id[0].toUpperCase() + id.slice(1)]), value('body.base'))}
        ${renderRangeGroup([
          renderRange('Estatura', 'body.height', value('body.height')),
          renderRange('Complexión', 'body.build', value('body.build')),
          renderRange('Hombros', 'body.shoulders', value('body.shoulders')),
          renderRange('Torso', 'body.torso', value('body.torso')),
          renderRange('Cintura', 'body.waist', value('body.waist')),
          renderRange('Caderas', 'body.hips', value('body.hips')),
          renderRange('Grosor de brazos', 'body.armThickness', value('body.armThickness')),
          renderRange('Grosor de piernas', 'body.legThickness', value('body.legThickness'))
        ])}`;
    }
    if (tab === 'face') {
      return `<p class="ce-intro">Define rasgos y expresión. La variante heredada de ojos se conserva para seguir renderizando avatares anteriores.</p>
        ${renderSelect('Forma del rostro', 'face.base', SYSTEM.FACE_BASES.map(id => [id, id[0].toUpperCase() + id.slice(1)]), value('face.base'))}
        ${renderSelect('Expresión', 'face.expression', SYSTEM.FACE_EXPRESSIONS.map(id => [id, id[0].toUpperCase() + id.slice(1)]), value('face.expression'))}
        ${renderRangeGroup([
          renderRange('Mandíbula', 'face.jaw', value('face.jaw')),
          renderRange('Pómulos', 'face.cheekbones', value('face.cheekbones'))
        ])}
        <h4>Ojos</h4>
        ${renderSelect('Forma', 'face.eyes.shape', SYSTEM.EYE_SHAPES.map(id => [id, id[0].toUpperCase() + id.slice(1)]), value('face.eyes.shape'))}
        ${renderSelect('Estilo heredado', 'face.eyes.variant', (options.eyeVariants || []).map((label, index) => [index, label]), value('face.eyes.variant'), 'number')}
        ${renderRangeGroup([
          renderRange('Tamaño', 'face.eyes.size', value('face.eyes.size')),
          renderRange('Separación', 'face.eyes.separation', value('face.eyes.separation')),
          renderRange('Inclinación', 'face.eyes.tilt', value('face.eyes.tilt'), -30, 30, '°')
        ])}
        ${renderSelect('Color de ojos', 'face.eyeColor', (options.eyeColors || []).map((color, index) => [index, color.label]), value('face.eyeColor'), 'number')}
        <h4>Cejas, nariz, labios y orejas</h4>
        ${renderSelect('Cejas', 'face.eyebrows.shape', SYSTEM.EYEBROW_SHAPES.map(id => [id, id[0].toUpperCase() + id.slice(1)]), value('face.eyebrows.shape'))}
        ${renderRangeGroup([
          renderRange('Grosor de cejas', 'face.eyebrows.thickness', value('face.eyebrows.thickness')),
          renderRange('Arco de cejas', 'face.eyebrows.arch', value('face.eyebrows.arch')),
          renderRange('Tamaño de nariz', 'face.nose.size', value('face.nose.size')),
          renderRange('Ancho de nariz', 'face.nose.width', value('face.nose.width')),
          renderRange('Tamaño de labios', 'face.lips.size', value('face.lips.size')),
          renderRange('Volumen de labios', 'face.lips.fullness', value('face.lips.fullness')),
          renderRange('Tamaño de orejas', 'face.ears.size', value('face.ears.size')),
          renderRange('Ángulo de orejas', 'face.ears.angle', value('face.ears.angle'), -30, 30, '°')
        ])}
        <h4>Detalles</h4>
        <div class="ce-toggle-grid">
          ${renderToggle('Pecas', 'face.details.freckles', value('face.details.freckles'))}
          ${renderRange('Lunares', 'face.details.moles', value('face.details.moles'), 0, 5)}
          ${renderRange('Cicatrices', 'face.details.scars', value('face.details.scars'), 0, 3)}
          ${renderRange('Ojeras', 'face.details.darkCircles', value('face.details.darkCircles'))}
          ${renderRange('Rubor', 'face.details.blush', value('face.details.blush'))}
        </div>
        ${renderSelect('Marca mágica', 'face.details.magicalMark', SYSTEM.MAGICAL_MARKS.map(id => [id, id[0].toUpperCase() + id.slice(1)]), value('face.details.magicalMark'))}`;
    }
    if (tab === 'hair') {
      const colors = options.hairColors || [];
      return `<p class="ce-intro">El catálogo se puede ampliar sin cambiar los identificadores de peinados heredados.</p>
        ${renderStyles(profile)}
        ${renderToggle('Usar flequillo', 'hair.bangs.enabled', value('hair.bangs.enabled'))}
        ${renderSelect('Tipo de flequillo', 'hair.bangs.type', ['recto','cortina','lateral','rizado'].map(id => [id, id[0].toUpperCase() + id.slice(1)]), value('hair.bangs.type'))}
        ${renderSelect('Color de cabello', 'hair.color', colors.map((color, index) => [index, color.label]), value('hair.color'), 'number')}
        ${renderToggle('Mechas', 'hair.highlights.enabled', value('hair.highlights.enabled'))}
        ${renderSelect('Color de mechas', 'hair.highlights.color', colors.map((color, index) => [index, color.label]), value('hair.highlights.color'), 'number')}
        ${renderToggle('Degradado de color', 'hair.gradient.enabled', value('hair.gradient.enabled'))}
        ${renderSelect('Color del degradado', 'hair.gradient.color', colors.map((color, index) => [index, color.label]), value('hair.gradient.color'), 'number')}
        ${renderSelect('Vello facial', 'hair.facialHair', (options.facialHairOptions || []).map(item => [item[0], item[1]]), value('hair.facialHair'))}`;
    }
    const skin = options.skinColors || [];
    const clothes = options.clothingOptions || [];
    return `<p class="ce-intro">Apariencia base y detalles visuales. La vestimenta desbloqueable y el equipamiento siguen en sus secciones actuales.</p>
      ${renderSelect('Tono de piel', 'body.skin', skin.map((color, index) => [index, color.label]), value('body.skin'), 'number')}
      ${renderSelect('Estilo de prenda base', 'body.baseClothing', clothes.map((item, index) => [index, item]), value('body.baseClothing'), 'number')}
      ${renderToggle('Chupón opcional', 'appearance.pacifier', value('appearance.pacifier'))}`;
  }

  function colorAt(list, index, fallback) { return list[asRange(index, 0, Math.max(0, list.length - 1))]?.color || fallback; }
  function avatarSvg(profile, options, label = 'Vista previa') {
    const body = profile.body, face = profile.face, hair = profile.hair;
    const skin = colorAt(options.skinColors || [], body.skin, '#e8b98f');
    const hairColor = colorAt(options.hairColors || [], hair.color, '#5a3820');
    const highlightColor = colorAt(options.hairColors || [], hair.highlights.color, '#e0b552');
    const gradientColor = colorAt(options.hairColors || [], hair.gradient.color, '#c4472d');
    const eyeColors = options.eyeColors || [];
    const eyeColor = colorAt(eyeColors, face.eyeColor, '#3a2a1d');
    const house = options.house || 'ravenclaw';
    const palette = SYSTEM.HOUSE_UNIFORMS[house] || SYSTEM.HOUSE_UNIFORMS.ravenclaw;
    const layers = profile.wardrobe?.layers || SYSTEM.OUTFIT_PRESETS[0].layers;
    const accessories = [...new Set([...(profile.wardrobe?.equipped || []), ...(layers.accessories || [])])];
    const robe = !layers.robe ? (layers.upper==='jersey_casa'||layers.upper==='jersey_invierno'?palette.primary:'#494450') : ['tunica_formal','tunica_gala'].includes(layers.robe) ? '#554464' : ['tunica_invierno'].includes(layers.robe) ? '#35465b' : palette.primary;
    const cloak = layers.cloak==='capa_ceremonial'?'#4e3d58':layers.cloak==='capa_quidditch'?palette.primary:layers.cloak?'#37455b':'none';
    const shoeColor = ['botas_invierno','botas_quidditch'].includes(layers.footwear)?'#684b36':['zapatos_formales','botines_gala'].includes(layers.footwear)?'#17171e':'#292631';
    const neckwearColor = layers.neckwear==='bufanda_weasley'?'#b33336':layers.neckwear==='bufanda_cedric'?'#bd9226':layers.neckwear==='panuelo_pansy'?'#285642':layers.neckwear&&layers.neckwear.includes('bufanda')||layers.neckwear==='bufanda_gala'?palette.accent:palette.tie;
    const scarfOn = !!layers.neckwear && (layers.neckwear.includes('bufanda') || layers.neckwear==='bufanda_gala');
    const build = body.build * .08;
    const shoulder = 22 + body.shoulders * .15 + build * .35;
    const waist = 15 + body.waist * .11 + build * .2;
    const hips = 18 + body.hips * .12 + build * .3;
    const torso = 18 + body.torso * .12 + build * .35;
    const arm = 2.8 + body.armThickness * .055;
    const leg = 3 + body.legThickness * .06;
    const legEnd = 164 + (body.height - 50) * .1;
    const headY = 36 - (body.height - 50) * .045;
    const faceWidth = 16 + face.jaw * .045;
    const faceHeight = 20 + (face.base === 'alargado' ? 3 : face.base === 'redondeado' ? -2 : 0);
    const eyeGap = 5 + face.eyes.separation * .055;
    const eyeRx = 1.2 + face.eyes.size * .028;
    const eyeRy = Math.max(1.2, eyeRx * (face.eyes.shape === 'redondeado' ? 1.2 : .72));
    const mouth = face.expression === 'sonriente' ? 'M-5 8 Q0 14 5 8' : face.expression === 'seria' ? 'M-4 10 L4 10' : face.expression === 'sorprendida' ? 'M-2 8 Q0 7 2 8 Q3 13 0 14 Q-3 13 -2 8' : face.expression === 'molesta' ? 'M-5 11 Q0 7 5 11' : 'M-4 9 Q0 12 4 9';
    const eyeTransform = (x, side) => `translate(${x} ${headY + 1}) rotate(${face.eyes.tilt * side})`;
    const hairKind = hair.categories.join(' ');
    const headShape = face.base === 'cuadrado'
      ? `<path d="M${60-faceWidth} ${headY-13} Q${60-faceWidth} ${headY-20} 60 ${headY-20} Q${60+faceWidth} ${headY-20} ${60+faceWidth} ${headY-13} L${60+faceWidth-1} ${headY+10} Q60 ${headY+faceHeight} ${60-faceWidth+1} ${headY+10} Z"/>`
      : face.base === 'corazon'
        ? `<path d="M${60-faceWidth} ${headY-9} Q${60-faceWidth-3} ${headY-20} 60 ${headY-16} Q${60+faceWidth+3} ${headY-20} ${60+faceWidth} ${headY-9} Q${60+faceWidth-2} ${headY+12} 60 ${headY+faceHeight} Q${60-faceWidth+2} ${headY+12} ${60-faceWidth} ${headY-9}Z"/>`
        : `<ellipse cx="60" cy="${headY}" rx="${faceWidth}" ry="${faceHeight}"/>`;
    const hairCap = hair.styleId === 'bald'
      ? ''
      : hair.styleId === 'cap' || hair.styleId === 'beanie'
        ? `<path d="M${60-faceWidth-2} ${headY+1} Q${60-faceWidth-3} ${headY-25} 60 ${headY-25} Q${60+faceWidth+3} ${headY-25} ${60+faceWidth+2} ${headY+1}Z"/><path d="M${60-faceWidth-3} ${headY-4} Q60 ${headY-1} ${60+faceWidth+3} ${headY-4}" fill="none" stroke="${hair.styleId==='beanie'?'#d5bd78':hairColor}" stroke-width="3"/>`
        : hair.styleId.includes('braid') || hair.styleId === 'braids'
          ? `<path d="M${60-faceWidth-1} ${headY+1} Q${60-faceWidth-5} ${headY-23} 60 ${headY-22} Q${60+faceWidth+5} ${headY-23} ${60+faceWidth+1} ${headY+1} L${60+faceWidth-5} ${headY-7} Q60 ${headY-18} ${60-faceWidth+5} ${headY-7}Z"/><path d="M${60-faceWidth+1} ${headY-4} Q${60-faceWidth-7} ${headY+10} ${60-faceWidth+1} ${headY+21}" fill="none" stroke="${hairColor}" stroke-width="3"/>`
          : hairKind.includes('recogidos')
            ? `<path d="M${60-faceWidth-2} ${headY+2} Q${60-faceWidth-4} ${headY-22} 60 ${headY-23} Q${60+faceWidth+4} ${headY-22} ${60+faceWidth+2} ${headY+2} L${60+faceWidth-5} ${headY-8} Q60 ${headY-17} ${60-faceWidth+5} ${headY-8}Z"/><circle cx="60" cy="${headY-24}" r="6"/>`
            : hairKind.includes('rizados')
              ? `<path d="M${60-faceWidth-2} ${headY+1} Q${60-faceWidth-5} ${headY-22} 60 ${headY-22} Q${60+faceWidth+5} ${headY-22} ${60+faceWidth+2} ${headY+1} L${60+faceWidth-5} ${headY-8} Q60 ${headY-16} ${60-faceWidth+5} ${headY-8}Z"/>${[-12,-6,0,6,12].map(x=>`<circle cx="${60+x}" cy="${headY-19+Math.abs(x)*.12}" r="3.8"/>`).join('')}`
              : hairKind.includes('largos')
                ? `<path d="M${60-faceWidth-2} ${headY+1} Q${60-faceWidth-4} ${headY-22} 60 ${headY-22} Q${60+faceWidth+4} ${headY-22} ${60+faceWidth+2} ${headY+1} L${60+faceWidth+3} ${headY+28} Q${60+faceWidth-3} ${headY+32} ${60+faceWidth-5} ${headY+20} L${60+faceWidth-5} ${headY-8} Q60 ${headY-16} ${60-faceWidth+5} ${headY-8} L${60-faceWidth+5} ${headY+20} Q${60-faceWidth+3} ${headY+32} ${60-faceWidth-3} ${headY+28}Z"/>`
                : `<path d="M${60-faceWidth-2} ${headY+1} Q${60-faceWidth-4} ${headY-22} 60 ${headY-22} Q${60+faceWidth+4} ${headY-22} ${60+faceWidth+2} ${headY+1} L${60+faceWidth-5} ${headY-8} Q60 ${headY-16} ${60-faceWidth+5} ${headY-8}Z"/>`;
    const freckles = face.details.freckles ? [-6,-3,3,6].map(x=>`<circle cx="${60+x}" cy="${headY+5+(Math.abs(x)%2)}" r=".65" fill="#7d4c3d"/>`).join('') : '';
    const moles = Array.from({ length: face.details.moles }, (_, index) => `<circle cx="${51+(index%3)*2}" cy="${headY+6+Math.floor(index/3)*2}" r=".7" fill="#684337"/>`).join('');
    const scars = face.details.scars ? `<path d="M${60+faceWidth-5} ${headY+3} l-4 5 m6-3 l-4 5" stroke="#a95855" stroke-width="1.2"/>` : '';
    const blushOpacity = face.details.blush / 100 * .48;
    const mark = face.details.magicalMark === 'runa' ? 'ᚱ' : face.details.magicalMark === 'estrella' ? '✦' : face.details.magicalMark === 'constelacion' ? '✧' : '';
    const bangsY = hair.bangs.type === 'recto' ? headY + 1 : headY - 1;
    const bangs = hair.bangs.enabled ? `<path d="M${60-faceWidth+4} ${headY-8} Q60 ${bangsY} ${60+faceWidth-4} ${headY-8} Q60 ${headY-13} ${60-faceWidth+4} ${headY-8}Z"/>` : '';
    const expressionEyes = face.expression === 'sorprendida' ? 1.15 : face.expression === 'seria' || face.expression === 'molesta' ? .84 : 1;
    const torsoPath = layers.robe
      ? `M${60-shoulder} 66 Q60 57 ${60+shoulder} 66 L${60+torso} 125 Q60 138 ${60-hips} 137 L${60-torso} 125Z`
      : `M${60-shoulder} 66 Q60 57 ${60+shoulder} 66 L${60+torso*.72} 91 Q60 99 ${60-torso*.72} 91Z`;
    return `<svg viewBox="0 0 120 184" role="img" aria-label="${escapeHtml(label)}" class="ce-avatar">
      <ellipse cx="60" cy="169" rx="30" ry="5" fill="rgba(0,0,0,.16)"/>
      ${layers.cloak ? `<path d="M${60-shoulder-3} 68 Q60 59 ${60+shoulder+3} 68 L${60+hips+9} 137 Q60 145 ${60-hips-9} 137Z" fill="${cloak}" stroke="${palette.accent}" stroke-width="1.3"/>` : ''}
      ${['falda_uniforme','falda_gala'].includes(layers.lower) ? `<path d="M${60-hips} 116 L${60+hips} 116 L${60+hips+6} 143 L${60-hips-6} 143Z" fill="${layers.lower==='falda_gala'?'#554464':'#34333d'}" stroke="${palette.accent}" stroke-width="1"/>` : ''}
      <path d="${torsoPath}" fill="${robe}" stroke="${palette.accent}" stroke-width="1.5"/>
      <path d="M${60-shoulder+2} 69 L${60-shoulder-9} 112 M${60+shoulder-2} 69 L${60+shoulder+9} 112" stroke="${skin}" stroke-width="${arm}" stroke-linecap="round"/>
      <path d="M52 134 L50 ${legEnd} M68 134 L70 ${legEnd}" stroke="${layers.lower==='leggings_invierno'?'#394252':'#282638'}" stroke-width="${leg}" stroke-linecap="round"/>
      <path d="M45 ${legEnd} Q50 ${legEnd-3} 55 ${legEnd} L55 ${legEnd+5} L43 ${legEnd+5}Z M65 ${legEnd} Q70 ${legEnd-3} 75 ${legEnd} L77 ${legEnd+5} L65 ${legEnd+5}Z" fill="${shoeColor}"/>
      ${layers.robe ? `<path d="M60 60 L60 132" stroke="${palette.accent}" stroke-width="2" opacity=".9"/>` : ''}
      ${layers.robe==='tunica_gala' ? `<path d="M${60-shoulder*.45} 86 L${60+shoulder*.45} 86 M${60-shoulder*.48} 91 L${60+shoulder*.48} 91" stroke="#e4c56e" stroke-width="1.3"/>` : ''}
      ${layers.upper==='jersey_invierno' ? `<path d="M${60-shoulder*.65} 80 L${60+shoulder*.65} 80" stroke="${palette.accent}" stroke-width="2.4"/>` : ''}
      ${layers.neckwear ? (scarfOn ? `<path d="M${60-5} 64 Q60 60 ${60+5} 64 L${60+7} 69 L${60+3} 72 L62 101 L57 101 L56 70 L${60-6} 72Z" fill="${neckwearColor}" stroke="${palette.accent}" stroke-width=".8"/>` : `<path d="M58 63 L62 63 L61 88 L59 88Z" fill="${neckwearColor}"/>`) : ''}
      ${layers.gloves ? `<circle cx="${60-shoulder-9}" cy="112" r="3.5" fill="${layers.gloves==='guantes_invierno'?'#8998a9':'#77664e'}"/><circle cx="${60+shoulder+9}" cy="112" r="3.5" fill="${layers.gloves==='guantes_invierno'?'#8998a9':'#77664e'}"/>` : ''}
      <g fill="${skin}" stroke="#604b43" stroke-width=".8"><path d="M${60-faceWidth} ${headY-8} Q${60-faceWidth-(3+face.ears.size*.045)} ${headY-8} ${60-faceWidth-2} ${headY+1+face.ears.angle*.035} Q${60-faceWidth} ${headY+6} ${60-faceWidth} ${headY+2}Z"/><path d="M${60+faceWidth} ${headY-8} Q${60+faceWidth+(3+face.ears.size*.045)} ${headY-8} ${60+faceWidth+2} ${headY+1-face.ears.angle*.035} Q${60+faceWidth} ${headY+6} ${60+faceWidth} ${headY+2}Z"/></g>
      <g fill="${skin}" stroke="#604b43" stroke-width="1">${headShape}</g>
      <g fill="${hairColor}" stroke="${hairColor}">${hairCap}</g>${bangs}
      ${hair.highlights.enabled ? `<path d="M${60-faceWidth+7} ${headY-15} Q60 ${headY-25} ${60+faceWidth-7} ${headY-14}" fill="none" stroke="${highlightColor}" stroke-width="2"/>` : ''}
      ${hair.gradient.enabled ? `<path d="M${60-faceWidth-1} ${headY-2} Q60 ${headY-9} ${60+faceWidth+1} ${headY-2}" fill="none" stroke="${gradientColor}" stroke-width="2"/>` : ''}
      <g fill="${eyeColor}"><ellipse transform="${eyeTransform(60-eyeGap,-1)}" rx="${eyeRx}" ry="${eyeRy*expressionEyes}"/><ellipse transform="${eyeTransform(60+eyeGap,1)}" rx="${eyeRx}" ry="${eyeRy*expressionEyes}"/></g>
      <path d="M${60-eyeGap-3} ${headY-4-face.eyebrows.arch*.025} Q${60-eyeGap} ${headY-7-face.eyebrows.arch*.025} ${60-eyeGap+3} ${headY-4}" fill="none" stroke="#46312a" stroke-width="${.7+face.eyebrows.thickness*.018}"/>
      <path d="M${60+eyeGap-3} ${headY-4} Q${60+eyeGap} ${headY-7-face.eyebrows.arch*.025} ${60+eyeGap+3} ${headY-4+face.eyebrows.arch*.01}" fill="none" stroke="#46312a" stroke-width="${.7+face.eyebrows.thickness*.018}"/>
      <path d="M60 ${headY+1} Q${60+face.nose.width*.035} ${headY+5+face.nose.size*.025} 60 ${headY+6}" fill="none" stroke="#805c4c" stroke-width="1"/>
      <path d="${mouth}" transform="translate(60 ${headY+7}) scale(${.7+face.lips.size*.006} ${.65+face.lips.fullness*.009})" fill="${face.expression==='sorprendida'?'#8b4c4a':'none'}" stroke="#8b4c4a" stroke-width="1.1"/>
      <ellipse cx="${60-faceWidth*.6}" cy="${headY+6}" rx="3.2" ry="2" fill="#e78c82" opacity="${blushOpacity}"/><ellipse cx="${60+faceWidth*.6}" cy="${headY+6}" rx="3.2" ry="2" fill="#e78c82" opacity="${blushOpacity}"/>
      ${freckles}${moles}${scars}${mark?`<text x="${60+faceWidth-2}" y="${headY-6}" font-size="7" fill="#ffe282">${mark}</text>`:''}
      ${face.facialHair && face.facialHair !== 'none' ? `<path d="M${60-faceWidth*.45} ${headY+10} Q60 ${headY+17} ${60+faceWidth*.45} ${headY+10}" fill="none" stroke="${hairColor}" stroke-width="2.2"/>` : ''}
      ${accessories.some(id=>id.startsWith('gafas_')) ? `<circle cx="${60-eyeGap}" cy="${headY+1}" r="4.6" fill="none" stroke="#29242b" stroke-width="1.2"/><circle cx="${60+eyeGap}" cy="${headY+1}" r="4.6" fill="none" stroke="#29242b" stroke-width="1.2"/><path d="M${60-eyeGap+4} ${headY+1} L${60+eyeGap-4} ${headY+1}" stroke="#29242b" stroke-width="1.1"/>` : ''}
      ${accessories.includes('mascara_navidad') ? `<path d="M${60-faceWidth*.85} ${headY-1} Q60 ${headY-9} ${60+faceWidth*.85} ${headY-1} L${60+faceWidth*.72} ${headY+5} Q60 ${headY+1} ${60-faceWidth*.72} ${headY+5}Z" fill="#875d9b" stroke="#e3c470" stroke-width="1.2"/>` : ''}
      ${accessories.some(id=>id.startsWith('insignia_')||id==='escudo_ernie') ? `<path d="M${60+shoulder*.55} 75 l4 2 -1 6 -3 3 -3-3 -1-6Z" fill="#e4c56e" stroke="#493c25"/>` : ''}
      ${accessories.includes('sombrero_ginny') ? `<path d="M${60-faceWidth-5} ${headY-14} Q60 ${headY-21} ${60+faceWidth+5} ${headY-14} L${60+faceWidth+8} ${headY-12} L${60-faceWidth-8} ${headY-12}Z" fill="#332b3a" stroke="${palette.accent}"/>` : ''}
      ${profile.appearance.pacifier ? `<circle cx="60" cy="${headY+9}" r="2.3" fill="#f0c8d7" stroke="#9d7083" stroke-width=".8"/>` : ''}
    </svg>`;
  }

  const styles = `<style>
    .ce-editor{--ce-line:rgba(126,112,157,.34);display:grid;gap:12px;color:#f2edf8}
    .ce-preview-row{display:grid;grid-template-columns:minmax(120px,170px) minmax(0,1fr);gap:12px;align-items:center;padding:10px;border:1px solid var(--ce-line);border-radius:12px;background:linear-gradient(140deg,rgba(31,27,58,.9),rgba(18,16,38,.94))}
    .ce-preview-card{min-height:142px;display:grid;place-items:center;border-radius:10px;background:radial-gradient(ellipse at 50% 35%,rgba(141,125,198,.24),transparent 68%),rgba(8,8,22,.46);overflow:hidden}.ce-preview-3d{width:100%;height:142px}.ce-preview-3d[hidden]{display:none}
    .ce-avatar{width:110px;height:142px;max-width:100%;filter:drop-shadow(0 4px 5px rgba(0,0,0,.35))}
    .ce-preview-copy{display:grid;gap:8px;min-width:0}.ce-preview-copy strong{color:#e4c979}.ce-preview-copy p{font-size:12px;color:#c6bfd8;margin:0}
    .ce-compare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}.ce-compare[hidden]{display:none}.ce-compare>div{display:grid;justify-items:center;gap:3px;padding:6px;border:1px solid var(--ce-line);border-radius:9px;background:rgba(8,8,22,.45);font-size:11px}.ce-compare .ce-avatar{width:78px;height:100px}
    .ce-toolbar{display:flex;justify-content:flex-end;gap:8px}.ce-toolbar .btn{white-space:nowrap}
    .ce-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}.ce-tab{min-width:0;border:1px solid var(--ce-line);border-radius:9px;padding:8px 5px;background:rgba(255,255,255,.045);color:#d8d0e8;font:700 12px var(--body);cursor:pointer}.ce-tab[aria-selected="true"]{border-color:#e3bb4e;background:rgba(227,187,78,.16);color:#ffe69c}
    .ce-panel{display:none;max-height:min(43vh,410px);overflow:auto;padding:12px;border:1px solid var(--ce-line);border-radius:11px;background:rgba(12,11,30,.76);overscroll-behavior:contain}.ce-panel.is-active{display:grid;gap:10px}.ce-intro{margin:0;color:#c0b9d1;font-size:12px;line-height:1.4}.ce-panel h4{margin:2px 0 -4px;color:#e5ce8e;font-size:13px}
    .ce-field{display:grid;grid-template-columns:minmax(110px,.8fr) minmax(130px,1.2fr);gap:10px;align-items:center;font-size:12px;color:#e5dfef}.ce-field select{width:100%;min-width:0;padding:7px 9px;border:1px solid #55506e;border-radius:7px;background:#19172e;color:#f5f1fb}
    .ce-range-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 12px}.ce-range{display:grid;gap:3px;min-width:0;font-size:11px;color:#d8d1e6}.ce-range>span{display:flex;justify-content:space-between;gap:5px}.ce-range output{color:#e6ca77;font-variant-numeric:tabular-nums}.ce-range input{width:100%;accent-color:#d3ac48}
    .ce-toggle-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.ce-toggle{display:flex;gap:7px;align-items:center;min-height:34px;padding:6px 8px;border:1px solid var(--ce-line);border-radius:8px;background:rgba(255,255,255,.035);font-size:12px}.ce-toggle input{accent-color:#d3ac48}
    .ce-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;padding-top:2px}.ce-actions .btn{min-width:105px}.ce-error{margin:0;color:#ffb7b0;font-size:12px}
    @media(max-width:520px){.ce-preview-row{grid-template-columns:100px minmax(0,1fr);gap:8px;padding:7px}.ce-preview-card{min-height:122px}.ce-avatar{width:90px;height:120px}.ce-tabs{gap:4px}.ce-tab{font-size:11px;padding:8px 2px}.ce-panel{max-height:39vh;padding:9px}.ce-range-grid{grid-template-columns:1fr;gap:5px}.ce-field{grid-template-columns:1fr;gap:4px}.ce-toggle-grid{grid-template-columns:1fr 1fr}.ce-actions .btn{flex:1}}
  </style>`;

  function mount(root, options = {}) {
    if (!root) return null;
    let profile = clone(options.profile);
    const original = clone(options.profile);
    const legacyLook = clone(options.legacyLook || {});
    let activeTab = 'body';
    let comparing = false;
    let preview3D = false;
    let preview3DStale = false;
    const colors = { skinColors: options.skinColors || [], hairColors: options.hairColors || [], eyeColors: options.eyeColors || [] };
    const previewOptions = { ...colors, house: options.house };

    const render = () => {
      root.innerHTML = `${styles}<div class="ce-editor">
        <div class="ce-preview-row"><div class="ce-preview-card"><div data-ce-preview-flat ${preview3D ? 'hidden' : ''}>${avatarSvg(profile, previewOptions)}</div><div class="ce-preview-3d" data-ce-preview-3d ${preview3D ? '' : 'hidden'}></div></div><div class="ce-preview-copy"><strong>Vista previa instantánea</strong><p>El retrato 2D se actualiza al instante. El visor 3D es opcional y solo muestra una pose estática del perfil.</p><div class="ce-toolbar"><button class="btn sm" type="button" data-ce-action="three">${preview3D ? (preview3DStale ? 'Actualizar 3D' : 'Actualizar visor 3D') : 'Ver en 3D'}</button><button class="btn sm" type="button" data-ce-action="flat" ${preview3D ? '' : 'hidden'}>Volver a 2D</button><button class="btn sm" type="button" data-ce-action="compare" aria-pressed="${comparing}">${comparing ? 'Ocultar comparación' : '↔ Comparar cambios'}</button></div></div></div>
        <div class="ce-compare" data-ce-compare ${comparing ? '' : 'hidden'}><div><span>Antes</span>${avatarSvg(original, previewOptions, 'Apariencia anterior')}</div><div><span>Ahora</span><div data-ce-current>${avatarSvg(profile, previewOptions, 'Apariencia actual')}</div></div></div>
        <nav class="ce-tabs" role="tablist" aria-label="Categorías de apariencia">${TABS.map(([id, label]) => `<button class="ce-tab" id="ce-tab-${id}" type="button" role="tab" aria-controls="ce-panel-${id}" aria-selected="${activeTab === id}" data-ce-tab="${id}">${label}</button>`).join('')}</nav>
        ${TABS.map(([id]) => `<section class="ce-panel ${activeTab === id ? 'is-active' : ''}" id="ce-panel-${id}" role="tabpanel" aria-labelledby="ce-tab-${id}" data-ce-panel="${id}" ${activeTab === id ? '' : 'hidden'}>${controlsMarkup(profile, options, id)}</section>`).join('')}
        <p class="ce-error" data-ce-error role="alert" aria-live="polite"></p>
        <div class="ce-actions"><button class="btn" type="button" data-ce-action="cancel">Cancelar</button><button class="btn gold" type="button" data-ce-action="save">Guardar apariencia</button></div>
      </div>`;
    };
    const refreshPreview = () => {
      const preview = root.querySelector('[data-ce-preview-flat]');
      if (preview) preview.innerHTML = avatarSvg(profile, previewOptions);
      const threeButton = root.querySelector('[data-ce-action="three"]');
      if (threeButton && preview3D) threeButton.textContent = preview3DStale ? 'Actualizar 3D' : 'Actualizar visor 3D';
      const current = root.querySelector('[data-ce-current]');
      if (current) current.innerHTML = avatarSvg(profile, previewOptions, 'Apariencia actual');
      root.querySelectorAll('[data-value-for]').forEach(output => {
        const val = getPath(profile, output.dataset.valueFor);
        output.textContent = `${val}${output.closest('.ce-range')?.querySelector('input')?.dataset.path.endsWith('.tilt') || output.closest('.ce-range')?.querySelector('input')?.dataset.path.endsWith('.angle') ? '°' : ''}`;
      });
      if (typeof options.onPreview === 'function') options.onPreview(profile);
    };
    const leave3DPreview = () => {
      const host = root.querySelector('[data-ce-preview-3d]');
      if (typeof options.onPreview3D === 'function') options.onPreview3D(clone(profile), host, false, false, clone(legacyLook));
      if (host) { host.hidden = true; host.replaceChildren(); }
      const flat = root.querySelector('[data-ce-preview-flat]'); if (flat) flat.hidden = false;
      const threeButton = root.querySelector('[data-ce-action="three"]'); if (threeButton) threeButton.textContent = 'Ver en 3D';
      const flatButton = root.querySelector('[data-ce-action="flat"]'); if (flatButton) flatButton.hidden = true;
      preview3D = false; preview3DStale = false;
    };
    const syncLegacyFields = path => {
      if (path === 'body.skin') legacyLook.skin = profile.body.skin;
      if (path === 'body.baseClothing') legacyLook.clothing = profile.body.baseClothing;
      if (path === 'face.eyeColor') legacyLook.eyeColor = profile.face.eyeColor;
      if (path === 'face.eyes.variant') legacyLook.eyes = profile.face.eyes.variant;
      if (path === 'face.features') legacyLook.features = profile.face.features;
      if (path === 'face.details.freckles') {
        if (profile.face.details.freckles) { profile.face.features = 1; legacyLook.features = 1; }
        else if (profile.face.features === 1) { profile.face.features = 0; legacyLook.features = 0; }
      }
      if (path === 'face.details.blush') {
        if (profile.face.details.blush > 0) { profile.face.features = 2; legacyLook.features = 2; }
        else if (profile.face.features === 2) { profile.face.features = 0; legacyLook.features = 0; }
      }
      if (path === 'face.details.magicalMark') {
        if (profile.face.details.magicalMark !== 'ninguna') { profile.face.features = 3; legacyLook.features = 3; }
        else if (profile.face.features === 3) { profile.face.features = 0; legacyLook.features = 0; }
      }
      if (path === 'hair.styleId') {
        const entry = SYSTEM.HAIR_STYLE_CATALOG.find(item => item.id === profile.hair.styleId);
        if (entry) { profile.hair.styleIndex = entry.legacyIndex; legacyLook.hair = entry.legacyIndex; }
        profile.hair.categories = entry ? entry.categories.slice() : [];
      }
      if (path === 'hair.color') legacyLook.hairColor = profile.hair.color;
      if (path === 'hair.facialHair') { legacyLook.facialHair = profile.hair.facialHair; profile.face.facialHair = profile.hair.facialHair; }
      if (path === 'appearance.pacifier') legacyLook.pacifier = profile.appearance.pacifier;
    };
    root.addEventListener('click', event => {
      const tab = event.target.closest('[data-ce-tab]');
      if (tab && root.contains(tab)) {
        activeTab = tab.dataset.ceTab;
        root.querySelectorAll('[data-ce-tab]').forEach(button => button.setAttribute('aria-selected', String(button === tab)));
        root.querySelectorAll('[data-ce-panel]').forEach(panel => { const active = panel.dataset.cePanel === activeTab; panel.classList.toggle('is-active', active); panel.hidden = !active; });
        return;
      }
      const action = event.target.closest('[data-ce-action]');
      if (!action || !root.contains(action)) return;
      if (action.dataset.ceAction === 'compare') {
        comparing = !comparing;
        const comparePanel = root.querySelector('[data-ce-compare]'); if (comparePanel) comparePanel.hidden = !comparing;
        action.textContent = comparing ? 'Ocultar comparación' : '↔ Comparar cambios'; action.setAttribute('aria-pressed', String(comparing)); return;
      }
      if (action.dataset.ceAction === 'flat') { leave3DPreview(); return; }
      if (action.dataset.ceAction === 'three') {
        if (typeof options.onPreview3D !== 'function') return;
        const host = root.querySelector('[data-ce-preview-3d]'), flat = root.querySelector('[data-ce-preview-flat]');
        if (!host) return;
        const refreshing = preview3D;
        preview3D = true; preview3DStale = false; host.hidden = false; if (flat) flat.hidden = true;
        const flatButton = root.querySelector('[data-ce-action="flat"]'); if (flatButton) flatButton.hidden = false;
        action.textContent = 'Preparando 3D…'; action.disabled = true;
        Promise.resolve(options.onPreview3D(clone(profile), host, true, refreshing, clone(legacyLook))).then(ok => {
          action.disabled = false;
          if (ok === false) { if (!preview3D) return; leave3DPreview(); const status = root.querySelector('[data-ce-error]'); if (status) status.textContent = 'No se pudo iniciar WebGL; continúa con la vista previa 2D.'; }
          else if (preview3D) { preview3DStale = false; refreshPreview(); }
        }).catch(error => { action.disabled = false; if (!preview3D) return; leave3DPreview(); const status = root.querySelector('[data-ce-error]'); if (status) status.textContent = error.message || 'No se pudo actualizar el visor 3D.'; });
        return;
      }
      if (action.dataset.ceAction === 'cancel') { if (typeof options.onCancel === 'function') options.onCancel(); return; }
      if (action.dataset.ceAction === 'save') {
        const status = root.querySelector('[data-ce-error]');
        try {
          const normalized = SYSTEM.normalizeCharacterSystem({ ...(options.legacyUser || {}), look: legacyLook, characterSystem: profile });
          const validation = SYSTEM.validateCharacterSystem(normalized);
          if (!validation.valid) { if (status) status.textContent = validation.errors.join('. '); return; }
          profile = normalized;
          if (typeof options.onSave === 'function') options.onSave(clone(profile), clone(legacyLook));
        } catch (error) { if (status) status.textContent = error.message || 'No se pudo guardar la apariencia.'; }
      }
    });
    const update = event => {
      const control = event.target.closest('[data-path]');
      if (!control || !root.contains(control)) return;
      const path = control.dataset.path;
      let value;
      if (control.type === 'checkbox') value = control.checked;
      else if (control.dataset.valueType === 'number' || control.type === 'range') value = Number(control.value);
      else value = control.value;
      if (path === 'body.base') {
        if (preview3D) leave3DPreview();
        profile = SYSTEM.applyBodyPreset(profile, value);
        render();
        return;
      }
      setPath(profile, path, value);
      if (path === 'hair.styleId') {
        const entry = SYSTEM.HAIR_STYLE_CATALOG.find(item => item.id === value);
        if (entry) { profile.hair.styleIndex = entry.legacyIndex; profile.hair.categories = entry.categories.slice(); }
      }
      syncLegacyFields(path);
      if (preview3D) preview3DStale = true;
      refreshPreview();
    };
    root.addEventListener('input', update);
    root.addEventListener('change', update);
    render();
    refreshPreview();
    return {
      getProfile: () => clone(profile),
      getLegacyLook: () => clone(legacyLook),
      destroy: () => { if (preview3D) leave3DPreview(); root.replaceChildren(); }
    };
  }

  const CharacterEditor = Object.freeze({ mount, avatarSvg });
  global.CharacterEditor = CharacterEditor;
  if (typeof module !== 'undefined' && module.exports) module.exports = CharacterEditor;
})(typeof globalThis !== 'undefined' ? globalThis : window);
