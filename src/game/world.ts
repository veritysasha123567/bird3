/** World layout and queries. Y up, right-handed, metres. Pure and deterministic. */
export const WORLD_RADIUS = 400;
export const CEILING = 190;
export const WATER_LEVEL = 0;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = (t: number) => t * t * (3 - 2 * t);
export const smoothstep = (a: number, b: number, v: number) => smooth(Math.min(1, Math.max(0, (v - a) / (b - a))));
function noise(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(x - ix), fz = smooth(z - iz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

export const LAKE = { x: 0, z: 10, r: 85 };
export const CANYON_X = 220;

export function terrainHeight(x: number, z: number): number {
  let h = 4 + noise(x / 70, z / 70) * 16 + noise(x / 22, z / 22) * 4;
  const lake = 1 - smoothstep(LAKE.r * 0.7, LAKE.r * 1.25, Math.hypot(x - LAKE.x, z - LAKE.z));
  h += (-9 - h) * lake;
  if (z > 60) {
    const river = 1 - smoothstep(8, 26, Math.abs(x - 34 * Math.sin((z - 60) / 55)));
    h += (-5 - h) * river * smoothstep(60, 90, z);
  }
  const dc = Math.abs(x - CANYON_X - 18 * Math.sin(z / 60));
  const along = 1 - smoothstep(170, 260, Math.abs(z));
  const wall = smoothstep(18, 30, dc) * (1 - smoothstep(55, 90, dc));
  h += wall * along * (38 + Math.floor(noise(x / 30, z / 30) * 4) * 7);
  h += (1 - smoothstep(14, 26, dc)) * along * (2 - h);
  const edge = Math.hypot(x, z) - 350;
  if (edge > 0) h += edge * 0.75 + noise(x / 35, z / 35) * edge * 0.4;
  return h;
}

export type Zone = 'forest' | 'canyon' | 'lake' | 'sunset' | 'meadow' | 'grove';
export const ZONE_NAMES: Record<Zone, string> = {
  forest: 'Шепчущий лес', canyon: 'Медный каньон', lake: 'Зеркальное озеро', sunset: 'Закатные холмы', meadow: 'Цветущий луг', grove: 'Роща светлячков',
};
export function zoneAt(x: number, z: number): Zone {
  if (Math.hypot(x + 90, z - 195) < 75) return 'grove';
  if (x > 160) return 'canyon';
  if (x < -150) return 'sunset';
  if (z < -100) return 'forest';
  if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r * 1.3) return 'lake';
  return 'meadow';
}

export interface Island { x: number; y: number; z: number; r: number }
export const ISLANDS: Island[] = [
  { x: -55, y: 48, z: -40, r: 17 }, { x: 70, y: 66, z: -95, r: 14 }, { x: -20, y: 92, z: -170, r: 20 },
  { x: 95, y: 52, z: 80, r: 12 }, { x: -190, y: 70, z: 40, r: 18 }, { x: 40, y: 115, z: 20, r: 11 },
  { x: -120, y: 60, z: 170, r: 14 },
];

export type TreeKind = 'pine' | 'oak';
export interface Tree { x: number; y: number; z: number; s: number; kind: TreeKind; autumn: boolean }
export interface Rock { x: number; y: number; z: number; r: number }
export interface House { x: number; y: number; z: number; rot: number }
export interface Perch { x: number; y: number; z: number }

const clearSpawn = (x: number, z: number) => Math.hypot(x, z - 150) > 22;

export const HOUSES: House[] = [
  [-45, 118], [-68, 132], [-38, 147], [58, 140], [-215, -30], [-236, -8], [110, -30],
].map(([x, z], i) => ({ x, z, y: terrainHeight(x, z), rot: i * 1.3 }));

function buildTrees(): Tree[] {
  const rand = rng(7);
  const out: Tree[] = [];
  while (out.length < 1100) {
    const x = (rand() - 0.5) * 760, z = (rand() - 0.5) * 760;
    const y = terrainHeight(x, z), zone = zoneAt(x, z);
    const density = zone === 'forest' ? 1 : zone === 'sunset' ? 0.45 : zone === 'canyon' ? 0.08 : 0.2;
    if (rand() > density || y < 1.5 || y > 38 || !clearSpawn(x, z)) continue;
    if (HOUSES.some((h) => Math.hypot(h.x - x, h.z - z) < 9)) continue;
    out.push({ x, y, z, s: 0.7 + rand() * 0.8, kind: zone === 'forest' || rand() > 0.55 ? 'pine' : 'oak', autumn: zone === 'sunset' });
  }
  for (const [i, is] of ISLANDS.entries()) {
    for (let k = 0; k < 4; k++) {
      const a = i + k * 1.7 + rand(), d = is.r * (0.45 + rand() * 0.35);
      out.push({ x: is.x + Math.cos(a) * d, y: is.y, z: is.z + Math.sin(a) * d, s: 0.55 + rand() * 0.4, kind: k % 2 ? 'oak' : 'pine', autumn: is.x < -150 });
    }
  }
  return out;
}
export const TREES = buildTrees();

export const ROCKS: Rock[] = (() => {
  const rand = rng(19);
  const out: Rock[] = [];
  while (out.length < 130) {
    const x = (rand() - 0.5) * 720, z = (rand() - 0.5) * 720;
    if (!clearSpawn(x, z) || (zoneAt(x, z) !== 'canyon' && rand() > 0.35)) continue;
    const r = 1.2 + rand() * 4;
    out.push({ x, z, r, y: terrainHeight(x, z) });
  }
  return out;
})();

/** Perch y is where the bird's centre rests. */
export const PERCHES: Perch[] = [
  ...ISLANDS.map((i) => ({ x: i.x, y: i.y + 1.4, z: i.z })),
  ...[[0, 190], [-90, -130], [224, 40], [-250, 90]].map(([x, z]) => ({ x, z, y: terrainHeight(x, z) + 9 })),
];

/** hazard and solid hurt on a fast impact, soft never does, perches are safe landing spots. */
export type ColliderKind = 'solid' | 'soft' | 'perch' | 'hazard';
/** Vertical cylinder. `island` tops can be stood on. */
export interface Collider { x: number; z: number; r: number; y0: number; y1: number; kind: ColliderKind; island?: boolean; perch?: number }

/** Dead trees with sharp branches. */
export const SNAGS: Perch[] = [[196, -60], [250, 20], [205, 95], [-120, -60], [95, 175], [-200, 150]]
  .map(([x, z]) => ({ x, z, y: terrainHeight(x, z) }));

export interface Flower { x: number; y: number; z: number }
export const FLOWERS: Flower[] = (() => {
  const rand = rng(53);
  const out: Flower[] = [];
  const clusters = [[0, 130], [-55, 100], [60, 105], [-105, 20], [105, -30], [-60, -95], [120, 120], [-180, 110], [-90, 195]];
  for (const [cx, cz] of clusters) {
    let placed = 0;
    for (let tries = 0; placed < 4 && tries < 60; tries++) {
      const x = cx + (rand() - 0.5) * 24, z = cz + (rand() - 0.5) * 24, h = terrainHeight(x, z);
      if (h < 1.5 || h > 34 || out.some((f) => Math.hypot(f.x - x, f.z - z) < 5)) continue;
      out.push({ x, z, y: h + 3.2 });
      placed++;
    }
  }
  return out;
})();

/** Night grove with fireflies. */
export const GROVE = { x: -90, z: 195, r: 75 };

const CELL = 24;
const grid = new Map<string, Collider[]>();
function addCollider(c: Collider) {
  for (let i = Math.floor((c.x - c.r - 3) / CELL); i <= Math.floor((c.x + c.r + 3) / CELL); i++)
    for (let j = Math.floor((c.z - c.r - 3) / CELL); j <= Math.floor((c.z + c.r + 3) / CELL); j++) {
      const k = `${i},${j}`;
      const list = grid.get(k);
      if (list) list.push(c); else grid.set(k, [c]);
    }
}
PERCHES.forEach((p, perch) => addCollider({ x: p.x, z: p.z, r: 1.8, y0: p.y - 1.2, y1: p.y + 0.8, kind: 'perch', perch }));
for (const t of TREES) {
  addCollider({ x: t.x, z: t.z, r: 0.5 * t.s, y0: t.y, y1: t.y + 3 * t.s, kind: 'hazard' });
  addCollider({ x: t.x, z: t.z, r: (t.kind === 'pine' ? 1.6 : 2.4) * t.s, y0: t.y + 3 * t.s, y1: t.y + 8 * t.s, kind: 'soft' });
}
for (const s of SNAGS) addCollider({ x: s.x, z: s.z, r: 1.4, y0: s.y, y1: s.y + 11, kind: 'hazard' });
for (const r of ROCKS) addCollider({ x: r.x, z: r.z, r: r.r * 0.85, y0: r.y - r.r, y1: r.y + r.r * 0.8, kind: 'hazard' });
for (const h of HOUSES) addCollider({ x: h.x, z: h.z, r: 3.6, y0: h.y, y1: h.y + 7, kind: 'solid' });
for (const i of ISLANDS) {
  addCollider({ x: i.x, z: i.z, r: i.r, y0: i.y - 4, y1: i.y, kind: 'solid', island: true });
  addCollider({ x: i.x, z: i.z, r: i.r * 0.45, y0: i.y - 14, y1: i.y - 4, kind: 'solid', island: true });
}

export function collide(x: number, y: number, z: number, radius: number): Collider | null {
  const list = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  if (!list) return null;
  for (const c of list) {
    if (y + radius * 0.6 < c.y0 || y - radius * 0.6 > c.y1) continue;
    const rr = c.r + radius * 0.6;
    if ((x - c.x) ** 2 + (z - c.z) ** 2 < rr * rr) return c;
  }
  return null;
}

/** Highest solid surface under the point: water, terrain or an island top. */
export function floorAt(x: number, y: number, z: number): number {
  let h = Math.max(WATER_LEVEL, terrainHeight(x, z));
  for (const i of ISLANDS) if (y >= i.y - 1.5 && Math.hypot(x - i.x, z - i.z) < i.r) h = Math.max(h, i.y);
  return h;
}

export const CLOUD_TRAPS = [
  { x: 20, y: 62, z: -40, r: 11 }, { x: -110, y: 75, z: -80, r: 13 }, { x: 130, y: 85, z: 30, r: 12 }, { x: -60, y: 50, z: 80, r: 9 },
];

export const balloonPosition = (i: number, t: number) => ({
  x: Math.cos(t * 0.05 + i * 2.1) * (90 + i * 35),
  y: 58 + i * 9 + Math.sin(t * 0.4 + i) * 6,
  z: Math.sin(t * 0.05 + i * 2.1) * (90 + i * 35),
});
export const BALLOON_COUNT = 4;
