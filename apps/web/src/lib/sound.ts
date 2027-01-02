import type { AppLanguage, SoundPack } from '@escaque/shared';
import { lang } from './i18n';

export type SoundEffect =
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'promote'
  | 'premove'
  | 'illegal'
  | 'correct'
  | 'wrong'
  | 'brilliant'
  | 'blunder'
  | 'finish'
  | 'checkmate'
  | 'victory'
  | 'draw'
  | 'lowtime'
  | 'game_start';

export type VoiceCue =
  | 'check'
  | 'checkmate'
  | 'castle'
  | 'promote'
  | 'brilliant'
  | 'blunder'
  | 'correct'
  | 'streak'
  | 'victory'
  | 'draw'
  | 'lowtime'
  | 'game_start'
  | 'mistake_retry';

export interface AudioConfig {
  pack: SoundPack;
  voiceAnnouncer: boolean;
  volume: number; // 0..100
}

export interface PlaySoundOptions {
  /** Override active pack (e.g. when previewing in Board Studio). */
  pack?: SoundPack;
  /** Override volume (0..100). */
  volume?: number;
  /** Explicitly request or suppress the accompanying Gemini TTS voice cue. */
  voice?: boolean | VoiceCue;
  /** Override language for voice cue ('en' | 'es'). */
  language?: AppLanguage;
}

const BOARD_PREFS_STORAGE_KEY = 'escaque-board-prefs';
const VALID_PACKS = new Set<SoundPack>(['wood', 'marble', 'soft']);

// Maps semantic SoundEffect to its SFX filename(s) inside `/sounds/sfx/{pack}/`
const SFX_FILE_MAP: Readonly<Record<SoundEffect, readonly string[]>> = {
  move: ['move_a', 'move_b'],
  capture: ['capture_a', 'capture_b'],
  castle: ['castle'],
  check: ['check'],
  promote: ['promote'],
  premove: ['premove'],
  illegal: ['illegal'],
  correct: ['correct'],
  wrong: ['wrong'],
  brilliant: ['brilliant'],
  blunder: ['wrong'],
  finish: ['finish'],
  checkmate: ['check', 'finish'],
  victory: ['finish'],
  draw: ['finish'],
  lowtime: ['lowtime'],
  game_start: ['castle'],
};

// Default Gemini TTS voice cue paired with high-signal chess events (never spams normal moves/captures!)
const DEFAULT_VOICE_BY_EFFECT: Partial<Readonly<Record<SoundEffect, VoiceCue>>> = {
  check: 'check',
  checkmate: 'checkmate',
  castle: 'castle',
  promote: 'promote',
  brilliant: 'brilliant',
  blunder: 'blunder',
  victory: 'victory',
  draw: 'draw',
  lowtime: 'lowtime',
  game_start: 'game_start',
};

// Per-cue cooldowns (ms) prevent rapid scrubbing or repeating states from chattering
const VOICE_COOLDOWN_MS: Partial<Readonly<Record<VoiceCue, number>>> = {
  check: 3200,
  castle: 3500,
  promote: 3500,
  blunder: 4500,
  correct: 2800,
  lowtime: 30_000,
  game_start: 3500,
  mistake_retry: 4000,
};

// Core effects pre-warmed quietly in the background after the first sound plays
const PACK_WARM_LIST = ['move_a', 'move_b', 'capture_a', 'capture_b', 'castle', 'check', 'correct', 'wrong'];

let audioCtx: AudioContext | null = null;
let sfxGainNode: GainNode | null = null;
let voiceGainNode: GainNode | null = null;

// Decoded AudioBuffer cache keyed by asset URL (`/sounds/...`)
const decodedCache = new Map<string, AudioBuffer>();
const inflightDecode = new Map<string, Promise<AudioBuffer | null>>();
const warmedPacks = new Set<SoundPack>();
const variantToggle = new Map<string, number>();

// Single-slot active Gemini TTS voice so two spoken announcements NEVER collide
let activeVoiceSource: AudioBufferSourceNode | null = null;
let activeVoiceFadeGain: GainNode | null = null;
let pendingVoiceTimer: ReturnType<typeof setTimeout> | null = null;
const previewTimers: ReturnType<typeof setTimeout>[] = [];

