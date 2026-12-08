# Kreuzworträtsel Creator

Browserbasierter Editor für Schwedenrätsel. Man zieht Wörter mit der Maus auf, tippt Frage und Lösung ein
und behält dabei die volle Kontrolle über das Layout.

**Online:** https://raetsel.michaelres.ch (GitHub Pages, direkt aus `main`; `CNAME` legt die Adresse fest)

Alle Entscheidungen und Pläne stehen in [KONZEPT.md](KONZEPT.md).

## Starten

`index.html` im Browser öffnen, ohne Installation und ohne Server.
Das fertig gebaute Programm liegt in `dist/app.js` und ist im Repo enthalten.

## Bedienung (Kurzfassung)

| Aktion | So geht's |
|---|---|
| Wort anlegen | Von einem leeren Feld aus ziehen. Gerade = gerader Pfeil, nach dem ersten Feld abbiegen = geknickter Pfeil |
| Frage → Buchstaben | Enter oder Tab, dann Buchstaben tippen (Ä → AE usw.) |
| Feld überspringen | Leertaste kurz antippen, Tab oder `?` (Shift+Tab zurück) |
| Neues Wort verwerfen | Esc während der Eingabe |
| Zweite Frage ins Kästchen | Von einem bestehenden Fragekästchen aus ziehen (rechts + unten) |
| Frage bearbeiten | Doppelklick aufs Fragekästchen oder in der Fragenliste |
| Buchstaben ändern | Feld anklicken und tippen; zweiter Klick wechselt die Richtung |
| Wortlänge ändern | Wort auswählen, blauen Anfasser am Ende ziehen |
| Wort löschen | Fragekästchen anklicken, Entf |
| Verschieben | Markiertes Fragekästchen ziehen oder Pfeiltasten |
| Mehrere markieren | Shift + Ziehen (Rechteck), Strg/Shift + Klick, Strg + A |
| Kopieren / Einfügen | Strg + C / X / V |
| Rahmen vergrößern | Anfasser rechts / unten / Ecke ziehen (Rechteck: links und oben fix, Klick aufs Schloss entsperrt) |
| Offene Reihe schließen | Klick aufs blaue „+“, oder „+“ ziehen, um das Wort zu verlängern |
| Verschieben / Zoomen | Mausrad bzw. Leertaste + Ziehen / Strg + Mausrad |
| Wortvorschläge | Erscheinen beim Eintippen; Klick oder Taste 1–9 übernimmt |
| Lösungswort | Reiter „Lösungswort“: Alt + Klick oder „Felder wählen“ |
| Leeres Feld sperren | Doppelklick auf ein leeres Feld (nochmal = freigeben); Menü „Leerfelder“: schraffiert/schwarz/grau, Lücken automatisch füllen |
| Als Bild | Knopf „Bild“: Rätsel oder Lösung als PNG (300 dpi) in die Zwischenablage, oder als SVG-Datei |
| Generator | Knopf „Generator“: Liste „Antwort = Frage“ → fertiges freies Rätsel |
| PDF | Knopf „PDF“: Rätsel und Lösung als A4-PDF |
| Rückgängig | Strg + Z / Strg + Y |

Trennstellen in Fragen: `|` (z. B. `Zigaret|ten|an|zünder`), fester Umbruch mit Shift + Enter.

## Entwickeln

```bash
npm install
npm run build      # baut dist/app.js
npm run watch      # baut bei jeder Änderung neu
npm run typecheck
```

### Aufbau

- `src/core/` – Datenmodell, Platzierungsregeln, Auswertungen (offene Reihen, Füllgrad), Textumbruch, Undo (kein Browser-Code)
- `src/ui/` – Zeichnung (SVG), Maus/Tastatur, Fragenliste, Speichern
- `styles.css` – Aussehen; Farben zentral oben in `:root`
- Feinabstimmungen (Farben, Schriftgrößen, Zoom-Grenzen) stehen jeweils kommentiert oben in `src/ui/render.ts`, `src/ui/layout.ts` und `src/ui/editor.ts`

## Wortliste

`data/woerter.js` (~120 000 Grundformen, nach Bekanntheit sortiert, Eigennamen mit Kategorie)
wird mit `scripts/build-wordlist.py` erzeugt – Anleitung und Quellen stehen im Skript.
Quellen, jeweils [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/):
[LanguageTool german-pos-dict](https://github.com/languagetool-org/german-pos-dict) (Morphy/korrekturen.de),
[german-nouns](https://github.com/gambolputty/german-nouns) (Wiktionary),
Reihenfolge nach [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (OpenSubtitles).
Die bearbeitete Liste steht unter derselben Lizenz.

Außerdem (LGPL): `data/synonyme.js` aus [OpenThesaurus](https://www.openthesaurus.de) (Daniel Naber und Mitwirkende)
und `data/trennung.js` aus den Trennmustern `hyph_de_AT` der [LibreOffice-Wörterbücher](https://github.com/LibreOffice/dictionaries)
(nach TeX `dehyphn.tex`). Erzeugt mit `scripts/build-thesaurus.py` bzw. `scripts/build-hyphen.py`.
