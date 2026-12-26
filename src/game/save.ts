import { BIRD_IDS, BirdId, MAX_UPGRADE, UpgradeId } from './birds';

export type Quality = 'low' | 'medium' | 'high';
export interface Settings { volume: number; music: boolean; muted: boolean; quality: Quality; sensitivity: number; invertY: boolean }
export interface SaveData {
  version: 1; xp: number; coins: number; bird: BirdId; skins: Record<BirdId, number>;
  upgrades: Record<UpgradeId, number>; completed: string[]; best: Record<string, number>; settings: Settings;
}

const KEY = 'bird-game-3:save';

export const defaultSave = (): SaveData => ({
  version: 1, xp: 0, coins: 0, bird: 'sparrow', skins: { sparrow: 0, falcon: 0, eagle: 0, owl: 0, hummingbird: 0 },
  upgrades: { stamina: 0, speed: 0, agility: 0 }, completed: [], best: {},
  settings: { volume: 0.7, music: true, muted: false, quality: 'medium', sensitivity: 1, invertY: false },
});

export const levelFromXp = (xp: number) => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 250));
export const xpForLevel = (level: number) => 250 * (level - 1) ** 2;

const num = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export function parseSave(raw: string | null): SaveData {
  const d = defaultSave();
  if (!raw) return d;
  try {
    const s = obj(JSON.parse(raw));
    d.xp = num(s.xp, 0, 0, 1e9);
    d.coins = num(s.coins, 0, 0, 1e9);
    if (BIRD_IDS.includes(s.bird as BirdId)) d.bird = s.bird as BirdId;
    for (const id of BIRD_IDS) d.skins[id] = Math.floor(num(obj(s.skins)[id], 0, 0, 2));
    for (const k of Object.keys(d.upgrades) as UpgradeId[]) d.upgrades[k] = Math.floor(num(obj(s.upgrades)[k], 0, 0, MAX_UPGRADE));
    if (Array.isArray(s.completed)) d.completed = s.completed.filter((x): x is string => typeof x === 'string');
    for (const [k, v] of Object.entries(obj(s.best))) d.best[k] = num(v, 0, 0, 1e9);
    const st = obj(s.settings);
    d.settings = {
      volume: num(st.volume, 0.7, 0, 1),
      music: typeof st.music === 'boolean' ? st.music : true,
      muted: st.muted === true,
      quality: st.quality === 'low' || st.quality === 'high' ? st.quality : 'medium',
      sensitivity: num(st.sensitivity, 1, 0.3, 2),
      invertY: st.invertY === true,
    };
  } catch {
    return defaultSave();
  }
  return d;
}

export function loadSave(): SaveData {
  try { return parseSave(localStorage.getItem(KEY)); } catch { return defaultSave(); }
}
export function writeSave(s: SaveData) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked: progress lasts for the session */ }
}
