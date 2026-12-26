'use client';
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Quality } from '@/game/save';
import { BIRDS } from '@/game/birds';
import { runtime, useGame } from '@/game/store';
import { addSway, Scenery } from './Scenery';
import {
  balloonPosition, BALLOON_COUNT, CLOUD_TRAPS, HOUSES, ISLANDS, PERCHES, rng, ROCKS, terrainHeight, TREES, zoneAt,
} from '@/game/world';

type Place = (o: THREE.Object3D, i: number) => void;

function Instances({ count, place, color, geometry, cast = false, flat = true, glow = 0, sway = false }: {
  count: number; place: Place; color: (i: number) => string; geometry: THREE.BufferGeometry; cast?: boolean; flat?: boolean; glow?: number; sway?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.75, flatShading: flat, emissive: '#8fa9c9', emissiveIntensity: glow });
    if (sway) addSway(m);
    return m;
  }, [flat, glow, sway]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
      place(o, i);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.set(color(i)));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [count, place, color, geometry, material]);
  return (
    <instancedMesh key={count} ref={ref} args={[geometry, material, count]} castShadow={cast} />
  );
}

function Terrain() {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(1000, 1000, 200, 200);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color(), rand = rng(5);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), y = terrainHeight(x, z), zone = zoneAt(x, z);
      pos.setY(i, y);
      if (y < 1.6) c.set('#e4cf95');
      else if (zone === 'canyon' && Math.abs(z) < 260) c.set(['#c8643c', '#d98550', '#a94f34'][Math.floor(Math.abs(y) / 5) % 3]);
      else if (y > 62) c.set('#eef3f8');
      else if (y > 40) c.set('#8b8a86');
      else if (zone === 'sunset') c.set('#c9a94c');
      else if (zone === 'forest') c.set('#3f7d45');
      else c.set('#72b552');
      c.offsetHSL(0, 0, (rand() - 0.5) * 0.06);
      c.toArray(colors, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={1} />
    </mesh>
  );
}

const treeColor = (kind: 'pine' | 'oak') => (list: typeof TREES) => (i: number) => {
  const t = list[i];
  if (t.autumn) return ['#d9682f', '#e59a35', '#b84a32'][i % 3];
  return kind === 'pine' ? ['#2f6b46', '#3a7d4c', '#27593f'][i % 3] : ['#5fa84a', '#78b84e', '#4c9646'][i % 3];
};

function Forest({ cast }: { cast: boolean }) {
  const d = useMemo(() => {
    const pines = TREES.filter((t) => t.kind === 'pine'), oaks = TREES.filter((t) => t.kind === 'oak');
    const at = (list: typeof TREES, dy: number): Place => (o, i) => {
      const t = list[i];
      o.position.set(t.x, t.y + dy * t.s, t.z);
      o.scale.setScalar(t.s);
      o.rotation.y = i;
    };
    return {
      pines, oaks,
      trunk: new THREE.CylinderGeometry(0.3, 0.45, 3.4, 5),
      cone: new THREE.ConeGeometry(2.2, 3.6, 7),
      ball: new THREE.IcosahedronGeometry(2.5, 0),
      placeTrunk: at(TREES, 1.6), pineLow: at(pines, 4.2), pineTop: at(pines, 6.4), oakTop: at(oaks, 5),
      pineColor: treeColor('pine')(pines), oakColor: treeColor('oak')(oaks), trunkColor: () => '#6e4a2f',
    };
  }, []);
  return (
    <group>
      <Instances count={TREES.length} place={d.placeTrunk} color={d.trunkColor} geometry={d.trunk} />
      <Instances count={d.pines.length} place={d.pineLow} color={d.pineColor} geometry={d.cone} cast={cast} />
      <Instances count={d.pines.length} place={d.pineTop} color={d.pineColor} geometry={d.cone} cast={cast} />
      <Instances count={d.oaks.length} place={d.oakTop} color={d.oakColor} geometry={d.ball} cast={cast} />
    </group>
  );
}

function scatterPoints(seed: number, count: number) {
  const rand = rng(seed), pts: { x: number; y: number; z: number; s: number }[] = [];
  while (pts.length < count) {
    const x = (rand() - 0.5) * 520, z = (rand() - 0.5) * 520, y = terrainHeight(x, z);
    if (y > 1.5 && y < 30) pts.push({ x, y, z, s: 0.6 + rand() });
  }
  return pts;
}

