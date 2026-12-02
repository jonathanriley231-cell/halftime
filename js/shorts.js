/* Halftime: Shorts. A vertical, swipeable feed of approved short videos.
   One YouTube player at a time: it is created for the short on screen and removed when you move on. */
(function () {
  const $ = (s) => document.querySelector(s);
  const R = () => window.__rp;
  let SHORTS = null, list = [], active = -1, player = null, obs = null, open = false, played = 0, ticks = 0;

  async function load() {
    if (SHORTS) return;
    if (R().SHORTS && R().SHORTS.length) { SHORTS = R().SHORTS; return; }
    try { SHORTS = await (await fetch("data/shorts.json?v=10", { cache: "no-cache" })).json(); }
    catch (e) { SHORTS = []; }
  }

  // only shorts you haven't seen, best match for you first; no loop back to old ones
  function order() {
    const r = R(), P = r.P(), seen = P.shortsSeen || {}, T = r.taste();
    const hid = P.chBlock || {};
    const ranked = SHORTS.filter((s) => !seen[s.id] && P.likes[s.id] !== -1 && !hid[s.ch] && r.LANES[s.lane] && P.lanesOn.includes(s.lane))
      .map((s) => [s, r.score(s, T)]);
    // mix it up: a channel never shows twice within three shorts (if anything else is left),
    // and each time a channel shows up, its next short ranks a little lower
    const out = [], used = {};
    while (ranked.length) {
      const recent = out.slice(-2).map((s) => s.ch);
      let best = -1, bestScore = -Infinity;
      ranked.forEach(([s, sc], k) => { const v = sc - 0.4 * (used[s.ch] || 0) - (recent.includes(s.ch) ? 99 : 0); if (v > bestScore) { bestScore = v; best = k; } });
      const s = ranked.splice(best, 1)[0][0]; used[s.ch] = (used[s.ch] || 0) + 1; out.push(s);
    }
    return out;
  }

  function slide(s, i) {
    const r = R(), fav = r.P().likes[s.id] === 1;
    return `<section class="short paused" data-i="${i}" aria-label="${r.esc(s.t)}">
      <div class="frame" style="background-image:url('https://i.ytimg.com/vi/${s.id}/hqdefault.jpg')">
        <div class="slot"></div>
        <button class="tap" aria-label="Play or pause"><span class="play" aria-hidden="true">▶</span></button>
        <div class="cap2"><span class="lane">${r.ball(s.lane)}${r.LANES[s.lane].name}</span><span class="t">${r.esc(s.t)}</span><span class="note">${r.esc(s.ch)}</span></div>
        <div class="rail">
          <div><button class="sv" aria-pressed="${fav}" aria-label="Like this short">${fav ? "♥" : "♡"}</button><small>${fav ? "Liked" : "Like"}</small></div>
          <div><button class="nope" aria-label="Not for me, skip it">👎</button><small>Pass</small></div>
          ${s.idea ? `<div><button class="id" aria-pressed="false" aria-label="Show the takeaway">💡</button><small>Idea</small></div>` : ""}
        </div>
        ${s.idea ? `<p class="ideabox" hidden>${r.esc(s.idea)}</p>` : ""}
      </div></section>`;
  }

  function render() {
    list = order();
    $("#feed").innerHTML = list.map(slide).join("") +
      `<section class="end"><h2>You're caught up.</h2><p class="note">You've seen every short from your channels. New ones arrive every Saturday.</p>
        <div class="next" style="justify-content:center"><button class="btn primary" id="sh-lineup">Back home</button></div></section>`;
    $("#sh-lineup").addEventListener("click", () => $("#nav-lineup").click());
    obs = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting && e.intersectionRatio >= 0.6) activate(+e.target.dataset.i);
    }, { root: $("#feed"), threshold: [0.6] });
    document.querySelectorAll("#feed .short").forEach((el) => obs.observe(el));
  }

  function el(i) { return document.querySelector(`#feed .short[data-i="${i}"]`); }

  function drop() {
    if (player && player.destroy) { try { player.destroy(); } catch (e) {} }
    player = null;
    const old = el(active);
    if (old) { old.classList.add("paused"); const f = old.querySelector(".frame"); if (!f.querySelector(".slot")) f.insertAdjacentHTML("afterbegin", '<div class="slot"></div>'); }
  }

  function activate(i) {
    if (!open || i === active) return;
    drop(); active = i; played = 0;
    const s = list[i]; if (!s) return;
    const make = () => {
      if (!open || active !== i) return;
      if (!(window.YT && YT.Player)) return setTimeout(make, 300);
      const slot = el(i).querySelector(".slot");
      player = new YT.Player(slot, {
        host: "https://www.youtube-nocookie.com", videoId: s.id, width: "100%", height: "100%",
        playerVars: { autoplay: 1, controls: 0, rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3, disablekb: 1, origin: location.origin },
        events: {
          onReady: (e) => { try { e.target.playVideo(); } catch (x) {} },
          onStateChange: (e) => {
            const box = el(i); if (!box) return;
            box.classList.toggle("paused", e.data !== 1 && e.data !== 3);
            if (e.data === 0) { markSeen(s); go(1); }
          }
        }
      });
    };
    make();
  }

  function markSeen(s) {
    const P = R().P(); P.shortsSeen = P.shortsSeen || {};
    if (!P.shortsSeen[s.id]) { P.shortsSeen[s.id] = Date.now(); R().save(); R().renderStats(); }
  }

  function go(dir) {
    const f = $("#feed"); f.scrollBy({ top: dir * f.clientHeight, behavior: "smooth" });
  }

  // time watched counts toward hours and lane credibility, same as the lineup
  setInterval(() => {
    if (!open || !player || !player.getPlayerState || player.getPlayerState() !== 1) return;
    const s = list[active]; if (!s) return;
    R().addTime(s.lane); played++; ticks++;
    if (played >= 3) markSeen(s); // started counts as seen, so it won't come back
    if (ticks % 10 === 0) { R().save(); R().renderStats(); }
  }, 1000);

  document.addEventListener("click", (e) => {
    if (!open) return;
    const box = e.target.closest(".short"); if (!box) return;
    const s = list[+box.dataset.i];
    if (e.target.closest(".tap")) {
      if (+box.dataset.i !== active) return activate(+box.dataset.i);
      if (!player || !player.getPlayerState) return;
      if (player.getPlayerState() === 1) player.pauseVideo(); else player.playVideo();
    } else if (e.target.closest(".sv")) {
      // a like also saves it, and teaches the feed what you're into
      const P = R().P(); P.shortsFav = P.shortsFav || {};
      R().like(s.id);
      if (P.likes[s.id] === 1) P.shortsFav[s.id] = Date.now(); else delete P.shortsFav[s.id];
      R().save();
      const on = P.likes[s.id] === 1, b = box.querySelector(".sv");
      b.setAttribute("aria-pressed", on); b.textContent = on ? "♥" : "♡"; b.nextElementSibling.textContent = on ? "Liked" : "Like";
    } else if (e.target.closest(".nope")) {
      const P = R().P(); P.likes[s.id] = -1; if (P.shortsFav) delete P.shortsFav[s.id]; markSeen(s); R().save(); go(1);
    } else if (e.target.closest(".id")) {
      const b = box.querySelector(".id"), p = box.querySelector(".ideabox");
      p.hidden = !p.hidden; b.setAttribute("aria-pressed", !p.hidden);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!open || e.target.closest("input,textarea")) return;
    if (e.key === "ArrowDown" || e.key === "j") { e.preventDefault(); go(1); }
    else if (e.key === "ArrowUp" || e.key === "k") { e.preventDefault(); go(-1); }
    else if (e.key === " " && player && player.getPlayerState) { e.preventDefault(); player.getPlayerState() === 1 ? player.pauseVideo() : player.playVideo(); }
  });
  $("#sh-up").addEventListener("click", () => go(-1));
  $("#sh-down").addEventListener("click", () => go(1));

  function fitHeight() { document.documentElement.style.setProperty("--hdr", $(".bar").offsetHeight + "px"); }
  window.addEventListener("resize", () => { if (open) fitHeight(); });

  window.Shorts = {
    async open() {
      if (!R()) return;
      open = true; fitHeight();
      await load();
      if (!open) return;
      active = -1; render();
      $("#feed").scrollTop = 0;
      activate(0);
    },
    close() {
      if (!open) return;
      open = false; drop(); active = -1;
      if (obs) obs.disconnect();
      $("#feed").innerHTML = "";
      if (R()) { R().save(); R().renderStats(); }
    }
  };
})();