let lastPlayedEffect: SoundEffect | null = null;
let lastPlayedAtMs = 0;
const SAME_EFFECT_THROTTLE_MS = 22;
const lastVoiceCueAt = new Map<VoiceCue, number>();

// Optional explicit runtime override (synced when BoardStudio / appStore updates)
let explicitConfig: Partial<AudioConfig> = {};

// Lightweight fallback acoustic buffer cache (only used if network/asset decode isn't ready on first click)
let fallbackSampleRate = 0;
const fallbackCache = new Map<string, AudioBuffer>();

function readStoredAudioConfig(): AudioConfig {
  let pack: SoundPack = 'wood';
  let voiceAnnouncer = true;
  let volume = 82;

  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(BOARD_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (typeof parsed.soundPack === 'string' && VALID_PACKS.has(parsed.soundPack as SoundPack)) {
          pack = parsed.soundPack as SoundPack;
        }
        if (typeof parsed.voiceAnnouncer === 'boolean') {
          voiceAnnouncer = parsed.voiceAnnouncer;
        }
        if (typeof parsed.soundVolume === 'number' && Number.isFinite(parsed.soundVolume)) {
          volume = Math.max(0, Math.min(100, Math.round(parsed.soundVolume)));
        }
      }
    } catch {
      // ignore storage access errors
    }
  }

  return {
    pack: explicitConfig.pack ?? pack,
    voiceAnnouncer: explicitConfig.voiceAnnouncer ?? voiceAnnouncer,
    volume: explicitConfig.volume ?? volume,
  };
}

export function configureChessAudio(patch: Partial<AudioConfig>): void {
  explicitConfig = { ...explicitConfig, ...patch };
  if (audioCtx && sfxGainNode && voiceGainNode && patch.volume !== undefined) {
    const norm = Math.max(0, Math.min(1, patch.volume / 100));
    sfxGainNode.gain.setTargetAtTime(norm, audioCtx.currentTime, 0.015);
    voiceGainNode.gain.setTargetAtTime(Math.min(1, norm * 0.92), audioCtx.currentTime, 0.015);
  }
}

function getAudioGraph(): { ctx: AudioContext; sfxGain: GainNode; voiceGain: GainNode } | null {
  if (typeof window === 'undefined') return null;

  if (audioCtx && audioCtx.state === 'closed') {
    audioCtx = null;
    sfxGainNode = null;
    voiceGainNode = null;
    decodedCache.clear();
    inflightDecode.clear();
    fallbackCache.clear();
    warmedPacks.clear();
  }

  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
    sfxGainNode = audioCtx.createGain();
    voiceGainNode = audioCtx.createGain();
    sfxGainNode.connect(audioCtx.destination);
    voiceGainNode.connect(audioCtx.destination);
  }

  if (!sfxGainNode || !voiceGainNode) return null;
  return { ctx: audioCtx, sfxGain: sfxGainNode, voiceGain: voiceGainNode };
}

function applyGainVolume(ctx: AudioContext, sfxGain: GainNode, voiceGain: GainNode, volumePct: number): void {
  const linear = Math.max(0, Math.min(1, volumePct / 100));
  const now = ctx.currentTime;
  sfxGain.gain.setValueAtTime(linear, now);
  voiceGain.gain.setValueAtTime(Math.min(1, linear * 0.92), now);
}

function loadAudioBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
  const cached = decodedCache.get(url);
  if (cached) return Promise.resolve(cached);

  const pending = inflightDecode.get(url);
  if (pending) return pending;

  if (typeof fetch !== 'function') return Promise.resolve(null);

  const task = fetch(url, { cache: 'force-cache' })
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((arr) => {
      if (!arr || ctx.state === 'closed') return null;
      return ctx.decodeAudioData(arr.slice(0));
    })
    .then((buf) => {
      if (buf) decodedCache.set(url, buf);
      return buf ?? null;
    })
    .catch(() => null)
    .finally(() => {
      inflightDecode.delete(url);
    });

  inflightDecode.set(url, task);
  return task;
}