function GroundCover({ quality }: { quality: Quality }) {
  const grassCount = quality === 'high' ? 7000 : quality === 'medium' ? 3500 : 900;
  const d = useMemo(() => {
    const grass = scatterPoints(31, grassCount), flowers = scatterPoints(77, Math.floor(grassCount / 5));
    return {
      grass, flowers,
      blade: new THREE.ConeGeometry(0.35, 1.3, 3),
      bloom: new THREE.OctahedronGeometry(0.35, 0),
      rock: new THREE.DodecahedronGeometry(1, 0),
      placeGrass: ((o, i) => { const p = grass[i]; o.position.set(p.x, p.y + 0.5 * p.s, p.z); o.scale.setScalar(p.s); }) as Place,
      placeFlower: ((o, i) => { const p = flowers[i]; o.position.set(p.x, p.y + 0.6, p.z); o.scale.setScalar(p.s); }) as Place,
      placeRock: ((o, i) => { const r = ROCKS[i]; o.position.set(r.x, r.y, r.z); o.scale.set(r.r, r.r * 0.85, r.r); o.rotation.set(i, i * 2, 0); }) as Place,
      grassColor: (i: number) => (i % 3 ? '#67a845' : '#8cc152'),
      flowerColor: (i: number) => ['#ff7aa2', '#ffd166', '#f4f1ff', '#9d8cff'][i % 4],
      rockColor: (i: number) => (zoneAt(ROCKS[i].x, ROCKS[i].z) === 'canyon' ? '#b7694a' : '#8d918f'),
    };
  }, [grassCount]);
  return (
    <group>
      <Instances count={d.grass.length} place={d.placeGrass} color={d.grassColor} geometry={d.blade} sway />
      <Instances count={d.flowers.length} place={d.placeFlower} color={d.flowerColor} geometry={d.bloom} sway />
      <Instances count={ROCKS.length} place={d.placeRock} color={d.rockColor} geometry={d.rock} />
    </group>
  );
}

function Structures() {
  return (
    <group>
      {ISLANDS.map((i, k) => (
        <group key={k} position={[i.x, i.y, i.z]}>
          <mesh position={[0, -0.6, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[i.r, i.r * 0.9, 1.2, 11]} /><meshStandardMaterial color="#6fbf55" flatShading />
          </mesh>
          <mesh position={[0, -7.2, 0]} rotation={[Math.PI, 0, 0]} castShadow>
            <coneGeometry args={[i.r * 0.9, 12, 9]} /><meshStandardMaterial color="#8a6248" emissive="#4a2f20" emissiveIntensity={0.6} flatShading />
          </mesh>
        </group>
      ))}
      {HOUSES.map((h, k) => (
        <group key={k} position={[h.x, h.y, h.z]} rotation={[0, h.rot, 0]}>
          <mesh position={[0, 2, 0]} castShadow receiveShadow><boxGeometry args={[5, 4, 4.4]} /><meshStandardMaterial color="#f3e3c3" flatShading /></mesh>
          <mesh position={[0, 5.4, 0]} rotation={[0, Math.PI / 4, 0]} castShadow><coneGeometry args={[4.4, 3, 4]} /><meshStandardMaterial color={k % 2 ? '#c4553d' : '#47698f'} flatShading /></mesh>
          <mesh position={[0, 1.2, 2.22]}><boxGeometry args={[1.1, 2.4, 0.1]} /><meshStandardMaterial color="#7a4a2b" /></mesh>
          {[-1.6, 1.6].map((x) => (
            <mesh key={x} position={[x, 2.3, 2.22]}><boxGeometry args={[0.9, 0.9, 0.1]} /><meshStandardMaterial color="#ffd98a" emissive="#ffb84d" emissiveIntensity={0.7} /></mesh>
          ))}
        </group>
      ))}
      {PERCHES.map((p, k) => (
        <group key={k} position={[p.x, p.y - 1, p.z]}>
          {k >= ISLANDS.length && (
            <mesh position={[0, -4.5, 0]} castShadow><cylinderGeometry args={[0.2, 0.45, 9, 6]} /><meshStandardMaterial color="#7a5335" flatShading /></mesh>
          )}
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[1.3, 0.45, 6, 12]} /><meshStandardMaterial color="#b08a4f" flatShading /></mesh>
          <mesh position={[0, -0.25, 0]}><cylinderGeometry args={[1.3, 1.1, 0.3, 10]} /><meshStandardMaterial color="#8d6c3c" flatShading /></mesh>
        </group>
      ))}
    </group>
  );
}

function Clouds({ quality }: { quality: Quality }) {
  const groups = quality === 'low' ? 14 : 30;
  const night = useGame((s) => BIRDS[s.save.bird].night);
  const ref = useRef<THREE.Group>(null);
  const d = useMemo(() => {
    const rand = rng(91), puffs: { x: number; y: number; z: number; s: number }[] = [];
    for (let g = 0; g < groups; g++) {
      const cx = (rand() - 0.5) * 850, cz = (rand() - 0.5) * 850, cy = 120 + rand() * 80;
      for (let p = 0; p < 6; p++) puffs.push({ x: cx + p * 7 - 18 + rand() * 6, y: cy + rand() * 4, z: cz + rand() * 14, s: 5 + rand() * 7 });
    }
    return {
      puffs,
      geo: new THREE.IcosahedronGeometry(1, 1),
      place: ((o, i) => { const p = puffs[i]; o.position.set(p.x, p.y, p.z); o.scale.set(p.s * 1.4, p.s * 0.7, p.s); }) as Place,
      color: () => '#ffffff',
    };
  }, [groups]);
  useFrame(({ clock }) => { if (ref.current) ref.current.rotation.y = clock.elapsedTime * 0.004; });
  return (
    <group ref={ref}>
      <Instances count={d.puffs.length} place={d.place} color={d.color} geometry={d.geo} flat={false} glow={night ? 0.05 : 0.45} />
    </group>
  );
}

