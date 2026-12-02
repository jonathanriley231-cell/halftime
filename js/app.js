/* Halftime: For you feed, likes, Up next, break timer, recap cards, progress. */
(async function () {
  // each lane is a topic with its own color
  const LANES = {
    act:    { name: "Actuarial life",   c: "var(--t1)" },
    health: { name: "Health insurance", c: "var(--t2)" },
    money:  { name: "Money & Exam FM",  c: "var(--t3)" },
    ai:     { name: "AI & data",        c: "var(--t4)" },
    sports: { name: "Sports & numbers", c: "var(--t5)" },
    tech:   { name: "Tech",             c: "var(--t6)" }
  };
  const LANE_KEYS = Object.keys(LANES);
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // a small topic-colored dot (shorts.js calls this too, by its old name)
  const ball = (lane) => `<i class="dot" style="--lc:${LANES[lane].c}" aria-hidden="true"></i>`;
  const laneTag = (lane) => `<span class="lane" style="--lc:${LANES[lane].c}">${ball(lane)}${LANES[lane].name}</span>`;
  const thumbUrl = (v) => `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`;

  /* ---------- data ---------- */
  let VIDEOS = [], SHORTS = [];
  // both lists download at the same time
  const getJSON = (u) => fetch(u, { cache: "no-cache" }).then((r) => r.json());
  const [vr, sr] = await Promise.allSettled([getJSON("data/videos.json?v=10"), getJSON("data/shorts.json?v=10")]);
  if (vr.status === "fulfilled") VIDEOS = vr.value;
  else $("#fy-grid").innerHTML = '<p class="empty">The video list didn\'t load. Open this page through its web address, not as a file on your computer.</p>';
  if (sr.status === "fulfilled") SHORTS = sr.value;
  // one name per channel (YouTube's feeds sometimes add a tagline or a trailing space)
  const CH_FIX = { "AHealthcareZ - Healthcare Finance Explained": "AHealthcareZ", "V Life Journal: Actuary, Risk, Career & Well-being": "V Life Journal" };
  for (const v of [...VIDEOS, ...SHORTS]) { const c = String(v.ch || "").trim(); v.ch = CH_FIX[c] || c; }
  const ALL = [...VIDEOS, ...(window.ORIGINALS || [])];
  const byId = Object.fromEntries(ALL.map((v) => [v.id, v]));
  const META = Object.fromEntries([...ALL, ...SHORTS].map((v) => [v.id, v])); // everything, shorts included, for taste

  /* ---------- progress (this browser only) ---------- */
  const KEY = "riskpool.v1";
  // seen: anything you started {at, pos, done, skip}; likes: id -> 1 (like) or -1 (not for me)
  const fresh = () => ({ watched: {}, seen: {}, likes: {}, fav: {}, laneSec: {}, totalSec: 0, points: 0, guessed: {}, lanesOn: LANE_KEYS.slice(), lanesKnown: ["act", "health", "money", "ai", "sports"], shortsSeen: {}, shortsFav: {}, chBlock: {}, timer: 45 });
  let P = fresh();
  try { P = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* private window etc. */ }
  // older saves: finished videos count as seen, and new topics start switched on
  for (const [id, w] of Object.entries(P.watched)) if (!P.seen[id]) P.seen[id] = { at: w.at, done: true };
  for (const k of LANE_KEYS) if (!P.lanesKnown.includes(k)) { P.lanesKnown.push(k); if (!P.lanesOn.includes(k)) P.lanesOn.push(k); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} };
  save();

  const mmss = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`; };
  const mins = (s) => (s < 60 ? "1 min" : Math.round(s / 60) + " min");
  // how long ago a video was uploaded, YouTube style
  const daysOld = (d) => Math.floor((Date.now() - Date.parse(d + "T12:00:00")) / 86400000);
  const ago = (d) => { const n = Math.max(0, daysOld(d));
    if (n < 1) return "today"; if (n < 2) return "yesterday"; if (n < 14) return n + " days ago";
    if (n < 60) return Math.floor(n / 7) + " weeks ago"; if (n < 730) return Math.floor(n / 30.4) + " months ago";
    return Math.floor(n / 365) + " years ago"; };
  const newest = (a, b) => (b.date || "").localeCompare(a.date || "");

  /* ---------- taste: what you like, learned from likes and what you finish or skip ---------- */
  const STOP = new Set("the and for are was this that with how why what you your his her its our who will can just about from into not but has have had out new get got one all more most than then them they their there when which would could should does did doing being been very much many some any each every here only also like make made really actually video videos wtf".split(" "));
  const WORDS = {};
  const words = (v) => WORDS[v.id] || (WORDS[v.id] = [...new Set(`${v.t} ${v.idea || ""} ${v.tag || ""}`.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)))]);
  // how much two videos are about the same thing (shared words, 0 to 1)
  function sim(a, b) {
    if (!a || !b) return 0;
    const A = words(a), B = new Set(words(b)); if (!A.length || !B.size) return 0;
    let n = 0; for (const w of A) if (B.has(w)) n++;
    return n / Math.sqrt(A.length * B.size);
  }
  function taste() {
    const lane = {}, ch = {}, liked = [];
    const add = (m, k, x) => { m[k] = (m[k] || 0) + x; };
    for (const [id, s] of Object.entries(P.seen)) {
      const v = META[id]; if (!v || s.broken) continue; // a broken embed says nothing about your taste
      // finished = small like, skipped fast = small dislike, in between counts by how much you watched
      const share = v.sec && s.pos ? Math.min(1, s.pos / v.sec) : 0;
      const w = s.done ? 0.5 : s.skip ? -0.35 : 0.05 + 0.4 * share;
      add(lane, v.lane, w); add(ch, v.ch, w); if (s.done) liked.push([v, 0.5]);
    }
    for (const [id, l] of Object.entries(P.likes)) {
      const v = META[id]; if (!v) continue;
      add(lane, v.lane, l > 0 ? 0.9 : -1.2); add(ch, v.ch, l > 0 ? 1.5 : -2);
      if (l > 0) liked.push([v, 1.5]);
    }
    return { lane, ch, liked: liked.slice(-40) };
  }
  // higher = more likely to show up; the random part keeps it from feeling like a playlist
  function score(v, T, after) {
    const t = Math.tanh, f = v.date ? daysOld(v.date) : 400;
    let s = 1 + 0.9 * t((T.lane[v.lane] || 0) / 4) + 1.1 * t((T.ch[v.ch] || 0) / 3);
    let k = 0; for (const [u, w] of T.liked) if (u.id !== v.id) k += w * sim(v, u);
    s += 0.9 * t(k / 2);
    s += f <= 7 ? 0.45 : f <= 30 ? 0.2 : f <= 120 ? 0.05 : 0;
    if (v.lane === "ai" && f <= 60) s += f <= 14 ? 0.35 : 0.15; // AI changes fast
    if (after) s += 0.8 * sim(v, after) + (after.lane === v.lane ? 0.15 : 0);
    return s + Math.random() * 0.9;
  }
  // "not for me" on a video, or a whole channel you hid
  const blocked = (id) => P.likes[id] === -1 || !!(META[id] && P.chBlock[META[id].ch]);
  // pick n videos you haven't started, best first, with no channel more than twice and no topic over about a third
  function recommend(n, opts = {}) {
    const T = taste(), skip = new Set(opts.exclude || []), after = opts.after ? META[opts.after] : null;
    const fits = (v) => (opts.only ? v.lane === opts.only : P.lanesOn.includes(v.lane)) && (!opts.newOnly || (v.date && daysOld(v.date) <= 7));
    let pool = ALL.filter((v) => fits(v) && !P.seen[v.id] && !blocked(v.id) && !skip.has(v.id));
    if (!pool.length) // everything's been seen: bring back what you liked or finished, oldest first
      pool = ALL.filter((v) => fits(v) && !blocked(v.id) && !skip.has(v.id) && P.seen[v.id] && (P.likes[v.id] === 1 || P.seen[v.id].done) && Date.now() - P.seen[v.id].at > 7 * 86400000);
    const sc = new Map(pool.map((v) => [v, score(v, T, after)]));
    const ranked = pool.slice().sort((a, b) => sc.get(b) - sc.get(a));
    const out = [], perCh = {}, perLane = {}, laneCap = opts.only ? n : Math.max(2, Math.round(n * 0.34));
    // a bigger page gets at least one video from every topic you have on, so nothing gets buried
    if (n >= 8 && !opts.only) for (const L of P.lanesOn) {
      const v = ranked.find((x) => x.lane === L); if (!v) continue;
      perCh[v.ch] = (perCh[v.ch] || 0) + 1; perLane[L] = (perLane[L] || 0) + 1; out.push(v);
    }
    for (const v of ranked) {
      if (out.includes(v)) continue;
      if (out.length >= n) break;
      if ((perCh[v.ch] || 0) >= 2 || (perLane[v.lane] || 0) >= laneCap) continue;
      perCh[v.ch] = (perCh[v.ch] || 0) + 1; perLane[v.lane] = (perLane[v.lane] || 0) + 1; out.push(v);
    }
    for (const v of ranked) { if (out.length >= n) break; if (!out.includes(v)) out.push(v); }
    return out.sort((a, b) => sc.get(b) - sc.get(a));
  }
  // a started video you can pick back up
  const resumable = (v) => { const s = P.seen[v.id]; return s && !s.done && !s.skip && !blocked(v.id) && v.type !== "original" && (s.pos || 0) >= 60 && s.pos < v.sec - 45; };

  /* ---------- home ---------- */
  function renderStats() {
    $("#s-exp").textContent = (P.totalSec / 3600).toFixed(1);
    $("#s-vid").textContent = Object.keys(P.watched).length + Object.keys(P.shortsSeen || {}).length;
    $("#s-pts").textContent = P.points;
  }
  // topics: story rings that fill toward full credibility (10 hours); tap to leave one out
  function renderTopics() {
    $("#topics").innerHTML = LANE_KEYS.map((k) => {
      const hrs = (P.laneSec[k] || 0) / 3600, z = Math.min(1, Math.sqrt(hrs / 10)), on = P.lanesOn.includes(k);
      const pic = VIDEOS.find((v) => v.lane === k);
      return `<button class="topic" data-lane="${k}" aria-pressed="${on}" style="--lc:${LANES[k].c};--p:${z.toFixed(3)}" title="${on ? "In your feed. Tap to leave it out." : "Left out. Tap to put it back."}">
        <span class="ring"><span class="pic"${pic ? ` style="background-image:url('${thumbUrl(pic)}')"` : ""}></span></span>
        <span class="nm">${LANES[k].name}</span><span class="hrs">${on ? hrs.toFixed(1) + " h, Z " + z.toFixed(2) : "Off"}</span></button>`;
    }).join("");
  }
  function toggleLane(k) {
    const on = P.lanesOn.includes(k);
    if (on && P.lanesOn.length === 1) return; // keep at least one topic
    P.lanesOn = on ? P.lanesOn.filter((x) => x !== k) : [...P.lanesOn, k];
    save(); renderTopics(); renderFeed();
  }
  $("#topics").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lane]"); if (b) toggleLane(b.dataset.lane);
  });

  function cardHTML(v, extra = "") {
    const seen = P.watched[v.id], s = P.seen[v.id];
    const bar = s && s.pos && !s.done ? `<span class="pbar"><i style="width:${Math.min(100, (s.pos / v.sec) * 100).toFixed(1)}%"></i></span>` : "";
    const flags = `<span class="dur">${mmss(v.sec)}</span>${seen ? '<span class="seen">Watched</span>' : v.date && daysOld(v.date) <= 7 ? '<span class="seen new">New</span>' : ""}${bar}`;
    const thumb = v.type === "original"
      ? `<div class="thumb"><em>Halftime original</em>${flags}</div>`
      : `<div class="thumb" style="background-image:url('${thumbUrl(v)}')">${flags}</div>`;
    return `<button class="card ${v.type === "original" ? "orig" : ""} ${seen ? "watched" : ""} ${extra}" data-id="${esc(v.id)}" style="--lc:${LANES[v.lane].c}">
      ${thumb}<div class="meta"><span class="ttl">${esc(v.t)}</span>
      <span class="ch">${ball(v.lane)}<span class="chlink" data-ch="${esc(v.ch)}">${esc(v.ch)}</span>${v.date ? `<span class="age">${ago(v.date)}</span>` : ""}${v.tag ? `<span class="tag">${esc(v.tag)}</span>` : ""}${P.likes[v.id] === 1 ? '<span class="tag">Liked</span>' : ""}</span></div></button>`;
  }

  // For you: a fresh, ranked grid every time you come home
  let feedList = [], feedShown = 12, chip = "all";
  const gone = new Map(); // id -> what it was before you tapped ✕, so Undo can put it back
  // chips across the top of the feed, like YouTube's: a quick filter that doesn't change your topics
  function renderChips() {
    const opts = [["all", "All"], ["new", "New this week"], ...P.lanesOn.map((k) => [k, LANES[k].name])];
    if (!opts.some(([k]) => k === chip)) chip = "all";
    $("#fy-chips").innerHTML = opts.map(([k, n]) => `<button data-c="${k}" aria-pressed="${chip === k}">${LANES[k] ? ball(k) : ""}${n}</button>`).join("");
  }
  $("#fy-chips").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (!b) return; chip = b.dataset.c; renderFeed(); });
  // "Because you liked ___": the closest unseen matches to the last thing you liked
  let bylIds = [];
  function renderByl() {
    const likedIds = Object.keys(P.likes).filter((id) => P.likes[id] === 1 && META[id]);
    const src = likedIds.length ? META[likedIds[likedIds.length - 1]] : null;
    let list = [];
    if (src) {
      const T = taste();
      list = ALL.filter((v) => v.id !== src.id && P.lanesOn.includes(v.lane) && !P.seen[v.id] && !blocked(v.id))
        .map((v) => [v, sim(v, src) * 3 + (v.ch === src.ch ? 0.6 : 0) + (v.lane === src.lane ? 0.3 : 0) + score(v, T) * 0.15])
        .sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]);
    }
    bylIds = list.map((v) => v.id);
    $("#byl-sec").hidden = list.length < 3;
    if (list.length >= 3) {
      $("#byl-h").textContent = `Because you liked "${src.t.length > 48 ? src.t.slice(0, 46).trim() + "…" : src.t}"`;
      $("#byl-row").innerHTML = list.map((v) => cardHTML(v)).join("");
    }
  }
  function renderFeed(reshuffle = true) {
    renderChips();
    if (reshuffle) {
      renderByl();
      const o = { exclude: $("#byl-sec").hidden ? [] : bylIds };
      if (chip === "new") o.newOnly = true; else if (chip !== "all") o.only = chip;
      // five pages of 12, each balanced on its own, so every screenful has a mix
      feedList = [];
      for (let pg = 0; pg < 5; pg++) { const more = recommend(12, Object.assign({}, o, { exclude: [...o.exclude, ...feedList.map((v) => v.id)] })); if (!more.length) break; feedList.push(...more); }
      feedShown = 12; gone.clear();
    }
    const goneHTML = (v) => { const g = gone.get(v.id);
      return `<div class="cardw gone" role="status"><p>${g.ch ? `You won't see <b>${esc(v.ch)}</b> in For you, Up next or Shorts.` : "Got it. You'll see less like this."}</p>
        <div class="gbtns"><button class="btn quiet" data-undo="${esc(v.id)}">Undo</button>${g.ch ? "" : `<button class="btn quiet" data-hidech="${esc(v.id)}">Hide ${esc(v.ch)}</button>`}</div></div>`; };
    $("#fy-grid").innerHTML = feedList.length
      ? feedList.slice(0, feedShown).map((v) => gone.has(v.id) ? goneHTML(v) : `<div class="cardw">${cardHTML(v)}<button class="nfm" data-nfm="${esc(v.id)}" aria-label="Not for me: ${esc(v.t)}" title="Not for me">✕</button></div>`).join("")
      : chip === "new" ? '<p class="empty">Nothing new this week that you haven\'t started. New videos arrive every Saturday.</p>'
      : '<p class="empty">You\'ve started everything in these topics. New videos arrive every Saturday, or turn another topic back on.</p>';
    $("#fy-more").hidden = feedShown >= feedList.length;
    const cont = Object.entries(P.seen).filter(([id]) => byId[id] && resumable(byId[id])).sort((a, b) => b[1].at - a[1].at).slice(0, 8).map(([id]) => byId[id]);
    $("#cont-sec").hidden = !cont.length;
    $("#cont-row").innerHTML = cont.map((v) => cardHTML(v)).join("");
    renderTimer();
  }
  // keep keyboard focus on the note that replaced a card
  const focusIn = (sel, id) => { const b = [...document.querySelectorAll(sel)].find((x) => Object.values(x.dataset)[0] === id); if (b) b.focus({ preventScroll: true }); };
  $("#fy-more").addEventListener("click", () => { feedShown += 12; renderFeed(false); });
  $("#fy-grid").addEventListener("click", (e) => {
    const x = e.target.closest("[data-nfm]");
    if (x) { const id = x.dataset.nfm; gone.set(id, { seen: P.seen[id] ? Object.assign({}, P.seen[id]) : null }); dislike(id); renderFeed(false); focusIn("[data-undo]", id); return; }
    const u = e.target.closest("[data-undo]");
    if (u) { const id = u.dataset.undo, g = gone.get(id); if (!g) return;
      delete P.likes[id]; if (g.seen) P.seen[id] = g.seen; else delete P.seen[id];
      if (g.ch) delete P.chBlock[g.ch];
      save(); gone.delete(id); renderFeed(false); return; }
    const h = e.target.closest("[data-hidech]");
    if (h) { const id = h.dataset.hidech, ch = byId[id].ch; P.chBlock[ch] = Date.now(); save();
      gone.get(id).ch = ch; feedList = feedList.filter((v) => v.id === id || v.ch !== ch); renderFeed(false); focusIn("[data-undo]", id); return; }
    const c = e.target.closest(".card"); if (c) startWatch(c.dataset.id);
  });
  for (const g of ["#cont-row", "#byl-row", "#s-grid", "#c-grid", "#hist-row", "#liked-row"]) $(g).addEventListener("click", (e) => { const c = e.target.closest(".card"); if (c) startWatch(c.dataset.id); });

  // break timer: off, or a length that marks halftime and checks in when time's up
  function renderTimer() {
    $("#timer").innerHTML = [[0, "Off"], [20, "20 min"], [45, "45 min"], [60, "60 min"]]
      .map(([m, n]) => `<button data-t="${m}" aria-pressed="${P.timer === m}">${n}</button>`).join("");
  }
  $("#timer").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (!b) return; P.timer = +b.dataset.t; save(); renderTimer(); });

  let libFilter = "all";
  function renderFilters() {
    const opts = [["all", "All"], ...LANE_KEYS.map((k) => [k, LANES[k].name]), ["new", "Not watched yet"]];
    $("#lib-filters").innerHTML = opts.map(([k, n]) => `<button data-f="${k}" aria-pressed="${libFilter === k}">${LANES[k] ? ball(k) : ""}${n}</button>`).join("");
  }
  $("#lib-filters").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; libFilter = b.dataset.f; renderFilters(); renderLibrary(); });
  function renderLibrary() {
    const list = ALL.filter((v) => libFilter === "all" || (libFilter === "new" ? !P.seen[v.id] : v.lane === libFilter)).sort(newest);
    $("#lib-grid").innerHTML = list.length ? list.map((v) => cardHTML(v)).join("") : '<p class="empty">You\'ve watched everything in this topic. Pick another one or rewatch something you saved.</p>';
    const favs = ALL.filter((v) => P.fav[v.id]);
    $("#fav-sec").hidden = !favs.length;
    $("#fav-grid").innerHTML = favs.map((v) => cardHTML(v)).join("");
  }
  for (const g of ["#lib-grid", "#fav-grid"]) $(g).addEventListener("click", (e) => {
    const c = e.target.closest(".card"); if (c) startWatch(c.dataset.id);
  });
  function renderHome() { renderStats(); renderTopics(); renderFeed(); renderFilters(); renderLibrary(); }

  /* ---------- likes ---------- */
  function like(id) { if (P.likes[id] === 1) delete P.likes[id]; else P.likes[id] = 1; save(); }
  function dislike(id) {
    if (P.likes[id] === -1) { delete P.likes[id]; save(); return; }
    P.likes[id] = -1; if (!P.seen[id]) P.seen[id] = { at: Date.now(), pos: 0, skip: true }; save();
  }

  /* ---------- views ---------- */
  let S = null;           // what you're watching now
  let curView = "home", backTo = "home";
  let yt = null, pending = null, countdown = 0;
  window.onYouTubeIframeAPIReady = () => {};

  function show(view) {
    for (const v of ["home", "player", "sum", "shorts", "search", "channel", "you"]) $("#v-" + v).hidden = v !== view;
    curView = view;
    document.body.classList.toggle("shorts-on", view === "shorts");
    $("#nav-lineup").setAttribute("aria-current", view === "shorts" ? "false" : "page");
    $("#nav-shorts").setAttribute("aria-current", view === "shorts" ? "page" : "false");
    if (view !== "shorts" && window.Shorts) window.Shorts.close();
    window.scrollTo({ top: 0 });
    // the phone's back gesture should step back inside Halftime, not leave it
    const away = !!(history.state && history.state.ht);
    if (view !== "home" && !away && !popSkip) history.pushState({ ht: 1 }, "");
    else if (view === "home" && away && !popSkip) { popSkip = true; history.back(); }
  }
  let popSkip = false;
  window.addEventListener("popstate", () => {
    if (popSkip) { popSkip = false; if (curView !== "home") history.pushState({ ht: 1 }, ""); return; }
    if (curView === "home") return;
    popSkip = true; // we're already off the extra entry; don't let the back below push or pop again
    if (curView === "search") $("#s-back").click();
    else if (curView === "channel") $("#c-back").click();
    else goHome();
    popSkip = false;
    if (curView !== "home") history.pushState({ ht: 1 }, "");
  });
  function stopSession() { if (!S) return; stopCountdown(); OrigPlayer.stop(); if (yt && yt.pauseVideo) yt.pauseVideo(); save(); S = null; }
  function goHome() { if (S && S.elapsed > 30) return endSession(); stopSession(); show("home"); renderHome(); }
  $("#home-btn").addEventListener("click", goHome);
  $("#nav-lineup").addEventListener("click", goHome);
  $("#nav-shorts").addEventListener("click", () => { stopSession(); show("shorts"); if (window.Shorts) window.Shorts.open(); });

  // start watching one video; after it, Up next keeps going with picks for you
  function startWatch(id) {
    if (!byId[id]) return;
    S = { cur: null, history: [], next: [], target: (P.timer || 0) * 60, elapsed: 0, itemSec: 0, ideas: [], pts: 0, onRecap: false, sinceOrig: 0, timesUp: false };
    $(".prog").hidden = !S.target;
    $("#p-target").textContent = P.timer + " min";
    $("#p-fill").style.width = "0%"; $("#p-elapsed").textContent = "0:00";
    show("player"); playItem(id);
  }

  /* ---------- player ---------- */
  function ytFrame() { return yt && yt.getIframe ? yt.getIframe() : null; }
  // YouTube's script can finish loading before this code is listening, so check for it directly
  setInterval(() => { if (pending && window.YT && YT.Player) { const p = pending; pending = null; loadYT(p.id, p.start); } }, 400);
  function loadYT(id, start = 0) {
    if (!window.YT || !YT.Player) { pending = { id, start }; return; }
    if (!yt) {
      yt = new YT.Player("yt", {
        host: "https://www.youtube-nocookie.com", videoId: id,
        playerVars: { autoplay: 1, rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3, origin: location.origin, start: Math.floor(start) },
        events: {
          onStateChange: (e) => { if (e.data === 0 && S && !S.onRecap) finishItem(true); },
          // a video the creator removed or blocked from embedding: skip it quietly and never offer it again
          onError: () => { if (!S || S.onRecap) return; const v = byId[S.cur]; if (!v || v.type === "original") return; P.seen[v.id] = { at: Date.now(), skip: true, broken: true }; save(); computeNext(); playNext(); }
        }
      });
    } else if (!yt.loadVideoById) { pending = { id, start }; // the player is still starting up; try again in a moment
    } else { yt.loadVideoById({ videoId: id, startSeconds: Math.floor(start) }); }
  }

  function setNow(v) {
    $("#n-lane").innerHTML = ball(v.lane) + LANES[v.lane].name; $("#n-lane").style.setProperty("--lc", LANES[v.lane].c);
    $("#n-title").textContent = v.t;
    $("#n-ch").innerHTML = `<span class="chlink" data-ch="${esc(v.ch)}">${esc(v.ch)}</span>` + esc((v.date ? ", " + ago(v.date) : "") + (v.tag ? " (" + v.tag.toLowerCase() + ")" : ""));
    const f = $("#b-fav"); f.setAttribute("aria-pressed", !!P.fav[v.id]); f.textContent = P.fav[v.id] ? "Saved" : "Save";
    const l = $("#b-like"); l.setAttribute("aria-pressed", P.likes[v.id] === 1); l.textContent = P.likes[v.id] === 1 ? "👍 Liked" : "👍 Like";
  }

  // what plays after this one: the best match for you, leaning toward what you just watched
  function computeNext() {
    const exclude = [...S.history, S.cur];
    S.next = recommend(5, { after: S.cur, exclude });
    if (S.sinceOrig >= 3) {
      const o = (window.ORIGINALS || []).find((o) => P.lanesOn.includes(o.lane) && !P.seen[o.id] && !exclude.includes(o.id));
      if (o) S.next = [o, ...S.next.filter((v) => v.id !== o.id)].slice(0, 5);
    }
  }

  function playItem(id) {
    stopCountdown();
    if (S.cur && S.cur !== id) S.history.push(S.cur);
    const v = byId[id];
    S.cur = id; S.itemSec = 0; S.onRecap = false;
    S.sinceOrig = v.type === "original" ? 0 : S.sinceOrig + 1;
    computeNext();
    $("#recap").hidden = true; $("#screen").classList.remove("carding");
    $("#b-done").disabled = false; $("#b-skip").disabled = false;
    setNow(v); renderNext();
    if (v.type === "original") {
      if (yt && yt.pauseVideo) yt.pauseVideo();
      const fr = ytFrame(); if (fr) fr.hidden = true;
      $("#orig").hidden = false; $("#o-pause").textContent = "Pause";
      OrigPlayer.play(v, { canvas: $("#ocv"), cap: $("#o-cap"), beats: $("#o-beats") }, () => finishItem(true));
    } else {
      OrigPlayer.stop(); $("#orig").hidden = true;
      const fr = ytFrame(); if (fr) fr.hidden = false;
      const s = P.seen[id];
      loadYT(id, resumable(v) ? Math.max(0, s.pos - 5) : 0); // pick up where you left off
    }
    window.scrollTo({ top: 0 });
  }
  function playNext() { const n = S && S.next[0]; if (n) playItem(n.id); else endSession(); }

  function renderNext() {
    $("#q-list").innerHTML = S.next.map((v) => {
      const th = v.type === "original" ? `<i class="qthumb o" style="--lc:${LANES[v.lane].c}">` : `<i class="qthumb" style="background-image:url('${thumbUrl(v)}')">`;
      return `<li><button data-id="${esc(v.id)}">${th}<em>${mmss(v.sec)}</em></i>
        <span class="t"><span title="${esc(v.t)}">${esc(v.t)}</span><small>${ball(v.lane)}${esc(v.ch)}</small></span></button></li>`;
    }).join("") || '<li class="note">Nothing left in your topics.</li>';
  }
  $("#q-list").addEventListener("click", (e) => { const b = e.target.closest("[data-id]"); if (b && S) { markLeft(); playItem(b.dataset.id); } });

  function addTime(lane) { P.totalSec++; P.laneSec[lane] = (P.laneSec[lane] || 0) + 1; }

  // anything that plays for 20 seconds counts as seen, so it won't come back as new
  function markSeen(v, pos) {
    const s = P.seen[v.id] || (P.seen[v.id] = { at: Date.now() });
    s.at = Date.now(); if (pos !== undefined) s.pos = Math.floor(pos); delete s.skip;
  }
  // leaving a video early: under 20 seconds is a quick skip (a small "not for me")
  function markLeft() {
    if (!S || !S.cur) return;
    const v = byId[S.cur];
    if (S.itemSec < 20 && v.sec > 60 && !(P.seen[v.id] && P.seen[v.id].done)) P.seen[v.id] = Object.assign(P.seen[v.id] || {}, { at: Date.now(), skip: true });
    save();
  }

  // one tick per second while something is actually playing
  setInterval(() => {
    if (!S || S.onRecap || $("#v-player").hidden) return;
    const v = byId[S.cur];
    const playing = v.type === "original" ? (OrigPlayer.raf && !OrigPlayer.paused)
      : (yt && yt.getPlayerState && yt.getPlayerState() === 1);
    if (!playing) return;
    S.elapsed++; S.itemSec++; addTime(v.lane);
    if (S.itemSec >= 20) markSeen(v, v.type === "original" ? S.itemSec : yt.getCurrentTime());
    $("#p-elapsed").textContent = mmss(S.elapsed);
    $("#p-fill").style.width = Math.min(100, (S.elapsed / S.target) * 100) + "%";
    if (S.elapsed % 10 === 0) { save(); renderStats(); }
  }, 1000);

  function finishItem(completed) {
    if (!S || S.onRecap) return;
    const v = byId[S.cur];
    if (yt && yt.pauseVideo && v.type !== "original") yt.pauseVideo();
    OrigPlayer.stop();
    if (completed) {
      P.watched[v.id] = { at: Date.now() };
      P.seen[v.id] = { at: Date.now(), done: true };
      if (!S.ideas.includes(v.id)) S.ideas.push(v.id);
    }
    save(); renderStats();
    showRecap(v);
  }

  function showRecap(v) {
    S.onRecap = true;
    const fr = ytFrame(); if (fr) fr.hidden = true;
    $("#orig").hidden = true;
    $("#screen").classList.add("carding");
    $("#b-done").disabled = true; $("#b-skip").disabled = true;
    const next = S.next[0];
    const timeUp = S.target && S.elapsed >= S.target && !S.timesUp;
    if (timeUp) S.timesUp = true;
    const label = v.src === "related" ? "Related idea" : "The idea";
    const guessed = P.guessed[v.id] !== undefined;
    const r = $("#recap"); r.style.setProperty("--lc", LANES[v.lane].c);
    r.innerHTML = `
      <div class="kicker">${laneTag(v.lane)}<span>${label}</span></div>
      <h3>${esc(v.t)}</h3>
      <p class="idea">${esc(v.idea)}</p>
      ${v.src === "related" ? '<p class="note">Written for this app as a related idea, not quoted from the video.</p>' : ""}
      ${v.q ? `<div class="guess"><span class="note">${guessed ? "Quick guess, already answered once" : "Quick guess, worth 1 point"}</span>
        <div class="ask">${esc(v.q.ask)}</div>
        <div class="opts">${v.q.opts.map((o, k) => `<button data-k="${k}">${esc(o)}</button>`).join("")}</div>
        <p class="why" hidden></p></div>` : ""}
      <div class="next">
        ${timeUp ? `<span class="up">That's your ${Math.round(S.target / 60)} minutes.${next ? ` Up next would be <b>${esc(next.t)}</b>.` : ""}</span>
                   <button class="btn primary" id="r-sum">End break</button>${next ? '<button class="btn" id="r-next">Keep going</button>' : ""}`
        : next ? `<span class="up" id="up">Up next: <b>${esc(next.t)}</b>, ${mins(next.sec)}</span>
                 <button class="btn primary" id="r-next">Play next</button>`
               : `<span class="up">You've started everything in your topics.</span><button class="btn primary" id="r-sum">See your break</button>`}
      </div>`;
    if (v.q) r.querySelector(".opts").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || r.querySelector(".opts").dataset.done) return;
      stopCountdown();
      const k = +b.dataset.k, right = k === v.q.a;
      r.querySelector(".opts").dataset.done = "1";
      r.querySelectorAll(".opts button").forEach((x, j) => { if (j === v.q.a) x.classList.add("right"); else if (j === k) x.classList.add("wrong"); });
      const why = r.querySelector(".why"); why.hidden = false; why.textContent = (right ? "Right. " : "Not quite. ") + v.q.why;
      if (right && !guessed) { P.points++; S.pts++; }
      P.guessed[v.id] = k; save(); renderStats();
    });
    r.hidden = false;
    const nb = r.querySelector("#r-next"); if (nb) nb.addEventListener("click", playNext);
    const sb = r.querySelector("#r-sum"); if (sb) sb.addEventListener("click", endSession);
    if (next && !timeUp) startCountdown(v.q ? 30 : 15);
    r.scrollTop = 0;
  }

  // auto-continue so you can zone out; any guess tap pauses it
  function startCountdown(secs) {
    stopCountdown(); let left = secs;
    const tick = () => {
      const up = $("#up"); if (!up || !S || !S.onRecap) return stopCountdown();
      const nb = $("#r-next"); if (nb) nb.textContent = `Play next in ${left}s`;
      if (left-- <= 0) { stopCountdown(); playNext(); }
    };
    tick(); countdown = setInterval(tick, 1000);
  }
  function stopCountdown() { clearInterval(countdown); countdown = 0; const nb = $("#r-next"); if (nb && $("#up")) nb.textContent = "Play next"; }

  $("#b-done").addEventListener("click", () => finishItem(true));
  $("#b-skip").addEventListener("click", () => {
    if (!S) return; OrigPlayer.stop(); if (yt && yt.pauseVideo) yt.pauseVideo();
    markLeft(); playNext();
  });
  $("#b-end").addEventListener("click", () => { if (S && !S.onRecap) markLeft(); endSession(); });
  $("#b-fav").addEventListener("click", () => {
    const v = byId[S.cur]; if (P.fav[v.id]) delete P.fav[v.id]; else P.fav[v.id] = Date.now(); save(); setNow(v);
  });
  $("#b-like").addEventListener("click", () => { const v = byId[S.cur]; like(v.id); setNow(v); computeNext(); renderNext(); });
  $("#b-nope").addEventListener("click", () => {
    if (!S) return; const v = byId[S.cur];
    dislike(v.id); OrigPlayer.stop(); if (yt && yt.pauseVideo) yt.pauseVideo();
    S.itemSec = 99; // a "not for me" already counts against it; don't double up with a quick-skip
    computeNext(); playNext();
  });
  // YouTube's keyboard shortcuts on a laptop: K pause/play, J/L back/forward 10 s, Shift+N next
  document.addEventListener("keydown", (e) => {
    const t = e.target && e.target.closest ? e.target : document.body;
    if (!S || $("#v-player").hidden || t.closest("input,textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
    const v = byId[S.cur], k = e.key.toLowerCase(), isYT = v.type !== "original" && yt && yt.getPlayerState;
    if (k === "k" && !S.onRecap) {
      e.preventDefault();
      if (isYT) { yt.getPlayerState() === 1 ? yt.pauseVideo() : yt.playVideo(); } else $("#o-pause").click();
    } else if ((k === "j" || k === "l") && isYT && !S.onRecap) {
      e.preventDefault(); yt.seekTo(Math.max(0, yt.getCurrentTime() + (k === "l" ? 10 : -10)), true);
    } else if (k === "n" && e.shiftKey) {
      e.preventDefault(); if (S.onRecap) playNext(); else $("#b-skip").click();
    }
  });
  $("#o-pause").addEventListener("click", () => { $("#o-pause").textContent = OrigPlayer.togglePause() ? "Play" : "Pause"; });
  $("#o-next").addEventListener("click", () => OrigPlayer.next());
  $("#o-voice").addEventListener("click", () => {
    OrigPlayer.voice = !OrigPlayer.voice; const b = $("#o-voice");
    b.setAttribute("aria-pressed", OrigPlayer.voice); b.textContent = "Read aloud: " + (OrigPlayer.voice ? "on" : "off");
    if (!OrigPlayer.voice && "speechSynthesis" in window) speechSynthesis.cancel();
  });

  function endSession() {
    if (!S) return show("home");
    stopCountdown(); OrigPlayer.stop(); if (yt && yt.pauseVideo) yt.pauseVideo();
    save();
    const ideas = S.ideas.map((id) => byId[id]);
    $("#sum").innerHTML = `
      <h2>${S.elapsed >= 60 ? "Nice break. Here's what you took in." : "Short one. Here's where you left off."}</h2>
      <div class="big"><div><b>${Math.round(S.elapsed / 60)}</b><span>minutes</span></div><div><b>${ideas.length}</b><span>videos</span></div><div><b>${S.pts}</b><span>points</span></div></div>
      ${ideas.length ? `<h3 class="sub">The ideas, one line each</h3><ul>${ideas.map((v) => `<li>${ball(v.lane)}<div><b>${esc(v.t)}</b>${esc(v.idea)}</div></li>`).join("")}</ul>` : '<p class="empty">No videos finished this time. Start another one whenever you like.</p>'}
      <div class="next" style="margin-top:22px"><button class="btn primary" id="again">Keep watching</button><button class="btn" id="tohome">Back home</button></div>`;
    $("#again").addEventListener("click", () => { const n = recommend(1)[0]; if (n) startWatch(n.id); else { show("home"); renderHome(); } });
    $("#tohome").addEventListener("click", () => { show("home"); renderHome(); });
    S = null;
    show("sum");
  }

  /* ---------- You: history, likes, saved, all videos ---------- */
  function openYou() {
    if (S && S.elapsed > 30) endSession(); else if (S) stopSession();
    const hist = Object.entries(P.seen).filter(([id, s]) => byId[id] && !s.skip).sort((a, b) => b[1].at - a[1].at).slice(0, 30).map(([id]) => byId[id]);
    $("#hist-sec").hidden = !hist.length; $("#hist-row").innerHTML = hist.map((v) => cardHTML(v)).join("");
    const liked = Object.keys(P.likes).filter((id) => P.likes[id] === 1 && byId[id]).reverse().map((id) => byId[id]);
    $("#liked-sec").hidden = !liked.length; $("#liked-row").innerHTML = liked.map((v) => cardHTML(v)).join("");
    renderFilters(); renderLibrary();
    show("you");
  }
  $("#you-btn").addEventListener("click", openYou);

  /* ---------- search and channel pages ---------- */
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, " ");
  // nicknames people actually search for
  const ALIAS = { "AHealthcareZ": "healthcare finance explained", "Marques Brownlee": "mkbhd", "StatQuest with Josh Starmer": "statquest josh starmer", "CarterPCs": "carter pcs", "Two Cents": "pbs", "KFF Health News": "kff", "DECADE by Scott Fawcett": "decade golf", "LastWeekTonight": "john oliver last week tonight" };
  const chName = (n) => norm(n + " " + (ALIAS[n] || ""));
  const CHANNELS = (() => { // channel name -> its videos and Shorts
    const m = {};
    for (const v of VIDEOS) (m[v.ch] || (m[v.ch] = { vids: [], shorts: 0, lanes: {} })).vids.push(v);
    for (const s of SHORTS) { const c = m[s.ch] || (m[s.ch] = { vids: [], shorts: 0, lanes: {} }); c.shorts++; }
    for (const [n, c] of Object.entries(m)) for (const v of c.vids) c.lanes[v.lane] = (c.lanes[v.lane] || 0) + 1;
    return m;
  })();
  const chLane = (n) => { const l = CHANNELS[n] && Object.entries(CHANNELS[n].lanes).sort((a, b) => b[1] - a[1])[0]; return l ? l[0] : (SHORTS.find((s) => s.ch === n) || {}).lane || "ai"; };
  const chipHTML = (n) => `<button class="chip" data-ch="${esc(n)}" style="--lc:${LANES[chLane(n)].c}"><span class="cav">${esc(n.trim()[0] || "?")}</span>${esc(n)}</button>`;
  function openSearch() {
    if (S) stopSession();
    // back goes to where you were, but never to a player you just left
    backTo = curView === "search" ? backTo : curView === "you" ? "you" : "home";
    show("search"); runSearch(); setTimeout(() => $("#q").focus(), 50);
  }
  function runSearch() {
    const q = norm($("#q").value).trim(), terms = q.split(/\s+/).filter(Boolean);
    const names = Object.keys(CHANNELS).filter((n) => CHANNELS[n].vids.length);
    if (!terms.length) {
      $("#s-chs").innerHTML = names.sort((a, b) => a.localeCompare(b)).map(chipHTML).join("");
      $("#s-note").textContent = `Your ${names.length} channels. Tap one to see everything from it, or type to search.`;
      $("#s-grid").innerHTML = ""; return;
    }
    const hay = (v) => norm(`${v.t} ${v.idea || ""} ${v.tag || ""} ${LANES[v.lane].name}`) + " " + chName(v.ch);
    const hits = ALL.filter((v) => terms.every((t) => hay(v).includes(t)))
      .map((v) => [v, terms.filter((t) => norm(v.t).includes(t)).length * 2 + terms.filter((t) => chName(v.ch).includes(t)).length + (P.seen[v.id] ? -1 : 0)])
      .sort((a, b) => b[1] - a[1] || newest(a[0], b[0])).map((x) => x[0]);
    const chHits = names.filter((n) => terms.every((t) => chName(n).includes(t)));
    $("#s-chs").innerHTML = chHits.map(chipHTML).join("");
    $("#s-note").textContent = hits.length ? `${hits.length} ${hits.length === 1 ? "video" : "videos"}` : "Nothing matches that. Try one word, like a topic or a channel.";
    $("#s-grid").innerHTML = hits.slice(0, 60).map((v) => cardHTML(v)).join("");
  }
  $("#search-btn").addEventListener("click", openSearch);
  $("#q").addEventListener("input", runSearch);
  $("#q").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#q").blur(); });
  $("#s-back").addEventListener("click", () => { $("#q").value = ""; backTo === "you" ? openYou() : goHome(); });
  $("#s-chs").addEventListener("click", (e) => { const b = e.target.closest("[data-ch]"); if (b) openChannel(b.dataset.ch); });

  let chBack = "home";
  function openChannel(name) {
    if (S) stopSession();
    chBack = curView === "search" ? "search" : curView === "you" ? "you" : "home";
    const c = CHANNELS[name] || { vids: [], shorts: 0 }, lane = chLane(name);
    const vids = c.vids.slice().sort(newest), seenN = vids.filter((v) => P.seen[v.id]).length;
    $("#c-av").textContent = name.trim()[0] || "?"; $("#c-av").style.setProperty("--lc", LANES[lane].c);
    $("#c-name").textContent = name;
    $("#c-meta").textContent = [LANES[lane].name, `${vids.length} ${vids.length === 1 ? "video" : "videos"}`, c.shorts ? `${c.shorts} Shorts` : "", vids.length ? `${seenN} watched` : ""].filter(Boolean).join(", ");
    renderChBlock(name);
    $("#c-grid").innerHTML = vids.length ? vids.map((v) => cardHTML(v)).join("") : '<p class="empty">This channel only has Shorts in Halftime so far. Find them in the Shorts tab.</p>';
    show("channel");
  }
  function renderChBlock(name) {
    const b = $("#c-block"), off = !!P.chBlock[name]; if (!b) return; b.dataset.ch = name;
    b.textContent = off ? "Show in my feed again" : "Hide from my feed";
    b.setAttribute("aria-pressed", off);
    $("#c-hidden").hidden = !off;
  }
  if ($("#c-block")) $("#c-block").addEventListener("click", () => { const n = $("#c-block").dataset.ch; if (P.chBlock[n]) delete P.chBlock[n]; else P.chBlock[n] = Date.now(); save(); renderChBlock(n); });
  $("#c-back").addEventListener("click", () => { if (chBack === "search") { show("search"); runSearch(); } else if (chBack === "you") openYou(); else goHome(); });
  // a channel name anywhere (cards, the player) opens that channel; runs before the card's own click
  document.addEventListener("click", (e) => {
    const l = e.target.closest(".chlink"); if (!l) return;
    e.stopPropagation(); e.preventDefault();
    if (S && S.elapsed > 30) { const n = l.dataset.ch; endSession(); openChannel(n); } else openChannel(l.dataset.ch);
  }, true);

  /* ---------- moving your history between devices (copy here, paste there) ---------- */
  const enc = (o) => "HT1:" + btoa(unescape(encodeURIComponent(JSON.stringify(o))));
  const dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s.trim().replace(/^HT1:/, "")))));
  $("#mv-copy").addEventListener("click", () => {
    const code = enc(P), box = $("#mv-text"), msg = $("#mv-msg");
    const fallback = () => { box.value = code; box.focus(); box.select(); msg.textContent = "Selected. Copy it, then paste it on your other device."; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(() => { msg.textContent = "Copied. Paste it into this box on your other device."; }, fallback);
    else fallback();
  });
  $("#mv-merge").addEventListener("click", () => {
    const msg = $("#mv-msg"); let o;
    try { o = dec($("#mv-text").value); } catch (e) { msg.textContent = "That doesn't look like a Halftime history code. Copy it again on the other device."; return; }
    const newer = (a, b) => (!a ? b : !b ? a : (b.at || b) > (a.at || a) ? b : a);
    for (const k of ["seen", "watched", "fav", "shortsSeen", "shortsFav", "chBlock"]) {
      const A = P[k] || (P[k] = {}), B = o[k] || {};
      for (const id of Object.keys(B)) A[id] = newer(A[id], B[id]);
    }
    for (const k of ["likes", "guessed"]) P[k] = Object.assign({}, o[k] || {}, P[k]); // this device wins ties
    P.totalSec = Math.max(P.totalSec, o.totalSec || 0); P.points = Math.max(P.points, o.points || 0);
    for (const [k, s] of Object.entries(o.laneSec || {})) P.laneSec[k] = Math.max(P.laneSec[k] || 0, s);
    save(); $("#mv-text").value = ""; renderHome();
    const n = Object.keys(o.seen || {}).length;
    msg.textContent = `Done. ${n} ${n === 1 ? "video" : "videos"} from your other device ${n === 1 ? "is" : "are"} now marked here too.`;
  });

  renderHome();
  // shared with shorts.js, plus debug hooks for testing
  window.__rp = { recommend, taste, score, like, dislike, P: () => P, save, renderStats, addTime, LANES, ball, esc, ALL, SHORTS, META, CHANNELS, openChannel, openSearch, openYou, startWatch, finishItem, get S() { return S; } };
})();
