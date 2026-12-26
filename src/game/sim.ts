/** Game rules. Mutable and framework-free: the scene reads it every frame, the HUD samples it. */
import { BirdId, BirdStats, BIRDS } from './birds';
import { MODES, ModeId } from './modes';
import { clamp, damp, FlightInput, FlightState, forward, stepFlight } from './physics';
import {
  balloonPosition, BALLOON_COUNT, CEILING, CLOUD_TRAPS, collide, floorAt, ISLANDS, LAKE, PERCHES,
  rng, terrainHeight, WATER_LEVEL, WORLD_RADIUS, zoneAt,
} from './world';
import type { Sfx } from './audio';

export type ItemKind = 'seed' | 'worm' | 'fish' | 'shiny' | 'letter' | 'key';
export interface Item { id: number; kind: ItemKind; x: number; y: number; z: number; alive: boolean; respawn: number }
export interface Ring { x: number; y: number; z: number; yaw: number; done: boolean }
export interface Foe { x: number; y: number; z: number; yaw: number; hp: number; retreat: number; active: boolean; boss: boolean }
export interface Rival { x: number; y: number; z: number; yaw: number; next: number; active: boolean }
export type GameEvent =
  | { type: 'sfx'; sfx: Sfx }
  | { type: 'burst'; x: number; y: number; z: number; color: string; count: number; spread: number }
  | { type: 'popup'; x: number; y: number; z: number; text: string }
  | { type: 'toast'; text: string }
  | { type: 'shake'; amount: number };
export interface Result { won: boolean; reason: string; score: number; mode: ModeId }

const ITEM_SCORE: Record<ItemKind, number> = { seed: 10, worm: 20, fish: 35, shiny: 50, letter: 40, key: 100 };
const ITEM_FOOD: Record<ItemKind, number> = { seed: 9, worm: 16, fish: 28, shiny: 0, letter: 0, key: 0 };

function ringCourse(seed: number, count: number): Ring[] {
  const rand = rng(seed);
  const rings: Ring[] = [];
  for (let i = 0; i < count; i++) {
    // Loop that starts just ahead of the spawn point and returns to it.
    const a = Math.PI / 2 - ((i + 1) / count) * Math.PI * 2;
    const r = 125 + rand() * 25;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    let y = Math.max(terrainHeight(x, z) + 24, 30) + rand() * 10;
    if (i === 0) y = 45;
    rings.push({ x, y, z, yaw: 0, done: false });
  }
  rings.forEach((ring, i) => {
    const next = rings[(i + 1) % rings.length], prev = i ? rings[i - 1] : { x: 0, z: 150 };
    ring.yaw = Math.atan2(-(next.x - prev.x), -(next.z - prev.z));
  });
  return rings;
}

export class Game {
  readonly mode: ModeId;
  readonly bird: BirdId;
  readonly stats: BirdStats;
  readonly night: boolean;
  s: FlightState;
  prev: FlightState;
  health = 100;
  hunger = 100;
  score = 0;
  progress = 0;
  time = 0;
  timeLeft: number;
  perch = -1;
  grounded = false;
  diving = false;
  invulnerable = 2;
  items: Item[] = [];
  rings: Ring[] = [];
  nextRing = 0;
  foe: Foe = { x: -80, y: 70, z: -120, yaw: 0, hp: 9, retreat: 0, active: false, boss: false };
  rival: Rival = { x: 6, y: 45, z: 150, yaw: 0, next: 0, active: false };
  carrying = false;
  deliverTo = 0;
  events: GameEvent[] = [];
  result: Result | null = null;
  private rand = rng(Date.now() & 0xffff);
  private attackCooldown = 0;
  private flapHeld = false;

  constructor(mode: ModeId, bird: BirdId, stats: BirdStats) {
    this.mode = mode;
    this.bird = bird;
    this.stats = stats;
    this.night = BIRDS[bird].night;
    this.s = { x: 0, y: 45, z: 150, yaw: 0, pitch: 0, roll: 0, speed: stats.cruise, lift: 0, stamina: stats.stamina, flapCooldown: 0, flapAnim: 0 };
    this.prev = { ...this.s };
    this.timeLeft = MODES[mode].time;
    this.setup();
  }

  private addItem(kind: ItemKind, x: number, z: number, y?: number) {
    this.items.push({ id: this.items.length, kind, x, z, y: y ?? floorAt(x, 0, z) + 3 + this.rand() * 14, alive: true, respawn: 0 });
  }

