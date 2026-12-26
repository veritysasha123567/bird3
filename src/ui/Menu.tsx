'use client';
import { AnimatePresence, motion } from 'framer-motion';
import { ReactNode, useState } from 'react';
import { BIRD_IDS, BIRDS, MAX_UPGRADE, UpgradeId, UPGRADES, upgradeCost } from '@/game/birds';
import { MODE_IDS, MODES } from '@/game/modes';
import { levelFromXp, Quality, xpForLevel } from '@/game/save';
import { useGame } from '@/game/store';

type Tab = 'play' | 'birds' | 'controls' | 'settings';

const Button = ({ children, onClick, primary, disabled }: { children: ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean }) => (
  <button
    disabled={disabled} onClick={onClick}
    className={`rounded-xl px-4 py-2.5 font-semibold transition hover:brightness-110 active:scale-[.98] disabled:opacity-40 ${primary ? 'bg-amber-300 text-slate-900' : 'bg-white/15'}`}
  >
    {children}
  </button>
);

function Controls() {
  const rows = [
    ['A / D, ← →', 'поворот'], ['W / S, ↑ ↓', 'нос вверх / вниз (без взмахов высота не растёт)'], ['Space', 'взмах и взлёт; колибри: удержание — зависание'], ['Shift', 'пикирование и разгон'],
    ['E или клик', 'сесть, атаковать, крикнуть'], ['Мышь с зажатой кнопкой', 'осмотреться'], ['Esc / P', 'пауза'], ['M', 'выключить звук'],
  ];
  return (
    <div className="space-y-2 text-sm">
      {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-white/10 pb-2"><kbd className="font-semibold">{k}</kbd><span className="text-right text-white/70">{v}</span></div>)}
      <p className="text-white/70">На телефоне: слева джойстик, справа кнопки, свайп по экрану поворачивает камеру. Предметы подбираются на лету.</p>
    </div>
  );
}

function SettingsPanel() {
  const s = useGame((st) => st.save.settings);
  const set = useGame((st) => st.setSettings);
  return (
    <div className="space-y-4 text-sm">
      <label className="block">Громкость: {Math.round(s.volume * 100)}%
        <input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => set({ volume: +e.target.value })} className="w-full accent-amber-300" />
      </label>
      <label className="block">Чувствительность: {s.sensitivity.toFixed(1)}
        <input type="range" min={0.3} max={2} step={0.1} value={s.sensitivity} onChange={(e) => set({ sensitivity: +e.target.value })} className="w-full accent-amber-300" />
      </label>
      <div>Графика
        <div className="mt-1 grid grid-cols-3 gap-2">
          {(['low', 'medium', 'high'] as Quality[]).map((q) => <Button key={q} primary={s.quality === q} onClick={() => set({ quality: q })}>{{ low: 'Низкая', medium: 'Средняя', high: 'Высокая' }[q]}</Button>)}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Button primary={!s.muted} onClick={() => set({ muted: !s.muted })}>Звук</Button>
        <Button primary={s.music} onClick={() => set({ music: !s.music })}>Музыка</Button>
        <Button primary={s.invertY} onClick={() => set({ invertY: !s.invertY })}>Инверсия Y</Button>
      </div>
    </div>
  );
}

