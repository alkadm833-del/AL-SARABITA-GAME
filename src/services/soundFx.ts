export interface SoundSettings {
  sfxEnabled: boolean;
  musicEnabled: boolean;
  vibrationEnabled: boolean;
  masterVolume: number; // 0..1
}

const STORAGE_KEY = 'sarabita_audio_prefs';

export function loadSoundSettings(): SoundSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SoundSettings>;
      return {
        sfxEnabled: parsed.sfxEnabled ?? true,
        musicEnabled: parsed.musicEnabled ?? false,
        vibrationEnabled: parsed.vibrationEnabled ?? true,
        masterVolume: typeof parsed.masterVolume === 'number' ? parsed.masterVolume : 0.75,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    sfxEnabled: true,
    musicEnabled: false,
    vibrationEnabled: true,
    masterVolume: 0.75,
  };
}

export function saveSoundSettings(settings: SoundSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private settings: SoundSettings = loadSoundSettings();

  public getSettings(): SoundSettings {
    return this.settings;
  }

  public updateSettings(next: SoundSettings): void {
    this.settings = next;
    saveSoundSettings(next);
    if (next.musicEnabled) {
      this.startAmbientMusic();
    } else {
      this.stopAmbientMusic();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainLevel = 0.12,
    delaySec = 0,
    slideToFreq?: number,
  ): void {
    if (!this.settings.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(slideToFreq, now + durationSec);
    }

    const vol = Math.max(0.001, gainLevel * this.settings.masterVolume);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public vibrate(pattern: number | number[]): void {
    if (!this.settings.vibrationEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  }

  public playCardFlip(): void {
    this.playTone(260, 0.14, 'triangle', 0.16, 0, 520);
    this.playTone(620, 0.18, 'sine', 0.1, 0.06, 780);
    this.vibrate(25);
  }

  public playRoundStart(): void {
    this.playTone(196, 0.28, 'sawtooth', 0.08, 0);
    this.playTone(293.66, 0.3, 'triangle', 0.12, 0.12);
    this.playTone(392, 0.45, 'sine', 0.14, 0.24);
    this.vibrate([30, 40, 30]);
  }

  public playTick(): void {
    this.playTone(880, 0.06, 'sine', 0.06, 0);
  }

  public playVote(): void {
    this.playTone(220, 0.16, 'triangle', 0.14, 0, 140);
    this.vibrate(20);
  }

  public playReveal(): void {
    this.playTone(130.81, 0.55, 'sawtooth', 0.1, 0);
    this.playTone(196, 0.55, 'triangle', 0.12, 0.15);
    this.playTone(311.13, 0.7, 'sine', 0.15, 0.35);
    this.vibrate([40, 50, 90]);
  }

  public playWin(): void {
    [392, 493.88, 587.33, 783.99].forEach((f, idx) => {
      this.playTone(f, 0.32, 'triangle', 0.12, idx * 0.11);
    });
    this.vibrate([40, 30, 80]);
  }

  public playLose(): void {
    [311.13, 277.18, 220, 164.81].forEach((f, idx) => {
      this.playTone(f, 0.35, 'sawtooth', 0.08, idx * 0.14);
    });
    this.vibrate(90);
  }

  public playNotify(): void {
    this.playTone(587.33, 0.12, 'sine', 0.09, 0);
    this.playTone(880, 0.18, 'sine', 0.09, 0.09);
  }

  public startAmbientMusic(): void {
    if (this.musicTimer || !this.settings.musicEnabled) return;
    const notes = [110, 130.81, 146.83, 164.81, 130.81, 123.47];
    let idx = 0;
    const playPad = () => {
      if (!this.settings.musicEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const freq = notes[idx % notes.length];
      idx += 1;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      const vol = 0.035 * this.settings.masterVolume;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.8);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.7);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 2.8);
    };
    playPad();
    this.musicTimer = setInterval(playPad, 2800);
  }

  public stopAmbientMusic(): void {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const soundFx = new SoundEngine();
