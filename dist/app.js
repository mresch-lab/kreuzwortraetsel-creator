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
  function newPuzzle(rows, cols) {
    return { version: 1, frame: { rows, cols }, words: [], letters: {} };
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
  function inFrame(p, pos) {
    return pos.r >= 0 && pos.c >= 0 && pos.r < p.frame.rows && pos.c < p.frame.cols;
  }
  function checkPlacement(p, cand, opts) {
    const bad = [];
    let reason;
    const fail = (msg, ...cells2) => {
      reason ?? (reason = msg);
      bad.push(...cells2);
    };
    if (!isValidArrow(cand.start, cand.dir)) {
      return { ok: false, reason: "Diese Pfeilrichtung gibt es nicht", badCells: [] };
    }
    const idx = buildIndex(p, cand.id);
    const cells = wordCells(cand);
    const clueK = posKey(cand.clue);
    if (cand.length < 2) fail("Ein Wort braucht mindestens 2 Buchstaben", ...cells);
    if (!opts.extend) {
      for (const pos of [cand.clue, ...cells]) {
        if (!inFrame(p, pos)) fail("Au\xDFerhalb des Rahmens \u2013 \u201ERaster erweitern\u201C aktivieren", pos);
      }
    }
    const ci = idx.get(clueK);
    if (ci) {
      if (ci.letterWords.length > 0) fail("Ein Fragek\xE4stchen kann nicht auf einem Buchstabenfeld liegen", cand.clue);
      if (ci.clueWords.length >= 2) fail("Dieses Fragek\xE4stchen hat schon zwei Fragen", cand.clue);
      else if (ci.clueWords.length === 1 && !isSplitPair(ci.clueWords[0].start, cand.start)) {
        fail("Geteiltes Fragek\xE4stchen: ein Wort beginnt rechts daneben, das andere darunter", cand.clue);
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
      for (const n of [before, after]) {
        if (isLetter(posKey(n))) fail("Das Wort w\xFCrde nahtlos an andere Buchstaben anschlie\xDFen", n);
      }
    }
    for (const w of p.words) {
      if (w.id === cand.id) continue;
      const wc = wordCells(w);
      const s = DIR_STEP[w.dir];
      const b = { r: wc[0].r - s.r, c: wc[0].c - s.c };
      const a = { r: wc[wc.length - 1].r + s.r, c: wc[wc.length - 1].c + s.c };
      for (const n of [b, a]) {
        if (newCellKeys.has(posKey(n))) fail("Ein bestehendes Wort w\xFCrde dadurch verl\xE4ngert", n);
      }
    }
    return { ok: bad.length === 0 && !reason, reason, badCells: bad };
  }
  function pruneLetters(p) {
    const covered = /* @__PURE__ */ new Set();
    for (const w of p.words) for (const c of wordCells(w)) covered.add(posKey(c));
    for (const k of Object.keys(p.letters)) {
      if (!covered.has(k) || !p.letters[k]) delete p.letters[k];
    }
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
    return a === "right" && b === "below" || a === "below" && b === "right";
  }
  var halfOrder = (w) => w.start === "below" ? 1 : 0;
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
  function contentBounds(p) {
    const b = { minR: 0, minC: 0, maxR: p.frame.rows - 1, maxC: p.frame.cols - 1 };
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
  function isPuzzle(x) {
    const p = x;
    return !!p && p.version === 1 && typeof p.frame?.rows === "number" && typeof p.frame?.cols === "number" && Array.isArray(p.words) && typeof p.letters === "object" && p.words.every((w) => typeof w.id === "string" && isValidArrow(w.start, w.dir) && typeof w.length === "number");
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

  // src/core/textfit.ts
  var DEFAULT_FIT = { maxSize: 9, minSize: 5.5, step: 0.25, lineHeight: 1.08 };
  function segments(word) {
    const out = [];
    let cur = "";
    for (const ch of word) {
      if (ch === "|") {
        if (cur) out.push({ text: cur, soft: true });
        cur = "";
      } else if (ch === "-") {
        out.push({ text: cur + "-", soft: false });
        cur = "";
      } else cur += ch;
    }
    if (cur) out.push({ text: cur, soft: false });
    if (out.length) out[out.length - 1] = { ...out[out.length - 1], soft: false };
    return out;
  }
  var join = (segs) => segs.map((s) => s.text).join("");
  function plainText(raw) {
    return raw.replace(/\|/g, "");
  }
  function layout(raw, width, size, measure2) {
    const lines = [];
    let forced = false;
    const fits = (t) => measure2(t, size) <= width + 0.01;
    for (const para of raw.split("\n")) {
      const words = para.split(/\s+/).filter(Boolean);
      let line = "";
      for (const word of words) {
        let segs = segments(word);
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
            let n = chars.length - 1;
            while (n > 1 && !fits(chars.slice(0, n).join("") + "-")) n--;
            lines.push(chars.slice(0, n).join("") + "-");
            segs = [{ text: chars.slice(n).join(""), soft: false }];
          }
        }
      }
      lines.push(line);
    }
    while (lines.length && lines[lines.length - 1] === "") lines.pop();
    return { lines, forced };
  }
  function fitText(raw, width, height, measure2, opts = DEFAULT_FIT) {
    if (!raw.trim()) return { lines: [], size: opts.maxSize, overflow: false };
    for (let size2 = opts.maxSize; size2 >= opts.minSize - 1e-9; size2 -= opts.step) {
      const { lines: lines2, forced } = layout(raw, width, size2, measure2);
      if (!forced && lines2.length * size2 * opts.lineHeight <= height + 0.01) {
        return { lines: lines2, size: size2, overflow: false };
      }
    }
    const size = opts.minSize;
    const { lines } = layout(raw, width, size, measure2);
    return { lines, size, overflow: lines.length * size * opts.lineHeight > height + 0.01 };
  }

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
  function fitClue(text, split) {
    const k = `${split ? 1 : 0}|${text}`;
    let r = fitCache.get(k);
    if (!r) {
      const b = clueTextBox(split, 0);
      r = fitText(text, b.w, b.h, measure, {
        maxSize: split ? 7.5 : 9,
        minSize: split ? 6 : 6.5,
        // kleiner wäre im Druck kaum lesbar
        step: 0.25,
        lineHeight: 1.08
      });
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
    warnSoft: "rgba(224,161,0,0.18)"
  };
  var PAD = 6;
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
    for (const [k, info] of idx) {
      if (info.letterWords.length === 0) continue;
      const [r, c] = k.split(",").map(Number);
      out.push(rect(r, c, `fill="#fff" stroke="${COLOR.ink}" stroke-width="1"`));
    }
    for (const k of inp.fixedKeys) {
      const [r, c] = k.split(",").map(Number);
      out.push(rect(r, c, `fill="${COLOR.fixed}"`));
    }
    if (sel) {
      for (const c of wordCells(sel)) out.push(rect(c.r, c.c, `fill="${COLOR.accentSoft}"`));
    }
    if (inp.cursor) out.push(rect(inp.cursor.r, inp.cursor.c, `fill="${COLOR.accentCursor}"`));
    for (const [k, info] of idx) {
      if (info.letterWords.length === 0) continue;
      const ch = p.letters[k];
      if (!ch) continue;
      const [r, c] = k.split(",").map(Number);
      out.push(
        `<text x="${c * CELL + CELL / 2}" y="${r * CELL + CELL / 2 + 1}" class="letter" font-family="${esc(LETTER_FONT)}" font-size="22" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="${COLOR.letter}">${esc(ch)}</text>`
      );
    }
    const seenClue = /* @__PURE__ */ new Set();
    for (const w of p.words) {
      const ck = posKey(w.clue);
      if (seenClue.has(ck)) continue;
      seenClue.add(ck);
      out.push(renderClueCell(p, w.clue, inp));
    }
    for (const w of p.words) out.push(renderArrow(w, wordsAtClue(p, w.clue).length > 1));
    if (inp.cursor) {
      const { r, c } = inp.cursor;
      out.push(
        `<rect x="${c * CELL + 1.5}" y="${r * CELL + 1.5}" width="${CELL - 3}" height="${CELL - 3}" fill="none" stroke="${COLOR.accent}" stroke-width="2.5" rx="2"/>`
      );
    }
    out.push(
      `<rect x="0" y="0" width="${p.frame.cols * CELL}" height="${p.frame.rows * CELL}" fill="none" stroke="${COLOR.frame}" stroke-width="3" ${inp.extend ? 'stroke-dasharray="10 6"' : ""} pointer-events="none"/>`
    );
    if (inp.preview) out.push(renderPreview(inp.preview));
    if (inp.showHandle && sel) {
      const h = handlePos(sel);
      out.push(
        `<circle class="len-handle" cx="${h.x}" cy="${h.y}" r="6" fill="#fff" stroke="${COLOR.accent}" stroke-width="2.5"/>`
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
      if (w.id === inp.selWordId) {
        const hy = split ? y0 + box.y - 0.5 : y0 + 1.5;
        const hh = split ? CELL / 2 - 2 : CELL - 3;
        parts.push(
          `<rect x="${x0 + 1.5}" y="${hy}" width="${CELL - 3}" height="${hh}" fill="none" stroke="${COLOR.accent}" stroke-width="2.5" rx="2"/>`
        );
      }
      if (inp.validate && wordIssues(p, w).length) {
        const my = split ? y0 + box.y + 3 : y0 + 5;
        parts.push(`<circle cx="${x0 + CELL - 5}" cy="${my}" r="3" fill="${COLOR.warn}" stroke="#16181d" stroke-width="0.8"/>`);
      }
    });
    return parts.join("");
  }
  function renderArrow(w, split) {
    const s = startPos(w);
    const x = s.c * CELL;
    const y = s.r * CELL;
    const tri = (pts) => `<polygon points="${pts.map((p) => p.join(",")).join(" ")}" fill="${COLOR.ink}"/>`;
    const line = (pts) => `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${COLOR.ink}" stroke-width="1.3"/>`;
    const T = 4.2;
    const L = 6.5;
    if (isStraight(w)) {
      if (w.dir === "across") {
        const yc = split ? y + CELL / 4 : y + CELL / 2;
        return tri([[x, yc - T], [x + L, yc], [x, yc + T]]);
      }
      const xc = x + CELL / 2;
      return tri([[xc - T, y], [xc + T, y], [xc, y + L]]);
    }
    const a = 6;
    const k = 7.5;
    switch (w.start) {
      case "below":
        return line([[x + a, y], [x + a, y + k], [x + a + 3, y + k]]) + tri([[x + a + 3, y + k - T], [x + a + 3 + L, y + k], [x + a + 3, y + k + T]]);
      case "above":
        return line([[x + a, y + CELL], [x + a, y + CELL - k], [x + a + 3, y + CELL - k]]) + tri([[x + a + 3, y + CELL - k - T], [x + a + 3 + L, y + CELL - k], [x + a + 3, y + CELL - k + T]]);
      case "right":
        return line([[x, y + a], [x + k, y + a], [x + k, y + a + 3]]) + tri([[x + k - T, y + a + 3], [x + k + T, y + a + 3], [x + k, y + a + 3 + L]]);
      case "left":
        return line([[x + CELL, y + a], [x + CELL - k, y + a], [x + CELL - k, y + a + 3]]) + tri([[x + CELL - k - T, y + a + 3], [x + CELL - k + T, y + a + 3], [x + CELL - k, y + a + 3 + L]]);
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
    out.push(renderArrow({ ...pv.shape, id: "", text: "" }, false));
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
    return `<defs><pattern id="grid" width="${CELL}" height="${CELL}" patternUnits="userSpaceOnUse"><path d="M ${CELL} 0 L 0 0 0 ${CELL}" fill="none" stroke="${COLOR.gridLine}" stroke-width="1"/></pattern></defs>`;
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

  // src/ui/storage.ts
  var PUZZLE_KEY = "kwr.puzzle.v1";
  var SETTINGS_KEY = "kwr.settings.v1";
  var DEFAULT_SETTINGS = { extend: false, validate: true, panelOpen: true, onlyIncomplete: false };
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
    a.click();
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
  var ZOOM_MIN = 0.25;
  var ZOOM_MAX = 5;
  var HINT = "Ziehen: Wort anlegen \xB7 Klick auf Fragek\xE4stchen: ausw\xE4hlen \xB7 Doppelklick: Frage bearbeiten \xB7 Leertaste + Ziehen: verschieben \xB7 Strg + Mausrad: zoomen";
  var Editor = class {
    constructor(el) {
      this.el = el;
      this.history = new History();
      this.view = { s: 1, tx: 0, ty: 0 };
      this.selWordId = null;
      this.cursor = null;
      this.entry = null;
      this.drag = null;
      this.spaceDown = false;
      this.clueOpen = false;
      this.clueOriginal = "";
      this.clueRecorded = false;
      this.statusTimer = 0;
      this.saveTimer = 0;
      this.lastClick = null;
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
        this.selWordId = id;
        this.cursor = wordCells(w)[0];
        this.ensureVisible(w);
        this.render();
        this.el.canvas.focus({ preventScroll: true });
      };
      this.beginClueEdit = (id) => {
        this.history.record(this.p);
        if (this.selWordId !== id) {
          this.selWordId = id;
          this.cursor = null;
        }
      };
      this.setClueText = (id, text) => {
        const w = findWord(this.p, id);
        if (!w) return;
        w.text = text;
        this.changed();
      };
      this.p = loadPuzzle() ?? newPuzzle(DEFAULT_ROWS, DEFAULT_COLS);
      this.settings = loadSettings();
      this.el.svg.insertAdjacentHTML("afterbegin", gridPatternDefs());
      this.panel = new Panel(el.panel, this);
      this.bind();
      this.applySettings();
      requestAnimationFrame(() => {
        this.fitView();
        this.render();
      });
    }
    // =====================================================================
    // Zeichnen
    // =====================================================================
    render() {
      const sel = findWord(this.p, this.selWordId);
      if (!sel) this.selWordId = null;
      const fixedKeys = /* @__PURE__ */ new Set();
      if (this.entry?.isNew && this.entry.phase === "letters" && sel) {
        const cells = wordCells(sel);
        this.entry.fixed.forEach((i) => cells[i] && fixedKeys.add(posKey(cells[i])));
      }
      let preview = null;
      if (this.drag?.kind === "create" && this.drag.shape && this.drag.result) {
        preview = { shape: this.drag.shape, ok: this.drag.result.ok, badCells: this.drag.result.badCells };
      }
      if (this.drag?.kind === "length" && this.drag.shape && this.drag.result) {
        preview = { shape: this.drag.shape, ok: this.drag.result.ok, badCells: this.drag.result.badCells };
      }
      this.el.world.innerHTML = renderWorld({
        p: this.p,
        selWordId: this.selWordId,
        cursor: this.cursor,
        fixedKeys,
        preview,
        validate: this.settings.validate,
        extend: this.settings.extend,
        showHandle: !!sel && !this.drag && !this.entry
      });
      this.applyTransform();
      this.panel.update();
      this.updateChrome();
      if (this.clueOpen) this.positionClueEditor();
    }
    applyTransform() {
      const { s, tx, ty } = this.view;
      this.el.world.setAttribute("transform", `translate(${tx} ${ty}) scale(${s})`);
      this.el.zoomLabel.textContent = `${Math.round(s * 100)} %`;
    }
    updateChrome() {
      const q = (a) => document.querySelector(`[data-action="${a}"]`);
      q("undo").disabled = !this.history.canUndo;
      q("redo").disabled = !this.history.canRedo;
      q("delete").disabled = !this.selWordId;
      const n = this.p.words.length;
      const open = this.settings.validate ? this.p.words.filter((w) => wordIssues(this.p, w).length).length : 0;
      this.el.stats.textContent = `${n} ${n === 1 ? "Wort" : "W\xF6rter"}${this.settings.validate && open ? ` \xB7 ${open} mit Hinweisen` : ""} \xB7 Rahmen ${this.p.frame.cols} \xD7 ${this.p.frame.rows}`;
    }
    changed() {
      clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => savePuzzle(this.p), 250);
      this.render();
    }
    flash(msg, ms = 2500) {
      this.el.status.textContent = msg;
      this.el.status.classList.add("flash");
      clearTimeout(this.statusTimer);
      this.statusTimer = window.setTimeout(() => this.showHint(), ms);
    }
    showHint(text = HINT) {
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
      document.addEventListener("keyup", (e) => {
        if (e.key === " ") {
          this.spaceDown = false;
          this.el.canvas.classList.remove("panning");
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
    }
    onPointerDown(e) {
      if (this.clueOpen) this.confirmClue(false);
      const svg = this.el.svg;
      if (e.button === 1 || e.button === 0 && this.spaceDown) {
        e.preventDefault();
        this.drag = { kind: "pan", x: e.clientX, y: e.clientY, tx: this.view.tx, ty: this.view.ty };
        svg.setPointerCapture(e.pointerId);
        this.el.canvas.classList.add("panning");
        return;
      }
      if (e.button !== 0) return;
      const wpt = this.toWorld(e.clientX, e.clientY);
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
      if (this.entry) this.finishEntry();
      const cell = this.toCell(e.clientX, e.clientY);
      const info = buildIndex(this.p).get(posKey(cell));
      if (info && info.letterWords.length) {
        this.placeCursor(cell);
        return;
      }
      const half = wpt.y - cell.r * CELL < CELL / 2 ? 0 : 1;
      this.drag = {
        kind: "create",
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
      if (!d) {
        this.updateHoverCursor(e);
        return;
      }
      if (d.kind === "pan") {
        this.view.tx = d.tx + e.clientX - d.x;
        this.view.ty = d.ty + e.clientY - d.y;
        this.applyTransform();
        if (this.clueOpen) this.positionClueEditor();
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
          d.result = checkPlacement(this.p, d.shape, { extend: this.settings.extend });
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
        d.shape = gestureToShape(d, dr, dc);
        d.result = checkPlacement(this.p, d.shape, { extend: this.settings.extend });
      }
      const newKey = d.shape ? `${d.shape.start}${d.shape.dir}${d.shape.length}` : "";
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
      if (d.kind === "length") {
        const w = findWord(this.p, d.wordId);
        if (w && d.shape && d.result?.ok && d.shape.length !== w.length) {
          this.history.record(this.p);
          findWord(this.p, d.wordId).length = d.shape.length;
          pruneLetters(this.p);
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
          this.select(null);
        }
        return;
      }
      if (d.result?.ok) this.createWord(d.shape);
      else {
        this.flash(d.result?.reason ?? "Nicht m\xF6glich");
        this.render();
      }
    }
    showDragStatus(r) {
      if (r.ok) this.showHint("Loslassen, um das Wort anzulegen");
      else {
        this.el.status.textContent = r.reason ?? "Nicht m\xF6glich";
        this.el.status.classList.add("flash");
      }
    }
    updateHoverCursor(e) {
      if (this.spaceDown) return;
      const sel = findWord(this.p, this.selWordId);
      const cv = this.el.canvas;
      if (sel && !this.entry) {
        const wpt = this.toWorld(e.clientX, e.clientY);
        const h = handlePos(sel);
        if (Math.hypot(wpt.x - h.x, wpt.y - h.y) <= Math.max(9, 12 / this.view.s)) {
          cv.dataset.hover = sel.dir === "across" ? "resize-x" : "resize-y";
          return;
        }
      }
      const info = buildIndex(this.p).get(posKey(this.toCell(e.clientX, e.clientY)));
      cv.dataset.hover = info?.letterWords.length ? "letter" : info?.clueWords.length ? "clue" : "empty";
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
    createWord(shape) {
      this.history.record(this.p);
      const w = { id: uid(), clue: shape.clue, start: shape.start, dir: shape.dir, length: shape.length, text: "" };
      this.p.words.push(w);
      this.selWordId = w.id;
      this.cursor = null;
      this.entry = { wordId: w.id, isNew: true, phase: "clue", fixed: fixedIndices(this.p, w) };
      this.changed();
      this.openClueEditor(w);
    }
    select(id) {
      this.selWordId = id;
      this.cursor = null;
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
      this.selWordId = w.id;
      this.cursor = cell;
      this.render();
      this.panel.reveal(w.id);
    }
    deleteWord(id) {
      this.history.record(this.p);
      removeWord(this.p, id);
      this.selWordId = null;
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
      this.positionClueEditor();
      this.updateClueHint(w);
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
      } else {
        this.cursor = cells[0];
      }
      this.selWordId = w.id;
      this.render();
    }
    finishEntry() {
      if (this.clueOpen) this.closeClueEditor();
      this.entry = null;
      this.cursor = null;
      this.render();
    }
    /** Esc während des Anlegens: neues Wort komplett verwerfen. */
    discardNew() {
      this.closeClueEditor();
      const prev = this.history.drop();
      if (prev) this.p = prev;
      this.entry = null;
      this.cursor = null;
      this.selWordId = null;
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
        const j = this.nextIndex(w, i, 1);
        if (j === null) {
          if (this.entry?.isNew) {
            this.finishEntry();
            this.changed();
            return;
          }
          break;
        }
        this.cursor = cells[j];
      }
      this.changed();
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
      const n = { r: this.cursor.r + dr, c: this.cursor.c + dc };
      const ws = buildIndex(this.p).get(posKey(n))?.letterWords ?? [];
      if (!ws.length) return;
      const axis = dc !== 0 ? "across" : "down";
      const cur = findWord(this.p, this.selWordId);
      const w = ws.find((x) => x.dir === axis) ?? ws.find((x) => cur && x.id === cur.id) ?? ws[0];
      if (this.entry) this.finishEntry();
      this.selWordId = w.id;
      this.cursor = n;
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
          this.el.canvas.classList.add("panning");
        }
        return;
      }
      if (e.key === "Escape") {
        if (this.entry?.isNew) this.discardNew();
        else this.select(null);
        return;
      }
      if (this.cursor) {
        if (e.key === "Backspace") {
          e.preventDefault();
          this.backspace();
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
      const sel = findWord(this.p, this.selWordId);
      if (sel) {
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          this.deleteWord(sel.id);
          return;
        }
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
          if (this.selWordId) this.deleteWord(this.selWordId);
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
        case "frame":
          this.openSizeDialog("frame");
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
      d.querySelector("#size-note").textContent = mode === "new" ? "Das aktuelle R\xE4tsel wird ersetzt. R\xFCckg\xE4ngig ist m\xF6glich, sicherer ist vorher \u201ESpeichern\u201C." : "Der Rahmen zeigt die Zielgr\xF6\xDFe. W\xF6rter au\xDFerhalb bleiben erhalten.";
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
          this.p = newPuzzle(r, c);
          this.selWordId = null;
          this.cursor = null;
        } else {
          this.p.frame = { rows: r, cols: c };
        }
        this.changed();
        this.fitView();
      };
      d.showModal();
      cols.select();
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
        this.selWordId = null;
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
    sizeDialog: $("#size-dialog"),
    fileInput: $("#file-input")
  });
  window.editor = editor;
})();
//# sourceMappingURL=app.js.map
