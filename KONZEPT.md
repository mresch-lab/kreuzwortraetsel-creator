# Kreuzworträtsel Creator – Konzept

Gemeinsame Referenz für alle Entscheidungen. Wird bei jeder Runde aktualisiert.

## Ziel

Ein browserbasierter **Editor** für Kreuzworträtsel, kein Zufallsgenerator. Man baut das Rätsel selbst
und bekommt dabei Unterstützung (Wortvorschläge, Prüfung, später Auto-Füllen kleiner Lücken).
Zielgruppe: allgemein, alle Kreuzworträtsel-Fans. Später eventuell Teil einer eigenen Website.

## Rätseltyp

- Zuerst **Schwedenrätsel** (Fragen stehen in schwarzen Fragekästchen im Raster, Pfeile zeigen die Richtung).
- Ein Typ pro Rätsel. Klassisches nummeriertes Kreuzworträtsel eventuell später.
- Zwei Arten (beim Anlegen wählbar, später in der Werkzeugleiste umschaltbar):
  - **Freies Rätsel**: einfach drauflosbauen, Felder dürfen leer bleiben; der Rahmen dient nur zur Orientierung.
  - **Rechteck-Rätsel**: fester Rahmen, **links und oben fix** (Schloss-Symbol, Kante leuchtet bei Versuch auf),
    nach rechts und unten erweiterbar – per Anfasser am Rahmen oder automatisch, wenn ein Wort hinausragt.
    Nur hier gibt es die Rechteck-Hilfen.
  - **Schloss** links oben anklicken entsperrt den Rahmen: dann auch links/oben Anfasser, Wörter dürfen
    dort hinausragen (Rahmen wächst mit). Erneuter Klick sperrt wieder.
  - Wechsel Frei → Rechteck: Inhalt wird bei Bedarf nach rechts/unten verschoben, Rahmen umfasst alles.
- Rein textbasiert, keine Bilder in Fragekästchen.

### Zelltypen

- **leer** – gehört nicht zum Rätsel
- **Fragekästchen** – eine Frage oder zwei Fragen (geteilt: die Wörter beginnen auf verschiedenen Seiten,
  z. B. rechts daneben + darunter, oder darüber + rechts daneben in der untersten Zeile; oben steht die Frage,
  deren Wort weiter oben beginnt; Laufrichtung jeweils frei)
- **Buchstabenfeld** – gehört immer zu mindestens einem Wort

### Pfeilvarianten (6)

Gerade Pfeile: kleines Dreieck an der Kante. Geknickte Pfeile wie im Druck: Linie am Zellenrand bis zur
Zellenmitte, dort die Spitze in Laufrichtung; Außenkante der Spitze bündig mit der Linie.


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
- Start auf bestehendem Fragekästchen → zweite Frage (die Wörter beginnen auf verschiedenen Seiten).
- Start auf Buchstabenfeld → verboten.
- Über bestehende Buchstaben ziehen ist erlaubt (Kreuzung); diese Buchstaben sind dann fix.
- Wörter dürfen nicht nahtlos an andere Buchstaben in derselben Zeile/Spalte anschließen.
  Ausnahme: Würde ein bestehendes Wort dadurch **am Ende** verlängert (z. B. KO + neues Feld + B),
  wächst es automatisch mit (KO → KO·B); die Vorschau zeigt das gestrichelt, danach Hinweis „Frage prüfen“.
  Gilt auch für den Längen-Anfasser: Treffen sich zwei Wortenden in einem Feld (z. B. _L und ER), wächst beim
  Verlängern des einen das andere mit (ELF / ERF…).

### Eingabe-Workflow

1. Nach dem Loslassen öffnet sich ein schwebendes Textfeld für die Frage.
2. Tab/Enter → erstes freies Buchstabenfeld. Fixe Buchstaben (Kreuzungen) werden übersprungen.
3. Ein Buchstabe pro Taste, Cursor springt zum nächsten leeren Feld. Rücktaste geht zurück.
   **Leertaste (kurz antippen), Tab oder `?`** überspringt ein Feld, Shift+Tab geht zurück,
   Klick/Pfeiltasten setzen den Cursor im Wort – so lassen sich Buchstaben an beliebiger Stelle vorgeben.
4. Fertig ist das Wort erst, wenn alle Felder voll sind (sonst springt der Cursor zum ersten leeren Feld).
   Enter oder Klick daneben beendet die Eingabe vorzeitig.
