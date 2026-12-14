# Changelog

All notable changes to **TypeQwerty** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-14

### Added
- **Core Typing & Dictation Engine**:
  - Distraction-free monospace typing stage with live per-character coloring, shake-on-error animation, WPM, accuracy, elapsed timer, and progress bar.
  - Native support for **multi-word English phrases** (`Space` with visual `␣` indicators and shortcut isolation), hyphens (`-`), and apostrophes (`'`).
  - Muscle-memory anti-error modes: classic reset-on-error (`清空重打`) and gentle block-on-error (`原地纠错`).
  - **Dictation Mode (`默写模式`)**: full-hide, first-letter hint, audio-only dictation, optional shuffle, and hold-to-peek (`⌥ Option` on macOS / `Alt` on Windows).
  - **Pronunciation Toggle & Eavesdrop (`偷听`)**: one-click master pronunciation switch (`读音`), plus hold **`⌘ Command`** (macOS) / **`Ctrl`** (Windows) while muted to temporarily eavesdrop on pronunciation without triggering system shortcuts.
  - **Automatic OS Shortcut Adaptation**: automatically detects macOS vs Windows/Linux and adapts shortcut hints & keyboard handling (including macOS `⌥V` / `KeyV` fix).
- **Offline Open-Source Dictionary & Phrase Engine**:
  - Offline build pipeline (`scripts/build_dict_shards.py`) merging ECDICT, `english-phrases`, `kajweb/dict`, and `IdiomKB` into 54 lazy-loaded letter shards (`59,049` words, `101,925` phrases/idioms, `39,607` lemma rules).
  - Multi-stage runtime matching: normalized exact lookup, word & verb-phrase first-word lemmatization, conflict strategy selection, and optional online fallback lookup.
- **4-Step Custom Wordbook Import Wizard**:
  - Batch text paste (preserving phrase internal spaces, supporting `Tab`, `|`, `,`, and inline Chinese definitions) + `.txt`, `.csv`, `.xlsx` (SheetJS), and `.json` (Qwerty Learner / TypeWords / `englishPhrase.json`) file import.
  - Inline preview editor, auto-chaptering, book renaming/re-chaptering, word appending, and wordbook inspector.
- **Mechanical Keyboard Audio & Dual-Mode Speech**:
  - 5 synthesized offline mechanical keyboard switch packs (`Cherry MX Blue/Brown/Red`, `Topre`, `Typewriter`) + feedback chimes via `Howler.js`.
  - Dual-mode US/UK pronunciation: Youdao audio primary with seamless offline `window.speechSynthesis` fallback.
- **Error Book, Spaced Repetition & Local Backup**:
  - Automatic mistake capture with wrong-input history, configurable consecutive-correct graduation streak, per-item deletion right inside the session summary modal (synced with Error Book), and dedicated mistake elimination sessions.
  - Simplified SM-2 / Ebbinghaus review scheduling (`1 → 2 → 4 → 7 → 15 → 30` days), today's due queue, mastery distribution, and 7-day review forecast chart.
  - 100% browser-local storage (`Dexie.js` IndexedDB + `localStorage`), 14-day practice trend chart, incognito storage risk check, and full `.json` backup export / merge-or-overwrite restore.
  - Light / Dark / System 3-state theme switching.
