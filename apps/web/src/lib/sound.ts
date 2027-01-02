export type SoundEffect = 'move' | 'capture' | 'check' | 'castle' | 'correct' | 'wrong' | 'finish';

type SynthStep =
  | { kind: 'wood'; freq: number; duration: number; gainPeak: number; delay: number }
  | { kind: 'tone'; freq: number; duration: number; wave: OscillatorType; gainPeak: number; delay: number };

const SOUND_RECIPES: Readonly<Record<SoundEffect, readonly SynthStep[]>> = {
  move: [{ kind: 'wood', freq: 178, duration: 0.052, gainPeak: 0.16, delay: 0 }],
  capture: [
    { kind: 'wood', freq: 265, duration: 0.048, gainPeak: 0.14, delay: 0 },
    { kind: 'wood', freq: 122, duration: 0.068, gainPeak: 0.18, delay: 0.014 },
  ],
  castle: [
    { kind: 'wood', freq: 172, duration: 0.048, gainPeak: 0.15, delay: 0 },
    { kind: 'wood', freq: 204, duration: 0.052, gainPeak: 0.15, delay: 0.072 },
  ],
  check: [
    { kind: 'tone', freq: 520, duration: 0.085, wave: 'sine', gainPeak: 0.11, delay: 0 },
    { kind: 'wood', freq: 220, duration: 0.07, gainPeak: 0.13, delay: 0.035 },
  ],
  correct: [
    { kind: 'tone', freq: 523.25, duration: 0.085, wave: 'sine', gainPeak: 0.1, delay: 0 },
    { kind: 'tone', freq: 659.25, duration: 0.125, wave: 'sine', gainPeak: 0.11, delay: 0.065 },
  ],
  wrong: [
    { kind: 'tone', freq: 190, duration: 0.12, wave: 'sawtooth', gainPeak: 0.08, delay: 0 },
    { kind: 'tone', freq: 142, duration: 0.15, wave: 'triangle', gainPeak: 0.09, delay: 0.055 },
  ],
  finish: [
    { kind: 'tone', freq: 523.25, duration: 0.095, wave: 'sine', gainPeak: 0.09, delay: 0 },
    { kind: 'tone', freq: 659.25, duration: 0.095, wave: 'sine', gainPeak: 0.1, delay: 0.075 },
    { kind: 'tone', freq: 783.99, duration: 0.17, wave: 'sine', gainPeak: 0.11, delay: 0.15 },
  ],
};

// Strictly lazy: zero AudioContext or AudioBuffer allocations until the first sound is played
let audioCtx: AudioContext | null = null;
let cachedSampleRate = 0;
const bufferCache = new Map<SoundEffect, AudioBuffer>();

let lastPlayedEffect: SoundEffect | null = null;
let lastPlayedAtMs = 0;
const SAME_EFFECT_THROTTLE_MS = 22;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;

  if (audioCtx && audioCtx.state === 'closed') {
    audioCtx = null;
    cachedSampleRate = 0;
    bufferCache.clear();
  }

  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
    cachedSampleRate = audioCtx.sampleRate || 44_100;
  }

  return audioCtx;
}

function sampleWave(wave: OscillatorType, phase: number): number {
  switch (wave) {
    case 'triangle':
      return 4 * Math.abs(phase - 0.5) - 1;
    case 'sawtooth':
      return 2 * phase - 1;
    case 'square':
      return phase < 0.5 ? 1 : -1;
    default:
      return Math.sin(2 * Math.PI * phase);
  }
}

function mixWoodTap(
  samples: Float32Array,
  sampleRate: number,
  freq: number,
  duration: number,
  gainPeak: number,
  delay: number
): void {
  const startIdx = Math.max(0, Math.round(delay * sampleRate));
  const length = Math.max(1, Math.round(duration * sampleRate));
  const endFreq = Math.max(48, freq * 0.45);
  const freqRatio = endFreq / freq;
  const attackLen = Math.max(1, Math.round(0.004 * sampleRate));
  const tailFadeLen = Math.max(1, Math.min(Math.round(0.002 * sampleRate), length));
  const decayRatio = 0.001 / Math.max(0.001, gainPeak);

  // 1-pole lowpass filter matching 920 Hz wood tap warmth
  const lpAlpha = 1 - Math.exp((-2 * Math.PI * 920) / sampleRate);
  let phase = 0;
  let lp = 0;

  for (let i = 0; i < length; i++) {
    const idx = startIdx + i;
    if (idx >= samples.length) break;

    const progress = i / length;
    const instFreq = freq * freqRatio ** progress;
    phase = (phase + instFreq / sampleRate) % 1;

    const tri = 4 * Math.abs(phase - 0.5) - 1;
    lp += lpAlpha * (tri - lp);

    let env: number;
    if (i < attackLen) {
      env = 0.001 + (gainPeak - 0.001) * (i / attackLen);
    } else {
      const decayProgress = (i - attackLen) / Math.max(1, length - attackLen);
      env = gainPeak * decayRatio ** decayProgress;
    }

    const remaining = length - 1 - i;
    if (remaining < tailFadeLen) {
      env *= remaining / tailFadeLen;
    }

    samples[idx] += lp * env;
  }
}