5. Esc während der Eingabe verwirft das neue Wort.

- Fragetext darf leer bleiben (später nachtragen, erscheint als „Frage fehlt“).
- Buchstaben sind nachträglich per Klick aufs Feld bearbeitbar.
- Wortlänge nachträglich per Anfasser am Wortende änderbar.

### Umlaute

Ä → AE, Ö → OE, Ü → UE, ß → SS (jeweils zwei Felder).

### Grundhaltung

Niederschwellig, ohne Zwang: Das Tool soll Leute nicht zur „perfekten“ Rätselform zwingen. Profi-Hilfen
gibt es im Rechteck-Modus und im Hilfen-Menü – als Hinweise, nicht als Sperren. Blockiert wird nur, was
technisch nicht geht (z. B. ein Wort quer durch ein Fragekästchen). Neue Rätsel starten als **freies Rätsel**.

### Generator

- Knopf „Generator“: Liste „Antwort = Frage“ (auch Tab/Excel, `;`, `–`, `:`), Umschalter „Antwort zuerst /
  Frage zuerst“, Vorschau der erkannten Paare. Hat nur eine Seite keine Leerzeichen, ist das die Antwort.
- Erzeugt ein **freies Rätsel**: viele Durchläufe (~1,5 s), lange Wörter zuerst, jedes Wort dort, wo es am
  meisten kreuzt; Fragen immer direkt vor dem Wort (gerade Pfeile), geteilte Fragekästchen erlaubt,
  keine seitlichen Berührungen. Bewertung: verbundene Wörter > Kreuzungen > kompakte Fläche.
- Nicht anschließbare Wörter kommen frei darunter und werden gemeldet. Liste bleibt gespeichert → „Neu erzeugen“.
- Danach ist alles normal bearbeitbar; Rückgängig stellt das vorige Rätsel her.

### Rahmen

- Zielgröße (Spalten × Zeilen) als Rahmen; Anfasser rechts, unten und an der Ecke.
- Zoom und Verschieben wie in Canva/Figma, Werkzeugleiste fix oben.

### Hilfen (Menü in der Werkzeugleiste, jede einzeln schaltbar)

- **Prüfung** (beide Arten)
- Rechteck-Hilfen: **Fortschritt** (Füllgrad, doppelt geprüfte Buchstaben, Löcher schraffiert),
  **Offene Reihen** (Buchstabenreihen ohne Frage strichliert, Klick aufs „+“ setzt das Fragekästchen;
  **„+“ ziehen** setzt die Frage weiter weg und verlängert das Wort – gerade dahinter = gerader Pfeil,
  eine Spalte/Zeile daneben = geknickter Pfeil),
  **Pflicht-Fragekästchen** (Standard an: leere Felder, in die ein Fragekästchen gehört, erscheinen sofort
  mit „?“; reine Anzeige, verschwindet von selbst, wenn sie nicht mehr gilt; von dort ziehen legt die Frage an.
  Dunkel = sonst bekäme eine Buchstabenreihe nirgends eine Frage.
  Hellgrau = ein Buchstabe würde nur ein fertiges Wort verlängern. Beides nur Hinweise, nichts wird blockiert),
  **Fragekästchen automatisch** (nur bei geschlossenen Reihen, die nicht mehr wachsen können, und nur
  wenn es genau einen Platz gibt; Standard aus),
  **Engpässe** (kommt mit dem Wörterbuch).

### Auswählen, Verschieben, Kopieren

- Klick aufs Fragekästchen markiert das Wort. **Ziehen am Fragekästchen eines markierten Wortes verschiebt**
  (Ziehen an einem nicht markierten Fragekästchen legt weiterhin eine zweite Frage an).
- **Shift + Ziehen**: Auswahlrechteck – markiert Wörter, die vollständig darin liegen.
  **Strg/Shift + Klick**: einzelnes Wort an-/abwählen. **Strg + A**: alles.
- Verschieben per Maus oder **Pfeiltasten**; Buchstaben kreuzender Wörter bleiben bei diesen.
- Konflikte (andere Buchstaben, Regelverstoß) werden während des Ziehens bernsteinfarben gezeigt
  (z. B. „D/N“); lässt man trotzdem los, wird **nicht** verschoben.
- **Entf** löscht, **Strg + C / X / V** kopiert/schneidet aus/fügt ein (auch zwischen Rätseln/Tabs).
  Eingefügt wird nahe der Maus an der ersten passenden Stelle; danach ist das Eingefügte markiert.

