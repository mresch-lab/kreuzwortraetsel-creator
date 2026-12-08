#!/usr/bin/env python3
"""
Baut data/synonyme.js – Fragevorschläge (Synonyme, Oberbegriffe) aus OpenThesaurus.

Quelle: OpenThesaurus (Daniel Naber, https://www.openthesaurus.de), Fassung für LibreOffice,
Lizenz LGPL 2.1 oder später. Zu finden im LibreOffice-Wörterbuch-Repo:
    git clone --depth 1 --filter=blob:none --sparse https://github.com/LibreOffice/dictionaries
    cd dictionaries && git sparse-checkout set de && cd ..
    python3 scripts/build-thesaurus.py dictionaries/de/th_de_DE_v2.dat

Format: eine Zeile pro Lösungswort (Rätselform, z. B. AERGER), dann Tab, dann Vorschläge mit „|“ getrennt.
Nur Lösungswörter, die auch in data/woerter.js stehen.
"""
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

# ---- Stellschrauben ----
MAX_PER_WORD = 12     # Vorschläge pro Wort
MAX_WORDS_IN_CLUE = 4  # längere Umschreibungen weglassen
# Anmerkungen, die wie im Rätsel vorangestellt werden: „Kohle (ugs.)“ → „ugs.: Kohle“
PREFIX = {'ugs.': 'ugs.', 'österr.': 'österr.', 'schweiz.': 'schweiz.', 'geh.': 'geh.', 'fachspr.': 'fachspr.',
          'engl.': 'engl.', 'lat.': 'lat.', 'franz.': 'franz.', 'veraltet': 'veraltet', 'regional': 'regional',
          'süddt.': 'süddt.', 'norddt.': 'norddt.', 'bayr.': 'bayr.', 'scherzh.': 'scherzh.'}
DROP_NOTES = {'Hauptform', 'Oberbegriff', 'Unterbegriff', 'fachspr.', 'Plural', 'Singular'}

HERE = Path(__file__).resolve().parent


def norm(w: str) -> str:
    w = w.upper().replace('Ä', 'AE').replace('Ö', 'OE').replace('Ü', 'UE').replace('ß', 'SS').replace('ẞ', 'SS')
    return re.sub('[^A-Z]', '', w)


def load_wordlist() -> set:
    s = (HERE.parent / 'data' / 'woerter.js').read_text(encoding='utf-8')
    words = json.loads(s[s.index('KWR_WORDS = ') + 12:s.rindex(';')]).split('\n')
    return {norm(w.split('|')[0]) for w in words}


def clean(term: str):
    """Anmerkungen in Klammern auswerten; None = unbrauchbar."""
    notes = re.findall(r'\(([^)]*)\)', term)
    base = re.sub(r'\s*\([^)]*\)', '', term).strip()
    if not base or '(' in base or ')' in base or len(base.split()) > MAX_WORDS_IN_CLUE or '...' in base:
        return None, False
    prefix = None
    is_hyper = False
    for n in notes:
        for part in [x.strip() for x in n.split(',')]:
            if part == 'Oberbegriff':
                is_hyper = True
            elif part in PREFIX and prefix is None:
                prefix = PREFIX[part]
            elif part in DROP_NOTES or part in PREFIX:
                continue
            else:
                return None, False  # unbekannte Anmerkung, z. B. „(sein)“ – lieber weglassen
    return (f'{prefix}: {base}' if prefix else base), is_hyper


def main(path: str) -> None:
    known = load_wordlist()
    out: dict[str, list] = defaultdict(list)
    lines = open(path, encoding='utf-8').read().split('\n')[1:]  # erste Zeile = Kodierung
    i = 0
    while i < len(lines):
        head = lines[i]
        i += 1
        if '|' not in head:
            continue
        word, n = head.rsplit('|', 1)
        try:
            count = int(n)
        except ValueError:
            continue
        senses = lines[i:i + count]
        i += count
        key = norm(word)
        if key not in known or len(key) < 2:
            continue
        for sense in senses:
            for term in sense.split('|')[1:]:
                txt, hyper = clean(term)
                if not txt:
                    continue
                # Frage darf das Lösungswort nicht enthalten (und umgekehrt)
                nt = norm(txt.split(': ', 1)[-1])
                if not nt or key in nt or (len(nt) >= 3 and nt in key):
                    continue
                out[key].append((txt, hyper))
    lines_out = []
    for key, items in out.items():
        seen = set()
        uniq = []
        for txt, hyper in items:
            if txt.lower() in seen:
                continue
            seen.add(txt.lower())
            uniq.append((txt, hyper))
        # kurze Einzelwörter zuerst, Oberbegriffe etwas später, Umgangssprachliches am Ende
        uniq.sort(key=lambda x: (': ' in x[0], len(x[0].split()), x[1], len(x[0])))
        lines_out.append(key + '\t' + '|'.join(t for t, _ in uniq[:MAX_PER_WORD]))
    target = HERE.parent / 'data' / 'synonyme.js'
    header = (
        '/* Fragevorschläge für den Kreuzworträtsel Creator – erzeugt mit scripts/build-thesaurus.py\n'
        ' * Quelle: OpenThesaurus (https://www.openthesaurus.de), Daniel Naber und Mitwirkende,\n'
        ' * Lizenz: GNU LGPL 2.1 oder später. Bearbeitet: gefiltert und gekürzt. */\n'
    )
    target.write_text(header + 'window.KWR_SYNONYMS = ' + json.dumps('\n'.join(sorted(lines_out)), ensure_ascii=False) + ';\n', encoding='utf-8')
    print(f'{len(lines_out)} Wörter mit Vorschlägen → {target} ({target.stat().st_size / 1e6:.1f} MB)')


if __name__ == '__main__':
    main(sys.argv[1])
