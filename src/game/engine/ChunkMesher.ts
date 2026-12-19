import * as THREE from 'three';
import { BLOCK_BY_ID } from '../registry';
import { CHUNK_HEIGHT, CHUNK_SIZE, chunkIndex } from '../worldgen';

// ---------------------------------------------------------------------------
// Face-culled chunk mesher with smooth baked corner Ambient Occlusion (AO)
// Produces separate opaque, cutout (leaves/plants/glass), and translucent (water)
// BufferGeometries sharing a single pixel-art texture atlas.
// ---------------------------------------------------------------------------

interface MeshBuilder {
  pos: number[];
  norm: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

function createBuilder(): MeshBuilder {
  return { pos: [], norm: [], uv: [], col: [], idx: [] };
}

function toGeometry(b: MeshBuilder): THREE.BufferGeometry | null {
  if (b.pos.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setIndex(b.idx);
  g.computeBoundingSphere();
  return g;
}

// Neighbor solid lookup for corner AO shading
function aoLevel(side1: number, side2: number, corner: number): number {
  if (side1 && side2) return 0.64;
  const occ = side1 + side2 + corner;
  if (occ === 2) return 0.76;
  if (occ === 1) return 0.88;
  return 1.0;
}

// 6 face definitions in CCW outward winding order
interface FaceDef {
  dir: [number, number, number];
  corners: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]];
  uvIdx: [[number, number], [number, number], [number, number], [number, number]];
  texKey: 'top' | 'bottom' | 'side';
  shade: number;
}

const FACES: FaceDef[] = [
  // +Y Top
  {
    dir: [0, 1, 0],
    corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
    uvIdx: [[0, 0], [1, 0], [1, 1], [0, 1]],
    texKey: 'top',
    shade: 1.0,
  },
  // -Y Bottom
  {
    dir: [0, -1, 0],
    corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    uvIdx: [[0, 0], [1, 0], [1, 1], [0, 1]],
    texKey: 'bottom',
    shade: 0.62,
  },
  // +X East
  {
    dir: [1, 0, 0],
    corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
    uvIdx: [[0, 0], [1, 0], [1, 1], [0, 1]],
    texKey: 'side',
    shade: 0.86,
  },
  // -X West
  {
    dir: [-1, 0, 0],
    corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
    uvIdx: [[0, 0], [1, 0], [1, 1], [0, 1]],
    texKey: 'side',
    shade: 0.82,
  },
  // +Z South
  {
    dir: [0, 0, 1],
    corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
    uvIdx: [[0, 0], [1, 0], [1, 1], [0, 1]],
    texKey: 'side',
    shade: 0.94,
  },
  // -Z North
  {
    dir: [0, 0, -1],
    corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
    uvIdx: [[0, 0], [1, 0], [1, 1], [0, 1]],
    texKey: 'side',
    shade: 0.84,
  },
];

