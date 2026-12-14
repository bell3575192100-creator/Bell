#!/usr/bin/env python3
"""
Offline dictionary & phrase shard builder for TypeQwerty (v1.1.0).

Merges open-source English-Chinese datasets:
1. ECDICT (skywind3000/ECDICT, MIT): core words, phonetics, concise Chinese meanings,
   Oxford 3000 flag, Collins/exam tags, common multi-word phrases, and `exchange` lemma mappings.
2. english-phrases (Akiyama-sama/english-phrases, MIT): 8,400+ common English phrases
   with Chinese meanings and bilingual example sentences.
3. kajweb/dict exam books (CET4/CET6/IELTS/TOEFL/GRE/TEM4/TEM8): UK/US dual phonetics,
   bilingual example sentences, and exam phrase collocations.
4. IdiomKB (lishuang-w/IdiomKB): ~4,000 English idioms & proverbs with Chinese explanations.

Outputs compact static JSON shards into public/dict-index/:
  - a.json ~ z.json + other.json          (single words)
  - phrases/a.json ~ phrases/z.json + other.json  (multi-word phrases & idioms)
  - lemma-map.json                        (inflected form -> base lemma)
  - manifest.json                         (build metadata & counts)
"""
from __future__ import annotations

import csv
import json
import os
import re
import sys
import time
import urllib.request
import zipfile
from collections import defaultdict
from datetime import datetime, timezone

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE_DIR = os.path.join(ROOT_DIR, "scripts", ".cache")
OUT_DIR = os.path.join(ROOT_DIR, "public", "dict-index")
PHRASE_OUT_DIR = os.path.join(OUT_DIR, "phrases")

ECDICT_URL = "https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv"
PHRASES_URL = "https://raw.githubusercontent.com/Akiyama-sama/english-phrases/master/output/englishPhrase.json"
IDIOMKB_URLS = [
    "https://raw.githubusercontent.com/lishuang-w/IdiomKB/main/data/en_idiom_meaning.json",
    "https://raw.githubusercontent.com/lishuang-w/IdiomKB/master/data/en_idiom_meaning.json",
]

KAJWEB_BOOKS = [
    ("CET4", "https://raw.githubusercontent.com/kajweb/dict/master/book/1521164635506_CET4_2.zip"),
    ("CET6", "https://raw.githubusercontent.com/kajweb/dict/master/book/1521164633851_CET6_3.zip"),
    ("IELTS", "https://raw.githubusercontent.com/kajweb/dict/master/book/1521164624473_IELTSluan_2.zip"),
    ("TOEFL", "https://raw.githubusercontent.com/kajweb/dict/master/book/1521164640451_TOEFL_2.zip"),
    ("GRE", "https://raw.githubusercontent.com/kajweb/dict/master/book/1521164637271_GRE_2.zip"),
    ("TEM4", "https://raw.githubusercontent.com/kajweb/dict/master/book/1521164625401_Level4luan_2.zip"),
    ("TEM8", "https://raw.githubusercontent.com/kajweb/dict/master/book/1521164635290_Level8_1.zip"),
]

VALID_WORD_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9'\-\.]*$")
VALID_PHRASE_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9'\-\.\s,/&]+$")
JARGON_PREFIX_RE = re.compile(r"^\[(?:医|化|法|计|经|机|电|建|矿|纺|农|林|水|军|体|地名|人名|网络|生|物|数|天|药|心理|地质|解剖|植物|动物|航空|航海|电子|机械|冶金|石油|化工|税务|金融|贸易|电影)\]")


