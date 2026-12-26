/** All sound is synthesised with Web Audio, so there are no asset files. */
export type Sfx = 'flap' | 'cry' | 'pickup' | 'ring' | 'hit' | 'splash' | 'win' | 'lose' | 'perch';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private noiseBuffer!: AudioBuffer;
  private timer = 0;
  private humGain!: GainNode;
  private chord = 0;
  private volume = 0.7;
  private muted = false;
  private music = true;

  /** Must be called from a user gesture. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.master);
    this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wind.start();
    const buzz = ctx.createOscillator(), buzzFilter = ctx.createBiquadFilter();
    buzz.type = 'sawtooth';
    buzz.frequency.value = 68;
    buzzFilter.type = 'bandpass';
    buzzFilter.frequency.value = 260;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0;
    buzz.connect(buzzFilter).connect(this.humGain).connect(this.master);
    buzz.start();
    this.apply();
    this.playChord();
    this.timer = window.setInterval(() => this.playChord(), 4000);
  }

  configure(volume: number, muted: boolean, music: boolean) {
    this.volume = volume; this.muted = muted; this.music = music;
    this.apply();
  }
  private apply() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.musicBus.gain.value = this.music ? 1 : 0;
  }

  wind(speed01: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.015 + speed01 * speed01 * 0.28, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(280 + speed01 * 1300, t, 0.2);
  }

  hum(level: number) {
    if (this.ctx) this.humGain.gain.setTargetAtTime(level * 0.16, this.ctx.currentTime, 0.08);
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType, delay = 0, slideTo?: number, bus?: AudioNode) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(dur * 0.3, 1.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus ?? this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(freq: number, dur: number, vol: number, type: BiquadFilterType) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noiseBuffer;
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freq * 0.3, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur);
  }

  private playChord() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.music) return;
    const chords = [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 261.6, 329.6]];
    for (const f of chords[this.chord++ % chords.length]) this.tone(f, 4.8, 0.035, 'sine', 0, undefined, this.musicBus);
    const melody = [659.3, 587.3, 523.3, 440, 784];
    this.tone(melody[this.chord % melody.length], 1.6, 0.025, 'triangle', 1.3, undefined, this.musicBus);
  }

  play(sfx: Sfx) {
    switch (sfx) {
      case 'flap': this.burst(900, 0.22, 0.35, 'lowpass'); break;
      case 'cry': this.tone(2100, 0.35, 0.09, 'sawtooth', 0, 1100); this.tone(2300, 0.3, 0.06, 'sawtooth', 0.22, 1300); break;
      case 'pickup': this.tone(880, 0.15, 0.18, 'triangle'); this.tone(1320, 0.22, 0.15, 'triangle', 0.08); break;
      case 'ring': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, 0.13, 'triangle', i * 0.06)); break;
      case 'hit': this.burst(500, 0.4, 0.8, 'lowpass'); this.tone(140, 0.3, 0.3, 'square', 0, 50); break;
      case 'splash': this.burst(2600, 0.5, 0.35, 'highpass'); break;
      case 'perch': this.tone(523, 0.5, 0.1, 'sine'); this.tone(784, 0.6, 0.08, 'sine', 0.12); break;
      case 'win': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.5, 0.16, 'triangle', i * 0.12)); break;
      case 'lose': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.55, 0.16, 'sawtooth', i * 0.18)); break;
    }
  }

  dispose() {
    window.clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }
}

export const audio = new AudioEngine();
