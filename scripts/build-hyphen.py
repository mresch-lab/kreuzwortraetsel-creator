#!/usr/bin/env python3
"""
Baut data/trennung.js – Silbentrennmuster (österreichisch, neue Rechtschreibung) für Fragetexte.

Quelle: hyph_de_AT.dic aus dem LibreOffice-Wörterbuch-Repo (basiert auf den TeX-Trennmustern dehyphn.tex),
Lizenz LGPL 2 oder später (siehe README_hyph_de.txt):
    git clone --depth 1 --filter=blob:none --sparse https://github.com/LibreOffice/dictionaries
    cd dictionaries && git sparse-checkout set de && cd ..
    python3 scripts/build-hyphen.py dictionaries/de/hyph_de_AT.dic

Die Datei hat zwei Stufen: zuerst Wortfugen (Komposita), nach NEXTLEVEL die Silbenmuster.
"""
import json
import sys
from pathlib import Path


def main(path: str) -> None:
    raw = Path(path).read_bytes().decode('latin-1').split('\n')
    levels: list[list[str]] = [[]]
    for line in raw[1:]:
        line = line.strip()
        if not line or line.startswith('%') or line.startswith('#'):
            continue
        if line == 'NEXTLEVEL':
            levels.append([])
            continue
        if line.split()[0].isupper() and not any(ch.isdigit() for ch in line):
            continue  # Steuerzeilen wie COMPOUNDLEFTHYPHENMIN
        if line.startswith(('LEFTHYPHENMIN', 'RIGHTHYPHENMIN', 'COMPOUND')):
            continue
        levels[-1].append(line)
    out = Path(__file__).resolve().parent.parent / 'data' / 'trennung.js'
    header = (
        '/* Silbentrennmuster für den Kreuzworträtsel Creator – erzeugt mit scripts/build-hyphen.py\n'
        ' * Quelle: hyph_de_AT.dic (LibreOffice-Wörterbücher, nach TeX dehyphn.tex), Lizenz: GNU LGPL 2 oder später. */\n'
    )
    data = {'compound': ' '.join(levels[0]), 'syllable': ' '.join(levels[1] if len(levels) > 1 else [])}
    out.write_text(header + 'window.KWR_HYPHEN = ' + json.dumps(data, ensure_ascii=False) + ';\n', encoding='utf-8')
    print(f'{len(levels[0])} Fugenmuster, {len(levels[1]) if len(levels) > 1 else 0} Silbenmuster → {out} ({out.stat().st_size / 1e6:.2f} MB)')


if __name__ == '__main__':
    main(sys.argv[1])
