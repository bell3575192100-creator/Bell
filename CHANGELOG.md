# Changelog

All notable changes to **TypeQwerty** are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [1.5.0] - 2026-12-21

### Added
- **五模式并列独立切换**：练习页功能栏扩展为 **打字模式 | 跟打巩固 | 看英选汉 | 例句挖空 | 闯关模式** 五个独立学习模式，切换互不干扰。
- **独立「跟打巩固」纯打字连打模式**：
  - 顶部模式切换栏与「复习计划」中的「跟打巩固」全面统一，专注纯粹打字肌肉记忆，**不记录错题本、错误率、失误率与失误次数**；
  - 支持对当前单词/短语**无限次重复跟打**强化记忆（每打完一遍绿色反馈并自动清空缓冲，极速连打不吞键，实时展示本词连打次数与本轮累计跟打次数）；
  - 仅在按下 **`Space`（空格键）** 时才切换到下一个单词，并智能兼容含空格的多词短语。
- **复习计划「3 次跟打 / 1 次默写」完成规则与当日随时重练**：
  - 到期复习词条需完成 **3 次跟打巩固**（支持单次连打 3 遍或多轮累计 `1/3 → 2/3 → 3/3`）或 **1 次默写通过** 才算完成今日复习并推进下次排期；
  - 新增「待复习 / 今日已完成 / 未来计划」队列分栏与实时 `跟打 X/3` 进度指示；
  - 即使今日复习已全部完成，页面仍提供 **「重新默写 / 重新跟打」** 入口（部分完成时也可随时重练已完成词条），且同日反复重练不会虚高拉长复习间隔。
- **「例句语境挖空默写（Cloze Test）」模式**：
  - 双级例句目标词识别（精确词边界/短语匹配 + 基于 `lemma-map.json` 与规则词干的词形变形匹配，如 `cancel` → `cancelled`）；
  - 无可用例句时自动平滑降级为释义默写，确保整章练习流畅不断流；
  - 默认隐藏中文句译与词义强化英文语境推理，支持 `⌥V` / `Alt+V` 随时切换句译，完整支持短语空格、首字母提示、偷看计失误与完成后复读。
- **FSRS-4.5 自适应记忆算法 + 防「复习雪崩」负载均衡调度**：
  - 零外部依赖纯 TypeScript 实现 FSRS-4.5 遗忘曲线与稳定性/难度模型，旧版 `WordProgress` 记录惰性无感迁移；
  - 基于答题正误、偷看与首键反应时间无感自动评级（Again / Hard / Good / Easy）；
  - 防雪崩负载均衡打散（Load-Balanced Fuzzing）自动避开未来高峰日；
  - 复习计划页按实时遗忘风险（留存率 `R` 从低到高）智能排序、展示 `S` 稳定性与实时留存率，并支持每日推荐复习上限与设置页算法/目标保持率自定义。
- **「闯关模式」与逐章「闯关成功」持久化标识**：
  - 两阶段闯关：**第 1 关（词义再认筛选）→ 中场过关过渡卡（自动筛出薄弱词并前置）→ 第 2 关（拼写默写检验）**；
  - 通关后弹出专属「🏆 闯关成功！」双关准确率结算面板，并持久化写入词书章节记录；
  - 在练习页章节下拉框、章节栏徽章、词书管理卡片（`已闯关 X/N 章`）与手动分章弹窗中全链路展示，并与章节锁定、切分、合并及 JSON 备份同步联动。
- **自动形近词辨析 + 混入「看英选汉」高含金量干扰项**：
  - 基于本地离线词典分片与当前词书执行 Damerau-Levenshtein ≤ 2 形近词检索（支持相邻字母换位如 `quiet ↔ quite` 与跨首字母易混词如 `affect ↔ effect`），通过词形还原自动排除同词族变形，并启用 LRU 缓存保证零按键延迟；
  - 在详情卡片与「看英选汉」答后展开「形近易混词辨析」卡片（高亮差异字母 + 一键发音），默写与挖空未完成时严格防剧透隐藏；
  - 「看英选汉」与闯关第 1 关自动优先混入 1~2 个形近词干扰项，作答揭晓后标明 `形近干扰 · xxx` 出处。
- **macOS 本地常驻静态服务脚本**（`scripts/local_server.mjs`、`scripts/install_mac_service.sh`）：
  - 零依赖轻量级本地 HTTP 服务（同时监听 IPv4 `127.0.0.1:5173` 与 IPv6 `[::1]:5173`，支持 HTTP Range 音频请求），配合 `npm run service:install` 注册 LaunchAgent 开机自启与崩溃自动拉起，彻底解决 Safari 偶尔无法连接 `localhost:5173` 的问题。

## [1.3.0] - 2026-12-16

### Added
- **「看英选汉」学习模式**：在练习页功能栏新增 `打字模式 / 看英选汉` 一键切换，完整打通词书章节、「未练单词」、错题本、复习计划与发音系统：
  - 智能四选一干扰项生成引擎（优先从当前词书同类型词条去重抽取，不足时自动从其他词书及内置释义库补齐）；
  - 直观的 **十字方位选项布局**，支持键盘 **上 `↑` / 左 `←` / 右 `→` / 下 `↓` 方向键**快速作答，按 `0` 查看「不认识，看答案」；
  - **选错强制停顿巩固**：答错或点「不认识」时高亮正确答案、展开完整释义与中英双语例句并复读发音，须**手动按下 `Space` 空格键**才会进入下一个单词；答对则短暂停顿自动跳转；
  - 结算弹窗展示本轮「答对词数」、正确率与错词清单，支持一键「专攻错词」继续强化或直接「进入本章默写模式」衔接拼写训练。
