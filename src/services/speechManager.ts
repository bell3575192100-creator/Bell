import type { AccentType } from '@/types';

class SpeechManager {
  private currentAudio: HTMLAudioElement | null = null;
  private playToken = 0;

  stop(): void {
    this.playToken++;
    if (this.currentAudio) {
      try {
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
  }

  /**
   * Dual-mode pronunciation:
   * 1. Online primary: Youdao audio API (type=1 UK, type=2 US) with 2.8s timeout
   * 2. Offline / error seamless fallback: browser Web Speech API (supports words & phrases)
   */
  async speak(
    text: string,
    options: { accent: AccentType; rate?: number; volume?: number } = { accent: 'us' },
  ): Promise<'youdao' | 'webspeech' | 'none'> {
    const clean = text.trim();
    if (!clean || typeof window === 'undefined') return 'none';

    this.stop();
    const token = this.playToken;
    const rate = options.rate ?? 1.0;
    const volume = options.volume ?? 0.9;

    // If explicitly offline, jump straight to Web Speech API
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return this.speakViaWebSpeech(clean, options.accent, rate, volume) ? 'webspeech' : 'none';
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
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        resolve(ok);
      };

      const timeoutId = setTimeout(() => {
        try {
          audio.pause();
        } catch {
          // ignore
        }
        finish(false);
      }, 2800);

      audio.oncanplaythrough = () => {
        if (token !== this.playToken) {
          finish(false);
          return;
        }
        audio
          .play()
          .then(() => finish(true))
          .catch(() => finish(false));
      };

      audio.onerror = () => finish(false);
      audio.src = url;
    });

    if (token !== this.playToken) return 'none';
    if (playedOnline) return 'youdao';

    return this.speakViaWebSpeech(clean, options.accent, rate, volume) ? 'webspeech' : 'none';
  }

  private speakViaWebSpeech(
    text: string,
    accent: AccentType,
    rate: number,
    volume: number,
  ): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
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

      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }
}

export const speechManager = new SpeechManager();