function Hazards() {
  const balloons = useRef<THREE.Group>(null);
  const storms = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = runtime.game?.time ?? clock.elapsedTime;
    balloons.current?.children.forEach((b, i) => { const p = balloonPosition(i, t); b.position.set(p.x, p.y, p.z); });
    storms.current?.children.forEach((s, i) => { s.rotation.y = clock.elapsedTime * 0.2 + i; });
  });
  return (
    <group>
      <group ref={balloons}>
        {Array.from({ length: BALLOON_COUNT }, (_, i) => (
          <group key={i}>
            <mesh scale={[5, 6, 5]} castShadow><icosahedronGeometry args={[1, 2]} /><meshStandardMaterial color={['#ff6b5e', '#ffc145', '#8e7dff', '#2ec4b6'][i]} flatShading /></mesh>
            <mesh position={[0, 5.9, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[1.7, 0.25, 6, 20]} /><meshStandardMaterial color="#fff3c4" emissive="#ffd666" emissiveIntensity={0.7} /></mesh>
            <mesh position={[0, -8.2, 0]}><boxGeometry args={[2, 1.5, 2]} /><meshStandardMaterial color="#7a5335" /></mesh>
            <mesh position={[0, -6.5, 0]}><cylinderGeometry args={[1.6, 0.9, 2, 4, 1, true]} /><meshBasicMaterial color="#4a3a2a" wireframe /></mesh>
          </group>
        ))}
      </group>
      <group ref={storms}>
        {CLOUD_TRAPS.map((c, i) => (
          <group key={i} position={[c.x, c.y, c.z]}>
            {[0, 1, 2, 3, 4].map((k) => (
              <mesh key={k} position={[Math.cos(k * 1.26) * c.r * 0.45, (k % 2) * 2, Math.sin(k * 1.26) * c.r * 0.45]} scale={c.r * 0.5}>
                <icosahedronGeometry args={[1, 1]} /><meshStandardMaterial color="#4d5470" transparent opacity={0.6} depthWrite={false} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    </group>
  );
}

/** Background butterflies, drifting leaves and a distant flock. */
function Life({ quality }: { quality: Quality }) {
  const count = quality === 'low' ? 30 : 90;
  const ref = useRef<THREE.InstancedMesh>(null);
  const flock = useRef<THREE.Group>(null);
  const seeds = useMemo(() => {
    const rand = rng(123);
    return Array.from({ length: 90 }, () => ({ x: (rand() - 0.5) * 70, y: rand() * 26 - 10, z: (rand() - 0.5) * 70, p: rand() * 9 }));
  }, []);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime, mesh = ref.current, s = runtime.game?.s ?? { x: 0, y: 40, z: 150 };
    if (mesh) {
      const wrap = (v: number, c: number) => c + ((((v - c) % 70) + 105) % 70) - 35;
      for (let i = 0; i < count; i++) {
        const p = seeds[i];
        o.position.set(wrap(p.x + t * 1.5, s.x), s.y + p.y + Math.sin(t * 2 + p.p), wrap(p.z, s.z));
        o.rotation.set(t * 2 + p.p, p.p, Math.sin(t * 9 + p.p));
        o.scale.set(0.28, 0.02, 0.18);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    flock.current?.children.forEach((bird, i) => {
      const a = t * 0.08 + i * 0.09;
      bird.position.set(Math.cos(a) * 170 + (i % 3) * 5, 95 + Math.sin(t + i) * 3 + (i % 4) * 3, Math.sin(a) * 170);
      bird.rotation.y = -a;
      bird.children[0].rotation.z = Math.sin(t * 7 + i) * 0.5;
      bird.children[1].rotation.z = -Math.sin(t * 7 + i) * 0.5;
    });
  });
  return (
    <group>
      <instancedMesh key={count} ref={ref} args={[undefined, undefined, count]} frustumCulled={false}>
        <boxGeometry /><meshBasicMaterial color="#ffd27f" />
      </instancedMesh>
      <group ref={flock}>
        {Array.from({ length: 9 }, (_, i) => (
          <group key={i}>
            {[-1, 1].map((x) => (
              <group key={x}><mesh position={[x * 1.3, 0, 0]}><boxGeometry args={[2.6, 0.1, 0.7]} /><meshBasicMaterial color="#38435c" /></mesh></group>
            ))}
          </group>
        ))}
      </group>
    </group>
  );
}

export function Environment({ quality }: { quality: Quality }) {
  return (
    <group>
      <Terrain />
      <Scenery quality={quality} />
      <Forest cast={quality === 'high'} />
      <GroundCover quality={quality} />
      <Structures />
      <Clouds quality={quality} />
      <Hazards />
      <Life quality={quality} />
    </group>
  );
}
