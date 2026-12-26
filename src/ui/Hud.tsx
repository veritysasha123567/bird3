'use client';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { MODES } from '@/game/modes';
import { runtime, useGame } from '@/game/store';
import { FLOWERS, LAKE, PERCHES, ZONE_NAMES } from '@/game/world';

const FLIGHT: Record<string, string> = { flap: 'Взмах', glide: 'Планирование', dive: 'Пикирование', stall: 'Сваливание!', hover: 'Зависание', rest: 'Отдых' };

interface Snapshot {
  flight: string;
  stamina: number; staminaMax: number; health: number; hunger: number; speed: number; height: number;
  score: number; progress: number; timeLeft: number; zone: string; bearing: number | null; distance: number; hint: string; heading: number;
}

const MAP = 132, RANGE = 190;

function drawMap(ctx: CanvasRenderingContext2D) {
  const g = runtime.game;
  if (!g) return;
  const { x, z, yaw } = g.s, c = MAP / 2, k = c / RANGE;
  ctx.clearRect(0, 0, MAP, MAP);
  ctx.save();
  ctx.translate(c, c);
  ctx.rotate(yaw); // heading always points up
  const dot = (wx: number, wz: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc((wx - x) * k, (wz - z) * k, r, 0, Math.PI * 2);
    ctx.fill();
  };
  dot(LAKE.x, LAKE.z, LAKE.r * k, 'rgba(70,180,230,.55)');
  FLOWERS.forEach((f, i) => { if (g.nectar[i] <= 0) dot(f.x, f.z, 2, '#ff8fd8'); });
  for (const p of PERCHES) dot(p.x, p.z, 3, '#d9b36c');
  for (const i of g.items) if (i.alive) dot(i.x, i.z, i.kind === 'key' || i.kind === 'letter' ? 3.5 : 1.8, '#ffe27a');
  const ring = g.rings[g.nextRing];
  if (ring) dot(ring.x, ring.z, 4, '#6fe7ff');
  if (g.rival.active) dot(g.rival.x, g.rival.z, 3.5, '#35d0ba');
  if (g.foe.active) dot(g.foe.x, g.foe.z, 4.5, '#ff5252');
  ctx.restore();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(c, c - 7); ctx.lineTo(c + 5, c + 5); ctx.lineTo(c - 5, c + 5);
  ctx.fill();
}

function sample(): Snapshot | null {
  const g = runtime.game;
  if (!g) return null;
  const t = g.objective();
  let bearing: number | null = null, distance = 0;
  if (t) {
    const rel = Math.atan2(-(t.x - g.s.x), -(t.z - g.s.z)) - g.s.yaw;
    bearing = -Math.atan2(Math.sin(rel), Math.cos(rel)); // clockwise, 0 = straight ahead
    distance = Math.hypot(t.x - g.s.x, t.y - g.s.y, t.z - g.s.z);
  }
  const foeClose = g.foe.active && Math.hypot(g.foe.x - g.s.x, g.foe.y - g.s.y, g.foe.z - g.s.z) < 11;
  const hint = foeClose ? 'E — атаковать' : g.resting() ? 'Space — взлететь' : g.nearestPerch() >= 0 ? 'E — сесть в гнездо' : g.s.stamina < g.stats.flapCost ? 'Нет сил: планируй или сядь' : '';
  return {
    flight: g.flightMode(),
    stamina: g.s.stamina, staminaMax: g.stats.stamina, health: g.health, hunger: g.hunger, speed: g.s.speed, height: g.s.y,
    score: g.score, progress: g.progress, timeLeft: g.timeLeft, zone: ZONE_NAMES[g.zone()], bearing, distance, hint,
    heading: ((-g.s.yaw * 180) / Math.PI % 360 + 360) % 360,
  };
}

function Bar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px] uppercase tracking-widest text-white/80"><span>{label}</span><span>{Math.round(value * 100)}%</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-black/30">
        <div className={`h-full rounded-full transition-[width] duration-150 ${color}`} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
      </div>
    </div>
  );
}