function emitCuboid(b: MeshBuilder, x: number, y: number, z: number, minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, uv: [number, number, number, number]): void {
  const faces: [number[], number[]][] = [
    [[minX,minY,maxZ,maxX,minY,maxZ,maxX,maxY,maxZ,minX,maxY,maxZ],[0,0,1]],
    [[maxX,minY,minZ,minX,minY,minZ,minX,maxY,minZ,maxX,maxY,minZ],[0,0,-1]],
    [[maxX,minY,maxZ,maxX,minY,minZ,maxX,maxY,minZ,maxX,maxY,maxZ],[1,0,0]],
    [[minX,minY,minZ,minX,minY,maxZ,minX,maxY,maxZ,minX,maxY,minZ],[-1,0,0]],
    [[minX,maxY,maxZ,maxX,maxY,maxZ,maxX,maxY,minZ,minX,maxY,minZ],[0,1,0]],
    [[minX,minY,minZ,maxX,minY,minZ,maxX,minY,maxZ,minX,minY,maxZ],[0,-1,0]],
  ];
  const [u0,v0,u1,v1]=uv;
  for (const [coords,n] of faces) {
    const start=b.pos.length/3;
    for(let i=0;i<4;i++) { b.pos.push(x+coords[i*3],y+coords[i*3+1],z+coords[i*3+2]); b.norm.push(n[0],n[1],n[2]); }
    b.uv.push(u0,v0,u1,v0,u1,v1,u0,v1);
    for(let i=0;i<4;i++) b.col.push(0.92,0.92,0.92);
    b.idx.push(start,start+1,start+2,start,start+2,start+3);
  }
}
function emitSpecialShape(b: MeshBuilder, key: string, x: number, y: number, z: number, uv: [number,number,number,number]): boolean {
  if (key === 'nether_portal') {
    emitCuboid(b, x, y, z, 0.02, 0.02, 0.44, 0.98, 0.98, 0.56, uv);
    return true;
  }
  if (key === 'end_portal') {
    emitCuboid(b, x, y, z, 0.02, 0.01, 0.02, 0.98, 0.045, 0.98, uv);
    return true;
  }
  if (key === 'composter' || key === 'composter_ready' || /^composter_level_\\d$/.test(key)) {
    const level = key === 'composter_ready' ? 8 : Number(key.match(/\\d$/)?.[0] ?? 0);
    // Open-topped wooden bin, with visible contents rising as compost is added.
    emitCuboid(b, x, y, z, 0.08, 0, 0.08, 0.92, 0.12, 0.92, uv);
    emitCuboid(b, x, y, z, 0.08, 0.12, 0.08, 0.2, 0.95, 0.92, uv);
    emitCuboid(b, x, y, z, 0.8, 0.12, 0.08, 0.92, 0.95, 0.92, uv);
    emitCuboid(b, x, y, z, 0.2, 0.12, 0.08, 0.8, 0.95, 0.2, uv);
    emitCuboid(b, x, y, z, 0.2, 0.12, 0.8, 0.8, 0.95, 0.92, uv);
    if (level > 0) {
      const fillHeight = Math.min(0.82, 0.12 + level * 0.085);
      emitCuboid(b, x, y, z, 0.205, 0.12, 0.205, 0.795, fillHeight, 0.795, uv);
    }
    return true;
  }
  if (key === 'campfire' || key === 'soul_campfire') {
    // Low crossed log frame with a raised ember bed; leaves the top open for the flame texture.
    emitCuboid(b,x,y,z,0.12,0,0.36,0.88,0.16,0.64,uv);
    emitCuboid(b,x,y,z,0.36,0,0.12,0.64,0.16,0.88,uv);
    emitCuboid(b,x,y,z,0.25,0.14,0.25,0.75,0.31,0.75,uv);
    emitCuboid(b,x,y,z,0.39,0.31,0.39,0.61,0.4375,0.61,uv);
    return true;
  }
  if (key === 'redstone_wire') {
    emitCuboid(b, x, y, z, 0.0625, 0.002, 0.0625, 0.9375, 0.035, 0.9375, uv);
    return true;
  }
  if (key === 'lever' || key === 'lever_on') {
    emitCuboid(b, x, y, z, 0.25, 0, 0.25, 0.75, 0.125, 0.75, uv);
    emitCuboid(b, x, y, z, 0.4375, 0.125, 0.4375, 0.5625, 0.58, 0.5625, uv);
    emitCuboid(b, x, y, z, 0.3125, 0.55, 0.3125, 0.6875, 0.75, 0.6875, uv);
    return true;
  }
  // Thin floor-mounted blocks.
  if (key.endsWith('_pressure_plate')) {
    emitCuboid(b,x,y,z,0.0625,0,0.0625,0.9375,0.0625,0.9375,uv);
    return true;
  }
  if (key.endsWith('_carpet') || key === 'moss_carpet' || key === 'pale_moss_carpet') {
    emitCuboid(b,x,y,z,0,0,0,1,0.0625,1,uv);
    return true;
  }
  if (key === 'snow') {
    emitCuboid(b,x,y,z,0,0,0,1,0.125,1,uv);
    return true;
  }
  if (key.endsWith('_button')) {
    emitCuboid(b,x,y,z,0.375,0.375,0,0.625,0.625,0.125,uv);
    return true;
  }
  if (key === 'iron_chain' || key.endsWith('_copper_chain')) {
    emitCuboid(b,x,y,z,0.4375,0,0.4375,0.5625,1,0.5625,uv);
    return true;
  }
  if (key === 'ladder' || key.endsWith('_ladder')) {
    emitCuboid(b,x,y,z,0.0625,0,0,0.9375,1,0.0625,uv);
    return true;
  }
  if (key === 'rail' || key === 'powered_rail' || key === 'detector_rail' || key === 'activator_rail') {
    emitCuboid(b,x,y,z,0,0,0,1,0.045,1,uv);
    emitCuboid(b,x,y,z,0,0.045,0.18,1,0.09,0.26,uv);
    emitCuboid(b,x,y,z,0,0.045,0.74,1,0.09,0.82,uv);
    return true;
  }
  if (key === 'glass_pane' || key.endsWith('_stained_glass_pane') || key === 'iron_bars' || key.endsWith('_copper_bars')) {
    emitCuboid(b,x,y,z,0,0,0.46875,1,1,0.53125,uv);
    emitCuboid(b,x,y,z,0.46875,0,0,0.53125,1,1,uv);
    return true;
  }
  if (key === 'scaffolding') {
    emitCuboid(b,x,y,z,0.08,0,0.08,0.22,1,0.22,uv);
    emitCuboid(b,x,y,z,0.78,0,0.08,0.92,1,0.22,uv);
    emitCuboid(b,x,y,z,0.08,0,0.78,0.22,1,0.92,uv);
    emitCuboid(b,x,y,z,0.78,0,0.78,0.92,1,0.92,uv);
    emitCuboid(b,x,y,z,0.08,0.88,0.08,0.92,1,0.92,uv);
    return true;
  }
  if (key === 'pointed_dripstone') {
    emitCuboid(b,x,y,z,0.22,0,0.22,0.78,0.28,0.78,uv);
    emitCuboid(b,x,y,z,0.31,0.28,0.31,0.69,0.54,0.69,uv);
    emitCuboid(b,x,y,z,0.40,0.54,0.40,0.60,0.78,0.60,uv);
    emitCuboid(b,x,y,z,0.47,0.78,0.47,0.53,1,0.53,uv);
    return true;
  }
  if (key.endsWith('_door_open')) { emitCuboid(b,x,y,z,0.4375,0,0,0.5625,1,1,uv); return true; }
  if (key.endsWith('_trapdoor_open')) { emitCuboid(b,x,y,z,0,0,0.40625,1,1,0.59375,uv); return true; }
  if (key.endsWith('_fence_gate_open')) {
    emitCuboid(b,x,y,z,0.4375,0.375,0,0.5625,0.5,1,uv);
    emitCuboid(b,x,y,z,0.4375,0.875,0,0.5625,1,1,uv);
    emitCuboid(b,x,y,z,0.375,0,0.375,0.625,1.5,0.625,uv);
    return true;
  }
  if (key.endsWith('_stairs') || key === 'stone_stairs') {
    emitCuboid(b,x,y,z,0,0,0,1,0.5,1,uv); emitCuboid(b,x,y,z,0,0.5,0.5,1,1,1,uv); return true;
  }
  if (key.endsWith('_fence') && !key.endsWith('_fence_gate')) {
    emitCuboid(b,x,y,z,0.375,0,0.375,0.625,1.5,0.625,uv);
    emitCuboid(b,x,y,z,0.4375,0.375,0,0.5625,0.5,1,uv);
    emitCuboid(b,x,y,z,0.4375,0.875,0,0.5625,1,1,uv);
    emitCuboid(b,x,y,z,0,0.375,0.4375,1,0.5,0.5625,uv);
    emitCuboid(b,x,y,z,0,0.875,0.4375,1,1,0.5625,uv); return true;
  }
  if (key.endsWith('_fence_gate')) {
    emitCuboid(b,x,y,z,0,0.375,0.4375,1,0.5,0.5625,uv);
    emitCuboid(b,x,y,z,0,0.875,0.4375,1,1,0.5625,uv);
    emitCuboid(b,x,y,z,0.0625,0.375,0.4375,0.1875,1,0.5625,uv);
    emitCuboid(b,x,y,z,0.8125,0.375,0.4375,0.9375,1,0.5625,uv); return true;
  }
  if (key.endsWith('_wall')) {
    emitCuboid(b,x,y,z,0.25,0,0.25,0.75,1.5,0.75,uv);
    emitCuboid(b,x,y,z,0,0.375,0.375,1,1.125,0.625,uv);
    emitCuboid(b,x,y,z,0.375,0.375,0,0.625,1.125,1,uv); return true;
  }
  if (key.endsWith('_door')) { emitCuboid(b,x,y,z,0,0,0.4375,1,1,0.5625,uv); return true; }
  if (key.endsWith('_trapdoor')) { emitCuboid(b,x,y,z,0,0,0,1,0.1875,1,uv); return true; }
  return false;
}

