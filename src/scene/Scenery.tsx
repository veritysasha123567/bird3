'use client';
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Quality } from '@/game/save';
import { runtime } from '@/game/store';
import { FLOWERS, GROVE, ISLANDS, rng, SNAGS, terrainHeight, WATER_LEVEL } from '@/game/world';

/** Shared clock for every animated shader. */
export const shaderTime = { value: 0 };

/** Bends instanced vegetation in the vertex shader: the tip moves, the base stays put. */
export function addSway(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shaderTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float phase = instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.27;
       float tip = clamp(position.y + 0.65, 0.0, 1.3);
       transformed.x += sin(uTime * 1.8 + phase) * 0.22 * tip;
       transformed.z += cos(uTime * 1.3 + phase) * 0.14 * tip;`,
    );
  };
  material.customProgramCacheKey = () => 'sway';
}

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function Water() {
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: '#27a3c9', transparent: true, opacity: 0.84, roughness: 0.25, metalness: 0.25 });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = shaderTime;
      shader.vertexShader = 'varying vec3 vWorld;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = 'uniform float uTime; varying vec3 vWorld;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         vec2 w = vWorld.xz + 4.0 * vec2(sin(vWorld.z * 0.11 + uTime * 0.4), sin(vWorld.x * 0.09 - uTime * 0.35));
         float a = sin(w.x * 0.21 + uTime * 1.1) + sin(w.y * 0.27 - uTime * 0.9) + sin((w.x + w.y) * 0.13 + uTime * 0.6);
         float ripple = smoothstep(1.5, 3.0, a);
         float h = fract(sin(dot(floor(w * 0.8), vec2(12.9898, 78.233))) * 43758.5453);
         float glint = step(0.985, h) * smoothstep(0.85, 1.0, sin(uTime * 2.0 + h * 400.0)) * smoothstep(0.45, 0.1, length(fract(w * 0.8) - 0.5));
         totalEmissiveRadiance += vec3(0.04, 0.09, 0.1) * ripple + vec3(0.7) * glint;`,
      );
    };
    return m;
  }, []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, WATER_LEVEL, 0]} material={material} receiveShadow>
      <planeGeometry args={[1000, 1000]} />
    </mesh>
  );
}