/** Lazily pre-warms the active SFX pack in the background after the first user interaction. */
export function prewarmSoundPack(pack?: SoundPack): void {
  const targetPack = pack ?? readStoredAudioConfig().pack;
  if (warmedPacks.has(targetPack)) return;
  const graph = getAudioGraph();
  if (!graph) return;
  warmedPacks.add(targetPack);
  for (const name of PACK_WARM_LIST) {
    void loadAudioBuffer(graph.ctx, `/sounds/sfx/${targetPack}/${name}.wav`);
  }
}

/**
 * Clean filtered-wood impulse fallback used ONLY on the very first uncached millisecond
 * before the real foley WAV finishes decoding (never raw sawtooth/square slop).
 */
function getFallbackAcousticBuffer(ctx: AudioContext, effect: SoundEffect): AudioBuffer | null {
  const sr = ctx.sampleRate || 44_100;
  if (fallbackSampleRate !== sr) {
    fallbackSampleRate = sr;
    fallbackCache.clear();
  }
  const key = effect === 'wrong' || effect === 'blunder' || effect === 'illegal' ? 'low' : 'wood';
  const cached = fallbackCache.get(key);
  if (cached) return cached;
  if (typeof ctx.createBuffer !== 'function') return null;

  const dur = key === 'low' ? 0.085 : 0.055;
  const len = Math.max(1, Math.round(dur * sr));
  const buffer = ctx.createBuffer(1, len, sr);
  const data = buffer.getChannelData(0);
  const baseFreq = key === 'low' ? 128 : 196;
  const lpAlpha = 1 - Math.exp((-2 * Math.PI * (key === 'low' ? 520 : 960)) / sr);
  let phase = 0;
  let lp = 0;

  for (let i = 0; i < len; i++) {
    const t = i / len;
    const f = baseFreq * (0.52 + 0.48 * (1 - t));
    phase = (phase + f / sr) % 1;
    const body = Math.sin(2 * Math.PI * phase);
    lp += lpAlpha * (body - lp);
    const attack = i < 90 ? i / 90 : 1;
    const decay = (1 - t) ** 2.6;
    data[i] = lp * attack * decay * 0.22;
  }

  fallbackCache.set(key, buffer);
  return buffer;
}

function playBufferNode(
  ctx: AudioContext,
  destination: AudioNode,
  buffer: AudioBuffer,
  opts?: { playbackRate?: number; gain?: number; delaySec?: number }
): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  if (opts?.playbackRate && opts.playbackRate !== 1) {
    src.playbackRate.value = opts.playbackRate;
  }
  if (opts?.gain !== undefined && opts.gain !== 1) {
    const g = ctx.createGain();
    g.gain.value = opts.gain;
    src.connect(g);
    g.connect(destination);
  } else {
    src.connect(destination);
  }
  const when = ctx.currentTime + Math.max(0, opts?.delaySec ?? 0);
  src.start(when);
  return src;
}

function stopActiveVoice(ctx: AudioContext): void {
  if (pendingVoiceTimer !== null) {
    clearTimeout(pendingVoiceTimer);
    pendingVoiceTimer = null;
  }
  if (activeVoiceSource && activeVoiceFadeGain) {
    const prevSrc = activeVoiceSource;
    const prevGain = activeVoiceFadeGain;
    try {
      const now = ctx.currentTime;
      prevGain.gain.cancelScheduledValues(now);
      prevGain.gain.setValueAtTime(prevGain.gain.value, now);
      prevGain.gain.linearRampToValueAtTime(0.0001, now + 0.03);
      prevSrc.stop(now + 0.035);
    } catch {
      // already ended
    }
  }
  activeVoiceSource = null;
  activeVoiceFadeGain = null;
}

