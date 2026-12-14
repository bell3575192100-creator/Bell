# Third-Party Notices & Data Attribution

TypeQwerty incorporates open-source libraries and dictionary datasets processed into compact static JSON shards (`public/dict-index/`). We gratefully acknowledge the authors and maintainers of the following projects:

## Dictionary & Phrase Datasets

| Dataset | Repository | License / Terms | Usage |
| :--- | :--- | :--- | :--- |
| **ECDICT** | `skywind3000/ECDICT` | MIT License | Core English-Chinese dictionary entries, phonetics, Oxford 3000 flags, and `exchange` lemmatization rules |
| **english-phrases** | `Akiyama-sama/english-phrases` | MIT License | 8,400+ curated English phrases, Chinese translations, and bilingual example sentences |
| **IdiomKB** | `lishuang-w/IdiomKB` | Open-source academic/community dataset | English idioms and proverbs with Chinese explanations |
| **kajweb/dict** | `kajweb/dict` | Public community vocabulary lists | Supplementary UK/US phonetics, bilingual example sentences, and exam collocations |

> **Note on public redeployment**: If you redeploy TypeQwerty publicly and require strict MIT-only dictionary shards, you can edit `scripts/build_dict_shards.py` to disable optional sources and run `npm run build:dict` to regenerate `public/dict-index/`.

## Inspiration

- **[Qwerty Learner](https://github.com/RealKai42/qwerty-learner)** (by [@RealKai42](https://github.com/RealKai42)) — Inspiration for typing ergonomics, anti-error muscle memory, dictation flow, and keyboard audio feedback.
- **[TypeWords](https://github.com/zyronon/TypeWords)** (by [@zyronon](https://github.com/zyronon)) — Inspiration for custom wordbook creation and flexible user-driven import workflows.

## Key Open-Source Libraries

- React (MIT), TypeScript (Apache-2.0), Vite (MIT), Tailwind CSS (MIT), Lucide Icons (ISC)
- Zustand (MIT), Dexie.js (Apache-2.0), Howler.js (MIT), SheetJS / `xlsx` (Apache-2.0), Vitest (MIT)
