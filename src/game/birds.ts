export type BirdId = 'sparrow' | 'falcon' | 'eagle' | 'owl';
export type UpgradeId = 'stamina' | 'speed' | 'agility';

export interface BirdStats {
  cruise: number; maxSpeed: number; turn: number; pitchRate: number;
  stamina: number; flapCost: number; flapLift: number; sink: number; power: number; radius: number;
}
export interface Skin { name: string; body: string; wing: string; belly: string; beak: string; level: number }
export interface BirdDef {
  id: BirdId; name: string; role: string; about: string; unlockLevel: number;
  scale: number; wingSpan: number; night: boolean; stats: BirdStats; skins: Skin[];
}

export const BIRDS: Record<BirdId, BirdDef> = {
  sparrow: {
    id: 'sparrow', name: 'Воробей', role: 'манёвренность', unlockLevel: 1, scale: 0.8, wingSpan: 1.5, night: false,
    about: 'Крутые виражи и дешёвые взмахи. Прощает ошибки.',
    stats: { cruise: 17, maxSpeed: 36, turn: 2.3, pitchRate: 1.9, stamina: 100, flapCost: 6, flapLift: 9, sink: 1.9, power: 1, radius: 0.9 },
    skins: [
      { name: 'Городской', body: '#8a5a36', wing: '#6b4128', belly: '#e8d6b8', beak: '#f0a93b', level: 1 },
      { name: 'Снежок', body: '#e9eef4', wing: '#b9c6d6', belly: '#ffffff', beak: '#e88a4a', level: 3 },
      { name: 'Леденец', body: '#e4578b', wing: '#8a4fd0', belly: '#ffd1e3', beak: '#ffd23f', level: 6 },
    ],
  },
  falcon: {
    id: 'falcon', name: 'Сокол', role: 'скорость', unlockLevel: 1, scale: 1, wingSpan: 2.3, night: false,
    about: 'Самый быстрый в пике. Требует точности.',
    stats: { cruise: 24, maxSpeed: 58, turn: 1.6, pitchRate: 1.6, stamina: 95, flapCost: 8, flapLift: 9, sink: 1.8, power: 2, radius: 1.1 },
    skins: [
      { name: 'Сапсан', body: '#4a5a75', wing: '#33405a', belly: '#f1ead9', beak: '#f4c542', level: 1 },
      { name: 'Песчаный', body: '#c69a5d', wing: '#8d6a3d', belly: '#f8ecd0', beak: '#54463a', level: 4 },
      { name: 'Неон', body: '#1f2a44', wing: '#17c3b2', belly: '#baf2e9', beak: '#ff6b6b', level: 7 },
    ],
  },
  eagle: {
    id: 'eagle', name: 'Орёл', role: 'сила и планирование', unlockLevel: 1, scale: 1.3, wingSpan: 2.9, night: false,
    about: 'Долго парит, бьёт хищников вдвое сильнее.',
    stats: { cruise: 20, maxSpeed: 46, turn: 1.3, pitchRate: 1.3, stamina: 135, flapCost: 9, flapLift: 10, sink: 0.9, power: 3, radius: 1.4 },
    skins: [
      { name: 'Белоголовый', body: '#5b3b26', wing: '#43291a', belly: '#f7f4ec', beak: '#ffc12e', level: 1 },
      { name: 'Беркут', body: '#7a5230', wing: '#2f2118', belly: '#c99b5f', beak: '#d8a43a', level: 4 },
      { name: 'Феникс', body: '#d9481f', wing: '#f59e0b', belly: '#ffe08a', beak: '#7c2d12', level: 8 },
    ],
  },
  owl: {
    id: 'owl', name: 'Сова', role: 'ночной режим', unlockLevel: 3, scale: 1.05, wingSpan: 2.4, night: true,
    about: 'Летает ночью, предметы светятся, дальше подбирает.',
    stats: { cruise: 18, maxSpeed: 40, turn: 1.9, pitchRate: 1.7, stamina: 115, flapCost: 7, flapLift: 9.5, sink: 1.2, power: 2, radius: 1.1 },
    skins: [
      { name: 'Лесная', body: '#8b7358', wing: '#66523e', belly: '#e9dcc4', beak: '#c9a24a', level: 3 },
      { name: 'Полярная', body: '#f4f6fa', wing: '#cbd5e1', belly: '#ffffff', beak: '#475569', level: 5 },
      { name: 'Полночь', body: '#2c2a5a', wing: '#4c3f91', belly: '#a5b4fc', beak: '#fcd34d', level: 9 },
    ],
  },
};
export const BIRD_IDS = Object.keys(BIRDS) as BirdId[];

export const UPGRADES: Record<UpgradeId, { name: string; hint: string }> = {
  stamina: { name: 'Выносливость', hint: '+10% запаса за уровень' },
  speed: { name: 'Скорость', hint: '+6% за уровень' },
  agility: { name: 'Манёвренность', hint: '+7% за уровень' },
};
export const MAX_UPGRADE = 5;
export const upgradeCost = (level: number) => 150 * (level + 1);

export function effectiveStats(id: BirdId, up: Record<UpgradeId, number>): BirdStats {
  const s = BIRDS[id].stats;
  return {
    ...s,
    stamina: s.stamina * (1 + 0.1 * up.stamina),
    cruise: s.cruise * (1 + 0.06 * up.speed),
    maxSpeed: s.maxSpeed * (1 + 0.06 * up.speed),
    turn: s.turn * (1 + 0.07 * up.agility),
    pitchRate: s.pitchRate * (1 + 0.07 * up.agility),
  };
}
