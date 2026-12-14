import type { ParsedImportItem, SentenceItem } from '@/types';

const LEADING_NOISE_RE = /^[\s\d.\-•·*#()[\]'"`“”‘’、]+/;
const TRAILING_NOISE_RE = /[\s.,;:!?()[\]'"`“”‘’]+$/;
const CJK_RE = /[\u4e00-\u9fff]/;

export function cleanEnglishTerm(raw: string): string {
  let s = raw.trim();
  // Remove leading numbering like "1. " or "12) "
  s = s.replace(/^\d+\s*[.)、:：-]\s*/, '');
  s = s.replace(LEADING_NOISE_RE, '').replace(TRAILING_NOISE_RE, '');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function splitTransField(raw: string): string[] {
  return raw
    .split(/[;\n；]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/**
 * Parse a single line of pasted or TXT/CSV text.
 * Preserves spaces inside English phrases (e.g. "look forward to") without breaking them apart!
 */
export function parseTextLine(line: string): ParsedImportItem | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
    return null;
  }

  let rawTerm = trimmed;
  let rawMeaning = '';

  // 1. Tab-separated (highest priority, unambiguous for phrases)
  if (trimmed.includes('\t')) {
    const [left, ...rest] = trimmed.split('\t');
    rawTerm = left;
    rawMeaning = rest.join(' ').trim();
  }
  // 2. Pipe-separated: "look forward to | 期待；盼望"
  else if (trimmed.includes('|')) {
    const [left, ...rest] = trimmed.split('|');
    rawTerm = left;
    rawMeaning = rest.join(' ').trim();
  }
  // 3. Comma-separated (only split when right side has meaning/Chinese or CSV style)
  else if (trimmed.includes(',')) {
    const idx = trimmed.indexOf(',');
    const left = trimmed.slice(0, idx).trim();
    const right = trimmed.slice(idx + 1).trim();
    if (left && right && !CJK_RE.test(left)) {
      rawTerm = left;
      rawMeaning = right;
    }
  }
  // 4. "term - 中文释义" or "term — 中文释义"
  else if (/\s+[-–—]\s+/.test(trimmed)) {
    const parts = trimmed.split(/\s+[-–—]\s+/);
    if (parts.length >= 2 && !CJK_RE.test(parts[0])) {
      rawTerm = parts[0];
      rawMeaning = parts.slice(1).join(' - ').trim();
    }
  }
  // 5. Inline English term followed by Chinese meaning with spaces: "look forward to 期待；盼望"
  else if (CJK_RE.test(trimmed)) {
    const firstCjkIdx = trimmed.search(CJK_RE);
    if (firstCjkIdx > 0) {
      const left = trimmed.slice(0, firstCjkIdx).trim();
      const right = trimmed.slice(firstCjkIdx).trim();
      // Also strip trailing POS marker like "n." / "vt." that belongs to Chinese meaning
      const posMatch = left.match(/^(.*?)\s+((?:n|v|vt|vi|adj|adv|prep|conj|pron|int|art)\.)\s*$/i);
      if (posMatch) {
        rawTerm = posMatch[1];
        rawMeaning = `${posMatch[2]} ${right}`;
      } else {
        rawTerm = left;
        rawMeaning = right;
      }
    }
  }

  const word = cleanEnglishTerm(rawTerm);
  if (!word || CJK_RE.test(word) || !/[a-zA-Z]/.test(word)) {
    return null;
  }

  // Skip common header rows
  const lower = word.toLowerCase();
  if (['word', 'words', 'term', 'phrase', 'headword', 'vocabulary', 'english'].includes(lower) &&
      (!rawMeaning || ['meaning', 'translation', 'trans', '释义', '中文', '翻译'].includes(rawMeaning.toLowerCase()))) {
    return null;
  }

  return {
    word,
    importedTrans: rawMeaning ? splitTransField(rawMeaning) : [],
    importedSentences: [],
  };
}

export function deduplicateParsedItems(items: ParsedImportItem[]): ParsedImportItem[] {
  const map = new Map<string, ParsedImportItem>();
  for (const item of items) {
    const key = item.word.toLowerCase();
    const existing = map.get(key);
    if (!existing) {
      map.set(key, item);
    } else {
      // Merge extra translations/sentences if duplicate provided more info
      if (existing.importedTrans.length === 0 && item.importedTrans.length > 0) {
        existing.importedTrans = item.importedTrans;
      }
      if (existing.importedSentences.length === 0 && item.importedSentences.length > 0) {
        existing.importedSentences = item.importedSentences;
      }
    }
  }
  return Array.from(map.values());
}

export function parsePlainText(content: string): ParsedImportItem[] {
  const lines = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const parsed: ParsedImportItem[] = [];
  for (const line of lines) {
    const item = parseTextLine(line);
    if (item) parsed.push(item);
  }
  return deduplicateParsedItems(parsed);
}

/**
 * Parse JSON from Qwerty Learner, TypeWords, englishPhrase.json, or generic arrays.
 */
export function parseJsonContent(content: string): ParsedImportItem[] {
  const raw = JSON.parse(content);
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.words)
      ? raw.words
      : Array.isArray(raw?.data)
        ? raw.data
        : Array.isArray(raw?.list)
          ? raw.list
          : [];

  const out: ParsedImportItem[] = [];
  for (const entry of list) {
    if (typeof entry === 'string') {
      const item = parseTextLine(entry);
      if (item) out.push(item);
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;

    const rawWord = String(
      obj.word ?? obj.name ?? obj.phrase ?? obj.headWord ?? obj.term ?? '',
    ).trim();
    const word = cleanEnglishTerm(rawWord);
    if (!word || !/[a-zA-Z]/.test(word)) continue;

    const importedTrans: string[] = [];
    const importedSentences: SentenceItem[] = [];

    // 1. Qwerty Learner / generic trans array or string
    if (Array.isArray(obj.trans)) {
      for (const t of obj.trans) {
        if (typeof t === 'string' && t.trim()) {
          importedTrans.push(t.trim());
        } else if (t && typeof t === 'object') {
          const to = t as Record<string, unknown>;
          const pos = to.pos ? `${to.pos}. ` : '';
          const cn = String(to.cn ?? to.tranCn ?? to.meaning ?? '').trim();
          if (cn) importedTrans.push(`${pos}${cn}`);
        }
      }
    } else if (typeof obj.trans === 'string' && obj.trans.trim()) {
      importedTrans.push(...splitTransField(obj.trans));
    } else if (typeof obj.tran === 'string' && obj.tran.trim()) {
      importedTrans.push(...splitTransField(obj.tran));
    } else if (typeof obj.meaning === 'string' && obj.meaning.trim()) {
      importedTrans.push(...splitTransField(obj.meaning));
    } else if (typeof obj.translation === 'string' && obj.translation.trim()) {
      importedTrans.push(...splitTransField(obj.translation));
    }

    // 2. englishPhrase.json format: translations: [{ sCN, sentence, tran }]
    if (Array.isArray(obj.translations)) {
      for (const t of obj.translations) {
        if (!t || typeof t !== 'object') continue;
        const to = t as Record<string, unknown>;
        const cn = String(to.sCN ?? to.meaning ?? '').trim();
        if (cn && !importedTrans.includes(cn)) importedTrans.push(cn);
        const en = String(to.sentence ?? '').trim();
        const zh = String(to.tran ?? to.sCn ?? '').trim();
        if (en) importedSentences.push({ en, zh });
      }
    }

    // 3. TypeWords / generic sentences
    if (Array.isArray(obj.sentences)) {
      for (const s of obj.sentences) {
        if (!s || typeof s !== 'object') continue;
        const so = s as Record<string, unknown>;
        const en = String(so.en ?? so.c ?? so.sContent ?? so.sentence ?? '').trim();
        const zh = String(so.zh ?? so.cn ?? so.sCn ?? so.tran ?? '').trim();
        if (en) importedSentences.push({ en, zh });
      }
    } else if (typeof obj.sentence === 'string' && obj.sentence.trim()) {
      importedSentences.push({
        en: obj.sentence.trim(),
        zh: String(obj.sCN ?? obj.sCn ?? '').trim(),
      });
    }

    const importedUkPhone = String(obj.ukphone ?? obj.phonetic1 ?? '').trim() || undefined;
    const importedUsPhone = String(obj.usphone ?? obj.phonetic0 ?? obj.phonetic ?? '').trim() || undefined;

    out.push({
      word,
      importedTrans: importedTrans.slice(0, 4),
      importedSentences: importedSentences.slice(0, 3),
      importedUkPhone,
      importedUsPhone,
    });
  }

  return deduplicateParsedItems(out);
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedImportItem[]> {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];

  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  const items: ParsedImportItem[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row) || row.length === 0) continue;
    const col0 = String(row[0] ?? '').trim();
    const col1 = String(row[1] ?? '').trim();
    const col2 = String(row[2] ?? '').trim();
    const col3 = String(row[3] ?? '').trim();

    if (!col0) continue;
    const word = cleanEnglishTerm(col0);
    if (!word || !/[a-zA-Z]/.test(word)) continue;

    // Skip header row
    if (
      i === 0 &&
      ['word', 'term', 'phrase', '单词', '英文', '词条'].includes(col0.toLowerCase())
    ) {
      continue;
    }

    const importedSentences: SentenceItem[] = [];
    if (col2 && /[a-zA-Z]/.test(col2) && col2.includes(' ')) {
      importedSentences.push({ en: col2, zh: col3 });
    }

    items.push({
      word,
      importedTrans: col1 ? splitTransField(col1) : [],
      importedSentences,
    });
  }

  return deduplicateParsedItems(items);
}

