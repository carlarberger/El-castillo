'use strict';

(function attachProceduralCharacterBuilder(global) {
  // Personaje procedural de respaldo (geometrías primitivas). Es el fallback
  // mientras no exista un modelo humanoide GLB/glTF válido registrado.
  // Todas las dependencias de index.html se inyectan mediante `deps`.
async function render(container, user, generation, deps) {
  let pendingRenderer=null,pendingScene=null;
  try{
    const THREE=await deps.viewport.loadThree();if(generation!==deps.getGeneration()||!container.isConnected)return false;
    const {renderer,scene,camera}=deps.viewport.createScene(THREE, container);pendingRenderer=renderer;pendingScene=scene;
    const root=new THREE.Group();scene.add(root);
    const houseIcons={gryffindor:'🦁',slytherin:'🐍',ravenclaw:'🦅',hufflepuff:'🦡'};
    const character=deps.viewerProfile(user),pose=character.pose,look=character.legacyLook;
    const body=character.body,face=character.face,hair=character.hair,wardrobe=character.wardrobe,layers=character.wardrobe.layers;
    const houseRobe=wardrobe.housePalette.primary,houseAccent=wardrobe.housePalette.accent;
    const equipped=[...new Set([...(Array.isArray(user.equippedCosmetics)?user.equippedCosmetics:[]),...wardrobe.cosmetics,...layers.accessories])];
    const gala=equipped.includes('tunica_gala')||['tunica_formal','tunica_gala'].includes(layers.robe);
    const winterRobe=['tunica_invierno','capa_invierno'].includes(layers.robe);
    const weasleyScarf=layers.neckwear==='bufanda_weasley'||equipped.includes('bufanda_weasley');
    const robeColor=!layers.robe?'#4b4352':gala?'#342e49':winterRobe?'#35465b':houseRobe;
    const scarfColor=weasleyScarf?'#b33336':layers.neckwear==='bufanda_cedric'?'#bd9226':layers.neckwear==='panuelo_pansy'?'#285642':layers.neckwear==='bufanda_gala'?'#754b78':houseRobe;
    const scarfAccent=weasleyScarf?'#e9c669':houseAccent;
    const scarfEnabled=!!layers.neckwear&&(['bufanda_casa','bufanda_invierno','bufanda_gala','bufanda_weasley','bufanda_cedric','panuelo_pansy'].includes(layers.neckwear));
    const tieEnabled=['corbata_casa','corbata_gala'].includes(layers.neckwear);
    root.scale.set(.92+body.build*.0016,.92+body.height*.0016,.92+body.build*.0016);
    const skin=deps.palettes.skin[body.skin]||'#e8b98f',hairColor=deps.palettes.hair[hair.color]||'#2b201b',eyeColor=deps.palettes.eye[face.eyeColor]||'#3a2a1d';
    const hairStyle=hair.styleIndex;
    const materialCache=new Map(),geometryCache=new Map();
    const mat=(color,roughness=.72,metalness=.02,extra={})=>{
      const key=JSON.stringify([color,roughness,metalness,extra.side||0,extra.transparent||false,extra.depthWrite===false]);
      if(materialCache.has(key))return materialCache.get(key);
      const material=new THREE.MeshStandardMaterial({color,roughness,metalness,...extra});materialCache.set(key,material);return material;
    };
    const reuseGeometry=geometry=>{
      const parameters=geometry.parameters;
      if(!parameters)return geometry;
      const key=`${geometry.type}:${JSON.stringify(parameters)}`;
      if(geometryCache.has(key)){geometry.dispose();return geometryCache.get(key);}
      geometryCache.set(key,geometry);return geometry;
    };
    const add=(parent,geometry,material,position=[0,0,0],rotation=[0,0,0])=>{const m=new THREE.Mesh(reuseGeometry(geometry),material);m.position.set(...position);m.rotation.set(...rotation);parent.add(m);return m;};
    const orb=(parent,color,position,scale,material=null)=>{const m=add(parent,new THREE.SphereGeometry(1,28,20),material||mat(color),position);m.scale.set(...scale);return m;};
    const capsule=(parent,color,radius,length,position,rotation=[0,0,0])=>add(parent,new THREE.CapsuleGeometry(radius,length,5,14),mat(color),position,rotation);

    // Botas, piernas y túnica con silueta suave, remates dorados y la paleta de su casa.
    const legScale=.78+body.legThickness*.0044;
    const shoeColor=['botas_invierno','botas_quidditch'].includes(layers.footwear)?'#684b36':['zapatos_formales','botines_gala'].includes(layers.footwear)?'#17171e':'#292631';
    const trousersColor=layers.lower==='leggings_invierno'?'#394252':['pantalon_informal','pantalon_formal'].includes(layers.lower)?'#4d4553':'#353440';
    capsule(root,trousersColor,.13,.4,[-.17,-.62,.005]);capsule(root,trousersColor,.13,.4,[.17,-.62,.005]);
    const leftLeg=capsule(root,shoeColor,.105,.34,[-.17,-.83,.01]);leftLeg.scale.x=legScale;
    const rightLeg=capsule(root,shoeColor,.105,.34,[.17,-.83,.01]);rightLeg.scale.x=legScale;
    orb(root,shoeColor,[-.18,-1.08,.08],[.17*legScale,.11,.23]);orb(root,shoeColor,[.18,-1.08,.08],[.17*legScale,.11,.23]);
    if(layers.cloak){
      const cloakColor=layers.cloak==='capa_invierno'?'#35465b':layers.cloak==='capa_ceremonial'?'#4e3d58':layers.cloak==='capa_quidditch'?houseAccent:houseRobe;
      const cloak=add(root,new THREE.CylinderGeometry(.39,.57,1.12,28,1,false),mat(cloakColor,.88),[0,-.15,-.12]);cloak.scale.set(.96,1,.64);
      if(layers.cloak==='capa_ceremonial')add(root,new THREE.TorusGeometry(.29,.025,8,32),mat('#e4c56e',.55,.25),[0,.40,-.07],[Math.PI/2,0,0]);
    }
    if(['falda_uniforme','falda_gala'].includes(layers.lower))add(root,new THREE.CylinderGeometry(.24,.48,.45,28,1,true),mat(layers.lower==='falda_gala'?'#554464':'#34333d'),[0,-.54,.015]);
    const innerColor=['jersey_casa','jersey_invierno'].includes(layers.upper)?houseRobe:'#4a454a';
    const torsoHeight=layers.robe ? .96 : .64,torsoBottom=layers.robe ? .53 : .38,torsoY=layers.robe ? -.11 : .05;
    const robe=add(root,new THREE.CylinderGeometry(.31,torsoBottom,torsoHeight,36,1,false),mat(layers.robe?robeColor:innerColor),[0,torsoY,0]);
    robe.scale.set(.86+body.shoulders*.0028,.9+body.torso*.002,.92+body.build*.0018);
    if(layers.robe){
      const hem=add(root,new THREE.CylinderGeometry(.52,.54,.055,36),mat(gala?'#c5a35c':houseAccent,.52,.24),[0,-.59,0]);
      hem.scale.set(.82+body.hips*.003,1,.82+body.hips*.003);
    }
    const waistBand=add(root,new THREE.TorusGeometry(.31,.018,8,32),mat(houseAccent,.6,.12),[0,-.19,.01],[Math.PI/2,0,0]);
    waistBand.scale.set(.83+body.waist*.003,1,.83+body.waist*.003);
    // Cuello alto y camisa clara asomando sobre la túnica.
    add(root,new THREE.CylinderGeometry(.145,.17,.20,24),mat(skin),[0,.42,0]);
    const shirt=add(root,new THREE.ConeGeometry(.19,.22,4),mat(['jersey_casa','jersey_invierno'].includes(layers.upper)?houseAccent:layers.upper==='camisa_gala'?'#d8c5a2':'#eadfc7'),[0,.31,.19],[Math.PI,0,Math.PI/4]);
    if(layers.upper==='jersey_invierno'||layers.robe==='tunica_invierno'){
      add(root,new THREE.TorusGeometry(.30,.035,8,28),mat('#c9c5bc',.9),[0,.39,0],[Math.PI/2,0,0]);
      for(let i=0;i<4;i++)add(root,new THREE.BoxGeometry(.68,.025,.018),mat('#b8c2d0',.9),[0,.16-i*.12,.29]);
    }
    if(layers.robe==='tunica_gala'){
      add(root,new THREE.BoxGeometry(.012,.62,.018),mat('#e7ca74',.38,.55),[0,-.04,.31]);
      for(let i=0;i<2;i++)add(root,new THREE.BoxGeometry(.42,.018,.018),mat('#e7ca74',.42,.4),[0,.02-i*.055,.30]);
    }
    // Banda de corbata opcional y botones esmaltados.
    if(tieEnabled)add(root,new THREE.BoxGeometry(.11,.72,.025),mat(houseAccent,.42,.28),[0,-.06,.315]);
    for(let i=0;i<3;i++)orb(root,gala?'#f5d98b':houseAccent,[0,.23-i*.17,.34],[.025,.025,.018],mat(gala?'#f5d98b':houseAccent,.3,.4));
    // Insignia de casa en forma de escudo esmaltado.
    const shieldShape=new THREE.Shape();shieldShape.moveTo(-.09,.09);shieldShape.lineTo(.09,.09);shieldShape.lineTo(.075,-.04);shieldShape.lineTo(0,-.13);shieldShape.lineTo(-.075,-.04);shieldShape.closePath();
    const shieldMaterial=mat(houseAccent,.4,.25,{side:THREE.DoubleSide});
    add(root,new THREE.ShapeGeometry(shieldShape),shieldMaterial,[.27,.08,.337]);
    const crestCanvas=document.createElement('canvas');crestCanvas.width=128;crestCanvas.height=128;const crestCtx=crestCanvas.getContext('2d');
    if(crestCtx){crestCtx.textAlign='center';crestCtx.textBaseline='middle';crestCtx.font='92px system-ui';crestCtx.fillText(houseIcons[user.house]||'✦',64,66);}
    const crestTexture=new THREE.CanvasTexture(crestCanvas);if(THREE.SRGBColorSpace)crestTexture.colorSpace=THREE.SRGBColorSpace;
    const crestSprite=new THREE.Sprite(new THREE.SpriteMaterial({map:crestTexture,transparent:true,depthWrite:false}));crestSprite.position.set(.27,.045,.354);crestSprite.scale.set(.15,.15,1);root.add(crestSprite);

    // Bufanda volumétrica opcional, con anillo y franjas visibles al girar.
    if(scarfEnabled){
    const scarfMat=mat(scarfColor,.68),scarfTrim=mat(scarfAccent,.55,.08);
    add(root,new THREE.TorusGeometry(.245,.082,14,36),scarfMat,[0,.49,.055],[Math.PI/2,0,0]);
    add(root,new THREE.TorusGeometry(.235,.018,8,32),scarfTrim,[0,.49,.073],[Math.PI/2,0,0]);
    add(root,new THREE.BoxGeometry(.13,.52,.115),scarfMat,[-.13,.18,.385],[0,0,-.05]);
    add(root,new THREE.BoxGeometry(.13,.45,.115),scarfMat,[.13,.21,.385],[0,0,.08]);
    for(let i=0;i<3;i++){
      add(root,new THREE.BoxGeometry(.134,.04,.12),scarfTrim,[-.13,.35-i*.13,.405]);
      add(root,new THREE.BoxGeometry(.134,.04,.12),scarfTrim,[.13,.36-i*.13,.405]);
    }
    add(root,new THREE.BoxGeometry(.13,.06,.12),scarfTrim,[-.13,-.085,.385]);
    add(root,new THREE.BoxGeometry(.13,.06,.12),scarfTrim,[.13,-.035,.385]);
    }

    // Cabeza cartoon: volumen, orejas, ojos brillantes, cejas, nariz y sonrisa orientados a +Z.
    const head=new THREE.Group();head.position.set(0,.91,0);head.rotation.z=pose==='guardia' ? 0.035 : pose==='celebrando' ? 0.07 : 0.015;root.add(head);
    const headWidth=.36+face.cheekbones*.00055+face.jaw*.00025,headHeight=face.base==='alargado'?.48:face.base==='redondeado'?.41:.44;
    orb(head,skin,[0,0,0],[headWidth,headHeight,.34]);
    const earScale=.78+face.ears.size*.004;
    orb(head,skin,[-headWidth*.96,-.02,0],[.085*earScale,.13*earScale,.12]);orb(head,skin,[headWidth*.96,-.02,0],[.085*earScale,.13*earScale,.12]);
    const eyeWhite=mat('#fff9ec',.32),irisMat=mat(eyeColor,.28,.06),pupilMat=mat('#191522',.2),glintMat=new THREE.MeshBasicMaterial({color:0xffffff});
    const eyesClosed=Number(look.eyes)===3||pose==='celebrando';
    const eyeWidth=(Number(look.eyes)===1?.078:.073)*(.72+face.eyes.size*.006),eyeGap=.15+face.eyes.separation*.0012;
    const eyeShapeScale=face.eyes.shape==='rasgado'?.72:face.eyes.shape==='redondeado'?1.2:1;
    const eyeHeight=.091*(face.expression==='sorprendida'?1.2:face.expression==='seria'?.72:1)*eyeShapeScale;
    const browTilt=pose==='guardia'?.22:face.expression==='molesta'?.3:face.eyebrows.shape==='rectas'?.025:face.eyebrows.arch*.003;
    for(const x of [-eyeGap,eyeGap]){
      if(eyesClosed){
        const lid=add(head,new THREE.TorusGeometry(.062,.012,7,20,Math.PI),mat('#49332d'),[x,.015,.321],[0,0,Math.PI]);
      }else{
        orb(head,'#fff9ec',[x,.035,.307],[eyeWidth,eyeHeight,.045],eyeWhite);
        orb(head,eyeColor,[x,.03,.348],[.044,eyeHeight*.65,.022],irisMat);
        orb(head,'#191522',[x,.029,.367],[.022,eyeHeight*.45,.012],pupilMat);
        orb(head,'#ffffff',[x-.012,.055,.378],[.012,.015,.008],glintMat);
      }
      capsule(head,hairColor,.012+face.eyebrows.thickness*.00025,.08+face.eyebrows.thickness*.0006,[x,.155,.31],[0,0,x<0?-browTilt:browTilt]);
    }
    orb(head,skin,[0,-.09,.365],[.04+face.nose.width*.0004,.055+face.nose.size*.0005,.04]);
    const smileLift=pose==='celebrando'||face.expression==='sonriente'?.045:face.expression==='sorprendida'?.005:face.expression==='molesta'?.035:face.expression==='seria'?.025:0;
    const mouthWidth=.105*(.7+face.lips.size*.006),mouthDepth=.245+face.lips.fullness*.0007;
    const smileCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(-mouthWidth,-.205+smileLift,.318),new THREE.Vector3(0,-mouthDepth+smileLift,.345),new THREE.Vector3(mouthWidth,-.205+smileLift,.318)]);
    add(head,new THREE.TubeGeometry(smileCurve,16,.008+face.lips.fullness*.00008,8,false),mat('#8e4545',.56));
    if(face.expression==='sorprendida')orb(head,'#71383c',[0,-.235,.35],[.035,.05,.018]);
    if(face.details.blush>0){const blushMat=new THREE.MeshBasicMaterial({color:'#df8882',transparent:true,opacity:face.details.blush/100*.5,depthWrite:false});orb(head,'#df8882',[-.23,-.13,.28],[.085,.04,.015],blushMat);orb(head,'#df8882',[.23,-.13,.28],[.085,.04,.015],blushMat);}
    if(face.details.freckles||look.features===1||Number(look.features)===1){
      const freckle=mat('#9c6048',.9);
      [[-.22,-.12,.29],[-.18,-.08,.315],[-.24,-.07,.27],[.22,-.12,.29],[.18,-.08,.315],[.24,-.07,.27]].forEach(p=>orb(head,'#9c6048',p,[.012,.012,.008],freckle));
    }
    if(face.facialHair!=='none'){
      if(face.facialHair==='walrus')orb(head,hairColor,[0,-.24,.30],[.18,.065,.07]);
      if(face.facialHair==='shadow')orb(head,hairColor,[0,-.28,.282],[.17,.055,.025]);
      if(face.facialHair==='goatee'){orb(head,hairColor,[0,-.27,.295],[.10,.055,.055]);orb(head,hairColor,[0,-.34,.245],[.085,.09,.045]);}
    }
    if(face.details.moles>0){const moleMat=mat('#65463e',.95);for(let i=0;i<face.details.moles;i++){const x=-.2+(i%3)*.2,y=-.14+Math.floor(i/3)*.045;orb(head,'#65463e',[x,y,.30],[.012,.012,.008],moleMat);}}
    if(face.details.scars>0){const scarMat=mat('#a55d58',.9);for(let i=0;i<Math.min(face.details.scars,3);i++)capsule(head,'#a55d58',.006,.055,[.21-i*.025,.01-i*.04,.305],[0,0,-.5]);}
    if(face.details.darkCircles>0&&!eyesClosed){const shadowMat=new THREE.MeshBasicMaterial({color:'#735b59',transparent:true,opacity:face.details.darkCircles/100*.45,depthWrite:false});for(const x of [-eyeGap,eyeGap])orb(head,'#735b59',[x,-.055,.308],[.052,.018,.009],shadowMat);}
    if(face.details.magicalMark!=='ninguna'){const markColor=mat('#f3d277',.4,.4);orb(head,'#f3d277',[0,.27,.29],[.025,.025,.012],markColor);}

    // Peinado legacy se proyecta al índice existente; los estilos v2 añaden forma y color sin modelo externo.
    const bald=hair.styleId==='bald'||hairStyle===16,hat=hair.styleId==='cap'||hair.styleId==='beanie'||hairStyle===18||hairStyle===19||equipped.includes('sombrero_ginny');
    const longStyle=hair.categories.includes('largos'),curlyStyle=hair.categories.includes('rizados'),braidedStyle=hair.categories.includes('trenzados');
    if(!bald){
      if(hairStyle!==17){
        orb(head,hairColor,[0,.32,-.035],[.405,.235,.36]);
        orb(head,hairColor,[0,.20,.205],[.31,.145,.19]);
        orb(head,hairColor,[0,.05,-.205],[.355,.39,.20]);
      }else{
        orb(head,hairColor,[0,.32,-.08],[.39,.18,.28]);
      }
      if([3,4,5,6,7,12,13,14].includes(hairStyle)||longStyle){
        orb(head,hairColor,[-.31,-.12,-.015],[.13,longStyle?.48:.42,.17]);orb(head,hairColor,[.31,-.12,-.015],[.13,longStyle?.48:.42,.17]);
      }
      if([5,6,11].includes(hairStyle)||curlyStyle){
        const curls=[[-.30,.29,.08],[-.20,.45,.04],[-.07,.49,.08],[.08,.48,.04],[.22,.42,.07],[.32,.28,.04],[-.31,.10,.08],[.30,.08,.08]];
        curls.forEach(([x,y,z],i)=>orb(head,hairColor,[x,y,z],[i%3===0?.125:.11,.12,.12]));
      }
      if([6,7,14].includes(hairStyle))orb(head,hairColor,[0,.55,-.12],[.17,.16,.17]);
      if(hairStyle===8){orb(head,hairColor,[-.36,.17,0],[.14,.17,.15]);orb(head,hairColor,[.36,.17,0],[.14,.17,.15]);}
      if(hairStyle===9){for(let i=0;i<5;i++)orb(head,hairColor,[0,.27+i*.075,.02],[.12,.12,.14]);}
      if(hairStyle===10){orb(head,hairColor,[-.19,.34,.08],[.23,.16,.25]);}
      if(hairStyle===12||hairStyle===13){orb(head,hairColor,[0,.16,.20],[.34,.15,.20]);}
      if(braidedStyle){
        for(const side of [-1,1]){
          for(let i=0;i<5;i++)orb(head,hairColor,[side*(.29+i*.012),.18-i*.095,.12+i*.025],[.065,.09,.065]);
        }
      }
      if(hat){
        const hatColor=hairStyle===18?'#465b79':'#332b3a';
        add(head,new THREE.CylinderGeometry(.39,.39,.075,32),mat(hatColor,.8),[0,.27,0]);
        const crown=add(head,new THREE.SphereGeometry(.34,28,18,0,Math.PI*2,0,Math.PI/2),mat(hatColor,.8),[0,.29,0]);crown.scale.y=.78;
      }
      if(hair.bangs.enabled){
        const bangOffset=hair.bangs.type==='lateral'?.065:hair.bangs.type==='cortina'?0:.015;
        const fringe=orb(head,hairColor,[bangOffset,.205,.278],[hair.bangs.type==='cortina'?.27:.32,.115,.09]);
        if(hair.bangs.type==='cortina'){fringe.scale.x=.25;orb(head,hairColor,[-.12,.175,.292],[.12,.10,.07]);orb(head,hairColor,[.12,.175,.292],[.12,.10,.07]);}
      }
      if(hair.highlights.enabled){
        const highlight=mat(deps.palettes.hair[hair.highlights.color]||'#d8c089',.45,.08);
        for(const side of [-1,1]){
          const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(side*.24,.31,.22),new THREE.Vector3(side*.12,.45,.18),new THREE.Vector3(0,.48,.12)]);
          add(head,new THREE.TubeGeometry(curve,10,.012,6,false),highlight);
        }
      }
      if(hair.gradient.enabled&&longStyle){
        const gradient=mat(deps.palettes.hair[hair.gradient.color]||'#bd7656',.78);
        for(const side of [-1,1])orb(head,deps.palettes.hair[hair.gradient.color]||'#bd7656',[side*.31,-.39,-.015],[.13,.12,.16],gradient);
      }
    }
    // Gafas de los cosméticos o del aspecto original; montura con puente y patillas.
    const glasses=equipped.includes('gafas_harry')||equipped.includes('gafas_luna')||equipped.includes('gafas_tonks')||Number(look.eyes)===0||Number(look.eyes)===4;
    if(glasses){
      const frameColor=equipped.includes('gafas_luna')?0x7863bd:0x29242b,frame=mat(frameColor,.3,.45);
      [-.15,.15].forEach(x=>{
        const lens=add(head,new THREE.TorusGeometry(.092,.014,8,28),frame,[x,.035,.37]);
        if(Number(look.eyes)===4){const shade=add(head,new THREE.CircleGeometry(.078,24),mat('#352d45',.32),[x,.035,.365]);}
      });
      add(head,new THREE.CylinderGeometry(.012,.012,.075,10),frame,[0,.04,.374],[0,0,Math.PI/2]);
    }

    // Brazos con hombros, codos, antebrazos y manos. El derecho sujeta una varita luminosa.
    const armScale=.78+body.armThickness*.0044;
    const armLeft=new THREE.Group();armLeft.position.set(-.36-body.shoulders*.00045,.28,.015);armLeft.scale.set(armScale,armScale,armScale);armLeft.rotation.z=pose==='guardia'?-2.35:pose==='celebrando'?-2.65:-.43;root.add(armLeft);
    const handColor=layers.gloves?(layers.gloves==='guantes_oliver'?'#433a32':'#6b604e'):skin;
    capsule(armLeft,robeColor,.105,.26,[0,-.17,0]);orb(armLeft,houseAccent,[0,-.36,.005],[.10,.10,.105]);capsule(armLeft,robeColor,.085,.26,[0,-.53,0]);orb(armLeft,handColor,[0,-.73,.045],[.11,.12,.11]);
    const armRight=new THREE.Group();armRight.position.set(.36+body.shoulders*.00045,.28,.02);armRight.scale.set(armScale,armScale,armScale);armRight.rotation.z=pose==='guardia'?2.0:pose==='celebrando'?2.55:.55;root.add(armRight);
    capsule(armRight,robeColor,.105,.27,[0,-.17,0]);orb(armRight,houseAccent,[0,-.36,.005],[.10,.10,.105]);capsule(armRight,robeColor,.085,.26,[0,-.53,0]);
    const holdingHand=new THREE.Group();holdingHand.position.set(0,-.72,.065);armRight.add(holdingHand);
    orb(holdingHand,handColor,[0,0,0],[.12,.12,.105]);
    const heldWand=new THREE.Group();heldWand.position.set(.015,-.03,.035);heldWand.rotation.z=pose==='guardia'?-1.05:pose==='celebrando'?-1.0:-.72;holdingHand.add(heldWand);
    const heldWood=mat(deps.profileWoodColor(user.wand&&user.wand.wood),.4,.12);
    add(heldWand,new THREE.CylinderGeometry(.018,.033,.72,12),heldWood,[0,.34,0]);
    const heldTip=new THREE.Mesh(new THREE.SphereGeometry(.055,14,10),new THREE.MeshBasicMaterial({color:0xffed9a}));heldTip.position.set(0,.72,0);heldWand.add(heldTip);
    const heldGlow=new THREE.PointLight(0xffd978,1.8,1.8);heldGlow.position.set(0,.72,.03);heldWand.add(heldGlow);
    const animateMagic=time=>{const pulse=(Math.sin(time*3.1)+1)/2;heldGlow.intensity=1.2+pulse*1.7;heldTip.scale.setScalar(.86+pulse*.32);heldWand.rotation.y=Math.sin(time*1.15)*.045;};

    if(equipped.includes('mascara_navidad')){
      const maskShape=new THREE.Shape();maskShape.moveTo(-.29,.04);maskShape.quadraticCurveTo(-.16,.16,-.03,.04);maskShape.quadraticCurveTo(0,-.02,.03,.04);maskShape.quadraticCurveTo(.16,.16,.29,.04);maskShape.lineTo(.24,-.08);maskShape.quadraticCurveTo(0,-.14,-.24,-.08);maskShape.closePath();
      add(head,new THREE.ShapeGeometry(maskShape),mat('#76508d',.42,.25,{side:THREE.DoubleSide}),[0,.02,.335]);
    }
    if(equipped.includes('broche_draco')||gala||equipped.some(id=>id.startsWith('insignia_'))||equipped.includes('escudo_ernie')){
      const badgeColor=equipped.includes('broche_draco')?0x65e0c2:gala?0xf1d184:0xffd65c;
      const brooch=add(root,new THREE.OctahedronGeometry(.075,1),mat(badgeColor,.22,.7),[-.22,.12,.37]);
      const glint=new THREE.PointLight(badgeColor,.45,.7);glint.position.copy(brooch.position);root.add(glint);
    }
    if(equipped.includes('anillo_blaise'))orb(holdingHand,'#c7c7d2',[.06,-.015,.09],[.035,.025,.028],mat('#d8d9e6',.22,.82));
    if(equipped.includes('cinta_hannah')){
      add(head,new THREE.TorusGeometry(.12,.025,8,20),mat('#dfbd4b',.45,.15),[.27,.24,.04],[Math.PI/2,0,0]);
      orb(head,'#dfbd4b',[.27,.24,.08],[.035,.035,.025]);
    }
    if(equipped.includes('pluma_cho'))capsule(root,'#d7e7f3',.018,.24,[.25,.22,.39],[0,0,-.42]);
    if(equipped.includes('libro_hermione')){
      const book=add(root,new THREE.BoxGeometry(.17,.21,.055),mat('#604b72',.72),[-.29,-.02,.38],[0,0,-.25]);
      add(root,new THREE.BoxGeometry(.012,.18,.058),mat('#e8dfc6',.85),[-.29,-.02,.412],[0,0,-.25]);
    }
    const generationAtStart=generation;if(generationAtStart!==deps.getGeneration()){deps.viewport.disposeScene(renderer,scene);if(renderer.domElement.parentNode)renderer.domElement.remove();pendingRenderer=null;pendingScene=null;return false;}
    deps.viewport.activateViewport(THREE, container, renderer, root, scene, camera, animateMagic);pendingRenderer=null;pendingScene=null;return true;
  }catch(err){if(pendingRenderer){deps.viewport.disposeScene(pendingRenderer,pendingScene);if(pendingRenderer.domElement&&pendingRenderer.domElement.parentNode)pendingRenderer.domElement.remove();}console.warn('Visor 3D de personaje en modo 2D:',err.message);return false;}
}

  // Visor 3D de la varita (mismo pipeline de escena y viewport).
