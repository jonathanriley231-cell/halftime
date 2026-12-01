/* Halftime: home, library, session builder, player, recap cards, progress. */
(async function () {
  // each lane is a topic with its own color
  const LANES = {
    act:    { name: "Actuarial life",   c: "var(--t1)" },
    health: { name: "Health insurance", c: "var(--t2)" },
    money:  { name: "Money & Exam FM",  c: "var(--t3)" },
    ai:     { name: "AI & data",        c: "var(--t4)" },
    sports: { name: "Sports & numbers", c: "var(--t5)" }
  };
  const LANE_KEYS = Object.keys(LANES);
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // a small topic-colored dot (shorts.js calls this too, by its old name)
  const ball = (lane) => `<i class="dot" style="--lc:${LANES[lane].c}" aria-hidden="true"></i>`;
  const laneTag = (lane) => `<span class="lane" style="--lc:${LANES[lane].c}">${ball(lane)}${LANES[lane].name}</span>`;
  const thumbUrl = (v) => `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`;

  /* ---------- data ---------- */
  let VIDEOS = [];
  try { VIDEOS = await (await fetch("data/videos.json?v=6", { cache: "no-cache" })).json(); }
  catch (e) { $("#lib-grid").innerHTML = '<p class="empty">The video list didn\'t load. Open this page through its web address, not as a file on your computer.</p>'; }
  const ALL = [...VIDEOS, ...(window.ORIGINALS || [])];
  const byId = Object.fromEntries(ALL.map((v) => [v.id, v]));

  /* ---------- progress (this browser only) ---------- */
  const KEY = "riskpool.v1";
  const fresh = () => ({ watched: {}, fav: {}, laneSec: {}, totalSec: 0, points: 0, guessed: {}, lanesOn: LANE_KEYS.slice(), shortsSeen: {}, shortsFav: {} });
  let P = fresh();
  try { P = Object.assign(fresh(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* private window etc. */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} };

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
      return `<button class="topic" data-lane="${k}" aria-pressed="${on}" style="--lc:${LANES[k].c};--p:${z.toFixed(3)}" title="${on ? "In your next break. Tap to leave it out." : "Left out. Tap to put it back."}">
        <span class="ring"><span class="pic"${pic ? ` style="background-image:url('${thumbUrl(pic)}')"` : ""}></span></span>
        <span class="nm">${LANES[k].name}</span><span class="hrs">${on ? hrs.toFixed(1) + " h, Z " + z.toFixed(2) : "Off"}</span></button>`;
    }).join("");
  }
  function toggleLane(k) {
    const on = P.lanesOn.includes(k);
    if (on && P.lanesOn.length === 1) return; // keep at least one topic
    P.lanesOn = on ? P.lanesOn.filter((x) => x !== k) : [...P.lanesOn, k];
    save(); renderTopics(); renderBreaks();
  }
  $("#topics").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lane]"); if (b) toggleLane(b.dataset.lane);
  });

  // each break card previews the exact lineup you'll get if you tap it
  const PREVIEW = {};
  function renderBreaks() {
    document.querySelectorAll(".len").forEach((b) => {
      const m = +b.dataset.min, q = buildQueue(m); PREVIEW[m] = q;
      const vids = q.map((id) => byId[id]), first = vids.find((v) => v.type !== "original");
      b.querySelector(".peek").innerHTML = q.length
        ? `<span class="stack">${vids.filter((v) => v.type !== "original").slice(0, 3).map((v) => `<i style="background-image:url('${thumbUrl(v)}')"></i>`).join("")}</span>
           <span class="txt"><b>${q.length} videos</b>${first ? `, starting with ${esc(first.ch)}` : ""}</span>`
        : `<span class="txt">Nothing left in these topics</span>`;
      b.setAttribute("aria-label", `Start a ${m} minute break, ${q.length} videos`);
    });
  }

  function cardHTML(v) {
    const seen = P.watched[v.id];
    const flags = `<span class="dur">${mmss(v.sec)}</span>${seen ? '<span class="seen">Watched</span>' : v.date && daysOld(v.date) <= 7 ? '<span class="seen new">New</span>' : ""}`;
    const thumb = v.type === "original"
      ? `<div class="thumb"><em>Halftime original</em>${flags}</div>`
      : `<div class="thumb" style="background-image:url('${thumbUrl(v)}')">${flags}</div>`;
    return `<button class="card ${v.type === "original" ? "orig" : ""} ${seen ? "watched" : ""}" data-id="${esc(v.id)}" style="--lc:${LANES[v.lane].c}">
      ${thumb}<div class="meta"><span class="ttl">${esc(v.t)}</span>
      <span class="ch">${ball(v.lane)}${esc(v.ch)}${v.date ? `<span class="age">${ago(v.date)}</span>` : ""}${v.tag ? `<span class="tag">${esc(v.tag)}</span>` : ""}</span></div></button>`;
  }
  let libFilter = "all";
  function renderFilters() {
    const opts = [["all", "All"], ...LANE_KEYS.map((k) => [k, LANES[k].name]), ["new", "Not watched yet"]];
    $("#lib-filters").innerHTML = opts.map(([k, n]) => `<button data-f="${k}" aria-pressed="${libFilter === k}">${LANES[k] ? ball(k) : ""}${n}</button>`).join("");
  }
  $("#lib-filters").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; libFilter = b.dataset.f; renderFilters(); renderLibrary(); });
  function renderLibrary() {
    const list = ALL.filter((v) => libFilter === "all" || (libFilter === "new" ? !P.watched[v.id] : v.lane === libFilter)).sort(newest);
    $("#lib-grid").innerHTML = list.length ? list.map(cardHTML).join("") : '<p class="empty">You\'ve watched everything in this topic. Pick another one or rewatch something you saved.</p>';
    const favs = ALL.filter((v) => P.fav[v.id]);
    $("#fav-sec").hidden = !favs.length;
    $("#fav-grid").innerHTML = favs.map(cardHTML).join("");
  }
  for (const g of ["#lib-grid", "#fav-grid"]) $(g).addEventListener("click", (e) => {
    const c = e.target.closest(".card"); if (c) startSession([c.dataset.id], byId[c.dataset.id].sec / 60);
  });
  function renderHome() { renderStats(); renderTopics(); renderBreaks(); renderFilters(); renderLibrary(); }

  /* ---------- session builder ---------- */
  function buildQueue(minutes) {
    // least-watched lane first (with a little shuffle so ties don't always go the same way)
    const jitter = Object.fromEntries(P.lanesOn.map((k) => [k, Math.random() * 900]));
    const lanes = P.lanesOn.slice().sort((a, b) => (P.laneSec[a] || 0) + jitter[a] - (P.laneSec[b] || 0) - jitter[b]);
    // AI changes fast: unwatched AI videos from the last 60 days come first, newest first
    const recentAI = (v) => (v.lane === "ai" && v.date && daysOld(v.date) <= 60 ? v.date : "");
    const fresh = VIDEOS.filter((v) => lanes.includes(v.lane) && !P.watched[v.id]).sort(() => Math.random() - 0.5)
      .sort((a, b) => recentAI(b).localeCompare(recentAI(a)));
    const rewatch = VIDEOS.filter((v) => lanes.includes(v.lane) && P.watched[v.id]).sort((a, b) => P.watched[a.id].at - P.watched[b.id].at);
    const pool = [...fresh, ...rewatch];
    // AI gets two turns in each round of topics, spaced apart
    const rot = lanes.slice(), ai = rot.indexOf("ai");
    if (ai >= 0 && rot.length > 2) rot.splice((ai + Math.floor(rot.length / 2)) % rot.length + 1, 0, "ai");
    // every break opens with the newest AI video you haven't seen
    const q = []; let remaining = minutes * 60, li = Math.max(0, rot.indexOf("ai")), videosSinceOrig = 0, longs = 0;
    const LONG = 1300; // about 22 min: at most one of these per session, so it keeps moving
    const fits = (v, slack) => v.sec <= remaining + slack && !(v.sec > LONG && longs >= 1);
    while (remaining > 150 && pool.length) {
      let pick = null;
      for (let k = 0; k < rot.length && !pick; k++) {
        const L = rot[(li + k) % rot.length];
        pick = pool.find((v) => v.lane === L && fits(v, 240));
        if (pick) li = (li + k + 1) % rot.length;
      }
      if (!pick) pick = pool.find((v) => fits(v, 240));
      if (!pick) break;
      q.push(pick.id); pool.splice(pool.indexOf(pick), 1);
      remaining -= pick.sec; if (pick.sec > LONG) longs++; videosSinceOrig++;
      if (videosSinceOrig >= 2) {
        const o = (window.ORIGINALS || []).find((o) => lanes.includes(o.lane) && !P.watched[o.id] && !q.includes(o.id));
        if (o && remaining > o.sec) { q.push(o.id); remaining -= o.sec; videosSinceOrig = 0; }
      }
    }
    return q;
  }
  /* ---------- views ---------- */
  let S = null;           // current session
  let yt = null, pendingId = null, countdown = 0;
  window.onYouTubeIframeAPIReady = () => {};

  function show(view) {
    for (const v of ["home", "player", "sum", "shorts"]) $("#v-" + v).hidden = v !== view;
    document.body.classList.toggle("shorts-on", view === "shorts");
    $("#nav-lineup").setAttribute("aria-current", view === "shorts" ? "false" : "page");
    $("#nav-shorts").setAttribute("aria-current", view === "shorts" ? "page" : "false");
    if (view !== "shorts" && window.Shorts) window.Shorts.close();
    window.scrollTo({ top: 0 });
  }
  function stopSession() { if (!S) return; stopCountdown(); OrigPlayer.stop(); if (yt && yt.pauseVideo) yt.pauseVideo(); save(); S = null; }
  function goHome() { if (S && S.elapsed > 30) return endSession(); stopSession(); show("home"); renderHome(); }
  $("#home-btn").addEventListener("click", goHome);
  $("#nav-lineup").addEventListener("click", goHome);
  $("#nav-shorts").addEventListener("click", () => { stopSession(); show("shorts"); if (window.Shorts) window.Shorts.open(); });

  function startSession(queue, targetMin) {
    if (!queue.length) { alert("No videos match those topics. Turn another topic back on."); return; }
    S = { queue, idx: 0, target: Math.max(1, targetMin) * 60, elapsed: 0, itemSec: 0, ideas: [], pts: 0, onRecap: false };
    $("#p-target").textContent = Math.round(targetMin) + " min";
    show("player"); playItem(0);
  }
  document.querySelectorAll(".len").forEach((b) => b.addEventListener("click", () => {
    const m = +b.dataset.min, q = PREVIEW[m] && PREVIEW[m].length ? PREVIEW[m] : buildQueue(m);
    startSession(q, m);
  }));

  /* ---------- player ---------- */
  function ytFrame() { return yt && yt.getIframe ? yt.getIframe() : null; }
  // YouTube's script can finish loading before this code is listening, so check for it directly
  setInterval(() => { if (pendingId && window.YT && YT.Player) { const id = pendingId; pendingId = null; loadYT(id); } }, 400);
  function loadYT(id) {
    if (!window.YT || !YT.Player) { pendingId = id; return; }
    if (!yt) {
      yt = new YT.Player("yt", {
        host: "https://www.youtube-nocookie.com", videoId: id,
        playerVars: { autoplay: 1, rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3, origin: location.origin },
        events: { onStateChange: (e) => { if (e.data === 0 && S && !S.onRecap) finishItem(true); } }
      });
    } else { yt.loadVideoById(id); }
  }

  function setNow(v) {
    $("#n-lane").innerHTML = ball(v.lane) + LANES[v.lane].name; $("#n-lane").style.setProperty("--lc", LANES[v.lane].c);
    $("#n-title").textContent = v.t; $("#n-ch").textContent = v.ch + (v.date ? ", " + ago(v.date) : "") + (v.tag ? " (" + v.tag.toLowerCase() + ")" : "");
    const f = $("#b-fav"); f.setAttribute("aria-pressed", !!P.fav[v.id]); f.textContent = P.fav[v.id] ? "Saved" : "Save";
  }

  function playItem(i) {
    stopCountdown();
    S.idx = i; S.itemSec = 0; S.onRecap = false;
    const v = byId[S.queue[i]];
    $("#recap").hidden = true; $("#screen").classList.remove("carding");
    $("#b-done").disabled = false; $("#b-skip").disabled = false;
    setNow(v); renderQueue();
    if (v.type === "original") {
      if (yt && yt.pauseVideo) yt.pauseVideo();
      const fr = ytFrame(); if (fr) fr.hidden = true;
      $("#orig").hidden = false; $("#o-pause").textContent = "Pause";
      OrigPlayer.play(v, { canvas: $("#ocv"), cap: $("#o-cap"), beats: $("#o-beats") }, () => finishItem(true));
    } else {
      OrigPlayer.stop(); $("#orig").hidden = true;
      const fr = ytFrame(); if (fr) fr.hidden = false;
      loadYT(v.id);
    }
  }

  function renderQueue() {
    $("#q-list").innerHTML = S.queue.map((id, k) => {
      const v = byId[id];
      const th = v.type === "original" ? `<i class="qthumb o" style="--lc:${LANES[v.lane].c}">` : `<i class="qthumb" style="background-image:url('${thumbUrl(v)}')">`;
      return `<li class="${k === S.idx ? "now" : k < S.idx ? "done" : ""}">${th}<em>${mmss(v.sec)}</em></i>
        <span class="t"><span title="${esc(v.t)}">${esc(v.t)}</span><small>${ball(v.lane)}${esc(v.ch)}</small></span></li>`;
    }).join("");
  }

  function addTime(lane) { P.totalSec++; P.laneSec[lane] = (P.laneSec[lane] || 0) + 1; }

  // one tick per second while something is actually playing
  setInterval(() => {
    if (!S || S.onRecap || $("#v-player").hidden) return;
    const v = byId[S.queue[S.idx]];
    const playing = v.type === "original" ? (OrigPlayer.raf && !OrigPlayer.paused)
      : (yt && yt.getPlayerState && yt.getPlayerState() === 1);
    if (!playing) return;
    S.elapsed++; S.itemSec++; addTime(v.lane);
    $("#p-elapsed").textContent = mmss(S.elapsed);
    $("#p-fill").style.width = Math.min(100, (S.elapsed / S.target) * 100) + "%";
    if (S.elapsed % 10 === 0) { save(); renderStats(); }
  }, 1000);

  function finishItem(completed) {
    if (!S || S.onRecap) return;
    const v = byId[S.queue[S.idx]];
    if (yt && yt.pauseVideo && v.type !== "original") yt.pauseVideo();
    OrigPlayer.stop();
    if (completed) { P.watched[v.id] = { at: Date.now() }; if (!S.ideas.includes(v.id)) S.ideas.push(v.id); }
    save(); renderStats();
    showRecap(v);
  }

  function showRecap(v) {
    S.onRecap = true;
    const fr = ytFrame(); if (fr) fr.hidden = true;
    $("#orig").hidden = true;
    $("#screen").classList.add("carding");
    $("#b-done").disabled = true; $("#b-skip").disabled = true;
    const next = byId[S.queue[S.idx + 1]];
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
        ${next ? `<span class="up" id="up">Up next: <b>${esc(next.t)}</b>, ${mins(next.sec)}</span>
                 <button class="btn primary" id="r-next">Play next</button>`
               : `<span class="up">That's the whole lineup.</span><button class="btn primary" id="r-sum">See your session</button>`}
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
    const nb = r.querySelector("#r-next"); if (nb) nb.addEventListener("click", () => playItem(S.idx + 1));
    const sb = r.querySelector("#r-sum"); if (sb) sb.addEventListener("click", endSession);
    if (next) startCountdown(v.q ? 30 : 15);
    r.scrollTop = 0;
  }

  // auto-continue so you can zone out; any guess tap pauses it
  function startCountdown(secs) {
    stopCountdown(); let left = secs;
    const tick = () => {
      const up = $("#up"); if (!up || !S || !S.onRecap) return stopCountdown();
      const nb = $("#r-next"); if (nb) nb.textContent = `Play next in ${left}s`;
      if (left-- <= 0) { stopCountdown(); playItem(S.idx + 1); }
    };
    tick(); countdown = setInterval(tick, 1000);
  }
  function stopCountdown() { clearInterval(countdown); countdown = 0; const nb = $("#r-next"); if (nb) nb.textContent = "Play next"; }

  $("#b-done").addEventListener("click", () => finishItem(true));
  $("#b-skip").addEventListener("click", () => {
    if (!S) return; OrigPlayer.stop(); if (yt && yt.pauseVideo) yt.pauseVideo();
    if (S.idx + 1 < S.queue.length) playItem(S.idx + 1); else endSession();
  });
  $("#b-end").addEventListener("click", endSession);
  $("#b-fav").addEventListener("click", () => {
    const v = byId[S.queue[S.idx]]; if (P.fav[v.id]) delete P.fav[v.id]; else P.fav[v.id] = Date.now(); save(); setNow(v);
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
      <div class="next" style="margin-top:22px"><button class="btn primary" id="again">Another 20 minutes</button><button class="btn" id="tohome">Back home</button></div>`;
    $("#again").addEventListener("click", () => startSession(buildQueue(20), 20));
    $("#tohome").addEventListener("click", () => { show("home"); renderHome(); });
    S = null;
    show("sum");
  }

  renderHome();
  // shared with shorts.js, plus debug hooks for testing
  window.__rp = { buildQueue, P: () => P, save, renderStats, addTime, LANES, ball, esc, ALL, startSession, finishItem, get S() { return S; } };
})();
