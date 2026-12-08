#!/usr/bin/env python3
"""
Baut data/woerter.js – nur echte Grundformen, nach Bekanntheit sortiert.

Quellen (alle CC BY-SA 4.0):
  1. LanguageTool german-pos-dict (Morphy/korrekturen.de): Grundformen mit Wortart,
     Eigennamen mit Kategorie (Stadt, Gewässer, Vorname …)
       git clone --depth 1 https://github.com/languagetool-org/german-pos-dict
     Die Binärdatei german.dict wird mit morfologik (Apache 2.0) als Text exportiert:
       git clone --depth 1 https://github.com/morfologik/morfologik-stemming
       scripts/DumpLexicon.java → lex.tsv (Form, Grundform, Merkmale)
  2. Wiktionary-Substantive (gambolputty/german-nouns) – u. a. österreichische Wörter
       git clone --depth 1 https://github.com/gambolputty/german-nouns
  3. FrequencyWords (Hermit Dave, OpenSubtitles) – nur für die Reihenfolge (Bekanntheit)
       git clone --depth 1 --filter=blob:none --sparse https://github.com/hermitdave/FrequencyWords
       (sparse-checkout: content/2018/de)

Aufruf (aus dem Ordner, in dem die drei Quellen liegen):
    python3 scripts/build-wordlist.py lex.tsv german-nouns/german_nouns/nouns.csv FrequencyWords/content/2018/de/de_full.txt

Ausgabe: eine Zeile pro Wort, „Wort“ oder „Wort|K“ mit Kategorie-Kürzel K (siehe CATEGORY).
"""
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

# ---- Stellschrauben ----
MIN_LEN = 2
MAX_LEN = 20  # Rätselfelder (Ä = AE zählt doppelt)

# Kategorie-Kürzel → werden in der Oberfläche als Hinweis angezeigt
CATEGORY = {
    'STD': 'S',  # Stadt
    'WAT': 'F',  # Gewässer
    'VOR': 'V',  # Vorname
    'NAC': 'N',  # Nachname
    'GEB': 'G',  # Gebiet / Region
    'COU': 'L',  # Land
    'MOU': 'B',  # Gebirge
    'PER': 'P',  # Gestalt / Person
    'NOA': 'M',  # Marke / Firma
    'ABK': 'A',  # Abkürzung
    'Toponym': 'O',  # Ort (Wiktionary)
    'Vorname': 'V',
    'Nachname': 'N',
    'Abkürzung': 'A',
}
# Wortarten aus LanguageTool, deren Grundform wir nehmen
SIMPLE_POS = {'ADV', 'PRP', 'KON', 'PRO', 'INJ', 'ZAL', 'ART', 'NEG', 'ZUS'}

HERE = Path(__file__).resolve().parent
BLOCK = set((HERE / 'blocklist.txt').read_text(encoding='utf-8').split()) if (HERE / 'blocklist.txt').exists() else set()


def norm(w: str) -> str:
    return w.upper().replace('Ä', 'AE').replace('Ö', 'OE').replace('Ü', 'UE').replace('ß', 'SS').replace('ẞ', 'SS')


def usable(w: str) -> bool:
    if not re.fullmatch(r'[A-Za-zÄÖÜäöüß]+', w) or w.lower() in BLOCK:
        return False
    return MIN_LEN <= len(norm(w)) <= MAX_LEN


