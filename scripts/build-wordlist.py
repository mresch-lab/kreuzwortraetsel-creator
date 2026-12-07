#!/usr/bin/env python3
"""
Baut data/woerter.js aus der freien Häufigkeitsliste „FrequencyWords“
(Hermit Dave, Untertitel von OpenSubtitles, Inhalt unter CC BY-SA 4.0).

    git clone --depth 1 --filter=blob:none --sparse https://github.com/hermitdave/FrequencyWords
    cd FrequencyWords && git sparse-checkout set content/2018/de content/2018/en && cd ..
    python3 scripts/build-wordlist.py FrequencyWords/content/2018

Ergebnis: eine JS-Datei (funktioniert auch per Doppelklick auf index.html, ohne Server),
ein Wort pro Zeile, häufigste zuerst, Kleinschreibung mit Umlauten.
"""
import json
import re
import sys
from pathlib import Path

# ---- Stellschrauben ----
MIN_COUNT = 10        # seltenere Wörter sind meist Tippfehler oder Namen aus Filmen
MIN_LEN = 2
MAX_LEN = 20          # in Rätsel-Feldern (Ä = AE zählt doppelt)
EN_RATIO = 5          # so viel häufiger im Englischen → vermutlich englisch …
EN_KEEP_ABOVE = 3000  # … außer das Wort ist auch im Deutschen sehr häufig (z. B. „still“, „bad“)
EN_ALWAYS_DROP = set(
    'the you and of to is it my me that for not your we what can do be on by yeah uh huh hmm whoa '
    'okay ok hey hi wow yes this with are was have he she they them his her him'.split()
)
# Begriffe, die in einem Rätsel-Werkzeug nicht vorgeschlagen werden sollen (erweiterbar)
BLOCK = set(Path(__file__).with_name('blocklist.txt').read_text(encoding='utf-8').split()) if Path(__file__).with_name('blocklist.txt').exists() else set()


def norm(w: str) -> str:
    return w.upper().replace('Ä', 'AE').replace('Ö', 'OE').replace('Ü', 'UE').replace('ß', 'SS')


def read(path: Path) -> dict:
    out = {}
    for line in path.open(encoding='utf-8'):
        p = line.split()
        if len(p) == 2:
            out[p[0]] = int(p[1])
    return out


def main(base: Path) -> None:
    de = read(base / 'de' / 'de_full.txt')
    en = read(base / 'en' / 'en_full.txt')
    dt, et = sum(de.values()), sum(en.values())
    best: dict[str, tuple[int, str]] = {}  # Rätselform → (Häufigkeit, Anzeigeform)
    for w, c in de.items():
        if c < MIN_COUNT or not re.fullmatch('[a-zäöüß]+', w) or w in BLOCK:
            continue
        n = norm(w)
        if not (MIN_LEN <= len(n) <= MAX_LEN):
            continue
        e = en.get(w, 0)
        if w in EN_ALWAYS_DROP and c < EN_KEEP_ABOVE * 10:
            continue
        if e >= 50 and (e / et) / (c / dt) > EN_RATIO and c < EN_KEEP_ABOVE:
            continue
        prev = best.get(n)
        best[n] = (c + (prev[0] if prev else 0), w if not prev or c > prev[0] else prev[1])
    words = [w for _, w in sorted(best.values(), key=lambda x: -x[0])]
    out = Path(__file__).resolve().parent.parent / 'data' / 'woerter.js'
    header = (
        '/* Wortliste für den Kreuzworträtsel Creator – erzeugt mit scripts/build-wordlist.py\n'
        ' * Quelle: FrequencyWords von Hermit Dave (https://github.com/hermitdave/FrequencyWords),\n'
        ' * basierend auf OpenSubtitles. Lizenz: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/).\n'
        ' * Bearbeitet: gefiltert, englische Wörter entfernt, nach Häufigkeit sortiert. */\n'
    )
    out.write_text(header + 'window.KWR_WORDS = ' + json.dumps('\n'.join(words), ensure_ascii=False) + ';\n', encoding='utf-8')
    print(f'{len(words)} Wörter → {out} ({out.stat().st_size / 1e6:.1f} MB)')


if __name__ == '__main__':
    main(Path(sys.argv[1] if len(sys.argv) > 1 else 'FrequencyWords/content/2018'))