  private scatter(kind: ItemKind, count: number, spread: number) {
    for (let i = 0; i < count; i++) {
      const a = this.rand() * Math.PI * 2, d = 15 + Math.sqrt(this.rand()) * spread;
      this.addItem(kind, Math.cos(a) * d, 40 + Math.sin(a) * d);
    }
  }

  private fish(count: number) {
    for (let i = 0; i < count; i++) {
      const a = this.rand() * Math.PI * 2, d = this.rand() * LAKE.r * 0.6;
      this.addItem('fish', LAKE.x + Math.cos(a) * d, LAKE.z + Math.sin(a) * d, 1.6);
    }
  }

  private setup() {
    const m = this.mode;
    if (m === 'free' || m === 'survival') {
      this.scatter('seed', 45, 260); this.scatter('worm', 22, 220); this.scatter('shiny', 12, 300); this.fish(10);
      for (const i of [1, 2, 5]) this.addItem('key', ISLANDS[i].x + 5, ISLANDS[i].z + 3, ISLANDS[i].y + 3);
      for (let i = 0; i < 8; i++) this.addItem('seed', (i % 3 - 1) * 4, 125 - i * 12, 40 - i);
    }
    if (m === 'free') this.rings = ringCourse(3, 12);
    if (m === 'rings') this.rings = ringCourse(11, 12);
    if (m === 'race') { this.rings = ringCourse(23, 12); this.rival.active = true; }
    if (m === 'seeds') {
      for (let i = 0; i < 8; i++) this.addItem('seed', Math.sin(i) * 14, 120 - i * 14, 38);
      this.scatter('seed', 30, 150);
    }
    if (m === 'delivery') this.spawnLetter();
    if (m === 'escape') Object.assign(this.foe, { x: 30, y: 65, z: 220, active: true });
    if (m === 'boss') Object.assign(this.foe, { x: -20, y: 60, z: 20, active: true, boss: true });
  }

  private spawnLetter() {
    const i = ISLANDS[this.progress === 0 ? 0 : 3];
    this.addItem('letter', i.x + 6, i.z, i.y + 3.5);
    this.deliverTo = this.progress === 0 ? 3 : 4;
  }

  private emit(e: GameEvent) { this.events.push(e); }
  private burst(color: string, count: number, spread = 7) {
    this.emit({ type: 'burst', x: this.s.x, y: this.s.y, z: this.s.z, color, count, spread });
  }

  private finish(won: boolean, reason: string) {
    if (this.result) return;
    const def = MODES[this.mode];
    if (won) this.score += def.reward + Math.round(Math.max(0, this.timeLeft) * 3);
    this.result = { won, reason, score: Math.round(this.score), mode: this.mode };
    this.emit({ type: 'sfx', sfx: won ? 'win' : 'lose' });
  }

  private hurt(amount: number, color: string) {
    if (this.invulnerable > 0) return;
    this.health -= amount;
    this.invulnerable = 1.4;
    this.emit({ type: 'sfx', sfx: 'hit' });
    this.emit({ type: 'shake', amount: 1 });
    this.burst(color, 26, 9);
    if (this.health <= 0) this.finish(false, 'Птица выбилась из сил после удара');
  }

