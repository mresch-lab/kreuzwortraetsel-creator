# Kreuzworträtsel Creator – Konzept

Gemeinsame Referenz für alle Entscheidungen. Wird bei jeder Runde aktualisiert.

## Ziel

Ein browserbasierter **Editor** für Kreuzworträtsel, kein Zufallsgenerator. Man baut das Rätsel selbst
und bekommt dabei Unterstützung (Wortvorschläge, Prüfung, später Auto-Füllen kleiner Lücken).
Zielgruppe: allgemein, alle Kreuzworträtsel-Fans. Später eventuell Teil einer eigenen Website.

## Rätseltyp

- Zuerst **Schwedenrätsel** (Fragen stehen in schwarzen Fragekästchen im Raster, Pfeile zeigen die Richtung).
- Ein Typ pro Rätsel. Klassisches nummeriertes Kreuzworträtsel eventuell später.
- **Freiform**: Felder können leer/außerhalb bleiben, das Rätsel muss kein Rechteck sein.
- Rein textbasiert, keine Bilder in Fragekästchen.

### Zelltypen

- **leer** – gehört nicht zum Rätsel
- **Fragekästchen** – eine Frage oder zwei Fragen (geteilt: oben = Wort beginnt rechts daneben, unten = Wort beginnt darunter; Laufrichtung jeweils frei)
- **Buchstabenfeld** – gehört immer zu mindestens einem Wort

### Pfeilvarianten (6)

| Wort beginnt …        | läuft …     | Art      |
|-----------------------|-------------|----------|
| rechts neben der Frage | nach rechts | gerade   |
| unter der Frage        | nach unten  | gerade   |
| unter der Frage        | nach rechts | geknickt |
| über der Frage         | nach rechts | geknickt |
| rechts neben der Frage | nach unten  | geknickt |
| links neben der Frage  | nach unten  | geknickt |

## Bedienung

### Wort aufziehen

- Maus auf ein leeres Feld, gedrückt halten, ziehen: Startfeld wird Fragekästchen, die gezogenen Felder werden Buchstabenfelder.
- **Die Form des Zugs bestimmt den Pfeil**: gerade ziehen → gerader Pfeil; erst 1 Feld in eine Richtung, dann abbiegen → geknickter Pfeil.
- Vorschau während des Ziehens, angelegt wird erst beim Loslassen.
- Start auf bestehendem Fragekästchen → zweite Frage (ein Wort beginnt rechts daneben, eines darunter).
- Start auf Buchstabenfeld → verboten.
- Über bestehende Buchstaben ziehen ist erlaubt (Kreuzung); diese Buchstaben sind dann fix.
- Wörter dürfen nicht nahtlos an andere Buchstaben in derselben Zeile/Spalte anschließen.

### Eingabe-Workflow

1. Nach dem Loslassen öffnet sich ein schwebendes Textfeld für die Frage.
2. Tab/Enter → erstes freies Buchstabenfeld. Fixe Buchstaben (Kreuzungen) werden übersprungen.
3. Ein Buchstabe pro Taste, Cursor springt weiter. Rücktaste geht zurück.
4. Nach dem letzten Feld ist das Wort fertig.
5. Esc während der Eingabe verwirft das neue Wort.

- Fragetext darf leer bleiben (später nachtragen, erscheint als „Frage fehlt“).
- Buchstaben sind nachträglich per Klick aufs Feld bearbeitbar.
- Wortlänge nachträglich per Anfasser am Wortende änderbar.

### Umlaute

Ä → AE, Ö → OE, Ü → UE, ß → SS (jeweils zwei Felder).

### Raster & Rahmen

- Zu Beginn Zielgröße (Spalten × Zeilen), dargestellt als kräftiger Rahmen.
- Checkbox „Raster erweitern“: aus → nur innerhalb des Rahmens; an → auch außerhalb.
- Zoom und Verschieben wie in Canva/Figma, Werkzeugleiste fix oben.

### Fragenliste

- Ein-/ausklappbares Seitenpanel rechts (Icon in der Werkzeugleiste).
- Sortiert von oben links nach unten rechts, **ohne Nummerierung**.
- Fragetext direkt in der Liste bearbeitbar; Klick auf die Antwort springt zu den Feldern im Rätsel.
- Klick in der Liste markiert im Rätsel und umgekehrt.

### Prüfung (ein-/ausschaltbar)

Als Fehler gelten: Wörter mit weniger als 2 Buchstaben, unvollständige Wörter, fehlende Fragen,
Fragetext passt nicht ins Kästchen. **Kein** Fehler: Buchstaben, die nur zu einem Wort gehören.

### Markierungen

Nicht durch kräftiges Einfärben, **niemals rot**. Rahmen oder dezente Hinterlegung.

## Später geplant

- **Wort platzieren**: Wort eintippen, mögliche Positionen werden angezeigt (nur Stellen, die bestehende
  Wörter kreuzen und Platz für das Fragekästchen haben), per Maus ablegen.
- **Lücke füllen**: markierte Lücke (z. B. `?A??E`) → passende Wörter aus dem Wörterbuch.
- **Wörterbuch** aus freien Quellen (Wiktionary, Wikidata für Eigennamen, Häufigkeitslisten),
  vorverarbeitet zu einer kompakten Liste, Suche im Browser (Web Worker). Keine Kreuzworträtsel-Seiten auslesen.
- **Lösungswort**: Buchstaben umkreist mit Zahl links oben, Lösungszeile; Lösungswort vorgeben oder frei markieren.
- **Export**: A4-PDF mit fixen Millimeter-Maßen, Lösungsblatt.
- **Online lösen** im Browser.
- **Teilen** per Link mit zufälliger ID (braucht kleines Backend).
- Umschreibungs-Vorschläge (OpenThesaurus), eigene Themenlisten.

## Technik

- TypeScript ohne Framework, gebündelt mit esbuild zu einer einzigen Datei (`dist/app.js`).
- Raster als SVG (scharf beim Zoomen, später gut als PDF exportierbar).
- Trennung **Kern** (`src/core/` – Datenmodell, Regeln, Undo, kein DOM) und **Oberfläche** (`src/ui/`).
- Speichern im Browser (localStorage) + Export/Import als Datei. Keine Konten.
- Hosting: statisch (Cloudflare Pages oder nginx-Container auf Unraid).
- Nur Desktop mit Maus.
