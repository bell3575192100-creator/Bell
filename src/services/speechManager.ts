import type { AccentType } from '@/types';

class SpeechManager {
  private currentAudio: HTMLAudioElement | null = null;
  private playToken = 0;
  private cancelResolvers = new Set<() => void>();

  stop(): void {
    this.playToken++;
    if (this.currentAudio) {
      try {
        this.currentAudio.onended = null;
        this.currentAudio.onerror = null;
        this.currentAudio.oncanplay = null;
        this.currentAudio.pause();
        this.currentAudio.src = '';
      } catch {
        // ignore
      }
      this.currentAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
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
   * Dual-mode pronunciation (resolves once playback starts).
   */
  async speak(
    text: string,
    options: { accent: AccentType; rate?: number; volume?: number } = { accent: 'us' },
  ): Promise<'youdao' | 'webspeech' | 'none'> {
    return this.playInternal(text, options, false);
  }

  /**
   * Dual-mode pronunciation that resolves only after the audio playback actually finishes
   * (or when cancelled via `stop()`). Ideal for pausing at least 2s or full audio duration.
   */
  async speakAndWait(
    text: string,
    options: { accent: AccentType; rate?: number; volume?: number } = { accent: 'us' },
  ): Promise<'youdao' | 'webspeech' | 'none'> {
    return this.playInternal(text, options, true);
  }

  private async playInternal(
    text: string,
    options: { accent: AccentType; rate?: number; volume?: number },
    waitForEnd: boolean,
  ): Promise<'youdao' | 'webspeech' | 'none'> {
    const clean = text.trim();
    if (!clean || typeof window === 'undefined') return 'none';

    this.stop();
    const token = this.playToken;
    const rate = options.rate ?? 1.0;
    const volume = options.volume ?? 0.9;

    // If explicitly offline, jump straight to Web Speech API
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const ok = await this.speakViaWebSpeech(clean, options.accent, rate, volume, waitForEnd, token);
      return ok ? 'webspeech' : 'none';
    }

    const typeParam = options.accent === 'uk' ? 1 : 2;
    const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=${typeParam}`;

    const playedOnline = await new Promise<boolean>((resolve) => {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.volume = Math.max(0, Math.min(1, volume));
      audio.playbackRate = Math.max(0.7, Math.min(1.4, rate));
      this.currentAudio = audio;

      let settled = false;
      let startedPlaying = false;
      let endSafetyTimer: ReturnType<typeof setTimeout> | null = null;

      const onCancel = () => finish(true);

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(loadTimeoutId);
        if (endSafetyTimer) clearTimeout(endSafetyTimer);
        this.cancelResolvers.delete(onCancel);
        resolve(ok);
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
      }, 2800);

      const triggerPlay = () => {
        if (startedPlaying || settled) return;
        if (token !== this.playToken) {
          finish(false);
          return;
        }
        startedPlaying = true;
        clearTimeout(loadTimeoutId);

        audio
          .play()
          .then(() => {
            if (!waitForEnd) {
              finish(true);
              return;
            }
            // Wait for audio.onended, with a generous safety cap in case browser drops onended
            const estDurationMs =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? Math.ceil((audio.duration / Math.max(0.5, audio.playbackRate)) * 1000) + 1200
                : 10000;
            endSafetyTimer = setTimeout(() => finish(true), Math.min(15000, Math.max(4000, estDurationMs)));
          })
          .catch(() => finish(false));
      };

      audio.oncanplay = triggerPlay;
      audio.oncanplaythrough = triggerPlay;
      audio.onended = () => {
        if (waitForEnd) finish(true);
      };
      audio.onerror = () => finish(false);
      audio.src = url;
    });

    if (token !== this.playToken) return 'none';
    if (playedOnline) return 'youdao';

    const ok = await this.speakViaWebSpeech(clean, options.accent, rate, volume, waitForEnd, token);
    return ok ? 'webspeech' : 'none';
  }

  private speakViaWebSpeech(
    text: string,
    accent: AccentType,
    rate: number,
    volume: number,
    waitForEnd: boolean,
    token: number,
  ): Promise<boolean> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        const targetLang = accent === 'uk' ? 'en-GB' : 'en-US';
        utterance.lang = targetLang;
        utterance.rate = Math.max(0.7, Math.min(1.4, rate));
        utterance.volume = Math.max(0, Math.min(1, volume));

        const voices = window.speechSynthesis.getVoices();
        const matchedVoice =
          voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en'));
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }

        if (!waitForEnd) {
          window.speechSynthesis.speak(utterance);
          resolve(true);
          return;
        }

        let settled = false;
        const onCancel = () => finish(true);
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          clearTimeout(safetyTimer);
          this.cancelResolvers.delete(onCancel);
          resolve(ok);
        };

        this.cancelResolvers.add(onCancel);

        // Safety cap in case Safari/Chrome Web Speech fails to fire onend
        const estMs = Math.min(12000, Math.max(3500, text.length * 240));
        const safetyTimer = setTimeout(() => finish(true), estMs);

        utterance.onend = () => finish(true);
        utterance.onerror = () => finish(false);

        if (token !== this.playToken) {
          finish(false);
          return;
        }
        window.speechSynthesis.speak(utterance);
      } catch {
        resolve(false);
      }
    });
  }
}

export const speechManager = new SpeechManager();
