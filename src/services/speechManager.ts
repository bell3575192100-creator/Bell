import type { AccentType } from '@/types';

/**
 * Pure Youdao human-recorded pronunciation engine (US / UK),
 * with Safari-safe persistent HTMLAudioElement reuse so async playback
 * (e.g. after completing a word or switching to a new word) stays reliable
 * without ever falling back to robotic browser TTS.
 */
class SpeechManager {
  private audio: HTMLAudioElement | null = null;
  private playToken = 0;
  private cancelResolvers = new Set<() => void>();

  private getAudioElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.preload = 'auto';
    }
    return this.audio;
  }

  stop(): void {
    this.playToken++;
    if (this.audio) {
      try {
        this.audio.onended = null;
        this.audio.onerror = null;
        this.audio.oncanplay = null;
        this.audio.onloadedmetadata = null;
        this.audio.pause();
      } catch {
        // ignore
      }
    }
    const pending = Array.from(this.cancelResolvers);
    this.cancelResolvers.clear();
    for (const resolve of pending) {
      resolve();
    }
  }

  /**
   * Play Youdao human pronunciation (resolves once playback starts).
   */
  async speak(
    text: string,
    options: { accent: AccentType; rate?: number; volume?: number } = { accent: 'us' },
  ): Promise<'youdao' | 'none'> {
    return this.playYoudao(text, options, false);
  }

  /**
   * Play Youdao human pronunciation and resolve only after playback finishes
   * (or when cancelled via `stop()`).
   */
  async speakAndWait(
    text: string,
    options: { accent: AccentType; rate?: number; volume?: number } = { accent: 'us' },
  ): Promise<'youdao' | 'none'> {
    return this.playYoudao(text, options, true);
  }

  private async playYoudao(
    text: string,
    options: { accent: AccentType; rate?: number; volume?: number },
    waitForEnd: boolean,
  ): Promise<'youdao' | 'none'> {
    const clean = text.trim();
    if (!clean || typeof window === 'undefined') return 'none';
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'none';

    this.stop();
    const token = this.playToken;
    const rate = Math.max(0.7, Math.min(1.4, options.rate ?? 1.0));
    const volume = Math.max(0, Math.min(1, options.volume ?? 0.92));

    const typeParam = options.accent === 'uk' ? 1 : 2;
    const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=${typeParam}`;

    const audio = this.getAudioElement();
    if (!audio) return 'none';

    const ok = await new Promise<boolean>((resolve) => {
      let settled = false;
      let startedPlaying = false;
      let endSafetyTimer: ReturnType<typeof setTimeout> | null = null;

      const onCancel = () => finish(false);

      const finish = (success: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(loadTimeoutId);
        if (endSafetyTimer) clearTimeout(endSafetyTimer);
        this.cancelResolvers.delete(onCancel);
        resolve(success);
      };

      this.cancelResolvers.add(onCancel);

      const loadTimeoutId = setTimeout(() => {
        if (!startedPlaying) {
          try {
            audio.pause();
          } catch {
            // ignore
          }
          finish(false);
        }
      }, 4500);

      audio.onloadedmetadata = () => {
        if (token !== this.playToken) return;
        try {
          audio.playbackRate = rate;
        } catch {
          // ignore
        }
      };

      audio.onended = () => {
        if (token !== this.playToken) return;
        if (waitForEnd) finish(true);
      };

      audio.onerror = () => {
        if (token !== this.playToken) return;
        finish(false);
      };

      audio.volume = volume;
      audio.playbackRate = rate;

      const canReuseCurrent =
        audio.src === url && !audio.error && audio.readyState >= 2;
      if (canReuseCurrent) {
        try {
          audio.currentTime = 0;
        } catch {
          audio.src = url;
        }
      } else {
        audio.src = url;
      }

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (settled || token !== this.playToken) {
              finish(false);
              return;
            }
            startedPlaying = true;
            clearTimeout(loadTimeoutId);
            try {
              audio.playbackRate = rate;
            } catch {
              // ignore
            }
            if (!waitForEnd) {
              finish(true);
              return;
            }
            const estDurationMs =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? Math.ceil((audio.duration / Math.max(0.5, rate)) * 1000) + 1200
                : 10000;
            endSafetyTimer = setTimeout(
              () => finish(true),
              Math.min(15000, Math.max(4000, estDurationMs)),
            );
          })
          .catch(() => finish(false));
      } else {
        startedPlaying = true;
        clearTimeout(loadTimeoutId);
        if (!waitForEnd) {
          finish(true);
        }
      }
    });

    if (token !== this.playToken) return 'none';
    return ok ? 'youdao' : 'none';
  }
}

export const speechManager = new SpeechManager();
