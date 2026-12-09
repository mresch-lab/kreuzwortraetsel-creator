"use strict";
(() => {
  // src/core/model.ts
  var key = (r, c) => `${r},${c}`;
  var posKey = (p) => key(p.r, p.c);
  var SIDE_OFFSET = {
    right: { r: 0, c: 1 },
    below: { r: 1, c: 0 },
    above: { r: -1, c: 0 },
    left: { r: 0, c: -1 }
  };
  var DIR_STEP = {
    across: { r: 0, c: 1 },
    down: { r: 1, c: 0 }
  };
  var VALID_ARROWS = [
    ["right", "across"],
    ["below", "down"],
    ["below", "across"],
    ["above", "across"],
    ["right", "down"],
    ["left", "down"]
  ];
  function isValidArrow(start, dir) {
    return VALID_ARROWS.some(([s, d]) => s === start && d === dir);
  }
  function isStraight(w) {
    return w.start === "right" && w.dir === "across" || w.start === "below" && w.dir === "down";
  }
  function startPos(w) {
    const o = SIDE_OFFSET[w.start];
    return { r: w.clue.r + o.r, c: w.clue.c + o.c };
  }
  function wordCells(w) {
    const s = startPos(w);
    const st = DIR_STEP[w.dir];
    const out = [];
    for (let i = 0; i < w.length; i++) out.push({ r: s.r + st.r * i, c: s.c + st.c * i });
    return out;
  }
  function newPuzzle(rows, cols, mode = "rect") {
    return { version: 1, mode, frame: { rows, cols }, words: [], letters: {} };
  }
  function uid() {
    return Math.random().toString(36).slice(2, 10);
  }
  function buildIndex(p, ignoreId) {
    const idx = /* @__PURE__ */ new Map();
    const get = (k) => {
      let i = idx.get(k);
      if (!i) idx.set(k, i = { clueWords: [], letterWords: [] });
      return i;
    };
    for (const w of p.words) {
      if (w.id === ignoreId) continue;
      get(posKey(w.clue)).clueWords.push(w);
      for (const c of wordCells(w)) get(posKey(c)).letterWords.push(w);
    }
    return idx;
  }
  function findWord(p, id) {
    return id ? p.words.find((w) => w.id === id) : void 0;
  }
  function getLetter(p, pos) {
    return p.letters[posKey(pos)] ?? "";
  }
  function wordLetters(p, w) {
    return wordCells(w).map((c) => getLetter(p, c));
  }
  function isComplete(p, w) {
    return wordLetters(p, w).every((l) => l !== "");
  }
  function fixedIndices(p, w) {
    const idx = buildIndex(p, w.id);
    const out = /* @__PURE__ */ new Set();
    wordCells(w).forEach((c, i) => {
      const info = idx.get(posKey(c));
      if (info && info.letterWords.length > 0 && getLetter(p, c) !== "") out.add(i);
    });
    return out;
  }
  var FRAME_FIXED_MSG = "Der Rahmen ist links und oben fix \u2013 nach rechts und unten w\xE4chst er mit";
  function inFrame(p, pos) {
    return pos.r >= 0 && pos.c >= 0 && pos.r < p.frame.rows && pos.c < p.frame.cols;
  }
  function minFrame(p) {
    let rows = 1;
    let cols = 1;
    for (const c of solutionRowCells(p)) {
      rows = Math.max(rows, c.r + 1);
      cols = Math.max(cols, c.c + 1);
    }
    for (const w of p.words) {
      for (const c of [w.clue, ...wordCells(w)]) {
        rows = Math.max(rows, c.r + 1);
        cols = Math.max(cols, c.c + 1);
      }
    }
    return { rows, cols };
  }
  function growFrame(p) {
    const m = minFrame(p);
    p.frame = { rows: Math.max(p.frame.rows, m.rows), cols: Math.max(p.frame.cols, m.cols) };
  }
  function translate(p, dr, dc) {
    if (!dr && !dc) return;
    for (const w of p.words) w.clue = { r: w.clue.r + dr, c: w.clue.c + dc };
    const letters = {};
    for (const [k, v] of Object.entries(p.letters)) {
      const [r, c] = k.split(",").map(Number);
      letters[key(r + dr, c + dc)] = v;
    }
    p.letters = letters;
    if (p.blocked) {
      p.blocked = p.blocked.map((k) => {
        const [r, c] = k.split(",").map(Number);
        return key(r + dr, c + dc);
      });
    }
    if (p.solution) {
      p.solution.cells = p.solution.cells.map((c) => c ? { r: c.r + dr, c: c.c + dc } : null);
      if (p.solution.inline) p.solution.inline = { r: p.solution.inline.r + dr, c: p.solution.inline.c + dc };
    }
  }
  function checkPlacement(p, cand, opts = {}) {
    const bad = [];
    let reason;
    let otherFail = false;
    const extendIds = [];
    const fail = (msg, ...cells2) => {
      reason ?? (reason = msg);
      bad.push(...cells2);
      otherFail = true;
    };
    if (!isValidArrow(cand.start, cand.dir)) {
      return { ok: false, reason: "Diese Pfeilrichtung gibt es nicht", badCells: [] };
    }
    const idx = buildIndex(p, cand.id);
    const cells = wordCells(cand);
    const clueK = posKey(cand.clue);
    if (cand.length < 2) fail("Ein Wort braucht mindestens 2 Buchstaben", ...cells);
    const solRow = new Set(solutionRowCells(p).map(posKey));
    if (solRow.size) {
      for (const pos of [cand.clue, ...cells]) if (solRow.has(posKey(pos))) fail("Hier liegt die L\xF6sungsreihe", pos);
    }
    if (p.mode === "rect" && !opts.frameUnlocked) {
      for (const pos of [cand.clue, ...cells]) {
        if (pos.r < 0 || pos.c < 0) fail(FRAME_FIXED_MSG, pos);
      }
    }
    const ci = idx.get(clueK);
    if (ci) {
      if (ci.letterWords.length > 0) fail("Ein Fragek\xE4stchen kann nicht auf einem Buchstabenfeld liegen", cand.clue);
      if (ci.clueWords.length >= 2) fail("Dieses Fragek\xE4stchen hat schon zwei Fragen", cand.clue);
      else if (ci.clueWords.length === 1 && !isSplitPair(ci.clueWords[0].start, cand.start)) {
        fail("Geteiltes Fragek\xE4stchen: die beiden W\xF6rter m\xFCssen auf verschiedenen Seiten beginnen", cand.clue);
      }
    }
    const newCellKeys = /* @__PURE__ */ new Set();
    for (const c of cells) {
      const k = posKey(c);
      const info = idx.get(k);
      if (k === clueK || info && info.clueWords.length > 0) {
        fail("Das Wort l\xE4uft \xFCber ein Fragek\xE4stchen", c);
        continue;
      }
      if (info && info.letterWords.some((w) => w.dir === cand.dir)) {
        fail("\xDCberlappt ein Wort in derselben Richtung", c);
        continue;
      }
      if (!info || info.letterWords.length === 0) newCellKeys.add(k);
    }
    const isLetter = (k) => newCellKeys.has(k) || (idx.get(k)?.letterWords.length ?? 0) > 0;
    const st = DIR_STEP[cand.dir];
    if (cells.length > 0) {
      const first = cells[0];
      const last = cells[cells.length - 1];
      const before = { r: first.r - st.r, c: first.c - st.c };
      const after = { r: last.r + st.r, c: last.c + st.c };
      for (const n3 of [before, after]) {
        if (isLetter(posKey(n3))) fail("Das Wort w\xFCrde nahtlos an andere Buchstaben anschlie\xDFen", n3);
      }
    }
    for (const w of p.words) {
      if (w.id === cand.id) continue;
      const wc = wordCells(w);
      const s = DIR_STEP[w.dir];
      const b = { r: wc[0].r - s.r, c: wc[0].c - s.c };
      const a = { r: wc[wc.length - 1].r + s.r, c: wc[wc.length - 1].c + s.c };
      if (newCellKeys.has(posKey(b))) fail("Ein bestehendes Wort w\xFCrde dadurch verl\xE4ngert", b);
      if (newCellKeys.has(posKey(a))) {
        reason ?? (reason = `\u201E${wordLetters(p, w).map((l) => l || "\xB7").join("")}\u201C w\xFCrde dadurch verl\xE4ngert`);
        bad.push(a);
        extendIds.push(w.id);
      }
    }
    return { ok: bad.length === 0 && !reason, reason, badCells: bad, extendIds, otherFail };
  }
  function placeWithMerge(p, cand, opts = {}) {
    let q = structuredClone(p);
    const selfIdx = cand.id ? q.words.findIndex((w) => w.id === cand.id) : -1;
    const self = selfIdx >= 0 ? q.words.splice(selfIdx, 1)[0] : void 0;
    const done = () => {
      if (self) q.words.splice(selfIdx, 0, self);
      return q;
    };
    const extended = [];
    const candKeys = new Set(wordCells(cand).map(posKey));
    for (let round = 0; round < 6; round++) {
      const r = checkPlacement(q, cand, opts);
      if (r.ok) return { ok: true, badCells: [], puzzle: done(), extended };
      if (r.otherFail || !r.extendIds?.length) return { ok: false, reason: r.reason, badCells: r.badCells, puzzle: p, extended: [] };
      const idx = buildIndex(q);
      const isLetter = (k) => candKeys.has(k) || (idx.get(k)?.letterWords.length ?? 0) > 0;
      for (const id of r.extendIds) {
        const w = q.words.find((x) => x.id === id);
        const st = DIR_STEP[w.dir];
        const last = wordCells(w)[w.length - 1];
        let add = 0;
        while (isLetter(key(last.r + st.r * (add + 1), last.c + st.c * (add + 1)))) add++;
        const ext = { ...w, length: w.length + add };
        const chk = checkPlacement(q, ext, opts);
        if (!chk.ok) {
          return { ok: false, reason: chk.reason ?? r.reason, badCells: r.badCells, puzzle: p, extended: [] };
        }
        const prev = extended.find((e) => e.id === id);
        if (prev) prev.to = ext.length;
        else extended.push({ id, from: w.length, to: ext.length });
        w.length = ext.length;
      }
    }
    return { ok: false, reason: "Nicht m\xF6glich", badCells: [], puzzle: p, extended: [] };
  }
  function pruneLetters(p) {
    const covered = /* @__PURE__ */ new Set();
    for (const w of p.words) for (const c of wordCells(w)) covered.add(posKey(c));
    for (const k of Object.keys(p.letters)) {
      if (!covered.has(k) || !p.letters[k]) delete p.letters[k];
    }
    if (p.solution) p.solution.cells = p.solution.cells.map((c) => c && covered.has(posKey(c)) ? c : null);
  }
  function solutionLength(s) {
    return s?.target?.length ?? 0;
  }
  function solutionRowCells(p) {
    const s = p.solution;
    if (!s || s.display !== "inline" || !s.inline) return [];
    const n3 = solutionLength(s);
    return Array.from({ length: n3 + 1 }, (_, i) => ({ r: s.inline.r, c: s.inline.c + i }));
  }
  function solutionLetters(p) {
    const s = p.solution;
    if (!s) return [];
    return Array.from({ length: solutionLength(s) }, (_, i) => {
      const c = s.cells[i];
      return c ? getLetter(p, c) : "";
    });
  }
  function removeWord(p, id) {
    p.words = p.words.filter((w) => w.id !== id);
    pruneLetters(p);
  }
  function setLetter(p, pos, ch) {
    const k = posKey(pos);
    if (ch) p.letters[k] = ch;
    else delete p.letters[k];
  }
  function isSplitPair(a, b) {
    return a !== b;
  }
  var SIDE_RANK = { above: 0, right: 1, left: 2, below: 3 };
  var halfOrder = (w) => SIDE_RANK[w.start];
  function sortedWords(p) {
    return [...p.words].sort(
      (a, b) => a.clue.r - b.clue.r || a.clue.c - b.clue.c || halfOrder(a) - halfOrder(b)
    );
  }
  function wordsAtClue(p, pos) {
    return p.words.filter((w) => w.clue.r === pos.r && w.clue.c === pos.c).sort((a, b) => halfOrder(a) - halfOrder(b));
  }
  function normalizeInput(s) {
    return s.toUpperCase().replace(/Ä/g, "AE").replace(/Ö/g, "OE").replace(/Ü/g, "UE").replace(/ß|ẞ/g, "SS").replace(/[^A-Z]/g, "");
  }
  function wordBounds(p) {
    if (!p.words.length) return null;
    const b = { minR: Infinity, minC: Infinity, maxR: -Infinity, maxC: -Infinity };
    for (const w of p.words) {
      for (const c of [w.clue, ...wordCells(w)]) {
        b.minR = Math.min(b.minR, c.r);
        b.maxR = Math.max(b.maxR, c.r);
        b.minC = Math.min(b.minC, c.c);
        b.maxC = Math.max(b.maxC, c.c);
      }
    }
    return b;
  }
  function contentBounds(p) {
    const b = { minR: 0, minC: 0, maxR: p.frame.rows - 1, maxC: p.frame.cols - 1 };
    const blocked = (p.blocked ?? []).map((k) => {
      const [r, c] = k.split(",").map(Number);
      return { r, c };
    });
    for (const c of [...p.words.flatMap((w) => [w.clue, ...wordCells(w)]), ...blocked]) {
      b.minR = Math.min(b.minR, c.r);
      b.maxR = Math.max(b.maxR, c.r);
      b.minC = Math.min(b.minC, c.c);
      b.maxC = Math.max(b.maxC, c.c);
    }
    return b;
  }
  function isPuzzle(x) {
    const p = x;
    if (p && typeof p === "object" && !("mode" in p)) p.mode = "free";
    if (p && typeof p === "object" && p.solution) migrateSolution(p);
    return !!p && p.version === 1 && (p.mode === "free" || p.mode === "rect") && typeof p.frame?.rows === "number" && typeof p.frame?.cols === "number" && Array.isArray(p.words) && typeof p.letters === "object" && p.words.every((w) => typeof w.id === "string" && isValidArrow(w.start, w.dir) && typeof w.length === "number");
  }
  function migrateSolution(p) {
    const s = p.solution;
    const cells = Array.isArray(s.cells) ? s.cells : [];
    let t = typeof s.target === "string" ? s.target : "";
    if (cells.length > t.length) {
      t += cells.slice(t.length).map((c) => c ? p.letters?.[posKey(c)] || "?" : "?").join("");
    }
    s.target = t;
    s.cells = Array.from({ length: t.length }, (_, i) => cells[i] ?? null);
  }

  // src/core/history.ts
  var History = class {
    constructor(limit = 300) {
      this.limit = limit;
      this.past = [];
      this.future = [];
    }
    /** Vor jeder Änderung aufrufen. */
    record(p) {
      this.past.push(JSON.stringify(p));
      if (this.past.length > this.limit) this.past.shift();
      this.future = [];
    }
    undo(current) {
      const prev = this.past.pop();
      if (prev === void 0) return null;
      this.future.push(JSON.stringify(current));
      return JSON.parse(prev);
    }
    redo(current) {
      const next = this.future.pop();
      if (next === void 0) return null;
      this.past.push(JSON.stringify(current));
      return JSON.parse(next);
    }
    /** Letzten Schnappschuss zurückholen, ohne ihn wiederholbar zu machen (Verwerfen). */
    drop() {
      const prev = this.past.pop();
      return prev === void 0 ? null : JSON.parse(prev);
    }
    clear() {
      this.past = [];
      this.future = [];
    }
    get canUndo() {
      return this.past.length > 0;
    }
    get canRedo() {
      return this.future.length > 0;
    }
  };

  // src/core/solution.ts
  function realignCells(oldWord, newWord, cells) {
    const a = oldWord;
    const b = newWord;
    const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i2 = a.length - 1; i2 >= 0; i2--) {
      for (let j2 = b.length - 1; j2 >= 0; j2--) {
        L[i2][j2] = a[i2] === b[j2] ? L[i2 + 1][j2 + 1] + 1 : Math.max(L[i2 + 1][j2], L[i2][j2 + 1]);
      }
    }
    const out = new Array(b.length).fill(null);
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        out[j] = cells[i] ?? null;
        i++;
        j++;
      } else if (L[i + 1][j] >= L[i][j + 1]) i++;
      else j++;
    }
    return out;
  }
  function candidatesFor(p, letter, except = -1) {
    const s = p.solution;
    const used = new Set((s?.cells ?? []).filter((c, i) => c && i !== except).map((c) => posKey(c)));
    const out = [];
    for (const [k, l] of Object.entries(p.letters)) {
      if (l !== letter || used.has(k)) continue;
      const [r, c] = k.split(",").map(Number);
      out.push({ r, c });
    }
    return out.sort((x, y) => x.r - y.r || x.c - y.c);
  }
  function solutionStatus(p) {
    const s = p.solution;
    if (!s) return [];
    return [...s.target].map((letter, index) => {
      const cell = s.cells[index] ?? null;
      const candidates = candidatesFor(p, letter, index);
      let state;
      if (cell) {
        const l = getLetter(p, cell);
        state = !l ? "empty" : l === letter ? "ok" : "mismatch";
      } else state = candidates.length ? "open" : "missing";
      return { index, letter, cell, state, candidates };
    });
  }
  function autoAssign(s, p) {
    let n3 = 0;
    s.target.split("").forEach((letter, i) => {
      if (s.cells[i]) return;
      const cands = candidatesFor(p, letter, i);
      if (!cands.length) return;
      const chosen = s.cells.filter(Boolean);
      const dist = (c) => chosen.length ? Math.min(...chosen.map((x) => Math.abs(x.r - c.r) + Math.abs(x.c - c.c))) : 0;
      let best = cands[0];
      for (const c of cands) if (dist(c) > dist(best)) best = c;
      s.cells[i] = best;
      n3++;
    });
    return n3;
  }

  // src/core/fill.ts
  var DEFAULT_FILL = { style: "hatch", auto: "none" };
  var fillOf = (p) => p.fill ?? DEFAULT_FILL;
  function occupiedKeys(p) {
    const s = /* @__PURE__ */ new Set();
    for (const [k, info] of buildIndex(p)) if (info.clueWords.length || info.letterWords.length) s.add(k);
    for (const c of solutionRowCells(p)) s.add(key(c.r, c.c));
    return s;
  }
  function puzzleArea(p) {
    if (p.mode === "rect") return { minR: 0, minC: 0, maxR: p.frame.rows - 1, maxC: p.frame.cols - 1 };
    const b = wordBounds(p);
    const cells = [...solutionRowCells(p), ...(p.blocked ?? []).map(toPos)];
    if (!b && !cells.length) return null;
    const a = b ? { ...b } : { minR: cells[0].r, minC: cells[0].c, maxR: cells[0].r, maxC: cells[0].c };
    for (const c of cells) {
      a.minR = Math.min(a.minR, c.r);
      a.minC = Math.min(a.minC, c.c);
      a.maxR = Math.max(a.maxR, c.r);
      a.maxC = Math.max(a.maxC, c.c);
    }
    return a;
  }
  var toPos = (k) => {
    const [r, c] = k.split(",").map(Number);
    return { r, c };
  };
  function explicitBlocked(p) {
    const occ = occupiedKeys(p);
    const a = p.mode === "rect" ? puzzleArea(p) : null;
    return new Set(
      (p.blocked ?? []).filter((k) => {
        const { r, c } = toPos(k);
        return !occ.has(k) && (!a || r >= a.minR && r <= a.maxR && c >= a.minC && c <= a.maxC);
      })
    );
  }
  function autoFilled(p, mode = fillOf(p).auto) {
    const out = /* @__PURE__ */ new Set();
    const a = puzzleArea(p);
    if (mode === "none" || !a) return out;
    const occ = occupiedKeys(p);
    const blocked = new Set(p.blocked ?? []);
    const empty = (r, c) => !occ.has(key(r, c)) && !blocked.has(key(r, c));
    if (mode === "all" || p.mode === "rect") {
      for (let r = a.minR; r <= a.maxR; r++) for (let c = a.minC; c <= a.maxC; c++) if (empty(r, c)) out.add(key(r, c));
      return out;
    }
    const inside = (r, c) => r >= a.minR - 1 && r <= a.maxR + 1 && c >= a.minC - 1 && c <= a.maxC + 1;
    const seen = /* @__PURE__ */ new Set();
    const stack = [];
    for (let r = a.minR - 1; r <= a.maxR + 1; r++) {
      stack.push({ r, c: a.minC - 1 }, { r, c: a.maxC + 1 });
    }
    for (let c = a.minC; c <= a.maxC; c++) stack.push({ r: a.minR - 1, c }, { r: a.maxR + 1, c });
    while (stack.length) {
      const { r, c } = stack.pop();
      const k = key(r, c);
      if (seen.has(k) || !inside(r, c) || !empty(r, c)) continue;
      seen.add(k);
      stack.push({ r: r + 1, c }, { r: r - 1, c }, { r, c: c + 1 }, { r, c: c - 1 });
    }
    for (let r = a.minR; r <= a.maxR; r++) {
      for (let c = a.minC; c <= a.maxC; c++) if (empty(r, c) && !seen.has(key(r, c))) out.add(key(r, c));
    }
    return out;
  }
  function filledCells(p) {
    return [...explicitBlocked(p), ...autoFilled(p)].map(toPos);
  }
  function pruneBlocked(p) {
    if (!p.blocked) return;
    const occ = occupiedKeys(p);
    p.blocked = p.blocked.filter((k) => !occ.has(k));
    if (!p.blocked.length) delete p.blocked;
  }
  function toggleBlocked(p, pos) {
    const k = key(pos.r, pos.c);
    const list = p.blocked ?? [];
    const on = !list.includes(k);
    p.blocked = on ? [...list, k] : list.filter((x) => x !== k);
    if (!p.blocked.length) delete p.blocked;
    return on;
  }
  function darkEdges(p) {
    const dark = /* @__PURE__ */ new Set();
    for (const w of p.words) dark.add(key(w.clue.r, w.clue.c));
    if (fillOf(p).style === "black") for (const f of filledCells(p)) dark.add(key(f.r, f.c));
    const out = [];
    for (const k of dark) {
      const { r, c } = toPos(k);
      if (dark.has(key(r, c + 1))) out.push({ r, c, side: "right" });
      if (dark.has(key(r + 1, c))) out.push({ r, c, side: "below" });
    }
    return out;
  }

  // src/core/analysis.ts
  function openRuns(p) {
    const idx = buildIndex(p);
    const isLetter = (r, c) => (idx.get(key(r, c))?.letterWords.length ?? 0) > 0;
    const out = [];
    for (const [k, info] of idx) {
      if (!info.letterWords.length) continue;
      const [r, c] = k.split(",").map(Number);
      for (const dir of ["across", "down"]) {
        const [dr, dc] = dir === "across" ? [0, 1] : [1, 0];
        if (isLetter(r - dr, c - dc)) continue;
        const cells = [];
        for (let i = 0; isLetter(r + dr * i, c + dc * i); i++) cells.push({ r: r + dr * i, c: c + dc * i });
        if (cells.length < 2) continue;
        const covered = idx.get(posKey(cells[0])).letterWords.some((w) => w.dir === dir);
        if (!covered) out.push({ dir, cells });
      }
    }
    return out;
  }
  function clueOptions(p, run) {
    const { r, c } = run.cells[0];
    const length = run.cells.length;
    const opts = run.dir === "across" ? [
      { clue: { r, c: c - 1 }, start: "right", dir: "across", length },
      { clue: { r: r - 1, c }, start: "below", dir: "across", length },
      { clue: { r: r + 1, c }, start: "above", dir: "across", length }
    ] : [
      { clue: { r: r - 1, c }, start: "below", dir: "down", length },
      { clue: { r, c: c - 1 }, start: "right", dir: "down", length },
      { clue: { r, c: c + 1 }, start: "left", dir: "down", length }
    ];
    return opts.filter((o) => checkPlacement(p, o).ok);
  }
  function frameStats(p) {
    const idx = buildIndex(p);
    const solRow = /* @__PURE__ */ new Set([...solutionRowCells(p).map(posKey), ...p.blocked ?? []]);
    const holes = [];
    let filled = 0;
    let letters = 0;
    let checked = 0;
    for (let r = 0; r < p.frame.rows; r++) {
      for (let c = 0; c < p.frame.cols; c++) {
        const info = idx.get(key(r, c));
        const isClue = !!info?.clueWords.length;
        const n3 = info?.letterWords.length ?? 0;
        if (isClue || n3 || solRow.has(key(r, c))) filled++;
        else holes.push({ r, c });
        if (n3) letters++;
        if (n3 >= 2) checked++;
      }
    }
    return { total: p.frame.rows * p.frame.cols, filled, letters, checked, holes };
  }
  function isClosed(p, run) {
    const idx = buildIndex(p);
    const [dr, dc] = run.dir === "across" ? [0, 1] : [1, 0];
    const first = run.cells[0];
    const last = run.cells[run.cells.length - 1];
    const blocked = new Set(p.blocked ?? []);
    const free = (pos) => {
      if (p.mode === "rect" && !inFrame(p, pos)) return false;
      if (blocked.has(posKey(pos))) return false;
      const info = idx.get(posKey(pos));
      return !info || info.clueWords.length === 0 && info.letterWords.length === 0;
    };
    return !free({ r: first.r - dr, c: first.c - dc }) && !free({ r: last.r + dr, c: last.c + dc });
  }
  function extendRunShape(run, t) {
    const first = run.cells[0];
    const last = run.cells[run.cells.length - 1];
    if (run.dir === "down") {
      if (t.c === first.c && t.r < first.r) return { clue: t, start: "below", dir: "down", length: last.r - t.r };
      if (t.c === first.c - 1 && t.r <= first.r) return { clue: t, start: "right", dir: "down", length: last.r - t.r + 1 };
      if (t.c === first.c + 1 && t.r <= first.r) return { clue: t, start: "left", dir: "down", length: last.r - t.r + 1 };
    } else {
      if (t.r === first.r && t.c < first.c) return { clue: t, start: "right", dir: "across", length: last.c - t.c };
      if (t.r === first.r - 1 && t.c <= first.c) return { clue: t, start: "below", dir: "across", length: last.c - t.c + 1 };
      if (t.r === first.r + 1 && t.c <= first.c) return { clue: t, start: "above", dir: "across", length: last.c - t.c + 1 };
    }
    return null;
  }
  function forcedClueCells(p) {
    if (p.mode !== "rect") return [];
    const idx = buildIndex(p);
    const isLetter = (r, c) => (idx.get(key(r, c))?.letterWords.length ?? 0) > 0;
    const out = [];
    const solRow = /* @__PURE__ */ new Set([...solutionRowCells(p).map(posKey), ...p.blocked ?? []]);
    for (let r = 0; r < p.frame.rows; r++) {
      for (let c = 0; c < p.frame.cols; c++) {
        const info = idx.get(key(r, c));
        if (info && (info.clueWords.length || info.letterWords.length)) continue;
        if (solRow.has(key(r, c))) continue;
        const f = forcedAt(p, idx, isLetter, { r, c });
        if (f) out.push({ r, c, hard: f === "hard" });
      }
    }
    return out;
  }
  function forcedAt(p, idx, isLetter, x) {
    let result = null;
    for (const dir of ["across", "down"]) {
      const [dr, dc] = dir === "across" ? [0, 1] : [1, 0];
      const cells = [];
      let r = x.r - dr;
      let c = x.c - dc;
      while (isLetter(r, c)) {
        cells.unshift({ r, c });
        r -= dr;
        c -= dc;
      }
      cells.push(x);
      r = x.r + dr;
      c = x.c + dc;
      while (isLetter(r, c)) {
        cells.push({ r, c });
        r += dr;
        c += dc;
      }
      if (cells.length < 2) continue;
      const words = /* @__PURE__ */ new Set();
      for (const cell of cells) for (const w of idx.get(posKey(cell))?.letterWords ?? []) if (w.dir === dir) words.add(w);
      if (words.size) {
        for (const w of words) {
          const wc = wordCells(w);
          const atEnd = wc[wc.length - 1].r + dr === x.r && wc[wc.length - 1].c + dc === x.c;
          if (!atEnd || words.size > 1) return "hard";
          if (isComplete(p, w)) result = "soft";
        }
        continue;
      }
      const opts = clueOptions(p, { dir, cells }).filter((o) => inFrame(p, o.clue));
      if (!opts.length) return "hard";
    }
    return result;
  }

  // src/core/group.ts
  function collectLetters(p, words) {
    const out = {};
    for (const w of words) for (const c of wordCells(w)) {
      const l = p.letters[posKey(c)];
      if (l) out[posKey(c)] = l;
    }
    return out;
  }
  function without(p, ids) {
    const q = structuredClone(p);
    q.words = q.words.filter((w) => !ids.has(w.id));
    pruneLetters(q);
    return q;
  }
  function placeGroup(base, words, letters, dr, dc, opts = {}) {
    const q = structuredClone(base);
    const bad = [];
    const conflicts = [];
    let reason;
    for (const w of words) {
      const moved = { ...w, clue: { r: w.clue.r + dr, c: w.clue.c + dc } };
      const r = checkPlacement(q, moved, opts);
      if (!r.ok) {
        reason ?? (reason = r.reason);
        bad.push(...r.badCells);
      }
      q.words.push(moved);
    }
    for (const [k, l] of Object.entries(letters)) {
      const [r, c] = k.split(",").map(Number);
      const nk = key(r + dr, c + dc);
      const ex = q.letters[nk];
      if (ex && ex !== l) conflicts.push({ pos: { r: r + dr, c: c + dc }, existing: ex, incoming: l });
      else q.letters[nk] = l;
    }
    if (conflicts.length) reason ?? (reason = "Andere Buchstaben im Weg (bernsteinfarben markiert)");
    return { ok: !bad.length && !conflicts.length, reason, puzzle: q, bad, conflicts, ids: words.map((w) => w.id) };
  }
  function makeClip(p, words) {
    if (!words.length) return null;
    let minR = Infinity;
    let minC = Infinity;
    for (const w of words) for (const c of [w.clue, ...wordCells(w)]) {
      minR = Math.min(minR, c.r);
      minC = Math.min(minC, c.c);
    }
    const letters = {};
    for (const [k, l] of Object.entries(collectLetters(p, words))) {
      const [r, c] = k.split(",").map(Number);
      letters[key(r - minR, c - minC)] = l;
    }
    return {
      kind: "kwr-clip",
      words: words.map((w) => ({ ...w, clue: { r: w.clue.r - minR, c: w.clue.c - minC } })),
      letters
    };
  }
  function isClip(x) {
    const c = x;
    return !!c && c.kind === "kwr-clip" && Array.isArray(c.words) && typeof c.letters === "object";
  }

  // src/core/textfit.ts
  var DEFAULT_FIT = { maxSize: 9, minSize: 5.5, step: 0.25, lineHeight: 1.08 };
  var hyphenate = null;
  function setHyphenator(fn) {
    hyphenate = fn;
  }
  function segments(word, useAuto = true) {
    const out = [];
    let cur = "";
    const auto = useAuto && !word.includes("|") && hyphenate;
    const pushAuto = (piece, endsWithHyphen) => {
      const letters = endsWithHyphen ? piece.slice(0, -1) : piece;
      const m = /^([^A-Za-zÄÖÜäöüß]*)([A-Za-zÄÖÜäöüß]+)([^A-Za-zÄÖÜäöüß]*)$/.exec(letters);
      if (!auto || !m || m[2].length < 5) {
        out.push({ text: piece, soft: false });
        return;
      }
      const syl = hyphenate(m[2]);
      syl.forEach((s, i) => {
        const first = i === 0 ? m[1] : "";
        const last = i === syl.length - 1;
        out.push({ text: first + s + (last ? m[3] + (endsWithHyphen ? "-" : "") : ""), soft: !last });
      });
    };
    for (const ch of word) {
      if (ch === "|") {
        if (cur) out.push({ text: cur, soft: true });
        cur = "";
      } else if (ch === "-") {
        if (auto) pushAuto(cur + "-", true);
        else out.push({ text: cur + "-", soft: false });
        cur = "";
      } else cur += ch;
    }
    if (cur) {
      if (auto) pushAuto(cur, false);
      else out.push({ text: cur, soft: false });
    }
    if (out.length) out[out.length - 1] = { ...out[out.length - 1], soft: false };
    return out;
  }
  var join = (segs) => segs.map((s) => s.text).join("");
  function plainText(raw) {
    return raw.replace(/\|/g, "");
  }
  function layout(raw, width, size, measure2, useAuto = true) {
    const lines = [];
    let forced = false;
    const fits = (t) => measure2(t, size) <= width + 0.01;
    for (const para of raw.split("\n")) {
      const words = para.split(/\s+/).filter(Boolean);
      let line = "";
      for (const word of words) {
        let segs = segments(word, useAuto);
        const whole = join(segs);
        const candidate = line ? `${line} ${whole}` : whole;
        if (fits(candidate)) {
          line = candidate;
          continue;
        }
        if (line) {
          let placed = false;
          for (let k = segs.length - 1; k >= 1; k--) {
            const head = join(segs.slice(0, k)) + (segs[k - 1].soft ? "-" : "");
            if (fits(`${line} ${head}`)) {
              lines.push(`${line} ${head}`);
              segs = segs.slice(k);
              placed = true;
              break;
            }
          }
          if (!placed) lines.push(line);
          line = "";
        }
        while (segs.length) {
          const rest = join(segs);
          if (fits(rest)) {
            line = rest;
            segs = [];
            break;
          }
          let k = segs.length - 1;
          for (; k >= 1; k--) {
            const head = join(segs.slice(0, k)) + (segs[k - 1].soft ? "-" : "");
            if (fits(head)) break;
          }
          if (k >= 1) {
            lines.push(join(segs.slice(0, k)) + (segs[k - 1].soft ? "-" : ""));
            segs = segs.slice(k);
          } else {
            forced = true;
            const chars = [...rest];
            if (chars.length <= 1) {
              lines.push(rest);
              segs = [];
              break;
            }
            let n3 = chars.length - 1;
            while (n3 > 1 && !fits(chars.slice(0, n3).join("") + "-")) n3--;
            lines.push(chars.slice(0, n3).join("") + "-");
            segs = [{ text: chars.slice(n3).join(""), soft: false }];
          }
        }
      }
      lines.push(line);
    }
    while (lines.length && lines[lines.length - 1] === "") lines.pop();
    return { lines, forced };
  }
  var SHRINK_BEFORE_HYPHEN = 0.8;
  function fitText(raw, width, height, measure2, opts = DEFAULT_FIT) {
    if (!raw.trim()) return { lines: [], size: opts.maxSize, overflow: false };
    const fits = (lines2, size2) => lines2.length * size2 * opts.lineHeight <= height + 0.01;
    const floor = Math.max(opts.minSize, opts.maxSize * SHRINK_BEFORE_HYPHEN);
    for (let size2 = opts.maxSize; size2 >= floor - 1e-9; size2 -= opts.step) {
      const { lines: lines2, forced } = layout(raw, width, size2, measure2, false);
      if (!forced && fits(lines2, size2)) return { lines: lines2, size: size2, overflow: false };
    }
    for (let size2 = opts.maxSize; size2 >= opts.minSize - 1e-9; size2 -= opts.step) {
      const { lines: lines2, forced } = layout(raw, width, size2, measure2);
      if (!forced && fits(lines2, size2)) return { lines: lines2, size: size2, overflow: false };
    }
    const size = opts.minSize;
    const { lines } = layout(raw, width, size, measure2);
    return { lines, size, overflow: !fits(lines, size) };
  }

  // src/core/hyphen.ts
  var Patterns = class {
    constructor(raw) {
      this.map = /* @__PURE__ */ new Map();
      this.maxLen = 0;
      for (const pat of raw.split(" ")) {
        if (!pat) continue;
        const letters = pat.replace(/[0-9]/g, "");
        const digits = new Array(letters.length + 1).fill(0);
        let i = 0;
        for (const ch of pat) {
          if (ch >= "0" && ch <= "9") digits[i] = +ch;
          else i++;
        }
        this.map.set(letters, digits);
        this.maxLen = Math.max(this.maxLen, letters.length);
      }
    }
    /** Muster, das genau dieses Wort beschreibt (für die Wortfugen-Liste). */
    exact(word) {
      return this.map.get(word);
    }
    /** Trennwerte zwischen den Buchstaben (Index i = vor Buchstabe i). */
    values(word) {
      const w = `.${word}.`;
      const v = new Array(w.length + 1).fill(0);
      for (let i = 0; i < w.length; i++) {
        for (let j = i + 1; j <= Math.min(w.length, i + this.maxLen); j++) {
          const d = this.map.get(w.slice(i, j));
          if (d) for (let k = 0; k < d.length; k++) v[i + k] = Math.max(v[i + k], d[k]);
        }
      }
      return v.slice(1, word.length + 2);
    }
  };
  var Hyphenator = class {
    constructor(data, minLeft = 2, minRight = 2) {
      this.minLeft = minLeft;
      this.minRight = minRight;
      this.cache = /* @__PURE__ */ new Map();
      this.compound = new Patterns(data.compound);
      this.syllable = new Patterns(data.syllable);
    }
    /** Wort in Silben zerlegen, z. B. „Sanitäreinrichtung“ → [Sa, ni, tär, ein, rich, tung]. */
    split(word) {
      let r = this.cache.get(word);
      if (r) return r;
      const lower = word.toLowerCase();
      const parts = [];
      const exact = this.compound.exact(lower);
      const cv = exact ?? this.compound.values(lower);
      const minPart = exact ? 2 : 4;
      let start = 0;
      for (let k = minPart; k <= lower.length - minPart; k++) {
        if ((cv[k] ?? 0) % 2 === 1 && k - start >= minPart) {
          parts.push([start, k]);
          start = k;
        }
      }
      parts.push([start, lower.length]);
      const cuts = /* @__PURE__ */ new Set();
      for (const [a, b] of parts) {
        if (a > 0) cuts.add(a);
        const sub = lower.slice(a, b);
        const sv = this.syllable.values(sub);
        for (let k = this.minLeft; k <= sub.length - this.minRight; k++) if (sv[k] % 2 === 1) cuts.add(a + k);
      }
      const sorted = [...cuts].filter((k) => k >= this.minLeft && k <= word.length - this.minRight).sort((x, y) => x - y);
      r = [];
      let p = 0;
      for (const k of sorted) {
        r.push(word.slice(p, k));
        p = k;
      }
      r.push(word.slice(p));
      if (this.cache.size > 2e4) this.cache.clear();
      this.cache.set(word, r);
      return r;
    }
  };

  // src/ui/layout.ts
  var CELL = 40;
  var CLUE_FONT = "'Arial Narrow', 'Roboto Condensed', 'Liberation Sans Narrow', 'Helvetica Neue', Arial, sans-serif";
  var CLUE_WEIGHT = 700;
  var LETTER_FONT = "'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
  function clueTextBox(split, half) {
    if (!split) return { x: 2.5, y: 2.5, w: CELL - 5, h: CELL - 5 };
    return { x: 2.5, y: half === 0 ? 1.5 : CELL / 2 + 1.5, w: CELL - 5, h: CELL / 2 - 3 };
  }
  var ctx = document.createElement("canvas").getContext("2d");
  var measureCache = /* @__PURE__ */ new Map();
  function measure(text, size) {
    const k = `${size}|${text}`;
    let v = measureCache.get(k);
    if (v === void 0) {
      ctx.font = `${CLUE_WEIGHT} ${size}px ${CLUE_FONT}`;
      ctx.fontStretch = "condensed";
      v = ctx.measureText(text).width;
      if (measureCache.size > 2e4) measureCache.clear();
      measureCache.set(k, v);
    }
    return v;
  }
  var fitCache = /* @__PURE__ */ new Map();
  function clueFitOptions(split) {
    return {
      maxSize: split ? 7.5 : 9,
      // geteilte Kästchen etwas kleiner
      minSize: split ? 6 : 6.5,
      // kleiner wäre im Druck kaum lesbar
      step: 0.25,
      lineHeight: 1.08
    };
  }
  function fitClueWith(text, split, m) {
    const b = clueTextBox(split, 0);
    return fitText(text, b.w, b.h, m, clueFitOptions(split));
  }
  function fitClue(text, split) {
    const k = `${split ? 1 : 0}|${text}`;
    let r = fitCache.get(k);
    if (!r) {
      r = fitClueWith(text, split, measure);
      if (fitCache.size > 5e3) fitCache.clear();
      fitCache.set(k, r);
    }
    return r;
  }
  function isSplit(p, w) {
    return wordsAtClue(p, w.clue).length > 1;
  }
  var ISSUE_LABEL = {
    noClue: "Frage fehlt",
    incomplete: "unvollst\xE4ndig",
    overflow: "Frage zu lang",
    short: "zu kurz"
  };
  function wordIssues(p, w) {
    const out = [];
    if (!w.text.trim()) out.push("noClue");
    else if (fitClue(w.text, isSplit(p, w)).overflow) out.push("overflow");
    if (w.length < 2) out.push("short");
    if (!isComplete(p, w)) out.push("incomplete");
    return out;
  }
  var SOL = {
    // Kreis um den Buchstaben (Feld = 40 Einheiten)
    cx: 20,
    cy: 20,
    r: 17.5,
    stroke: 1.4,
    // Nummer ganz rechts unten; ihr Rand in Hintergrundfarbe überdeckt den Kreis
    numRight: 37.8,
    // rechte Kante der Zahl
    numY: 37.8,
    // Grundlinie der Zahl
    numSize: 11.5,
    numPad: 1.8,
    // freier Rand um die Zahl (Rechteck in Hintergrundfarbe, unterbricht den Kreis gleichmäßig)
    numEdge: 1,
    // Abstand der Fläche zum Feldrand (damit die Rahmenlinie frei bleibt)
    numDigitW: 0.556,
    // Ziffernbreite (× Schriftgröße), für die Fläche hinter mehrstelligen Zahlen
    numCapH: 0.72,
    // Ziffernhöhe (× Schriftgröße)
    /** Abstand Rätsel → Lösungszeile darunter */
    belowGap: 10,
    /** Nummer in den Kästchen der Lösungszeile (links oben) */
    boxNumX: 3.5,
    boxNumY: 11,
    boxNumSize: 10.5,
    /** Breite der Beschriftung vor der Lösungszeile unter dem Rätsel */
    labelWidth: 120
  };
  function solNumBox(n3) {
    const pad = SOL.numPad;
    const x1 = Math.min(SOL.numRight + pad, CELL - SOL.numEdge);
    const y1 = Math.min(SOL.numY + pad, CELL - SOL.numEdge);
    const x0 = SOL.numRight - String(n3).length * SOL.numDigitW * SOL.numSize - pad;
    const y0 = SOL.numY - SOL.numCapH * SOL.numSize - pad;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  var SOL_COLORS = [
    { name: "keine", value: null },
    { name: "Orange", value: "#f0a04b" },
    { name: "Gelb", value: "#f6d55c" },
    { name: "Hellblau", value: "#9fd3f0" },
    { name: "Gr\xFCn", value: "#a8d98a" },
    { name: "Grau", value: "#c9ced6" }
  ];
  function solRowBox(row) {
    const xs = row.boxes.map((b) => b.x);
    const x0 = Math.min(...xs, row.label ? row.label.x : Infinity);
    const y0 = row.boxes[0].y;
    return { x0, y0, x1: Math.max(...xs) + CELL, y1: y0 + CELL };
  }
  function solutionRowLayout(p, right, bottom) {
    const s = p.solution;
    if (!s || s.display === "none") return null;
    const n3 = solutionLength(s);
    if (!n3) return null;
    const letters = solutionLetters(p);
    const target = s.target ?? "";
    const mk = (x, y, i) => ({
      x,
      y,
      n: i + 1,
      letter: letters[i] ?? "",
      hint: !letters[i] && target[i] ? target[i] : ""
    });
    if (s.display === "inline") {
      if (!s.inline) return null;
      const x02 = s.inline.c * CELL;
      const y02 = s.inline.r * CELL;
      return {
        label: { x: x02, y: y02, w: CELL, h: CELL, text: s.label, inline: true },
        boxes: Array.from({ length: n3 }, (_, i) => mk(x02 + (i + 1) * CELL, y02, i))
      };
    }
    const lw = s.label.trim() ? SOL.labelWidth : 0;
    const off = s.offset ?? { x: 0, y: 0 };
    const y0 = bottom + SOL.belowGap + off.y;
    const x0 = right - n3 * CELL + off.x;
    return {
      label: lw ? { x: x0 - lw, y: y0, w: lw, h: CELL, text: s.label, inline: false } : null,
      boxes: Array.from({ length: n3 }, (_, i) => mk(x0 + i * CELL, y0, i))
    };
  }
  function loadHyphenation(onReady) {
    const w = window;
    const init = () => {
      if (!w.KWR_HYPHEN) return;
      const h = new Hyphenator(w.KWR_HYPHEN);
      setHyphenator((word) => h.split(word));
      fitCache.clear();
      onReady();
    };
    if (w.KWR_HYPHEN) return init();
    const s = document.createElement("script");
    s.src = "data/trennung.js";
    s.onload = init;
    document.head.appendChild(s);
  }

  // src/ui/render.ts
  var COLOR = {
    ink: "#16181d",
    gridLine: "#d5d9e0",
    frame: "#3a3f4b",
    letter: "#16181d",
    clueBg: "#16181d",
    clueText: "#ffffff",
    accent: "#2f6bff",
    accentSoft: "rgba(47,107,255,0.10)",
    accentCursor: "rgba(47,107,255,0.26)",
    fixed: "rgba(22,24,29,0.07)",
    warn: "#e0a100",
    warnSoft: "rgba(224,161,0,0.18)",
    blockBlack: "#16181d",
    // Sperrfeld schwarz
    blockGray: "#c7cbd2",
    // Sperrfeld grau
    hatch: "#16181d"
    // Schraffur-Linien
  };
  var DARK_GAP = 1.4;
  var HATCH_STEP = 8;
  var LETTER_SIZE = 22;
  var LETTER_BASELINE = LETTER_SIZE * 0.36;
  var PAD = 6;
  var LOCK_POS = { x: -15, y: -15 };
  var esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  var rect = (r, c, attrs) => `<rect x="${c * CELL}" y="${r * CELL}" width="${CELL}" height="${CELL}" ${attrs}/>`;
  function renderWorld(inp) {
    const { p } = inp;
    const out = [];
    const idx = buildIndex(p);
    const b = contentBounds(p);
    const sel = p.words.find((w) => w.id === inp.selWordId);
    const gx = (b.minC - PAD) * CELL;
    const gy = (b.minR - PAD) * CELL;
    const gw = (b.maxC - b.minC + 1 + 2 * PAD) * CELL;
    const gh = (b.maxR - b.minR + 1 + 2 * PAD) * CELL;
    out.push(`<rect x="0" y="0" width="${p.frame.cols * CELL}" height="${p.frame.rows * CELL}" fill="#ffffff"/>`);
    out.push(`<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" fill="url(#grid)" />`);
    if (inp.holes) for (const h of inp.holes) out.push(rect(h.r, h.c, `fill="url(#holes)"`));
    const blockFill = { hatch: "url(#blockHatch)", black: COLOR.blockBlack, gray: COLOR.blockGray }[fillOf(p).style];
    for (const f of filledCells(p)) out.push(rect(f.r, f.c, `fill="${blockFill}" stroke="${COLOR.ink}" stroke-width="1" class="blocked"`));
    for (const f of inp.forced) {
      const x = f.c * CELL;
      const y = f.r * CELL;
      out.push(
        `<rect x="${x + 1}" y="${y + 1}" width="${CELL - 2}" height="${CELL - 2}" fill="url(#${f.hard ? "forced" : "forcedSoft"})" stroke="#16181d" stroke-width="1"/><text x="${x + CELL / 2}" y="${y + CELL / 2 + 5.5}" font-family="${esc(LETTER_FONT)}" font-size="15" font-weight="700" text-anchor="middle" fill="#ffffff" opacity="0.9">?</text>`
      );
    }
    for (const [k, info] of idx) {
      if (info.letterWords.length === 0) continue;
      const [r, c] = k.split(",").map(Number);
      out.push(rect(r, c, `fill="#fff" stroke="${COLOR.ink}" stroke-width="1"`));
    }
    const sol = p.solution;
    if (sol?.color) {
      for (const c of sol.cells) if (c) out.push(rect(c.r, c.c, `fill="${sol.color}" stroke="${COLOR.ink}" stroke-width="1"`));
    }
    for (const k of inp.fixedKeys) {
      const [r, c] = k.split(",").map(Number);
      out.push(rect(r, c, `fill="${COLOR.fixed}"`));
    }
    for (const w of p.words) {
      if (!inp.selIds.has(w.id)) continue;
      for (const c of wordCells(w)) out.push(rect(c.r, c.c, `fill="${COLOR.accentSoft}"`));
    }
    if (inp.cursor) out.push(rect(inp.cursor.r, inp.cursor.c, `fill="${COLOR.accentCursor}"`));
    for (const [k, info] of idx) {
      if (info.letterWords.length === 0) continue;
      const ch = p.letters[k];
      if (!ch) continue;
      const [r, c] = k.split(",").map(Number);
      out.push(
        `<text x="${c * CELL + CELL / 2}" y="${r * CELL + CELL / 2 + LETTER_BASELINE}" class="letter" font-family="${esc(LETTER_FONT)}" font-size="${LETTER_SIZE}" font-weight="600" text-anchor="middle" fill="${COLOR.letter}">${esc(ch)}</text>`
      );
    }
    if (sol) sol.cells.forEach((c, i) => c && out.push(solutionMark(c.c * CELL, c.r * CELL, i + 1, sol.color ?? "#ffffff")));
    if (inp.solActiveCell) {
      const c = inp.solActiveCell;
      out.push(`<rect x="${c.c * CELL + 1.5}" y="${c.r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="none" stroke="${COLOR.accent}" stroke-width="2.5" rx="2"/>`);
    }
    for (const c of inp.solCandidates) {
      out.push(`<circle cx="${c.c * CELL + SOL.cx}" cy="${c.r * CELL + SOL.cy}" r="${SOL.r}" fill="none" stroke="${COLOR.accent}" stroke-width="2" stroke-dasharray="4 3"/>`);
    }
    out.push(renderSolutionRow(p));
    for (const g of inp.ghost) {
      out.push(
        `<text x="${g.pos.c * CELL + CELL / 2}" y="${g.pos.r * CELL + CELL / 2 + LETTER_BASELINE}" font-family="${esc(LETTER_FONT)}" font-size="${LETTER_SIZE}" font-weight="600" text-anchor="middle" fill="#9aa3b2">${esc(g.ch)}</text>`
      );
    }
    const seenClue = /* @__PURE__ */ new Set();
    for (const w of p.words) {
      const ck = posKey(w.clue);
      if (seenClue.has(ck)) continue;
      seenClue.add(ck);
      out.push(renderClueCell(p, w.clue, inp));
    }
    for (const e of darkEdges(p)) {
      const x = (e.c + 1) * CELL;
      const y = (e.r + 1) * CELL;
      out.push(
        e.side === "right" ? `<line x1="${x}" y1="${e.r * CELL}" x2="${x}" y2="${y}" stroke="#fff" stroke-width="${DARK_GAP}"/>` : `<line x1="${e.c * CELL}" y1="${y}" x2="${x}" y2="${y}" stroke="#fff" stroke-width="${DARK_GAP}"/>`
      );
    }
    for (const w of p.words) {
      const ws = wordsAtClue(p, w.clue);
      out.push(renderArrow(w, ws.length > 1 ? ws.findIndex((x) => x.id === w.id) : -1));
    }
    if (inp.cursor) {
      const { r, c } = inp.cursor;
      out.push(
        `<rect x="${c * CELL + 1.5}" y="${r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="none" stroke="${COLOR.accent}" stroke-width="2.5" rx="2"/>`
      );
    }
    out.push(renderFrame(p, inp));
    for (const pr of inp.proposals) out.push(renderProposal(pr));
    for (const b2 of [...inp.moveBad, ...inp.moveBadExtra]) {
      out.push(`<rect x="${b2.c * CELL + 1.5}" y="${b2.r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="${COLOR.warnSoft}" stroke="${COLOR.warn}" stroke-width="2.5" rx="2"/>`);
    }
    for (const k of inp.conflicts) {
      const x = k.pos.c * CELL;
      const y = k.pos.r * CELL;
      out.push(
        `<rect x="${x + 1.5}" y="${y + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="#fff8e6" stroke="${COLOR.warn}" stroke-width="2.5" rx="2"/><text x="${x + CELL / 2}" y="${y + CELL / 2 + 1}" font-family="${esc(LETTER_FONT)}" font-size="13" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="${COLOR.warn}">${esc(k.existing)}/${esc(k.incoming)}</text>`
      );
    }
    if (inp.marquee) {
      const m = inp.marquee;
      out.push(`<rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" fill="rgba(47,107,255,0.07)" stroke="${COLOR.accent}" stroke-width="1.5" stroke-dasharray="6 4" pointer-events="none"/>`);
    }
    if (inp.preview) out.push(renderPreview(inp.preview));
    if (inp.showHandle && sel) {
      const h = handlePos(sel);
      out.push(
        `<circle class="len-handle" cx="${h.x}" cy="${h.y}" r="6" fill="#fff" stroke="${COLOR.accent}" stroke-width="2.5"/>`
      );
    }
    return out.join("");
  }
  function solutionMark(x, y, n3, bg) {
    const b = solNumBox(n3);
    return `<circle cx="${x + SOL.cx}" cy="${y + SOL.cy}" r="${SOL.r}" fill="none" stroke="${COLOR.ink}" stroke-width="${SOL.stroke}" pointer-events="none"/><rect x="${x + b.x}" y="${y + b.y}" width="${b.w}" height="${b.h}" rx="${SOL.numPad}" fill="${bg}" pointer-events="none"/><text x="${x + SOL.numRight}" y="${y + SOL.numY}" font-family="${esc(LETTER_FONT)}" font-size="${SOL.numSize}" font-weight="700" text-anchor="end" fill="${COLOR.ink}" pointer-events="none">${n3}</text>`;
  }
  function solutionRowFor(p) {
    const a = puzzleArea(p) ?? { minR: 0, minC: 0, maxR: p.frame.rows - 1, maxC: p.frame.cols - 1 };
    return solutionRowLayout(p, (a.maxC + 1) * CELL, (a.maxR + 1) * CELL);
  }
  function renderSolutionRow(p) {
    const row = solutionRowFor(p);
    if (!row) return "";
    const color = p.solution?.color ?? null;
    const out = ['<g class="sol-row">'];
    if (row.label) {
      const l = row.label;
      if (l.inline) {
        out.push(`<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" fill="${color ?? "#e4e7ec"}" stroke="${COLOR.ink}" stroke-width="1"/>`);
        const fit = fitClue(l.text, false);
        const lh = fit.size * 1.08;
        const box = clueTextBox(false, 0);
        const top = l.y + box.y + (box.h - Math.min(fit.lines.length * lh, box.h)) / 2 + fit.size * 0.86;
        fit.lines.forEach(
          (line, j) => out.push(`<text x="${l.x + 3}" y="${top + j * lh}" font-family="${esc(CLUE_FONT)}" font-weight="${CLUE_WEIGHT}" font-stretch="condensed" font-size="${fit.size}" fill="${COLOR.ink}">${esc(plainText(line))}</text>`)
        );
      } else {
        out.push(`<text x="${l.x + l.w - 8}" y="${l.y + CELL / 2 + 5}" font-family="${esc(LETTER_FONT)}" font-size="14" font-weight="700" text-anchor="end" fill="${COLOR.ink}">${esc(l.text)}</text>`);
      }
    }
    for (const bx of row.boxes) {
      out.push(`<rect x="${bx.x}" y="${bx.y}" width="${CELL}" height="${CELL}" fill="${color ?? "#ffffff"}" stroke="${COLOR.ink}" stroke-width="1"/>`);
      out.push(`<text x="${bx.x + SOL.boxNumX}" y="${bx.y + SOL.boxNumY}" font-family="${esc(LETTER_FONT)}" font-size="${SOL.boxNumSize}" font-weight="700" fill="${COLOR.ink}">${bx.n}</text>`);
      const ch = bx.letter || bx.hint;
      if (ch) {
        out.push(`<text x="${bx.x + CELL / 2}" y="${bx.y + CELL / 2 + LETTER_BASELINE}" font-family="${esc(LETTER_FONT)}" font-size="${LETTER_SIZE}" font-weight="600" text-anchor="middle" fill="${bx.letter ? COLOR.letter : "#b4bac4"}">${esc(ch)}</text>`);
      }
    }
    out.push("</g>");
    return out.join("");
  }
  function frameHandles(f, unlocked) {
    const L = f.left * CELL;
    const T = f.top * CELL;
    const R = (f.left + f.cols) * CELL;
    const B = (f.top + f.rows) * CELL;
    const hs = [
      { edge: "right", x: R, y: (T + B) / 2 },
      { edge: "bottom", x: (L + R) / 2, y: B },
      { edge: "corner", x: R, y: B }
    ];
    if (unlocked) {
      hs.push({ edge: "left", x: L, y: (T + B) / 2 }, { edge: "top", x: (L + R) / 2, y: T }, { edge: "topleft", x: L, y: T });
    }
    return hs;
  }
  function renderFrame(p, inp) {
    const out = [];
    const W = p.frame.cols * CELL;
    const H = p.frame.rows * CELL;
    const rectMode = p.mode === "rect";
    const locked = rectMode && !inp.frameUnlocked;
    if (rectMode) {
      out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="${COLOR.frame}" stroke-width="3" pointer-events="none"/>`);
      if (locked) {
        const fixColor = inp.frameFlash ? COLOR.warn : COLOR.frame;
        const o = inp.frameFlash ? 2.5 : 1.5;
        out.push(`<path d="M ${-o} ${H + 1.5} L ${-o} ${-o} L ${W + 1.5} ${-o}" fill="none" stroke="${fixColor}" stroke-width="${inp.frameFlash ? 7 : 5}" stroke-linecap="square" pointer-events="none"/>`);
      }
      out.push(lockIcon(LOCK_POS.x, LOCK_POS.y, !locked, locked ? inp.frameFlash ? COLOR.warn : COLOR.frame : COLOR.accent));
    } else {
      out.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="${COLOR.frame}" stroke-width="1.5" stroke-dasharray="8 6" opacity="0.55" pointer-events="none"/>`);
    }
    if (inp.framePreview) {
      const f = inp.framePreview;
      const x = f.left * CELL;
      const y = f.top * CELL;
      const w = f.cols * CELL;
      const h = f.rows * CELL;
      out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${COLOR.accent}" stroke-width="2.5" stroke-dasharray="9 6" pointer-events="none"/>`);
      out.push(`<g pointer-events="none"><rect x="${x + w - 64}" y="${y + h + 8}" width="64" height="20" rx="10" fill="${COLOR.accent}"/><text x="${x + w - 32}" y="${y + h + 18.5}" font-family="${esc(LETTER_FONT)}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central">${f.cols} \xD7 ${f.rows}</text></g>`);
    }
    if (inp.showFrameHandles) {
      const box = inp.framePreview ?? { top: 0, left: 0, rows: p.frame.rows, cols: p.frame.cols };
      for (const h of frameHandles(box, rectMode && inp.frameUnlocked)) {
        const st = `fill="#fff" stroke="${COLOR.frame}" stroke-width="2"`;
        out.push(
          h.edge === "corner" || h.edge === "topleft" ? `<rect x="${h.x - 6}" y="${h.y - 6}" width="12" height="12" rx="3" ${st}/>` : h.edge === "right" || h.edge === "left" ? `<rect x="${h.x - 4.5}" y="${h.y - 14}" width="9" height="28" rx="4.5" ${st}/>` : `<rect x="${h.x - 14}" y="${h.y - 4.5}" width="28" height="9" rx="4.5" ${st}/>`
        );
      }
    }
    return out.join("");
  }
  function lockIcon(x, y, open, color) {
    const shackle = open ? `<path d="M -3 -1 V -5 A 3 3 0 0 1 3 -5 V -4" fill="none" stroke="${color}" stroke-width="1.6"/>` : `<path d="M -3 -1 V -3.5 A 3 3 0 0 1 3 -3.5 V -1" fill="none" stroke="${color}" stroke-width="1.6"/>`;
    return `<g transform="translate(${x} ${y})"><circle r="11" fill="transparent"/><rect x="-5" y="-1" width="10" height="8" rx="1.5" fill="${color}"/>${shackle}</g>`;
  }
  function renderProposal(pr) {
    const cells = pr.run.cells;
    const a = cells[0];
    const b = cells[cells.length - 1];
    const out = [];
    const color = pr.option ? COLOR.accent : COLOR.warn;
    out.push(
      `<rect x="${a.c * CELL + 3}" y="${a.r * CELL + 3}" width="${(b.c - a.c + 1) * CELL - 6}" height="${(b.r - a.r + 1) * CELL - 6}" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="4 3" rx="4" pointer-events="none"/>`
    );
    if (pr.option) {
      const c = pr.option.clue;
      const cx = c.c * CELL + CELL / 2;
      const cy = c.r * CELL + CELL / 2;
      out.push(
        `<g pointer-events="none"><rect x="${c.c * CELL + 4}" y="${c.r * CELL + 4}" width="${CELL - 8}" height="${CELL - 8}" rx="5" fill="rgba(47,107,255,0.08)" stroke="${COLOR.accent}" stroke-width="1.5" stroke-dasharray="4 3"/><path d="M ${cx - 6} ${cy} H ${cx + 6} M ${cx} ${cy - 6} V ${cy + 6}" stroke="${COLOR.accent}" stroke-width="2.2" stroke-linecap="round"/></g>`
      );
    }
    return out.join("");
  }
  function renderClueCell(p, pos, inp) {
    const ws = wordsAtClue(p, pos);
    const x0 = pos.c * CELL;
    const y0 = pos.r * CELL;
    const split = ws.length > 1;
    const parts = [];
    parts.push(rect(pos.r, pos.c, `fill="${COLOR.clueBg}" stroke="${COLOR.ink}" stroke-width="1"`));
    if (split) {
      parts.push(
        `<line x1="${x0 + 3}" y1="${y0 + CELL / 2}" x2="${x0 + CELL - 3}" y2="${y0 + CELL / 2}" stroke="#fff" stroke-width="0.8" opacity="0.85"/>`
      );
    }
    ws.forEach((w, i) => {
      const half = i === 0 ? 0 : 1;
      const box = clueTextBox(split, half);
      const fit = fitClue(w.text, split);
      const lh = fit.size * 1.08;
      const total = Math.min(fit.lines.length * lh, box.h);
      const top = y0 + box.y + (box.h - total) / 2 + fit.size * 0.86;
      const cx = x0 + box.x + box.w / 2;
      let lines = fit.lines;
      if (fit.overflow) {
        const max = Math.max(1, Math.floor(box.h / lh));
        if (lines.length > max) lines = [...lines.slice(0, max - 1), lines[max - 1].replace(/-?$/, "") + "\u2026"];
      }
      const tspans = lines.map((l, j) => `<tspan x="${cx}" y="${top + j * lh}">${esc(plainText(l))}</tspan>`).join("");
      parts.push(
        `<text class="clue" font-family="${esc(CLUE_FONT)}" font-weight="${CLUE_WEIGHT}" font-stretch="condensed" font-size="${fit.size}" fill="${COLOR.clueText}" text-anchor="middle">${tspans}</text>`
      );
      if (inp.selIds.has(w.id)) {
        const hy = split ? y0 + box.y - 0.5 : y0 + 1.5;
        const hh = split ? CELL / 2 - 2 : CELL - 3;
        parts.push(
          `<rect x="${x0 + 1.5}" y="${hy}" width="${CELL - 3}" height="${hh}" fill="none" stroke="${COLOR.accent}" stroke-width="2.5" rx="2"/>`
        );
      }
      if (inp.validate && wordIssues(p, w).length) {
        const my = split ? y0 + box.y + 1.5 : y0 + 3.5;
        parts.push(`<circle cx="${x0 + CELL - 3.5}" cy="${my}" r="2.3" fill="${COLOR.warn}"/>`);
      }
    });
    return parts.join("");
  }
  function renderArrow(w, half) {
    const s = startPos(w);
    const x = s.c * CELL;
    const y = s.r * CELL;
    const tri = (pts) => `<polygon points="${pts.map((p) => p.join(",")).join(" ")}" fill="${COLOR.ink}"/>`;
    const T = 4.2;
    const L = 6.5;
    if (isStraight(w)) {
      if (w.dir === "across") {
        const yc = half === 0 ? y + CELL / 4 : half === 1 ? y + 3 * CELL / 4 : y + CELL / 2;
        return tri([[x, yc - T], [x + L, yc], [x, yc + T]]);
      }
      const xc = x + CELL / 2;
      return tri([[xc - T, y], [xc + T, y], [xc, y + L]]);
    }
    const a = 2.5;
    const lw = 1.4;
    const m = CELL / 2;
    const bar = (bx, by, bw, bh) => `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="${COLOR.ink}"/>`;
    switch (w.start) {
      case "below":
        return bar(x + a, y, lw, m) + tri([[x + a, y + m - T], [x + a + L, y + m], [x + a, y + m + T]]);
      case "above":
        return bar(x + a, y + m, lw, m) + tri([[x + a, y + m - T], [x + a + L, y + m], [x + a, y + m + T]]);
      case "right":
        return bar(x, y + a, m, lw) + tri([[x + m - T, y + a], [x + m + T, y + a], [x + m, y + a + L]]);
      case "left":
        return bar(x + m, y + a, m, lw) + tri([[x + m - T, y + a], [x + m + T, y + a], [x + m, y + a + L]]);
    }
    return "";
  }
  function renderPreview(pv) {
    const out = [];
    const bad = new Set(pv.badCells.map(posKey));
    const stroke = pv.ok ? COLOR.accent : COLOR.warn;
    const c = pv.shape.clue;
    out.push(
      `<rect x="${c.c * CELL + 1}" y="${c.r * CELL + 1}" width="${CELL - 2}" height="${CELL - 2}" fill="${pv.ok ? "rgba(22,24,29,0.75)" : COLOR.warnSoft}" stroke="${stroke}" stroke-width="2" rx="2"/>`
    );
    for (const cell of wordCells(pv.shape)) {
      const isBad = bad.has(posKey(cell));
      out.push(
        `<rect x="${cell.c * CELL + 1.5}" y="${cell.r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="${isBad ? COLOR.warnSoft : "rgba(47,107,255,0.08)"}" stroke="${isBad ? COLOR.warn : stroke}" stroke-width="2" stroke-dasharray="5 3" rx="2"/>`
      );
    }
    for (const cell of pv.badCells) {
      if (wordCells(pv.shape).some((w) => w.r === cell.r && w.c === cell.c) || cell.r === c.r && cell.c === c.c) continue;
      out.push(
        `<rect x="${cell.c * CELL + 1.5}" y="${cell.r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="${COLOR.warnSoft}" stroke="${COLOR.warn}" stroke-width="2" rx="2"/>`
      );
    }
    for (const cell of pv.extraCells ?? []) {
      out.push(
        `<rect x="${cell.c * CELL + 4}" y="${cell.r * CELL + 4}" width="${CELL - 8}" height="${CELL - 8}" fill="none" stroke="${COLOR.accent}" stroke-width="2" stroke-dasharray="3 3" rx="3"/>`
      );
    }
    out.push(renderArrow({ ...pv.shape, id: "", text: "" }, -1));
    const cells = wordCells(pv.shape);
    const last = cells[cells.length - 1];
    if (last) {
      out.push(
        `<g pointer-events="none"><rect x="${last.c * CELL + CELL - 4}" y="${last.r * CELL + CELL - 4}" width="20" height="16" rx="8" fill="${stroke}"/><text x="${last.c * CELL + CELL + 6}" y="${last.r * CELL + CELL + 4.5}" font-family="${esc(LETTER_FONT)}" font-size="10" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central">${pv.shape.length}</text></g>`
      );
    }
    return out.join("");
  }
  function handlePos(w) {
    const cells = wordCells(w);
    const last = cells[cells.length - 1];
    return w.dir === "across" ? { x: (last.c + 1) * CELL, y: last.r * CELL + CELL / 2 } : { x: last.c * CELL + CELL / 2, y: (last.r + 1) * CELL };
  }
  function gridPatternDefs() {
    return `<defs><pattern id="grid" width="${CELL}" height="${CELL}" patternUnits="userSpaceOnUse"><path d="M ${CELL} 0 L 0 0 0 ${CELL}" fill="none" stroke="${COLOR.gridLine}" stroke-width="1"/></pattern><pattern id="forcedSoft" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#8a909c"/><line x1="0" y1="0" x2="0" y2="6" stroke="#6b7280" stroke-width="3"/></pattern><pattern id="forced" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#3a3f4b"/><line x1="0" y1="0" x2="0" y2="6" stroke="#16181d" stroke-width="3"/></pattern><pattern id="blockHatch" width="${HATCH_STEP}" height="${HATCH_STEP}" patternUnits="userSpaceOnUse"><rect width="${HATCH_STEP}" height="${HATCH_STEP}" fill="#fff"/><path d="M0 ${HATCH_STEP} L${HATCH_STEP} 0 M-2 2 L2 -2 M${HATCH_STEP - 2} ${HATCH_STEP + 2} L${HATCH_STEP + 2} ${HATCH_STEP - 2}" stroke="${COLOR.hatch}" stroke-width="0.9"/></pattern><pattern id="holes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="rgba(22,24,29,0.07)" stroke-width="2.5"/></pattern></defs>`;
  }

  // src/ui/panel.ts
  function arrowIcon(w) {
    const sq = (x, y) => `<rect x="${x}" y="${y}" width="6" height="6" rx="1" fill="currentColor"/>`;
    let body = "";
    const k = `${w.start}-${w.dir}`;
    switch (k) {
      case "right-across":
        body = sq(1, 6) + `<path d="M8 9 H16"/>`;
        break;
      case "below-down":
        body = sq(6, 1) + `<path d="M9 8 V16"/>`;
        break;
      case "below-across":
        body = sq(1, 1) + `<path d="M4 8 V13 H16"/>`;
        break;
      case "above-across":
        body = sq(1, 11) + `<path d="M4 10 V5 H16"/>`;
        break;
      case "right-down":
        body = sq(1, 1) + `<path d="M8 4 H13 V16"/>`;
        break;
      case "left-down":
        body = sq(11, 1) + `<path d="M10 4 H5 V16"/>`;
        break;
    }
    return `<svg class="arrow-ico" viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#mini-arrow)">${body}</svg>`;
  }
  var Panel = class {
    constructor(root, host) {
      this.root = root;
      this.host = host;
      this.signature = "";
      this.list = root.querySelector(".clue-list");
      this.count = root.querySelector(".panel-count");
      this.empty = root.querySelector(".panel-empty");
      this.filter = root.querySelector("#only-incomplete");
      this.filter.addEventListener("change", () => this.host.setOnlyIncomplete(this.filter.checked));
    }
    update() {
      const p = this.host.getPuzzle();
      const validate = this.host.getValidate();
      const only = this.host.getOnlyIncomplete();
      this.filter.checked = only;
      const all = sortedWords(p);
      const withIssues = all.map((w) => ({ w, issues: wordIssues(p, w) }));
      const shown = only ? withIssues.filter((x) => x.issues.length) : withIssues;
      const open = withIssues.filter((x) => x.issues.length).length;
      this.count.textContent = all.length === 0 ? "" : `${all.length} ${all.length === 1 ? "Wort" : "W\xF6rter"}${open ? ` \xB7 ${open} offen` : ""}`;
      this.empty.hidden = shown.length > 0;
      this.empty.textContent = all.length === 0 ? "Noch keine W\xF6rter. Zieh im Raster von einem leeren Feld aus, um ein Wort anzulegen." : "Alles vollst\xE4ndig \u{1F389}";
      const sig = shown.map((x) => `${x.w.id}:${x.w.start}${x.w.dir}`).join("|");
      if (sig !== this.signature) {
        this.signature = sig;
        this.list.innerHTML = shown.map(
          ({ w }) => `<li class="clue-item" data-id="${w.id}">
            <div class="clue-row">${arrowIcon(w)}<button class="answer" title="Im R\xE4tsel anzeigen"></button><span class="badges"></span></div>
            <textarea class="clue-input" rows="1" placeholder="Frage eingeben \u2026" spellcheck="true"></textarea>
          </li>`
        ).join("");
        this.list.querySelectorAll(".clue-item").forEach((li) => this.bindItem(li));
      }
      const selId = this.host.getSelectedId();
      for (const { w, issues } of shown) {
        const li = this.list.querySelector(`[data-id="${w.id}"]`);
        if (!li) continue;
        li.classList.toggle("selected", w.id === selId);
        const ans = li.querySelector(".answer");
        const letters = wordLetters(p, w).map((l) => l || "\xB7").join("");
        if (ans.textContent !== letters) ans.textContent = letters;
        const ta = li.querySelector(".clue-input");
        if (document.activeElement !== ta && ta.value !== w.text) {
          ta.value = w.text;
          autoHeight(ta);
        }
        const badges = li.querySelector(".badges");
        const html = validate ? issues.map((i) => `<span class="badge">${ISSUE_LABEL[i]}</span>`).join("") : "";
        if (badges.innerHTML !== html) badges.innerHTML = html;
      }
    }
    /** Gewähltes Wort in der Liste sichtbar machen. */
    reveal(id) {
      if (!id) return;
      const li = this.list.querySelector(`[data-id="${id}"]`);
      li?.scrollIntoView({ block: "nearest" });
    }
    bindItem(li) {
      const id = li.dataset.id;
      const ta = li.querySelector(".clue-input");
      let started = false;
      li.querySelector(".answer").addEventListener("click", () => this.host.jumpToWord(id));
      ta.addEventListener("focus", () => {
        started = false;
      });
      ta.addEventListener("input", () => {
        if (!started) {
          this.host.beginClueEdit(id);
          started = true;
        }
        this.host.setClueText(id, ta.value);
        autoHeight(ta);
      });
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey || e.key === "Escape") {
          e.preventDefault();
          ta.blur();
        }
      });
    }
  };
  function autoHeight(ta) {
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight}px`;
  }

  // src/core/dictionary.ts
  var CATEGORY_LABEL = {
    S: "Stadt",
    F: "Gew\xE4sser",
    V: "Vorname",
    N: "Nachname",
    G: "Gebiet",
    L: "Land",
    B: "Gebirge",
    P: "Gestalt",
    M: "Marke",
    A: "Abk.",
    O: "Ort"
  };
  var Dictionary = class {
    constructor(raw) {
      this.byLength = /* @__PURE__ */ new Map();
      const words = raw.split("\n");
      words.forEach((line, rank) => {
        const [w, k] = line.split("|");
        const letters = normalizeInput(w);
        if (letters.length < 2) return;
        let list = this.byLength.get(letters.length);
        if (!list) this.byLength.set(letters.length, list = []);
        list.push({ display: w.toUpperCase(), letters, rank, category: k ? CATEGORY_LABEL[k] ?? void 0 : void 0 });
      });
      this.size = words.length;
    }
    /**
     * Passende Wörter für ein Muster (ein Eintrag pro Feld, '' = unbekannt),
     * häufigste zuerst. `exclude` = Rätselformen, die schon im Rätsel stehen.
     */
    match(pattern, limit = 200, exclude) {
      const list = this.byLength.get(pattern.length) ?? [];
      const fixed = [];
      pattern.forEach((ch, i) => ch && fixed.push([i, ch]));
      const items = [];
      let total = 0;
      for (const e of list) {
        let ok = true;
        for (const [i, ch] of fixed) {
          if (e.letters[i] !== ch) {
            ok = false;
            break;
          }
        }
        if (!ok || exclude?.has(e.letters)) continue;
        total++;
        if (items.length < limit) items.push(e);
      }
      return { items, total };
    }
    /** Eintrag zu einer Rätselform (häufigster), z. B. für die Kategorie. */
    lookup(letters) {
      return this.byLength.get(letters.length)?.find((e) => e.letters === letters);
    }
    /** Gibt es mindestens ein Wort für das Muster? (schnell, für Längen-Vorschläge) */
    has(pattern, exclude) {
      return this.match(pattern, 0, exclude).total;
    }
  };

  // src/ui/suggest.ts
  var VISIBLE = 9;
  var MORE = 40;
  var SuggestBar = class {
    constructor(el, host) {
      this.el = el;
      this.host = host;
      this.dict = null;
      this.loading = false;
      this.key = "";
      this.items = [];
      this.showMore = false;
      this.moreFor = "";
      this.lastWordId = "";
      el.addEventListener("pointerdown", (e) => e.preventDefault());
      el.addEventListener("click", (e) => {
        const t = e.target.closest("[data-act]");
        if (!t) return;
        const act = t.dataset.act;
        if (act === "pick") host.pick(this.items[+t.dataset.i]);
        else if (act === "expand") host.expand();
        else if (act === "more") {
          this.showMore = true;
          this.moreFor = this.lastWordId;
          this.key = "";
          host.dictionaryReady();
        } else if (act === "len") host.setLength(+t.dataset.len);
      });
      el.addEventListener("mouseover", (e) => {
        const t = e.target.closest('[data-act="pick"]');
        host.hover(t ? this.items[+t.dataset.i] : null);
      });
      el.addEventListener("mouseleave", () => host.hover(null));
    }
    /** Wörterbuch nachladen (per <script>, funktioniert auch ohne Server). */
    ensureLoaded() {
      if (this.dict || this.loading) return;
      if (window.KWR_WORDS) {
        this.dict = new Dictionary(window.KWR_WORDS);
        return;
      }
      this.loading = true;
      const s = document.createElement("script");
      s.src = "data/woerter.js";
      s.onload = () => {
        this.loading = false;
        if (window.KWR_WORDS) this.dict = new Dictionary(window.KWR_WORDS);
        this.key = "";
        this.host.dictionaryReady();
      };
      s.onerror = () => {
        this.loading = false;
        this.el.innerHTML = '<div class="sug-note">W\xF6rterbuch konnte nicht geladen werden</div>';
      };
      document.head.appendChild(s);
    }
    /** Eintrag für Zifferntaste 1–9 (oder null). */
    itemForKey(n3) {
      return this.el.hidden ? null : this.items[n3 - 1] ?? null;
    }
    update(st) {
      if (!st) {
        this.el.hidden = true;
        this.key = "";
        this.items = [];
        return;
      }
      this.el.hidden = false;
      this.lastWordId = st.wordId;
      this.el.style.left = `${st.x}px`;
      this.el.style.top = `${st.y}px`;
      const key2 = `${st.wordId}|${st.pattern.join(",")}|${st.collapsed}|${!!this.dict}|${st.alts.map((a) => a.len).join(",")}|${this.showMore}|${st.keys}`;
      if (key2 === this.key) return;
      if (st.wordId !== this.moreFor) this.showMore = false;
      this.key = key2;
      if (st.collapsed) {
        this.items = [];
        this.el.innerHTML = '<button class="sug-chip" data-act="expand" tabindex="-1">Vorschl\xE4ge zeigen</button>';
        return;
      }
      if (!this.dict) {
        this.ensureLoaded();
        this.items = [];
        this.el.innerHTML = '<div class="sug-note">W\xF6rterbuch wird geladen \u2026</div>';
        return;
      }
      const { items, total } = this.dict.match(st.pattern, this.showMore ? MORE : VISIBLE, st.exclude);
      this.items = items;
      const list = items.map(
        (e, i) => `<li><button data-act="pick" data-i="${i}" tabindex="-1">${i < 9 && st.keys ? `<kbd>${i + 1}</kbd>` : '<kbd class="empty"></kbd>'}<span>${highlight(e, st.pattern)}</span>${e.category ? `<em>${e.category}</em>` : ""}</button></li>`
      ).join("");
      const more = !this.showMore && total > items.length ? `<button class="sug-more" data-act="more" tabindex="-1">mehr \u2026</button>` : "";
      const alts = st.alts.length ? `<div class="sug-alt">Auch mit ${st.alts.map((a) => `<button data-act="len" data-len="${a.len}" tabindex="-1" title="${a.count} Treffer">${a.len}</button>`).join(" \xB7 ")} Buchstaben</div>` : "";
      this.el.innerHTML = `
      <div class="sug-head"><span>Vorschl\xE4ge</span><span class="sug-count">${total.toLocaleString("de-AT")}</span></div>
      ${items.length ? `<ol class="sug-list">${list}</ol>${more}` : '<div class="sug-note">Keine passenden W\xF6rter</div>'}
      ${alts}`;
    }
  };
  function highlight(e, pattern) {
    if (e.display.length !== pattern.length) return e.display;
    return [...e.display].map((ch, i) => pattern[i] ? `<b>${ch}</b>` : ch).join("");
  }

  // src/ui/solutionPanel.ts
  var SolutionPanel = class {
    constructor(root, host) {
      this.root = root;
      this.host = host;
      this.q = (sel) => this.root.querySelector(sel);
      this.textStarted = { label: false };
      root.querySelectorAll(".ptab").forEach(
        (b) => b.addEventListener("click", () => this.showTab(b.dataset.tab))
      );
      this.q("#sol-enabled").addEventListener("change", (e) => {
        const on = e.target.checked;
        host.enableSolution(on);
        if (on) setTimeout(() => this.q("#sol-target").focus(), 0);
      });
      const target = this.q("#sol-target");
      target.addEventListener("input", () => {
        const t = normalizeInput(target.value);
        if (t === host.getPuzzle().solution?.target) return;
        host.updateSolution((s) => {
          s.cells = realignCells(s.target, t, s.cells);
          s.target = t;
        }, true);
      });
      target.addEventListener("keydown", (e) => {
        const k = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) {
          e.preventDefault();
          e.stopPropagation();
          host.undoRedo(k === "y" || e.shiftKey);
          target.value = host.getPuzzle().solution?.target ?? "";
        }
      });
      const label = this.q("#sol-label");
      label.addEventListener("focus", () => this.textStarted.label = false);
      label.addEventListener("input", () => {
        host.updateSolution((s) => s.label = label.value, !this.textStarted.label);
        this.textStarted.label = true;
      });
      for (const el of [target, label]) {
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === "Escape") el.blur();
          if (e.key === "Enter" && el === target && host.getPuzzle().solution?.target) host.setActive(this.firstOpen());
        });
      }
      this.q("#sol-pick").addEventListener("click", () => host.setActive(host.activeIndex() === null ? this.firstOpen() : null));
      this.q("#sol-auto").addEventListener("click", () => host.autoAssign());
      this.q("#sol-word").addEventListener("click", (e) => {
        const b = e.target.closest("button[data-i]");
        if (!b) return;
        const i = +b.dataset.i;
        const c = host.getPuzzle().solution?.cells[i];
        host.setActive(host.activeIndex() === i ? null : i);
        if (c) host.jumpToCell(c);
      });
      root.querySelectorAll('input[name="sol-display"]').forEach(
        (r) => r.addEventListener("change", () => host.updateSolution((s) => s.display = r.value))
      );
      const colors = this.q("#sol-colors");
      colors.innerHTML = SOL_COLORS.map(
        (c, i) => `<button data-i="${i}" title="${c.name}" class="${c.value ? "" : "none"}" style="${c.value ? `background:${c.value}` : ""}"></button>`
      ).join("");
      colors.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (b) host.updateSolution((s) => s.color = SOL_COLORS[+b.dataset.i].value);
      });
    }
    /** erster Buchstabe, der noch kein passendes Feld hat (sonst der erste) */
    firstOpen() {
      const st = solutionStatus(this.host.getPuzzle());
      return st.find((x) => x.state !== "ok")?.index ?? 0;
    }
    showTab(tab) {
      this.root.querySelectorAll(".ptab").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
      this.q(".tab-clues").hidden = tab !== "clues";
      this.q(".tab-solution").hidden = tab !== "solution";
    }
    update() {
      const p = this.host.getPuzzle();
      const s = p.solution;
      this.q("#sol-enabled").checked = !!s;
      this.q(".sol-body").hidden = !s;
      if (!s) return;
      const target = this.q("#sol-target");
      if (document.activeElement !== target && normalizeInput(target.value) !== s.target) target.value = s.target;
      const label = this.q("#sol-label");
      if (document.activeElement !== label && label.value !== s.label) label.value = s.label;
      this.root.querySelectorAll('input[name="sol-display"]').forEach((r) => r.checked = r.value === s.display);
      this.root.querySelectorAll("#sol-colors button").forEach(
        (b) => b.classList.toggle("on", SOL_COLORS[+b.dataset.i].value === s.color)
      );
      const active = this.host.activeIndex();
      const pick = this.q("#sol-pick");
      pick.classList.toggle("on", active !== null);
      pick.textContent = active !== null ? "Fertig" : "Felder zuordnen";
      pick.disabled = !s.target;
      const st = solutionStatus(p);
      this.q("#sol-auto").disabled = !st.some((x) => !x.cell && x.candidates.length);
      const tip = {
        ok: "hat ein Feld \u2013 Klick: anderes Feld w\xE4hlen",
        open: "noch ohne Feld \u2013 Klick: Feld w\xE4hlen",
        missing: "kommt im R\xE4tsel (noch) nicht frei vor",
        mismatch: "im zugeordneten Feld steht inzwischen ein anderer Buchstabe",
        empty: "zugeordnetes Feld ist noch leer"
      };
      this.q("#sol-word").innerHTML = st.map((x) => {
        const cls = [x.state === "ok" ? "" : x.state === "open" ? "open" : "warn", x.index === active ? "active" : ""].join(" ");
        return `<button data-i="${x.index}" class="${cls}" title="Nr. ${x.index + 1} \u201E${x.letter}\u201C: ${tip[x.state]}"><i>${x.index + 1}</i>${x.letter}</button>`;
      }).join("");
      const nextEl = this.q("#sol-next");
      if (!s.target) {
        nextEl.innerHTML = "Gib zuerst das <b>L\xF6sungswort</b> ein \u2013 dann bekommt jeder Buchstabe ein Feld im R\xE4tsel.";
      } else if (active !== null && st[active]) {
        const x = st[active];
        nextEl.innerHTML = x.candidates.length ? `Feld f\xFCr <b>Nr. ${active + 1} \u201E${x.letter}\u201C</b> w\xE4hlen: Klick auf ein blau umkreistes Feld (${x.candidates.length} ${x.candidates.length === 1 ? "passt" : "passen"}). Esc: fertig` : `<span class="w">F\xFCr <b>\u201E${x.letter}\u201C</b> (Nr. ${active + 1}) gibt es im R\xE4tsel kein freies Feld.</span> Wort \xE4ndern oder ein Wort mit \u201E${x.letter}\u201C einbauen.`;
      } else {
        const parts = [];
        const missing = st.filter((x) => x.state === "missing");
        const mism = st.filter((x) => x.state === "mismatch");
        const empty = st.filter((x) => x.state === "empty");
        const open = st.filter((x) => x.state === "open");
        if (missing.length) parts.push(`<span class="w">Kein Feld mit ${missing.map((x) => `\u201E${x.letter}\u201C (Nr. ${x.index + 1})`).join(", ")} im R\xE4tsel.</span>`);
        if (mism.length) parts.push(`<span class="w">Buchstabe ge\xE4ndert bei Nr. ${mism.map((x) => x.index + 1).join(", ")} \u2013 neues Feld w\xE4hlen.</span>`);
        if (empty.length) parts.push(`Feld noch leer bei Nr. ${empty.map((x) => x.index + 1).join(", ")}.`);
        if (open.length) parts.push(`Noch ohne Feld: Nr. ${open.map((x) => x.index + 1).join(", ")}.`);
        nextEl.innerHTML = parts.length ? parts.join(" ") : "\u2713 Jeder Buchstabe hat ein Feld.";
      }
    }
  };

  // src/ui/clueSuggest.ts
  var MAX_OWN = 8;
  var STORE_KEY = "kwr.clues.v1";
  var CATEGORY_CLUES = {
    Vorname: ["Vorname"],
    Nachname: ["Familienname"],
    Stadt: ["Stadt", "Stadt in \u2026"],
    Gew\u00E4sser: ["Fluss", "Gew\xE4sser"],
    Land: ["Staat", "Land"],
    Gebiet: ["Region", "Landschaft"],
    Gebirge: ["Gebirge"],
    Gestalt: ["Gestalt", "Figur"],
    Marke: ["Marke", "Firma"],
    "Abk.": ["Abk.: \u2026"],
    Ort: ["Ort", "Ort in \u2026"]
  };
  var ClueSuggestions = class {
    constructor(onReady) {
      this.onReady = onReady;
      this.syn = null;
      this.loading = false;
      try {
        this.own = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}");
      } catch {
        this.own = {};
      }
    }
    load() {
      if (this.syn || this.loading) return;
      const parse = () => {
        this.syn = /* @__PURE__ */ new Map();
        for (const line of (window.KWR_SYNONYMS ?? "").split("\n")) {
          const [k, v] = line.split("	");
          if (k && v) this.syn.set(k, v.split("|"));
        }
        this.onReady();
      };
      if (window.KWR_SYNONYMS) return parse();
      this.loading = true;
      const s = document.createElement("script");
      s.src = "data/synonyme.js";
      s.onload = () => {
        this.loading = false;
        parse();
      };
      s.onerror = () => this.loading = false;
      document.head.appendChild(s);
    }
    /** Vorschläge für ein (vollständiges) Lösungswort in Rätselform, z. B. „AERGER“. */
    get(answer, category, current) {
      this.load();
      const out = [];
      const seen = /* @__PURE__ */ new Set([current.trim().toLowerCase()]);
      const add = (text, kind) => {
        const k = text.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ text, kind });
        }
      };
      for (const t of this.own[answer] ?? []) add(t, "own");
      for (const t of category && CATEGORY_CLUES[category] || []) add(t, "cat");
      for (const t of this.syn?.get(answer) ?? []) add(t, "syn");
      return out;
    }
    get ready() {
      return !!this.syn;
    }
    /** Eigene Fragen merken (aus fertigen Wörtern des Rätsels). */
    remember(pairs) {
      let changed = false;
      for (const [answer, text] of pairs) {
        const t = text.replace(/\|/g, "").replace(/\s+/g, " ").trim();
        if (!t || answer.length < 2) continue;
        const list = this.own[answer] ?? [];
        if (list[0] === t) continue;
        this.own[answer] = [t, ...list.filter((x) => x !== t)].slice(0, MAX_OWN);
        changed = true;
      }
      if (changed) {
        try {
          localStorage.setItem(STORE_KEY, JSON.stringify(this.own));
        } catch {
        }
      }
    }
  };

  // src/core/generator.ts
  var STEP = { across: [0, 1], down: [1, 0] };
  var SIDE = { across: "right", down: "below" };
  var Grid = class {
    constructor() {
      this.cells = /* @__PURE__ */ new Map();
      this.placed = [];
      /** Indizes der Wörter, die nirgends angeschlossen werden konnten */
      this.loose = [];
      this.crossings = 0;
      this.minR = Infinity;
      this.maxR = -Infinity;
      this.minC = Infinity;
      this.maxC = -Infinity;
    }
    get(r, c) {
      return this.cells.get(key(r, c));
    }
    cell(r, c) {
      const k = key(r, c);
      let x = this.cells.get(k);
      if (!x) this.cells.set(k, x = {});
      this.minR = Math.min(this.minR, r);
      this.maxR = Math.max(this.maxR, r);
      this.minC = Math.min(this.minC, c);
      this.maxC = Math.max(this.maxC, c);
      return x;
    }
    /** Anzahl Kreuzungen, oder -1 wenn das Wort hier nicht hinpasst. */
    check(word, r, c, dir) {
      const [dr, dc] = STEP[dir];
      const [pr, pc] = [dc, dr];
      const cl = this.get(r - dr, c - dc);
      if (cl?.ch) return null;
      if (cl?.clueSides && (cl.clueSides.length >= 2 || cl.clueSides.includes(SIDE[dir]))) return null;
      let cross = 0;
      for (let i = 0; i < word.length; i++) {
        const rr = r + dr * i;
        const cc = c + dc * i;
        const x = this.get(rr, cc);
        if (x?.clueSides) return null;
        if (x?.ch) {
          if (x.ch !== word[i] || x[dir]) return null;
          cross++;
          continue;
        }
        if (x?.endBlock) return null;
        for (const s of [-1, 1]) {
          if (this.get(rr + pr * s, cc + pc * s)?.ch) return null;
        }
      }
      if (this.get(r + dr * word.length, c + dc * word.length)?.ch) return null;
      return { cross, splitClue: !!cl?.clueSides?.length };
    }
    place(idx, word, r, c, dir, cross) {
      const [dr, dc] = STEP[dir];
      const cl = this.cell(r - dr, c - dc);
      (cl.clueSides ?? (cl.clueSides = [])).push(SIDE[dir]);
      for (let i = 0; i < word.length; i++) {
        const x = this.cell(r + dr * i, c + dc * i);
        x.ch = word[i];
        x[dir] = true;
      }
      const after = this.get(r + dr * word.length, c + dc * word.length);
      if (!after?.clueSides) this.cell(r + dr * word.length, c + dc * word.length).endBlock = true;
      this.placed.push({ idx, r, c, dir });
      this.crossings += cross;
    }
    /** Fläche, wenn das Wort samt Fragekästchen dazukäme. */
    areaWith(word, r, c, dir) {
      const [dr, dc] = STEP[dir];
      const r0 = Math.min(this.minR, r - dr);
      const c0 = Math.min(this.minC, c - dc);
      const r1 = Math.max(this.maxR, r + dr * (word.length - 1));
      const c1 = Math.max(this.maxC, c + dc * (word.length - 1));
      const h = r1 - r0 + 1;
      const w = c1 - c0 + 1;
      return { area: h * w, ratio: Math.max(h / w, w / h) };
    }
  };
  function attempt(items, rand) {
    const g = new Grid();
    const [first, ...rest] = items;
    g.place(first.idx, first.letters, 0, 1, rand() < 0.5 ? "across" : "down", 0);
    let pending = rest;
    let progress = true;
    while (progress && pending.length) {
      progress = false;
      const next = [];
      for (const it of pending) {
        let best = null;
        for (const [k, cell] of g.cells) {
          if (!cell.ch) continue;
          const [r, c] = k.split(",").map(Number);
          for (let i = 0; i < it.letters.length; i++) {
            if (it.letters[i] !== cell.ch) continue;
            for (const dir of ["across", "down"]) {
              if (cell[dir]) continue;
              const [dr, dc] = STEP[dir];
              const sr = r - dr * i;
              const sc = c - dc * i;
              const res = g.check(it.letters, sr, sc, dir);
              if (!res || res.cross === 0) continue;
              const { area, ratio } = g.areaWith(it.letters, sr, sc, dir);
              const score2 = res.cross * 12 + (res.splitClue ? 4 : 0) - area * 0.08 - ratio * 3 + rand() * 4;
              if (!best || score2 > best.score) best = { r: sr, c: sc, dir, cross: res.cross, score: score2 };
            }
          }
        }
        if (best) {
          g.place(it.idx, it.letters, best.r, best.c, best.dir, best.cross);
          progress = true;
        } else next.push(it);
      }
      pending = next;
    }
    for (const it of pending) {
      const r = g.maxR + 2;
      g.place(it.idx, it.letters, r, g.minC + 1, "across", 0);
      g.loose.push(it.idx);
    }
    return g;
  }
  function score(g, total) {
    const loose = g.loose.length;
    const h = g.maxR - g.minR + 1;
    const w = g.maxC - g.minC + 1;
    return (total - loose) * 1e3 + g.crossings * 25 - h * w * 0.6 - Math.max(h / w, w / h) * 15;
  }
  function generate(inputs, budgetMs = 1500) {
    const items = inputs.map((inp, idx) => ({ idx, letters: normalizeInput(inp.answer), len: 0 })).filter((x) => x.letters.length >= 2).map((x) => ({ ...x, len: x.letters.length }));
    if (!items.length) return null;
    const start = performance.now();
    let best = null;
    let bestScore = -Infinity;
    let trials = 0;
    const rand = Math.random;
    while (trials < 8 || performance.now() - start < budgetMs && trials < 3e3) {
      const order = [...items].sort((a, b) => b.len + rand() * 4 - (a.len + rand() * 4));
      const g = attempt(order, rand);
      const s = score(g, items.length);
      if (s > bestScore) {
        bestScore = s;
        best = g;
      }
      trials++;
    }
    return toPuzzle(best, inputs, trials);
  }
  function toPuzzle(g, inputs, trials) {
    const p = newPuzzle(g.maxR - g.minR + 1, g.maxC - g.minC + 1, "free");
    const dr0 = -g.minR;
    const dc0 = -g.minC;
    for (const pl of g.placed) {
      const letters = normalizeInput(inputs[pl.idx].answer);
      const [dr, dc] = STEP[pl.dir];
      const w = {
        id: uid(),
        clue: { r: pl.r - dr + dr0, c: pl.c - dc + dc0 },
        start: SIDE[pl.dir],
        dir: pl.dir,
        length: letters.length,
        text: inputs[pl.idx].clue.trim()
      };
      p.words.push(w);
      for (let i = 0; i < letters.length; i++) p.letters[key(pl.r + dr * i + dr0, pl.c + dc * i + dc0)] = letters[i];
    }
    const looseIdx = g.loose;
    return {
      puzzle: p,
      connected: g.placed.length - looseIdx.length,
      loose: looseIdx.map((i) => inputs[i].answer),
      crossings: g.crossings,
      trials
    };
  }
  function parseList(text, answerFirst = true) {
    const items = [];
    const errors = [];
    text.split("\n").forEach((raw, i) => {
      const line = raw.trim();
      if (!line) return;
      let m = null;
      for (const sep of [/=/, /\t/, /;/, /\s[–-]\s/, /:(?!\s*\S+\s*[=;\t])/]) {
        m = new RegExp(`^(.*?)\\s*(?:${sep.source})\\s*(.*)$`).exec(line);
        if (m && m[1].trim() && m[2].trim()) break;
        m = null;
      }
      if (!m) {
        errors.push(i + 1);
        return;
      }
      let [a, b] = [m[1].trim(), m[2].trim()];
      if (!answerFirst) [a, b] = [b, a];
      if (/\s/.test(a) && !/\s/.test(b)) [a, b] = [b, a];
      if (normalizeInput(a).length < 2) {
        errors.push(i + 1);
        return;
      }
      items.push({ answer: a, clue: b });
    });
    return { items, errors };
  }

  // src/core/pdfwriter.ts
  var MM = 72 / 25.4;
  var A4 = { w: 210, h: 297 };
  var CP1252 = {
    "\u20AC": 128,
    "\u201A": 130,
    "\u0192": 131,
    "\u201E": 132,
    "\u2026": 133,
    "\u2020": 134,
    "\u2021": 135,
    "\u02C6": 136,
    "\u2030": 137,
    "\u0160": 138,
    "\u2039": 139,
    "\u0152": 140,
    "\u017D": 142,
    "\u2018": 145,
    "\u2019": 146,
    "\u201C": 147,
    "\u201D": 148,
    "\u2022": 149,
    "\u2013": 150,
    "\u2014": 151,
    "\u02DC": 152,
    "\u2122": 153,
    "\u0161": 154,
    "\u203A": 155,
    "\u0153": 156,
    "\u017E": 158,
    "\u0178": 159
  };
  function encodeText(s) {
    let out = "";
    for (const ch of s) {
      let code = CP1252[ch] ?? ch.charCodeAt(0);
      if (code > 255) code = 63;
      if (ch === "(" || ch === ")" || ch === "\\") out += "\\" + ch;
      else if (code < 32 || code > 126) out += "\\" + code.toString(8).padStart(3, "0");
      else out += ch;
    }
    return out;
  }
  var n = (v) => (Math.round(v * 1e3) / 1e3).toString();
  var PdfPage = class {
    constructor() {
      this.ops = [];
      this.x = (mm) => n(mm * MM);
      this.y = (mm) => n((A4.h - mm) * MM);
    }
    fillColor(gray2) {
      this.ops.push(`${n(gray2)} g`);
      return this;
    }
    /** Füllfarbe als #rrggbb */
    fillHex(hex) {
      const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      this.ops.push(`${v.map(n).join(" ")} rg`);
      return this;
    }
    /** Kreisbogen (Mittelpunkt, Radius in mm; Winkel in Grad, 0 = rechts, im Uhrzeigersinn wie am Bildschirm) */
    arc(cx, cy, r, fromDeg, toDeg) {
      const segs = Math.max(1, Math.ceil(Math.abs(toDeg - fromDeg) / 90));
      const step = (toDeg - fromDeg) / segs;
      const pt = (deg) => {
        const a = deg * Math.PI / 180;
        return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      };
      const [sx, sy] = pt(fromDeg);
      let path = `${this.x(sx)} ${this.y(sy)} m`;
      for (let i = 0; i < segs; i++) {
        const a0 = (fromDeg + i * step) * Math.PI / 180;
        const a1 = (fromDeg + (i + 1) * step) * Math.PI / 180;
        const k = 4 / 3 * Math.tan((a1 - a0) / 4);
        const p0 = [cx + r * Math.cos(a0), cy + r * Math.sin(a0)];
        const p3 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
        const p1 = [p0[0] - k * r * Math.sin(a0), p0[1] + k * r * Math.cos(a0)];
        const p2 = [p3[0] + k * r * Math.sin(a1), p3[1] - k * r * Math.cos(a1)];
        path += ` ${this.x(p1[0])} ${this.y(p1[1])} ${this.x(p2[0])} ${this.y(p2[1])} ${this.x(p3[0])} ${this.y(p3[1])} c`;
      }
      this.ops.push(path + " S");
      return this;
    }
    strokeHex(hex) {
      const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      this.ops.push(`${v.map(n).join(" ")} RG`);
      return this;
    }
    /** Nur die Umrisslinie des Textes (für den weißen Rand um Zahlen); Strichstärke vorher mit lineWidth. */
    textOutline(x, y, s, font, sizeMm) {
      const f = font === "bold" ? "F1" : "F2";
      this.ops.push(`q 1 j 1 J BT /${f} ${n(sizeMm * MM)} Tf 1 Tr ${this.x(x)} ${this.y(y)} Td (${encodeText(s)}) Tj ET Q`);
      return this;
    }
    strokeColor(gray2) {
      this.ops.push(`${n(gray2)} G`);
      return this;
    }
    lineWidth(mm) {
      this.ops.push(`${n(mm * MM)} w`);
      return this;
    }
    rect(x, y, w, h, mode) {
      this.ops.push(`${this.x(x)} ${this.y(y + h)} ${n(w * MM)} ${n(h * MM)} re ${mode === "fill" ? "f" : mode === "stroke" ? "S" : "B"}`);
      return this;
    }
    line(x1, y1, x2, y2) {
      this.ops.push(`${this.x(x1)} ${this.y(y1)} m ${this.x(x2)} ${this.y(y2)} l S`);
      return this;
    }
    polygon(pts) {
      const [first, ...rest] = pts;
      this.ops.push(`${this.x(first[0])} ${this.y(first[1])} m ${rest.map((p) => `${this.x(p[0])} ${this.y(p[1])} l`).join(" ")} h f`);
      return this;
    }
    /** Text mit Grundlinie bei (x, y); scaleX < 1 ergibt eine schmale Schrift. */
    text(x, y, s, font, sizeMm, scaleX = 1) {
      const f = font === "bold" ? "F1" : "F2";
      this.ops.push(`BT /${f} ${n(sizeMm * MM)} Tf ${n(scaleX * 100)} Tz ${this.x(x)} ${this.y(y)} Td (${encodeText(s)}) Tj ET`);
      return this;
    }
  };
  var PdfDocument = class {
    constructor() {
      this.pages = [];
    }
    addPage() {
      const p = new PdfPage();
      this.pages.push(p);
      return p;
    }
    /** Fertige PDF-Datei als Bytes. */
    toBytes(title = "Kreuzwortr\xE4tsel") {
      const objs = [];
      const add = (s) => objs.push(s) - 1 + 1;
      const catalog = add("");
      const pagesObj = add("");
      const fBold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
      const fReg = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
      const kids = [];
      for (const pg of this.pages) {
        const content = pg.ops.join("\n");
        const c = add(`<< /Length ${latin1Length(content)} >>
