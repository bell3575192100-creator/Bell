# Changelog

All notable changes to **TypeQwerty** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [1.1.2] - 2026-12-14

### Added
- **词书手动切分章节**：在词书管理卡片新增 **「✂️ 分章」** 入口与可视化分章管理弹窗（`ManageChaptersModal`）：
  - 支持在任意词条前一键 **「从此切分」** 开启新章节；
  - 支持将单个词条自由移动到任意已有章节或新建章节；
  - 支持章节 **「合并至上一章」**、**「合为 1 章」**，以及 **「按每章词数均分」** / **「按总章数均分」** 快捷模板与实时各章词数预览。
- **全链路真实分章同步**：
  - 练习页章节下拉框与上/下一章切换自动读取真实手动分章，并展示各章实际词数（如 `Chapter 1 / 2 (5 词)`）；
  - 手动分章后，删除单条或追加词条时保留既有手动分章边界，不再强制重置分章。

## [1.1.1] - 2026-12-14

### Fixed
- **词书卡片「已练进度」统计错误**：修复练习中曾拼写出错（`stage === 0`）的词条被排除在「已练」之外的问题，现在只要练过即准确计入「已练进度」，练习完所有词条将正确显示 `100%`。
- **「掌握」数量未随默写/手动标记同步更新**：
  - 修复在错题本点击 **「已掌握」** 仅删除错题记录、未同步更新 `progress` 掌握状态的问题；
  - 修复在结算弹窗删除误拼词条后 `progress` 停留在错误阶段（`stage: 0`）的问题，现会同步按正确通过更新进度；
  - 优化掌握度判定：在 **默写模式** 下无失误且未偷看完成拼写、或从错题本达标移出时，直接晋升为 `已掌握`（同时保留 4 天后的艾宾浩斯巩固复习）；普通跟打 3 次无失误即可达到 `已掌握`（`Stage 3+`）。

### Added
- **词书词表掌握度可视化**：在词书「词表」弹窗中直接展示每个词条的掌握状态徽章（未练 / 学习中 / 熟悉 / 已掌握），并支持一键「标为掌握」。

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