/** Play a studio Gemini 3.8 Flash TTS voice cue cleanly on the dedicated single-slot voice channel. */
export function playVoiceCue(
  cue: VoiceCue,
  opts?: {
    enabled?: boolean;
    language?: AppLanguage;
    volume?: number;
    delayMs?: number;
    ignoreCooldown?: boolean;
  }
): void {
  const cfg = readStoredAudioConfig();
  const enabled = opts?.enabled ?? cfg.voiceAnnouncer;
  if (!enabled || (opts?.volume ?? cfg.volume) <= 0) return;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cooldown = opts?.ignoreCooldown ? 0 : (VOICE_COOLDOWN_MS[cue] ?? 1800);
  const lastAt = lastVoiceCueAt.get(cue) ?? -Infinity;
  if (cooldown > 0 && nowMs - lastAt < cooldown) return;
  lastVoiceCueAt.set(cue, nowMs);

  const graph = getAudioGraph();
  if (!graph) return;
  const { ctx, sfxGain, voiceGain } = graph;
  applyGainVolume(ctx, sfxGain, voiceGain, opts?.volume ?? cfg.volume);

  const voiceLang: AppLanguage = opts?.language ?? lang();
  const url = `/sounds/voice/${voiceLang}/${cue}.mp3`;
  const delayMs = Math.max(0, opts?.delayMs ?? 0);

  const launchVoice = (buf: AudioBuffer) => {
    stopActiveVoice(ctx);
    const fadeGain = ctx.createGain();
    fadeGain.gain.value = 1;
    fadeGain.connect(voiceGain);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(fadeGain);
    activeVoiceSource = src;
    activeVoiceFadeGain = fadeGain;
    src.onended = () => {
      if (activeVoiceSource === src) {
        activeVoiceSource = null;
        activeVoiceFadeGain = null;
      }
    };
    src.start(ctx.currentTime);
  };

  const trigger = () => {
    const cached = decodedCache.get(url);
    if (cached) {
      if (ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => {
            if (ctx.state === 'running') launchVoice(cached);
          })
          .catch(() => {});
      } else {
        launchVoice(cached);
      }
      return;
    }
    void loadAudioBuffer(ctx, url).then((buf) => {
      if (!buf || ctx.state === 'closed') return;
      if (ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => {
            if (ctx.state === 'running') launchVoice(buf);
          })
          .catch(() => {});
      } else {
        launchVoice(buf);
      }
    });
  };

  if (delayMs > 0) {
    if (pendingVoiceTimer !== null) clearTimeout(pendingVoiceTimer);
    pendingVoiceTimer = setTimeout(() => {
      pendingVoiceTimer = null;
      trigger();
    }, delayMs);
  } else {
    trigger();
  }
}

