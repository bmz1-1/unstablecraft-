export interface RedstoneCell {
  x: number;
  y: number;
  z: number;
  key: string;
  activeSource?: boolean;
}

export interface RedstoneNetworkResult {
  /** Remaining signal strength at each redstone wire cell (15 down to 1). */
  wirePower: Map<string, number>;
  /** Positions of lamps and openable building blocks receiving a signal. */
  poweredDevices: Set<string>;
}

const DIRECTIONS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export function redstonePositionKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

function isSource(cell: RedstoneCell): boolean {
  return cell.activeSource === true ||
    cell.key === 'lever_on' ||
    cell.key === 'redstone_block' ||
    cell.key === 'redstone_torch' ||
    cell.key === 'redstone_wall_torch';
}

function isPoweredDevice(key: string): boolean {
  const baseKey = key.endsWith('_open') ? key.slice(0, -5) : key;
  return baseKey === 'redstone_lamp' ||
    baseKey.endsWith('_door') ||
    baseKey.endsWith('_trapdoor') ||
    baseKey.endsWith('_fence_gate');
}

/**
 * Propagates signal over connected wire cells. Power starts at 15 and loses
 * one level per wire. Only lamps and ordinary openable building blocks are
 * outputs; explosive and combat blocks are deliberately not signal targets.
 */
export function calculateRedstoneNetwork(cells: readonly RedstoneCell[]): RedstoneNetworkResult {
  const wirePositions = new Set<string>();
  const sourcePositions = new Set<string>();
  const wirePower = new Map<string, number>();
  const byPosition = new Map<string, RedstoneCell>();

  for (const cell of cells) {
    const position = redstonePositionKey(cell.x, cell.y, cell.z);
    byPosition.set(position, cell);
    if (cell.key === 'redstone_wire') wirePositions.add(position);
    if (isSource(cell)) sourcePositions.add(position);
  }

  const queue: Array<{ x: number; y: number; z: number; power: number }> = [];
  for (const source of cells) {
    if (!isSource(source)) continue;
    for (const [dx, dy, dz] of DIRECTIONS) {
      const x = source.x + dx;
      const y = source.y + dy;
      const z = source.z + dz;
      const position = redstonePositionKey(x, y, z);
      if (!wirePositions.has(position) || (wirePower.get(position) ?? 0) >= 15) continue;
      wirePower.set(position, 15);
      queue.push({ x, y, z, power: 15 });
    }
  }

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const nextPower = current.power - 1;
    if (nextPower <= 0) continue;
    for (const [dx, dy, dz] of DIRECTIONS) {
      const x = current.x + dx;
      const y = current.y + dy;
      const z = current.z + dz;
      const position = redstonePositionKey(x, y, z);
      if (!wirePositions.has(position) || (wirePower.get(position) ?? 0) >= nextPower) continue;
      wirePower.set(position, nextPower);
      queue.push({ x, y, z, power: nextPower });
    }
  }

  const poweredDevices = new Set<string>();
  for (const cell of cells) {
    if (!isPoweredDevice(cell.key)) continue;
    for (const [dx, dy, dz] of DIRECTIONS) {
      const neighbor = redstonePositionKey(cell.x + dx, cell.y + dy, cell.z + dz);
      if (sourcePositions.has(neighbor) || (wirePower.get(neighbor) ?? 0) > 0) {
        poweredDevices.add(redstonePositionKey(cell.x, cell.y, cell.z));
        break;
      }
    }
  }

  return { wirePower, poweredDevices };
}
