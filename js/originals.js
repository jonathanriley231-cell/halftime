/* Risk Pool Originals: short animated explainers that play between videos.
   Each original is a list of beats (caption + canvas scene). Scenes draw from (ctx, w, h, p),
   where p goes 0 → 1 across the beat. */
(function () {
  const C = {
    ink: "#0b1022", text: "#ecf0f7", mute: "#9aa6c0", line: "#2a3555",
    amber: "#ffb547", red: "#ff7b7b", teal: "#4fd1b8", blue: "#86a8ff", dim: "#3a4566"
  };
  // small seeded random so every playback looks the same
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  const money = (n) => "$" + Math.round(n).toLocaleString("en-US");

  function font(ctx, px, weight = 700, fam = "Archivo, Arial Narrow, sans-serif") { ctx.font = `${weight} ${px}px ${fam}`; }

  /* ---------- Original 1: the risk pool ---------- */
  const COLS = 40, ROWS = 25, N = COLS * ROWS;
  const r1 = rng(7);
  const people = Array.from({ length: N }, (_, i) => ({ i, sick: false, tw: r1() }));
  // exactly 10 big claims (1 in 100)
  const sickIdx = new Set(); while (sickIdx.size < 10) sickIdx.add(Math.floor(r1() * N));
  sickIdx.forEach((i) => (people[i].sick = true));
  // simulated 20 years: average cost of a 10-person group vs a 1,000-person group
  // (1% chance of a $50k claim, routine care averages $400). Pick a seed where the small group
  // actually shows a few spikes, so the picture matches what usually happens over a longer run.
  let years = [];
  for (let seed = 1; seed < 500; seed++) {
    const r2 = rng(seed);
    const yearCost = () => (r2() < 0.01 ? 50000 : 0) + -Math.log(1 - r2()) * 400;
    const avg = (n) => { let s = 0; for (let k = 0; k < n; k++) s += yearCost(); return s / n; };
    years = Array.from({ length: 20 }, () => ({ one: avg(10), pool: avg(1000) }));
    const spikes = years.filter((y) => y.one > 3000).length;
    if (spikes >= 2 && spikes <= 4 && years.every((y) => y.one < 11500)) break;
  }

  function gridLayout(w, h) {
    const pad = Math.min(w, h) * 0.08, top = h * 0.08, gh = h * 0.6;
    const cw = (w - pad * 2) / COLS, ch = gh / ROWS, r = Math.max(1.4, Math.min(cw, ch) * 0.32);
    return { x: (i) => pad + (i % COLS + 0.5) * cw, y: (i) => top + (Math.floor(i / COLS) + 0.5) * ch, r };
  }

  const poolScenes = {
    dots(ctx, w, h, p) {
      const g = gridLayout(w, h), shown = Math.floor(ease(p * 1.4) * N);
      for (let i = 0; i < N; i++) {
        ctx.fillStyle = i < shown ? C.blue : C.dim; ctx.globalAlpha = i < shown ? 0.9 : 0.25;
        ctx.beginPath(); ctx.arc(g.x(i), g.y(i), g.r, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1; font(ctx, h * 0.05); ctx.fillStyle = C.text; ctx.textAlign = "right";
      ctx.fillText(shown.toLocaleString() + " people", w * 0.92, h * 0.06 + h * 0.02);
    },
    quiet(ctx, w, h, p, T) {
      const g = gridLayout(w, h);
      for (const q of people) {
        const blip = Math.sin(T * 2 + q.tw * 40) > 0.96;
        ctx.fillStyle = blip ? C.teal : C.blue; ctx.globalAlpha = blip ? 1 : 0.55;
        ctx.beginPath(); ctx.arc(g.x(q.i), g.y(q.i), g.r * (blip ? 1.5 : 1), 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1; font(ctx, h * 0.045, 600, "Inter, sans-serif"); ctx.fillStyle = C.teal; ctx.textAlign = "right";
      ctx.fillText("checkups, prescriptions: a few hundred dollars", w * 0.92, h * 0.06 + h * 0.02);
    },
    claims(ctx, w, h, p, T) {
      const g = gridLayout(w, h);
      for (const q of people) {
        const s = q.sick; const pulse = s ? 1.6 + Math.sin(T * 5) * 0.4 : 1;
        ctx.fillStyle = s ? C.red : C.blue; ctx.globalAlpha = s ? Math.min(1, p * 3) : 0.35;
        ctx.beginPath(); ctx.arc(g.x(q.i), g.y(q.i), g.r * (s ? pulse * ease(p * 3) + 1 : 1), 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1; font(ctx, h * 0.05); ctx.fillStyle = C.red; ctx.textAlign = "right";
      ctx.fillText("10 people × $50,000", w * 0.92, h * 0.06 + h * 0.02);
    },
    gamble(ctx, w, h, p, T) {
      const cx = w * 0.5, cy = h * 0.34, flip = Math.floor(T * 1.6) % 2;
      ctx.fillStyle = flip ? C.red : C.blue; ctx.beginPath(); ctx.arc(cx, cy, h * 0.11, 0, 7); ctx.fill();
      font(ctx, h * 0.07, 900); ctx.textAlign = "center"; ctx.fillStyle = C.text;
      ctx.fillText(flip ? "$50,000" : "$0", cx, cy + h * 0.025);
      font(ctx, h * 0.04, 600, "Inter, sans-serif"); ctx.fillStyle = C.mute;
      ctx.fillText("you, next year:  99% chance of ~$0 claims  ·  1% chance of $50,000", cx, cy + h * 0.2);
    },
    lln(ctx, w, h, p) {
      const L = w * 0.1, R = w * 0.92, T0 = h * 0.08, B = h * 0.62;
      const max = 12000, X = (i) => L + (i / 19) * (R - L), Y = (v) => B - (v / max) * (B - T0);
      ctx.strokeStyle = C.line; ctx.lineWidth = 1;
      font(ctx, h * 0.032, 500, "Inter, sans-serif"); ctx.fillStyle = C.mute; ctx.textAlign = "right";
      [0, 5000, 10000].forEach((v) => { ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(R, Y(v)); ctx.stroke(); ctx.fillText(money(v), L - 8, Y(v) + 4); });
      ctx.textAlign = "center"; ctx.fillText("20 years →", (L + R) / 2, B + h * 0.06);
      const n = Math.max(1, Math.floor(ease(p * 1.3) * 20));
      const line = (key, col, lw) => { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); for (let i = 0; i < n; i++) { const fn = i ? "lineTo" : "moveTo"; ctx[fn](X(i), Y(years[i][key])); } ctx.stroke(); };
      line("one", C.red, 2); line("pool", C.teal, 4);
      ctx.textAlign = "left"; font(ctx, h * 0.04);
      ctx.fillStyle = C.red; ctx.fillText("group of 10: jumps around", L + 6, T0 + h * 0.04);
      ctx.fillStyle = C.teal; ctx.fillText("group of 1,000: steady near $900", L + 6, T0 + h * 0.1);
    },
    premium(ctx, w, h, p) {
      const cx = w * 0.5; ctx.textAlign = "center";
      font(ctx, h * 0.035, 600, "Inter, sans-serif"); ctx.fillStyle = C.mute;
      ctx.fillText("expected cost per person = 1% × $50,000 + $400 routine care", cx, h * 0.14);
      font(ctx, h * 0.13, 900); ctx.fillStyle = C.teal; ctx.fillText("$900", cx, h * 0.32);
      const bw = w * 0.6 * ease(p * 1.5), bx = cx - w * 0.3, by = h * 0.42, bh = h * 0.07;
      ctx.fillStyle = C.teal; ctx.fillRect(bx, by, bw * 0.9, bh);
      ctx.fillStyle = C.amber; ctx.fillRect(bx + bw * 0.9, by, bw * 0.1, bh);
      font(ctx, h * 0.035, 600, "Inter, sans-serif"); ctx.textAlign = "left"; ctx.fillStyle = C.text;
      if (p > 0.5) ctx.fillText("claims $900  +  admin & margin $100  =  premium ≈ $1,000", bx, by + bh + h * 0.06);
    },
    outro(ctx, w, h, p, T) {
      poolScenes.quiet(ctx, w, h, p, T);
      ctx.fillStyle = "#0b1022cc"; ctx.fillRect(0, 0, w, h);
      ctx.textAlign = "center"; font(ctx, h * 0.09, 900); ctx.fillStyle = C.amber;
      ctx.fillText("LAW OF LARGE NUMBERS", w / 2, h * 0.34);
    }
  };

  /* ---------- Original 2: why claims show up late (IBNR) ---------- */
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  const PAID = [0.985, 0.97, 0.917, 0.85, 0.67, 0.279]; // share paid by Jun 30 (lag 5 → lag 0); lag 0, 1, 3 match the intern-sim data
  const lagScenes = {
    incur(ctx, w, h, p) {
      const L = w * 0.08, R = w * 0.92, y = h * 0.34;
      ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke();
      const all = ["Apr", "May", "Jun", "Jul", "Aug", "Sep"]; font(ctx, h * 0.04, 600, "Inter, sans-serif"); ctx.textAlign = "center";
      all.forEach((m, i) => { const x = L + (i + 0.5) * (R - L) / 6; ctx.fillStyle = C.mute; ctx.fillText(m, x, y + h * 0.08); });
      const x = L + (2 + 0.65) * (R - L) / 6;
      ctx.fillStyle = C.red; ctx.beginPath(); ctx.arc(x, y, h * 0.03 * ease(p * 3), 0, 7); ctx.fill();
      if (p > 0.3) { font(ctx, h * 0.045); ctx.fillStyle = C.text; ctx.fillText("Jun 20: incurred", x, y - h * 0.07); }
    },
    flow(ctx, w, h, p) {
      lagScenes.incur(ctx, w, h, 1);
      const L = w * 0.08, R = w * 0.92, y = h * 0.34, step = (R - L) / 6;
      const pts = [[2.65, "incurred", C.red], [3.5, "billed", C.amber], [4.6, "paid", C.teal]];
      const k = ease(p * 1.2) * 2;
      ctx.strokeStyle = C.amber; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(L + pts[0][0] * step, y);
      ctx.lineTo(L + (pts[0][0] + (pts[2][0] - pts[0][0]) * (k / 2)) * step, y); ctx.stroke();
      pts.forEach(([pos, label, col], i) => {
        if (k < i - 0.05) return; const x = L + pos * step;
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, h * 0.028, 0, 7); ctx.fill();
        font(ctx, h * 0.04); ctx.fillStyle = col; ctx.textAlign = "center"; ctx.fillText(label, x, y + h * 0.17);
      });
    },
    june30(ctx, w, h, p, T, dashed) {
      const L = w * 0.1, R = w * 0.9, B = h * 0.6, top = h * 0.08, bw = (R - L) / 6 * 0.62;
      font(ctx, h * 0.036, 600, "Inter, sans-serif"); ctx.textAlign = "center";
      MONTHS.forEach((m, i) => {
        const x = L + (i + 0.5) * (R - L) / 6, full = B - top, f = PAID[i] * ease(p * 1.4);
        ctx.strokeStyle = C.line; ctx.setLineDash(dashed ? [6, 5] : []); ctx.lineWidth = 2;
        ctx.strokeRect(x - bw / 2, top, bw, full); ctx.setLineDash([]);
        ctx.fillStyle = C.teal; ctx.fillRect(x - bw / 2, B - full * f, bw, full * f);
        if (dashed && PAID[i] < 0.9) { ctx.fillStyle = "#ffb54733"; ctx.fillRect(x - bw / 2, top, bw, full * (1 - PAID[i])); }
        ctx.fillStyle = C.mute; ctx.fillText(m, x, B + h * 0.06);
        ctx.fillStyle = C.text; if (p > 0.6) ctx.fillText(Math.round(PAID[i] * 100) + "%", x, B - full * PAID[i] - 8);
      });
      if (dashed) { font(ctx, h * 0.05); ctx.fillStyle = C.amber; ctx.textAlign = "right"; ctx.fillText("IBNR", R, top - 4 + h * 0.04); }
    },
    ibnr(ctx, w, h, p, T) { lagScenes.june30(ctx, w, h, 1, T, true); },
    triangle(ctx, w, h, p) {
      const rows = MONTHS, cols = 6, L = w * 0.2, top = h * 0.08, cw = (w * 0.7) / cols, ch = (h * 0.52) / rows.length;
      const cum = [0.279, 0.67, 0.85, 0.917, 0.97, 0.985];
      font(ctx, h * 0.032, 600, "Inter, sans-serif"); ctx.textAlign = "center"; ctx.fillStyle = C.mute;
      for (let c = 0; c < cols; c++) ctx.fillText("lag " + c, L + (c + 0.5) * cw, top - 6 + h * 0.0);
      const shown = ease(p * 1.3) * 21;
      let n = 0;
      rows.forEach((m, r) => {
        ctx.textAlign = "right"; ctx.fillStyle = C.mute; ctx.fillText(m, L - 10, top + (r + 0.65) * ch + h * 0.02);
        for (let c = 0; c < cols; c++) {
          const known = r + c <= 5, x = L + c * cw, y = top + r * ch + h * 0.02;
          ctx.strokeStyle = C.line; ctx.strokeRect(x + 2, y + 2, cw - 4, ch - 4);
          if (known && n++ < shown) {
            ctx.fillStyle = "#4fd1b833"; ctx.fillRect(x + 2, y + 2, cw - 4, ch - 4);
            ctx.fillStyle = C.text; ctx.textAlign = "center"; ctx.fillText(Math.round(cum[c] * 100) + "%", x + cw / 2, y + ch * 0.62);
          } else if (!known && p > 0.75) {
            ctx.fillStyle = C.amber; ctx.textAlign = "center"; ctx.fillText("?", x + cw / 2, y + ch * 0.62);
          }
        }
      });
    },
    outro(ctx, w, h, p, T) {
      lagScenes.ibnr(ctx, w, h, p, T);
      ctx.fillStyle = "#0b1022d9"; ctx.fillRect(0, 0, w, h);
      ctx.textAlign = "center"; font(ctx, h * 0.08, 900); ctx.fillStyle = C.amber;
      ctx.fillText("INCURRED BUT NOT REPORTED", w / 2, h * 0.34);
    }
  };

  window.ORIGINALS = [
    {
      id: "orig-pool", type: "original", lane: "health", sec: 63, src: "original",
      t: "Why insurance works at all", ch: "Risk Pool Original",
      idea: "One person's health costs are a gamble: $0 or $50,000. A thousand people's average barely moves from year to year. That steady average, plus a little for admin, becomes the premium. That's the law of large numbers.",
      q: { ask: "If 1 in 100 people has a $50,000 claim each year (and nothing else happens), what pure premium covers the pool?", opts: ["$50", "$500", "$5,000"], a: 1, why: "1% × $50,000 = $500 per person. Collect $500 from 1,000 people = $500,000, enough for the 10 big claims." },
      scenes: poolScenes,
      beats: [
        ["dots", "Meet 1,000 people. Each one pays into the same pool."],
        ["quiet", "Most years, most of them cost very little: checkups and a few prescriptions."],
        ["claims", "But about 1 in 100 gets seriously sick. One hospital stay can cost $50,000."],
        ["gamble", "For any one person, next year is a total gamble."],
        ["lln", "A small group's average still jumps around. A group of 1,000 barely moves from year to year."],
        ["premium", "That steady average, plus a little for admin, becomes the premium."],
        ["outro", "That's the law of large numbers, and it's the reason insurance works."]
      ]
    },
    {
      id: "orig-lag", type: "original", lane: "act", sec: 54, src: "original",
      t: "Why claims show up late", ch: "Risk Pool Original",
      idea: "Claims are incurred on the date of care but paid weeks or months later. On June 30, most of June's claims haven't been paid yet. Actuaries estimate that missing piece, called IBNR (incurred but not reported), from how past months filled in: the lag triangle you built in your intern project.",
      q: { ask: "On June 30, roughly how much of June's eventual claims has been paid?", opts: ["Under a third", "About two thirds", "Almost all of it"], a: 0, why: "In your intern-sim data only about 28% of a month's claims were paid in that same month (lag 0). The rest is IBNR." },
      scenes: lagScenes,
      beats: [
        ["incur", "You break your wrist on June 20. That's the date the claim is incurred."],
        ["flow", "The hospital bills the insurer in July. The insurer pays in August."],
        ["june30", "So on June 30, the insurer has paid only a small slice of June's claims."],
        ["ibnr", "The rest exists but hasn't been reported yet: IBNR, incurred but not reported."],
        ["triangle", "Actuaries use how past months filled in over time, a lag triangle, to estimate the missing part."],
        ["outro", "Get IBNR wrong and the company's profit is wrong. That's why it's an actuary's job."]
      ]
    }
  ];

  /* ---------- tiny player for originals ---------- */
  const BEAT_MS = 9000;
  const OP = {
    play(orig, els, onEnd) {
      this.stop();
      Object.assign(this, { orig, els, onEnd, i: 0, t0: performance.now(), paused: false, pausedAt: 0 });
      els.beats.innerHTML = orig.beats.map(() => "<i></i>").join("");
      this.showBeat();
      const loop = (now) => { this.raf = requestAnimationFrame(loop); this.frame(now); };
      this.raf = requestAnimationFrame(loop);
    },
    showBeat() {
      const [, cap] = this.orig.beats[this.i];
      this.els.cap.textContent = cap;
      [...this.els.beats.children].forEach((b, k) => b.classList.toggle("on", k <= this.i));
      this.t0 = performance.now();
      if (this.voice && "speechSynthesis" in window) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(cap); u.rate = 1.02; speechSynthesis.speak(u); }
    },
    frame(now) {
      const cv = this.els.canvas, ctx = cv.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      const el = this.paused ? this.pausedAt : now - this.t0, p = Math.min(1, el / BEAT_MS);
      const [scene] = this.orig.beats[this.i];
      this.orig.scenes[scene](ctx, w, h, p, now / 1000);
      if (!this.paused && el >= BEAT_MS) this.next();
    },
    next() {
      if (this.i >= this.orig.beats.length - 1) { const cb = this.onEnd; this.stop(); cb && cb(); return; }
      this.i++; this.showBeat();
    },
    togglePause() {
      if (this.paused) { this.t0 = performance.now() - this.pausedAt; this.paused = false; }
      else { this.pausedAt = performance.now() - this.t0; this.paused = true; }
      return this.paused;
    },
    stop() { cancelAnimationFrame(this.raf); this.raf = 0; if ("speechSynthesis" in window) speechSynthesis.cancel(); },
    voice: false
  };
  window.OrigPlayer = OP;
})();
