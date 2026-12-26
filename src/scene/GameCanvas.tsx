'use client';
import { Canvas } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import { useState } from 'react';
import { useGame } from '@/game/store';
import { Actors } from './Actors';
import { Environment } from './Environment';
import { Player } from './Player';

const DPR = { low: 0.75, medium: 1, high: 1.5 };

export default function GameCanvas() {
  const quality = useGame((s) => s.save.settings.quality);
  const runId = useGame((s) => s.runId);
  const [scale, setScale] = useState(1);
  return (
    <Canvas
      key={quality === 'low' ? 'no-aa' : 'aa'}
      shadows={quality !== 'low'}
      dpr={Math.min(DPR[quality], typeof window === 'undefined' ? 1 : window.devicePixelRatio) * scale}
      gl={{ antialias: quality !== 'low', powerPreference: 'high-performance', toneMappingExposure: 1.08 }}
      camera={{ fov: 62, near: 0.5, far: 1200, position: [0, 50, 165] }}
    >
      <fog attach="fog" args={['#cdeaff', 90, quality === 'low' ? 340 : 520]} />
      <PerformanceMonitor onDecline={() => setScale(0.75)} onIncline={() => setScale(1)} flipflops={3} />
      <Environment quality={quality} />
      <Player />
      <Actors key={runId} />
    </Canvas>
  );
}