/** Height of a simple half-block shape. Stair geometry is handled separately. */
export function getBlockRenderHeight(blockKey: string): number {
  if (blockKey.endsWith('_slab') || blockKey === 'stone_slab' || blockKey === 'smooth_stone_slab') return 0.5;
  return 1;
}

/** Approximate collision height for common partial blocks. Zero means non-blocking. */
export function getBlockCollisionHeight(blockKey: string): number {
  if (blockKey === 'campfire' || blockKey === 'soul_campfire') return 0.4375;
  if (blockKey === 'ladder' || blockKey.endsWith('_ladder')) return 0;
  if (blockKey.endsWith('_slab') || blockKey === 'stone_slab' || blockKey === 'smooth_stone_slab') return 0.5;
  if (blockKey.endsWith('_pressure_plate') || blockKey.endsWith('_carpet') || blockKey === 'moss_carpet' || blockKey === 'pale_moss_carpet') return 0.0625;
  if (blockKey === 'snow') return 0.125;
  if (keyIsRail(blockKey)) return 0.09;
  if (blockKey.endsWith('_button')) return 0.125;
  if (blockKey === 'iron_chain' || blockKey.endsWith('_copper_chain')) return 0.125;
  if (blockKey.endsWith('_fence') || blockKey.endsWith('_fence_gate') || blockKey.endsWith('_wall')) return 1.5;
  return 1;
}

