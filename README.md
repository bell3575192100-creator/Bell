# TypeQwerty · 打字记单词

[![Version](https://img.shields.io/badge/version-1.5.0-6366f1.svg)](./CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![React](https://img.shields.io/badge/React-18-61dafb.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646cff.svg)](https://vitejs.dev/)

> **纯前端 · 离线可匹配 · 本地隐私优先**的个人打字背单词与短语训练应用。  
> 融合 **Qwerty Learner** 的极简打字手感、机械键盘音效与默写体验，以及 **TypeWords** 的自定义词书导入方式，结合开源词典与短语数据，让你只需粘贴或导入英文单词/短语即可自动补全音标、释义与双语例句。

---

## 核心特性

- **离线词典与短语自动识别引擎**
  - 内置构建期预处理的静态首字母分片索引（`public/dict-index/`），涵盖 **59,049 个精选单词**、**101,925 条英文短语与习语**、**39,607 条词形还原映射**及 **34,200+ 双语例句**。
  - 运行时按首字母按需懒加载，支持单词与多词短语自动分流、词形还原（如 `studies → study`、`looked forward to → look forward to`）、自定义释义冲突策略与未匹配词条一键在线补全。
- **五模式独立学习体系（打字 / 跟打巩固 / 看英选汉 / 例句挖空 / 闯关）**
  - **打字与全场景默写**：大字号等宽字体、逐字符实时染色、错误抖动动画、短语空格 `␣` 提示、清空重打 / 原地纠错、常规默写 / 纯听写 / 首字母提示 / 按住偷看（计入失误）。
  - **跟打巩固（纯打字连打模式）**：不记录错题、错误率与失误次数；支持单个单词/短语无限次重复跟打强化肌肉记忆，按 `Space` 切换下一词（兼容短语内部空格）。
  - **看英选汉**：十字方位四选一布局（方向键 `↑←→↓` 作答，`0` 看答案，选错按 `Space` 继续），自动混入 1~2 个高含金量形近词干扰项并在答后展开形近易混词辨析。
  - **例句语境挖空（Cloze Test）**：双级例句目标词识别与词形变形匹配，默认隐藏句译（`⌥V` / `Alt+V` 随时切换），无例句自动平滑降级。
  - **闯关模式**：第 1 关（词义再认筛选薄弱词）→ 第 2 关（薄弱词前置默写检验），通关后持久化点亮逐章「🏆 闯关成功」标识。
- **FSRS-4.5 自适应复习调度与防「复习雪崩」**
  - 内置零依赖 FSRS-4.5 遗忘曲线（可随时切换回经典艾宾浩斯），自动结合正误、偷看与反应速度计算记忆稳定性 `S` 和实时留存率 `R`，并开启负载均衡打散防止未来某天复习量堆积。
  - **复习计划完成机制**：每词完成 **3 次跟打巩固** 或 **1 次默写通过** 即算完成今日复习；已完成词条归入「今日已完成」队列，随时可一键重新开启跟打或默写复习。
- **机械键盘轴体音效 + 双模发音 + 静音「偷听」**
  - 内置 5 套离线合成的机械键盘音效（Cherry MX 青轴 / 茶轴 / 红轴、Topre 静电容、复古打字机）及正确 / 错误 / 通关提示音（`Howler.js` 低延迟播放）。
  - 单词与短语发音支持美音（US）/ 英音（UK）切换与语速调节：采用有道真人发音，并通过 Safari 持久复用的 `Audio` 实例优化异步播放稳定性与重播响应速度。
  - 工具栏一键开关单词读音；关闭读音后可按住 **`⌘ Command`**（macOS）或 **`Ctrl`**（Windows）临时 **「偷听」** 当前词条读音，松开即停且防组合快捷键误触。
- **4 步自定义词书导入向导**
  - 移除臃肿内置考试词库，聚焦个人专属词库（首次打开仅提供 1 组 8 词「快速上手示例词书」）。
  - 支持批量文本粘贴（保留短语内部空格，自动解析 `Tab` / `|` / `,` / 行内中文）以及 `.txt`、`.csv`、`.xlsx`（SheetJS）、`.json`（兼容 Qwerty Learner / TypeWords / `englishPhrase.json`）导入，匹配结果支持行内校对与自动分章。
- **错题本与艾宾浩斯 / SM-2 复习计划**
  - 跟打与默写出错自动收录错题本并记录历史误拼，支持按词书筛选、专项消灭/默写、连续答对 N 次自动移出。
  - 基于简化 SM-2 / 艾宾浩斯遗忘曲线（`1 → 2 → 4 → 7 → 15 → 30天`）自动调度复习，提供今日待复习专场、掌握度分布与未来 7 天复习量预测图。
- **100% 本地存储、暗黑模式与全量备份**
  - 无需登录、无后端上传，所有数据基于 `Dexie.js`（IndexedDB）与 `localStorage` 本地存储。
  - 支持浅色 / 暗黑 / 跟随系统三态切换，内置 14 天练习趋势图、无痕模式存储检测与一键全量 `.json` 导出/恢复。

---

## 快捷键一览（自动识别 macOS / Windows）

| 功能 | macOS | Windows / Linux | 说明 |
| :--- | :--- | :--- | :--- |
| 重读发音 | `Tab` | `Tab` | 读音开启时重读当前单词或短语 |
| 按住偷听 | 按住 `⌘ Command` | 按住 `Ctrl` | 读音关闭时按住临时偷听，松开即停 |
| 显隐中文释义 | `⌥V` | `Alt + V` | 快速切换释义显示状态 |
| 按住偷看拼写 | 按住 `⌥ Option` | 按住 `Alt` | 默写模式下临时偷看完整拼写 |
| 重打当前词 | `Esc` | `Esc` | 清空当前已输入字符 |
| 跳过 / 下一词 | `→` 或 `⌃Return` | `→` 或 `Ctrl + Enter` | 跳过当前词条 |

---

## 快速开始

### 环境要求
- Node.js >= 20
- Python 3.9+（仅重新生成离线词典或音效时需要）

### 本地开发与运行

```bash
# 克隆仓库
git clone https://github.com/bell3575192100-creator/Bell.git
cd Bell

# 安装依赖
npm install

# 启动开发服务器
npm run dev

# 运行单元测试与离线词典集成测试
npm test

# 生产构建与本地预览
npm run build
npm run preview

# macOS 安装开机自启本地常驻服务（http://localhost:5173/ 永久可用，关闭编辑器也不中断）
npm run service:install
# 如需卸载常驻服务：
npm run service:uninstall
```

### 重新构建离线词典分片与机械键盘音效（可选）

```bash
# 重新拉取开源词典并生成 public/dict-index/ 分片
npm run build:dict

# 重新合成 5 套机械键盘轴体与提示音 WAV 文件至 public/sounds/
npm run build:sounds
```

---

## 技术栈与目录结构

- **框架**：React 18 + TypeScript + Vite 6
- **样式与图标**：Tailwind CSS (`darkMode: 'class'`) + Lucide React
- **状态与存储**：Zustand (`persist`) + Dexie.js (`IndexedDB`)
- **音频与解析**：原生 Web Audio API（物理声学建模机械轴体音效）+ 有道真人发音 + SheetJS (`xlsx` 动态懒加载)
- **测试**：Vitest + React Testing Library

```text
├── scripts/
│   ├── build_dict_shards.py    # 离线词典与短语分片构建脚本
│   └── generate_sounds.py      # 机械键盘轴体与提示音合成脚本
├── public/
│   ├── dict-index/             # 按首字母拆分的静态词典与短语分片 (54 shards + lemma-map)
│   └── sounds/                 # 机械键盘轴体与反馈提示音 (.wav)
└── src/
    ├── db/                     # Dexie.js IndexedDB 表结构与 CRUD
    ├── stores/                 # Zustand 全局偏好配置与持久化
    ├── services/               # 词典匹配、多格式解析、SM-2 调度、音效、发音、打字引擎、备份
    ├── utils/                  # macOS / Windows 平台快捷键自动识别
    ├── components/             # 顶部导航、音效设置弹窗、单词展示、详情卡片、结算弹窗
    └── pages/                  # 打字练习、词书管理、复习计划、错题本、统计与备份
```

---

## 静态部署

本项目为纯前端静态应用（`npm run build` 输出 `dist/`），可直接部署到：
- **Vercel / Netlify / Cloudflare Pages**：构建命令填 `npm run build`，输出目录填 `dist`。
- **GitHub Pages**：将 `dist/` 发布即可。

---

## 致谢与灵感来源（Acknowledgements）

本项目的交互理念与离线词典能力深受以下优秀开源项目的启发与帮助，在此向各位原作者及维护者致以诚挚感谢：

### 产品与交互灵感
- **[Qwerty Learner](https://github.com/RealKai42/qwerty-learner)**（by [@RealKai42](https://github.com/RealKai42)）：启发了本项目的核心打字交互体验、防错肌肉记忆机制、默写模式与机械键盘音效反馈。
- **[TypeWords](https://github.com/zyronon/TypeWords)**（by [@zyronon](https://github.com/zyronon)）：启发了本项目的自定义词书导入流程与个人词库管理体验。

### 开源词典与短语数据
- **[ECDICT](https://github.com/skywind3000/ECDICT)**（by [@skywind3000](https://github.com/skywind3000)，MIT）：提供核心英汉词条、音标、牛津 3000 标记与词形变化映射。
- **[english-phrases](https://github.com/Akiyama-sama/english-phrases)**（by [@Akiyama-sama](https://github.com/Akiyama-sama)，MIT）：提供 8,400+ 常用英文短语、中文释义及双语例句。
- **[IdiomKB](https://github.com/lishuang-w/IdiomKB)**（by [@lishuang-w](https://github.com/lishuang-w)）：提供英语习语与谚语的中文解释数据。
- **[kajweb/dict](https://github.com/kajweb/dict)**：提供补充英美双音标、双语例句及常见短语搭配。

> 本项目为独立重写实现，所有第三方开源项目与数据的详细说明与协议见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

---

## 开源协议与参与贡献

- 本项目源代码遵循 [MIT License](./LICENSE)。
- 欢迎通过 Issue 反馈问题，或阅读 [CONTRIBUTING.md](./CONTRIBUTING.md) 提交 Pull Request 参与改进！