### Wortvorschläge

- Leiste neben dem gerade bearbeiteten Wort (Seite, die am wenigsten verdeckt), sobald mind. 1 Buchstabe bekannt ist;
  bei 0 Buchstaben nur Knopf „Vorschläge zeigen“. Schon verwendete Wörter werden nicht vorgeschlagen.
- Maus darüber = graue Vorschau im Rätsel, Klick oder Taste 1–9 = übernehmen (Tasten nur in der Buchstaben-Eingabe).
- Filtert live mit jedem Buchstaben; „Auch mit n Buchstaben“ ändert die Wortlänge, wo Platz und Treffer sind.
- Wörterbuch: `data/woerter.js` – ~120 000 **Grundformen** (keine gebeugten Formen) aus LanguageTool-Lexikon
  und Wiktionary-Substantiven (inkl. österreichischer Wörter), sortiert nach Bekanntheit (Untertitel-Häufigkeit).
  Eigennamen und Abkürzungen tragen eine Kategorie (Stadt, Gewässer, Vorname, Land, Abk. …), die in der Leiste steht.
  Erzeugt mit `scripts/build-wordlist.py`, kleine Sperrliste `scripts/blocklist.txt`. Wird erst bei Bedarf geladen.

### Lösungswort

- Reiter „Lösungswort“ im Seitenpanel. Das **Lösungswort ist Pflicht**: Das Textfeld gibt Länge und Reihenfolge
  vor (Nummer = Position im Wort). Jeder Buchstabe bekommt genau ein Feld im Rätsel.
- Kästchen pro Buchstabe zeigen den Zustand: zugeordnet · offen (gestrichelt) · Problem (bernstein, „!“:
  Buchstabe kommt nicht frei vor, Feld hat inzwischen anderen Buchstaben, Feld leer). Darunter Hinweis in Worten.
- **Zuordnen:** Kästchen anklicken (oder „Felder zuordnen“) → passende Felder sind blau umkreist → Klick ordnet zu
  und springt zum nächsten offenen Buchstaben. So lässt sich z. B. der 3. Buchstabe direkt umhängen.
  Klick aufs eigene Feld entfernt es; ein Feld eines anderen Buchstabens wechselt den Besitzer (der wird offen).
  Falscher Buchstabe → Hinweis, keine Zuordnung. „Automatisch“ verteilt offene Buchstaben möglichst gestreut.
- **Alt + Klick** im Rätsel: zugeordnetes Feld entfernen bzw. Feld dem ersten offenen gleichen Buchstaben geben.
- **Wort ändern** (einfügen, löschen, anhängen): Buchstaben, die bleiben, behalten ihr Feld (Abgleich über die
  längste gemeinsame Teilfolge). Jede Änderung einzeln rückgängig (Strg + Z auch im Wortfeld).
- Ältere Dateien ohne Wort: Wort wird aus den Buchstaben der markierten Felder gebildet.
- Darstellung wie im Druck: **Kreis eng um den Buchstaben, Nummer ganz rechts unten**; ein schmaler Rand in
  Hintergrundfarbe um die Zahl unterbricht den Kreis (keine fixe Lücke); optional **einfärben**
  (Orange, Gelb, Hellblau, Grün, Grau – kein Rot).
- Lösungszeile **unter dem Rätsel** („Lösungswort:“ + nummerierte Kästchen, standardmäßig **rechtsbündig** mit
  kleinem fixem Abstand; per Ziehen verschiebbar – waagrecht in ganzen Feldern –, Doppelklick = Standardplatz) oder **im Rätsel** (Beschriftungsfeld
  wie „Wappen von …“ + Kästchen; an der Beschriftung verschiebbar) oder gar nicht.
- Lösungsfelder wandern beim Verschieben ihrer Wörter mit; im PDF identisch dargestellt.

### Fragevorschläge

- Unter dem Frage-Feld, sobald das Wort vollständig ist: ★ eigene frühere Fragen (lokal gemerkt), Kategorie
  (Stadt, Vorname, Fluss …), Synonyme/Oberbegriffe aus OpenThesaurus (ohne Vorschläge, die das Lösungswort enthalten).
- Wurde ein neues Wort ohne Frage eingetippt, öffnet sich danach automatisch die Frage – mit Vorschlägen.
- Daten: `data/synonyme.js` (OpenThesaurus, LGPL), erzeugt mit `scripts/build-thesaurus.py`, wird bei Bedarf geladen.