export function Hud() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mode = useGame((s) => s.mode);
  const toast = useGame((s) => s.toast);
  const muted = useGame((s) => s.save.settings.muted);
  const [toastVisible, setToastVisible] = useState(false);

  useEffect(() => {
    const tick = () => {
      setSnap(sample());
      const ctx = canvas.current?.getContext('2d');
      if (ctx) drawMap(ctx);
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    if (!toast) return;
    setToastVisible(true);
    const id = window.setTimeout(() => setToastVisible(false), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  if (!snap) return null;
  const def = MODES[mode];
  const cardinals = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="pointer-events-none absolute inset-0 text-white">
      <div className="glass absolute left-3 top-3 w-48 space-y-2 rounded-2xl p-3 sm:w-56">
        <Bar label="Здоровье" value={snap.health / 100} color="bg-rose-400" />
        <Bar label="Силы" value={snap.stamina / snap.staminaMax} color="bg-emerald-300" />
        {mode === 'survival' && <Bar label="Сытость" value={snap.hunger / 100} color="bg-amber-300" />}
        <div className="flex justify-between pt-1 text-sm tabular-nums"><span>{Math.round(snap.speed * 3.6)} км/ч</span><span>↕ {Math.round(snap.height)} м</span></div>
        <div className={`rounded-lg py-1 text-center text-xs font-semibold uppercase tracking-widest ${snap.flight === 'stall' ? 'bg-rose-500/80' : 'bg-white/10'}`}>{FLIGHT[snap.flight]}</div>
      </div>

      <div className="absolute left-1/2 top-3 hidden -translate-x-1/2 flex-col items-center gap-2 md:flex">
        <div className="glass rounded-full px-5 py-1.5 text-sm">{cardinals[Math.round(snap.heading / 45) % 8]} · {snap.zone}</div>
        <div className="glass rounded-2xl px-5 py-2 text-center">
          <div className="text-xs uppercase tracking-widest text-white/70">{def.name}</div>
          <div className="text-lg font-semibold tabular-nums">
            {def.goal > 0 && mode !== 'escape' && `${snap.progress}/${def.goal}`}
            {def.time > 0 && `${mode === 'escape' ? '' : ' · '}${Math.ceil(snap.timeLeft)} с`}
          </div>
        </div>
        {snap.bearing !== null && (
          <div className="flex items-center gap-2 text-sm drop-shadow"><span className="inline-block text-2xl" style={{ transform: `rotate(${snap.bearing}rad)` }}>⬆</span>{Math.round(snap.distance)} м</div>
        )}
      </div>

      <div className="absolute right-3 top-3 flex flex-col items-end gap-2">
        <div className="flex gap-2">
          <div className="glass rounded-full px-4 py-2 text-lg font-bold tabular-nums">{Math.round(snap.score)}</div>
          <button className="glass pointer-events-auto h-11 w-11 rounded-full" aria-label="Звук" onClick={() => useGame.getState().setSettings({ muted: !muted })}>{muted ? '🔇' : '🔊'}</button>
          <button className="glass pointer-events-auto h-11 w-11 rounded-full" aria-label="Пауза" onClick={() => useGame.getState().pause()}>❚❚</button>
        </div>
        <canvas ref={canvas} width={MAP} height={MAP} className="glass rounded-full" />
        <div className="text-right text-xs tabular-nums drop-shadow md:hidden">
          {def.goal > 0 && mode !== 'escape' && `${snap.progress}/${def.goal}`} {def.time > 0 && `${Math.ceil(snap.timeLeft)} с`}
          {snap.bearing !== null && <div><span className="inline-block" style={{ transform: `rotate(${snap.bearing}rad)` }}>⬆</span> {Math.round(snap.distance)} м</div>}
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-4 flex flex-col items-center gap-2 px-4">
        <AnimatePresence>
          {toast && toastVisible && (
            <motion.div key={toast.id} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className="glass max-w-md rounded-full px-5 py-2 text-center text-sm">{toast.text}</motion.div>
          )}
        </AnimatePresence>
        {snap.hint && <div className="rounded-full bg-black/40 px-4 py-1 text-sm">{snap.hint}</div>}
      </div>
    </motion.div>
  );
}
