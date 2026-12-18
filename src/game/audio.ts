import { SoundMaterial } from './types';

// ---------------------------------------------------------------------------
// Zero-dependency Procedural Web Audio Synthesizer
// ---------------------------------------------------------------------------
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain = 0.7;
  private sfxGain = 0.85;
  private musicGain = 0.35;
  private muted = false;
  private musicTimer: number | null = null;
  private chordIdx = 0;

  public setVolumes(master: number, sfx: number, music: number, muted: boolean): void {
    this.masterGain = master;
    this.sfxGain = sfx;
    this.musicGain = music;
    this.muted = muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      // Create 0.5s reusable white noise buffer
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 0.5, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private getVol(scale = 1): number {
    if (this.muted || !this.ctx) return 0;
    return Math.max(0, Math.min(0.6, this.masterGain * this.sfxGain * scale));
  }

  public playBlockBreak(mat: SoundMaterial): void {
    const vol = this.getVol(0.28);
    if (vol <= 0 || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;

    // Noise crunch
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = mat === 'glass' ? 'highpass' : 'bandpass';
    const freqMap: Record<SoundMaterial, number> = {
      grass: 680,
      foliage: 1100,
      stone: 440,
      wood: 520,
      sand: 1500,
      glass: 2400,
      metal: 980,
      water: 500,
      snow: 1350,
    };
    filter.frequency.value = freqMap[mat] * jitter;
    filter.Q.value = mat === 'stone' || mat === 'metal' ? 2.8 : 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (mat === 'glass' ? 0.18 : 0.12));

    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.2);

    // Subtle body thump
    const osc = this.ctx.createOscillator();
    osc.type = mat === 'glass' ? 'sine' : 'triangle';
    const basePitch = mat === 'stone' ? 140 : mat === 'wood' ? 190 : mat === 'glass' ? 920 : 120;
    osc.frequency.setValueAtTime(basePitch * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(basePitch * 0.55, now + 0.08);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(vol * 0.55, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(og).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playBlockPlace(mat: SoundMaterial): void {
    const vol = this.getVol(0.22);
    if (vol <= 0 || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = mat === 'glass' ? 'sine' : 'triangle';
    const pitch = mat === 'stone' ? 160 : mat === 'wood' ? 240 : mat === 'metal' ? 320 : 185;
    osc.frequency.setValueAtTime(pitch * (0.94 + Math.random() * 0.12), now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.72, now + 0.07);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playFootstep(mat: SoundMaterial): void {
    const vol = this.getVol(0.07);
    if (vol <= 0 || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = mat === 'stone' ? 850 : mat === 'wood' ? 680 : 480;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.07);
  }

  public playHit(heavy = false): void {
    const vol = this.getVol(heavy ? 0.34 : 0.22);
    if (vol <= 0 || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(heavy ? 180 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.11);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playEat(): void {
    const vol = this.getVol(0.18);
    if (vol <= 0 || !this.ctx || !this.noiseBuffer) return;
    for (let i = 0; i < 3; i++) {
      const t = this.ctx.currentTime + i * 0.09;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900 + i * 160;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      src.connect(filter).connect(gain).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.08);
    }
  }

  public playChime(): void {
    const vol = this.getVol(0.18);
    if (vol <= 0 || !this.ctx) return;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      const t = this.ctx!.currentTime + i * 0.06;
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(g).connect(this.ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public startAmbientMusic(): void {
    if (this.musicTimer !== null || typeof window === 'undefined') return;
    const chords = [
      [220.0, 261.63, 329.63], // Am
      [174.61, 220.0, 261.63], // F
      [261.63, 329.63, 392.0], // C
      [196.0, 246.94, 293.66], // G
    ];
    this.musicTimer = window.setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const vol = Math.max(0, this.masterGain * this.musicGain * 0.035);
      if (vol <= 0.0005) return;
      const chord = chords[this.chordIdx % chords.length];
      this.chordIdx++;
      const now = this.ctx.currentTime;
      for (const freq of chord) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(vol, now + 1.4);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 5.8);
        osc.connect(g).connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 6.0);
      }
    }, 6400);
  }

  public stopAmbientMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}
