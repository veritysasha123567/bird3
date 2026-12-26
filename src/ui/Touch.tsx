'use client';
import { useEffect, useRef, useState } from 'react';
import { input } from '@/game/input';

function Hold({ label, className, set }: { label: string; className: string; set: (v: boolean) => void }) {
  return (
    <button
      className={`glass pointer-events-auto touch-none select-none rounded-full font-semibold active:scale-95 ${className}`}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(true); }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onLostPointerCapture={() => set(false)}
    >
      {label}
    </button>
  );
}

export function TouchControls() {
  const [touch, setTouch] = useState(false);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const pointer = useRef<number | null>(null);
  useEffect(() => setTouch(window.matchMedia('(pointer: coarse)').matches), []);
  if (!touch) return null;

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    input.stick.x = x; input.stick.y = y;
    setKnob({ x, y });
  };
  const release = () => { pointer.current = null; input.stick.x = input.stick.y = 0; setKnob({ x: 0, y: 0 }); };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between p-4 pb-20">
      <div
        className="glass pointer-events-auto relative h-32 w-32 touch-none rounded-full"
        onPointerDown={(e) => { pointer.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div className="absolute left-1/2 top-1/2 h-12 w-12 rounded-full bg-white/70" style={{ transform: `translate(calc(-50% + ${knob.x * 40}px), calc(-50% + ${knob.y * 40}px))` }} />
      </div>
      <div className="flex items-end gap-3">
        <div className="flex flex-col gap-3">
          <button className="glass pointer-events-auto h-14 w-14 rounded-full font-bold" onPointerDown={() => (input.interact = true)}>E</button>
          <Hold label="Пике" className="h-16 w-16 text-sm" set={(v) => (input.touchDive = v)} />
        </div>
        <Hold label="Взмах" className="h-24 w-24" set={(v) => (input.touchFlap = v)} />
      </div>
    </div>
  );
}