### Silbentrennung

- Fragetexte werden automatisch an Silbengrenzen getrennt (österr. Trennmuster `hyph_de_AT`, LGPL;
  `data/trennung.js` aus `scripts/build-hyphen.py`). Kurze Wörter werden lieber leicht verkleinert als getrennt.
  Eigene Trennstellen mit `|` haben Vorrang.

### Fragenliste

- Ein-/ausklappbares Seitenpanel rechts (Icon in der Werkzeugleiste).
- Sortiert von oben links nach unten rechts, **ohne Nummerierung**.
- Fragetext direkt in der Liste bearbeitbar; Klick auf die Antwort springt zu den Feldern im Rätsel.
- Klick in der Liste markiert im Rätsel und umgekehrt.

### Prüfung (ein-/ausschaltbar)

Als Fehler gelten: Wörter mit weniger als 2 Buchstaben, unvollständige Wörter, fehlende Fragen,
Fragetext passt nicht ins Kästchen. **Kein** Fehler: Buchstaben, die nur zu einem Wort gehören.

### Leerfelder (Sperrfelder)

Leere Felder mitten im Rätsel (z. B. direkt nach einem Wortende) wirken im Druck wie Buchstabenfelder.
Deshalb können sie gefüllt werden – schraffiert (Standard), schwarz oder grau, Menü „Leerfelder“:

- **Einzeln:** Doppelklick auf ein leeres Feld sperrt es, nochmal Doppelklick gibt es frei.
  Ein Wort darüber hebt die Sperre ohne Nachfrage auf (kein Zwang).
- **Automatisch:** „Lücken im Rätsel“ füllt eingeschlossene leere Felder (von außen nicht erreichbar,
  der Rand bleibt frei); „Ganze Fläche“ füllt alle leeren Felder im Rätselrechteck. Im Rechteck-Modus
  füllen beide alle leeren Felder im Rahmen.
- Die Einstellung gehört zum Rätsel (wird mitgespeichert) und wird für neue/generierte Rätsel übernommen.
- Sperrfelder zählen bei den Rechteck-Hilfen als „kein Buchstabe“ (kein Loch, kein Pflicht-Fragekästchen).

### Benachbarte Fragekästchen

Zwischen zwei aneinandergrenzenden dunklen Feldern (Fragekästchen, schwarze Sperrfelder) steht eine
schmale **weiße Trennlinie** wie im Druck – im Editor und im PDF.

### Markierungen

Nicht durch kräftiges Einfärben, **niemals rot**. Rahmen oder dezente Hinterlegung.

### Bild-Export

Knopf **„Bild“**: Rätsel (leer) oder Lösung (ausgefüllt) als **PNG mit 300 dpi** (Feld = 10 mm) direkt in die
Zwischenablage – zum Einfügen in Word & Co. Ohne Titel, mit Lösungszeile. Klappt die Zwischenablage nicht,
wird das PNG heruntergeladen. Zusätzlich **SVG-Datei** (verlustfrei skalierbar). Gezeichnet wird mit derselben
Routine wie das PDF (SvgPage hat dieselbe Schnittstelle wie PdfPage).

## Später geplant

- **Wort platzieren**: Wort eintippen, mögliche Positionen werden angezeigt (nur Stellen, die bestehende
  Wörter kreuzen und Platz für das Fragekästchen haben), per Maus ablegen.
- **Wörterbuch verbessern**: Grundformen (Wiktionary), Eigennamen mit Kategorie (Wikidata: Flüsse, Orte …).
  Keine Kreuzworträtsel-Seiten auslesen.
- **Engpässe** anzeigen (Felder, für die kaum noch Wörter passen).
- **Online lösen** im Browser.
- **Teilen** per Link mit zufälliger ID (braucht kleines Backend).
- Eigene Themenlisten; genauere Eigennamen-Fragen (z. B. „Fluss in Tirol“) mit Wikidata.

## Technik

- TypeScript ohne Framework, gebündelt mit esbuild zu einer einzigen Datei (`dist/app.js`).
- Raster als SVG (scharf beim Zoomen, später gut als PDF exportierbar).
- Trennung **Kern** (`src/core/` – Datenmodell, Regeln, Undo, kein DOM) und **Oberfläche** (`src/ui/`).
- Speichern im Browser (localStorage) + Export/Import als Datei. Keine Konten.
- Hosting: statisch (Cloudflare Pages oder nginx-Container auf Unraid).
- Nur Desktop mit Maus.
