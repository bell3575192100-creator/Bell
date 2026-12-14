import { Howl, Howler } from 'howler';
import type { KeyboardSoundPack } from '@/types';

export interface SoundPackMeta {
  id: KeyboardSoundPack;
  label: string;
  desc: string;
  file?: string;
}

export const SOUND_PACKS: SoundPackMeta[] = [
  { id: 'cherry-blue', label: 'Cherry MX 青轴', desc: '清脆段落感 · 机械咔哒声', file: '/sounds/key-cherry-blue.wav' },
  { id: 'cherry-brown', label: 'Cherry MX 茶轴', desc: '微段落万金油 · 均衡顺滑', file: '/sounds/key-cherry-brown.wav' },
  { id: 'cherry-red', label: 'Cherry MX 红轴', desc: '线性轻盈 · 低噪柔和', file: '/sounds/key-cherry-red.wav' },
  { id: 'topre', label: 'Topre 静电容', desc: '醇厚雨滴声 · 温暖麻将音', file: '/sounds/key-topre.wav' },
  { id: 'typewriter', label: '复古打字机', desc: '金属机械撞击 · 节奏感强', file: '/sounds/key-typewriter.wav' },
  { id: 'off', label: '关闭按键音', desc: '静音打字专注模式' },
];

class SoundManager {
  private keyHowls = new Map<string, Howl>();
  private correctHowl: Howl | null = null;
  private errorHowl: Howl | null = null;
  private completeHowl: Howl | null = null;
  private unlocked = false;

  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    try {
      const ctx = Howler.ctx;
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }
    } catch {
      // Ignore in non-browser / test environments
    }
  }

  private getKeyHowl(pack: KeyboardSoundPack): Howl | null {
    if (pack === 'off') return null;
    const existing = this.keyHowls.get(pack);
    if (existing) return existing;
    const meta = SOUND_PACKS.find((p) => p.id === pack);
    if (!meta?.file) return null;
    const howl = new Howl({
      src: [meta.file],
      preload: true,
      pool: 12,
    });
    this.keyHowls.set(pack, howl);
    return howl;
  }

  playKey(pack: KeyboardSoundPack, volume: number): void {
    if (pack === 'off' || volume <= 0) return;
    this.unlock();
    const howl = this.getKeyHowl(pack);
    if (!howl) return;
    const id = howl.play();
    howl.volume(volume, id);
    // Subtle natural pitch variance like real mechanical keys
    howl.rate(0.96 + Math.random() * 0.08, id);
  }

  playCorrect(enabled: boolean, volume: number): void {
    if (!enabled || volume <= 0) return;
    this.unlock();
    if (!this.correctHowl) {
      this.correctHowl = new Howl({ src: ['/sounds/correct.wav'], preload: true, pool: 4 });
    }
    const id = this.correctHowl.play();
    this.correctHowl.volume(Math.min(1, volume * 0.85), id);
  }

  playError(enabled: boolean, volume: number): void {
    if (!enabled || volume <= 0) return;
    this.unlock();
    if (!this.errorHowl) {
      this.errorHowl = new Howl({ src: ['/sounds/error.wav'], preload: true, pool: 4 });
    }
    const id = this.errorHowl.play();
    this.errorHowl.volume(Math.min(1, volume * 0.9), id);
  }

  playComplete(enabled: boolean, volume: number): void {
    if (!enabled || volume <= 0) return;
    this.unlock();
    if (!this.completeHowl) {
      this.completeHowl = new Howl({ src: ['/sounds/complete.wav'], preload: true, pool: 2 });
    }
    const id = this.completeHowl.play();
    this.completeHowl.volume(Math.min(1, volume * 0.9), id);
  }
}

export const soundManager = new SoundManager();
