/** Pure flight model. yaw 0 looks along -Z, positive yaw turns left, positive pitch climbs; radians, seconds. */
import type { BirdStats } from './birds';

export interface FlightState {
  x: number; y: number; z: number; yaw: number; pitch: number; roll: number;
  speed: number; lift: number; stamina: number; flapCooldown: number; flapAnim: number;
  flapHold: number; stalled: boolean; hovering: boolean;
}
export interface FlightInput { turn: number; climb: number; flap: boolean; dive: boolean }

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const damp = (current: number, target: number, rate: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dt));
export const forward = (yaw: number, pitch: number) => ({
  x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch),
});

export const GRAVITY = 20;
/** Nose-down angle held with no input: gravity along it pays for drag, so a neutral glide keeps its speed. */
export const TRIM = -0.09;
export const stallSpeed = (b: BirdStats) => b.cruise * 0.55;
const HOVER_DELAY = 0.22;

/**
 * Without flapping the bird is a glider: g*h + v*v/2 can only fall. Every source of energy
 * (speed, lift, hovering) is gated on the flap input and costs stamina.
 */
export function stepFlight(s: FlightState, i: FlightInput, b: BirdStats, ceiling: number, dt: number): { flapped: boolean } {
  let flapped = false;
  s.flapCooldown = Math.max(0, s.flapCooldown - dt);
  s.flapAnim = Math.max(0, s.flapAnim - dt);
  s.flapHold = i.flap && !i.dive ? s.flapHold + dt : 0;
  // Hover birds: a tap is a normal wing beat, holding the button stops in mid-air.
  s.hovering = b.hover && s.flapHold > HOVER_DELAY && s.stamina > 0;

  if (i.flap && !s.hovering && !i.dive && s.flapCooldown === 0 && s.stamina >= b.flapCost) {
    s.stamina -= b.flapCost;
    s.lift = Math.min(s.lift + b.flapLift, b.flapLift * 1.25);
    s.flapCooldown = 0.34;
    s.flapAnim = 0.34;
    flapped = true;
  }

  s.yaw += i.turn * b.turn * dt;
  s.roll = damp(s.roll, i.turn * (s.hovering ? 0.25 : 0.75), 6, dt);
  const stallAt = stallSpeed(b);

  if (s.hovering) {
    s.stamina = Math.max(0, s.stamina - b.hoverDrain * dt);
    s.pitch = damp(s.pitch, i.climb * 0.3, 8, dt);
    s.speed = damp(s.speed, 0, 5, dt);
    s.lift = damp(s.lift, i.climb * 9, 8, dt);
    s.flapAnim = 0.1;
    s.stalled = false;
    const f = forward(s.yaw, 0);
    s.x += f.x * s.speed * dt;
    s.z += f.z * s.speed * dt;
    s.y += s.lift * dt;
  } else {
    if (s.speed < stallAt) s.stalled = true;
    else if (s.speed > stallAt * 1.2) s.stalled = false;
    const wanted = i.dive ? Math.min(-0.62, i.climb - 0.3) : i.climb === 0 ? TRIM : i.climb * 0.7;
    // A stalled wing drops the nose whatever the stick says, unless the wings are working.
    const target = s.stalled && s.flapAnim === 0 ? Math.min(wanted, -0.45) : wanted;
    s.pitch = damp(s.pitch, target, b.pitchRate * 2, dt);

    const drag = 0.9 + Math.max(0, s.speed - b.cruise) * (i.dive ? 0.08 : 0.4);
    s.speed -= (Math.sin(s.pitch) * GRAVITY + drag) * dt;
    if (s.flapAnim > 0 && s.speed < b.cruise) s.speed = damp(s.speed, b.cruise, 2.6, dt);
    s.speed = clamp(s.speed, 0, b.maxSpeed);
    s.lift = damp(s.lift, 0, 2.2, dt);

    const lack = clamp(1 - s.speed / stallAt, 0, 1);
    const stallSink = s.stalled && s.flapAnim === 0 ? (b.hover ? 1.5 : 2 + lack * 9) : 0; // hover birds sink gently
    const tired = s.stamina < 1 ? 1.5 : 0;
    const f = forward(s.yaw, s.pitch);
    s.x += f.x * s.speed * dt;
    s.z += f.z * s.speed * dt;
    s.y += (f.y * s.speed + s.lift - b.sink - stallSink - tired) * dt;
  }
  if (s.y > ceiling) { s.y = ceiling; s.lift = Math.min(0, s.lift); s.pitch = Math.min(0, s.pitch); }

  // No recovery while flap is held, otherwise an empty bird keeps climbing on regenerated beats.
  if (!flapped && !i.flap && s.flapCooldown === 0) s.stamina = Math.min(b.stamina, s.stamina + (i.dive ? 2 : 7) * dt);
  return { flapped };
}
