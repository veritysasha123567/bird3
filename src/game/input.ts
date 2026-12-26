/** Raw device state. Keys use KeyboardEvent.code, so the active keyboard layout does not matter. */
export const input = {
  keys: new Set<string>(),
  stick: { x: 0, y: 0 },
  touchFlap: false,
  touchDive: false,
  interact: false,
  lookX: 0,
  lookY: 0,
  lookIdle: 10,
};

export function resetInput() {
  input.keys.clear();
  input.stick.x = input.stick.y = 0;
  input.touchFlap = input.touchDive = input.interact = false;
}

export function readFlightInput(invertY: boolean, sensitivity: number) {
  const k = input.keys;
  const axis = (pos: string[], neg: string[]) => (pos.some((c) => k.has(c)) ? 1 : 0) - (neg.some((c) => k.has(c)) ? 1 : 0);
  const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
  const turn = clamp1((axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) - input.stick.x) * sensitivity);
  const climb = clamp1((axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) - input.stick.y) * sensitivity) * (invertY ? -1 : 1);
  return {
    turn, climb,
    flap: k.has('Space') || input.touchFlap,
    dive: k.has('ShiftLeft') || k.has('ShiftRight') || input.touchDive,
  };
}