function keyIsRail(key: string): boolean {
  return key === 'rail' || key === 'powered_rail' || key === 'detector_rail' || key === 'activator_rail';
}

export interface ChunkGeometries {
  opaque: THREE.BufferGeometry | null;
  cutout: THREE.BufferGeometry | null;
  water: THREE.BufferGeometry | null;
  lava: THREE.BufferGeometry | null;
}

export function buildChunkGeometry(
  cx: number,
  cz: number,
  blocks: Uint16Array,
  uvMap: Record<string, [number, number, number, number]>,
  getWorldBlock: (wx: number, wy: number, wz: number) => number
): ChunkGeometries {
  const opaque = createBuilder();
  const cutout = createBuilder();
  const water = createBuilder();
  const lava = createBuilder();

  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;

  const isOpaqueOccluder = (wx: number, wy: number, wz: number): number => {
    const id = getWorldBlock(wx, wy, wz);
    if (id === 0) return 0;
    const def = BLOCK_BY_ID[id];
    return def && !def.transparent && def.solid ? 1 : 0;
  };

  for (let y = 0; y < CHUNK_HEIGHT; y++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const id = blocks[chunkIndex(lx, y, lz)];
        if (id === 0) continue;
        const def = BLOCK_BY_ID[id];
        if (!def) continue;

        const wx = baseX + lx;
        const wz = baseZ + lz;

        // Cross-quad vegetation / torch / lantern
        if (def.cross) {
          const uv = uvMap[def.textures.side] || uvMap['tall_grass'];
          const [u0, v0, u1, v1] = uv;
          const b = cutout;
          const cropStage = /^(?:wheat_crop|carrots|potatoes|beetroots)_stage_(\d)$/.exec(def.key);
           const hOff = cropStage ? 0.18 + Number(cropStage[1]) * 0.18 : def.key === 'wheat_crop' || ['carrots', 'potatoes', 'beetroots'].includes(def.key) ? 0.2 : def.key === 'lantern' ? 0.55 : def.key === 'torch' ? 0.75 : 0.92;
          const x0 = wx + 0.14, x1 = wx + 0.86, z0 = wz + 0.14, z1 = wz + 0.86;
          const emit = def.emissive ? 1.08 : 0.94;

          const pushQuad = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx2: number, cy2: number, cz2: number, dx: number, dy: number, dz: number) => {
            const vStart = b.pos.length / 3;
            b.pos.push(ax, ay, az, bx, by, bz, cx2, cy2, cz2, dx, dy, dz);
            b.norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
            b.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
            for (let i = 0; i < 4; i++) b.col.push(emit, emit, emit);
            b.idx.push(vStart, vStart + 1, vStart + 2, vStart, vStart + 2, vStart + 3);
          };

          pushQuad(x0, y, z0, x1, y, z1, x1, y + hOff, z1, x0, y + hOff, z0);
          pushQuad(x1, y, z0, x0, y, z1, x0, y + hOff, z1, x1, y + hOff, z0);
          continue;
        }

        const blockHeight = getBlockRenderHeight(def.key);
        const isWater = def.key === 'water' || def.key.startsWith('water_flow_');
        const isLava = def.key === 'lava' || def.key.startsWith('lava_flow_');
        const isFluid = isWater || isLava;
        const target = isWater ? water : isLava ? lava : def.cutout ? cutout : opaque;
        const shapeUv = uvMap[def.textures.side] || uvMap['stone'];
        if (emitSpecialShape(target, def.key, wx, y, wz, shapeUv)) continue;

        for (let fi = 0; fi < FACES.length; fi++) {
          const face = FACES[fi];
          const nx = wx + face.dir[0];
          const ny = y + face.dir[1];
          const nz = wz + face.dir[2];

          const nId = ny < 0 ? 5 : ny >= CHUNK_HEIGHT ? 0 : getWorldBlock(nx, ny, nz);
          if (nId !== 0) {
            const nDef = BLOCK_BY_ID[nId];
            if (isFluid) {
              const sameFluid = !!nDef?.liquid && ((isWater && (nDef.key === 'water' || nDef.key.startsWith('water_flow_'))) || (isLava && (nDef.key === 'lava' || nDef.key.startsWith('lava_flow_'))));
              if (sameFluid || (nDef && !nDef.transparent)) continue;
            } else if (def.cutout) {
              // Cull glass against glass; let leaves show depth slightly
              if (def.key === 'glass' && nId === id) continue;
              if (def.key === 'ice' && nId === id) continue;
              if (nDef && !nDef.transparent) continue;
            } else if (nDef && !nDef.transparent) {
              continue;
            }
          }

          const texName = def.textures[face.texKey];
          const uvRect = uvMap[texName] || uvMap['stone'];
          const [u0, v0, u1, v1] = uvRect;
          const vStart = target.pos.length / 3;
          const aos: number[] = [];

          for (let ci = 0; ci < 4; ci++) {
            const [cxOff, cyOff, czOff] = face.corners[ci];
            const py = isFluid && cyOff === 1 && nId === 0 && face.dir[1] === 1 ? y + (isWater ? 0.86 : 0.94) : y + cyOff * blockHeight;
            target.pos.push(wx + cxOff, py, wz + czOff);
            target.norm.push(face.dir[0], face.dir[1], face.dir[2]);

            const [ux, uy] = face.uvIdx[ci];
            target.uv.push(ux === 0 ? u0 : u1, uy === 0 ? v0 : v1);

            // Smooth corner ambient occlusion for opaque solid blocks
            let ao = 1.0;
            if (!isFluid && !def.emissive) {
              const sx = cxOff === 0 ? -1 : 1;
              const sy = cyOff === 0 ? -1 : 1;
              const sz = czOff === 0 ? -1 : 1;
              let s1 = 0, s2 = 0, c = 0;
              if (face.dir[1] !== 0) {
                s1 = isOpaqueOccluder(wx + sx, ny, wz);
                s2 = isOpaqueOccluder(wx, ny, wz + sz);
                c = isOpaqueOccluder(wx + sx, ny, wz + sz);
              } else if (face.dir[0] !== 0) {
                s1 = isOpaqueOccluder(nx, y + sy, wz);
                s2 = isOpaqueOccluder(nx, y, wz + sz);
                c = isOpaqueOccluder(nx, y + sy, wz + sz);
              } else {
                s1 = isOpaqueOccluder(wx + sx, y, nz);
                s2 = isOpaqueOccluder(wx, y + sy, nz);
                c = isOpaqueOccluder(wx + sx, y + sy, nz);
              }
              ao = aoLevel(s1, s2, c);
            }
            aos.push(ao);
            const lit = (def.emissive ? 1.06 : face.shade) * ao;
            target.col.push(lit, lit, lit);
          }

          // Flip quad diagonal when needed to eliminate AO interpolation artifacts
          if (aos[0] + aos[2] > aos[1] + aos[3]) {
            target.idx.push(vStart, vStart + 1, vStart + 2, vStart, vStart + 2, vStart + 3);
          } else {
            target.idx.push(vStart + 1, vStart + 2, vStart + 3, vStart + 1, vStart + 3, vStart);
          }
        }
      }
    }
  }

  return {
    opaque: toGeometry(opaque),
    cutout: toGeometry(cutout),
    water: toGeometry(water),
    lava: toGeometry(lava),
  };
}