def main(lex_path: str, nouns_path: str, freq_path: str) -> None:
    freq: dict[str, int] = {}
    for line in open(freq_path, encoding='utf-8'):
        p = line.split()
        if len(p) == 2:
            freq[p[0]] = int(p[1])

    lemmas: dict[str, str] = {}  # Grundform → Kategorie ('' = keine)
    score: dict[str, int] = defaultdict(int)
    seen_forms: dict[str, set] = defaultdict(set)
    common_forms: set[str] = set()  # alle Formen gewöhnlicher Wörter (für Eigennamen-Abwertung)

    for line in open(lex_path, encoding='utf-8'):
        form, lemma, tag = line.rstrip('\n').split('\t')
        t = tag.split(':')
        pos = t[0]
        if pos != 'EIG':
            common_forms.add(form.lower())
        # Bekanntheit: Häufigkeit aller Formen einer Grundform aufsummieren
        if form not in seen_forms[lemma]:
            seen_forms[lemma].add(form)
            score[lemma] += freq.get(form.lower(), 0)
        if form != lemma or not usable(lemma):
            continue
        cat = None
        if pos == 'SUB' and t[-1] != 'ADJ' and 'NOM' in t and ('SIN' in t or 'PLU' in t):
            cat = ''
        elif pos == 'VER' and len(t) > 1 and t[1] == 'INF':
            cat = ''
        elif pos == 'ADJ' and 'PRD' in t and 'GRU' in t:
            cat = ''
        elif pos in SIMPLE_POS:
            cat = ''
        elif pos == 'EIG':
            cat = CATEGORY.get(t[-1].rstrip('*#'), '')
        elif pos == 'ABK':
            cat = 'A'
        if cat is not None:
            # gewöhnliches Wort schlägt Eigennamen (Mann ≠ Nachname, hausen ≠ Stadt)
            lemmas[lemma] = '' if cat == '' or lemmas.get(lemma) == '' else (lemmas.get(lemma) or cat)

    csv.field_size_limit(10**9)
    for r in csv.DictReader(open(nouns_path, encoding='utf-8')):
        w = r['lemma']
        if not usable(w):
            continue
        pos = r['pos'].split(',')
        if 'Wortverbindung' in pos or 'Affix' in pos or 'Gebundenes Lexem' in pos:
            continue
        cat = next((CATEGORY[p] for p in pos if p in CATEGORY), '')
        lemmas[w] = '' if cat == '' or lemmas.get(w) == '' else (lemmas.get(w) or cat)
        if w not in score:
            score[w] = freq.get(w.lower(), 0)

    # Gleiche Rätselform (z. B. Elsass/Elsaß) zusammenführen
    best: dict[str, tuple[int, str, str]] = {}
    for w, cat in lemmas.items():
        n = norm(w)
        s = score.get(w, 0)
        # Eigennamen, die wie ein gewöhnliches Wort geschrieben werden (Will, Seine, Waren):
        # die Häufigkeit stammt fast nur vom gewöhnlichen Wort → stark abwerten
        if cat and w.lower() in common_forms:
            s //= 25
        prev = best.get(n)
        if not prev:
            best[n] = (s, w, cat)
            continue
        # Anzeigeform: die bekanntere; Kategorie nur, wenn keine Lesart ein gewöhnliches Wort ist
        common = cat == '' or prev[2] == ''
        disp = w if s > prev[0] else prev[1]
        best[n] = (max(s, prev[0]), disp, '' if common else (prev[2] or cat))

    # Sortierung: bekannt → unbekannt; bei Gleichstand kürzere zuerst
    entries = sorted(best.values(), key=lambda x: (-x[0], len(x[1]), x[1]))
    lines = [f'{w}|{cat}' if cat else w for _, w, cat in entries]
    out = HERE.parent / 'data' / 'woerter.js'
    header = (
        '/* Wortliste für den Kreuzworträtsel Creator – erzeugt mit scripts/build-wordlist.py\n'
        ' * Quellen (jeweils CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/):\n'
        ' *  - LanguageTool german-pos-dict (https://github.com/languagetool-org/german-pos-dict), basiert auf Morphy/korrekturen.de\n'
        ' *  - german-nouns aus Wiktionary (https://github.com/gambolputty/german-nouns)\n'
        ' *  - Reihenfolge nach FrequencyWords (https://github.com/hermitdave/FrequencyWords, OpenSubtitles)\n'
        ' * Bearbeitet: nur Grundformen, gefiltert, zusammengeführt, nach Bekanntheit sortiert.\n'
        ' * Format: „Wort“ oder „Wort|K“ (K = Kategorie, siehe scripts/build-wordlist.py). */\n'
    )
    out.write_text(header + 'window.KWR_WORDS = ' + json.dumps('\n'.join(lines), ensure_ascii=False) + ';\n', encoding='utf-8')
    known = sum(1 for s, _, _ in entries if s > 0)
    print(f'{len(lines)} Wörter ({known} mit Häufigkeit) → {out} ({out.stat().st_size / 1e6:.1f} MB)')


if __name__ == '__main__':
    main(*sys.argv[1:4])
