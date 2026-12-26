'use client';
import { useFrame } from '@react-three/fiber';
import { MutableRefObject, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { BirdId, Skin } from '@/game/birds';
import { damp } from '@/game/physics';

export interface Pose { flap: number; dive: number; rest: number; speed: number }

function wingShape(points: [number, number][]) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false });
  g.rotateX(Math.PI / 2); // shape Y becomes +Z (towards the tail)
  return g;
}

/** Model faces -Z. `pose` is mutated by the owner and read each frame. */
export function BirdModel({ skin, span, pose, species }: { skin: Skin; span: number; pose: MutableRefObject<Pose>; species?: BirdId }) {
  const owl = species === 'owl', hum = species === 'hummingbird', sparrow = species === 'sparrow';
  const falcon = species === 'falcon', eagle = species === 'eagle';
  const discs = useRef<THREE.Group>(null);
  const folded = useRef<THREE.Group>(null);
  const wings = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const tips = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const tail = useRef<THREE.Group>(null);
  const phase = useRef(0);
  const { inner, outer } = useMemo(() => ({
    inner: wingShape([[0, -0.35], [span * 0.45, -0.3], [span * 0.45, 0.42], [0, 0.5]]),
    outer: wingShape(species === 'falcon' // long pointed tips
      ? [[0, -0.3], [span * 0.45, 0], [span * 0.72, 0.62], [span * 0.25, 0.32], [0, 0.36]]
      : species === 'eagle' // broad wing with finger feathers
        ? [[0, -0.35], [span * 0.5, -0.2], [span * 0.62, -0.05], [span * 0.5, 0.02], [span * 0.65, 0.14], [span * 0.5, 0.2], [span * 0.63, 0.35], [span * 0.45, 0.36], [span * 0.52, 0.53], [span * 0.2, 0.48], [0, 0.5]]
        : [[0, -0.3], [span * 0.55, 0.05], [span * 0.62, 0.3], [span * 0.4, 0.3], [span * 0.45, 0.48], [span * 0.2, 0.34], [0, 0.42]]),
  }), [span, species]);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    const p = pose.current;
    phase.current += dt * (p.flap > 0 ? (hum ? 95 : 18) : 2.6);
    const beat = Math.sin(phase.current) * (p.flap > 0 ? 0.85 : 0.07);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const w = wings[i].current, t = tips[i].current;
      if (!w || !t) continue;
      w.visible = !p.rest;
      const lift = p.dive ? 0.25 : 0.1 + beat;
      const sweep = p.dive ? -0.95 : -0.05;
      w.rotation.z = damp(w.rotation.z, side * lift, p.flap > 0 ? 30 : 8, dt);
      w.rotation.y = damp(w.rotation.y, side * sweep, 8, dt);
      t.rotation.z = damp(t.rotation.z, side * (p.dive ? -0.1 : beat * 0.8), p.flap > 0 ? 30 : 8, dt);
    }
    if (folded.current) folded.current.visible = p.rest === 1;
    if (discs.current) discs.current.visible = !p.rest;
    if (tail.current) tail.current.rotation.x = damp(tail.current.rotation.x, p.dive ? -0.15 : p.flap > 0 ? 0.25 : 0.05, 6, dt);
  });

  const mat = (color: string) => <meshStandardMaterial color={color} roughness={0.75} flatShading />;
  return (
    <group>
      <mesh scale={[0.42, 0.4, 0.9]} castShadow><icosahedronGeometry args={[1, 2]} />{mat(skin.body)}</mesh>
      <mesh position={[0, -0.12, -0.1]} scale={[0.36, 0.32, 0.68]}><icosahedronGeometry args={[1, 2]} />{mat(skin.belly)}</mesh>
      <group position={[0, 0.28, -0.82]}>
        <mesh scale={owl ? 0.42 : 0.31} castShadow><icosahedronGeometry args={[1, 2]} />{mat(owl || hum ? skin.body : skin.belly)}</mesh>
        <mesh position={[0, -0.03, owl ? -0.45 : hum ? -0.8 : -0.42]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[hum ? 0.06 : sparrow || eagle ? 0.14 : 0.11, owl || sparrow ? 0.22 : hum ? 1.1 : 0.36, 6]} />{mat(skin.beak)}
        </mesh>
        {eagle && <mesh position={[0, -0.11, -0.56]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.07, 0.2, 5]} />{mat(skin.beak)}</mesh>}
        {(sparrow || falcon) && <mesh position={[0, 0.17, 0.02]} scale={[0.29, 0.17, 0.3]}><icosahedronGeometry args={[1, 1]} />{mat(skin.wing)}</mesh>}
        {sparrow && <mesh position={[0, -0.18, -0.21]} scale={[0.13, 0.11, 0.1]}><icosahedronGeometry args={[1, 1]} />{mat('#2b211c')}</mesh>}
        {falcon && [-1, 1].map((x) => (
          <mesh key={x} position={[x * 0.24, -0.1, -0.17]} rotation={[0.35, 0, 0]}><boxGeometry args={[0.07, 0.24, 0.1]} />{mat(skin.wing)}</mesh>
        ))}
        {[-1, 1].map((x) => (
          <group key={x} position={[x * (owl ? 0.17 : 0.2), 0.08, owl ? -0.36 : -0.22]}>
            {owl && <mesh><sphereGeometry args={[0.13, 10, 8]} /><meshStandardMaterial color="#ffd54a" emissive="#ffb300" emissiveIntensity={0.8} /></mesh>}
            <mesh position={[x * 0.02, 0, owl ? -0.11 : 0]}><sphereGeometry args={[0.055, 8, 6]} /><meshBasicMaterial color="#111" /></mesh>
          </group>
        ))}
        {owl && [-1, 1].map((x) => (
          <mesh key={x} position={[x * 0.26, 0.38, 0]} rotation={[0, 0, -x * 0.4]}><coneGeometry args={[0.09, 0.26, 4]} />{mat(skin.wing)}</mesh>
        ))}
      </group>
      {[-1, 1].map((side, i) => (
        <group key={side} position={[side * 0.3, 0.1, -0.15]} ref={wings[i]}>
          <group scale={[side, 1, 1]}>
            <mesh geometry={inner} castShadow><meshStandardMaterial color={skin.wing} side={THREE.DoubleSide} flatShading /></mesh>
          </group>
          <group position={[side * span * 0.45, 0, 0]} ref={tips[i]}>
            <group scale={[side, 1, 1]}>
              <mesh geometry={outer} castShadow><meshStandardMaterial color={skin.body} side={THREE.DoubleSide} flatShading /></mesh>
            </group>
          </group>
        </group>
      ))}
      <group ref={folded} visible={false}>
        {[-1, 1].map((x) => (
          <group key={x} position={[x * 0.39, 0.06, 0.16]} rotation={[0.08, x * 0.1, 0]}>
            <mesh scale={[0.09, 0.24, 0.66]} castShadow><icosahedronGeometry args={[1, 1]} />{mat(skin.wing)}</mesh>
            <mesh position={[0, -0.02, 0.6]} rotation={[Math.PI / 2, 0, 0]} scale={[0.3, 1, 1]}><coneGeometry args={[0.14, 0.45, 4]} />{mat(skin.wing)}</mesh>
          </group>
        ))}
      </group>
      {hum && <group ref={discs}>{[-1, 1].map((x) => (
        <mesh key={x} position={[x * 0.75, 0.15, -0.1]} rotation={[-Math.PI / 2, 0, 0]} scale={[0.75, 0.5, 1]}>
          <circleGeometry args={[1, 20]} />
          <meshBasicMaterial color={skin.belly} transparent opacity={0.3} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}</group>}
      <group ref={tail} position={[0, 0.02, 0.75]}>
        {[-2, -1, 0, 1, 2].map((k) => (
          <group key={k} rotation={[0, k * 0.2, 0]}>
            <mesh position={[0, 0, 0.35]} castShadow><boxGeometry args={[0.16, 0.04, 0.7]} />{mat(eagle ? skin.belly : k % 2 ? skin.body : skin.wing)}</mesh>
          </group>
        ))}
      </group>
      {[-0.15, 0.15].map((x) => (
        <mesh key={x} position={[x, -0.42, 0.25]} rotation={[0.9, 0, 0]}><cylinderGeometry args={[0.03, 0.03, 0.28, 5]} />{mat(skin.beak)}</mesh>
      ))}
    </group>
  );
}
