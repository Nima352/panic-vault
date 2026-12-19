import { EmoteId } from '../types';

/**
 * Procedural Web Audio API Sound & Dynamic 2-State Adaptive Music Engine.
 * Zero external audio assets — everything synthesized cleanly with noise/oscillators!
 * Layer A (Stealth): Cool sneaky walking upright bass + muted rimshot groove.
 * Layer B (Red Alert): Seamless crossfade into high-BPM driving heist synth + snare + distant klaxon!
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  public muted = false;
  private unlocked = false;
  private isPlayingMusic = false;
  private alarmMode = false;
  private musicStep = 0;

  // Stealth jazz-noir walking bass scale (A minor / Dorian)
  private readonly stealthBass = [110, 0, 130.81, 146.83, 155.56, 0, 146.83, 130.81, 110, 0, 98, 110, 130.81, 0, 146.83, 98];
  // Chaotic high-BPM heist synth riff
  private readonly alarmLead = [440, 0, 523.25, 440, 587.33, 523.25, 659.25, 0, 440, 523.25, 659.25, 587.33, 523.25, 493.88, 440, 392];

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined' || !this.unlocked) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.0;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public unlock(): void {
    this.unlocked = true;
    this.ensureContext();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.02);
    }
  }

  public setAlarmMode(alarm: boolean): void {
    if (this.alarmMode === alarm) return;
    this.alarmMode = alarm;
    if (this.isPlayingMusic) {
      this.restartScheduler();
    }
  }

  public startMusic(alarm = false): void {
    this.alarmMode = alarm;
    if (this.isPlayingMusic) return;
    this.isPlayingMusic = true;
    this.musicStep = 0;
    this.restartScheduler();
  }

  public stopMusic(): void {
    this.isPlayingMusic = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private restartScheduler(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (!this.isPlayingMusic || typeof window === 'undefined') return;
    // Stealth = cool 104 BPM eighth notes (~288ms), Alarm = frantic 154 BPM sixteenth/eighth groove (~162ms)!
    const stepMs = this.alarmMode ? 162 : 275;
    this.musicTimer = window.setInterval(() => {
      if (!this.isPlayingMusic || this.muted || !this.ctx || this.ctx.state !== 'running') return;
      this.playMusicBeat(this.musicStep++);
    }, stepMs);
  }

  private playMusicBeat(step: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const idx = step % 16;

    // Layer A: Sneaky upright walking bass (always present, punchier in alarm)
    const bassFreq = this.stealthBass[idx];
    if (bassFreq > 0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      osc.type = this.alarmMode ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(bassFreq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.alarmMode ? 520 : 280, now);
      gain.gain.setValueAtTime(this.alarmMode ? 0.16 : 0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (this.alarmMode ? 0.14 : 0.24));
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.25);
    }

    // Muted jazz rimshot / hi-hat tick
    if (idx % 4 === 2 || (this.alarmMode && idx % 2 === 1)) {
      this.playNoiseBurst(now, 0.035, this.alarmMode ? 4500 : 2200, this.alarmMode ? 0.08 : 0.045);
    }

    // Layer B: High-BPM Driving Heist Synth + Snappy Snare + Distant Klaxon!
    if (this.alarmMode) {
      // Driving kick on 0, 4, 8, 12
      if (idx % 4 === 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.13);
      }

      // Snappy snare on 4, 12
      if (idx === 4 || idx === 12) {
        this.playNoiseBurst(now, 0.09, 1400, 0.14);
      }

      // Retro heist lead synth
      const leadFreq = this.alarmLead[idx];
      if (leadFreq > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(leadFreq, now);
        g.gain.setValueAtTime(0.065, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.14);
      }

      // Periodic distant siren klaxon every 32 steps
      if (step % 32 === 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(620, now);
        osc.frequency.linearRampToValueAtTime(840, now + 0.25);
        osc.frequency.linearRampToValueAtTime(620, now + 0.5);
        g.gain.setValueAtTime(0.055, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.56);
      }
    }
  }

  private playNoiseBurst(startTime: number, dur: number, filterFreq: number, volume: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, startTime);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(startTime);
    src.stop(startTime + dur + 0.01);
  }

  private jitter(base: number, pct = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  public playFootstep(onGlass: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    if (onGlass) {
      // Crunchy broken glass step!
      this.playNoiseBurst(now, 0.07, this.jitter(5200, 0.15), 0.14);
      this.playTone(this.jitter(2900, 0.18), 0.04, 'triangle', 0.06);
    } else {
      // Subtle crisp marble tap
      this.playNoiseBurst(now, 0.025, this.jitter(900, 0.12), 0.05);
    }
  }

  public playGlassShatter(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    this.playNoiseBurst(now, 0.24, 3800, 0.28);
    // Multi-frequency sparkling glass tinkles!
    const freqs = [1800, 2450, 3120, 4200, 5100];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.022;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.jitter(f, 0.12), t);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  public playThrowWhoosh(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    this.playNoiseBurst(now, 0.13, 1200, 0.18);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playBonk(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    // Comedic hollow cartoon BONK!
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this.jitter(320, 0.08), now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.16);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playSlip(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    // Slide-whistle comedy slip!
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(1120, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(310, now + 0.28);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  public playTaserZap(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    for (let i = 0; i < 6; i++) {
      osc.frequency.setValueAtTime(i % 2 === 0 ? 95 : 190, now + i * 0.045);
    }
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.35);
    this.playNoiseBurst(now, 0.25, 4200, 0.16);
  }

  public playAlarmKlaxon(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.34;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(580, t);
      osc.frequency.linearRampToValueAtTime(860, t + 0.16);
      osc.frequency.linearRampToValueAtTime(520, t + 0.3);
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.33);
    }
  }

  public playCashRegister(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    // Crisp Cha-Ching!
    this.playTone(1046.5, 0.09, 'triangle', 0.18, now);
    this.playTone(1567.98, 0.26, 'sine', 0.22, now + 0.075);
    this.playTone(2093.0, 0.22, 'sine', 0.12, now + 0.11);
  }

  public playEmpBlast(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.35);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.39);
  }

  public playTerminalChirp(complete = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    if (complete) {
      this.playTone(587.33, 0.08, 'square', 0.12, now);
      this.playTone(880, 0.12, 'square', 0.14, now + 0.07);
      this.playTone(1174.66, 0.2, 'square', 0.15, now + 0.14);
    } else {
      this.playTone(this.jitter(720, 0.2), 0.04, 'square', 0.06, now);
    }
  }

  public playVanHonk(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    // Double getaway van horn HONK-HONK!
    [0, 0.18].forEach((offset) => {
      const t = now + offset;
      [349.23, 440].forEach((f) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.11, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        osc.connect(g);
        g.connect(this.masterGain!);
        osc.start(t);
        osc.stop(t + 0.14);
      });
    });
  }

  public playPickup(heavy = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    if (heavy) {
      this.playTone(140, 0.12, 'sawtooth', 0.14, now);
    } else {
      this.playTone(this.jitter(520, 0.08), 0.06, 'triangle', 0.12, now);
      this.playTone(this.jitter(740, 0.08), 0.08, 'triangle', 0.1, now + 0.04);
    }
  }

  public playEmote(emote: EmoteId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const notes: Record<EmoteId, number[]> = {
      1: [523, 659], // Coffee chill
      2: [880, 622, 880], // Panic!
      3: [659, 784, 1046], // Greedy!
      4: [587, 740, 587, 740], // Laugh!
    };
    notes[emote].forEach((f, idx) => {
      this.playTone(f, 0.06, 'square', 0.08, now + idx * 0.055);
    });
  }

  public playCoffeeSlurp(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    this.playTone(440, 0.06, 'sine', 0.12, now);
    this.playTone(660, 0.06, 'sine', 0.12, now + 0.06);
    this.playTone(990, 0.12, 'sine', 0.14, now + 0.12);
  }

  private playTone(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    startTime?: number
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const t = startTime ?? this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }

  public dispose(): void {
    this.stopMusic();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