export async function parseImportFile(file: File): Promise<ParsedImportItem[]> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'xlsx' || ext === 'xls') {
    return parseSpreadsheetFile(file);
  }
  const text = await file.text();
  if (ext === 'json') {
    return parseJsonContent(text);
  }
  if (ext === 'csv') {
    // Use SheetJS for proper RFC-4180 quoted CSV support, fallback to line parser
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(text, { type: 'string' });
      const sheetName = wb.SheetNames[0];
      if (sheetName) {
        const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], {
          header: 1,
          defval: '',
        });
        const items: ParsedImportItem[] = [];
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          if (!Array.isArray(row) || row.length === 0) continue;
          const col0 = String(row[0] ?? '').trim();
          const col1 = String(row[1] ?? '').trim();
          if (!col0) continue;
          if (i === 0 && ['word', 'term', 'phrase', '单词', '英文'].includes(col0.toLowerCase())) {
            continue;
          }
          const word = cleanEnglishTerm(col0);
          if (!word || !/[a-zA-Z]/.test(word)) continue;
          items.push({
            word,
            importedTrans: col1 ? splitTransField(col1) : [],
            importedSentences: [],
          });
        }
        if (items.length > 0) return deduplicateParsedItems(items);
      }
    } catch {
      // Fallback to plain text parser below
    }
  }
  return parsePlainText(text);
}
