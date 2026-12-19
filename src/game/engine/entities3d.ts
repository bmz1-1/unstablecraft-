import * as THREE from 'three';
import { EntityData } from '../types';

// ---------------------------------------------------------------------------
// Composite 3-12 part articulated 3D voxel creatures, villagers & faction fighters
// All pivoted at bottom-center flush with groundHeight, with soft contact shadows.
// ---------------------------------------------------------------------------

export interface EntityRig {
  group: THREE.Group;
  head: THREE.Object3D;
  legFL?: THREE.Object3D;
  legFR?: THREE.Object3D;
  legBL?: THREE.Object3D;
  legBR?: THREE.Object3D;
  armL?: THREE.Object3D;
  armR?: THREE.Object3D;
  wingL?: THREE.Object3D;
  wingR?: THREE.Object3D;
  bodyMesh: THREE.Mesh;
  materials: THREE.MeshLambertMaterial[];
  labelSprite?: THREE.Sprite;
}

const shadowGeo = new THREE.CircleGeometry(0.45, 14);
shadowGeo.rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({
  color: 0x0a0d0f,
  transparent: true,
  opacity: 0.36,
  depthWrite: false,
});

function createNameplateSprite(text: string, colorHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 42;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(12, 16, 18, 0.58)';
  ctx.fillRect(16, 6, 224, 30);
  ctx.fillStyle = colorHex;
  ctx.fillRect(16, 33, 224, 3);
  ctx.font = 'bold 17px "JetBrains Mono", monospace';
  ctx.fillStyle = '#f6f4ef';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 22), 128, 20);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.32, 0.22, 1);
  return sprite;
}

function makeMat(hex: string, _roughness = 0.78, _metalness = 0.05): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color: hex });
}

