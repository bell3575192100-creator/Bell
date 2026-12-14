import React from 'react';
import { Check, Volume2, X } from 'lucide-react';
import { useAppStore } from '@/stores/useAppStore';
import { SOUND_PACKS, soundManager } from '@/services/soundManager';
import { speechManager } from '@/services/speechManager';

interface Props {
  onClose: () => void;
}

export const SoundSettingsPopover: React.FC<Props> = ({ onClose }) => {
  const {
    soundPack,
    setSoundPack,
    soundVolume,
    setSoundVolume,
    feedbackSoundEnabled,
    setFeedbackSoundEnabled,
    pronunciationEnabled,
    setPronunciationEnabled,
    accent,
    setAccent,
    autoPronounceOnNew,
    setAutoPronounceOnNew,
    autoPronounceOnComplete,
    setAutoPronounceOnComplete,
    speechRate,
    setSpeechRate,
    errorBehavior,
    setErrorBehavior,
  } = useAppStore();

  return (
    <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xl shadow-slate-900/10 dark:shadow-black/40 z-50 animate-pop">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-indigo-500" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            音效、发音与打字手感
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 space-y-4 max-h-[75vh] overflow-y-auto pr-1">
        {/* Keyboard Sound Pack */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              机械键盘轴体音效
            </span>
            <span className="text-xs text-slate-400">{Math.round(soundVolume * 100)}%</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {SOUND_PACKS.map((pack) => {
              const selected = soundPack === pack.id;
              return (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => {
                    setSoundPack(pack.id);
                    if (pack.id !== 'off') {
                      soundManager.playKey(pack.id, soundVolume || 0.7);
                    }
                  }}
                  className={`flex items-start justify-between rounded-xl border px-2.5 py-2 text-left transition-all ${
                    selected
                      ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div>
                    <div className="text-xs font-medium">{pack.label}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight mt-0.5">
                      {pack.desc}
                    </div>
                  </div>
                  {selected && <Check className="h-3.5 w-3.5 text-indigo-500 shrink-0 mt-0.5" />}
                </button>
              );
            })}
          </div>
          <div className="mt-2.5 flex items-center gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">音量</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={soundVolume}
              onChange={(e) => setSoundVolume(parseFloat(e.target.value))}
              className="w-full accent-indigo-600 h-1.5 rounded-lg cursor-pointer"
            />
          </div>
          <label className="mt-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <span>正确 / 输错 / 通关提示音</span>
            <input
              type="checkbox"
              checked={feedbackSoundEnabled}
              onChange={(e) => setFeedbackSoundEnabled(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
          </label>
        </div>

        {/* Pronunciation */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              单词与短语读音（有道 + 离线兜底）
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={pronunciationEnabled}
              onClick={() => {
                const next = !pronunciationEnabled;
                setPronunciationEnabled(next);
                if (!next) {
                  speechManager.stop();
                }
              }}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                pronunciationEnabled ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
              title={pronunciationEnabled ? '关闭单词读音' : '开启单词读音'}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                  pronunciationEnabled ? 'translate-x-4.5 translate-x-[18px]' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className={pronunciationEnabled ? 'space-y-2.5' : 'space-y-2.5 opacity-45 pointer-events-none'}>
          <div className="grid grid-cols-2 gap-2">
            {(['us', 'uk'] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => {
                  setAccent(a);
                  void speechManager.speak('pronunciation', { accent: a, rate: speechRate });
                }}
                className={`rounded-lg border py-1.5 text-xs font-medium transition-colors ${
                  accent === a
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {a === 'us' ? '🇺🇸 美式发音 (US)' : '🇬🇧 英式发音 (UK)'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
              语速 {speechRate.toFixed(1)}x
            </span>
            <input
              type="range"
              min={0.7}
              max={1.3}
              step={0.1}
              value={speechRate}
              onChange={(e) => setSpeechRate(parseFloat(e.target.value))}
              className="w-full accent-indigo-600 h-1.5 rounded-lg cursor-pointer"
            />
          </div>

          <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <span>切换新词时自动朗读</span>
            <input
              type="checkbox"
              checked={autoPronounceOnNew}
              onChange={(e) => setAutoPronounceOnNew(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
          </label>
          <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <span>拼写完成后再次朗读</span>
            <input
              type="checkbox"
              checked={autoPronounceOnComplete}
              onChange={(e) => setAutoPronounceOnComplete(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
          </label>
          </div>
        </div>

        {/* Muscle memory error behavior */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            防错肌肉记忆模式
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setErrorBehavior('reset')}
              className={`rounded-lg border p-2 text-left transition-colors ${
                errorBehavior === 'reset'
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <div className="text-xs font-medium">清空重打（经典）</div>
              <div className="text-[10px] opacity-75 mt-0.5">输错后清空当前词条，杜绝错误肌肉记忆</div>
            </button>
            <button
              type="button"
              onClick={() => setErrorBehavior('block')}
              className={`rounded-lg border p-2 text-left transition-colors ${
                errorBehavior === 'block'
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <div className="text-xs font-medium">原地纠错（柔和）</div>
              <div className="text-[10px] opacity-75 mt-0.5">停留在出错字符处，敲对后继续前进</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