stream
${content}
endstream`);
        kids.push(
          add(
            `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${n(A4.w * MM)} ${n(A4.h * MM)}] /Resources << /Font << /F1 ${fBold} 0 R /F2 ${fReg} 0 R >> >> /Contents ${c} 0 R >>`
          )
        );
      }
      objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
      objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
      const info = add(`<< /Title (${encodeText(title)}) /Producer (Kreuzwortraetsel Creator) >>`);
      let out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
      const offsets = [];
      objs.forEach((o, i) => {
        offsets.push(latin1Length(out));
        out += `${i + 1} 0 obj
${o}
endobj
`;
      });
      const xref = latin1Length(out);
      out += `xref
0 ${objs.length + 1}
0000000000 65535 f 
`;
      for (const off of offsets) out += `${off.toString().padStart(10, "0")} 00000 n 
`;
      out += `trailer
<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>
startxref
${xref}
%%EOF
`;
      const bytes = new Uint8Array(out.length);
      for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
      return bytes;
    }
  };
  function latin1Length(s) {
    return s.length;
  }

  // src/core/svgwriter.ts
  var FONT = "Helvetica, Arial, 'Liberation Sans', sans-serif";
  var n2 = (v) => (Math.round(v * 1e3) / 1e3).toString();
  var gray = (g) => {
    const v = Math.round(g * 255);
    return `rgb(${v},${v},${v})`;
  };
  var esc2 = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  var SvgPage = class {
    constructor() {
      this.els = [];
      this.fill = "#000";
      this.stroke = "#000";
      this.lw = 0.25;
      this.strokeAttrs = () => `stroke="${this.stroke}" stroke-width="${n2(this.lw)}"`;
    }
    fillColor(g) {
      this.fill = gray(g);
      return this;
    }
    fillHex(hex) {
      this.fill = hex;
      return this;
    }
    strokeColor(g) {
      this.stroke = gray(g);
      return this;
    }
    strokeHex(hex) {
      this.stroke = hex;
      return this;
    }
    lineWidth(mm) {
      this.lw = mm;
      return this;
    }
    rect(x, y, w, h, mode) {
      const f = mode === "stroke" ? "none" : this.fill;
      const s = mode === "fill" ? 'stroke="none"' : this.strokeAttrs();
      this.els.push(`<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" fill="${f}" ${s}/>`);
      return this;
    }
    line(x1, y1, x2, y2) {
      this.els.push(`<line x1="${n2(x1)}" y1="${n2(y1)}" x2="${n2(x2)}" y2="${n2(y2)}" ${this.strokeAttrs()}/>`);
      return this;
    }
    polygon(pts) {
      this.els.push(`<polygon points="${pts.map(([x, y]) => `${n2(x)},${n2(y)}`).join(" ")}" fill="${this.fill}"/>`);
      return this;
    }
    arc(cx, cy, r, fromDeg, toDeg) {
      if (Math.abs(toDeg - fromDeg) >= 360) {
        this.els.push(`<circle cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(r)}" fill="none" ${this.strokeAttrs()}/>`);
        return this;
      }
      const pt = (d) => [cx + r * Math.cos(d * Math.PI / 180), cy + r * Math.sin(d * Math.PI / 180)];
      const [sx, sy] = pt(fromDeg);
      const [ex, ey] = pt(toDeg);
      const large = Math.abs(toDeg - fromDeg) > 180 ? 1 : 0;
      this.els.push(`<path d="M ${n2(sx)} ${n2(sy)} A ${n2(r)} ${n2(r)} 0 ${large} 1 ${n2(ex)} ${n2(ey)}" fill="none" ${this.strokeAttrs()}/>`);
      return this;
    }
    text(x, y, s, font, sizeMm, scaleX = 1) {
      const w = font === "bold" ? "bold" : "normal";
      const t = scaleX === 1 ? `translate(${n2(x)} ${n2(y)})` : `translate(${n2(x)} ${n2(y)}) scale(${n2(scaleX)} 1)`;
      this.els.push(`<text transform="${t}" font-family="${FONT}" font-weight="${w}" font-size="${n2(sizeMm)}" fill="${this.fill}">${esc2(s)}</text>`);
      return this;
    }
    textOutline(x, y, s, font, sizeMm) {
      const w = font === "bold" ? "bold" : "normal";
      this.els.push(
        `<text x="${n2(x)}" y="${n2(y)}" font-family="${FONT}" font-weight="${w}" font-size="${n2(sizeMm)}" fill="none" ${this.strokeAttrs()} stroke-linejoin="round">${esc2(s)}</text>`
      );
      return this;
    }
    /** Fertiges SVG; Ausschnitt in mm. */
    toSvg(x, y, w, h) {
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${n2(w)}mm" height="${n2(h)}mm" viewBox="${n2(x)} ${n2(y)} ${n2(w)} ${n2(h)}"><rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" fill="#fff"/>` + this.els.join("") + "</svg>";
    }
  };

  // src/ui/pdf.ts
  var PDF = {
    margin: 15,
    // Seitenrand
    maxCell: 12,
    // größte automatische Feldgröße
    minCell: 5,
    // kleinste sinnvolle Feldgröße
    titleSize: 5.5,
    // Schriftgröße Titel (mm)
    titleGap: 9,
    // Abstand Titel → Rätsel
    gridLine: 0.25,
    // Linienstärke Felder
    frameLine: 0.6,
    // Linienstärke Außenrahmen (Rechteck-Rätsel)
    clueScale: 0.82,
    // Helvetica schmal gezogen ≈ Arial Narrow
    letterSize: 20,
    // Buchstaben im Lösungsblatt (Zeichen-Einheiten, Feld = 40)
    hatchLines: 5,
    // Schraffur-Linien pro Feld (Sperrfelder)
    hatchLine: 0.18,
    // Linienstärke Schraffur
    blockGray: 0.78
    // Grauwert für graue Sperrfelder (0 = schwarz, 1 = weiß)
  };
  function printArea(p) {
    const b = puzzleArea(p);
    if (!b) return { minR: 0, minC: 0, rows: p.frame.rows, cols: p.frame.cols };
    return { minR: b.minR, minC: b.minC, rows: b.maxR - b.minR + 1, cols: b.maxC - b.minC + 1 };
  }
  function maxFitMm(p, _withTitle = true) {
    const a = printArea(p);
    void a;
    const w = A4.w - 2 * PDF.margin;
    const h = A4.h - 2 * PDF.margin - (PDF.titleGap + PDF.titleSize);
    const b = printBox(p);
    const cols = (b.x1 - b.x0) / CELL;
    const rows = (b.y1 - b.y0) / CELL;
    return Math.floor(Math.min(w / cols, h / rows) * 2) / 2;
  }
  function printBox(p) {
    const a = printArea(p);
    const b = { x0: a.minC * CELL, y0: a.minR * CELL, x1: (a.minC + a.cols) * CELL, y1: (a.minR + a.rows) * CELL };
    const row = p.solution?.display === "below" ? solutionRowFor(p) : null;
    if (row) {
      const r = solRowBox(row);
      b.x0 = Math.min(b.x0, r.x0);
      b.y0 = Math.min(b.y0, r.y0);
      b.x1 = Math.max(b.x1, r.x1);
      b.y1 = Math.max(b.y1, r.y1);
    }
    return b;
  }
  function autoCellMm(p, withTitle) {
    return Math.min(PDF.maxCell, maxFitMm(p, withTitle));
  }
  var ctx2 = document.createElement("canvas").getContext("2d");
  function measureBold(text, size) {
    ctx2.font = `bold ${size}px Arial, Helvetica, 'Liberation Sans', sans-serif`;
    return ctx2.measureText(text).width;
  }
  var measureClue = (t, size) => measureBold(t, size) * PDF.clueScale;
  function buildPdf(p, o) {
    const doc = new PdfDocument();
    const cell = o.cellMm || autoCellMm(p, !!o.title.trim());
    if (o.puzzlePage) drawPage(doc.addPage(), p, o, cell, false);
    if (o.solutionPage) drawPage(doc.addPage(), p, o, cell, true);
    return doc.toBytes(o.title.trim() || "Kreuzwortr\xE4tsel");
  }
  function drawPage(pg, p, o, cell, solution, bare = false) {
    const a = printArea(p);
    const k = cell / CELL;
    const title = o.title.trim();
    let top = PDF.margin;
    const box = printBox(p);
    const bx = (A4.w - (box.x1 - box.x0) / CELL * cell) / 2;
    const ox = bx + (a.minC * CELL - box.x0) * k;
    if (!bare && (title || solution)) {
      const t = solution ? title ? `${title} \u2013 L\xF6sung` : "L\xF6sung" : title;
      const size = PDF.titleSize;
      pg.fillColor(0).text(ox, top + size * 0.75, t, "bold", size);
      top += PDF.titleGap + size * 0.4;
    }
    const oy = top + (a.minR * CELL - box.y0) * k;
    const X = (wx) => ox + (wx - a.minC * CELL) * k;
    const Y = (wy) => oy + (wy - a.minR * CELL) * k;
    const idx = buildIndex(p);
    pg.lineWidth(PDF.gridLine).strokeColor(0);
    for (const [key2, info] of idx) {
      if (!info.letterWords.length) continue;
      const [r, c] = key2.split(",").map(Number);
      pg.fillColor(1).rect(X(c * CELL), Y(r * CELL), cell, cell, "both");
      const ch = p.letters[key2];
      if (solution && ch) {
        const size = PDF.letterSize;
        const w = measureBold(ch, size);
        pg.fillColor(0).text(X(c * CELL + CELL / 2 - w / 2), Y(r * CELL + CELL / 2 + size * 0.36), ch, "bold", size * k);
      }
    }
    const style = fillOf(p).style;
    for (const f of filledCells(p)) drawBlock(pg, X(f.c * CELL), Y(f.r * CELL), cell, style);
    pg.fillColor(0).strokeColor(0).lineWidth(PDF.gridLine);
    const sol = p.solution;
    if (sol) {
      sol.cells.forEach((c, i) => {
        if (!c) return;
        const x = X(c.c * CELL);
        const y = Y(c.r * CELL);
        if (sol.color) {
          pg.fillHex(sol.color).rect(x, y, cell, cell, "both");
          const ch = p.letters[`${c.r},${c.c}`];
          if (solution && ch) {
            const size = PDF.letterSize;
            const w = measureBold(ch, size);
            pg.fillColor(0).text(X(c.c * CELL + CELL / 2 - w / 2), Y(c.r * CELL + CELL / 2 + size * 0.36), ch, "bold", size * k);
          }
        }
        pg.strokeColor(0).lineWidth(SOL.stroke * k * 0.9);
        pg.arc(x + SOL.cx * k, y + SOL.cy * k, SOL.r * k, 0, 360);
        const num = String(i + 1);
        const nx = x + (SOL.numRight - measureBold(num, SOL.numSize)) * k;
        const ny = y + SOL.numY * k;
        const nb = solNumBox(i + 1);
        if (sol.color) pg.fillHex(sol.color);
        else pg.fillColor(1);
        pg.rect(x + nb.x * k, y + nb.y * k, nb.w * k, nb.h * k, "fill");
        pg.fillColor(0).text(nx, ny, num, "bold", SOL.numSize * k);
      });
      pg.lineWidth(PDF.gridLine).strokeColor(0);
      drawSolutionRow(pg, p, a, X, Y, k, cell, solution);
    }
    const done = /* @__PURE__ */ new Set();
    for (const w of p.words) {
      const ck = `${w.clue.r},${w.clue.c}`;
      if (done.has(ck)) continue;
      done.add(ck);
      const ws = wordsAtClue(p, w.clue);
      const split = ws.length > 1;
      const x0 = w.clue.c * CELL;
      const y0 = w.clue.r * CELL;
      pg.fillColor(0).rect(X(x0), Y(y0), cell, cell, "both");
      if (split) {
        pg.strokeColor(1).lineWidth(0.15).line(X(x0 + 3), Y(y0 + CELL / 2), X(x0 + CELL - 3), Y(y0 + CELL / 2));
        pg.strokeColor(0).lineWidth(PDF.gridLine);
      }
      ws.forEach((cw, i) => {
        const box2 = clueTextBox(split, i === 0 ? 0 : 1);
        const fit = fitClueWith(cw.text, split, measureClue);
        const lh = fit.size * 1.08;
        let lines = fit.lines.map(plainText);
        if (fit.overflow) {
          const max = Math.max(1, Math.floor(box2.h / lh));
          if (lines.length > max) lines = [...lines.slice(0, max - 1), lines[max - 1].replace(/-?$/, "") + "\u2026"];
        }
        const total = Math.min(lines.length * lh, box2.h);
        const first = y0 + box2.y + (box2.h - total) / 2 + fit.size * 0.8;
        const cx = x0 + box2.x + box2.w / 2;
        pg.fillColor(1);
        lines.forEach((l, j) => {
          const lw = measureClue(l, fit.size);
          pg.text(X(cx - lw / 2), Y(first + j * lh), l, "bold", fit.size * k, PDF.clueScale);
        });
      });
    }
    pg.strokeColor(1).lineWidth(DARK_GAP * k);
    for (const e of darkEdges(p)) {
      const x = (e.c + 1) * CELL;
      const y = (e.r + 1) * CELL;
      if (e.side === "right") pg.line(X(x), Y(e.r * CELL), X(x), Y(y));
      else pg.line(X(e.c * CELL), Y(y), X(x), Y(y));
    }
    pg.strokeColor(0).lineWidth(PDF.gridLine);
    pg.fillColor(0);
    for (const w of p.words) {
      const ws = wordsAtClue(p, w.clue);
      drawArrow(pg, w, ws.length > 1 ? ws.findIndex((x) => x.id === w.id) : -1, X, Y);
    }
    if (p.mode === "rect") {
      pg.lineWidth(PDF.frameLine).strokeColor(0).rect(ox, oy, a.cols * cell, a.rows * cell, "stroke");
    }
    return { x: X(box.x0), y: Y(box.y0), w: (box.x1 - box.x0) * k, h: (box.y1 - box.y0) * k };
  }
  var IMAGE = {
    dpi: 300,
    // Auflösung des PNG (bei der Feldgröße unten)
    cellMm: 10,
    // Feldgröße im Bild (bestimmt mit dpi die Pixelgröße)
    margin: 1,
    // weißer Rand ums Bild (mm)
    maxPx: 8e3
    // größte Kantenlänge, damit der Browser nicht streikt
  };
  function buildSvg(p, solution) {
    const pg = new SvgPage();
    const o = { title: "", puzzlePage: true, solutionPage: solution, cellMm: IMAGE.cellMm };
    const r = drawPage(pg, p, o, IMAGE.cellMm, solution, true);
    const m = IMAGE.margin;
    const w = r.w + 2 * m;
    const h = r.h + 2 * m;
    return { svg: pg.toSvg(r.x - m, r.y - m, w, h), wMm: w, hMm: h };
  }
  function renderPng(p, solution) {
    const { svg, wMm, hMm } = buildSvg(p, solution);
    let scale = IMAGE.dpi / 25.4;
    scale = Math.min(scale, IMAGE.maxPx / Math.max(wMm, hMm));
    const W = Math.round(wMm * scale);
    const H = Math.round(hMm * scale);
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const g = c.getContext("2d");
        g.fillStyle = "#fff";
        g.fillRect(0, 0, W, H);
        g.drawImage(img, 0, 0, W, H);
        c.toBlob((b) => b ? resolve(b) : reject(new Error("PNG fehlgeschlagen")), "image/png");
      };
      img.onerror = () => reject(new Error("SVG konnte nicht gezeichnet werden"));
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    });
  }
  function downloadBlob(blob, filename) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2e3);
  }
  function drawBlock(pg, x, y, s, style) {
    pg.strokeColor(0).lineWidth(PDF.gridLine);
    if (style === "black") return void pg.fillColor(0).rect(x, y, s, s, "both");
    if (style === "gray") return void pg.fillColor(PDF.blockGray).rect(x, y, s, s, "both");
    pg.fillColor(1).rect(x, y, s, s, "both");
    pg.lineWidth(PDF.hatchLine);
    const step = s / PDF.hatchLines;
    for (let i = 1; i < 2 * PDF.hatchLines; i++) {
      const t = i * step;
      pg.line(x + Math.min(t, s), y + Math.max(0, t - s), x + Math.max(0, t - s), y + Math.min(t, s));
    }
    pg.lineWidth(PDF.gridLine);
  }
  function drawSolutionRow(pg, p, a, X, Y, k, cell, solution) {
    void a;
    const row = solutionRowFor(p);
    if (!row) return;
    const color = p.solution?.color ?? null;
    if (row.label) {
      const l = row.label;
      if (l.inline) {
        if (color) pg.fillHex(color);
        else pg.fillColor(0.89);
        pg.rect(X(l.x), Y(l.y), cell, cell, "both");
        const fit = fitClueWith(l.text, false, measureClue);
        const lh = fit.size * 1.08;
        const box = clueTextBox(false, 0);
        const first = l.y + box.y + (box.h - Math.min(fit.lines.length * lh, box.h)) / 2 + fit.size * 0.8;
        pg.fillColor(0);
        fit.lines.map(plainText).forEach((line, j) => pg.text(X(l.x + 3), Y(first + j * lh), line, "bold", fit.size * k, PDF.clueScale));
      } else {
        const size = 14;
        const w = measureBold(l.text, size);
        pg.fillColor(0).text(X(l.x + l.w - 8 - w), Y(l.y + CELL / 2 + 5), l.text, "bold", size * k);
      }
    }
    for (const bx of row.boxes) {
      if (color) pg.fillHex(color);
      else pg.fillColor(1);
      pg.rect(X(bx.x), Y(bx.y), cell, cell, "both");
      pg.fillColor(0).text(X(bx.x + SOL.boxNumX), Y(bx.y + SOL.boxNumY), String(bx.n), "bold", SOL.boxNumSize * k);
      const ch = p.solution?.target[bx.n - 1] || bx.letter;
      if (solution && ch) {
        const size = PDF.letterSize;
        const w = measureBold(ch, size);
        pg.text(X(bx.x + CELL / 2 - w / 2), Y(bx.y + CELL / 2 + size * 0.36), ch, "bold", size * k);
      }
    }
  }
  function drawArrow(pg, w, half, X, Y) {
    const s = startPos(w);
    const x = s.c * CELL;
    const y = s.r * CELL;
    const T = 4.2;
    const L = 6.5;
    const tri = (pts) => pg.polygon(pts.map(([px, py]) => [X(px), Y(py)]));
    const bar = (bx, by, bw, bh) => pg.rect(X(bx), Y(by), X(bx + bw) - X(bx), Y(by + bh) - Y(by), "fill");
    if (isStraight(w)) {
      if (w.dir === "across") {
        const yc = half === 0 ? y + CELL / 4 : half === 1 ? y + 3 * CELL / 4 : y + CELL / 2;
        tri([[x, yc - T], [x + L, yc], [x, yc + T]]);
      } else {
        const xc = x + CELL / 2;
        tri([[xc - T, y], [xc + T, y], [xc, y + L]]);
      }
      return;
    }
    const a = 2.5;
    const lw = 1.4;
    const m = CELL / 2;
    switch (w.start) {
      case "below":
        bar(x + a, y, lw, m);
        tri([[x + a, y + m - T], [x + a + L, y + m], [x + a, y + m + T]]);
        break;
      case "above":
        bar(x + a, y + m, lw, m);
        tri([[x + a, y + m - T], [x + a + L, y + m], [x + a, y + m + T]]);
        break;
      case "right":
        bar(x, y + a, m, lw);
        tri([[x + m - T, y + a], [x + m + T, y + a], [x + m, y + a + L]]);
        break;
      case "left":
        bar(x + m, y + a, m, lw);
        tri([[x + m - T, y + a], [x + m + T, y + a], [x + m, y + a + L]]);
        break;
    }
  }
  function downloadPdf(bytes, name) {
    const blob = new Blob([bytes], { type: "application/pdf" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2e3);
  }

  // src/ui/storage.ts
  var PUZZLE_KEY = "kwr.puzzle.v1";
  var SETTINGS_KEY = "kwr.settings.v1";
  var DEFAULT_SETTINGS = {
    validate: true,
    progress: true,
    openRuns: true,
    autoClue: false,
    forced: true,
    panelOpen: true,
    onlyIncomplete: false
  };
  function read(k) {
    try {
      const s = localStorage.getItem(k);
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  }
  function write(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
    }
  }
  var loadPuzzle = () => {
    const p = read(PUZZLE_KEY);
    return isPuzzle(p) ? p : null;
  };
  var savePuzzle = (p) => write(PUZZLE_KEY, p);
  var loadSettings = () => ({ ...DEFAULT_SETTINGS, ...read(SETTINGS_KEY) ?? {} });
  var saveSettings = (s) => write(SETTINGS_KEY, s);
  function downloadPuzzle(p, name = "kreuzwortraetsel") {
    const blob = new Blob([JSON.stringify(p, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1e3);
  }
  async function readPuzzleFile(file) {
    const data = JSON.parse(await file.text());
    if (!isPuzzle(data)) throw new Error("Keine g\xFCltige R\xE4tseldatei");
    return data;
  }

  // src/ui/editor.ts
  var DEFAULT_ROWS = 20;
  var DEFAULT_COLS = 15;
  var DEFAULT_MODE = "free";
  var ZOOM_MIN = 0.25;
  var ZOOM_MAX = 5;
  var LETTER_HINT = "Buchstaben tippen \xB7 Leertaste/Tab: Feld \xFCberspringen \xB7 Shift+Tab: zur\xFCck \xB7 Enter: fertig \xB7 Esc: Wort verwerfen";
  var SELECT_HINT = "Am markierten Fragek\xE4stchen ziehen oder Pfeiltasten: verschieben \xB7 Entf: l\xF6schen \xB7 Strg + C / X / V \xB7 Esc: Auswahl aufheben";
  var HINT = "Ziehen: Wort anlegen \xB7 Klick auf Fragek\xE4stchen: ausw\xE4hlen \xB7 Doppelklick: Frage bearbeiten \xB7 Doppelklick auf leeres Feld: sperren \xB7 Leertaste + Ziehen: verschieben \xB7 Strg + Mausrad: zoomen";
  var Editor = class {
    constructor(el) {
      this.el = el;
      this.history = new History();
      this.view = { s: 1, tx: 0, ty: 0 };
      this.selWordId = null;
      /** alle markierten Wörter (enthält selWordId) */
      this.selIds = /* @__PURE__ */ new Set();
      this.clip = null;
      this.lastCell = null;
      this.pasteTimer = 0;
      /** Wort, für das Vorschläge trotz 0 bekannter Buchstaben angefordert wurden */
      this.sugExpandedFor = null;
      this.ghost = [];
      /** Modus „Felder wählen“ fürs Lösungswort */
      /** Lösungswort: Index des Buchstabens, dem gerade ein Feld zugeordnet wird */
      this.solActive = null;
      this.solCandidates = [];
      this.genUsed = false;
      this.cursor = null;
      this.entry = null;
      this.drag = null;
      this.spaceDown = false;
      this.clueOpen = false;
      this.clueOriginal = "";
      this.clueRecorded = false;
      this.statusTimer = 0;
      this.flashUntil = 0;
      this.saveTimer = 0;
      this.lastClick = null;
      this.proposals = [];
      /** Pflicht-Fragekästchen (wird bei jedem Zeichnen neu berechnet) */
      this.forced = [];
      /** Leertaste wurde während des Haltens zum Verschieben benutzt */
      this.spacePanned = false;
      /** Rechteck-Modus: Schloss aufgesperrt → Rahmen auch links/oben veränderbar */
      this.frameUnlocked = false;
      this.lockHover = false;
      this.forcedHover = false;
      // =====================================================================
      // PanelHost
      // =====================================================================
      this.getPuzzle = () => this.p;
      this.getSelectedId = () => this.selWordId;
      this.getValidate = () => this.settings.validate;
      this.getOnlyIncomplete = () => this.settings.onlyIncomplete;
      this.setOnlyIncomplete = (v) => {
        this.settings.onlyIncomplete = v;
        saveSettings(this.settings);
        this.render();
      };
      this.jumpToWord = (id) => {
        const w = findWord(this.p, id);
        if (!w) return;
        if (this.entry || this.clueOpen) this.finishEntry();
        this.setSingle(id);
        this.cursor = wordCells(w)[0];
        this.ensureVisible(w);
        this.render();
        this.el.canvas.focus({ preventScroll: true });
      };
      this.beginClueEdit = (id) => {
        this.history.record(this.p);
        if (this.selWordId !== id) {
          this.setSingle(id);
          this.cursor = null;
        }
      };
      this.setClueText = (id, text) => {
        const w = findWord(this.p, id);
        if (!w) return;
        w.text = text;
        this.changed();
      };
      this.p = loadPuzzle() ?? newPuzzle(DEFAULT_ROWS, DEFAULT_COLS, DEFAULT_MODE);
      this.settings = loadSettings();
      this.el.svg.insertAdjacentHTML("afterbegin", gridPatternDefs());
      this.panel = new Panel(el.panel, this);
      this.clueSug = new ClueSuggestions(() => {
        const w = findWord(this.p, this.selWordId);
        if (this.clueOpen && w) this.updateClueSugs(w);
      });
      this.el.clueEditor.querySelector("#clue-sugs").addEventListener("pointerdown", (e) => e.preventDefault());
      this.el.clueEditor.querySelector("#clue-sugs").addEventListener("click", (e) => {
        const b = e.target.closest("button[data-text]");
        if (!b) return;
        this.el.clueInput.value = b.dataset.text;
        this.onClueInput();
        const i = this.el.clueInput.value.indexOf("\u2026");
        if (i >= 0) this.el.clueInput.setSelectionRange(i, i + 1);
        this.el.clueInput.focus();
      });
      this.solPanel = new SolutionPanel(el.panel, {
        getPuzzle: () => this.p,
        updateSolution: (fn, record) => this.updateSolution(fn, record),
        enableSolution: (on) => this.enableSolution(on),
        activeIndex: () => this.solActive,
        setActive: (i) => this.setSolActive(i),
        autoAssign: () => this.autoAssignSolution(),
        undoRedo: (redo) => this.action(redo ? "redo" : "undo"),
        jumpToCell: (pos) => this.ensureVisibleCell(pos)
        // nur hinscrollen, keine Auswahl
      });
      this.suggest = new SuggestBar(el.suggest, {
        pick: (e) => this.pickSuggestion(e),
        hover: (e) => this.hoverSuggestion(e),
        expand: () => {
          this.sugExpandedFor = this.selWordId;
          this.render();
        },
        setLength: (len) => this.setWordLength(len),
        dictionaryReady: () => this.render()
      });
      this.bind();
      this.applySettings();
      requestAnimationFrame(() => {
        this.fitView();
        this.render();
      });
      loadHyphenation(() => this.render());
    }
    // =====================================================================
    // Zeichnen
    // =====================================================================
    render() {
      const sel = findWord(this.p, this.selWordId);
      if (!sel) this.setSingle(null);
      for (const id of [...this.selIds]) if (!findWord(this.p, id)) this.selIds.delete(id);
      if (this.selWordId) this.selIds.add(this.selWordId);
      const sol = this.p.solution;
      if (this.solActive !== null && (!sol || this.solActive >= sol.target.length)) this.solActive = null;
      this.solCandidates = this.solActive !== null ? candidatesFor(this.p, sol.target[this.solActive], this.solActive) : [];
      const sug = this.suggestState();
      if (!sug) this.ghost = [];
      const fixedKeys = /* @__PURE__ */ new Set();
      if (this.entry?.isNew && this.entry.phase === "letters" && sel) {
        const cells = wordCells(sel);
        this.entry.fixed.forEach((i) => cells[i] && fixedKeys.add(posKey(cells[i])));
      }
      let preview = null;
      if (this.drag?.kind === "create" && this.drag.shape && this.drag.result) {
        const extra = [];
        for (const x of this.drag.merge?.ok ? this.drag.merge.extended : []) {
          const w = findWord(this.p, x.id);
          if (w) extra.push(...wordCells({ ...w, length: x.to }).slice(x.from));
        }
        preview = { shape: this.drag.shape, ok: this.drag.result.ok, badCells: this.drag.result.badCells, extraCells: extra };
      }
      if (this.drag?.kind === "length" && this.drag.shape && this.drag.result) {
        const extra = [];
        for (const x of this.drag.merge?.ok ? this.drag.merge.extended : []) {
          const ew = findWord(this.p, x.id);
          if (ew) extra.push(...wordCells({ ...ew, length: x.to }).slice(x.from));
        }
        preview = { shape: this.drag.shape, ok: this.drag.result.ok, badCells: this.drag.result.badCells, extraCells: extra };
      }
      const rect2 = this.p.mode === "rect";
      this.proposals = rect2 && this.settings.openRuns ? openRuns(this.p).map((run) => ({ run, option: clueOptions(this.p, run)[0] ?? null })) : [];
      const stats = rect2 && this.settings.progress ? frameStats(this.p) : null;
      this.forced = rect2 && this.settings.forced ? forcedClueCells(this.p) : [];
      let framePreview = null;
      if (this.drag?.kind === "frame") framePreview = this.drag.frame;
      else if (rect2 && preview?.ok) {
        const g = { ...this.p, words: [...this.p.words, { ...preview.shape, id: "_", text: "" }] };
        const b = wordBounds(g);
        const top = Math.min(0, b.minR);
        const left = Math.min(0, b.minC);
        const bottom = Math.max(this.p.frame.rows, b.maxR + 1);
        const right = Math.max(this.p.frame.cols, b.maxC + 1);
        if (top < 0 || left < 0 || bottom > this.p.frame.rows || right > this.p.frame.cols) {
          framePreview = { top, left, rows: bottom - top, cols: right - left };
        }
      }
      const reason = this.drag && (this.drag.kind === "create" || this.drag.kind === "length") ? this.drag.result?.reason : void 0;
      const mv = this.drag?.kind === "move" && this.drag.result ? this.drag : null;
      const mq = this.drag?.kind === "marquee" ? this.drag : null;
      const shownIds = mv ? new Set(mv.words.map((w) => w.id)) : mq ? mq.ids : this.selIds;
      this.el.world.innerHTML = renderWorld({
        p: mv ? mv.result.puzzle : this.p,
        selWordId: this.selWordId,
        selIds: shownIds,
        moveBad: mv ? mv.result.bad : [],
        conflicts: mv ? mv.result.conflicts : [],
        ghost: this.ghost,
        forced: this.forced,
        solCandidates: this.solCandidates,
        solActiveCell: this.solActive !== null ? sol?.cells[this.solActive] ?? null : null,
        moveBadExtra: this.drag?.kind === "solrow" ? this.drag.bad : [],
        marquee: mq ? { x: Math.min(mq.a.x, mq.b.x), y: Math.min(mq.a.y, mq.b.y), w: Math.abs(mq.a.x - mq.b.x), h: Math.abs(mq.a.y - mq.b.y) } : null,
        cursor: this.cursor,
        fixedKeys,
        preview,
        validate: this.settings.validate,
        showHandle: !!sel && this.selIds.size <= 1 && !this.drag && !this.entry,
        holes: stats?.holes ?? null,
        proposals: this.proposals,
        framePreview,
        frameFlash: reason === FRAME_FIXED_MSG,
        frameUnlocked: this.frameUnlocked,
        showFrameHandles: !this.entry && this.drag?.kind !== "create"
      });
      this.applyTransform();
      this.updateProgress(stats);
      this.solPanel.update();
      this.el.canvas.classList.toggle("sol-picking", this.solActive !== null);
      this.suggest.update(sug);
      this.panel.update();
      this.updateChrome();
      if (this.clueOpen) this.positionClueEditor();
    }
    applyTransform() {
      const { s, tx, ty } = this.view;
      this.el.world.setAttribute("transform", `translate(${tx} ${ty}) scale(${s})`);
      this.el.zoomLabel.textContent = `${Math.round(s * 100)} %`;
    }
    // =====================================================================
    // Wortvorschläge
    // =====================================================================
    /** Vorschläge nur für das gerade bearbeitete, unvollständige Wort. */
    suggestState() {
      const w = findWord(this.p, this.selWordId);
      if (!w || this.drag || this.selIds.size > 1) return null;
      if (!this.cursor && !this.entry) return null;
      const pattern = wordLetters(this.p, w);
      if (pattern.every((l) => l)) return null;
      const known = pattern.filter(Boolean).length;
      const collapsed = known === 0 && this.sugExpandedFor !== w.id;
      const cells = wordCells(w);
      const size = CELL * this.view.s;
      const r = this.el.svg.getBoundingClientRect();
      const sx = (c) => c * size + this.view.tx;
      const sy = (rr) => rr * size + this.view.ty;
      const bw = 214;
      const bh = this.el.suggest.offsetHeight || 320;
      const first = cells[0];
      const last = cells[cells.length - 1];
      const options = w.dir === "across" ? [
        { x: sx(first.c), y: sy(first.r + 1) + 8 },
        // darunter
        { x: sx(first.c), y: sy(first.r) - bh - 8 }
        // darüber
      ] : [
        { x: sx(first.c + 1) + 8, y: sy(first.r) },
        // rechts
        { x: sx(first.c) - bw - 8, y: sy(first.r) }
        // links
      ];
      const idx = buildIndex(this.p);
      const covered = (o) => {
        let n3 = 0;
        const c0 = Math.floor((o.x - this.view.tx) / size);
        const c1 = Math.floor((o.x + bw - this.view.tx) / size);
        const r0 = Math.floor((o.y - this.view.ty) / size);
        const r1 = Math.floor((o.y + bh - this.view.ty) / size);
        for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) if (idx.has(`${rr},${cc}`)) n3++;
        if (o.x < 0 || o.y < 0 || o.x + bw > r.width || o.y + bh > r.height) n3 += 1e3;
        return n3;
      };
      void last;
      const best = options.reduce((a, b) => covered(b) < covered(a) ? b : a);
      const x = clamp(best.x, 8, Math.max(8, r.width - bw - 8));
      const y = clamp(best.y, 8, Math.max(8, r.height - 120));
      const exclude = /* @__PURE__ */ new Set();
      for (const o of this.p.words) if (o.id !== w.id && isComplete(this.p, o)) exclude.add(wordLetters(this.p, o).join(""));
      const alts = [];
      if (this.suggest.dict && !collapsed) {
        for (let len = Math.max(2, w.length - 3); len <= w.length + 3; len++) {
          if (len === w.length) continue;
          const shape = { clue: w.clue, start: w.start, dir: w.dir, length: len, id: w.id };
          if (!checkPlacement(this.p, shape, { frameUnlocked: this.frameUnlocked }).ok) continue;
          const pat = wordCells(shape).map((c) => getLetter(this.p, c));
          const count = this.suggest.dict.has(pat, exclude);
          if (count) alts.push({ len, count });
        }
      }
      return { wordId: w.id, pattern, x, y, collapsed, keys: !!this.cursor, exclude, alts };
    }
    pickSuggestion(e) {
      const w = findWord(this.p, this.selWordId);
      if (!w) return;
      const cells = wordCells(w);
      if (!this.entry?.isNew) this.history.record(this.p);
      cells.forEach((c, i) => {
        if (!getLetter(this.p, c)) setLetter(this.p, c, e.letters[i]);
      });
      this.ghost = [];
      this.flash(`\u201E${e.display}\u201C \xFCbernommen`);
      if (this.entry?.isNew && this.entry.phase === "letters") {
        this.finishEntry();
        this.changed();
      } else {
        if (!this.entry) this.cursor = null;
        this.changed();
      }
    }
    hoverSuggestion(e) {
      const w = findWord(this.p, this.selWordId);
      this.ghost = [];
      if (e && w) {
        wordCells(w).forEach((c, i) => {
          if (!getLetter(this.p, c)) this.ghost.push({ pos: c, ch: e.letters[i] });
        });
      }
      this.render();
    }
    /** „Auch mit n Buchstaben“ */
    setWordLength(len) {
      const w = findWord(this.p, this.selWordId);
      if (!w) return;
      if (!this.entry?.isNew) this.history.record(this.p);
      w.length = len;
      pruneLetters(this.p);
      this.normalizeRect();
      const cells = wordCells(w);
      if (this.entry?.isNew) this.entry.fixed = fixedIndices(this.p, w);
      if (this.cursor && !cells.some((c) => c.r === this.cursor.r && c.c === this.cursor.c)) {
        this.cursor = cells.find((c) => !getLetter(this.p, c)) ?? cells[0];
      }
      this.changed();
    }
    updateProgress(st) {
      const el = this.el.progress;
      el.hidden = !st;
      if (!st) return;
      const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
      const open = this.proposals.length;
      el.innerHTML = `
      <div class="prog-row"><span>Gef\xFCllt</span><b>${pct(st.filled, st.total)} %</b></div>
      <div class="prog-bar"><i style="width:${pct(st.filled, st.total)}%"></i></div>
      <div class="prog-row"><span>Doppelt gepr\xFCft</span><b>${pct(st.checked, st.letters)} %</b></div>
      <div class="prog-row"><span>L\xF6cher</span><b>${st.holes.length}</b></div>
      ${this.settings.openRuns ? `<div class="prog-row"><span>Offene Reihen</span><b>${open}</b></div>` : ""}
      ${this.settings.forced ? `<div class="prog-row"><span>Pflicht-Fragek\xE4stchen</span><b>${this.forced.length}</b></div>` : ""}`;
    }
    updateChrome() {
      const q = (a) => document.querySelector(`[data-action="${a}"]`);
      q("mode-free").classList.toggle("on", this.p.mode === "free");
      q("mode-rect").classList.toggle("on", this.p.mode === "rect");
      this.el.helpersMenu.classList.toggle("free-mode", this.p.mode === "free");
      const fill = fillOf(this.p);
      this.fillMenu.querySelectorAll("[data-fill-style]").forEach((b) => b.classList.toggle("on", b.dataset.fillStyle === fill.style));
      this.fillMenu.querySelectorAll('input[name="fill-auto"]').forEach((r) => r.checked = r.value === fill.auto);
      this.fillMenu.classList.toggle("rect-mode", this.p.mode === "rect");
      q("undo").disabled = !this.history.canUndo;
      q("redo").disabled = !this.history.canRedo;
      q("delete").disabled = this.selIds.size === 0;
      const n3 = this.p.words.length;
      const open = this.settings.validate ? this.p.words.filter((w) => wordIssues(this.p, w).length).length : 0;
      this.el.stats.textContent = `${n3} ${n3 === 1 ? "Wort" : "W\xF6rter"}${this.settings.validate && open ? ` \xB7 ${open} mit Hinweisen` : ""} \xB7 Rahmen ${this.p.frame.cols} \xD7 ${this.p.frame.rows}`;
    }
    /** Liegt der Punkt auf der Lösungszeile unter dem Rätsel? */
    solBelowHit(pt) {
      if (this.p.solution?.display !== "below") return false;
      const row = solutionRowFor(this.p);
      if (!row || !row.boxes.length) return false;
      const xs = row.boxes.map((b) => b.x);
      const x0 = Math.min(...xs, row.label ? row.label.x : Infinity);
      const y0 = row.boxes[0].y;
      return pt.x >= x0 && pt.x <= Math.max(...xs) + CELL && pt.y >= y0 && pt.y <= y0 + CELL;
    }
    closeMenus() {
      document.querySelectorAll(".menu").forEach((m) => m.hidden = true);
    }
    fileBase() {
      const t = (this.p.title ?? "").trim() || "Kreuzwortraetsel";
      return t.replace(/[^\p{L}\p{N} ._-]+/gu, "").replace(/\s+/g, "-");
    }
    /** Rätsel/Lösung als PNG in die Zwischenablage; geht das nicht, wird das Bild heruntergeladen. */
    async copyImage(solution) {
      if (this.entry || this.clueOpen) this.finishEntry();
      const what = solution ? "L\xF6sung" : "R\xE4tsel";
      const png = renderPng(this.p, solution);
      try {
        if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("keine Zwischenablage");
        await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
        this.flash(`${what} als Bild kopiert \u2013 z. B. in Word mit Strg + V einf\xFCgen`, 4500);
      } catch {
        try {
          downloadBlob(await png, `${this.fileBase()}${solution ? "-loesung" : ""}.png`);
          this.flash("Zwischenablage hier nicht verf\xFCgbar \u2013 das Bild wurde stattdessen heruntergeladen", 6e3);
        } catch {
          this.flash("Bild konnte nicht erstellt werden");
        }
      }
    }
    get fillMenu() {
      return document.getElementById("fill-menu");
    }
    setFill(part) {
      const cur = fillOf(this.p);
      const next = { ...cur, ...part };
      if (next.style === cur.style && next.auto === cur.auto) return;
      this.history.record(this.p);
      this.p.fill = next;
      this.changed();
    }
    /** Doppelklick auf ein leeres Feld: Sperrfeld setzen bzw. wieder freigeben. */
    toggleBlock(pos) {
      if (this.p.mode === "rect" && !inFrame(this.p, pos)) {
        this.flash("Sperrfelder gibt es nur innerhalb des Rahmens");
        return;
      }
      const k = posKey(pos);
      if (!explicitBlocked(this.p).has(k) && autoFilled(this.p).has(k)) {
        this.flash("Dieses Feld wird schon automatisch gef\xFCllt (Men\xFC \u201ELeerfelder\u201C)");
        return;
      }
      this.history.record(this.p);
      const on = toggleBlocked(this.p, pos);
      this.flash(on ? "Feld gesperrt \u2013 wird gef\xFCllt gedruckt. Doppelklick gibt es wieder frei." : "Sperrfeld aufgehoben", 3500);
      this.changed();
    }
    changed() {
      pruneBlocked(this.p);
      clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => {
        savePuzzle(this.p);
        this.clueSug.remember(
          this.p.words.filter((w) => w.text.trim() && isComplete(this.p, w)).map((w) => [wordLetters(this.p, w).join(""), w.text])
        );
      }, 250);
      this.render();
    }
    flash(msg, ms = 2500) {
      this.el.status.textContent = msg;
      this.el.status.classList.add("flash");
      this.flashUntil = performance.now() + ms;
      clearTimeout(this.statusTimer);
      this.statusTimer = window.setTimeout(() => this.showHint(HINT, true), ms);
    }
    /** Hinweise überschreiben eine gerade angezeigte Meldung nicht. */
    showHint(text = HINT, force = false) {
      if (!force && performance.now() < this.flashUntil) return;
      this.el.status.textContent = text;
      this.el.status.classList.remove("flash");
    }
    // =====================================================================
    // Ansicht
    // =====================================================================
    toWorld(clientX, clientY) {
      const r = this.el.svg.getBoundingClientRect();
      return { x: (clientX - r.left - this.view.tx) / this.view.s, y: (clientY - r.top - this.view.ty) / this.view.s };
    }
    toCell(clientX, clientY) {
      const w = this.toWorld(clientX, clientY);
      return { r: Math.floor(w.y / CELL), c: Math.floor(w.x / CELL) };
    }
    fitView() {
      const b = contentBounds(this.p);
      const r = this.el.svg.getBoundingClientRect();
      const w = (b.maxC - b.minC + 3) * CELL;
      const h = (b.maxR - b.minR + 3) * CELL;
      const s = clamp(Math.min(r.width / w, r.height / h), ZOOM_MIN, ZOOM_MAX);
      this.view.s = s;
      this.view.tx = r.width / 2 - (b.minC + b.maxC + 1) / 2 * CELL * s;
      this.view.ty = r.height / 2 - (b.minR + b.maxR + 1) / 2 * CELL * s;
      this.applyTransform();
      if (this.clueOpen) this.positionClueEditor();
    }
    zoomBy(factor, sx, sy) {
      const r = this.el.svg.getBoundingClientRect();
      const cx = sx ?? r.width / 2;
      const cy = sy ?? r.height / 2;
      const s = clamp(this.view.s * factor, ZOOM_MIN, ZOOM_MAX);
      const k = s / this.view.s;
      this.view.tx = cx - (cx - this.view.tx) * k;
      this.view.ty = cy - (cy - this.view.ty) * k;
      this.view.s = s;
      this.applyTransform();
      if (this.clueOpen) this.positionClueEditor();
    }
    /** Ansicht verschieben, falls das Wort nicht ganz sichtbar ist. */
    ensureVisible(w) {
      const r = this.el.svg.getBoundingClientRect();
      const cells = [w.clue, ...wordCells(w)];
      const xs = cells.map((c) => c.c * CELL * this.view.s + this.view.tx);
      const ys = cells.map((c) => c.r * CELL * this.view.s + this.view.ty);
      const size = CELL * this.view.s;
      const minX = Math.min(...xs), maxX = Math.max(...xs) + size;
      const minY = Math.min(...ys), maxY = Math.max(...ys) + size;
      const m = 16;
      if (minX >= m && maxX <= r.width - m && minY >= m && maxY <= r.height - m) return;
      this.view.tx += r.width / 2 - (minX + maxX) / 2;
      this.view.ty += r.height / 2 - (minY + maxY) / 2;
      this.applyTransform();
    }
    // =====================================================================
    // Maus
    // =====================================================================
    bind() {
      const svg = this.el.svg;
      svg.addEventListener("pointerdown", (e) => this.onPointerDown(e));
      svg.addEventListener("pointermove", (e) => this.onPointerMove(e));
      svg.addEventListener("pointerup", (e) => this.onPointerUp(e));
      svg.addEventListener("pointercancel", () => {
        this.drag = null;
        this.render();
      });
      svg.addEventListener("wheel", (e) => this.onWheel(e), { passive: false });
      svg.addEventListener("contextmenu", (e) => e.preventDefault());
      window.addEventListener("resize", () => this.render());
      document.addEventListener("keydown", (e) => this.onKeyDown(e));
      const inField = (t) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;
      document.addEventListener("copy", (e) => {
        if (inField(e.target) || !this.selIds.size) return;
        const clip = this.copySelection();
        if (clip) {
          e.clipboardData?.setData("text/plain", JSON.stringify(clip));
          e.preventDefault();
        }
      });
      document.addEventListener("cut", (e) => {
        if (inField(e.target) || !this.selIds.size) return;
        const clip = this.copySelection();
        if (clip) {
          e.clipboardData?.setData("text/plain", JSON.stringify(clip));
          e.preventDefault();
          this.deleteSelection("Ausgeschnitten");
        }
      });
      document.addEventListener("paste", (e) => {
        if (inField(e.target)) return;
        clearTimeout(this.pasteTimer);
        try {
          const data = JSON.parse(e.clipboardData?.getData("text/plain") ?? "");
          if (isClip(data)) {
            e.preventDefault();
            this.pasteClip(data);
            return;
          }
        } catch {
        }
        if (this.clip) this.pasteClip(this.clip);
      });
      document.addEventListener("keyup", (e) => {
        if (e.key === " " && this.spaceDown) {
          this.spaceDown = false;
          this.el.canvas.classList.remove("panning");
          if (!this.spacePanned && this.cursor) this.skip(1);
        }
      });
      const ta = this.el.clueInput;
      ta.addEventListener("input", () => this.onClueInput());
      ta.addEventListener("keydown", (e) => this.onClueKey(e));
      ta.addEventListener("blur", () => {
        if (this.clueOpen) this.confirmClue(false);
      });
      document.querySelectorAll("[data-action]").forEach(
        (b) => b.addEventListener("click", () => this.action(b.dataset.action))
      );
      document.querySelectorAll("[data-setting]").forEach(
        (cb) => cb.addEventListener("change", () => {
          const k = cb.dataset.setting;
          this.settings[k] = cb.checked;
          saveSettings(this.settings);
          this.render();
        })
      );
      this.el.fileInput.addEventListener("change", () => this.importFile());
      this.fillMenu.querySelectorAll("[data-fill-style]").forEach(
        (b) => b.addEventListener("click", () => this.setFill({ style: b.dataset.fillStyle }))
      );
      this.fillMenu.querySelectorAll('input[name="fill-auto"]').forEach(
        (r) => r.addEventListener("change", () => r.checked && this.setFill({ auto: r.value }))
      );
      document.addEventListener("pointerdown", (e) => {
        document.querySelectorAll(".menu").forEach((m) => {
          if (!m.hidden && !m.parentElement.contains(e.target)) m.hidden = true;
        });
      });
    }
    onPointerDown(e) {
      if (this.clueOpen) this.confirmClue(false);
      const svg = this.el.svg;
      if (e.button === 1 || e.button === 0 && this.spaceDown) {
        e.preventDefault();
        this.drag = { kind: "pan", x: e.clientX, y: e.clientY, tx: this.view.tx, ty: this.view.ty };
        if (this.spaceDown) this.spacePanned = true;
        svg.setPointerCapture(e.pointerId);
        this.el.canvas.classList.add("panning");
        return;
      }
      if (e.button !== 0) return;
      const wpt = this.toWorld(e.clientX, e.clientY);
      if (this.p.mode === "rect" && !this.entry && this.lockHit(wpt)) {
        this.frameUnlocked = !this.frameUnlocked;
        this.flash(
          this.frameUnlocked ? "Rahmen entsperrt: jetzt auch links und oben ver\xE4nderbar. Klick aufs Schloss sperrt wieder." : "Rahmen gesperrt: links und oben fix",
          4e3
        );
        this.render();
        return;
      }
      if (!this.entry) {
        const edge = this.frameHandleAt(wpt);
        if (edge) {
          this.drag = { kind: "frame", edge, frame: { top: 0, left: 0, ...this.p.frame } };
          svg.setPointerCapture(e.pointerId);
          return;
        }
      }
      const sel = findWord(this.p, this.selWordId);
      if (sel && !this.entry) {
        const h = handlePos(sel);
        const hit = Math.max(9, 12 / this.view.s);
        if (Math.hypot(wpt.x - h.x, wpt.y - h.y) <= hit) {
          this.drag = { kind: "length", wordId: sel.id, shape: null, result: null };
          svg.setPointerCapture(e.pointerId);
          return;
        }
      }
      if (!this.entry && this.solBelowHit(wpt)) {
        const s = this.p.solution;
        const now = performance.now();
        if (this.lastClick?.id === "solbelow" && now - this.lastClick.t < 450) {
          this.lastClick = null;
          if (s.offset) {
            this.history.record(this.p);
            delete s.offset;
            this.flash("L\xF6sungszeile wieder rechtsb\xFCndig unter dem R\xE4tsel");
            this.changed();
          }
          return;
        }
        this.lastClick = { id: "solbelow", t: now };
        this.drag = { kind: "solbelow", a: wpt, orig: { ...s.offset ?? { x: 0, y: 0 } }, moved: false };
        svg.setPointerCapture(e.pointerId);
        return;
      }
      const cell = this.toCell(e.clientX, e.clientY);
      const half = wpt.y - cell.r * CELL < CELL / 2 ? 0 : 1;
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        if (this.entry) this.finishEntry();
        this.cursor = null;
        this.drag = { kind: "marquee", a: wpt, b: wpt, start: cell, half, ids: new Set(this.selIds) };
        svg.setPointerCapture(e.pointerId);
        return;
      }
      if (this.entry?.isNew && this.entry.phase === "letters") {
        const w = findWord(this.p, this.entry.wordId);
        if (w && wordCells(w).some((c) => c.r === cell.r && c.c === cell.c)) {
          this.cursor = cell;
          this.render();
          return;
        }
      }
      if (this.entry) this.finishEntry();
      const info = buildIndex(this.p).get(posKey(cell));
      if (info && info.letterWords.length && (e.altKey || this.solActive !== null)) {
        e.preventDefault();
        this.solutionClick(cell);
        return;
      }
      if (info && info.letterWords.length) {
        this.placeCursor(cell);
        return;
      }
      const inl = this.p.solution?.display === "inline" ? this.p.solution.inline : void 0;
      if (inl && inl.r === cell.r && inl.c === cell.c) {
        this.drag = { kind: "solrow", start: cell, orig: { ...inl }, ok: true, bad: [] };
        svg.setPointerCapture(e.pointerId);
        return;
      }
      if (info && info.clueWords.length) {
        const ws = wordsAtClue(this.p, cell);
        const w = ws.length > 1 ? ws[half] : ws[0];
        if (w && this.selIds.has(w.id)) {
          const words = this.p.words.filter((x) => this.selIds.has(x.id));
          this.drag = {
            kind: "move",
            start: cell,
            half,
            clickedId: w.id,
            base: without(this.p, this.selIds),
            words,
            letters: collectLetters(this.p, words),
            dr: 0,
            dc: 0,
            result: null
          };
          svg.setPointerCapture(e.pointerId);
          return;
        }
      }
      const prop = this.proposals.find((x) => x.option && x.option.clue.r === cell.r && x.option.clue.c === cell.c);
      this.drag = {
        kind: "create",
        run: prop?.run,
        start: cell,
        onClue: !!info && info.clueWords.length > 0,
        half,
        firstStep: null,
        bent: false,
        shape: null,
        result: null
      };
      svg.setPointerCapture(e.pointerId);
    }
    onPointerMove(e) {
      const d = this.drag;
      this.lastCell = this.toCell(e.clientX, e.clientY);
      if (!d) {
        this.updateHoverCursor(e);
        return;
      }
      if (d.kind === "marquee") {
        d.b = this.toWorld(e.clientX, e.clientY);
        d.ids = this.wordsInRect(d.a, d.b);
        this.render();
        return;
      }
      if (d.kind === "solbelow") {
        const w = this.toWorld(e.clientX, e.clientY);
        const x = d.orig.x + Math.round((w.x - d.a.x) / CELL) * CELL;
        const y = d.orig.y + Math.round((w.y - d.a.y) / (CELL / 4)) * (CELL / 4);
        const s = this.p.solution;
        const cur = s.offset ?? { x: 0, y: 0 };
        if (cur.x !== x || cur.y !== y) {
          s.offset = { x, y };
          d.moved = true;
          this.showHint("Loslassen, um die L\xF6sungszeile hier abzulegen \xB7 Doppelklick: zur\xFCck an den Standardplatz", true);
          this.render();
        }
        return;
      }
      if (d.kind === "solrow") {
        const cell2 = this.toCell(e.clientX, e.clientY);
        const pos = { r: d.orig.r + cell2.r - d.start.r, c: d.orig.c + cell2.c - d.start.c };
        const s = this.p.solution;
        if (s.inline && s.inline.r === pos.r && s.inline.c === pos.c) return;
        s.inline = pos;
        d.bad = this.solRowConflicts();
        d.ok = !d.bad.length;
        if (!d.ok) {
          this.el.status.textContent = "Die L\xF6sungsreihe braucht freie Felder";
          this.el.status.classList.add("flash");
        } else this.showHint("Loslassen, um die L\xF6sungsreihe hier abzulegen");
        this.render();
        return;
      }
      if (d.kind === "move") {
        const cell2 = this.toCell(e.clientX, e.clientY);
        const dr2 = cell2.r - d.start.r;
        const dc2 = cell2.c - d.start.c;
        if (dr2 === d.dr && dc2 === d.dc) return;
        d.dr = dr2;
        d.dc = dc2;
        d.result = dr2 || dc2 ? placeGroup(d.base, d.words, d.letters, dr2, dc2, { frameUnlocked: this.frameUnlocked }) : null;
        if (d.result && !d.result.ok) {
          this.el.status.textContent = d.result.reason ?? "Hier nicht m\xF6glich";
          this.el.status.classList.add("flash");
        } else this.showHint(d.result ? "Loslassen, um hier abzulegen" : SELECT_HINT);
        this.render();
        return;
      }
      if (d.kind === "pan") {
        this.view.tx = d.tx + e.clientX - d.x;
        this.view.ty = d.ty + e.clientY - d.y;
        this.applyTransform();
        if (this.clueOpen) this.positionClueEditor();
        return;
      }
      if (d.kind === "frame") {
        const wpt = this.toWorld(e.clientX, e.clientY);
        const gx = Math.round(wpt.x / CELL);
        const gy = Math.round(wpt.y / CELL);
        const b = this.p.mode === "rect" ? wordBounds(this.p) : null;
        let top = 0, left = 0, bottom = this.p.frame.rows, right = this.p.frame.cols;
        const e2 = d.edge;
        if (e2 === "right" || e2 === "corner") right = clamp(gx, Math.max(left + 3, b ? b.maxC + 1 : -Infinity), left + 80);
        if (e2 === "bottom" || e2 === "corner") bottom = clamp(gy, Math.max(top + 3, b ? b.maxR + 1 : -Infinity), top + 80);
        if (e2 === "left" || e2 === "topleft") left = clamp(gx, right - 80, Math.min(right - 3, b ? b.minC : Infinity));
        if (e2 === "top" || e2 === "topleft") top = clamp(gy, bottom - 80, Math.min(bottom - 3, b ? b.minR : Infinity));
        const f = { top, left, rows: bottom - top, cols: right - left };
        if (f.rows !== d.frame.rows || f.cols !== d.frame.cols || f.top !== d.frame.top || f.left !== d.frame.left) {
          d.frame = f;
          this.showHint(`Rahmen ${f.cols} \xD7 ${f.rows}`);
          this.render();
        }
        return;
      }
      if (d.kind === "length") {
        const w = findWord(this.p, d.wordId);
        if (!w) return;
        const cell2 = this.toCell(e.clientX, e.clientY);
        const s = wordCells({ ...w, length: 1 })[0];
        const len = Math.max(1, (w.dir === "across" ? cell2.c - s.c : cell2.r - s.r) + 1);
        if (d.shape?.length !== len) {
          d.shape = { clue: w.clue, start: w.start, dir: w.dir, length: len, id: w.id };
          d.merge = placeWithMerge(this.p, d.shape, { frameUnlocked: this.frameUnlocked });
          d.result = { ok: d.merge.ok, reason: d.merge.reason, badCells: d.merge.badCells };
          this.showDragStatus(d.result);
          this.render();
        }
        return;
      }
      const cell = this.toCell(e.clientX, e.clientY);
      const dr = cell.r - d.start.r;
      const dc = cell.c - d.start.c;
      const prevKey = d.shape ? `${d.shape.start}${d.shape.dir}${d.shape.length}` : "";
      if (dr === 0 && dc === 0) {
        d.firstStep = null;
        d.bent = false;
        d.shape = null;
        d.result = null;
      } else {
        if (!d.firstStep) {
          d.firstStep = Math.abs(dc) >= Math.abs(dr) ? dc > 0 ? "right" : "left" : dr > 0 ? "below" : "above";
        }
        d.shape = d.run ? extendRunShape(d.run, cell) : gestureToShape(d, dr, dc);
        if (d.shape) {
          d.merge = placeWithMerge(this.p, d.shape, { frameUnlocked: this.frameUnlocked });
          d.result = { ok: d.merge.ok, reason: d.merge.reason, badCells: d.merge.badCells };
          const onForced = wordCells(d.shape).some((c) => this.forced.some((f) => f.r === c.r && f.c === c.c));
          if (d.result.ok && onForced) d.result = { ...d.result, reason: "Hinweis: l\xE4uft \xFCber ein Feld mit \u201E?\u201C (dort geh\xF6rt eigentlich eine Frage hin)" };
        } else {
          d.merge = void 0;
          d.result = { ok: false, reason: "Vom + aus nach hinten (gerade) oder eine Spalte/Zeile daneben ziehen", badCells: [] };
        }
      }
      const newKey = d.shape ? `${d.shape.start}${d.shape.dir}${d.shape.length}` : d.result ? `x${dr},${dc}` : "";
      if (newKey !== prevKey) {
        if (d.result) this.showDragStatus(d.result);
        else this.showHint();
        this.render();
      }
    }
    onPointerUp(e) {
      const d = this.drag;
      this.drag = null;
      if (this.el.svg.hasPointerCapture(e.pointerId)) this.el.svg.releasePointerCapture(e.pointerId);
      if (!d) return;
      if (d.kind === "pan") {
        this.el.canvas.classList.remove("panning");
        return;
      }
      if (d.kind === "marquee") {
        const moved = Math.hypot(d.a.x - d.b.x, d.a.y - d.b.y) * this.view.s > 4;
        if (moved) {
          this.selIds = d.ids;
          this.selWordId = [...d.ids][0] ?? null;
        } else {
          const ws = wordsAtClue(this.p, d.start);
          const letterWs = buildIndex(this.p).get(posKey(d.start))?.letterWords ?? [];
          const w = ws.length > 1 ? ws[d.half] : ws[0] ?? letterWs[0];
          if (w) {
            if (this.selIds.has(w.id)) this.selIds.delete(w.id);
            else this.selIds.add(w.id);
            this.selWordId = this.selIds.has(w.id) ? w.id : [...this.selIds][0] ?? null;
          }
        }
        if (this.selIds.size) this.showHint(SELECT_HINT);
        this.render();
        this.panel.reveal(this.selWordId);
        return;
      }
      if (d.kind === "solbelow") {
        const s = this.p.solution;
        const target = s.offset;
        s.offset = d.orig.x || d.orig.y ? d.orig : void 0;
        if (d.moved && target && (target.x !== d.orig.x || target.y !== d.orig.y)) {
          this.history.record(this.p);
          if (target.x || target.y) s.offset = target;
          else delete s.offset;
          this.changed();
        } else this.render();
        this.showHint();
        return;
      }
      if (d.kind === "solrow") {
        const s = this.p.solution;
        const target = { ...s.inline };
        s.inline = d.orig;
        if (d.ok && (target.r !== d.orig.r || target.c !== d.orig.c)) {
          this.history.record(this.p);
          s.inline = target;
          this.normalizeRect();
          this.changed();
        } else {
          if (!d.ok) this.flash("Die L\xF6sungsreihe braucht freie Felder \u2013 nicht verschoben");
          this.render();
        }
        return;
      }
      if (d.kind === "move") {
        if (!d.result) {
          const now = performance.now();
          const isDouble = this.lastClick?.id === d.clickedId && now - this.lastClick.t < 450;
          this.lastClick = { id: d.clickedId, t: now };
          this.select(d.clickedId);
          const w = findWord(this.p, d.clickedId);
          if (isDouble && w) this.openClueEditor(w);
          return;
        }
        if (d.result.ok) {
          this.history.record(this.p);
          const old = this.p;
          this.p = d.result.puzzle;
          this.carrySolution(old, new Set(d.words.map((w) => w.id)), d.dr, d.dc);
          this.normalizeRect();
          this.showHint(SELECT_HINT);
          this.changed();
        } else {
          this.flash(`${d.result.reason ?? "Hier nicht m\xF6glich"} \u2013 nicht verschoben`);
          this.render();
        }
        return;
      }
      if (d.kind === "frame") {
        const f = d.frame;
        if (f.rows !== this.p.frame.rows || f.cols !== this.p.frame.cols || f.top || f.left) {
          this.history.record(this.p);
          this.shiftContent(-f.top, -f.left);
          this.p.frame = { rows: f.rows, cols: f.cols };
          this.changed();
        } else this.render();
        this.showHint();
        return;
      }
      if (d.kind === "length") {
        const w = findWord(this.p, d.wordId);
        if (w && d.shape && d.result?.ok && d.shape.length !== w.length) {
          this.history.record(this.p);
          if (d.merge?.extended.length) {
            this.p = d.merge.puzzle;
            const names = d.merge.extended.map((x) => `\u201E${wordLetters(this.p, findWord(this.p, x.id)).map((l) => l || "\xB7").join("")}\u201C`);
            this.flash(`${names.join(", ")} w\xE4chst mit \u2013 Frage pr\xFCfen`, 6e3);
          }
          findWord(this.p, d.wordId).length = d.shape.length;
          pruneLetters(this.p);
          this.normalizeRect();
          this.autoClue();
          this.showHint();
          this.changed();
        } else {
          if (d.result && !d.result.ok) this.flash(d.result.reason ?? "Nicht m\xF6glich");
          this.render();
        }
        return;
      }
      if (!d.shape) {
        if (d.onClue) {
          const ws = wordsAtClue(this.p, d.start);
          const w = ws.length > 1 ? ws[d.half] : ws[0];
          const now = performance.now();
          const isDouble = !!w && this.lastClick?.id === w.id && now - this.lastClick.t < 450;
          this.lastClick = w ? { id: w.id, t: now } : null;
          this.select(w?.id ?? null);
          if (isDouble && w) this.openClueEditor(w);
        } else {
          const prop = d.run && this.proposals.find((x) => x.run === d.run);
          const now = performance.now();
          const id = `cell:${posKey(d.start)}`;
          const isDouble = this.lastClick?.id === id && now - this.lastClick.t < 450;
          this.lastClick = { id, t: now };
          if (isDouble) this.toggleBlock(d.start);
          else if (prop && prop.option) this.createWord(prop.option);
          else this.select(null);
        }
        return;
      }
      if (d.result?.ok) this.createWord(d.shape, d.merge);
      else {
        this.flash(d.result?.reason ?? "Nicht m\xF6glich");
        this.render();
      }
    }
    showDragStatus(r) {
      const m = this.drag?.kind === "create" || this.drag?.kind === "length" ? this.drag.merge : void 0;
      const what = this.drag?.kind === "length" ? "L\xE4nge \xE4ndern" : "Wort anlegen";
      if (r.ok && r.reason) this.showHint(`Loslassen: ${what} \xB7 ${r.reason}`, true);
      else if (r.ok && m?.extended.length) this.showHint(`Loslassen: ${what} \u2013 das angrenzende Wort w\xE4chst mit (gestrichelt)`, true);
      else if (r.ok) this.showHint(`Loslassen: ${what}`, true);
      else {
        this.el.status.textContent = r.reason ?? "Nicht m\xF6glich";
        this.el.status.classList.add("flash");
      }
    }
    updateHoverCursor(e) {
      if (this.spaceDown) return;
      const sel = findWord(this.p, this.selWordId);
      const cv = this.el.canvas;
      if (!this.entry) {
        const wpt = this.toWorld(e.clientX, e.clientY);
        if (this.p.mode === "rect" && this.lockHit(wpt)) {
          cv.dataset.hover = "clue";
          this.showHint(this.frameUnlocked ? "Klick: Rahmen wieder sperren (links/oben fix)" : "Klick: Rahmen entsperren, um ihn auch links/oben zu ver\xE4ndern");
          this.lockHover = true;
          return;
        }
        if (this.lockHover) {
          this.lockHover = false;
          this.showHint();
        }
        const edge = this.frameHandleAt(wpt);
        if (edge) {
          cv.dataset.hover = edge === "right" || edge === "left" ? "resize-x" : edge === "bottom" || edge === "top" ? "resize-y" : "resize-xy";
          return;
        }
      }
      if (!this.entry && this.solBelowHit(this.toWorld(e.clientX, e.clientY))) {
        cv.dataset.hover = "move";
        this.showHint("Ziehen: L\xF6sungszeile verschieben \xB7 Doppelklick: zur\xFCck rechtsb\xFCndig unter das R\xE4tsel");
        this.forcedHover = true;
        return;
      }
      if (sel && !this.entry) {
        const wpt = this.toWorld(e.clientX, e.clientY);
        const h = handlePos(sel);
        if (Math.hypot(wpt.x - h.x, wpt.y - h.y) <= Math.max(9, 12 / this.view.s)) {
          cv.dataset.hover = sel.dir === "across" ? "resize-x" : "resize-y";
          return;
        }
      }
      const info = buildIndex(this.p).get(posKey(this.toCell(e.clientX, e.clientY)));
      const cell = this.toCell(e.clientX, e.clientY);
      const isProp = this.proposals.some((x) => x.option && x.option.clue.r === cell.r && x.option.clue.c === cell.c);
      const onSelClue = !!info?.clueWords.some((w) => this.selIds.has(w.id));
      const fc = this.forced.find((f) => f.r === cell.r && f.c === cell.c);
      if (fc) {
        this.showHint(
          fc.hard ? "Hier geh\xF6rt eine Frage hin, sonst bekommt eine Buchstabenreihe keine \u2013 von hier aus ziehen, um sie anzulegen" : "Hier geh\xF6rt ein Fragek\xE4stchen hin \u2013 au\xDFer du verl\xE4ngerst das angrenzende Wort (Anfasser am Wortende); es w\xE4chst dann mit"
        );
        this.forcedHover = true;
      } else if (explicitBlocked(this.p).has(posKey(cell))) {
        this.showHint("Sperrfeld \xB7 Doppelklick: wieder freigeben \xB7 Ziehen: Wort dar\xFCber anlegen (hebt die Sperre auf)");
        this.forcedHover = true;
      } else if (this.forcedHover) {
        this.forcedHover = false;
        this.showHint();
      }
      cv.dataset.hover = onSelClue ? "move" : info?.letterWords.length ? "letter" : info?.clueWords.length || isProp ? "clue" : "empty";
    }
    onWheel(e) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const r = this.el.svg.getBoundingClientRect();
        this.zoomBy(Math.exp(-e.deltaY * 25e-4), e.clientX - r.left, e.clientY - r.top);
      } else {
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        this.view.tx -= dx;
        this.view.ty -= dy;
        this.applyTransform();
        if (this.clueOpen) this.positionClueEditor();
      }
    }
    // =====================================================================
    // Wörter anlegen, auswählen, löschen
    // =====================================================================
    createWord(shape, merge) {
      this.history.record(this.p);
      if (merge?.extended.length) {
        this.p = merge.puzzle;
        const names = merge.extended.map((x) => {
          const w2 = findWord(this.p, x.id);
          return `\u201E${wordLetters(this.p, w2).map((l) => l || "\xB7").join("")}\u201C`;
        });
        this.flash(`${names.join(", ")} wurde mitverl\xE4ngert \u2013 Frage pr\xFCfen`, 6e3);
      }
      const w = { id: uid(), clue: shape.clue, start: shape.start, dir: shape.dir, length: shape.length, text: "" };
      this.p.words.push(w);
      this.normalizeRect();
      this.setSingle(w.id);
      this.cursor = null;
      this.entry = { wordId: w.id, isNew: true, phase: "clue", fixed: fixedIndices(this.p, w) };
      this.changed();
      this.openClueEditor(w);
    }
    /** Genau ein Wort (oder keins) markieren. */
    setSingle(id) {
      this.selWordId = id;
      this.selIds = new Set(id ? [id] : []);
    }
    select(id) {
      this.setSingle(id);
      this.selIds = new Set(id ? [id] : []);
      this.cursor = null;
      if (id) this.showHint(SELECT_HINT);
      this.render();
      this.panel.reveal(id);
    }
    /** Klick auf ein Buchstabenfeld: Cursor setzen; zweiter Klick wechselt die Richtung. */
    placeCursor(cell) {
      const ws = buildIndex(this.p).get(posKey(cell))?.letterWords ?? [];
      if (!ws.length) return;
      const current = findWord(this.p, this.selWordId);
      let w;
      if (this.cursor && posKey(this.cursor) === posKey(cell) && ws.length > 1 && current) {
        w = ws.find((x) => x.id !== current.id) ?? ws[0];
      } else {
        w = ws.find((x) => current && x.dir === current.dir) ?? ws.find((x) => x.dir === "across") ?? ws[0];
      }
      this.setSingle(w.id);
      this.selIds = /* @__PURE__ */ new Set([w.id]);
      this.cursor = cell;
      this.render();
      this.panel.reveal(w.id);
    }
    /** Wörter, die vollständig im Rechteck (Weltkoordinaten) liegen. */
    wordsInRect(a, b) {
      const r0 = Math.floor(Math.min(a.y, b.y) / CELL);
      const r1 = Math.floor(Math.max(a.y, b.y) / CELL);
      const c0 = Math.floor(Math.min(a.x, b.x) / CELL);
      const c1 = Math.floor(Math.max(a.x, b.x) / CELL);
      const ids = /* @__PURE__ */ new Set();
      for (const w of this.p.words) {
        if ([w.clue, ...wordCells(w)].every((c) => c.r >= r0 && c.r <= r1 && c.c >= c0 && c.c <= c1)) ids.add(w.id);
      }
      return ids;
    }
    deleteSelection(msg = "Gel\xF6scht") {
      if (!this.selIds.size) return;
      this.history.record(this.p);
      const n3 = this.selIds.size;
      this.p = without(this.p, this.selIds);
      this.selIds = /* @__PURE__ */ new Set();
      this.setSingle(null);
      this.cursor = null;
      this.flash(`${msg}: ${n3} ${n3 === 1 ? "Wort" : "W\xF6rter"} (Strg + Z macht es r\xFCckg\xE4ngig)`);
      this.changed();
    }
    copySelection() {
      const words = this.p.words.filter((w) => this.selIds.has(w.id));
      this.clip = makeClip(this.p, words);
      if (this.clip) this.flash(`${words.length} ${words.length === 1 ? "Wort" : "W\xF6rter"} kopiert`);
      return this.clip;
    }
    /** Einfügen nahe der Maus an der ersten passenden Stelle; danach ist das Eingefügte markiert. */
    pasteClip(clip) {
      if (this.entry || this.clueOpen) this.finishEntry();
      const words = clip.words.map((w) => ({ ...w, id: uid() }));
      const anchor = this.lastCell ?? this.viewCenterCell();
      const offs = [];
      const R = 25;
      for (let dr = -R; dr <= R; dr++) for (let dc = -R; dc <= R; dc++) offs.push([dr, dc]);
      offs.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2));
      for (const [dr, dc] of offs) {
        const res = placeGroup(this.p, words, clip.letters, anchor.r + dr, anchor.c + dc, { frameUnlocked: this.frameUnlocked });
        if (res.ok) {
          this.history.record(this.p);
          this.p = res.puzzle;
          this.normalizeRect();
          this.selIds = new Set(res.ids);
          this.selWordId = res.ids[0] ?? null;
          this.cursor = null;
          this.flash("Eingef\xFCgt \u2013 zum Verschieben am Fragek\xE4stchen ziehen oder Pfeiltasten", 4e3);
          this.changed();
          return;
        }
      }
      this.flash("Kein freier Platz in der N\xE4he gefunden");
    }
    viewCenterCell() {
      const r = this.el.svg.getBoundingClientRect();
      return this.toCell(r.left + r.width / 2, r.top + r.height / 2);
    }
    /** Markierte Wörter per Pfeiltaste um ein Feld verschieben. */
    nudge(dr, dc) {
      const words = this.p.words.filter((w) => this.selIds.has(w.id));
      if (!words.length) return;
      const res = placeGroup(without(this.p, this.selIds), words, collectLetters(this.p, words), dr, dc, { frameUnlocked: this.frameUnlocked });
      if (!res.ok) {
        this.flash(`${res.reason ?? "Hier nicht m\xF6glich"} \u2013 nicht verschoben`);
        return;
      }
      this.history.record(this.p);
      const old = this.p;
      this.p = res.puzzle;
      this.carrySolution(old, this.selIds, dr, dc);
      this.normalizeRect();
      this.changed();
    }
    // =====================================================================
    // Lösungswort
    // =====================================================================
    /** Lösungsfelder, die nur zu verschobenen Wörtern gehören, wandern mit. */
    carrySolution(old, ids, dr, dc) {
      const s = old.solution;
      if (!s || !this.p.solution) return;
      const stay = /* @__PURE__ */ new Set();
      const moved = /* @__PURE__ */ new Set();
      for (const w of old.words) for (const c of wordCells(w)) (ids.has(w.id) ? moved : stay).add(posKey(c));
      this.p.solution.cells = s.cells.map(
        (c) => c && moved.has(posKey(c)) && !stay.has(posKey(c)) ? { r: c.r + dr, c: c.c + dc } : c
      );
      pruneLetters(this.p);
    }
    enableSolution(on) {
      var _a;
      this.history.record(this.p);
      if (on) (_a = this.p).solution ?? (_a.solution = { target: "", cells: [], display: "below", label: "L\xF6sungswort:", color: null });
      else {
        delete this.p.solution;
        this.solActive = null;
      }
      this.solPanel.showTab("solution");
      this.changed();
    }
    updateSolution(fn, record = true) {
      if (!this.p.solution) return;
      if (record) this.history.record(this.p);
      const before = this.p.solution.display;
      fn(this.p.solution);
      const s = this.p.solution;
      if (s.display === "inline" && (!s.inline || before !== "inline")) this.placeInlineRow();
      if (s.display === "inline" && s.label === "L\xF6sungswort:" && before !== "inline") s.label = "L\xF6sung";
      if (s.display === "below" && !s.label.trim() && before !== "below") s.label = "L\xF6sungswort:";
      this.normalizeRect();
      this.changed();
    }
    /** Zuordnen beginnen/beenden: i = Buchstabe, dem als Nächstes ein Feld gegeben wird. */
    setSolActive(i) {
      const s = this.p.solution;
      if (i !== null && (!s || i >= s.target.length)) i = null;
      if (this.entry || this.clueOpen) this.finishEntry();
      this.solActive = i;
      this.cursor = null;
      if (i !== null) {
        this.solPanel.showTab("solution");
        this.showHint(`L\xF6sungswort Nr. ${i + 1} \u201E${s.target[i]}\u201C: Klick auf ein blau umkreistes Feld \xB7 Klick aufs eigene Feld entfernt es \xB7 Esc: fertig`, true);
      } else this.showHint(HINT, true);
      this.render();
    }
    /**
     * Klick auf ein Buchstabenfeld beim Zuordnen (oder Alt + Klick):
     * - aktiver Buchstabe: passendes Feld zuordnen, weiter zum nächsten offenen
     * - ohne aktiven Buchstaben: Feld entfernen bzw. dem ersten offenen gleichen Buchstaben geben
     */
    solutionClick(cell) {
      const s = this.p.solution;
      if (!s || !s.target) {
        if (!s) this.enableSolution(true);
        this.solPanel.showTab("solution");
        this.flash("Zuerst das L\xF6sungswort eingeben \u2013 dann bekommt jeder Buchstabe ein Feld");
        return;
      }
      const k = posKey(cell);
      const letter = getLetter(this.p, cell);
      const owner = s.cells.findIndex((c) => c && posKey(c) === k);
      const i = this.solActive;
      if (i === null) {
        if (owner >= 0) {
          this.history.record(this.p);
          s.cells[owner] = null;
          this.flash(`Feld von Nr. ${owner + 1} \u201E${s.target[owner]}\u201C entfernt`);
          this.changed();
          return;
        }
        const j = [...s.target].findIndex((ch, x) => ch === letter && !s.cells[x]);
        if (j < 0) {
          this.flash(
            !letter ? "Das Feld ist noch leer \u2013 Buchstabe zuerst eintragen" : s.target.includes(letter) ? `Alle \u201E${letter}\u201C des L\xF6sungsworts haben schon ein Feld` : `\u201E${letter}\u201C kommt im L\xF6sungswort nicht vor`
          );
          return;
        }
        this.history.record(this.p);
        s.cells[j] = cell;
        this.flash(`Feld f\xFCr Nr. ${j + 1} \u201E${letter}\u201C`);
        this.changed();
        return;
      }
      const want = s.target[i];
      if (owner === i) {
        this.history.record(this.p);
        s.cells[i] = null;
        this.flash(`Feld von Nr. ${i + 1} entfernt \u2013 anderes Feld w\xE4hlen`);
        this.changed();
        return;
      }
      if (letter && letter !== want) {
        this.flash(`Hier steht \u201E${letter}\u201C \u2013 gesucht ist \u201E${want}\u201C (Nr. ${i + 1})`);
        return;
      }
      this.history.record(this.p);
      if (owner >= 0) s.cells[owner] = null;
      s.cells[i] = cell;
      const st = solutionStatus(this.p);
      const next = st.find((x) => x.index > i && x.state !== "ok") ?? st.find((x) => x.state !== "ok");
      if (owner >= 0) this.flash(`Feld geh\xF6rte bisher zu Nr. ${owner + 1} \u2013 die ist jetzt wieder offen`, 4e3);
      else if (!next) this.flash("\u2713 Jeder Buchstabe des L\xF6sungsworts hat ein Feld", 4e3);
      this.changed();
      this.setSolActive(next ? next.index : null);
    }
    autoAssignSolution() {
      const s = this.p.solution;
      if (!s) return;
      this.history.record(this.p);
      const n3 = autoAssign(s, this.p);
      const rest = solutionStatus(this.p).filter((x) => x.state !== "ok").length;
      this.solActive = null;
      this.flash(n3 ? `${n3} Buchstaben zugeordnet${rest ? ` \u2013 ${rest} noch ohne passendes Feld` : " \u2713"}` : "Kein passendes freies Feld gefunden");
      this.changed();
    }
    /** Felder der Lösungsreihe, die nicht frei sind. */
    solRowConflicts() {
      const idx = buildIndex(this.p);
      return solutionRowCells(this.p).filter((c) => {
        const info = idx.get(posKey(c));
        const blocked = !!info && (info.clueWords.length > 0 || info.letterWords.length > 0);
        const outside = this.p.mode === "rect" && !this.frameUnlocked && (c.r < 0 || c.c < 0);
        return blocked || outside;
      });
    }
    /** Lösungsreihe im Rätsel: erste freie Stelle von unten suchen, sonst unter den Rahmen. */
    placeInlineRow() {
      const s = this.p.solution;
      const n3 = Math.max(1, solutionLength(s));
      const idx = buildIndex(this.p);
      const free = (r, c) => {
        const info = idx.get(`${r},${c}`);
        return !info || !info.clueWords.length && !info.letterWords.length;
      };
      for (let r = this.p.frame.rows - 1; r >= 0; r--) {
        for (let c = 0; c + n3 < this.p.frame.cols; c++) {
          let ok = true;
          for (let i = 0; i <= n3 && ok; i++) ok = free(r, c + i);
          if (ok) {
            s.inline = { r, c };
            return;
          }
        }
      }
      s.inline = { r: this.p.frame.rows, c: 0 };
    }
    ensureVisibleCell(pos) {
      const r = this.el.svg.getBoundingClientRect();
      const size = CELL * this.view.s;
      const x = pos.c * size + this.view.tx;
      const y = pos.r * size + this.view.ty;
      if (x >= 16 && y >= 16 && x + size <= r.width - 16 && y + size <= r.height - 16) return;
      this.view.tx += r.width / 2 - (x + size / 2);
      this.view.ty += r.height / 2 - (y + size / 2);
      this.applyTransform();
    }
    deleteWord(id) {
      this.history.record(this.p);
      removeWord(this.p, id);
      this.setSingle(null);
      this.cursor = null;
      this.flash("Wort gel\xF6scht (Strg + Z macht es r\xFCckg\xE4ngig)");
      this.changed();
    }
    // =====================================================================
    // Fragetext (schwebendes Textfeld)
    // =====================================================================
    openClueEditor(w) {
      const ta = this.el.clueInput;
      this.clueOpen = true;
      this.clueOriginal = w.text;
      this.clueRecorded = !!this.entry?.isNew;
      ta.value = w.text;
      this.el.clueEditor.hidden = false;
      this.updateClueHint(w);
      this.updateClueSugs(w);
      this.positionClueEditor();
      ta.focus();
      ta.select();
    }
    positionClueEditor() {
      const w = findWord(this.p, this.selWordId);
      if (!w) return;
      const ed = this.el.clueEditor;
      const r = this.el.svg.getBoundingClientRect();
      const size = CELL * this.view.s;
      const x = w.clue.c * size + this.view.tx;
      const y = w.clue.r * size + this.view.ty;
      const edW = ed.offsetWidth || 240;
      const edH = ed.offsetHeight || 110;
      let top = y - edH - 10;
      if (top < 8) top = y + size + 10;
      const left = clamp(x + size / 2 - edW / 2, 8, Math.max(8, r.width - edW - 8));
      ed.style.left = `${left}px`;
      ed.style.top = `${top}px`;
    }
    onClueInput() {
      const w = findWord(this.p, this.selWordId);
      if (!w) return;
      if (!this.clueRecorded) {
        this.history.record(this.p);
        this.clueRecorded = true;
      }
      w.text = this.el.clueInput.value;
      this.updateClueHint(w);
      this.changed();
    }
    /** Fragevorschläge unter dem Frage-Feld (sobald das Wort vollständig ist). */
    updateClueSugs(w) {
      const box = this.el.clueEditor.querySelector("#clue-sugs");
      if (!isComplete(this.p, w)) {
        box.innerHTML = '<span class="clue-sugs-note">Fragevorschl\xE4ge erscheinen, sobald das Wort eingetragen ist</span>';
        return;
      }
      const answer = wordLetters(this.p, w).join("");
      this.suggest.ensureLoaded();
      const cat = this.suggest.dict?.lookup(answer)?.category;
      const list = this.clueSug.get(answer, cat, this.el.clueInput.value).slice(0, 12);
      if (!list.length) {
        box.innerHTML = this.clueSug.ready ? '<span class="clue-sugs-note">Keine Vorschl\xE4ge f\xFCr dieses Wort</span>' : '<span class="clue-sugs-note">Vorschl\xE4ge werden geladen \u2026</span>';
        return;
      }
      const esc3 = (t) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
      box.innerHTML = list.map((s) => `<button tabindex="-1" class="sug-${s.kind}" data-text="${esc3(s.text)}" title="${s.kind === "own" ? "fr\xFCher von dir verwendet" : s.kind === "cat" ? "Kategorie" : "Synonym (OpenThesaurus)"}">${s.kind === "own" ? "\u2605 " : ""}${esc3(s.text)}</button>`).join("");
    }
    updateClueHint(w) {
      const fit = fitClue(w.text, isSplit(this.p, w));
      const fitMsg = !w.text.trim() ? "" : fit.overflow ? '<b class="warn">passt nicht ins K\xE4stchen</b> \xB7 ' : "";
      const next = this.entry?.isNew ? "Enter/Tab: weiter zu den Buchstaben" : "Enter: fertig \xB7 Tab: zu den Buchstaben";
      const escTxt = this.entry?.isNew ? "Esc: Wort verwerfen" : "Esc: abbrechen";
      this.el.clueHint.innerHTML = `${fitMsg}${next} \xB7 Shift+Enter: Zeilenumbruch \xB7 <code>|</code> = Trennstelle \xB7 ${escTxt}`;
    }
    onClueKey(e) {
      const w = findWord(this.p, this.selWordId);
      if (!w) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (this.entry?.isNew) this.discardNew();
        else {
          w.text = this.clueOriginal;
          if (this.clueRecorded) this.history.drop();
          this.closeClueEditor();
          this.changed();
        }
        return;
      }
      if (e.key === "Enter" && !e.shiftKey || e.key === "Tab") {
        e.preventDefault();
        this.confirmClue(e.key === "Tab" || !!this.entry?.isNew);
      }
    }
    closeClueEditor() {
      this.clueOpen = false;
      this.el.clueEditor.hidden = true;
      if (document.activeElement === this.el.clueInput) this.el.clueInput.blur();
      this.el.canvas.focus({ preventScroll: true });
    }
    /** Frage übernehmen; optional weiter zu den Buchstaben. */
    confirmClue(toLetters) {
      const w = findWord(this.p, this.selWordId);
      this.closeClueEditor();
      if (!w) return;
      if (toLetters) this.startLetters(w);
      else if (this.entry) this.finishEntry();
      else this.render();
    }
    // =====================================================================
    // Buchstaben eintippen
    // =====================================================================
    startLetters(w) {
      const cells = wordCells(w);
      if (this.entry?.isNew) {
        this.entry.phase = "letters";
        this.entry.fixed = fixedIndices(this.p, w);
        const first = cells.findIndex((_, i) => !this.entry.fixed.has(i));
        if (first < 0) {
          this.finishEntry();
          return;
        }
        this.cursor = cells[first];
        this.showHint(LETTER_HINT);
      } else {
        this.cursor = cells[0];
      }
      this.setSingle(w.id);
      this.render();
    }
    finishEntry() {
      if (this.clueOpen) this.closeClueEditor();
      const wasNew = !!this.entry?.isNew;
      const w = findWord(this.p, this.entry?.wordId);
      this.entry = null;
      this.cursor = null;
      this.showHint();
      if (wasNew && this.autoClue()) this.changed();
      else this.render();
      if (wasNew && w && !w.text.trim() && isComplete(this.p, w)) {
        this.setSingle(w.id);
        this.openClueEditor(w);
      }
    }
    /**
     * Hilfe „Fragekästchen automatisch“: offene Reihen mit genau einem möglichen
     * Platz bekommen ihr Fragekästchen. Gibt die Anzahl gesetzter Kästchen zurück.
     */
    autoClue() {
      if (this.p.mode !== "rect" || !this.settings.autoClue) return 0;
      let n3 = 0;
      for (let guard = 0; guard < 50; guard++) {
        const run = openRuns(this.p).find((r) => isClosed(this.p, r) && clueOptions(this.p, r).length === 1);
        if (!run) break;
        const o = clueOptions(this.p, run)[0];
        this.p.words.push({ id: uid(), clue: o.clue, start: o.start, dir: o.dir, length: o.length, text: "" });
        growFrame(this.p);
        n3++;
      }
      if (n3) this.flash(`${n3} ${n3 === 1 ? "Fragek\xE4stchen" : "Fragek\xE4stchen"} automatisch gesetzt \u2013 Frage fehlt noch`);
      return n3;
    }
    /** Feld überspringen (Leertaste/Tab) bzw. zurück (Shift+Tab). */
    skip(step) {
      const w = findWord(this.p, this.selWordId);
      if (!w || !this.cursor) return;
      const cells = wordCells(w);
      const i = cells.findIndex((c) => posKey(c) === posKey(this.cursor));
      const j = this.nextIndex(w, i, step);
      if (j !== null) {
        this.cursor = cells[j];
        this.render();
      }
    }
    /** Esc während des Anlegens: neues Wort komplett verwerfen. */
    discardNew() {
      this.closeClueEditor();
      const prev = this.history.drop();
      if (prev) this.p = prev;
      this.entry = null;
      this.cursor = null;
      this.setSingle(null);
      this.flash("Neues Wort verworfen");
      this.changed();
    }
    typeLetters(s) {
      const w = findWord(this.p, this.selWordId);
      if (!w || !this.cursor) return;
      if (!this.entry?.isNew) this.history.record(this.p);
      for (const ch of s) {
        const cells = wordCells(w);
        const i = cells.findIndex((c) => posKey(c) === posKey(this.cursor));
        if (i < 0) return;
        setLetter(this.p, cells[i], ch);
        const j = this.entry?.isNew ? this.nextEmptyIndex(w, i) : this.nextIndex(w, i, 1);
        if (j === null) {
          if (this.entry?.isNew) {
            const empty = cells.findIndex((c, k) => !this.entry.fixed.has(k) && !getLetter(this.p, c));
            if (empty < 0) {
              this.finishEntry();
              this.changed();
              return;
            }
            this.cursor = cells[empty];
            continue;
          }
          break;
        }
        this.cursor = cells[j];
      }
      this.changed();
    }
    /** Nächstes leeres, nicht fixes Feld nach i (beim Anlegen). */
    nextEmptyIndex(w, i) {
      const cells = wordCells(w);
      const fixed = this.entry?.fixed ?? /* @__PURE__ */ new Set();
      for (let j = i + 1; j < w.length; j++) if (!fixed.has(j) && !getLetter(this.p, cells[j])) return j;
      return null;
    }
    /** Nächstes/vorheriges Feld; beim Anlegen werden fixe Felder übersprungen. */
    nextIndex(w, i, step) {
      const fixed = this.entry?.isNew ? this.entry.fixed : /* @__PURE__ */ new Set();
      for (let j = i + step; j >= 0 && j < w.length; j += step) if (!fixed.has(j)) return j;
      return null;
    }
    backspace() {
      const w = findWord(this.p, this.selWordId);
      if (!w || !this.cursor) return;
      const cells = wordCells(w);
      const i = cells.findIndex((c) => posKey(c) === posKey(this.cursor));
      const fixed = this.entry?.isNew ? this.entry.fixed : /* @__PURE__ */ new Set();
      if (!this.entry?.isNew) this.history.record(this.p);
      if (getLetter(this.p, cells[i]) && !fixed.has(i)) {
        setLetter(this.p, cells[i], "");
      } else {
        const j = this.nextIndex(w, i, -1);
        if (j === null) return;
        setLetter(this.p, cells[j], "");
        this.cursor = cells[j];
      }
      this.changed();
    }
    moveCursor(dr, dc) {
      if (!this.cursor) return;
      const n3 = { r: this.cursor.r + dr, c: this.cursor.c + dc };
      const ws = buildIndex(this.p).get(posKey(n3))?.letterWords ?? [];
      if (!ws.length) return;
      const axis = dc !== 0 ? "across" : "down";
      const cur = findWord(this.p, this.selWordId);
      if (this.entry?.isNew && cur && ws.some((x) => x.id === cur.id)) {
        this.cursor = n3;
        this.render();
        return;
      }
      const w = ws.find((x) => x.dir === axis) ?? ws.find((x) => cur && x.id === cur.id) ?? ws[0];
      if (this.entry) this.finishEntry();
      this.setSingle(w.id);
      this.cursor = n3;
      this.render();
      this.panel.reveal(w.id);
    }
    // =====================================================================
    // Tastatur
    // =====================================================================
    onKeyDown(e) {
      const t = e.target;
      const typing = t instanceof HTMLTextAreaElement || t instanceof HTMLInputElement;
      if (this.el.sizeDialog.open) return;
      if ((e.ctrlKey || e.metaKey) && !typing) {
        const k = e.key.toLowerCase();
        if (k === "a") {
          e.preventDefault();
          if (this.entry || this.clueOpen) this.finishEntry();
          this.selIds = new Set(this.p.words.map((w) => w.id));
          this.selWordId = this.p.words[0]?.id ?? null;
          this.cursor = null;
          this.showHint(SELECT_HINT);
          this.render();
          return;
        }
        if (k === "c" || k === "x") {
          if (this.selIds.size) this.copySelection();
          return;
        }
        if (k === "v") {
          clearTimeout(this.pasteTimer);
          this.pasteTimer = window.setTimeout(() => this.clip && this.pasteClip(this.clip), 80);
          return;
        }
        if (k === "z" && !e.shiftKey) {
          e.preventDefault();
          this.action("undo");
        } else if (k === "y" || k === "z" && e.shiftKey) {
          e.preventDefault();
          this.action("redo");
        } else if (k === "0") {
          e.preventDefault();
          this.fitView();
        }
        return;
      }
      if (typing) return;
      if (e.key === " ") {
        e.preventDefault();
        if (!this.spaceDown) {
          this.spaceDown = true;
          this.spacePanned = false;
          this.el.canvas.classList.add("panning");
        }
        return;
      }
      if (e.key === "Escape" && this.solActive !== null) {
        this.setSolActive(null);
        return;
      }
      if (e.key === "Escape") {
        if (this.entry?.isNew) this.discardNew();
        else {
          this.select(null);
          this.showHint();
        }
        return;
      }
      if (this.cursor) {
        if (e.key === "Backspace") {
          e.preventDefault();
          this.backspace();
          return;
        }
        if (e.key === "Tab") {
          e.preventDefault();
          this.skip(e.shiftKey ? -1 : 1);
          return;
        }
        if (/^[1-9]$/.test(e.key)) {
          const item = this.suggest.itemForKey(+e.key);
          if (item) {
            e.preventDefault();
            this.pickSuggestion(item);
          }
          return;
        }
        if (e.key === "?") {
          e.preventDefault();
          this.skip(1);
          return;
        }
        if (e.key === "Delete") {
          e.preventDefault();
          this.history.record(this.p);
          setLetter(this.p, this.cursor, "");
          this.changed();
          return;
        }
        const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
        if (arrows[e.key]) {
          e.preventDefault();
          this.moveCursor(...arrows[e.key]);
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          if (this.entry) this.finishEntry();
          else {
            this.cursor = null;
            this.render();
          }
          return;
        }
        if (e.key.length === 1 && !e.altKey) {
          const s = normalizeInput(e.key);
          if (s) {
            e.preventDefault();
            this.typeLetters(s);
          }
        }
        return;
      }
      if (this.selIds.size) {
        const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
        if (arrows[e.key]) {
          e.preventDefault();
          this.nudge(...arrows[e.key]);
          return;
        }
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          this.deleteSelection();
          return;
        }
      }
      const sel = findWord(this.p, this.selWordId);
      if (sel) {
        if (e.key === "Enter") {
          e.preventDefault();
          this.openClueEditor(sel);
          return;
        }
        if (e.key === "Tab") {
          e.preventDefault();
          this.startLetters(sel);
          return;
        }
      }
    }
    // =====================================================================
    // Werkzeugleiste
    // =====================================================================
    action(a) {
      switch (a) {
        case "undo":
        case "redo": {
          if (this.entry || this.clueOpen) this.finishEntry();
          const p = a === "undo" ? this.history.undo(this.p) : this.history.redo(this.p);
          if (p) {
            this.p = p;
            this.cursor = null;
            this.changed();
          }
          break;
        }
        case "delete":
          this.deleteSelection();
          break;
        case "zoom-in":
          this.zoomBy(1.2);
          break;
        case "zoom-out":
          this.zoomBy(1 / 1.2);
          break;
        case "fit":
          this.fitView();
          break;
        case "panel":
          this.settings.panelOpen = !this.settings.panelOpen;
          saveSettings(this.settings);
          this.applySettings();
          break;
        case "new":
          this.openSizeDialog("new");
          break;
        case "mode-free":
        case "mode-rect":
          this.setMode(a === "mode-free" ? "free" : "rect");
          break;
        case "helpers":
          this.el.helpersMenu.hidden = !this.el.helpersMenu.hidden;
          this.fillMenu.hidden = true;
          break;
        case "fillmenu":
          this.fillMenu.hidden = !this.fillMenu.hidden;
          this.el.helpersMenu.hidden = true;
          break;
        case "imgmenu": {
          const m = document.getElementById("img-menu");
          m.hidden = !m.hidden;
          break;
        }
        case "copy-puzzle":
        case "copy-solution":
          this.closeMenus();
          void this.copyImage(a === "copy-solution");
          break;
        case "svg-puzzle":
        case "svg-solution": {
          this.closeMenus();
          if (this.entry || this.clueOpen) this.finishEntry();
          const sol = a === "svg-solution";
          const { svg } = buildSvg(this.p, sol);
          downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${this.fileBase()}${sol ? "-loesung" : ""}.svg`);
          break;
        }
        case "frame":
          this.openSizeDialog("frame");
          break;
        case "pdf":
          this.openPdfDialog();
          break;
        case "generator":
          this.openGenerator();
          break;
        case "save":
          downloadPuzzle(this.p);
          this.flash("R\xE4tsel als Datei gespeichert");
          break;
        case "open":
          this.el.fileInput.click();
          break;
      }
    }
    setMode(mode) {
      if (this.p.mode === mode) return;
      if (this.entry || this.clueOpen) this.finishEntry();
      this.history.record(this.p);
      this.p.mode = mode;
      if (mode === "rect") {
        this.frameUnlocked = false;
        this.normalizeRect();
        this.flash("Rechteck-R\xE4tsel: Rahmen links und oben fix, nach rechts und unten erweiterbar");
      } else {
        this.flash("Freies R\xE4tsel: Der Rahmen dient nur zur Orientierung");
      }
      this.changed();
    }
    /** Welcher Rahmen-Anfasser liegt unter dem Mauszeiger? */
    lockHit(wpt) {
      return Math.hypot(wpt.x - LOCK_POS.x, wpt.y - LOCK_POS.y) <= Math.max(11, 14 / this.view.s);
    }
    /** Inhalt verschieben und die Ansicht mitziehen, damit optisch nichts springt. */
    shiftContent(dr, dc) {
      if (!dr && !dc) return;
      translate(this.p, dr, dc);
      this.view.tx -= dc * CELL * this.view.s;
      this.view.ty -= dr * CELL * this.view.s;
      if (this.cursor) this.cursor = { r: this.cursor.r + dr, c: this.cursor.c + dc };
    }
    /** Rechteck-Modus nach einer Änderung: nichts links/oberhalb, Rahmen umfasst alles. */
    normalizeRect() {
      if (this.p.mode !== "rect") return;
      const b = wordBounds(this.p);
      if (b) {
        const dr = Math.max(0, -b.minR);
        const dc = Math.max(0, -b.minC);
        this.shiftContent(dr, dc);
        this.p.frame = { rows: this.p.frame.rows + dr, cols: this.p.frame.cols + dc };
      }
      growFrame(this.p);
    }
    frameHandleAt(wpt) {
      const hit = Math.max(9, 13 / this.view.s);
      const unlocked = this.p.mode === "rect" && this.frameUnlocked;
      for (const h of frameHandles({ top: 0, left: 0, ...this.p.frame }, unlocked)) {
        if (Math.abs(wpt.x - h.x) <= hit && Math.abs(wpt.y - h.y) <= hit) return h.edge;
      }
      return null;
    }
    applySettings() {
      document.querySelectorAll("[data-setting]").forEach((cb) => {
        cb.checked = this.settings[cb.dataset.setting];
      });
      this.el.workspace.classList.toggle("panel-open", this.settings.panelOpen);
      document.querySelector('[data-action="panel"]')?.classList.toggle("active", this.settings.panelOpen);
      requestAnimationFrame(() => this.render());
    }
    openSizeDialog(mode) {
      const d = this.el.sizeDialog;
      const cols = d.querySelector("#size-cols");
      const rows = d.querySelector("#size-rows");
      d.querySelector("#size-title").textContent = mode === "new" ? "Neues R\xE4tsel" : "Rahmengr\xF6\xDFe \xE4ndern";
      const modePick = d.querySelector(".mode-pick");
      modePick.hidden = mode !== "new";
      d.querySelector(`input[name="kind"][value="${mode === "new" ? DEFAULT_MODE : this.p.mode}"]`).checked = true;
      d.querySelector("#size-note").textContent = mode === "new" ? "Das aktuelle R\xE4tsel wird ersetzt. R\xFCckg\xE4ngig ist m\xF6glich, sicherer ist vorher \u201ESpeichern\u201C." : this.p.mode === "rect" ? "Der Rahmen w\xE4chst nach rechts und unten. Kleiner als der Inhalt geht nicht." : "Der Rahmen dient nur zur Orientierung.";
      cols.value = String(mode === "new" ? DEFAULT_COLS : this.p.frame.cols);
      rows.value = String(mode === "new" ? DEFAULT_ROWS : this.p.frame.rows);
      d.returnValue = "";
      d.onclose = () => {
        if (d.returnValue !== "ok") return;
        const c = clamp(Math.round(+cols.value || DEFAULT_COLS), 3, 80);
        const r = clamp(Math.round(+rows.value || DEFAULT_ROWS), 3, 80);
        if (this.entry || this.clueOpen) this.finishEntry();
        this.history.record(this.p);
        if (mode === "new") {
          const kind = d.querySelector('input[name="kind"]:checked')?.value ?? "rect";
          const fill = this.p.fill;
          this.p = newPuzzle(r, c, kind);
          if (fill) this.p.fill = { ...fill };
          this.setSingle(null);
          this.cursor = null;
        } else {
          this.p.frame = { rows: r, cols: c };
          if (this.p.mode === "rect") growFrame(this.p);
        }
        this.changed();
        this.fitView();
      };
      d.showModal();
      cols.select();
    }
    /** Generator: Liste „Antwort = Frage“ → freies Rätsel. Die Liste bleibt gespeichert (Neu würfeln). */
    openGenerator() {
      if (this.entry || this.clueOpen) this.finishEntry();
      const d = document.querySelector("#gen-dialog");
      const ta = d.querySelector("#gen-text");
      const prev = d.querySelector("#gen-preview");
      const info = d.querySelector("#gen-info");
      const ok = d.querySelector("#gen-ok");
      const orderEls = d.querySelectorAll('input[name="gen-order"]');
      try {
        const saved = JSON.parse(localStorage.getItem("kwr.generator.v1") ?? "{}");
        if (saved.text && !ta.value) ta.value = saved.text;
        if (saved.order) orderEls.forEach((r) => r.checked = r.value === saved.order);
      } catch {
      }
      const answerFirst = () => d.querySelector('input[name="gen-order"]:checked').value === "answer";
      const esc3 = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
      const update = () => {
        const { items, errors } = parseList(ta.value, answerFirst());
        prev.innerHTML = items.map((it) => `<div><b>${esc3(normalizeInput(it.answer))}</b><span>${esc3(it.clue)}</span></div>`).join("") + errors.map((n3) => `<div class="err">Zeile ${n3}: nicht erkannt (Antwort = Frage)</div>`).join("");
        info.textContent = items.length ? `${items.length} ${items.length === 1 ? "Wort" : "W\xF6rter"} \u2013 das aktuelle R\xE4tsel wird ersetzt (R\xFCckg\xE4ngig m\xF6glich). Nochmal erzeugen ergibt eine andere Anordnung.` : "";
        ok.disabled = items.length < 2;
        ok.textContent = this.genUsed ? "Neu erzeugen" : "R\xE4tsel erzeugen";
      };
      ta.oninput = update;
      orderEls.forEach((r) => r.onchange = update);
      update();
      d.returnValue = "";
      d.onclose = () => {
        try {
          localStorage.setItem("kwr.generator.v1", JSON.stringify({ text: ta.value, order: answerFirst() ? "answer" : "clue" }));
        } catch {
        }
        if (d.returnValue !== "ok") return;
        const { items } = parseList(ta.value, answerFirst());
        this.flash("R\xE4tsel wird erzeugt \u2026");
        setTimeout(() => {
          const res = generate(items, 1500);
          if (!res) return;
          this.history.record(this.p);
          if (this.p.fill) res.puzzle.fill = { ...this.p.fill };
          this.p = res.puzzle;
          this.setSingle(null);
          this.cursor = null;
          this.genUsed = true;
          this.changed();
          this.fitView();
          const loose = res.loose.length ? ` \xB7 nicht verbunden: ${res.loose.join(", ")}` : "";
          this.flash(`${res.connected} von ${items.length} W\xF6rtern verbunden, ${res.crossings} Kreuzungen${loose} \u2013 \u201EGenerator\u201C \u2192 \u201ENeu erzeugen\u201C f\xFCr eine andere Anordnung`, 9e3);
        }, 30);
      };
      d.showModal();
      ta.focus();
    }
    openPdfDialog() {
      if (this.entry || this.clueOpen) this.finishEntry();
      const d = document.querySelector("#pdf-dialog");
      const title = d.querySelector("#pdf-title");
      const cell = d.querySelector("#pdf-cell");
      const puz = d.querySelector("#pdf-puzzle");
      const sol = d.querySelector("#pdf-solution");
      const info = d.querySelector("#pdf-info");
      const ok = d.querySelector("#pdf-ok");
      const a = printArea(this.p);
      title.value = this.p.title ?? "";
      cell.value = String(autoCellMm(this.p, !!title.value.trim()));
      const update = () => {
        const fit = maxFitMm(this.p, !!title.value.trim());
        cell.max = String(fit);
        const mm = +cell.value || autoCellMm(this.p, !!title.value.trim());
        const open = this.p.words.filter((w) => wordIssues(this.p, w).length).length;
        const parts = [
          `${a.cols} \xD7 ${a.rows} Felder \u2192 ${Math.round(a.cols * mm)} \xD7 ${Math.round(a.rows * mm)} mm auf A4`,
          mm > fit + 0.01 ? '<span class="warn">Zu gro\xDF f\xFCr eine A4-Seite \u2013 h\xF6chstens ' + fit + " mm</span>" : "",
          mm < 6 ? '<span class="warn">Sehr klein \u2013 Fragen werden schwer lesbar</span>' : "",
          open ? `<span class="warn">${open} ${open === 1 ? "Wort hat" : "W\xF6rter haben"} noch Hinweise (Pr\xFCfung)</span>` : ""
        ].filter(Boolean);
        info.innerHTML = parts.join("<br>");
        ok.disabled = !puz.checked && !sol.checked || mm > fit + 0.01 || mm < 4;
      };
      [title, cell, puz, sol].forEach((el) => el.oninput = update);
      update();
      d.returnValue = "";
      d.onclose = () => {
        if (d.returnValue !== "ok") return;
        const t = title.value.trim();
        if (t !== (this.p.title ?? "")) {
          this.p.title = t || void 0;
          this.changed();
        }
        const bytes = buildPdf(this.p, { title: t, puzzlePage: puz.checked, solutionPage: sol.checked, cellMm: +cell.value || 0 });
        const name = (t || "kreuzwortraetsel").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "kreuzwortraetsel";
        downloadPdf(bytes, name);
        this.flash("PDF erstellt");
      };
      d.showModal();
    }
    async importFile() {
      const f = this.el.fileInput.files?.[0];
      this.el.fileInput.value = "";
      if (!f) return;
      try {
        const p = await readPuzzleFile(f);
        if (this.entry || this.clueOpen) this.finishEntry();
        this.history.record(this.p);
        this.p = p;
        this.setSingle(null);
        this.cursor = null;
        this.changed();
        this.fitView();
        this.flash(`\u201E${f.name}\u201C ge\xF6ffnet`);
      } catch {
        this.flash("Diese Datei konnte nicht ge\xF6ffnet werden");
      }
    }
  };
  function gestureToShape(d, dr, dc) {
    const clue = d.start;
    switch (d.firstStep) {
      case "right":
        if (d.bent) {
          if (dc <= 1 && dr <= 0) d.bent = false;
        } else if (dr >= 1 && dc <= 1) d.bent = true;
        return d.bent ? { clue, start: "right", dir: "down", length: Math.max(1, dr + 1) } : { clue, start: "right", dir: "across", length: Math.max(1, dc) };
      case "below":
        if (d.bent) {
          if (dr <= 1 && dc <= 0) d.bent = false;
        } else if (dc >= 1 && dr <= 1) d.bent = true;
        return d.bent ? { clue, start: "below", dir: "across", length: Math.max(1, dc + 1) } : { clue, start: "below", dir: "down", length: Math.max(1, dr) };
      case "above":
        return { clue, start: "above", dir: "across", length: Math.max(1, dc + 1) };
      case "left":
      default:
        return { clue, start: "left", dir: "down", length: Math.max(1, dr + 1) };
    }
  }
  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  // src/main.ts
  var $ = (sel) => document.querySelector(sel);
  var editor = new Editor({
    workspace: $(".workspace"),
    canvas: $("#canvas"),
    svg: $("#board"),
    world: $("#world"),
    clueEditor: $("#clue-editor"),
    clueInput: $("#clue-input"),
    clueHint: $("#clue-hint"),
    status: $("#status"),
    stats: $("#stats"),
    zoomLabel: $("#zoom-label"),
    panel: $("#panel"),
    progress: $("#progress"),
    helpersMenu: $("#helpers-menu"),
    suggest: $("#suggest"),
    sizeDialog: $("#size-dialog"),
    fileInput: $("#file-input")
  });
  window.editor = editor;
})();
//# sourceMappingURL=app.js.map
