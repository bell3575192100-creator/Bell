import React, { useEffect, useState } from 'react';
import { ensureStarterBook } from '@/db/database';
import { useAppStore } from '@/stores/useAppStore';
import { TopNav } from '@/components/TopNav';
import { TypingPage } from '@/pages/TypingPage';
import { WordBooksPage } from '@/pages/WordBooksPage';
import { ReviewPage } from '@/pages/ReviewPage';
import { ErrorBookPage } from '@/pages/ErrorBookPage';
import { StatsSettingsPage } from '@/pages/StatsSettingsPage';

export const App: React.FC = () => {
  const activeTab = useAppStore((s) => s.activeTab);
  const theme = useAppStore((s) => s.theme);
  const activeBookId = useAppStore((s) => s.activeBookId);
  const setActiveBook = useAppStore((s) => s.setActiveBook);
  const [ready, setReady] = useState(false);

  // Sync light / dark / system theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const isDark = theme === 'dark' || (theme === 'system' && media.matches);
      root.classList.toggle('dark', isDark);
    };

    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  // Seed minimal starter guide wordbook on first visit
  useEffect(() => {
    let mounted = true;
    void ensureStarterBook()
      .then((starterId) => {
        if (!mounted) return;
        if (!activeBookId && starterId) {
          setActiveBook(starterId, 0);
        }
      })
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="min-h-screen min-h-[100dvh] bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col">
      <TopNav />
      <div className="flex-1 flex flex-col">
        {!ready ? (
          <div className="flex h-64 items-center justify-center text-sm text-slate-400">
            正在初始化本地词库...
          </div>
        ) : (
          <>
            {activeTab === 'typing' && <TypingPage />}
            {activeTab === 'books' && <WordBooksPage />}
            {activeTab === 'review' && <ReviewPage />}
            {activeTab === 'mistakes' && <ErrorBookPage />}
            {activeTab === 'settings' && <StatsSettingsPage />}
          </>
        )}
      </div>
    </div>
  );
};

export default App;
