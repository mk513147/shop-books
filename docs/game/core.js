/* Ledger Quest core: saved state, shared helpers, the game stage, drag & drop, sound, confetti. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };
  const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const LQ = (window.LQ = { $, $$, esc, store, reduce, games: {}, order: [] });
  LQ.css = (t) => { const s = document.createElement('style'); s.textContent = t; document.head.appendChild(s); };
  LQ.rupee = (paise) => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
  LQ.shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /* ---------- Saved state ---------- */
  const KEY = 'sb-lq-v2';
  const blank = () => ({ started: false, name: '', dev: false, sound: true, stars: {}, seen: {} });
  let S = blank();
  try { const r = JSON.parse(store.get(KEY) || 'null'); if (r && typeof r === 'object') S = Object.assign(blank(), r); } catch (e) {}
  LQ.S = S;
  LQ.save = () => store.set(KEY, JSON.stringify(S));
  LQ.reset = () => { store.set(KEY, ''); location.reload(); };
  LQ.totalStars = () => Object.keys(S.stars).reduce((a, k) => a + (S.stars[k] || 0), 0);
  LQ.setDev = (on) => { S.dev = !!on; document.body.dataset.dev = on ? 'on' : 'off'; $$('details.hood').forEach((d) => (d.open = !!on)); LQ.save(); };

  /* ---------- Icons ---------- */
  const P = {
    phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    cloud: '<path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9.5 4.3 4.3 0 0 1 17.5 18H7z"/>',
    db: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.2 7.7-8 9-4.8-1.3-8-4.5-8-9V6l8-3z"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    star: '<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9L12 2.5z" stroke="none"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M16 16l5 5"/>',
    board: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 9h8M8 13h5M9 21h6M12 18v3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    door: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M4 21h16"/><circle cx="14.5" cy="12" r=".8"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 9v.01M19 15v.01"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 20a5 5 0 0 0-3-4.5"/>',
    box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4V7zM3 7l9 4 9-4M12 11v10"/>',
    bug: '<ellipse cx="12" cy="14" rx="5" ry="6"/><path d="M9 8a3 3 0 0 1 6 0M3 13h4M17 13h4M4 6l3 3M20 6l-3 3M4 21l3-3M20 21l-3-3"/>',
    sound: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 9a4 4 0 0 1 0 6"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
    code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17v.01"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
    wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5v.01"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0V4zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 14v4M8 21h8"/>',
  };
  LQ.icon = (n, s) => `<svg class="ic" width="${s || 18}" height="${s || 18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
  LQ.starsHtml = (n, max) => { max = max || 3; let h = '<span class="stars" aria-label="' + n + ' of ' + max + ' stars">'; for (let i = 0; i < max; i++) h += `<span class="${i < n ? 'on' : ''}">${LQ.icon('star', 14)}</span>`; return h + '</span>'; };
  LQ.BAHI = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect class="b-cover" x="12" y="6" width="42" height="52" rx="6"/><rect class="b-spine" x="12" y="6" width="9" height="52" rx="4"/><path class="b-band" d="M21 14h33M21 50h33"/><circle class="b-eye" cx="31" cy="30" r="6"/><circle class="b-eye" cx="45" cy="30" r="6"/><circle class="b-pupil" cx="32" cy="31" r="2.8"/><circle class="b-pupil" cx="46" cy="31" r="2.8"/><path class="b-smile" d="M31 41q7 6 14 0"/></svg>';
  LQ.paintBahi = (root) => $$('[data-bahi]', root).forEach((e) => { if (!e.firstChild) e.innerHTML = LQ.BAHI; });

  /* "Bahi explains" card: plain words first, code details tucked under a toggle. */
  LQ.insight = (plain, dev, kind) =>
    `<div class="insight ${kind || ''}"><span class="insight-b">${LQ.BAHI}</span><div><p>${plain}</p>${dev ? `<details class="hood" ${S.dev ? 'open' : ''}><summary>Under the hood</summary><div>${dev}</div></details>` : ''}</div></div>`;

  /* ---------- Sound ---------- */
  let ac = null;
  LQ.sfx = (k) => {
    if (!S.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const n = ac.currentTime;
      const seq = { ok: [[660, 0, 0.09], [880, 0.09, 0.14]], bad: [[170, 0, 0.2, 'sawtooth']], pop: [[520, 0, 0.05]], step: [[300, 0, 0.03]], win: [[523, 0, 0.1], [659, 0.1, 0.1], [784, 0.2, 0.1], [1047, 0.3, 0.28]], coin: [[988, 0, 0.06], [1319, 0.06, 0.18]] }[k] || [];
      seq.forEach(([f, t, d, ty]) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = ty || 'square'; o.frequency.value = f;
        g.gain.setValueAtTime(0.04, n + t); g.gain.exponentialRampToValueAtTime(0.0001, n + t + d);
        o.connect(g); g.connect(ac.destination); o.start(n + t); o.stop(n + t + d + 0.02);
      });
    } catch (e) {}
  };

  /* ---------- Toast + confetti ---------- */
  let toastTimer = null;
  LQ.toast = (html) => {
    const el = $('#toast'); if (!el) return;
    el.innerHTML = html; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
  };
  let parts = [], running = false;
  LQ.confetti = (n) => {
    if (reduce) return;
    const cv = $('#confetti'); if (!cv) return;
    const cols = ['#1f8a70', '#e5a82a', '#3b6fd8', '#d64545', '#7a5cd6'];
    for (let i = 0; i < (n || 100); i++) parts.push({ x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 13, vy: -Math.random() * 12 - 4, r: Math.random() * 6 + 4, c: cols[i % cols.length], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3, l: 0 });
    if (running) return;
    running = true; cv.hidden = false;
    const ctx = cv.getContext('2d'), dpr = devicePixelRatio || 1;
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    (function frame() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
      parts.forEach((p) => { p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va; p.l++; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.globalAlpha = Math.max(0, 1 - p.l / 110); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 3, p.r, p.r * 0.6); ctx.restore(); });
      parts = parts.filter((p) => p.l < 110 && p.y < innerHeight + 40);
      if (parts.length) requestAnimationFrame(frame); else { ctx.clearRect(0, 0, innerWidth, innerHeight); cv.hidden = true; running = false; }
    })();
  };

  /* ---------- Drag & drop (pointer drag, with tap-to-select then tap-target as a fallback) ---------- */
  LQ.drag = function (root, o) {
    let sel = null, d = null, lastDrag = 0;
    const clear = () => { if (sel) sel.classList.remove('sel'); sel = null; };
    root.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const it = e.target.closest(o.item);
      if (!it || !root.contains(it) || it.hasAttribute('data-nodrag')) return;
      d = { it, x: e.clientX, y: e.clientY, ghost: null };
    });
    const onMove = (e) => {
      if (!d) return;
      if (!d.ghost && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7) {
        const g = d.it.cloneNode(true); g.classList.add('dnd-ghost'); g.classList.remove('sel');
        g.style.width = d.it.getBoundingClientRect().width + 'px'; document.body.appendChild(g);
        d.ghost = g; d.it.classList.add('dragging'); clear();
      }
      if (d.ghost) {
        d.ghost.style.transform = `translate(${e.clientX - d.ghost.offsetWidth / 2}px, ${e.clientY - 22}px)`;
        $$('.dropok', root).forEach((x) => x.classList.remove('dropok'));
        d.ghost.style.display = 'none'; const el = document.elementFromPoint(e.clientX, e.clientY); d.ghost.style.display = '';
        const t = el && el.closest(o.target); if (t && root.contains(t)) t.classList.add('dropok');
        e.preventDefault();
      }
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    const end = (e) => {
      if (!d) return;
      const cur = d; d = null;
      if (!cur.ghost) return;
      lastDrag = Date.now();
      cur.ghost.style.display = 'none'; const el = document.elementFromPoint(e.clientX, e.clientY);
      cur.ghost.remove(); cur.it.classList.remove('dragging'); $$('.dropok', root).forEach((x) => x.classList.remove('dropok'));
      const t = el && el.closest(o.target);
      if (t && root.contains(t)) o.onDrop(cur.it, t);
    };
    const onCancel = () => { if (d && d.ghost) { d.ghost.remove(); d.it.classList.remove('dragging'); } d = null; };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', onCancel);
    LQ.onLeave(() => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', onCancel); });
    root.addEventListener('click', (e) => {
      if (Date.now() - lastDrag < 250) return;
      const t = e.target.closest(o.target);
      if (sel && t && root.contains(t)) { const it = sel; clear(); o.onDrop(it, t); return; }
      const it = e.target.closest(o.item);
      if (it && root.contains(it) && !it.hasAttribute('data-nodrag')) { if (sel === it) clear(); else { clear(); sel = it; it.classList.add('sel'); } }
      else if (!t) clear();
    });
    return { clear };
  };

  /* ---------- Game stage ---------- */
  let cur = null, timers = [];
  let cleanups = [];
  LQ.onLeave = (fn) => cleanups.push(fn);
  const clearTimers = () => { timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); timers = []; cleanups.forEach((f) => { try { f(); } catch (e) {} }); cleanups = []; };
  const root = () => $('#stage-root');
  const api = {
    later(fn, ms) { const t = setTimeout(fn, ms); timers.push(t); return t; },
    every(fn, ms) { const t = setInterval(fn, ms); timers.push(t); return t; },
    replay() { start(); },
    /* Mission card shown before each game. */
    brief(o, go) {
      const r = root();
      r.innerHTML = `<section class="brief card pad pop-in"><p class="eyebrow">New mission</p><h2 class="game-h" style="font-size:32px">${esc(cur.title)}</h2>
        <p class="goal">${o.goal}</p><div><p class="eyebrow" style="margin-bottom:5px">How to play</p><ol>${o.how.map((h) => `<li>${h}</li>`).join('')}</ol></div>
        ${o.tip ? `<p class="tipline">${o.tip}</p>` : ''}<div><button type="button" class="btn primary big" id="brief-go">Start the mission</button></div></section>`;
      $('#brief-go', r).addEventListener('click', () => { LQ.sfx('pop'); r.innerHTML = ''; go(r); });
      $('#brief-go', r).focus();
    },
    /* End card: stars + three things learned. */
    finish(stars, o) {
      const prev = S.stars[cur.id] || 0;
      if (stars > prev) { S.stars[cur.id] = stars; LQ.save(); }
      const r = root(); clearTimers();
      r.innerHTML = `<section class="endcard card"><p class="eyebrow">${stars ? 'Mission complete' : 'Mission not finished'}</p><h2 class="game-h" style="font-size:30px">${o.headline}</h2>
        <div class="big-stars" aria-label="${stars} of 3 stars">${[1, 2, 3].map((i) => `<span class="${i <= stars ? 'on' : ''}">${LQ.icon('star', 52)}</span>`).join('')}</div>
        ${stars > prev ? `<p class="pill ok">New best: ${stars} star${stars === 1 ? '' : 's'}</p>` : ''}
        <ul>${o.recap.map((x) => `<li>${LQ.icon('check', 16)}<span>${x}</span></li>`).join('')}</ul>
        <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center"><button type="button" class="btn" id="end-again">Play again</button><button type="button" class="btn primary" id="end-back">Back to the shop</button></div></section>`;
      $('#end-again', r).addEventListener('click', start);
      $('#end-back', r).addEventListener('click', () => LQ.close());
      if (stars) { LQ.sfx('win'); LQ.confetti(stars * 40); } else LQ.sfx('bad');
      $('#stage-body').scrollTop = 0;
    },
  };
  LQ.api = api;
  function start() {
    clearTimers(); const old = $('#stage-root'), r = old.cloneNode(false); old.replaceWith(r);
    $('#stage-body').scrollTop = 0; cur.open(r, api);
  }
  LQ.register = (def) => { LQ.games[def.id] = def; LQ.order.push(def.id); };
  LQ.open = (id) => {
    const g = LQ.games[id]; if (!g) return;
    cur = g; LQ.hub && LQ.hub.stop();
    $('#stage').hidden = false; document.body.classList.add('in-game');
    $('#stage-title').textContent = g.title; $('#stage-icon').innerHTML = LQ.icon(g.icon, 20);
    LQ.sfx('pop'); start(); $('#stage-close').focus({ preventScroll: true });
  };
  LQ.close = () => {
    clearTimers(); if (cur && cur.close) cur.close();
    $('#stage').hidden = true; document.body.classList.remove('in-game'); $('#stage-root').innerHTML = '';
    cur = null; LQ.hub && (LQ.hub.refresh(), LQ.hub.start());
  };
  LQ.current = () => cur;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur && !document.querySelector('dialog[open]')) LQ.close(); });
})();