- **自定义章节名称**：支持在练习页章节选择栏旁（`✎` 快捷按钮）与「手动分章与命名」弹窗中为任意章节自定义名称（留空恢复默认 `Chapter N`）：
  - 章节下拉菜单、结算标题、分章概览胶囊、词条移动下拉框与词表弹窗全链路同步展示；
  - 手动切分、合并章节与锁定章节批量重排时自动顺移或完整保留对应自定义名称，并随 JSON 备份同步导出/恢复。

## [1.2.2] - 2026-12-16

### Added
- **偷看计入失误并支持重练**：在默写模式中，对任意词条使用「偷看」（按住 `Option` / `Alt` 或「按住偷看」按钮）后：
  - 按钮实时提示「已偷看（计失误）」，且自动隔离 `Option+V` / `Alt+V` 切换释义快捷键避免误判；
  - 完成或跳过该词时自动计入本轮失误与错题本，并按艾宾浩斯复习计划降级强化；
  - 结算弹窗「本轮出错词条」中为偷看词条标记紫色 `偷看` 标签，可直接点击「专攻错词」一起重新默写练习。

### Improved
- **彻底移除不自然的机械合成发音**：移除浏览器自带的 `window.speechSynthesis` 语音回退，只保留有道真人发音（美音 / 英音），并改用 Safari 友好的持久复用 `HTMLAudioElement` 提升播放稳定性与同词秒播体验。
- **全面重构机械键盘轴体音效**：采用二阶带通共振物理声学建模重新合成全部 5 套机械键盘轴体（青轴、茶轴、红轴、静电容、复古打字机），每套配备 3 个自然微差异采样循环防机械感，并同步精调对/错/完成反馈音。

### Fixed
- **修复 Safari 下除复古打字机外其余轴体无声的 Bug**：将音效引擎由 Howler.js 重构为原生 Web Audio API（`AudioContext` + 预解码 `AudioBuffer` + 异步安全解锁），彻底解决 Safari 浏览器中轴体按键无声的问题。

## [1.2.1] - 2026-12-15

### Added
- **章节单词锁定保护**：在手动分章弹窗中新增逐章 **「锁定本章 / 🔒 已锁定」** 切换与 **「锁定前面章节 / 全锁 / 全部解锁」** 快捷操作：
  - 锁定后的章节在进行「按词数均分」「按总章数拆分」「合为 1 章」或「按添加时间切分」时会自动跳过并原样保留，仅对未锁定的新词条进行切分重排；
  - 向词书追加新词条时会自动避开已锁定的章节，将新词放入新的未锁定章节；
  - 锁定状态持久化保存于 IndexedDB，并在词书卡片上直观展示 `🔒 已锁 N 章`。

### Improved
- **默认开启默写模式**：每次打开/刷新网页、切换到打字练习页、切换词书/章节或进入下一章时，均默认自动开启 **「默写模式」**（练习中仍可随时手动关闭为跟打模式）。

## [1.2.0] - 2026-12-15

### Added
- **动态「未练单词」章节视图**：在练习页章节下拉框顶部新增由系统自动识别与实时更新的 `未练单词 (N 词)` 选项，练完每词动态递减剩余数量，同时保持当前练习队列稳定不打断；练完后可直接一键进入该批词条的默写模式。
- **按添加时间排序切分章节**：词条新增 `createdAt` 添加时间记录，在手动分章弹窗新增 **「从早到晚 / 从晚到早」** 排序切换，以及 **「按天切分」**、**「按批次切分」** 和 **「时间排序+均分」** 一键切分方式，并在词条右侧展示添加时间。
- **独立的「首字母提示」开关**：在练习页功能栏新增一键 **「首字母提示」** 开关，可自由与「常规默写」及「纯听写」组合使用。
- **完词停顿与音频同步朗读**：每打完一个单词/短语后立即以翠绿色完整展示拼写并自动再读一遍，最少停留 **2 秒**；若音频实际播放时长超过 2 秒，则完整等待音频播完后再跳转下一词（即使关闭读音开关也照常生效，按 `Enter` / `→` 可随时提前跳过）。

### Improved
- **Safari 浏览器全面适配与功能栏重排**：采用 `100dvh` 视口自适应修复顶部控制栏在 Safari 下被吸顶导航遮挡的问题；替换 Safari 原生下拉样式为统一扁平控件与分段胶囊，并将练习页功能栏重排为左右对称双行分组（词书/显示组 + 默写/辅助组）。

### Fixed
- **词书单词严格按录入顺序排序**：新增 `orderIndex` 录入顺序字段，修复此前 IndexedDB 按随机 UUID 主键返回导致词条顺序被打乱的问题，确保练习、词表查看与手动分章全链路严格保持录入顺序。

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