  /** Point the HUD compass and minimap at. */
  objective(): { x: number; y: number; z: number } | null {
    if (this.rings.length && this.mode !== 'free') return this.rings[this.nextRing] ?? null;
    if (this.mode === 'delivery') {
      if (this.carrying) return PERCHES[this.deliverTo];
      return this.items.find((i) => i.kind === 'letter' && i.alive) ?? null;
    }
    if (this.foe.active) return this.foe;
    let best: Item | null = null, bd = Infinity;
    for (const i of this.items) {
      if (!i.alive) continue;
      const d = (i.x - this.s.x) ** 2 + (i.z - this.s.z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  nearestPerch(): number {
    return PERCHES.findIndex((p) => Math.hypot(p.x - this.s.x, p.y - this.s.y, p.z - this.s.z) < 8);
  }

  private interact() {
    const f = this.foe;
    if (f.active && this.attackCooldown <= 0 && Math.hypot(f.x - this.s.x, f.y - this.s.y, f.z - this.s.z) < 11) {
      this.attackCooldown = 1;
      f.retreat = f.boss ? 3.5 : 7;
      const damage = this.stats.power;
      this.emit({ type: 'sfx', sfx: 'cry' });
      this.emit({ type: 'sfx', sfx: 'hit' });
      this.emit({ type: 'burst', x: f.x, y: f.y, z: f.z, color: '#2b2030', count: 30, spread: 10 });
      this.score += 30 * damage;
      this.emit({ type: 'popup', x: f.x, y: f.y + 3, z: f.z, text: `+${30 * damage}` });
      if (f.boss) {
        this.progress = Math.min(MODES.boss.goal, this.progress + damage);
        if (this.progress >= MODES.boss.goal) { f.active = false; this.finish(true, 'Коршун побеждён'); }
      }
      return;
    }
    const p = this.nearestPerch();
    if (p >= 0) {
      this.perch = p;
      Object.assign(this.s, { x: PERCHES[p].x, y: PERCHES[p].y, z: PERCHES[p].z, pitch: 0, roll: 0, speed: 0, lift: 0 });
      this.emit({ type: 'sfx', sfx: 'perch' });
      this.burst('#8fbf5a', 18, 4);
      this.emit({ type: 'toast', text: 'Отдых в гнезде. Space — взлёт' });
      return;
    }
    this.emit({ type: 'sfx', sfx: 'cry' });
  }

  private collect(reach: number) {
    for (const it of this.items) {
      if (!it.alive) continue;
      const r = it.kind === 'letter' || it.kind === 'key' ? reach + 3 : reach;
      if ((it.x - this.s.x) ** 2 + (it.y - this.s.y) ** 2 + (it.z - this.s.z) ** 2 > r * r) continue;
      it.alive = false;
      it.respawn = 20;
      const pts = ITEM_SCORE[it.kind];
      this.score += pts;
      this.hunger = Math.min(100, this.hunger + ITEM_FOOD[it.kind]);
      this.emit({ type: 'sfx', sfx: 'pickup' });
      this.emit({ type: 'burst', x: it.x, y: it.y, z: it.z, color: '#ffe27a', count: 14, spread: 6 });
      this.emit({ type: 'popup', x: it.x, y: it.y, z: it.z, text: `+${pts}` });
      if (this.mode === 'seeds' && it.kind === 'seed') {
        it.respawn = 1e9;
        if (++this.progress >= MODES.seeds.goal) this.finish(true, 'Кладовая полна');
      }
      if (it.kind === 'letter') {
        it.respawn = 1e9;
        this.carrying = true;
        this.emit({ type: 'toast', text: 'Письмо у тебя. Неси к отмеченному гнезду' });
      }
    }
  }

  step(dt: number, raw: FlightInput, interact: boolean) {
    if (this.result) return;
    this.prev = { ...this.s };
    this.time += dt;
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.attackCooldown -= dt;
    const s = this.s, b = this.stats;
    const flapPressed = raw.flap && !this.flapHeld;
    this.flapHeld = raw.flap;

    if (interact) this.interact();
    if (this.mode === 'free') this.health = Math.min(100, this.health + 1.5 * dt);

    if (this.perch >= 0 || this.grounded) {
      this.diving = false;
      s.stamina = Math.min(b.stamina, s.stamina + (this.perch >= 0 ? 40 : 18) * dt);
      if (this.perch >= 0) this.health = Math.min(100, this.health + 8 * dt);
      s.yaw += raw.turn * b.turn * dt;
      s.flapAnim = 0;
      if (flapPressed && s.stamina >= b.flapCost) {
        this.perch = -1;
        this.grounded = false;
        s.speed = b.cruise * 0.8;
        s.lift = b.flapLift * 1.25;
        s.y += 0.6;
        s.flapCooldown = 0;
        this.emit({ type: 'sfx', sfx: 'flap' });
        this.burst('#d8c79a', 14, 4);
      }
      this.prev.speed = s.speed;
    } else {
      this.diving = raw.dive;
      if (stepFlight(s, raw, b, CEILING, dt).flapped) this.emit({ type: 'sfx', sfx: 'flap' });
      if (Math.abs(raw.turn) > 0.9 && s.speed > b.cruise * 1.15 && this.rand() < dt * 8) this.burst(BIRDS[this.bird].skins[0].wing, 1, 2);
      this.physicalWorld(dt);
    }

    this.collect((this.night ? 4.2 : 3.2) + b.radius);
    for (const it of this.items) if (!it.alive && it.respawn < 1e8 && (it.respawn -= dt) <= 0) it.alive = true;
    this.updateRings();
    this.updateDelivery();
    this.updateFoe(dt);
    this.updateRival(dt);

    if (this.mode === 'survival') {
      this.hunger -= 1.5 * dt;
      this.score += 2 * dt;
      if (this.time > 30 && !this.foe.active) {
        Object.assign(this.foe, { active: true, x: s.x + 90, y: s.y + 30, z: s.z });
        this.emit({ type: 'toast', text: 'Ястреб вышел на охоту' });
      }
      if (this.hunger <= 0) this.finish(false, 'Закончились силы от голода');
    }
    if (this.timeLeft > 0 && !this.result) {
      this.timeLeft -= dt;
      if (this.mode === 'escape') this.progress = MODES.escape.time - this.timeLeft;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.finish(this.mode === 'escape', this.mode === 'escape' ? 'Ястреб отстал' : 'Время вышло');
      }
    }
  }

  private physicalWorld(dt: number) {
    const s = this.s, r = this.stats.radius;
    const edge = Math.hypot(s.x, s.z);
    if (edge > WORLD_RADIUS - 30) {
      const home = Math.atan2(s.x, s.z);
      const diff = Math.atan2(Math.sin(home - s.yaw), Math.cos(home - s.yaw));
      s.yaw += diff * Math.min(1, dt * 2.5);
      if (edge > WORLD_RADIUS) { const k = WORLD_RADIUS / edge; s.x *= k; s.z *= k; }
      if (this.rand() < dt) this.emit({ type: 'toast', text: 'Край мира: ветер разворачивает тебя' });
    }

    const floor = floorAt(s.x, this.prev.y, s.z);
    if (s.y - r * 0.6 < floor) {
      const water = floor <= WATER_LEVEL + 0.01;
      const fall = (this.prev.y - s.y) / dt;
      const wall = floor - floorAt(this.prev.x, this.prev.y, this.prev.z) > 2.5;
      if (water) {
        this.emit({ type: 'sfx', sfx: 'splash' });
        this.burst('#cfefff', 30, 8);
        s.y = floor + r * 0.6 + 0.8; s.lift = 8; s.pitch = 0.2; s.speed *= 0.6;
        if (fall > 18) this.hurt(20, '#cfefff');
      } else if (wall || fall > 13) {
        this.hurt(clamp(fall * 1.2, 15, 40), '#c9a66b');
        if (wall) { s.x = this.prev.x; s.z = this.prev.z; s.yaw += Math.PI * 0.75; }
        s.y = floorAt(s.x, this.prev.y, s.z) + r + 1; s.lift = 9; s.pitch = 0.25; s.speed = this.stats.cruise * 0.7;
      } else {
        s.y = floor + r * 0.6; s.speed = 0; s.pitch = 0; s.roll = 0; s.lift = 0;
        this.grounded = true;
        this.burst('#c9b37e', 20, 5);
        this.emit({ type: 'toast', text: 'Посадка. Space — взлёт' });
      }
    }

    const hit = collide(s.x, s.y, s.z, r);
    if (hit) {
      if (hit.kind === 'island' && this.prev.y >= hit.y1) {
        s.y = hit.y1 + r * 0.6;
      } else {
        const nx = s.x - hit.x, nz = s.z - hit.z, len = Math.hypot(nx, nz) || 1;
        this.hurt(hit.kind === 'tree' ? 14 : 22, hit.kind === 'tree' ? '#5fa84a' : '#e6b36a');
        s.x = hit.x + (nx / len) * (hit.r + r * 0.7);
        s.z = hit.z + (nz / len) * (hit.r + r * 0.7);
        s.yaw = Math.atan2(-nx, -nz);
        s.speed *= 0.6;
        s.lift = 4;
      }
    }

    for (let i = 0; i < BALLOON_COUNT; i++) {
      const p = balloonPosition(i, this.time);
      if (Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 6 + r) {
        this.hurt(18, '#ff8a65');
        s.yaw += Math.PI * 0.8;
        s.x += forward(s.yaw, 0).x * 2; s.z += forward(s.yaw, 0).z * 2;
      }
    }
    for (const c of CLOUD_TRAPS) {
      if (Math.hypot(c.x - s.x, c.y - s.y, c.z - s.z) < c.r) {
        s.stamina = Math.max(0, s.stamina - 28 * dt);
        s.speed = damp(s.speed, this.stats.cruise * 0.55, 3, dt);
        s.y -= 4 * dt;
        if (this.rand() < dt * 2) { this.emit({ type: 'shake', amount: 0.4 }); this.emit({ type: 'toast', text: 'Грозовая туча!' }); }
      }
    }
  }

  private updateRings() {
    const ring = this.rings[this.nextRing];
    if (!ring) return;
    if (Math.hypot(ring.x - this.s.x, ring.y - this.s.y, ring.z - this.s.z) > 7.5) return;
    ring.done = true;
    this.nextRing++;
    this.score += 40;
    this.s.stamina = Math.min(this.stats.stamina, this.s.stamina + 18);
    this.s.speed = Math.min(this.stats.maxSpeed, this.s.speed + 5);
    this.emit({ type: 'sfx', sfx: 'ring' });
    this.emit({ type: 'burst', x: ring.x, y: ring.y, z: ring.z, color: '#7ff5ff', count: 30, spread: 11 });
    this.emit({ type: 'popup', x: ring.x, y: ring.y, z: ring.z, text: '+40' });
    if (this.mode === 'rings' || this.mode === 'race') {
      this.progress = this.nextRing;
      if (this.nextRing >= this.rings.length) this.finish(true, this.mode === 'race' ? 'Ты пришёл первым' : 'Трасса пройдена');
    } else if (this.nextRing >= this.rings.length) {
      this.nextRing = 0;
      for (const r of this.rings) r.done = false;
    }
  }

  private updateDelivery() {
    if (!this.carrying) return;
    const p = PERCHES[this.deliverTo];
    if (Math.hypot(p.x - this.s.x, p.y - this.s.y, p.z - this.s.z) > 9) return;
    this.carrying = false;
    this.progress++;
    this.score += 120;
    this.emit({ type: 'sfx', sfx: 'ring' });
    this.emit({ type: 'popup', x: p.x, y: p.y + 2, z: p.z, text: 'Доставлено +120' });
    if (this.progress >= MODES.delivery.goal) this.finish(true, 'Все письма доставлены');
    else this.spawnLetter();
  }

  private updateFoe(dt: number) {
    const f = this.foe, s = this.s;
    if (!f.active) return;
    f.retreat = Math.max(0, f.retreat - dt);
    const sheltered = this.perch >= 0 && !f.boss && this.mode !== 'escape';
    const away = f.retreat > 0 || sheltered;
    const dx = s.x - f.x, dy = s.y - f.y, dz = s.z - f.z, dist = Math.hypot(dx, dy, dz) || 1;
    const want = Math.atan2(-dx, -dz) + (away ? Math.PI : 0);
    f.yaw += clamp(Math.atan2(Math.sin(want - f.yaw), Math.cos(want - f.yaw)), -1.4 * dt, 1.4 * dt);
    const speed = this.stats.cruise * (away ? 0.7 : dist > 90 ? 1.35 : f.boss ? 0.95 : 0.9);
    const dir = forward(f.yaw, 0);
    f.x += dir.x * speed * dt;
    f.z += dir.z * speed * dt;
    f.y = damp(f.y, Math.max(floorAt(f.x, f.y, f.z) + 6, s.y + (away ? 20 : 0)), 1.1, dt);
    const len = Math.hypot(f.x, f.z);
    if (len > WORLD_RADIUS) { f.x *= WORLD_RADIUS / len; f.z *= WORLD_RADIUS / len; }
    if (!away && dist < 3.5 + this.stats.radius) {
      f.retreat = 4;
      this.emit({ type: 'sfx', sfx: 'cry' });
      this.hurt(f.boss ? 24 : 20, '#ffffff');
    }
  }

  private updateRival(dt: number) {
    const v = this.rival;
    if (!v.active || this.time < 2.5) return;
    const ring = this.rings[v.next];
    if (!ring) return;
    const dx = ring.x - v.x, dy = ring.y - v.y, dz = ring.z - v.z, d = Math.hypot(dx, dy, dz);
    const step = 16.5 * dt;
    v.yaw = Math.atan2(-dx, -dz);
    if (d <= step) {
      if (++v.next >= this.rings.length) this.finish(false, 'Стриж пришёл первым');
      return;
    }
    v.x += (dx / d) * step; v.y += (dy / d) * step; v.z += (dz / d) * step;
  }

  zone() { return zoneAt(this.s.x, this.s.z); }
}
