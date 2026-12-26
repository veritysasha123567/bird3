'use client';
import dynamic from 'next/dynamic';
import { useGame } from '@/game/store';
import { Controller } from '@/ui/Controller';
import { Hud } from '@/ui/Hud';
import { Menus } from '@/ui/Menu';
import { TouchControls } from '@/ui/Touch';

const GameCanvas = dynamic(() => import('@/scene/GameCanvas'), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-white">Гнездимся…</div>,
});

export default function Page() {
  const screen = useGame((s) => s.screen);
  const runId = useGame((s) => s.runId);
  return (
    <main className="fixed inset-0 select-none overflow-hidden">
      <GameCanvas />
      <div className="grade" />
      <Controller />
      {(screen === 'playing' || screen === 'paused') && <Hud key={runId} />}
      {screen === 'playing' && <TouchControls />}
      <Menus />
    </main>
  );
}
