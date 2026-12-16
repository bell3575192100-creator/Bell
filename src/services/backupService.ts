import { db, formatLocalDate } from '@/db/database';
import type { AppSettings, BackupPayload } from '@/types';

export async function buildBackupPayload(settings: AppSettings): Promise<BackupPayload> {
  const [books, words, progress, mistakes, dailyLogs] = await Promise.all([
    db.books.toArray(),
    db.words.toArray(),
    db.progress.toArray(),
    db.mistakes.toArray(),
    db.dailyLogs.toArray(),
  ]);

  return {
    app: 'TypeQwerty',
    version: '1.2.2',
    exportedAt: new Date().toISOString(),
    settings,
    data: {
      books,
      words,
      progress,
      mistakes,
      dailyLogs,
    },
  };
}

export function downloadBackupFile(payload: BackupPayload): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `typeqwerty-backup-${formatLocalDate(new Date())}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseBackupJson(rawText: string): BackupPayload {
  const parsed = JSON.parse(rawText) as Partial<BackupPayload>;
  if (!parsed || parsed.app !== 'TypeQwerty' || !parsed.data) {
    throw new Error('无效的 TypeQwerty 备份文件格式');
  }
  if (!Array.isArray(parsed.data.books) || !Array.isArray(parsed.data.words)) {
    throw new Error('备份文件缺少词书或词条数据');
  }
  return parsed as BackupPayload;
}

export async function restoreBackupPayload(
  payload: BackupPayload,
  mode: 'overwrite' | 'merge',
): Promise<{ books: number; words: number; mistakes: number }> {
  const { books, words, progress = [], mistakes = [], dailyLogs = [] } = payload.data;

  await db.transaction(
    'rw',
    [db.books, db.words, db.progress, db.mistakes, db.dailyLogs],
    async () => {
      if (mode === 'overwrite') {
        await Promise.all([
          db.books.clear(),
          db.words.clear(),
          db.progress.clear(),
          db.mistakes.clear(),
          db.dailyLogs.clear(),
        ]);
      }

      if (books.length > 0) await db.books.bulkPut(books);
      if (words.length > 0) await db.words.bulkPut(words);
      if (progress.length > 0) await db.progress.bulkPut(progress);
      if (mistakes.length > 0) await db.mistakes.bulkPut(mistakes);
      if (dailyLogs.length > 0) await db.dailyLogs.bulkPut(dailyLogs);
    },
  );

  return {
    books: books.length,
    words: words.length,
    mistakes: mistakes.length,
  };
}
