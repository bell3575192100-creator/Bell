import type { KeyboardSoundPack } from '@/types';

export interface SoundPackMeta {
  id: KeyboardSoundPack;
  label: string;
  desc: string;
  files?: string[];
}

export const SOUND_PACKS: SoundPackMeta[] = [
  {
    id: 'cherry-blue',
    label: 'Cherry MX 青轴',
    desc: '清脆咔哒段落感 · 响亮利落',
    files: [
      '/sounds/key-cherry-blue-1.wav',
      '/sounds/key-cherry-blue-2.wav',
      '/sounds/key-cherry-blue-3.wav',
    ],
  },
  {
    id: 'cherry-brown',
    label: 'Cherry MX 茶轴',
    desc: '木质微段落 · 均衡耐听',
    files: [
      '/sounds/key-cherry-brown-1.wav',
      '/sounds/key-cherry-brown-2.wav',
      '/sounds/key-cherry-brown-3.wav',
    ],
  },
  {
    id: 'cherry-red',
    label: 'Cherry MX 红轴',
    desc: '奶油线性麻将音 · 顺滑轻快',
    files: [
      '/sounds/key-cherry-red-1.wav',
      '/sounds/key-cherry-red-2.wav',
      '/sounds/key-cherry-red-3.wav',
    ],
  },
  {
    id: 'topre',
    label: 'Topre 静电容',
    desc: '醇厚雨滴声 · 温润闷响',
    files: [
      '/sounds/key-topre-1.wav',
      '/sounds/key-topre-2.wav',
      '/sounds/key-topre-3.wav',
    ],
  },
  {
    id: 'typewriter',
    label: '复古打字机',
    desc: '金属击打压纸滚筒 · 节奏鲜明',
    files: [
      '/sounds/key-typewriter-1.wav',
      '/sounds/key-typewriter-2.wav',
      '/sounds/key-typewriter-3.wav',
    ],
  },
  { id: 'off', label: '关闭按键音', desc: '静音打字专注模式' },
];

const FEEDBACK_FILES = {
  correct: '/sounds/correct.wav',
  error: '/sounds/error.wav',
  complete: '/sounds/complete.wav',
} as const;

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as Window & { webkitAudioContext?: AudioContextCtor };
  return window.AudioContext || w.webkitAudioContext || null;
}

/**
 * Low-latency Web Audio API sound engine with Safari-safe unlocking,
 * eager buffer preloading, await-on-miss playback, and 3-sample round-robin
 * physical keycap variations.
 */
class SoundManager {
  private ctx: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
  private variantCursor = new Map<string, number>();
  private preloadedAll = false;

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // ignore
        });
      }
      return this.ctx;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // ignore
        });
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (!this.preloadedAll) {
      this.preloadedAll = true;
      this.preloadAll();
    }
  }

  private preloadAll(): void {
    for (const pack of SOUND_PACKS) {
      if (!pack.files) continue;
      for (const url of pack.files) {
        void this.loadBuffer(url);
      }
    }
    for (const url of Object.values(FEEDBACK_FILES)) {
      void this.loadBuffer(url);
    }
  }

  private loadBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(url);
    if (cached) return Promise.resolve(cached);

    const inflight = this.loadingPromises.get(url);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx) return Promise.resolve(null);

    const promise = (async () => {
      try {
        const resp = await fetch(url);
        if (!resp.ok) return null;
        const arrayBuf = await resp.arrayBuffer();
        // Safari supports both promise and callback forms of decodeAudioData
        const audioBuf = await new Promise<AudioBuffer>((resolve, reject) => {
          const maybePromise = ctx.decodeAudioData(
            arrayBuf.slice(0),
            (decoded) => resolve(decoded),
            (err) => reject(err),
          );
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(resolve, reject);
          }
        });
        this.bufferCache.set(url, audioBuf);
        return audioBuf;
      } catch {
        return null;
      } finally {
        this.loadingPromises.delete(url);
      }
    })();

    this.loadingPromises.set(url, promise);
    return promise;
  }

  private playBufferNow(
    ctx: AudioContext,
    buffer: AudioBuffer,
    volume: number,
    rate = 1.0,
  ): void {
    try {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      gain.gain.value = Math.max(0, Math.min(1.5, volume));
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(0);
    } catch {
      // ignore playback errors
    }
  }

  private triggerUrl(url: string, volume: number, rate = 1.0): void {
    if (volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const cached = this.bufferCache.get(url);
    if (cached) {
      if (ctx.state === 'suspended') {
        void ctx.resume().then(() => this.playBufferNow(ctx, cached, volume, rate));
      } else {
        this.playBufferNow(ctx, cached, volume, rate);
      }
      return;
    }

    // Buffer not yet decoded (e.g. very first click in settings): await decode and play immediately
    void this.loadBuffer(url).then((decoded) => {
      if (!decoded) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().then(() => this.playBufferNow(ctx, decoded, volume, rate));
      } else {
        this.playBufferNow(ctx, decoded, volume, rate);
      }
    });
  }

  playKey(pack: KeyboardSoundPack, volume: number): void {
    if (pack === 'off' || volume <= 0) return;
    this.unlock();
    const meta = SOUND_PACKS.find((p) => p.id === pack);
    if (!meta?.files || meta.files.length === 0) return;

    const idx = this.variantCursor.get(pack) ?? 0;
    this.variantCursor.set(pack, (idx + 1) % meta.files.length);
    const url = meta.files[idx];

    // Subtle organic variance in pitch (±2.5%) and loudness (±4%) like physical switches
    const rate = 0.975 + Math.random() * 0.05;
    const variedVol = volume * (0.96 + Math.random() * 0.08);
    this.triggerUrl(url, variedVol, rate);
  }

  /** Play a realistic 3-keystroke preview burst so users clearly hear the switch cadence */
  previewPack(pack: KeyboardSoundPack, volume: number): void {
    if (pack === 'off' || volume <= 0) return;
    this.playKey(pack, volume);
    window.setTimeout(() => this.playKey(pack, volume), 105);
    window.setTimeout(() => this.playKey(pack, volume), 210);
  }

  playCorrect(enabled: boolean, volume: number): void {
    if (!enabled || volume <= 0) return;
    this.unlock();
    this.triggerUrl(FEEDBACK_FILES.correct, Math.min(1, volume * 0.8), 1.0);
  }

  playError(enabled: boolean, volume: number): void {
    if (!enabled || volume <= 0) return;
    this.unlock();
    this.triggerUrl(FEEDBACK_FILES.error, Math.min(1, volume * 0.85), 1.0);
  }

  playComplete(enabled: boolean, volume: number): void {
    if (!enabled || volume <= 0) return;
    this.unlock();
    this.triggerUrl(FEEDBACK_FILES.complete, Math.min(1, volume * 0.85), 1.0);
  }
}

export const soundManager = new SoundManager();
