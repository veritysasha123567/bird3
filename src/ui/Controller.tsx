'use client';
import { useEffect, useRef } from 'react';
import { input, resetInput } from '@/game/input';
import { useGame } from '@/game/store';

const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** Keyboard, mouse and swipe input plus focus handling. The layer sits above the canvas and below the UI. */
export function Controller() {
  const drag = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);

  useEffect(() => {
    useGame.getState().load();
    const down = (e: KeyboardEvent) => {
      const st = useGame.getState();
      if (e.code === 'Escape' || e.code === 'KeyP') { if (st.screen === 'playing') st.pause(); else st.resume(); return; }
      if (e.code === 'KeyM' && !e.repeat) st.setSettings({ muted: !st.save.settings.muted });
      if (st.screen !== 'playing') return;
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (e.code === 'KeyE' && !e.repeat) input.interact = true;
      input.keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => input.keys.delete(e.code);
    const lost = () => { resetInput(); useGame.getState().pause(); };
    const visibility = () => { if (document.hidden) lost(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', lost);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', lost);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  const end = (e: React.PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    if (drag.current.moved < 6 && e.type === 'pointerup' && e.pointerType === 'mouse') input.interact = true;
    drag.current = null;
  };
  return (
    <div
      className="absolute inset-0 touch-none"
      onPointerDown={(e) => {
        if (useGame.getState().screen !== 'playing' || drag.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy);
        const k = 0.005 * useGame.getState().save.settings.sensitivity;
        input.lookX -= dx * k;
        input.lookY = Math.max(-0.7, Math.min(0.9, input.lookY + dy * k));
        input.lookIdle = 0;
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}