async function renderWand(container, wand, generation, deps) {
  let pendingRenderer=null,pendingScene=null;
  try{
    const THREE=await deps.viewport.loadThree();if(generation!==deps.getGeneration()||!container.isConnected)return false;
    const {renderer,scene,camera}=deps.viewport.createScene(THREE, container);pendingRenderer=renderer;pendingScene=scene;
    const root=new THREE.Group();scene.add(root);
    const wood=deps.profileWoodColor(wand&&wand.wood),material=new THREE.MeshStandardMaterial({color:wood,roughness:.38,metalness:.1});
    const wandScale=Math.max(.9,Math.min(1.2,(Number(wand&&wand.length)||30)/30));
    const wandProfile=[new THREE.Vector2(0,-1.24),new THREE.Vector2(.035,-1.21),new THREE.Vector2(.065,-1.15),new THREE.Vector2(.064,-.96),new THREE.Vector2(.088,-.86),new THREE.Vector2(.074,-.78),new THREE.Vector2(.055,-.7),new THREE.Vector2(.049,-.58),new THREE.Vector2(.039,-.36),new THREE.Vector2(.028,.46),new THREE.Vector2(.018,1.12),new THREE.Vector2(.009,1.46),new THREE.Vector2(0,1.5)];
    const shaft=new THREE.Mesh(new THREE.LatheGeometry(wandProfile,28),material);root.add(shaft);
    const gripTrim=new THREE.MeshStandardMaterial({color:'#c9a75b',roughness:.34,metalness:.62});
    [-1.08,-.78].forEach(y=>{const ring=new THREE.Mesh(new THREE.TorusGeometry(y<-.9?.066:.075,.008,8,24),gripTrim);ring.position.y=y;ring.rotation.x=Math.PI/2;root.add(ring);});
    const core=deps.wandCoreOf({wand}),particleColor=core==='dragon'?0xff7654:core==='unicornio'?0xf7f3dc:0x8fe7ff;
    const positions=[];for(let i=0;i<96;i++){const a=Math.random()*Math.PI*2,r=.08+Math.random()*.45;positions.push(Math.cos(a)*r,1.52+(Math.random()-.5)*.38,Math.sin(a)*r);}
    const particleGeometry=new THREE.BufferGeometry();particleGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    const particles=new THREE.Points(particleGeometry,new THREE.PointsMaterial({color:particleColor,size:.045,transparent:true,opacity:.86,depthWrite:false}));root.add(particles);
    const tip=new THREE.Mesh(new THREE.SphereGeometry(.045,16,12),new THREE.MeshBasicMaterial({color:particleColor}));tip.position.set(0,1.5,0);root.add(tip);
    const tipLight=new THREE.PointLight(particleColor,2.6,3);tipLight.position.set(0,1.55,0);root.add(tipLight);
    root.rotation.z=-.16;root.scale.y=wandScale;camera.position.set(0,0,6.4);camera.lookAt(0,0,0);
    const animateMagic=time=>{const pulse=(Math.sin(time*2.6)+1)/2;tipLight.intensity=1.7+pulse*1.8;tip.scale.setScalar(.82+pulse*.38);particles.position.y=Math.sin(time*1.1)*.035;particles.rotation.y=time*.12;particles.material.opacity=.52+pulse*.4;};
    if(generation!==deps.getGeneration()){deps.viewport.disposeScene(renderer,scene);if(renderer.domElement.parentNode)renderer.domElement.remove();pendingRenderer=null;pendingScene=null;return false;}
    deps.viewport.activateViewport(THREE, container, renderer, root, scene, camera, animateMagic);pendingRenderer=null;pendingScene=null;return true;
  }catch(err){if(pendingRenderer){deps.viewport.disposeScene(pendingRenderer,pendingScene);if(pendingRenderer.domElement&&pendingRenderer.domElement.parentNode)pendingRenderer.domElement.remove();}console.warn('Visor 3D de varita en modo 2D:',err.message);return false;}
}

  const api = Object.freeze({ render, renderWand });
  global.ElCastilloProceduralCharacter = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
