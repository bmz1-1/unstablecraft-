// ---------------------------------------------------------------------------
// Pure voxel physics, AABB collision resolution, and DDA raycasting
// ---------------------------------------------------------------------------

export const PLAYER_HALF_W = 0.31;
export const PLAYER_HEIGHT = 1.78;
export const PLAYER_EYE_HEIGHT = 1.58;
export const GRAVITY = 26.5;
export const JUMP_VELOCITY = 9.0;
export const WALK_SPEED = 4.9;
export const SPRINT_SPEED = 7.4;
export const FLY_SPEED = 11.5;

export interface VoxelHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  distance: number;
  blockId: number;
}

export type SolidQuery = (x: number, y: number, z: number) => boolean;
export type CollisionHeightQuery = (x: number, y: number, z: number) => number;
export type BlockQuery = (x: number, y: number, z: number) => number;

export function aabbCollidesWorld(
  x: number,
  y: number,
  z: number,
  isSolid: SolidQuery,
  halfW = PLAYER_HALF_W,
  height = PLAYER_HEIGHT,
  getCollisionHeight?: CollisionHeightQuery
): boolean {
  const minX = Math.floor(x - halfW);
  const maxX = Math.floor(x + halfW);
  const minZ = Math.floor(z - halfW);
  const maxZ = Math.floor(z + halfW);
  const top = y + height;

  // Keep the original full-cube lookup for callers without shape metadata.
  const minY = getCollisionHeight ? Math.floor(y) - 1 : Math.floor(y);
  const maxY = getCollisionHeight ? Math.floor(top) : Math.floor(top - 0.001);

  for (let by = minY; by <= maxY; by++) {
    for (let bz = minZ; bz <= maxZ; bz++) {
      for (let bx = minX; bx <= maxX; bx++) {
        if (!isSolid(bx, by, bz)) continue;
        if (!getCollisionHeight) return true;
        const blockHeight = getCollisionHeight(bx, by, bz);
        if (blockHeight <= 0) continue;
        const blockTop = by + blockHeight;
        if (y < blockTop - 0.0001 && top > by + 0.0001) return true;
      }
    }
  }
  return false;
}

function findSupportSurface(
  x: number,
  previousY: number,
  nextY: number,
  z: number,
  isSolid: SolidQuery,
  getCollisionHeight: CollisionHeightQuery,
  halfW: number
): number | null {
  const minX = Math.floor(x - halfW);
  const maxX = Math.floor(x + halfW);
  const minZ = Math.floor(z - halfW);
  const maxZ = Math.floor(z + halfW);
  const minY = Math.floor(nextY) - 1;
  const maxY = Math.floor(previousY + 0.0001);
  let support: number | null = null;

  for (let by = minY; by <= maxY; by++) {
    for (let bz = minZ; bz <= maxZ; bz++) {
      for (let bx = minX; bx <= maxX; bx++) {
        if (!isSolid(bx, by, bz)) continue;
        const blockHeight = getCollisionHeight(bx, by, bz);
        if (blockHeight <= 0) continue;
        const surface = by + blockHeight;
        if (surface <= previousY + 0.0001 && surface > nextY - 0.0001) {
          support = support === null ? surface : Math.max(support, surface);
        }
      }
    }
  }
  return support;
}

export interface PhysicsBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  onGround: boolean;
}

export function stepBodyWithCollisions(
  body: PhysicsBody,
  dt: number,
  isSolid: SolidQuery,
  gravityEnabled = true,
  halfW = PLAYER_HALF_W,
  height = PLAYER_HEIGHT,
  getCollisionHeight?: CollisionHeightQuery
): { landedSpeed: number } {
  const prevVy = body.vy;
  if (gravityEnabled) {
    body.vy -= GRAVITY * dt;
    if (body.vy < -42) body.vy = -42;
  }

  // Axis-separated sweep prevents tunneling and corner snagging
  const nextX = body.x + body.vx * dt;
  if (!aabbCollidesWorld(nextX, body.y, body.z, isSolid, halfW, height, getCollisionHeight)) {
    body.x = nextX;
  } else {
    body.vx = 0;
  }

  const nextZ = body.z + body.vz * dt;
  if (!aabbCollidesWorld(body.x, body.y, nextZ, isSolid, halfW, height, getCollisionHeight)) {
    body.z = nextZ;
  } else {
    body.vz = 0;
  }

  const nextY = body.y + body.vy * dt;
  let landedSpeed = 0;
  if (!aabbCollidesWorld(body.x, nextY, body.z, isSolid, halfW, height, getCollisionHeight)) {
    body.y = nextY;
    body.onGround = false;
  } else {
    if (body.vy < 0) {
      if (!body.onGround && prevVy < -6) landedSpeed = Math.abs(prevVy);
      const support = getCollisionHeight
        ? findSupportSurface(body.x, body.y, nextY, body.z, isSolid, getCollisionHeight, halfW)
        : null;
      body.y = support !== null ? support + 0.0001 : Math.floor(nextY) + 1.0001;
      // Nudge clear if an overlapping block still occupies the body volume.
      if (aabbCollidesWorld(body.x, body.y, body.z, isSolid, halfW, height, getCollisionHeight)) {
        body.y = Math.ceil(body.y);
      }
      body.onGround = true;
    } else if (body.vy > 0) {
      body.y = Math.floor(nextY + height) - height - 0.001;
    }
    body.vy = 0;
  }

  return { landedSpeed };
}

/**
 * Fast Amanatides & Woo 3D DDA voxel raycast.
 */
export function raycastVoxels(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  getBlock: BlockQuery,
  isTargetable: (blockId: number) => boolean
): VoxelHit | null {
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return null;
  dx /= len;
  dy /= len;
  dz /= len;

  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);

  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;

  const tDeltaX = dx === 0 ? Infinity : Math.abs(1 / dx);
  const tDeltaY = dy === 0 ? Infinity : Math.abs(1 / dy);
  const tDeltaZ = dz === 0 ? Infinity : Math.abs(1 / dz);

  let tMaxX = dx > 0 ? (x + 1 - ox) * tDeltaX : (ox - x) * tDeltaX;
  let tMaxY = dy > 0 ? (y + 1 - oy) * tDeltaY : (oy - y) * tDeltaY;
  let tMaxZ = dz > 0 ? (z + 1 - oz) * tDeltaZ : (oz - z) * tDeltaZ;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let dist = 0;

  while (dist <= maxDist) {
    const id = getBlock(x, y, z);
    if (isTargetable(id)) {
      return { x, y, z, nx, ny, nz, distance: dist, blockId: id };
    }

    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        dist = tMaxX;
        tMaxX += tDeltaX;
        x += stepX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else {
        dist = tMaxZ;
        tMaxZ += tDeltaZ;
        z += stepZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    } else {
      if (tMaxY < tMaxZ) {
        dist = tMaxY;
        tMaxY += tDeltaY;
        y += stepY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        dist = tMaxZ;
        tMaxZ += tDeltaZ;
        z += stepZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
    }
  }

  return null;
}
