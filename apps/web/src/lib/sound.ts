let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

function playWoodTap(freq: number, duration: number, gainPeak: number, delay = 0): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;

  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(48, freq * 0.45), now + duration);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(920, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration);
}

function playTone(freq: number, duration: number, type: OscillatorType, gainPeak: number, delay = 0): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(45, freq * 0.62), now + duration);

  gain.gain.setValueAtTime(gainPeak, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

export type SoundEffect = 'move' | 'capture' | 'check' | 'castle' | 'correct' | 'wrong' | 'finish';

export function playChessSound(effect: SoundEffect, enabled = true): void {
  if (!enabled) return;
  try {
    switch (effect) {
      case 'move':
        playWoodTap(178, 0.052, 0.16);
        break;
      case 'capture':
        playWoodTap(265, 0.048, 0.14);
        playWoodTap(122, 0.068, 0.18, 0.014);
        break;
      case 'castle':
        playWoodTap(172, 0.048, 0.15);
        playWoodTap(204, 0.052, 0.15, 0.072);
        break;
      case 'check':
        playTone(520, 0.085, 'sine', 0.11);
        playWoodTap(220, 0.07, 0.13, 0.035);
        break;
      case 'correct':
        playTone(523.25, 0.085, 'sine', 0.1);
        playTone(659.25, 0.125, 'sine', 0.11, 0.065);
        break;
      case 'wrong':
        playTone(190, 0.12, 'sawtooth', 0.08);
        playTone(142, 0.15, 'triangle', 0.09, 0.055);
        break;
      case 'finish':
        playTone(523.25, 0.095, 'sine', 0.09);
        playTone(659.25, 0.095, 'sine', 0.1, 0.075);
        playTone(783.99, 0.17, 'sine', 0.11, 0.15);
        break;
    }
  } catch {
    // Ignore WebAudio autoplay block
  }
}
