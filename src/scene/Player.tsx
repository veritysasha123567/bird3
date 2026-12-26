'use client';
import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { audio } from '@/game/audio';
import { BIRDS } from '@/game/birds';
import { input, readFlightInput } from '@/game/input';
import { clamp, damp } from '@/game/physics';
import { runtime, useGame } from '@/game/store';
import { floorAt, GROVE, smoothstep } from '@/game/world';
import { playerSkin } from './Actors';
import { BirdModel, Pose } from './BirdModel';

const STEP = 1 / 60;
const POOL = 420;

interface Particle { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number; gravity: number }

const SKY = {
  day: { top: '#3b8fe0', bottom: '#cdeaff', sun: '#fff1d6', intensity: 2.2 },
  sunset: { top: '#4b4a9a', bottom: '#ffb27a', sun: '#ff9d5c', intensity: 2 },
  night: { top: '#050b24', bottom: '#24396b', sun: '#9db8ff', intensity: 0.9 },
};

/** Fixed-step loop, player bird, camera, particles, sky and lights. */
export function Player() {
  const quality = useGame((s) => s.save.settings.quality);
  const bird = useGame((s) => s.save.bird);
  useGame((s) => s.save.skins);
  const def = BIRDS[bird];
  const { camera, scene } = useThree();
  const body = useRef<THREE.Group>(null);
  const blob = useRef<THREE.Mesh>(null);
  const sky = useRef<THREE.Mesh>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const particlesRef = useRef<THREE.InstancedMesh>(null);
  const pose = useRef<Pose>({ flap: 0, dive: 0, rest: 0, speed: 0 });
  const acc = useRef(0);
  const shake = useRef(0);
  const sunsetMix = useRef(0);
  const groveMix = useRef(0);
  const trailTimer = useRef(0);
  const particles = useRef<Particle[]>(Array.from({ length: POOL }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 0, gravity: 0 })));
  const cursor = useRef(0);
  const tmp = useMemo(() => ({ o: new THREE.Object3D(), c: new THREE.Color(), a: new THREE.Color(), b: new THREE.Color(), v: new THREE.Vector3(), look: new THREE.Vector3() }), []);
  const skyMaterial = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() }, night: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform float night; varying vec3 vDir;
      void main(){
        vec3 col = mix(bottom, top, smoothstep(0.0, 0.55, vDir.y));
        float sun = max(dot(vDir, normalize(vec3(-0.45, 0.35, -0.8))), 0.0);
        col += pow(sun, mix(350.0, 900.0, night)) * mix(vec3(1.0, 0.95, 0.8), vec3(0.8, 0.86, 1.0), night) + (1.0 - night) * pow(sun, 12.0) * vec3(0.25, 0.18, 0.08);
        vec3 cell = floor(vDir * 160.0);
        float star = step(0.9975, fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453));
        col += night * star * smoothstep(0.05, 0.3, vDir.y);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }), []);

  // Instance colours must exist before the first render, or the shader is compiled without them.
  useLayoutEffect(() => {
    const mesh = particlesRef.current;
    if (!mesh) return;
    for (let i = 0; i < POOL; i++) {
      mesh.setColorAt(i, tmp.c.set('#fff'));
      mesh.setMatrixAt(i, tmp.o.matrix.makeScale(0, 0, 0));
    }
  }, [tmp]);

  const emit = (x: number, y: number, z: number, color: string, count: number, spread: number, size = 0.2, gravity = 9) => {
    const mesh = particlesRef.current;
    if (!mesh) return;
    for (let n = 0; n < count; n++) {
      const i = (cursor.current = (cursor.current + 1) % POOL);
      const p = particles.current[i];
      p.x = x; p.y = y; p.z = z;
      p.vx = (Math.random() - 0.5) * spread; p.vy = (Math.random() - 0.4) * spread; p.vz = (Math.random() - 0.5) * spread;
      p.life = 0.5 + Math.random() * 0.6; p.size = size * (0.6 + Math.random()); p.gravity = gravity;
      mesh.setColorAt(i, tmp.c.set(color));
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  useFrame((_, delta) => {
    const g = runtime.game;
    const st = useGame.getState();
    const dt = Math.min(delta, 0.1);
    const playing = st.screen === 'playing' && !!g;

    if (playing && g) {
      acc.current = Math.min(acc.current + dt, STEP * 6);
      const settings = st.save.settings;
      while (acc.current >= STEP) {
        g.step(STEP, readFlightInput(settings.invertY, settings.sensitivity), input.interact);
        input.interact = false;
        acc.current -= STEP;
      }
      for (const e of g.events.splice(0)) {
        if (e.type === 'sfx') audio.play(e.sfx);
        else if (e.type === 'burst') emit(e.x, e.y, e.z, e.color, e.count, e.spread);
        else if (e.type === 'popup') st.addPopup(e);
        else if (e.type === 'toast') st.showToast(e.text);
        else shake.current = Math.max(shake.current, e.amount);
      }
      if (g.result) st.end(g.result);
    }

    // Interpolate between the last two physics states so motion stays smooth at any refresh rate.
    const alpha = acc.current / STEP;
    const s = g?.s, q = g?.prev;
    const x = s && q ? q.x + (s.x - q.x) * alpha : 0;
    const y = s && q ? q.y + (s.y - q.y) * alpha : 45 + Math.sin(performance.now() / 900) * 0.6;
    const z = s && q ? q.z + (s.z - q.z) * alpha : 150;
    const yaw = s && q ? q.yaw + Math.atan2(Math.sin(s.yaw - q.yaw), Math.cos(s.yaw - q.yaw)) * alpha : 0;

    if (body.current) {
      body.current.position.set(x, y, z);
      body.current.rotation.set(s?.pitch ?? 0, yaw, s?.roll ?? 0, 'YXZ');
      body.current.scale.setScalar(def.scale);
      body.current.visible = !g || g.invulnerable <= 0 || g.time < 2 || Math.floor(g.invulnerable * 12) % 2 === 0;
    }
    pose.current.flap = g ? s!.flapAnim : Math.sin(performance.now() / 700) > 0.2 ? 1 : 0;
    pose.current.dive = g?.diving ? 1 : 0;
    pose.current.rest = g?.resting() ? 1 : 0;
    if (def.stats.hover && !g?.resting()) pose.current.flap = 1;
    audio.hum(playing && def.stats.hover && !g?.resting() ? (s?.hovering ? 1 : 0.55) : 0);

    const floor = floorAt(x, y, z);
    if (blob.current) {
      blob.current.visible = quality === 'low'; // higher presets cast a real shadow; two would disagree
      const h = y - floor;
      blob.current.position.set(x, floor + 0.25, z);
      blob.current.scale.setScalar(def.scale * (1 + h * 0.03));
      (blob.current.material as THREE.MeshBasicMaterial).opacity = clamp(0.35 - h * 0.004, 0.06, 0.35);
    }

    const speed01 = g && s ? clamp((s.speed - g.stats.cruise) / (g.stats.maxSpeed - g.stats.cruise), 0, 1) : 0;
    if (playing && g && s) {
      audio.wind(clamp(s.speed / g.stats.maxSpeed, 0, 1));
      trailTimer.current -= dt;
      if ((speed01 > 0.2 || g.diving) && !g.resting() && trailTimer.current <= 0) {
        trailTimer.current = 0.03;
        const c = Math.cos(yaw), sn = Math.sin(yaw), half = def.wingSpan * def.scale;
        for (const side of [-half, half]) emit(x + c * side, y, z - sn * side, '#ffffff', 1, 0.4, 0.14, 0);
      }
    }

    // Camera: spring follow behind the bird, with a free-look offset that eases back.
    input.lookIdle += dt;
    if (input.lookIdle > 1.6) { input.lookX = damp(input.lookX, 0, 2.5, dt); input.lookY = damp(input.lookY, 0, 2.5, dt); }
    const menu = st.screen === 'menu';
    const camYaw = yaw + (menu ? 2.5 + Math.sin(performance.now() / 6000) * 0.35 : input.lookX);
    const dist = (menu ? 8 : 9.5) * (0.6 + def.scale * 0.4) + speed01 * 2;
    const elevation = clamp(0.24 + input.lookY - (s?.pitch ?? 0) * 0.5, -0.45, 1.25);
    tmp.v.set(x + Math.sin(camYaw) * Math.cos(elevation) * dist, y + Math.sin(elevation) * dist + 0.6, z + Math.cos(camYaw) * Math.cos(elevation) * dist);
    tmp.v.y = Math.max(tmp.v.y, floorAt(tmp.v.x, tmp.v.y, tmp.v.z) + 1.2);
    if (camera.position.distanceTo(tmp.v) > 60) camera.position.copy(tmp.v);
    else camera.position.lerp(tmp.v, 1 - Math.exp(-7 * dt));
    tmp.look.set(x, y + 1.2, z);
    if (menu) { // keep the bird right of the menu panel on wide screens
      const aside = window.innerWidth > 900 ? 3.6 : 0;
      tmp.look.x -= Math.cos(camYaw) * aside; tmp.look.z += Math.sin(camYaw) * aside;
    }
    shake.current = damp(shake.current, 0, 5, dt);
    camera.position.x += (Math.random() - 0.5) * shake.current;
    camera.position.y += (Math.random() - 0.5) * shake.current;
    camera.lookAt(tmp.look);
    const persp = camera as THREE.PerspectiveCamera;
    const fov = damp(persp.fov, 62 + speed01 * 20 + (g?.diving ? 4 : 0), 4, dt);
    if (Math.abs(fov - persp.fov) > 0.01) { persp.fov = fov; persp.updateProjectionMatrix(); }

    // Sky, fog and light blend towards the sunset palette in the west.
    const night = def.night;
    sunsetMix.current = damp(sunsetMix.current, night ? 0 : smoothstep(90, 200, -x), 1.5, dt);
    const base = night ? SKY.night : SKY.day, k = sunsetMix.current;
    skyMaterial.uniforms.top.value.copy(tmp.a.set(base.top).lerp(tmp.b.set(SKY.sunset.top), k));
    skyMaterial.uniforms.bottom.value.copy(tmp.a.set(base.bottom).lerp(tmp.b.set(SKY.sunset.bottom), k));
    groveMix.current = damp(groveMix.current, night ? 0 : 1 - smoothstep(GROVE.r * 0.7, GROVE.r * 1.5, Math.hypot(x - GROVE.x, z - GROVE.z)), 1.5, dt);
    const dusk = groveMix.current;
    skyMaterial.uniforms.top.value.lerp(tmp.b.set(SKY.night.top), dusk);
    skyMaterial.uniforms.bottom.value.lerp(tmp.b.set(SKY.night.bottom), dusk);
    skyMaterial.uniforms.night.value = night ? 1 : dusk;
    scene.fog?.color.copy(skyMaterial.uniforms.bottom.value);
    sky.current?.position.copy(camera.position);
    if (sun.current) {
      sun.current.color.set(base.sun).lerp(tmp.b.set(SKY.sunset.sun), k).lerp(tmp.b.set(SKY.night.sun), dusk);
      sun.current.intensity = base.intensity + (SKY.night.intensity - base.intensity) * dusk;
      sun.current.position.set(x - 45, Math.max(y, 30) + 60, z - 30);
      sun.current.target.position.set(x, Math.max(floor, y - 30), z);
      sun.current.target.updateMatrixWorld();
    }
    if (hemi.current) hemi.current.intensity = night ? 1.1 : 1.25 - dusk * 0.65;

    const mesh = particlesRef.current;
    if (mesh && st.screen !== 'paused') {
      particles.current.forEach((p, i) => {
        if (p.life > 0) {
          p.life -= dt; p.vy -= p.gravity * dt;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        }
        tmp.o.position.set(p.x, p.y, p.z);
        tmp.o.rotation.set(p.life * 6, p.life * 4, 0);
        tmp.o.scale.setScalar(p.life > 0 ? p.size * Math.min(1, p.life * 2) : 0);
        tmp.o.updateMatrix();
        mesh.setMatrixAt(i, tmp.o.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  const shadowSize = quality === 'high' ? 2048 : 1024;
  return (
    <group>
      <mesh ref={sky} material={skyMaterial} renderOrder={-1} frustumCulled={false}><sphereGeometry args={[700, 24, 16]} /></mesh>
      <hemisphereLight ref={hemi} args={['#dff1ff', '#5a6b3a', 1.25]} />
      <directionalLight
        key={quality} ref={sun} castShadow={quality !== 'low'}
        shadow-mapSize={[shadowSize, shadowSize]} shadow-bias={-0.0004} shadow-normalBias={0.5}
        shadow-camera-left={-55} shadow-camera-right={55} shadow-camera-top={55} shadow-camera-bottom={-55} shadow-camera-far={220}
      />
      <group ref={body}>
        <BirdModel skin={playerSkin()} span={def.wingSpan} pose={pose} species={bird} />
      </group>
      <mesh ref={blob} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.3, 16]} /><meshBasicMaterial color="#000" transparent depthWrite={false} />
      </mesh>
      <instancedMesh ref={particlesRef} args={[undefined, undefined, POOL]} frustumCulled={false}>
        <octahedronGeometry /><meshBasicMaterial />
      </instancedMesh>
    </group>
  );
}
