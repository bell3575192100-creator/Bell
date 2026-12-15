import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CalendarClock,
  Keyboard,
  Monitor,
  Moon,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import { useAppStore } from '@/stores/useAppStore';
import type { NavTab, ThemeMode } from '@/types';
import { SoundSettingsPopover } from './SoundSettingsPopover';

export const TopNav: React.FC = () => {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const soundPack = useAppStore((s) => s.soundPack);

  const [soundOpen, setSoundOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const mistakeCount = useLiveQuery(() => db.mistakes.count(), [], 0);
  const dueCount = useLiveQuery(
    () => db.progress.where('nextReviewDate').belowOrEqual(Date.now()).count(),
    [],
    0,
  );

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setSoundOpen(false);
      }
    };
    if (soundOpen) {
      document.addEventListener('mousedown', onDocClick);
    }
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [soundOpen]);

  const cycleTheme = () => {
    const order: ThemeMode[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  const themeLabel = theme === 'light' ? '浅色模式' : theme === 'dark' ? '暗黑模式' : '跟随系统';
  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    badgeTone?: 'indigo' | 'rose';
  }[] = [
    { id: 'typing', label: '打字练习', icon: Keyboard },
    { id: 'books', label: '词书管理', icon: BookOpen },
    { id: 'review', label: '复习计划', icon: CalendarClock, badge: dueCount, badgeTone: 'indigo' },
    { id: 'mistakes', label: '错题本', icon: AlertCircle, badge: mistakeCount, badgeTone: 'rose' },
    { id: 'settings', label: '统计与备份', icon: BarChart3 },
  ];

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 sm:h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        {/* Brand */}
        <button
          type="button"
          onClick={() => setActiveTab('typing')}
          className="flex items-center gap-2.5 text-left group"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/25 transition-transform group-hover:scale-105">
            <Keyboard className="h-5 w-5" />
          </div>
          <div className="hidden sm:block">
            <div className="flex items-center gap-1.5">
              <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                TypeQwerty
              </span>
              <span className="rounded-full bg-indigo-50 dark:bg-indigo-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-800/60">
                v1.2.1
              </span>
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-none mt-0.5">
              离线打字记单词 · 词组与默写
            </p>
          </div>
        </button>

        {/* Center Nav */}
        <nav className="no-scrollbar flex items-center gap-1 overflow-x-auto py-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden md:inline">{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.2 text-[10px] font-bold leading-4 ${
                      item.badgeTone === 'rose'
                        ? 'bg-rose-500 text-white'
                        : 'bg-indigo-500 text-white'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setSoundOpen((o) => !o)}
              title="音效、发音与防错设置"
              className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                soundOpen
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-600 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {soundPack === 'off' ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            {soundOpen && <SoundSettingsPopover onClose={() => setSoundOpen(false)} />}
          </div>

          <button
            type="button"
            onClick={cycleTheme}
            title={`切换主题（当前：${themeLabel}）`}
            className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
          >
            <ThemeIcon className="h-4 w-4" />
            <span className="hidden lg:inline">{themeLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