export function playChessSound(effect: SoundEffect, enabled = true, opts?: PlaySoundOptions): void {
  if (!enabled) return;

  const cfg = readStoredAudioConfig();
  const volume = opts?.volume ?? cfg.volume;
  if (volume <= 0) return;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (lastPlayedEffect === effect && nowMs - lastPlayedAtMs < SAME_EFFECT_THROTTLE_MS) {
    return;
  }
  lastPlayedEffect = effect;
  lastPlayedAtMs = nowMs;

  try {
    const graph = getAudioGraph();
    if (!graph) return;
    const { ctx, sfxGain, voiceGain } = graph;
    applyGainVolume(ctx, sfxGain, voiceGain, volume);

    const pack = opts?.pack ?? cfg.pack;
    const files = SFX_FILE_MAP[effect] ?? ['move_a'];

    // Organic dual-take alternation + micro pitch/velocity spread on frequent board moves
    let chosenFile = files[0];
    let playbackRate = 1;
    let microGain = 1;
    if (effect === 'move' || effect === 'capture') {
      const idx = (variantToggle.get(effect) ?? 0) % files.length;
      variantToggle.set(effect, idx + 1);
      chosenFile = files[idx];
      playbackRate = 0.978 + Math.random() * 0.044;
      microGain = 0.95 + Math.random() * 0.08;
    }

    const url = `/sounds/sfx/${pack}/${chosenFile}.wav`;
    const cached = decodedCache.get(url);

    const playNow = (buf: AudioBuffer) => {
      playBufferNode(ctx, sfxGain, buf, { playbackRate, gain: microGain });
      if (effect === 'checkmate' && files[1]) {
        const tailUrl = `/sounds/sfx/${pack}/${files[1]}.wav`;
        const tailBuf = decodedCache.get(tailUrl);
        if (tailBuf) {
          playBufferNode(ctx, sfxGain, tailBuf, { delaySec: 0.14, gain: 0.85 });
        } else {
          void loadAudioBuffer(ctx, tailUrl);
        }
      }
    };

    if (cached) {
      if (ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(() => {
            if (ctx.state === 'running') playNow(cached);
          })
          .catch(() => {});
      } else {
        playNow(cached);
      }
    } else {
      // Trigger async decode of the real foley WAV & pre-warm the active pack
      void loadAudioBuffer(ctx, url).then((buf) => {
        if (!buf || ctx.state === 'closed') return;
        // If this was an immediate first click on an uncached effect and no fallback played, play now
        if (
          ctx.state === 'running' &&
          (effect === 'check' || effect === 'finish' || effect === 'brilliant')
        ) {
          playNow(buf);
        }
      });
      // Instant zero-latency soft acoustic fallback only for tactile immediate moves
      const fb = getFallbackAcousticBuffer(ctx, effect);
      if (fb && effect !== 'check' && effect !== 'finish' && effect !== 'brilliant') {
        if (ctx.state === 'suspended') {
          void ctx
            .resume()
            .then(() => {
              if (ctx.state === 'running') playBufferNode(ctx, sfxGain, fb);
            })
            .catch(() => {});
        } else {
          playBufferNode(ctx, sfxGain, fb);
        }
      }
    }

    prewarmSoundPack(pack);

    // Optional paired Gemini 3.8 Flash TTS voice cue (+70ms graceful cadence after wooden transient)
    const voiceOpt = opts?.voice;
    if (voiceOpt !== false) {
      const resolvedCue: VoiceCue | undefined =
        typeof voiceOpt === 'string'
          ? voiceOpt
          : voiceOpt === true
            ? (DEFAULT_VOICE_BY_EFFECT[effect] ?? (effect === 'correct' ? 'correct' : undefined))
            : DEFAULT_VOICE_BY_EFFECT[effect];

      if (resolvedCue && (cfg.voiceAnnouncer || typeof voiceOpt === 'string')) {
        playVoiceCue(resolvedCue, {
          enabled: true,
          language: opts?.language,
          volume,
          delayMs: 70,
        });
      }
    }
  } catch {
    // Ignore WebAudio autoplay block or unsupported environment
  }
}

/** Plays a crisp studio audio showcase in Board Studio (`move` -> `capture` -> `check` + Gemini TTS). */
export function previewChessAudio(opts?: {
  pack?: SoundPack;
  voiceAnnouncer?: boolean;
  volume?: number;
  language?: AppLanguage;
}): void {
  for (const t of previewTimers.splice(0)) clearTimeout(t);
  const cfg = readStoredAudioConfig();
  const pack = opts?.pack ?? cfg.pack;
  const vol = Math.max(25, opts?.volume ?? cfg.volume);
  const withVoice = opts?.voiceAnnouncer ?? cfg.voiceAnnouncer;

  playChessSound('move', true, { pack, volume: vol, voice: false });
  previewTimers.push(
    setTimeout(() => {
      playChessSound('capture', true, { pack, volume: vol, voice: false });
    }, 185)
  );
  previewTimers.push(
    setTimeout(() => {
      playChessSound('check', true, {
        pack,
        volume: vol,
        voice: false,
      });
      if (withVoice) {
        playVoiceCue('check', {
          enabled: true,
          language: opts?.language,
          volume: vol,
          delayMs: 75,
          ignoreCooldown: true,
        });
      }
    }, 390)
  );
}

export function clearSoundCache(): void {
  for (const t of previewTimers.splice(0)) clearTimeout(t);
  if (audioCtx) stopActiveVoice(audioCtx);
  decodedCache.clear();
  inflightDecode.clear();
  fallbackCache.clear();
  warmedPacks.clear();
  variantToggle.clear();
  lastVoiceCueAt.clear();
  lastPlayedEffect = null;
  lastPlayedAtMs = 0;
  explicitConfig = {};
}