export function createEntityRig(data: EntityData): EntityRig {
  const group = new THREE.Group();
  const materials: THREE.MeshLambertMaterial[] = [];
  const addM = (hex: string, r = 0.78, m = 0.05) => {
    const mat = makeMat(hex, r, m);
    materials.push(mat);
    return mat;
  };

  // Contact shadow disc
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.02;
  group.add(shadow);

  let bodyMesh: THREE.Mesh;
  let head: THREE.Object3D = new THREE.Object3D();
  let legFL: THREE.Object3D | undefined;
  let legFR: THREE.Object3D | undefined;
  let legBL: THREE.Object3D | undefined;
  let legBR: THREE.Object3D | undefined;
  let armL: THREE.Object3D | undefined;
  let armR: THREE.Object3D | undefined;
  let wingL: THREE.Object3D | undefined;
  let wingR: THREE.Object3D | undefined;

  if (data.kind === 'sheep' || data.kind === 'cow' || data.kind === 'pig' || data.kind === 'chicken') {
    const scaleY = data.kind === 'pig' ? 0.8 : data.kind === 'chicken' ? 0.48 : 1.0;
    const bodyMat = addM(data.color, 0.9, 0.0);
    const skinMat = addM(data.accentColor, 0.65, 0.05);
    const eyeMat = addM('#17171a', 0.3, 0.05);

    bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52 * scaleY, 0.98), bodyMat);
    bodyMesh.position.y = 0.66 * scaleY;
    bodyMesh.castShadow = true;
    group.add(bodyMesh);

    head = new THREE.Group();
    head.position.set(0, 0.86 * scaleY, 0.58);
    const headBox = new THREE.Mesh(new THREE.BoxGeometry(data.kind === 'chicken' ? 0.22 : 0.42, data.kind === 'chicken' ? 0.22 : 0.4, data.kind === 'chicken' ? 0.22 : 0.44), skinMat);
    headBox.castShadow = true;
    head.add(headBox);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(data.kind === 'chicken' ? 0.12 : 0.24, data.kind === 'chicken' ? 0.08 : 0.16, data.kind === 'chicken' ? 0.12 : 0.14), addM(data.kind === 'pig' ? '#d98f92' : data.kind === 'chicken' ? '#d6a52d' : '#c9c2b8', 0.7));
    snout.position.set(0, -0.06, data.kind === 'chicken' ? 0.13 : 0.25);
    head.add(snout);

    for (const sx of [-0.11, 0.11]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.04), eyeMat);
      eye.position.set(sx, 0.06, data.kind === 'chicken' ? 0.105 : 0.22);
      head.add(eye);
    }
    group.add(head);

    const legGeo = new THREE.BoxGeometry(data.kind === 'chicken' ? 0.07 : 0.18, (data.kind === 'chicken' ? 0.22 : 0.44) * scaleY, data.kind === 'chicken' ? 0.07 : 0.18);
    const mkLeg = (x: number, z: number) => {
      const p = new THREE.Group();
      p.position.set(x, (data.kind === 'chicken' ? 0.22 : 0.44) * scaleY, z);
      const m = new THREE.Mesh(legGeo, skinMat);
      m.position.y = (data.kind === 'chicken' ? -0.11 : -0.22) * scaleY;
      p.add(m);
      group.add(p);
      return p;
    };
    legFL = mkLeg(-0.22, 0.3);
    legFR = mkLeg(0.22, 0.3);
    legBL = mkLeg(-0.22, -0.3);
    legBR = mkLeg(0.22, -0.3);
  } else if (data.kind === 'carp') {
    const bodyMat = addM('#568ba3', 0.38, 0.22);
    bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.65), bodyMat);
    bodyMesh.position.y = 0.35;
    group.add(bodyMesh);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.28), addM('#8cb7c9', 0.5));
    tail.position.set(0, 0.35, -0.44);
    group.add(tail);
    head = bodyMesh;
  } else if (data.kind === 'hawk') {
    const bodyMat = addM('#6e4e34', 0.78);
    bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.68), bodyMat);
    bodyMesh.position.y = 0.5;
    group.add(bodyMesh);
    const wMat = addM('#4f3724', 0.85);
    wingL = new THREE.Group();
    wingL.position.set(-0.16, 0.56, 0);
    const wMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.38), wMat);
    wMeshL.position.x = -0.37;
    wingL.add(wMeshL);
    group.add(wingL);

    wingR = new THREE.Group();
    wingR.position.set(0.16, 0.56, 0);
    const wMeshR = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.38), wMat);
    wMeshR.position.x = 0.37;
    wingR.add(wMeshR);
    group.add(wingR);

    const beak = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.2), addM('#d9a438', 0.55));
    beak.position.set(0, 0.52, 0.42);
    group.add(beak);
    head = beak;
  } else if (data.kind === 'cinder') {
    // Tall four-footed fuse stalker
    const bodyMat = addM('#4a6e42', 0.85);
    bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.92, 0.32), bodyMat);
    bodyMesh.position.y = 0.86;
    bodyMesh.castShadow = true;
    group.add(bodyMesh);

    head = new THREE.Group();
    head.position.set(0, 1.54, 0);
    const hMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), addM('#56824d', 0.82));
    head.add(hMesh);
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.04), addM('#171c16', 0.4));
    face.position.set(0, 0.05, 0.23);
    head.add(face);
    group.add(head);

    const legGeo = new THREE.BoxGeometry(0.2, 0.42, 0.2);
    const mk = (x: number, z: number) => {
      const p = new THREE.Group();
      p.position.set(x, 0.42, z);
      const m = new THREE.Mesh(legGeo, bodyMat);
      m.position.y = -0.21;
      p.add(m);
      group.add(p);
      return p;
    };
    legFL = mk(-0.14, 0.16);
    legFR = mk(0.14, 0.16);
    legBL = mk(-0.14, -0.16);
    legBR = mk(0.14, -0.16);
  } else {
    // Humanoid / NPC / Villager / Stalker / Archer / Sentinel / Faction Fighter
    const isSentinel = data.kind === 'sentinel';
    const scale = isSentinel ? 1.28 : 1.0;
    const torsoMat = addM(data.color, data.kind === 'fighter' ? 0.45 : 0.78, data.kind === 'fighter' || isSentinel ? 0.32 : 0.04);
    const accentMat = addM(data.accentColor, 0.55, 0.22);
    const skinHex =
      data.kind === 'stalker' ? '#51734d' : data.kind === 'archer' ? '#d1cfc5' : '#d6aa84';
    const skinMat = addM(skinHex, 0.72, 0.02);

    bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.52 * scale, 0.72 * scale, 0.28 * scale), torsoMat);
    bodyMesh.position.y = 1.08 * scale;
    bodyMesh.castShadow = true;
    group.add(bodyMesh);

    // Shoulder pauldron accent for fighters & sentinels
    if (data.kind === 'fighter' || isSentinel) {
      const pauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.26 * scale, 0.22 * scale, 0.32 * scale), accentMat);
      pauldronL.position.set(-0.37 * scale, 1.36 * scale, 0);
      group.add(pauldronL);
      const pauldronR = new THREE.Mesh(new THREE.BoxGeometry(0.26 * scale, 0.22 * scale, 0.32 * scale), accentMat);
      pauldronR.position.set(0.37 * scale, 1.36 * scale, 0);
      group.add(pauldronR);
    }

    head = new THREE.Group();
    head.position.set(0, 1.66 * scale, 0);
    const hBox = new THREE.Mesh(new THREE.BoxGeometry(0.46 * scale, 0.46 * scale, 0.46 * scale), skinMat);
    hBox.castShadow = true;
    head.add(hBox);

    // Hair / helm crest
    const helm = new THREE.Mesh(
      new THREE.BoxGeometry(0.5 * scale, 0.16 * scale, 0.5 * scale),
      data.kind === 'fighter' ? accentMat : addM('#382b22', 0.85)
    );
    helm.position.y = 0.19 * scale;
    head.add(helm);

    // Eyes
    const eyeMat = addM(data.kind === 'stalker' || data.kind === 'archer' ? '#d9534f' : '#18191c', 0.3);
    for (const sx of [-0.11 * scale, 0.11 * scale]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.08 * scale, 0.06 * scale, 0.04), eyeMat);
      eye.position.set(sx, 0.0, 0.23 * scale);
      head.add(eye);
    }
    group.add(head);

    // Arms
    const armGeo = new THREE.BoxGeometry(0.21 * scale, 0.68 * scale, 0.21 * scale);
    armL = new THREE.Group();
    armL.position.set(-0.37 * scale, 1.36 * scale, 0);
    const amL = new THREE.Mesh(armGeo, data.kind === 'villager' ? torsoMat : skinMat);
    amL.position.y = -0.28 * scale;
    armL.add(amL);
    group.add(armL);

    armR = new THREE.Group();
    armR.position.set(0.37 * scale, 1.36 * scale, 0);
    const amR = new THREE.Mesh(armGeo, data.kind === 'villager' ? torsoMat : skinMat);
    amR.position.y = -0.28 * scale;
    armR.add(amR);

    // Weapon in right hand for combatants
    if (data.kind === 'fighter' || data.kind === 'stalker' || data.kind === 'archer') {
      const bladeMat = addM(data.kind === 'archer' ? '#7d5a38' : data.weapon?.includes('diamond') ? '#58c9d1' : '#b8c0c4', 0.25, 0.72);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.68, 0.11), bladeMat);
      blade.position.set(0, -0.52, 0.28);
      blade.rotation.x = Math.PI * 0.25;
      armR.add(blade);
    }
    group.add(armR);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.23 * scale, 0.7 * scale, 0.23 * scale);
    const legMat = addM(data.kind === 'fighter' ? '#24292e' : '#3a4654', 0.8);
    legFL = new THREE.Group();
    legFL.position.set(-0.14 * scale, 0.7 * scale, 0);
    const lmL = new THREE.Mesh(legGeo, legMat);
    lmL.position.y = -0.35 * scale;
    legFL.add(lmL);
    group.add(legFL);

    legFR = new THREE.Group();
    legFR.position.set(0.14 * scale, 0.7 * scale, 0);
    const lmR = new THREE.Mesh(legGeo, legMat);
    lmR.position.y = -0.35 * scale;
    legFR.add(lmR);
    group.add(legFR);
  }

  let labelSprite: THREE.Sprite | undefined;
  if (data.kind === 'fighter' || data.kind === 'villager') {
    const tag = data.isAi && data.kind === 'fighter' ? `[AI] ${data.name}` : data.name;
    labelSprite = createNameplateSprite(tag, data.accentColor);
    labelSprite.position.y = data.kind === 'fighter' ? 2.38 : 2.25;
    group.add(labelSprite);
  }

  return { group, head, legFL, legFR, legBL, legBR, armL, armR, wingL, wingR, bodyMesh, materials, labelSprite };
}