def download_cached(url: str, filename: str, optional: bool = False) -> str | None:
    os.makedirs(CACHE_DIR, exist_ok=True)
    target = os.path.join(CACHE_DIR, filename)
    if os.path.exists(target) and os.path.getsize(target) > 0:
        print(f"  [cache] {filename} ({os.path.getsize(target):,} bytes)")
        return target
    print(f"  [fetch] {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "TypeQwerty-DictBuilder/1.1.0"})
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = resp.read()
        with open(target, "wb") as f:
            f.write(data)
        print(f"  [saved] {filename} ({len(data):,} bytes)")
        return target
    except Exception as exc:
        if optional:
            print(f"  [warn] Optional source skipped ({filename}): {exc}")
            return None
        raise


def normalize_key(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip()).lower()


def clean_translations(raw: str, max_lines: int = 4) -> list[str]:
    if not raw:
        return []
    raw = raw.replace("\\n", "\n")
    parts = [line.strip() for line in raw.splitlines() if line.strip()]
    cleaned: list[str] = []
    seen: set[str] = set()
    for p in parts:
        if len(p) > 85:
            p = p[:82].rstrip("；;，, ") + "…"
        if p not in seen:
            seen.add(p)
            cleaned.append(p)
        if len(cleaned) >= max_lines:
            break
    return cleaned


def add_sentence(bucket: list[list[str]], en: str, zh: str, limit: int = 2) -> None:
    en = re.sub(r"\s+", " ", (en or "").strip())
    zh = re.sub(r"\s+", " ", (zh or "").strip())
    if not en or len(en) > 190 or len(en) < 6:
        return
    if len(bucket) >= limit:
        return
    lower_en = en.lower()
    for existing in bucket:
        if existing[0].lower() == lower_en:
            return
    bucket.append([en, zh])


def parse_ecdict(path: str) -> tuple[dict[str, dict], dict[str, dict], dict[str, str]]:
    words: dict[str, dict] = {}
    phrases: dict[str, dict] = {}
    lemmas: dict[str, str] = {}

    print("[1/4] Parsing ECDICT...")
    total = 0
    kept_words = 0
    kept_phrases = 0

    csv.field_size_limit(min(sys.maxsize, 10_000_000))
    with open(path, "r", encoding="utf-8", errors="replace", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            total += 1
            raw_word = (row.get("word") or "").strip()
            if not raw_word or len(raw_word) > 60:
                continue

            key = normalize_key(raw_word)
            trans_raw = (row.get("translation") or "").strip()
            phonetic = (row.get("phonetic") or "").strip()
            oxford = 1 if (row.get("oxford") or "").strip() == "1" else 0
            collins_str = (row.get("collins") or "").strip()
            collins = int(collins_str) if collins_str.isdigit() else 0
            tag = (row.get("tag") or "").strip()
            bnc_str = (row.get("bnc") or "").strip()
            frq_str = (row.get("frq") or "").strip()
            bnc = int(bnc_str) if bnc_str.isdigit() else 0
            frq = int(frq_str) if frq_str.isdigit() else 0
            exchange = (row.get("exchange") or "").strip()

            if exchange and " " not in key:
                parts = exchange.split("/")
                for part in parts:
                    if ":" not in part:
                        continue
                    code, val = part.split(":", 1)
                    val_norm = normalize_key(val)
                    if not val_norm or " " in val_norm or val_norm == key:
                        continue
                    if code == "0":
                        if key not in lemmas:
                            lemmas[key] = val_norm
                    elif code in ("p", "d", "i", "3", "s", "r", "t"):
                        if val_norm not in lemmas and (
                            oxford or collins > 0 or tag or (0 < bnc <= 45000) or (0 < frq <= 45000)
                        ):
                            lemmas[val_norm] = key

            if not trans_raw:
                continue

            if " " in key:
                # Filter out obscure proper nouns & technical jargon from ECDICT phrases;
                # keep everyday lowercase phrases & tagged phrases cleanly.
                is_lowercase_phrase = raw_word[0].islower()
                if (
                    len(key) <= 48
                    and key.count(" ") <= 4
                    and VALID_PHRASE_RE.match(raw_word)
                    and (is_lowercase_phrase or oxford or tag or collins > 0)
                ):
                    tr = clean_translations(trans_raw, max_lines=3)
                    # Skip pure domain jargon entries like "[医] ...", "[化] ..."
                    if tr and not all(JARGON_PREFIX_RE.match(line) for line in tr):
                        if key not in phrases:
                            phrases[key] = {"tr": tr, "ex": []}
                            kept_phrases += 1
                continue

            is_important = bool(
                oxford
                or collins >= 1
                or tag
                or (0 < bnc <= 50000)
                or (0 < frq <= 50000)
            )
            if not is_important:
                continue
            if not VALID_WORD_RE.match(raw_word):
                continue

            tr = clean_translations(trans_raw, max_lines=4)
            if not tr:
                continue

            existing = words.get(key)
            if existing is None:
                entry: dict = {"tr": tr}
                if phonetic:
                    entry["us"] = phonetic
                if oxford:
                    entry["ox"] = 1
                words[key] = entry
                kept_words += 1
            else:
                if oxford:
                    existing["ox"] = 1
                if phonetic and not existing.get("us"):
                    existing["us"] = phonetic

    print(
        f"  ECDICT scanned {total:,} rows -> {kept_words:,} words, "
        f"{kept_phrases:,} clean phrases, {len(lemmas):,} lemmas"
    )
    return words, phrases, lemmas


def merge_english_phrases(path: str, phrases: dict[str, dict]) -> None:
    print("[2/4] Merging Akiyama-sama/english-phrases (8,400+ curated phrases + sentences)...")
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        data = json.load(f)

    added = 0
    enriched = 0
    sentences_added = 0

    if isinstance(data, list):
        for item in data:
            if not isinstance(item, dict):
                continue
            raw_phrase = str(item.get("phrase") or item.get("word") or "").strip()
            if not raw_phrase:
                continue
            key = normalize_key(raw_phrase)
            if " " not in key or len(key) > 70:
                continue

            tr_list: list[str] = []
            ex_pairs: list[tuple[str, str]] = []

            # Format: { phrase, translations: [{ sCN, sentence, tran }] }
            translations_arr = item.get("translations")
            if isinstance(translations_arr, list):
                for t_obj in translations_arr:
                    if not isinstance(t_obj, dict):
                        continue
                    meaning = str(t_obj.get("sCN") or "").strip()
                    sent_en = str(t_obj.get("sentence") or "").strip()
                    sent_zh = str(t_obj.get("tran") or "").strip()
                    if meaning and meaning not in tr_list and len(tr_list) < 3:
                        tr_list.append(meaning)
                    if sent_en:
                        ex_pairs.append((sent_en, sent_zh))
            else:
                # Fallback flat format
                tran_raw = str(item.get("tran") or item.get("translation") or "").strip()
                if tran_raw:
                    tr_list.extend(clean_translations(tran_raw, max_lines=3))
                sent_en = str(item.get("sentence") or "").strip()
                sent_zh = str(item.get("sCN") or item.get("sCn") or "").strip()
                if sent_en:
                    ex_pairs.append((sent_en, sent_zh))

            if not tr_list:
                continue

            entry = phrases.get(key)
            if entry is None:
                entry = {"tr": tr_list, "ex": []}
                phrases[key] = entry
                added += 1
            else:
                merged_tr = list(tr_list)
                for t in entry.get("tr", []):
                    if t not in merged_tr and len(merged_tr) < 3:
                        merged_tr.append(t)
                entry["tr"] = merged_tr
                enriched += 1

            ex_bucket = entry.setdefault("ex", [])
            before = len(ex_bucket)
            for sent_en, sent_zh in ex_pairs:
                add_sentence(ex_bucket, sent_en, sent_zh, limit=2)
            sentences_added += len(ex_bucket) - before

    print(
        f"  english-phrases -> +{added:,} new phrases, {enriched:,} enriched, "
        f"+{sentences_added:,} bilingual sentences"
    )


def merge_kajweb_books(words: dict[str, dict], phrases: dict[str, dict]) -> None:
    print("[3/4] Merging kajweb/dict exam books (UK/US phonetics + bilingual sentences + phrases)...")
    phonetic_updates = 0
    sentence_updates = 0
    phrase_updates = 0

    for label, url in KAJWEB_BOOKS:
        zip_path = download_cached(url, f"kajweb_{label}.zip", optional=True)
        if not zip_path:
            continue
        try:
            with zipfile.ZipFile(zip_path, "r") as zf:
                for member in zf.namelist():
                    if not member.endswith(".json"):
                        continue
                    with zf.open(member) as mf:
                        text = mf.read().decode("utf-8", errors="replace")
                    for line in text.splitlines():
                        line = line.strip()
                        if not line:
                            continue
                        try:
                            obj = json.loads(line)
                        except json.JSONDecodeError:
                            continue
                        head = (obj.get("headWord") or "").strip()
                        if not head:
                            continue
                        key = normalize_key(head)
                        w_content = ((obj.get("content") or {}).get("word") or {}).get("content") or {}
                        if not isinstance(w_content, dict):
                            continue

                        uk = (w_content.get("ukphone") or "").strip()
                        us = (w_content.get("usphone") or "").strip()
                        trans_list = w_content.get("trans") or []
                        tr_formatted: list[str] = []
                        for t in trans_list:
                            if not isinstance(t, dict):
                                continue
                            pos = (t.get("pos") or "").strip()
                            cn = (t.get("tranCn") or "").strip()
                            if cn:
                                tr_formatted.append(f"{pos}. {cn}" if pos else cn)
                            if len(tr_formatted) >= 4:
                                break

                        sentences_raw = ((w_content.get("sentence") or {}).get("sentences")) or []
                        target_map = phrases if " " in key else words
                        entry = target_map.get(key)
                        if entry is None:
                            if not tr_formatted:
                                continue
                            entry = {"tr": tr_formatted}
                            target_map[key] = entry

                        if uk and not entry.get("uk"):
                            entry["uk"] = uk
                            phonetic_updates += 1
                        if us:
                            if not entry.get("us") or entry["us"] == uk:
                                entry["us"] = us

                        if sentences_raw:
                            ex_list = entry.setdefault("ex", [])
                            before = len(ex_list)
                            for s in sentences_raw:
                                if not isinstance(s, dict):
                                    continue
                                add_sentence(
                                    ex_list,
                                    str(s.get("sContent") or ""),
                                    str(s.get("sCn") or ""),
                                    limit=2,
                                )
                            if len(ex_list) > before:
                                sentence_updates += len(ex_list) - before

                        raw_phrases = ((w_content.get("phrase") or {}).get("phrases")) or []
                        for p in raw_phrases:
                            if not isinstance(p, dict):
                                continue
                            p_en = normalize_key(str(p.get("pContent") or ""))
                            p_cn = str(p.get("pCn") or "").strip()
                            if not p_en or " " not in p_en or not p_cn or len(p_en) > 55:
                                continue
                            if not VALID_PHRASE_RE.match(p_en):
                                continue
                            p_entry = phrases.get(p_en)
                            if p_entry is None:
                                phrases[p_en] = {"tr": [p_cn], "ex": []}
                                phrase_updates += 1
                            elif p_cn not in p_entry["tr"] and len(p_entry["tr"]) < 3:
                                p_entry["tr"].append(p_cn)
        except Exception as exc:
            print(f"  [warn] Failed parsing {label}: {exc}")

    print(
        f"  kajweb merged -> +{phonetic_updates:,} UK phonetics, "
        f"+{sentence_updates:,} bilingual sentences, +{phrase_updates:,} exam phrases"
    )


def merge_idiomkb(phrases: dict[str, dict]) -> None:
    print("[4/4] Merging IdiomKB (English idioms & proverbs)...")
    path = None
    for idx, url in enumerate(IDIOMKB_URLS):
        path = download_cached(url, f"idiomkb_{idx}.json", optional=True)
        if path:
            break
    if not path:
        return

    added = 0
    enriched = 0
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            data = json.load(f)
        items = data if isinstance(data, list) else list(data.values()) if isinstance(data, dict) else []
        for item in items:
            if not isinstance(item, dict):
                continue
            idiom = str(item.get("idiom") or "").strip()
            zh = str(item.get("zh_meaning") or item.get("zh") or "").strip()
            if not idiom or not zh:
                continue
            key = normalize_key(idiom)
            if " " not in key or len(key) > 65:
                continue
            tr = clean_translations(zh, max_lines=2)
            if not tr:
                continue
            if key not in phrases:
                phrases[key] = {"tr": tr, "ex": []}
                added += 1
            else:
                if tr[0] not in phrases[key]["tr"] and len(phrases[key]["tr"]) < 3:
                    phrases[key]["tr"].append(tr[0])
                    enriched += 1
    except Exception as exc:
        print(f"  [warn] Failed parsing IdiomKB: {exc}")
    print(f"  IdiomKB -> +{added:,} new idioms, {enriched:,} enriched")


def compact_entry(entry: dict) -> dict:
    out: dict = {}
    if entry.get("uk"):
        out["uk"] = entry["uk"]
    if entry.get("us"):
        out["us"] = entry["us"]
    if entry.get("tr"):
        out["tr"] = entry["tr"]
    if entry.get("ex"):
        out["ex"] = entry["ex"]
    if entry.get("ox"):
        out["ox"] = 1
    return out


def write_shards(words: dict[str, dict], phrases: dict[str, dict], lemmas: dict[str, str]) -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(PHRASE_OUT_DIR, exist_ok=True)
    # Remove legacy monolithic phrases.json if present
    legacy_phrases = os.path.join(OUT_DIR, "phrases.json")
    if os.path.exists(legacy_phrases):
        os.remove(legacy_phrases)

    all_shard_names = [chr(c) for c in range(ord("a"), ord("z") + 1)] + ["other"]

    # Word shards
    word_shards: dict[str, dict[str, dict]] = defaultdict(dict)
    for key, entry in words.items():
        first = key[0] if key else "_"
        shard_name = first if "a" <= first <= "z" else "other"
        word_shards[shard_name][key] = compact_entry(entry)

    word_bytes = 0
    for name in all_shard_names:
        path = os.path.join(OUT_DIR, f"{name}.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(word_shards.get(name, {}), f, ensure_ascii=False, separators=(",", ":"))
        word_bytes += os.path.getsize(path)

    # Phrase shards (by first letter, ultra-fast lazy load)
    phrase_shards: dict[str, dict[str, dict]] = defaultdict(dict)
    phrase_count = 0
    for key, entry in phrases.items():
        if not entry.get("tr"):
            continue
        first = key[0] if key else "_"
        shard_name = first if "a" <= first <= "z" else "other"
        phrase_shards[shard_name][key] = compact_entry(entry)
        phrase_count += 1

    phrase_bytes = 0
    for name in all_shard_names:
        path = os.path.join(PHRASE_OUT_DIR, f"{name}.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(phrase_shards.get(name, {}), f, ensure_ascii=False, separators=(",", ":"))
        phrase_bytes += os.path.getsize(path)

    # Lemma map
    filtered_lemmas = {k: v for k, v in lemmas.items() if v in words and k != v}
    lemma_path = os.path.join(OUT_DIR, "lemma-map.json")
    with open(lemma_path, "w", encoding="utf-8") as f:
        json.dump(filtered_lemmas, f, ensure_ascii=False, separators=(",", ":"))
    lemma_bytes = os.path.getsize(lemma_path)

    manifest = {
        "version": "1.1.0",
        "builtAt": datetime.now(timezone.utc).isoformat(),
        "wordCount": len(words),
        "phraseCount": phrase_count,
        "lemmaCount": len(filtered_lemmas),
        "shards": all_shard_names,
        "sources": [
            "ECDICT (MIT)",
            "Akiyama-sama/english-phrases (MIT)",
            "kajweb/dict (CET4/CET6/IELTS/TOEFL/GRE/TEM4/TEM8)",
            "IdiomKB",
        ],
    }
    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print("\n=== Dictionary Shards Built Successfully ===")
    print(f"  Words      : {len(words):,} ({word_bytes / 1024 / 1024:.2f} MB across 27 shards)")
    print(f"  Phrases    : {phrase_count:,} ({phrase_bytes / 1024 / 1024:.2f} MB across 27 shards)")
    print(f"  Lemma Map  : {len(filtered_lemmas):,} ({lemma_bytes / 1024 / 1024:.2f} MB)")
    print(f"  Output Dir : {OUT_DIR}")


def main() -> None:
    t0 = time.time()
    print("=== Building TypeQwerty Offline Dictionary Shards ===")
    ecdict_path = download_cached(ECDICT_URL, "ecdict.csv")
    phrases_path = download_cached(PHRASES_URL, "englishPhrase.json")
    assert ecdict_path and phrases_path

    words, phrases, lemmas = parse_ecdict(ecdict_path)
    merge_english_phrases(phrases_path, phrases)
    merge_kajweb_books(words, phrases)
    merge_idiomkb(phrases)
    write_shards(words, phrases, lemmas)
    print(f"Done in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
