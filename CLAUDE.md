# Hinweise für Claude

- Projekt wird gemeinsam mit Michi „vibe-gecodet“. Entscheidungen stehen in `KONZEPT.md`: bei neuen Entscheidungen dort nachtragen.
- Oberfläche und Kommentare auf Deutsch. Kurze Kommentare, die Einzel-Tweaks ermöglichen (Farben, Größen oben in den Dateien).
- Kein Framework, keine Laufzeit-Abhängigkeiten. Build: `npx esbuild` → `dist/app.js` (wird mit eingecheckt, damit `index.html` direkt funktioniert).
- `src/core/` bleibt frei von DOM-Code.
- Markierungen nie rot; Akzent blau, Hinweise bernsteinfarben.
- Vor dem Übergeben im Browser testen (Playwright), inkl. Screenshots.
