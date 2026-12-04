/* Ledger Quest hub: the walkable pixel shop. Each corner of the shop opens one mini-game. */
(function () {
  'use strict';
  const { $, $$, esc, S } = LQ;
  const T = 16, W = 26, H = 16;
  const cv = $('#map'), ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  /* prop/zone/solid rects are [tileX, tileY, w, h]; pin is where the name tag floats (in tiles). */
  const STATIONS = [
    { id: 'counter', name: 'Shop counter', sub: 'Record a day of sales', icon: 'cash', prop: [9, 7, 8, 2], solid: [9, 7, 8, 2], zone: [9, 9, 8, 1], pin: [13, 6.9] },
    { id: 'gate', name: 'Back door', sub: 'Guard the gate', icon: 'shield', prop: [11, 0, 4, 3], zone: [11, 3, 4, 1], pin: [13, 3.1] },
    { id: 'workshop', name: 'Workshop', sub: 'Build the system', icon: 'gear', prop: [0, 7, 4, 3], solid: [0, 7, 4, 3], zone: [4, 7, 1, 3], pin: [2, 6.9] },
    { id: 'office', name: "Owner's office", sub: "You're the architect", icon: 'users', prop: [20, 3, 4, 2], solid: [20, 3, 4, 2], zone: [20, 5, 4, 1], pin: [22, 3.1] },
    { id: 'phones', name: 'Phone desk', sub: 'Two phones, one shop', icon: 'phone', prop: [22, 8, 4, 3], solid: [22, 8, 4, 3], zone: [21, 8, 1, 3], pin: [24, 7.9] },
    { id: 'detective', name: 'Detective desk', sub: 'Solve the bugs', icon: 'search', prop: [17, 13, 8, 3], solid: [17, 13, 8, 3], zone: [17, 12, 8, 1], pin: [21, 12.9] },
    { id: 'storeroom', name: 'Storeroom', sub: 'Quick drills', icon: 'box', prop: [1, 13, 8, 3], solid: [1, 13, 8, 3], zone: [1, 12, 8, 1], pin: [5, 12.9] },
    { id: 'board', name: 'Notice board', sub: 'The road ahead', icon: 'board', prop: [2, 0, 5, 3], zone: [2, 3, 5, 1], pin: [4.5, 3.1] },
  ];
  const RANKS = [[0, 'New Apprentice'], [3, 'Counter Helper'], [6, 'Bill Keeper'], [10, 'Ledger Reader'], [14, 'Junior Munshi'], [18, 'Senior Munshi'], [22, 'Shop Architect'], [24, 'Master of the Ledger']];
  const rankOf = (n) => RANKS.reduce((r, x) => (n >= x[0] ? x[1] : r), RANKS[0][1]);

  const solid = Array.from({ length: H }, () => Array(W).fill(false));
  const fill = (r) => { for (let j = r[1]; j < r[1] + r[3]; j++) for (let i = r[0]; i < r[0] + r[2]; i++) if (solid[j] && i >= 0 && i < W) solid[j][i] = true; };
  fill([0, 0, W, 3]); fill([0, 15, W, 1]);
  STATIONS.forEach((s) => s.solid && fill(s.solid));
  const inRect = (mx, my, r) => mx >= r[0] * T && mx < (r[0] + r[2]) * T && my >= r[1] * T && my < (r[1] + r[3]) * T;

  /* ---------- Pixel art ---------- */
  const C = { f1: '#e6cc9f', f2: '#dcc08f', brick: '#a35d44', brick2: '#94503a', mortar: '#7a3f2e', dark: '#4a3426', wood: '#8a5a3b', woodL: '#b57f4e', woodD: '#5f3d27', jade: '#1f8a70', jadeL: '#35b394', red: '#c0392b', redD: '#8e2a20', gold: '#e5a82a', cream: '#f6ecd6', ink: '#2b2f3a', blue: '#3b6fd8', paper: '#fffaf0', skin: '#f2c9a0', glass: '#bfe3f2' };
  const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const bg = document.createElement('canvas'); bg.width = W * T; bg.height = H * T;
  const b = bg.getContext('2d'); b.imageSmoothingEnabled = false;

  function plant(g, x, y) { R(g, x + 2, y + 10, 8, 6, '#b5523a'); R(g, x + 3, y + 8, 6, 3, '#9a4430'); R(g, x + 5, y, 2, 9, '#2e7d4f'); R(g, x + 1, y + 2, 4, 3, '#3da16a'); R(g, x + 7, y + 3, 4, 3, '#3da16a'); R(g, x + 3, y - 2, 5, 3, '#4ab87a'); }
  function drawBg(total) {
    for (let y = 3; y < H; y++) for (let x = 0; x < W; x++) {
      R(b, x * T, y * T, T, T, (x + y) % 2 ? C.f1 : C.f2); R(b, x * T, y * T + T - 1, T, 1, '#cdb07f');
      if ((x * 7 + y * 3) % 5 === 0) R(b, x * T + 3, y * T + 5, 4, 1, '#d2b685');
    }
    R(b, 0, 0, W * T, 48, C.mortar);
    for (let row = 0; row < 5; row++) for (let bx = -1; bx < W; bx++) R(b, bx * T + (row % 2 ? 8 : 0), row * 8 + 3, 15, 7, row % 2 ? C.brick : C.brick2);
    R(b, 0, 0, W * T, 3, '#3d2619'); R(b, 0, 42, W * T, 6, C.woodD); R(b, 0, 42, W * T, 1, C.woodL);
    R(b, 0, 240, W * T, 16, C.dark); R(b, 0, 240, W * T, 2, C.woodL);
    // rug
    R(b, 128, 166, 160, 40, '#a63a3a'); R(b, 132, 170, 152, 32, '#c95555'); R(b, 136, 174, 144, 24, '#a63a3a');
    for (let i = 0; i < 9; i++) R(b, 142 + i * 16, 184, 6, 4, C.cream);
    // front door mat + door
    R(b, 176, 226, 64, 12, '#6e3b2f'); for (let i = 0; i < 8; i++) R(b, 178 + i * 8, 228, 4, 8, '#8a4e3f');
    R(b, 172, 240, 72, 16, '#3a281d'); R(b, 176, 242, 64, 14, '#6b4630'); R(b, 196, 244, 24, 8, C.glass);

    // notice board
    R(b, 32, 6, 80, 36, C.woodD); R(b, 35, 9, 74, 30, '#c99a5b');
    [[40, 13, C.paper], [58, 12, '#ffe08a'], [76, 14, '#bfe3f2'], [92, 12, C.paper], [48, 25, '#f6c3c3'], [70, 26, C.paper], [88, 26, '#c9eed8']].forEach(([x, y, c]) => { R(b, x, y, 14, 10, c); R(b, x + 6, y - 1, 2, 2, C.red); R(b, x + 2, y + 3, 9, 1, '#9a8a70'); R(b, x + 2, y + 6, 6, 1, '#9a8a70'); });
    // back door
    R(b, 172, 0, 72, 48, C.woodD); R(b, 176, 4, 64, 44, '#6b4630'); R(b, 180, 8, 26, 36, '#7d5238'); R(b, 210, 8, 26, 36, '#7d5238');
    R(b, 198, 12, 20, 22, C.gold); R(b, 200, 14, 16, 18, C.dark); R(b, 204, 18, 8, 10, C.gold); R(b, 206, 20, 4, 6, C.dark); R(b, 226, 30, 4, 6, C.gold);
    // owner's office: window, desk, monitor
    R(b, 304, 6, 88, 30, C.woodD); R(b, 307, 9, 82, 24, C.glass); R(b, 346, 9, 2, 24, C.woodD); R(b, 307, 20, 82, 2, C.woodD); R(b, 312, 12, 10, 4, '#fff8');
    R(b, 320, 48, 64, 6, C.woodL); R(b, 320, 54, 64, 26, C.wood); R(b, 324, 58, 26, 18, C.woodD); R(b, 354, 58, 26, 18, C.woodD); R(b, 337, 62, 4, 4, C.gold); R(b, 366, 62, 4, 4, C.gold);
    R(b, 340, 34, 24, 15, C.ink); R(b, 342, 36, 20, 11, C.jade); R(b, 349, 49, 6, 3, C.ink); R(b, 346, 40, 12, 2, C.jadeL); R(b, 372, 40, 8, 8, C.cream); R(b, 372, 44, 8, 2, C.red);
    // counter, register, ledger
    R(b, 144, 112, 128, 6, '#d49a64'); R(b, 144, 118, 128, 26, C.wood); for (let i = 0; i < 8; i++) { R(b, 148 + i * 16, 121, 12, 19, C.woodD); R(b, 150 + i * 16, 123, 8, 15, '#7b4f35'); }
    R(b, 144, 143, 128, 1, C.woodD);
    R(b, 226, 100, 26, 13, '#4a5568'); R(b, 229, 95, 16, 8, C.jade); R(b, 231, 97, 12, 4, '#bfeede'); R(b, 247, 104, 4, 4, C.gold);
    R(b, 156, 104, 18, 9, C.red); R(b, 156, 104, 3, 9, C.redD); R(b, 160, 107, 11, 1, C.gold); R(b, 188, 106, 6, 6, C.gold); R(b, 198, 108, 8, 4, C.cream);
    // workshop bench
    R(b, 0, 118, 64, 8, C.woodL); R(b, 0, 126, 64, 22, C.wood); R(b, 4, 148, 6, 12, C.woodD); R(b, 54, 148, 6, 12, C.woodD);
    R(b, 4, 108, 36, 10, '#9ec8e8'); R(b, 6, 110, 32, 1, '#fff'); R(b, 6, 113, 20, 1, '#fff'); R(b, 6, 115, 26, 1, '#fff');
    R(b, 44, 108, 6, 6, '#8a94a6'); R(b, 46, 106, 2, 10, '#8a94a6'); R(b, 42, 110, 10, 2, '#8a94a6'); R(b, 52, 112, 10, 6, C.red); R(b, 52, 112, 10, 1, '#e8685a');
    R(b, 6, 132, 22, 6, C.woodD); R(b, 32, 130, 8, 8, '#8a94a6');
    // phone desk
    R(b, 352, 136, 64, 6, C.woodL); R(b, 352, 142, 64, 22, C.wood); R(b, 356, 164, 6, 12, C.woodD); R(b, 406, 164, 6, 12, C.woodD);
    R(b, 362, 118, 14, 22, C.ink); R(b, 364, 121, 10, 15, C.jade); R(b, 366, 124, 6, 2, '#bfeede'); R(b, 366, 128, 6, 2, '#bfeede');
    R(b, 384, 118, 14, 22, C.ink); R(b, 386, 121, 10, 15, C.blue); R(b, 388, 124, 6, 2, '#cfe0ff'); R(b, 388, 128, 6, 2, '#cfe0ff'); R(b, 378, 128, 4, 2, C.gold); R(b, 400, 130, 4, 2, C.gold);
    // storeroom shelves
    R(b, 16, 208, 128, 48, C.woodD); R(b, 16, 222, 128, 3, C.woodL); R(b, 16, 238, 128, 3, C.woodL);
    const boxC = ['#c0392b', '#3b6fd8', '#e5a82a', '#1f8a70', '#7a5cd6', '#e0753a'];
    for (let i = 0; i < 9; i++) { R(b, 20 + i * 14, 212 + (i % 3), 11, 10 - (i % 3), boxC[i % 6]); R(b, 20 + i * 14, 212 + (i % 3), 11, 2, '#fff4'); R(b, 22 + i * 14, 228 + (i % 2), 9, 10 - (i % 2), boxC[(i + 2) % 6]); R(b, 21 + i * 14, 243, 10, 9, boxC[(i + 4) % 6]); }
    // detective desk
    R(b, 272, 212, 128, 8, C.woodL); R(b, 272, 220, 128, 36, C.wood); R(b, 276, 224, 56, 28, C.woodD); R(b, 338, 224, 56, 28, C.woodD); R(b, 300, 232, 4, 4, C.gold); R(b, 360, 232, 4, 4, C.gold);
    R(b, 284, 202, 22, 10, C.paper); R(b, 286, 204, 18, 1, '#9a8a70'); R(b, 286, 207, 12, 1, '#9a8a70'); R(b, 350, 200, 20, 12, '#d9b26a'); R(b, 350, 200, 8, 3, '#e8c887');
    R(b, 322, 196, 2, 16, '#555'); R(b, 316, 194, 14, 3, C.gold); R(b, 318, 190, 10, 5, '#ffe8a0');
    b.strokeStyle = '#2b2f3a'; b.lineWidth = 2; b.beginPath(); b.arc(384, 204, 6, 0, 7); b.stroke(); b.fillStyle = 'rgba(191,227,242,.7)'; b.beginPath(); b.arc(384, 204, 5, 0, 7); b.fill(); R(b, 388, 208, 8, 2, '#2b2f3a');

    // shop upgrades that appear as stars are earned
    if (total >= 3) [48, 208, 368].forEach((x) => { R(b, x, 3, 1, 18, '#222'); R(b, x - 7, 21, 15, 7, C.gold); R(b, x - 4, 19, 9, 2, '#b8841a'); const gr = b.createRadialGradient(x, 32, 2, x, 32, 46); gr.addColorStop(0, 'rgba(255,225,140,.4)'); gr.addColorStop(1, 'rgba(255,225,140,0)'); b.fillStyle = gr; b.fillRect(x - 48, 4, 96, 84); });
    if (total >= 8) { plant(b, 2, 52); plant(b, 396, 52); plant(b, 2, 186); plant(b, 396, 186); }
    if (total >= 14) { const cs = ['#e5483a', '#e5a82a', '#35b394', '#3b6fd8']; for (let x = 8; x < W * T; x += 8) { R(b, x, 41 + ((x / 8) % 2), 4, 4, cs[(x / 8) % 4]); R(b, x, 40, 8, 1, '#333'); } }
    if (total >= 20) { R(b, 246, 14, 8, 8, C.gold); R(b, 248, 22, 4, 4, C.gold); R(b, 249, 26, 2, 3, '#b8841a'); }
    if (total >= 24) { R(b, 150, 4, 100, 10, C.gold); R(b, 152, 6, 96, 6, '#f6d77a'); for (let i = 0; i < 12; i++) R(b, 156 + i * 8, 8, 4, 2, C.dark); }
  }

  function drawPlayer(g, x, y, dir, frame, moving) {
    x = Math.round(x); y = Math.round(y); const st = moving ? (frame % 2 ? 1 : -1) : 0;
    R(g, x - 6, y - 1, 12, 3, 'rgba(0,0,0,.25)');
    R(g, x - 3, y - 6, 2, 6 - (st > 0 ? 1 : 0), '#3a3f5c'); R(g, x + 1, y - 6, 2, 6 - (st < 0 ? 1 : 0), '#3a3f5c');
    R(g, x - 4, y - 12, 8, 7, C.cream); R(g, x - 3, y - 10, 6, 5, C.jade); R(g, x - 5, y - 11, 1, 5, C.skin); R(g, x + 4, y - 11, 1, 5, C.skin);
    R(g, x - 3, y - 18, 6, 6, C.skin); R(g, x - 4, y - 20, 8, 3, C.jade); R(g, x - 3, y - 21, 6, 1, C.jadeL); R(g, x - 3, y - 18, 6, 1, C.ink);
    R(g, x + (dir < 0 ? -3 : 1), y - 15, 1, 1, C.ink); R(g, x + (dir < 0 ? -1 : 3), y - 15, 1, 1, C.ink);
  }
  function drawBahi(g, x, y, t) {
    x = Math.round(x); y = Math.round(y + Math.sin(t * 5) * 1.5);
    R(g, x - 5, y + 1, 10, 2, 'rgba(0,0,0,.2)'); R(g, x - 5, y - 13, 10, 13, C.red); R(g, x - 5, y - 13, 2, 13, C.redD);
    R(g, x - 3, y - 11, 8, 1, C.gold); R(g, x - 3, y - 3, 8, 1, C.gold); R(g, x - 2, y - 8, 3, 3, '#fff'); R(g, x + 2, y - 8, 3, 3, '#fff'); R(g, x - 1, y - 7, 1, 2, C.ink); R(g, x + 3, y - 7, 1, 2, C.ink);
  }

  /* ---------- Movement ---------- */
  const me = { x: 13 * T + 8, y: 11 * T + 12, dir: 1, t: 0, moving: false, path: [], auto: null };
  const pal = { x: me.x - 12, y: me.y };
  const tileOf = (x, y) => [Math.floor(x / T), Math.floor((y - 1) / T)];
  const free = (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < H && !solid[ty][tx];
  const canStand = (x, y) => [[-4, -1], [4, -1], [-4, -5], [4, -5]].every(([dx, dy]) => { const [tx, ty] = tileOf(x + dx, y + dy + 1); return free(tx, ty); });
  function bfs(sx, sy, gx, gy) {
    const key = (x, y) => y * W + x, prev = new Map([[key(sx, sy), null]]), q = [[sx, sy]];
    while (q.length) {
      const [x, y] = q.shift();
      if (x === gx && y === gy) { const out = []; let k = key(x, y); while (prev.get(k) !== null) { out.unshift([k % W, Math.floor(k / W)]); k = prev.get(k); } return out; }
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const nx = x + dx, ny = y + dy; if (free(nx, ny) && !prev.has(key(nx, ny))) { prev.set(key(nx, ny), key(x, y)); q.push([nx, ny]); } });
    }
    return null;
  }
  function walkTo(tx, ty, auto) {
    if (!free(tx, ty)) { let best = null, bd = 99; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (free(tx + i, ty + j) && Math.abs(i) + Math.abs(j) < bd) { bd = Math.abs(i) + Math.abs(j); best = [tx + i, ty + j]; } if (!best) return; [tx, ty] = best; }
    const [sx, sy] = tileOf(me.x, me.y), p = bfs(sx, sy, tx, ty);
    if (p) { me.path = p; me.auto = auto || null; }
  }
  const zoneTiles = (s) => { const out = []; for (let j = 0; j < s.zone[3]; j++) for (let i = 0; i < s.zone[2]; i++) out.push([s.zone[0] + i, s.zone[1] + j]); return out; };
  const stationAt = () => { const [tx, ty] = tileOf(me.x, me.y); return STATIONS.find((s) => tx >= s.zone[0] && tx < s.zone[0] + s.zone[2] && ty >= s.zone[1] && ty < s.zone[1] + s.zone[3]); };
  function travel(id) {
    const s = STATIONS.find((x) => x.id === id); if (!s) return;
    if (LQ.reduce) return enter(s);
    const here = stationAt(); if (here && here.id === id) return enter(s);
    const [sx, sy] = tileOf(me.x, me.y);
    const tiles = zoneTiles(s).sort((a, c) => Math.abs(a[0] - sx) + Math.abs(a[1] - sy) - (Math.abs(c[0] - sx) + Math.abs(c[1] - sy)));
    walkTo(tiles[0][0], tiles[0][1], id);
  }
  function enter(s) { me.path = []; me.auto = null; keys.clear(); LQ.open(s.id); }

  /* ---------- Input ---------- */
  const keys = new Set();
  const MOVE = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'u', w: 'u', W: 'u', ArrowDown: 'd', s: 'd', S: 'd' };
  let talking = null, running = false, last = 0;
  const blocked = () => !$('#stage').hidden || document.querySelector('dialog[open]') || talking;
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (talking && (e.key === 'Enter' || e.key === ' ' || e.key === 'e' || e.key === 'E')) { e.preventDefault(); talking.next(); return; }
    if (blocked()) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (MOVE[e.key]) { keys.add(MOVE[e.key]); me.path = []; me.auto = null; e.preventDefault(); }
    else if (e.key === 'e' || e.key === 'E' || e.key === 'Enter' || e.key === ' ') { if (e.target.closest && e.target.closest('button, a')) return; const s = stationAt(); if (s) { e.preventDefault(); enter(s); } }
  });
  window.addEventListener('keyup', (e) => { if (MOVE[e.key]) keys.delete(MOVE[e.key]); });
  window.addEventListener('blur', () => keys.clear());
  const wrap = $('.map-wrap');
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('.prompt') || e.target.closest('.dlg') || talking) return;
    const pin = e.target.closest('.pin'); if (pin) { travel(pin.dataset.id); return; }
    const r = cv.getBoundingClientRect(), mx = ((e.clientX - r.left) / r.width) * W * T, my = ((e.clientY - r.top) / r.height) * H * T;
    const s = STATIONS.find((x) => inRect(mx, my, x.prop) || inRect(mx, my, x.zone));
    if (s) return travel(s.id);
    walkTo(Math.floor(mx / T), Math.floor(my / T));
  });
  $('#prompt').addEventListener('click', () => { const s = stationAt(); if (s) enter(s); });

  /* ---------- Frame loop ---------- */
  function update(dt) {
    me.t += dt; let moving = false;
    if (!blocked()) {
      let dx = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), dy = (keys.has('d') ? 1 : 0) - (keys.has('u') ? 1 : 0);
      const sp = 74;
      if (dx || dy) {
        const n = Math.hypot(dx, dy); dx = (dx / n) * sp * dt; dy = (dy / n) * sp * dt;
        if (canStand(me.x + dx, me.y)) me.x += dx; if (canStand(me.x, me.y + dy)) me.y += dy;
        if (dx) me.dir = dx > 0 ? 1 : -1; moving = true;
      } else if (me.path.length) {
        const [tx, ty] = me.path[0], gx = tx * T + 8, gy = ty * T + 12, ddx = gx - me.x, ddy = gy - me.y, dist = Math.hypot(ddx, ddy), step = sp * dt;
        if (dist <= step) { me.x = gx; me.y = gy; me.path.shift(); } else { me.x += (ddx / dist) * step; me.y += (ddy / dist) * step; }
        if (Math.abs(ddx) > 0.5) me.dir = ddx > 0 ? 1 : -1; moving = true;
        if (!me.path.length && me.auto) { const s = STATIONS.find((x) => x.id === me.auto); me.auto = null; if (s) enter(s); }
      }
    }
    me.moving = moving;
    pal.x += (me.x - 11 * me.dir - pal.x) * Math.min(1, dt * 5); pal.y += (me.y - 1 - pal.y) * Math.min(1, dt * 5);
    const s = stationAt(), p = $('#prompt');
    const want = s && !talking && !blocked() ? s.id : '';
    if (p.dataset.id !== want) { p.dataset.id = want; p.hidden = !want; if (want) p.innerHTML = `Enter: ${esc(s.name)} <kbd>E</kbd>`; }
  }
  function render() {
    ctx.drawImage(bg, 0, 0);
    const f = Math.floor(me.t * 8);
    const sprites = [{ y: me.y, d: () => drawPlayer(ctx, me.x, me.y, me.dir, f, me.moving) }, { y: pal.y, d: () => drawBahi(ctx, pal.x, pal.y, me.t) }].sort((a, c) => a.y - c.y);
    sprites.forEach((s) => s.d());
  }
  function frame(t) { if (!running) return; const dt = Math.min(0.05, (t - last) / 1000); last = t; update(dt); render(); requestAnimationFrame(frame); }

  /* ---------- Dialogue (Bahi talks) ---------- */
  let typer = null;
  LQ.talk = function (lines, done) {
    const box = $('#dlg'), tx = $('.dlg-text', box), nx = $('.dlg-next', box); let i = 0, full = '', pos = 0;
    const show = () => {
      full = lines[i]; pos = 0; clearInterval(typer); nx.textContent = i < lines.length - 1 ? 'Next' : 'Got it';
      if (LQ.reduce) { tx.textContent = full; return; }
      tx.textContent = ''; typer = setInterval(() => { pos += 2; tx.textContent = full.slice(0, pos); if (pos >= full.length) clearInterval(typer); }, 22);
    };
    box.hidden = false; $('#prompt').hidden = true;
    talking = {
      next() {
        if (typer && tx.textContent.length < full.length) { clearInterval(typer); tx.textContent = full; return; }
        LQ.sfx('pop'); if (++i < lines.length) show(); else { clearInterval(typer); box.hidden = true; talking = null; $('#prompt').dataset.id = '~'; done && done(); }
      },
    };
    nx.onclick = () => talking && talking.next(); show();
  };

  /* ---------- Pins, places, HUD ---------- */
  let shown = null;
  const nextStation = () => STATIONS.find((s) => !(S.stars[s.id] > 0));
  function render_ui() {
    const total = LQ.totalStars(), nxt = nextStation();
    $('#score').textContent = total + '/' + STATIONS.length * 3; $('#rank').textContent = rankOf(total);
    $('#pins').innerHTML = STATIONS.map((s) => { const n = S.stars[s.id] || 0; return `<div class="pin ${n ? 'done' : ''} ${nxt && nxt.id === s.id ? 'next' : ''}" data-id="${s.id}" style="left:${(s.pin[0] / W) * 100}%;top:${(s.pin[1] / H) * 100}%">${LQ.icon(s.icon)}<span>${esc(s.name)}</span><span class="st">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</span></div>`; }).join('');
    $('#places').innerHTML = STATIONS.map((s) => { const n = S.stars[s.id] || 0; return `<button type="button" class="place ${nxt && nxt.id === s.id ? 'next' : ''}" data-id="${s.id}"><span class="pi">${LQ.icon(s.icon, 18)}</span><b>${esc(s.name)}</b><span class="sub">${LQ.starsHtml(n)}<span>${esc(s.sub)}</span></span></button>`; }).join('');
    $('#cert-btn').hidden = !STATIONS.every((s) => S.stars[s.id] > 0);
    $('#sound-btn').innerHTML = LQ.icon(S.sound ? 'sound' : 'mute', 18);
    drawBg(total);
  }
  const hub = (LQ.hub = {
    start() { if (running) return; running = true; keys.clear(); last = performance.now(); requestAnimationFrame(frame); },
    stop() { running = false; keys.clear(); },
    refresh() {
      const before = shown, total = LQ.totalStars(); render_ui(); shown = total; render();
      if (before !== null && total > before) {
        const nxt = nextStation(), gained = total - before;
        const lines = [`Shabash, ${S.name || 'apprentice'}! You earned ${gained} star${gained === 1 ? '' : 's'}. The shop now has ${total} of ${STATIONS.length * 3}.`];
        if (nxt) lines.push(`Next, try the ${nxt.name}: ${nxt.sub.toLowerCase()}.`); else lines.push('Every corner is done! Open the certificate from the top bar, or go back and win more stars.');
        setTimeout(() => LQ.talk(lines), 250);
      }
    },
  });
  $('#places').addEventListener('click', (e) => { const p = e.target.closest('.place'); if (p) travel(p.dataset.id); });
  $('#hint-btn').addEventListener('click', () => { if (!$('#stage').hidden || talking) return; const n = nextStation(); LQ.talk(n ? [`Try the ${n.name}: ${n.sub.toLowerCase()}. I made it bounce for you!`] : ['You have visited every corner. Replay any of them to win all 3 stars!']); });

  /* ---------- Settings, certificate, start ---------- */
  $('#dev-toggle').addEventListener('change', (e) => LQ.setDev(e.target.checked));
  $('#sound-btn').addEventListener('click', () => { S.sound = !S.sound; LQ.save(); $('#sound-btn').innerHTML = LQ.icon(S.sound ? 'sound' : 'mute', 18); LQ.sfx('ok'); });
  $('#set-btn').addEventListener('click', () => { $('#set-name').value = S.name; $('#reset-ask').hidden = true; $('#settings').showModal(); });
  $('#set-name').addEventListener('input', (e) => { S.name = e.target.value.trim(); LQ.save(); });
  $('#reset-btn').addEventListener('click', () => { $('#reset-ask').hidden = false; });
  $('#reset-no').addEventListener('click', () => { $('#reset-ask').hidden = true; });
  $('#reset-yes').addEventListener('click', () => LQ.reset());
  document.addEventListener('click', (e) => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });
  $('#cert-btn').addEventListener('click', () => {
    const total = LQ.totalStars();
    $('#cert-name').textContent = S.name || 'A brave apprentice';
    $('#cert-rank').textContent = rankOf(total);
    $('#cert-stats').textContent = `${total} of ${STATIONS.length * 3} stars`;
    $('#cert-date').textContent = new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'Asia/Kolkata' }).format(new Date());
    $('#cert').showModal();
  });
  $('#cert-print').addEventListener('click', () => window.print());

  LQ.paintBahi(document);
  document.body.dataset.dev = S.dev ? 'on' : 'off'; $('#dev-toggle').checked = S.dev;
  hub.refresh(); shown = LQ.totalStars();
  const intro = () => {
    hub.start();
    LQ.talk([`Namaste${S.name ? ', ' + S.name : ''}! I'm Bahi, the shop's account book.`, "This shop keeps its books in an app called Shop-Books. Every corner of the shop is a mini-game that shows you how a piece of it works.", 'Walk with the arrow keys or WASD, or just tap where you want to go. When a corner glows, press E or tap it.', "Let's start at the counter, where the day's money comes in. Look for the bouncing sign!"]);
  };
  if (!S.started) {
    hub.start();
    $('#start').showModal();
    $('#start').addEventListener('close', () => { S.name = $('#st-name').value.trim(); S.started = true; LQ.save(); intro(); }, { once: true });
    $('#st-go').addEventListener('click', () => $('#start').close());
  } else {
    hub.start();
    const n = nextStation();
    setTimeout(() => LQ.talk([`Welcome back${S.name ? ', ' + S.name : ''}! ${n ? `Next up: the ${n.name}.` : 'You have visited every corner. Replay any of them for more stars!'}`]), 300);
  }
})();