/** Ribbons of water falling from three floating islands, with mist where they fade out. */
function Waterfalls() {
  const material = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: shaderTime },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv;
      void main(){
        float streak = sin(vUv.x * 38.0 + sin(vUv.x * 11.0) * 3.0) * 0.5 + 0.5;
        float flow = fract(vUv.y * 4.0 + uTime * 1.4 + streak);
        float alpha = (0.35 + 0.45 * smoothstep(0.2, 1.0, flow)) * smoothstep(0.0, 0.45, vUv.y) * smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        gl_FragColor = vec4(mix(vec3(0.55, 0.85, 0.95), vec3(1.0), flow * streak), alpha);
      }`,
  }), []);
  const mist = useMemo(radialTexture, []);
  return (
    <group>
      {[0, 2, 4].map((i) => {
        const is = ISLANDS[i];
        return (
          <group key={i} position={[is.x, is.y, is.z + is.r + 0.1]}>
            <mesh position={[0, -14, 0]} material={material}><planeGeometry args={[5, 28]} /></mesh>
            <sprite position={[0, -27, 0]} scale={[14, 9, 1]}><spriteMaterial map={mist} transparent opacity={0.5} depthWrite={false} /></sprite>
          </group>
        );
      })}
    </group>
  );
}

const PETALS = ['#ff5fb0', '#ffb000', '#b06bff', '#ff6b4a'];

/** Nectar flowers, four draw calls for the whole set. The halo goes dark after a visit. */
function NectarFlowers() {
  const stems = useRef<THREE.InstancedMesh>(null);
  const petals = useRef<THREE.InstancedMesh>(null);
  const centers = useRef<THREE.InstancedMesh>(null);
  const halos = useRef<THREE.Points>(null);
  const glow = useMemo(radialTexture, []);
  const color = useMemo(() => new THREE.Color(), []);
  const { positions, colors } = useMemo(() => ({
    positions: new Float32Array(FLOWERS.flatMap((f) => [f.x, f.y + 0.2, f.z])),
    colors: new Float32Array(FLOWERS.length * 3),
  }), []);

  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    FLOWERS.forEach((f, i) => {
      o.rotation.set(0, 0, 0);
      o.scale.set(1, 1, 1);
      o.position.set(f.x, f.y - 1.6, f.z); o.updateMatrix(); stems.current?.setMatrixAt(i, o.matrix);
      o.position.set(f.x, f.y + 0.1, f.z); o.updateMatrix(); centers.current?.setMatrixAt(i, o.matrix);
      color.set(PETALS[i % 4]);
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        o.position.set(f.x + Math.cos(a) * 0.65, f.y, f.z + Math.sin(a) * 0.65);
        o.rotation.set(0, -a, 0.35);
        o.scale.set(0.6, 0.14, 0.38);
        o.updateMatrix();
        petals.current?.setMatrixAt(i * 6 + k, o.matrix);
        petals.current?.setColorAt(i * 6 + k, color);
      }
    });
    for (const mesh of [stems.current, petals.current, centers.current]) mesh?.computeBoundingSphere();
  }, [color]);

  useFrame(() => {
    const attr = halos.current?.geometry.attributes.color;
    if (!attr) return;
    FLOWERS.forEach((_, i) => {
      const full = !runtime.game || runtime.game.nectar[i] <= 0;
      color.set(PETALS[i % 4]).multiplyScalar(full ? 0.65 + Math.sin(shaderTime.value * 3 + i) * 0.2 : 0); // additive: black is invisible
      attr.setXYZ(i, color.r, color.g, color.b);
    });
    attr.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={stems} args={[undefined, undefined, FLOWERS.length]}>
        <cylinderGeometry args={[0.1, 0.16, 3.2, 5]} /><meshStandardMaterial color="#3f8f4a" />
      </instancedMesh>
      <instancedMesh ref={petals} args={[undefined, undefined, FLOWERS.length * 6]}>
        <sphereGeometry args={[1, 8, 6]} /><meshStandardMaterial emissive="#3a1430" />
      </instancedMesh>
      <instancedMesh ref={centers} args={[undefined, undefined, FLOWERS.length]}>
        <sphereGeometry args={[0.34, 8, 6]} /><meshStandardMaterial color="#ffe066" emissive="#ffcc00" emissiveIntensity={0.8} />
      </instancedMesh>
      <points ref={halos}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[colors, 3]} />
        </bufferGeometry>
        <pointsMaterial map={glow} size={4.5} vertexColors transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </points>
    </group>
  );
}

function Butterflies({ quality }: { quality: Quality }) {
  const count = quality === 'low' ? 8 : 24;
  const ref = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const wing = useMemo(() => new THREE.ShapeGeometry(new THREE.Shape(
    [[0, -0.15], [0.6, -0.35], [0.5, 0.3], [0, 0.15]].map(([x, y]) => new THREE.Vector2(x, y)),
  )).rotateX(Math.PI / 2), []);
  useLayoutEffect(() => {
    const c = new THREE.Color();
    for (let i = 0; i < count * 2; i++) ref.current?.setColorAt(i, c.set(PETALS[((i >> 1) + 1) % 4]));
  }, [count]);
  useFrame(() => {
    const mesh = ref.current, t = shaderTime.value;
    if (!mesh) return;
    for (let i = 0; i < count; i++) {
      const f = FLOWERS[(i * 7) % FLOWERS.length], a = t * (0.6 + (i % 3) * 0.25) + i;
      for (let k = 0; k < 2; k++) {
        const side = k ? 1 : -1;
        o.position.set(f.x + Math.cos(a) * 2.6, f.y + 1.2 + Math.sin(t * 2 + i) * 0.6, f.z + Math.sin(a) * 2.6);
        o.rotation.set(0, -a, side * Math.sin(t * 14 + i) * 0.9, 'YXZ');
        o.scale.set(side, 1, 1);
        o.updateMatrix();
        mesh.setMatrixAt(i * 2 + k, o.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh key={count} ref={ref} args={[wing, undefined, count * 2]} frustumCulled={false}>
      <meshBasicMaterial side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

function Fireflies({ quality }: { quality: Quality }) {
  const points = useRef<THREE.Points>(null);
  const count = quality === 'low' ? 60 : 220;
  const map = useMemo(radialTexture, []);
  const { base, positions } = useMemo(() => {
    const rand = rng(61), base = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * GROVE.r;
      const x = GROVE.x + Math.cos(a) * d, z = GROVE.z + Math.sin(a) * d;
      base.set([x, Math.max(0, terrainHeight(x, z)) + 1 + rand() * 14, z], i * 3);
    }
    return { base, positions: base.slice() };
  }, [count]);
  useFrame(() => {
    const attr = points.current?.geometry.attributes.position;
    if (!attr) return;
    const t = shaderTime.value;
    for (let i = 0; i < count; i++) attr.setXYZ(i, base[i * 3] + Math.sin(t * 0.7 + i) * 1.5, base[i * 3 + 1] + Math.sin(t * 1.1 + i * 2), base[i * 3 + 2] + Math.cos(t * 0.6 + i) * 1.5);
    attr.needsUpdate = true;
  });
  return (
    <points key={count} ref={points} frustumCulled={false}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry>
      <pointsMaterial map={map} color="#d8ff6a" size={1.2} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
    </points>
  );
}

/** Soft additive shafts standing in the clearings. Cheap stand-in for volumetric light. */
function LightShafts() {
  const material = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec2 vUv; void main(){ float edge = sin(vUv.x * 3.14159); gl_FragColor = vec4(1.0, 0.9, 0.65, 0.055 * edge * edge * sin(vUv.y * 3.14159)); }',
  }), []);
  const shafts: [number, number][] = [[-40, -120], [30, -150], [-110, 40], [90, 130], [-190, -20], [60, -40]];
  return (
    <group>
      {shafts.map(([x, z], i) => (
        <mesh key={i} position={[x, 55, z]} rotation={[0.25, i, 0.4]} material={material}><planeGeometry args={[9 + (i % 3) * 5, 120]} /></mesh>
      ))}
    </group>
  );
}

function Snags() {
  return (
    <group>
      {SNAGS.map((s, i) => (
        <group key={i} position={[s.x, s.y, s.z]} rotation={[0, i, 0]}>
          <mesh position={[0, 5.5, 0]} castShadow><cylinderGeometry args={[0.25, 0.8, 11, 6]} /><meshStandardMaterial color="#6b5446" flatShading /></mesh>
          {[[4.5, 1], [7, -1], [9, 1]].map(([y, side]) => (
            <mesh key={y} position={[side * 1.3, y, 0]} rotation={[0, 0, -side * 1.1]}><coneGeometry args={[0.28, 3.2, 5]} /><meshStandardMaterial color="#5a463a" flatShading /></mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

export function Scenery({ quality }: { quality: Quality }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => { ref.current?.updateMatrixWorld(); }, []);
  useFrame((_, dt) => { shaderTime.value += Math.min(dt, 0.05); });
  return (
    <group ref={ref}>
      <Water />
      <NectarFlowers />
      <Butterflies quality={quality} />
      <Waterfalls />
      <Snags />
      <Fireflies quality={quality} />
      {quality !== 'low' && <LightShafts />}
    </group>
  );
}
