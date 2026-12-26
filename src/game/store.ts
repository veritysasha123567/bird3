import { create } from 'zustand';
import { audio } from './audio';
import { BIRDS, BirdId, effectiveStats, MAX_UPGRADE, UpgradeId, upgradeCost } from './birds';
import { input, resetInput } from './input';
import { MODES, ModeId } from './modes';
import { defaultSave, levelFromXp, loadSave, SaveData, Settings, writeSave } from './save';
import { Game, Result } from './sim';

export type Screen = 'menu' | 'playing' | 'paused' | 'over';

/** The running simulation lives outside React so that a frame never triggers a render. */
export const runtime: { game: Game | null } = { game: null };

export interface Popup { id: number; x: number; y: number; z: number; text: string }

interface State {
  screen: Screen; mode: ModeId; runId: number; save: SaveData; loaded: boolean;
  result: Result | null; toast: { id: number; text: string } | null; popups: Popup[];
  load(): void;
  start(mode: ModeId): void;
  pause(): void;
  resume(): void;
  quit(): void;
  end(result: Result): void;
  setSettings(s: Partial<Settings>): void;
  selectBird(id: BirdId): void;
  selectSkin(i: number): void;
  buy(u: UpgradeId): void;
  showToast(text: string): void;
  addPopup(p: Omit<Popup, 'id'>): void;
}

let uid = 1;

export const useGame = create<State>((set, get) => {
  const persist = (save: SaveData) => { writeSave(save); set({ save }); };
  const bank = (r: Result) => {
    const save = structuredClone(get().save);
    save.xp += r.score;
    save.coins += r.score;
    save.best[r.mode] = Math.max(save.best[r.mode] ?? 0, r.score);
    if (r.won && !save.completed.includes(r.mode)) save.completed.push(r.mode);
    persist(save);
  };
  return {
    screen: 'menu', mode: 'free', runId: 0, save: defaultSave(), loaded: false, result: null, toast: null, popups: [],
    load() {
      const save = loadSave();
      audio.configure(save.settings.volume, save.settings.muted, save.settings.music);
      set({ save, loaded: true });
    },
    start(mode) {
      const { save, runId } = get();
      audio.unlock();
      resetInput();
      input.lookX = input.lookY = 0;
      runtime.game = new Game(mode, save.bird, effectiveStats(save.bird, save.upgrades));
      set({ screen: 'playing', mode, runId: runId + 1, result: null, popups: [], toast: { id: uid++, text: MODES[mode].brief } });
    },
    pause() { if (get().screen === 'playing') { resetInput(); audio.wind(0); audio.hum(0); set({ screen: 'paused' }); } },
    resume() { if (get().screen === 'paused') { audio.unlock(); resetInput(); set({ screen: 'playing' }); } },
    quit() {
      // Open-ended modes keep what was earned even when left from the pause menu.
      const g = runtime.game;
      if (g && !g.result && (g.mode === 'free' || g.mode === 'survival') && g.score > 0)
        bank({ won: false, reason: '', score: Math.round(g.score), mode: g.mode });
      runtime.game = null;
      audio.wind(0);
      audio.hum(0);
      set({ screen: 'menu', result: null, popups: [], toast: null });
    },
    end(result) { bank(result); audio.wind(0); audio.hum(0); resetInput(); set({ screen: 'over', result }); },
    setSettings(patch) {
      const save = { ...get().save, settings: { ...get().save.settings, ...patch } };
      audio.configure(save.settings.volume, save.settings.muted, save.settings.music);
      persist(save);
    },
    selectBird(id) {
      const { save } = get();
      if (levelFromXp(save.xp) >= BIRDS[id].unlockLevel) persist({ ...save, bird: id });
    },
    selectSkin(i) {
      const { save } = get();
      const skin = BIRDS[save.bird].skins[i];
      if (skin && levelFromXp(save.xp) >= skin.level) persist({ ...save, skins: { ...save.skins, [save.bird]: i } });
    },
    buy(u) {
      const { save } = get();
      const level = save.upgrades[u], cost = upgradeCost(level);
      if (level >= MAX_UPGRADE || save.coins < cost) return;
      persist({ ...save, coins: save.coins - cost, upgrades: { ...save.upgrades, [u]: level + 1 } });
    },
    showToast(text) { set({ toast: { id: uid++, text } }); },
    addPopup(p) {
      const popup = { ...p, id: uid++ };
      set({ popups: [...get().popups.slice(-5), popup] });
      setTimeout(() => set({ popups: get().popups.filter((q) => q.id !== popup.id) }), 900);
    },
  };
});
