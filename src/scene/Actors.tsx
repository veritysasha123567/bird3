'use client';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BIRDS, Skin } from '@/game/birds';
import type { ItemKind } from '@/game/sim';
import { runtime, useGame } from '@/game/store';
import { PERCHES } from '@/game/world';
import { BirdModel, Pose } from './BirdModel';

const FOE_SKIN: Skin = { name: 'hawk', body: '#5a2e2a', wing: '#3a1d1f', belly: '#c98a5a', beak: '#ffb020', level: 0 };
const BOSS_SKIN: Skin = { name: 'kite', body: '#1c1626', wing: '#2d1f3f', belly: '#7a2d3f', beak: '#ff3b3b', level: 0 };
const RIVAL_SKIN: Skin = { name: 'swift', body: '#168aad', wing: '#1e6091', belly: '#d9ed92', beak: '#f9c74f', level: 0 };

const ITEM_LOOK: Record<ItemKind, { color: string; geo: () => THREE.BufferGeometry }> = {
  seed: { color: '#ffd45a', geo: () => new THREE.SphereGeometry(0.55, 8, 6).scale(0.75, 1.15, 0.75) as THREE.BufferGeometry },
  worm: { color: '#ff7f9f', geo: () => new THREE.TorusGeometry(0.6, 0.22, 6, 10, Math.PI * 1.5) },
  fish: { color: '#8ee3ff', geo: () => new THREE.ConeGeometry(0.55, 1.6, 6).rotateZ(Math.PI / 2) },
  shiny: { color: '#c7b8ff', geo: () => new THREE.OctahedronGeometry(0.75) },
  letter: { color: '#ffffff', geo: () => new THREE.BoxGeometry(1.8, 1.2, 0.2) },
  key: { color: '#ffb703', geo: () => new THREE.TorusKnotGeometry(0.5, 0.15, 40, 6, 1, 3) },
};

function Items() {
  const group = useRef<THREE.Group>(null);
  const items = runtime.game?.items;
  const geos = useMemo(() => Object.fromEntries(Object.entries(ITEM_LOOK).map(([k, v]) => [k, v.geo()])) as Record<ItemKind, THREE.BufferGeometry>, []);
  const mats = useMemo(() => Object.fromEntries(Object.entries(ITEM_LOOK).map(([k, v]) =>
    [k, new THREE.MeshStandardMaterial({ color: v.color, emissive: v.color, emissiveIntensity: runtime.game?.night ? 1.1 : 0.45 })])) as unknown as Record<ItemKind, THREE.Material>, []);
  // Items can be added during a mission, so the pool is larger than the initial list.
  const pool = useMemo(() => Array.from({ length: (items?.length ?? 0) + 4 }, (_, i) => i), [items]);
  useFrame(({ clock }) => {
    const list = runtime.game?.items ?? [];
    group.current?.children.forEach((child, i) => {
      const it = list[i], mesh = child as THREE.Mesh;
      mesh.visible = !!it?.alive;
      if (!it?.alive) return;
      mesh.geometry = geos[it.kind];
      mesh.material = mats[it.kind];
      mesh.position.set(it.x, it.y + Math.sin(clock.elapsedTime * 2 + i) * 0.35, it.z);
      mesh.rotation.y = clock.elapsedTime * 1.6 + i;
    });
  });
  return <group ref={group}>{pool.map((i) => <mesh key={i} visible={false} />)}</group>;
}

function Rings() {
  const group = useRef<THREE.Group>(null);
  const rings = runtime.game?.rings ?? [];
  useFrame(({ clock }) => {
    const g = runtime.game;
    group.current?.children.forEach((child, i) => {
      const ring = g?.rings[i], mesh = child as THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
      if (!g || !ring) return;
      const next = i === g.nextRing;
      mesh.visible = !ring.done && (g.mode === 'free' || i < g.nextRing + 3);
      mesh.material.color.set(next ? '#ffe66d' : '#6fe7ff');
      mesh.material.opacity = next ? 0.95 : 0.45;
      mesh.scale.setScalar(next ? 1 + Math.sin(clock.elapsedTime * 5) * 0.06 : 1);
    });
  });
  return (
    <group ref={group}>
      {rings.map((r, i) => (
        <mesh key={i} position={[r.x, r.y, r.z]} rotation={[0, r.yaw, 0]}>
          <torusGeometry args={[6, 0.45, 8, 32]} /><meshBasicMaterial transparent />
        </mesh>
      ))}
    </group>
  );
}

function Npc({ kind }: { kind: 'foe' | 'rival' }) {
  const ref = useRef<THREE.Group>(null);
  const pose = useRef<Pose>({ flap: 1, dive: 0, rest: 0, speed: 1 });
  const boss = runtime.game?.foe.boss ?? false;
  useFrame(({ clock }) => {
    const g = runtime.game, n = g?.[kind];
    if (!ref.current) return;
    ref.current.visible = !!n?.active;
    if (!n) return;
    ref.current.position.set(n.x, n.y, n.z);
    ref.current.rotation.y = n.yaw;
    pose.current.flap = Math.sin(clock.elapsedTime * 1.7) > -0.3 ? 1 : 0;
  });
  return (
    <group ref={ref} scale={kind === 'rival' ? 1.1 : boss ? 2.6 : 1.7}>
      <BirdModel skin={kind === 'rival' ? RIVAL_SKIN : boss ? BOSS_SKIN : FOE_SKIN} span={kind === 'rival' ? 1.9 : 2.6} pose={pose} />
    </group>
  );
}

/** Light pillar over the delivery target. */
function Beacon() {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const g = runtime.game;
    if (!ref.current) return;
    ref.current.visible = !!g?.carrying;
    if (g?.carrying) { const p = PERCHES[g.deliverTo]; ref.current.position.set(p.x, p.y + 30, p.z); }
  });
  return (
    <mesh ref={ref} visible={false}>
      <cylinderGeometry args={[1.5, 1.5, 60, 12, 1, true]} />
      <meshBasicMaterial color="#ffe66d" transparent opacity={0.3} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

export function Actors() {
  const popups = useGame((s) => s.popups);
  return (
    <group>
      <Items />
      <Rings />
      <Npc kind="foe" />
      <Npc kind="rival" />
      <Beacon />
      {popups.map((p) => (
        <Html key={p.id} position={[p.x, p.y + 1, p.z]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
          <div className="popup">{p.text}</div>
        </Html>
      ))}
    </group>
  );
}

export const playerSkin = () => {
  const { save } = useGame.getState();
  return BIRDS[save.bird].skins[save.skins[save.bird]];
};