function mixTone(
  samples: Float32Array,
  sampleRate: number,
  freq: number,
  duration: number,
  wave: OscillatorType,
  gainPeak: number,
  delay: number
): void {
  const startIdx = Math.max(0, Math.round(delay * sampleRate));
  const length = Math.max(1, Math.round(duration * sampleRate));
  const endFreq = Math.max(45, freq * 0.62);
  const freqRatio = endFreq / freq;
  const attackLen = Math.max(1, Math.min(Math.round(0.002 * sampleRate), length));
  const tailFadeLen = Math.max(1, Math.min(Math.round(0.003 * sampleRate), length));
  const decayRatio = 0.001 / Math.max(0.001, gainPeak);

  let phase = 0;

  for (let i = 0; i < length; i++) {
    const idx = startIdx + i;
    if (idx >= samples.length) break;

    const progress = i / length;
    const instFreq = freq * freqRatio ** progress;
    phase = (phase + instFreq / sampleRate) % 1;

    let env = gainPeak * decayRatio ** progress;
    if (i < attackLen) {
      env *= i / attackLen;
    }
    const remaining = length - 1 - i;
    if (remaining < tailFadeLen) {
      env *= remaining / tailFadeLen;
    }

    samples[idx] += sampleWave(wave, phase) * env;
  }
}

function getOrSynthesizeBuffer(ctx: AudioContext, effect: SoundEffect): AudioBuffer | null {
  const sr = ctx.sampleRate || 44_100;
  if (cachedSampleRate !== sr) {
    cachedSampleRate = sr;
    bufferCache.clear();
  }

  const cached = bufferCache.get(effect);
  if (cached) return cached;

  if (typeof ctx.createBuffer !== 'function') return null;

  const recipe = SOUND_RECIPES[effect];
  let totalDuration = 0;
  for (const step of recipe) {
    const end = step.delay + step.duration;
    if (end > totalDuration) totalDuration = end;
  }

  const totalSamples = Math.max(1, Math.ceil((totalDuration + 0.005) * sr));
  const buffer = ctx.createBuffer(1, totalSamples, sr);
  const channel = buffer.getChannelData(0);

  for (const step of recipe) {
    if (step.kind === 'wood') {
      mixWoodTap(channel, sr, step.freq, step.duration, step.gainPeak, step.delay);
    } else {
      mixTone(channel, sr, step.freq, step.duration, step.wave, step.gainPeak, step.delay);
    }
  }

  // Soft-clip safety guard so layered tones never distort
  for (let i = 0; i < channel.length; i++) {
    const v = channel[i];
    if (v > 1) channel[i] = 1;
    else if (v < -1) channel[i] = -1;
  }

  bufferCache.set(effect, buffer);
  return buffer;
}

function playCachedBuffer(ctx: AudioContext, buffer: AudioBuffer): void {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination);
  source.start(0);
}

export function playChessSound(effect: SoundEffect, enabled = true): void {
  if (!enabled) return;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (lastPlayedEffect === effect && nowMs - lastPlayedAtMs < SAME_EFFECT_THROTTLE_MS) {
    return;
  }
  lastPlayedEffect = effect;
  lastPlayedAtMs = nowMs;

  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const buffer = getOrSynthesizeBuffer(ctx, effect);
    if (!buffer) return;

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            playCachedBuffer(ctx, buffer);
          }
        })
        .catch(() => {
          // Ignore WebAudio autoplay block
        });
      return;
    }

    playCachedBuffer(ctx, buffer);
  } catch {
    // Ignore WebAudio autoplay block or unsupported environment
  }
}

export function clearSoundCache(): void {
  bufferCache.clear();
  lastPlayedEffect = null;
  lastPlayedAtMs = 0;
}