function Birds() {
  const save = useGame((s) => s.save);
  const { selectBird, selectSkin, buy } = useGame.getState();
  const level = levelFromXp(save.xp);
  const current = BIRDS[save.bird];
  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-2">
        {BIRD_IDS.map((id) => {
          const b = BIRDS[id], locked = level < b.unlockLevel;
          return (
            <Button key={id} primary={save.bird === id} disabled={locked} onClick={() => selectBird(id)}>
              <div>{b.name}</div><div className="text-xs font-normal opacity-70">{locked ? `с ${b.unlockLevel} уровня` : b.role}</div>
            </Button>
          );
        })}
      </div>
      <p className="text-white/75">{current.about}</p>
      <div className="grid grid-cols-3 gap-2">
        {current.skins.map((skin, i) => (
          <Button key={skin.name} primary={save.skins[save.bird] === i} disabled={level < skin.level} onClick={() => selectSkin(i)}>
            <span className="mx-auto mb-1 block h-4 w-4 rounded-full border border-white/50" style={{ background: skin.body }} />
            <span className="text-xs">{level < skin.level ? `ур. ${skin.level}` : skin.name}</span>
          </Button>
        ))}
      </div>
      <div className="space-y-2">
        <div className="font-semibold">Улучшения · {save.coins} перьев</div>
        {(Object.keys(UPGRADES) as UpgradeId[]).map((u) => {
          const l = save.upgrades[u];
          return (
            <div key={u} className="flex items-center justify-between gap-3">
              <div><div>{UPGRADES[u].name} {'●'.repeat(l)}{'○'.repeat(MAX_UPGRADE - l)}</div><div className="text-xs text-white/60">{UPGRADES[u].hint}</div></div>
              <Button disabled={l >= MAX_UPGRADE || save.coins < upgradeCost(l)} onClick={() => buy(u)}>{l >= MAX_UPGRADE ? 'макс' : upgradeCost(l)}</Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Play() {
  const save = useGame((s) => s.save);
  const start = useGame((s) => s.start);
  return (
    <div className="space-y-2">
      {MODE_IDS.map((id) => (
        <button key={id} onClick={() => start(id)} className="w-full rounded-xl bg-white/10 p-3 text-left transition hover:bg-white/25">
          <div className="flex justify-between font-semibold"><span>{MODES[id].name} {save.completed.includes(id) && '✓'}</span>{save.best[id] ? <span className="text-xs text-amber-200">рекорд {save.best[id]}</span> : null}</div>
          <div className="text-xs text-white/65">{MODES[id].brief}</div>
        </button>
      ))}
    </div>
  );
}

function MainMenu() {
  const [tab, setTab] = useState<Tab>('play');
  const xp = useGame((s) => s.save.xp);
  const level = levelFromXp(xp);
  const progress = (xp - xpForLevel(level)) / (xpForLevel(level + 1) - xpForLevel(level));
  const tabs: [Tab, string][] = [['play', 'Играть'], ['birds', 'Птицы'], ['controls', 'Управление'], ['settings', 'Настройки']];
  return (
    <motion.div initial={{ x: -40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -40, opacity: 0 }} className="glass absolute inset-y-3 left-3 flex w-[min(25rem,calc(100%-1.5rem))] flex-col rounded-3xl p-5 text-white">
      <h1 className="text-4xl font-black italic tracking-tight">BIRD GAME <span className="text-amber-300">3</span></h1>
      <div className="mt-2 text-xs text-white/70">Уровень {level}</div>
      <div className="mb-4 mt-1 h-1.5 rounded-full bg-black/30"><div className="h-full rounded-full bg-amber-300" style={{ width: `${progress * 100}%` }} /></div>
      <div className="mb-3 grid grid-cols-4 gap-1 text-xs">
        {tabs.map(([id, label]) => <button key={id} onClick={() => setTab(id)} className={`rounded-lg py-2 ${tab === id ? 'bg-white text-slate-900' : 'bg-white/10'}`}>{label}</button>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {tab === 'play' && <Play />}
        {tab === 'birds' && <Birds />}
        {tab === 'controls' && <Controls />}
        {tab === 'settings' && <SettingsPanel />}
      </div>
    </motion.div>
  );
}

function Modal({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 grid place-items-center bg-slate-900/40 p-4 text-white">
      <motion.div initial={{ scale: 0.92, y: 16 }} animate={{ scale: 1, y: 0 }} className="glass max-h-full w-full max-w-sm space-y-3 overflow-y-auto rounded-3xl p-6 text-center">{children}</motion.div>
    </motion.div>
  );
}

function Pause() {
  const [settings, setSettings] = useState(false);
  const { resume, start, quit, mode } = useGame.getState();
  return (
    <Modal>
      <h2 className="text-2xl font-bold">Пауза</h2>
      {settings ? <div className="text-left"><SettingsPanel /></div> : <Controls />}
      <div className="grid gap-2">
        <Button primary onClick={resume}>Продолжить</Button>
        <Button onClick={() => setSettings(!settings)}>{settings ? 'Управление' : 'Настройки'}</Button>
        <Button onClick={() => start(mode)}>Заново</Button>
        <Button onClick={quit}>В меню</Button>
      </div>
    </Modal>
  );
}

function Over() {
  const result = useGame((s) => s.result);
  const { start, quit } = useGame.getState();
  if (!result) return null;
  const open = result.mode === 'free' || result.mode === 'survival';
  return (
    <Modal>
      <h2 className={`text-3xl font-black ${result.won ? 'text-amber-300' : 'text-rose-300'}`}>{result.won ? 'Победа!' : open ? 'Полёт окончен' : 'Поражение'}</h2>
      <p className="text-white/75">{result.reason}</p>
      <p className="text-4xl font-bold tabular-nums">+{result.score}</p>
      <div className="grid gap-2">
        <Button primary onClick={() => start(result.mode)}>Ещё раз</Button>
        <Button onClick={quit}>В меню</Button>
      </div>
    </Modal>
  );
}

export function Menus() {
  const screen = useGame((s) => s.screen);
  const loaded = useGame((s) => s.loaded);
  return (
    <AnimatePresence>
      {loaded && screen === 'menu' && <MainMenu key="menu" />}
      {screen === 'paused' && <Pause key="pause" />}
      {screen === 'over' && <Over key="over" />}
    </AnimatePresence>
  );
}
