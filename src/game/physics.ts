/** Pure flight model. yaw 0 looks along -Z, positive yaw turns left, positive pitch climbs; radians, seconds. */
import type { BirdStats } from './birds';

export interface FlightState {
  x: number; y: number; z: number; yaw: number; pitch: number; roll: number;
  speed: number; lift: number; stamina: number; flapCooldown: number; flapAnim: number;
}
export interface FlightInput { turn: number; climb: number; flap: boolean; dive: boolean }

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const damp = (current: number, target: number, rate: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dt));
export const forward = (yaw: number, pitch: number) => ({
  x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch),
});

export function stepFlight(s: FlightState, i: FlightInput, b: BirdStats, ceiling: number, dt: number): { flapped: boolean } {
  let flapped = false;
  s.flapCooldown = Math.max(0, s.flapCooldown - dt);
  s.flapAnim = Math.max(0, s.flapAnim - dt);
  if (i.flap && s.flapCooldown === 0 && s.stamina >= b.flapCost && !i.dive) {
    s.stamina -= b.flapCost;
    s.lift = Math.min(s.lift + b.flapLift, b.flapLift * 1.25);
    s.speed = Math.min(b.maxSpeed, s.speed + 2.2);
    s.flapCooldown = 0.34;
    s.flapAnim = 0.34;
    flapped = true;
  }
  s.yaw += i.turn * b.turn * dt;
  const targetPitch = i.dive ? Math.min(-0.62, i.climb * 1.0 - 0.3) : i.climb * 0.7;
  s.pitch = damp(s.pitch, targetPitch, b.pitchRate * 2, dt);
  s.roll = damp(s.roll, i.turn * 0.75, 6, dt);

  s.speed -= Math.sin(s.pitch) * 20 * dt;
  s.speed = damp(s.speed, b.cruise, i.dive ? 0.12 : 0.55, dt);
  s.speed = clamp(s.speed, b.cruise * 0.45, b.maxSpeed);
  s.lift = damp(s.lift, 0, 2.2, dt);

  const stall = clamp(1 - s.speed / (b.cruise * 0.85), 0, 1);
  const tired = s.stamina < 1 ? 2.5 : 0;
  const f = forward(s.yaw, s.pitch);
  s.x += f.x * s.speed * dt;
  s.z += f.z * s.speed * dt;
  s.y += (f.y * s.speed + s.lift - b.sink - stall * 9 - tired) * dt;
  if (s.y > ceiling) { s.y = ceiling; s.lift = Math.min(0, s.lift); s.pitch = Math.min(0, s.pitch); }

  if (!flapped && s.flapCooldown === 0) s.stamina = Math.min(b.stamina, s.stamina + (i.dive ? 2 : 7) * dt);
  return { flapped };
}
