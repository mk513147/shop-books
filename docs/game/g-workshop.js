/* Game 3: Build the system. Drag pieces onto the board, then "run the week" and watch a weak design break. */
(function () {
  'use strict';
  const { $, $$, esc } = LQ;
  LQ.css(`
  .ws-board { display: grid; grid-template-columns: minmax(70px, 0.5fr) 24px minmax(0, 1fr) 24px minmax(0, 1fr) 24px minmax(0, 1fr); grid-template-areas: "phone a1 front a2 brain a3 memory" ". . . . help . photos"; gap: 10px 0; align-items: center; padding: 14px; }
  .ws-phone { grid-area: phone; text-align: center; font-size: 12px; font-weight: 700; color: var(--muted); display: grid; justify-items: center; gap: 3px; } .ws-phone .ic { width: 38px; height: 38px; color: var(--fg); }
  .ws-arrow { text-align: center; color: var(--line-strong); font-size: 18px; } .a1 { grid-area: a1; } .a2 { grid-area: a2; } .a3 { grid-area: a3; }
  .wslot { min-height: 104px; border: 2px dashed var(--line-strong); border-radius: 14px; background: var(--surface-2); padding: 8px 10px; display: grid; gap: 4px; align-content: start; min-width: 0; position: relative; }
  .wslot[data-slot=front] { grid-area: front; } .wslot[data-slot=brain] { grid-area: brain; } .wslot[data-slot=memory] { grid-area: memory; } .wslot[data-slot=help] { grid-area: help; margin-top: 6px; } .wslot[data-slot=photos] { grid-area: photos; margin-top: 6px; }
  .wslot .st { font-size: 11px; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: var(--muted); } .wslot .ph { font-size: 12.5px; color: var(--muted); }
  .wslot.has { border-style: solid; border-color: var(--jade); background: var(--surface); } .wslot.dropok { background: var(--jade-soft); }
  .wslot.fail { border-color: var(--red); background: var(--red-soft); animation: shake 0.42s; } .wslot.warn { border-color: var(--amber); background: var(--amber-soft); } .wslot.good { border-color: var(--jade); background: var(--jade-soft); }
  .piece { text-align: left; border: 1.5px solid var(--line-strong); background: var(--surface); border-radius: 11px; padding: 7px 10px; display: grid; gap: 2px; box-shadow: var(--shadow); min-width: 0; }
  .piece b { font-size: 13.5px; line-height: 1.2; } .piece span { font-size: 12px; color: var(--muted); line-height: 1.3; } .piece .tc { font: 600 10.5px var(--font-mono); color: var(--jade-ink); }
  .wslot .piece { border: 0; box-shadow: none; background: transparent; padding: 0; }
  .ws-tray { padding: 12px; display: grid; gap: 10px; } .ws-tray .grp { display: grid; gap: 6px; } .ws-tray .gt { font-size: 11.5px; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: var(--muted); }
  .ws-tray .row { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 8px; } .ws-tray.dropok { background: var(--jade-soft); }
  .ws-week { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
  .ws-day { border: 1px solid var(--line); border-radius: 12px; background: var(--surface); padding: 8px; display: grid; gap: 4px; align-content: start; min-height: 120px; font-size: 12.5px; transition: background 0.3s, border-color 0.3s; }
  .ws-day b { font: 800 14px var(--font-game); } .ws-day .ev { color: var(--muted); line-height: 1.35; }
  .ws-day.pass { background: var(--jade-soft); border-color: var(--jade); } .ws-day.warn { background: var(--amber-soft); border-color: var(--amber); } .ws-day.fail { background: var(--red-soft); border-color: var(--red); }
  .ws-day .res { font-weight: 700; display: flex; gap: 4px; align-items: center; } .ws-day.pass .res { color: var(--jade-ink); } .ws-day.warn .res { color: var(--amber); } .ws-day.fail .res { color: var(--red); }
  .ws-list { display: grid; gap: 8px; }
  @media (max-width: 820px) { .ws-board { grid-template-columns: minmax(0, 1fr); grid-template-areas: "phone" "front" "brain" "memory" "help" "photos"; gap: 8px; } .ws-arrow { display: none; } .ws-phone { grid-auto-flow: column; justify-content: start; align-items: center; } .ws-week { grid-template-columns: repeat(2, minmax(0, 1fr)); } .ws-day { min-height: 0; } }
  `);

  const SLOTS = { front: ['Front door', 'Where do the app\'s files come from?'], brain: ['Brain', 'Where do the rules run?'], memory: ['Memory', 'Where are the records kept?'], help: ['Keep-awake helper', 'What stops the free server sleeping?'], photos: ['Photo shelf', 'Where do bill photos go?'] };
  const PIECES = [
    { id: 'vercel', slot: 'front', name: 'Vercel + address forwarder', sub: 'Hands out the app and quietly forwards /api to the brain, so the phone sees one address.', tech: 'web/vercel.json' },
    { id: 'static', slot: 'front', name: 'Plain static host', sub: 'Hands out the app. The brain lives at a different address.', tech: 'no /api rewrite' },
    { id: 'pcfront', slot: 'front', name: 'Serve it from the shop PC', sub: 'Free, and the PC is right there in the shop.', tech: 'Cloudflare Tunnel to the PC' },
    { id: 'render', slot: 'brain', name: 'API server on Render', sub: 'One server that checks every rule before saving anything.', tech: 'server/ · render.yaml' },
    { id: 'phonebrain', slot: 'brain', name: 'Rules inside the phone', sub: 'No server needed: the app does the checking itself.', tech: 'logic in the browser bundle' },
    { id: 'neon', slot: 'memory', name: 'PostgreSQL on Neon', sub: 'A proper database in the cloud with transactions and constraints.', tech: 'DATABASE_URL (Neon)' },
    { id: 'disk', slot: 'memory', name: 'A file on the server\'s disk', sub: 'Simple: just write records to a file next to the API.', tech: 'writes to the local filesystem' },
    { id: 'phonemem', slot: 'memory', name: 'Each phone\'s own storage', sub: 'Every device keeps its own copy of the books.', tech: 'IndexedDB / localStorage' },
    { id: 'worker', slot: 'help', name: 'Cloudflare Worker "knock"', sub: 'Pings the server every 5 minutes so it stays awake. Free.', tech: 'infrastructure/render-keepalive-worker' },
    { id: 'nothing', slot: 'help', name: 'Nothing', sub: 'Skip it. Fewer parts!', tech: '' },
    { id: 'paid', slot: 'help', name: 'Paid always-on plan', sub: 'The server never sleeps. Costs money every month.', tech: 'Render paid instance' },
    { id: 'paused', slot: 'photos', name: 'Switch photos off for now', sub: 'Keep the code, tell users honestly, add it back later.', tech: 'DOCUMENT_STORAGE_DRIVER=disabled' },
    { id: 'rdisk', slot: 'photos', name: 'Keep photos on the server\'s disk', sub: 'Photos sit next to the API on Render.', tech: 'DOCUMENT_STORAGE_DRIVER=local' },
    { id: 'pcphoto', slot: 'photos', name: 'Shop PC through a tunnel', sub: 'Photos go to the PC in the shop over a secure tunnel.', tech: 'storage agent + Cloudflare Tunnel' },
  ];
  const P = Object.fromEntries(PIECES.map((p) => [p.id, p]));

  const DAYS = [
    { d: 'Mon', slot: 'front', ev: 'Priya opens the app on her iPhone and signs in.', f(c) { return c.front === 'vercel' ? ['pass', 'Signed in and stayed signed in.', 'Same address for app and API ⇒ a first-party cookie (<code>SameSite=Lax</code>, <code>Secure</code>). <code>web/vercel.json</code> rewrites <code>/api/:path*</code> to Render.'] : ['fail', 'Safari refuses to keep her login.', 'App and API on different addresses need third-party cookies (<code>SameSite=None</code>), which Safari/iOS blocks. That is why Shop-Books forwards <code>/api</code> through Vercel.']; } },
    { d: 'Tue', slot: 'help', ev: '9 am: the first customer after a quiet night opens the app.', f(c) { return c.help === 'nothing' ? ['warn', 'The first request waited about a minute while the free server woke up.', 'Free Render instances spin down when idle (cold start). Without a keep-alive, the first visitor pays for it.'] : c.help === 'paid' ? ['pass', 'Instant. The server never slept.', 'Works, but it is a monthly bill. Shop-Books uses the free plan plus a Worker instead.'] : ['pass', 'Instant. The Worker knocked all night.', 'A Cloudflare Worker on a Cron Trigger sends one GET to <code>/api/v1/health</code> every 5 minutes. No secrets, no logic.']; } },
    { d: 'Wed', slot: 'memory', ev: 'A developer deploys a new version of the API.', f(c) { return c.memory === 'disk' ? ['fail', 'Every record was wiped.', 'Render\'s filesystem is reset on each deploy. Records must live in a real database outside the server (the API even refuses a local disk on Render).'] : ['pass', 'Deploy finished. All records are still there.', 'Data lives in PostgreSQL on Neon, separate from the API server, so deploys can\'t touch it.']; } },
    { d: 'Thu', slot: 'brain', ev: 'A cheeky user edits "₹5,000" to "₹50" using the browser\'s developer tools.', f(c) { return c.brain === 'phonebrain' ? ['fail', 'It worked. The shop\'s books now say ₹50.', 'Anything running in the browser can be changed by the person using it. Rules (and secrets) must live on a server the user can\'t touch.'] : ['pass', 'The server re-checked everything and refused.', 'Every client-side check is repeated server-side: Zod schemas, business rules, row locks and DB constraints.']; } },
    { d: 'Fri', slot: 'memory', ev: 'The owner and Asha both open the app, each on their own phone.', f(c) { return c.memory === 'phonemem' ? ['fail', 'Each phone shows different books.', 'Records need one shared place of truth. Per-device storage means two phones can never agree.'] : ['pass', 'Both phones show the same books.', 'One shared PostgreSQL database; open apps poll <code>/sync/changes</code> every 10 s to refresh.']; } },
    { d: 'Sat', slot: 'photos', ev: 'Asha tries to attach a photo of a paper bill.', f(c) { return c.photos === 'paused' ? ['pass', 'Politely told: photos are switched off for now.', 'Bill attachments were postponed on 2026-11-10 until the shop can pay for permanent storage. The API answers <code>503 BILL_ATTACHMENTS_DISABLED</code> instead of losing files.'] : c.photos === 'rdisk' ? ['fail', 'The photo uploaded fine, then vanished after the next deploy.', 'Same problem as the records: Render\'s disk is wiped on deploy, so the API refuses <code>DOCUMENT_STORAGE_DRIVER=local</code> on Render.'] : ['warn', 'Uploaded, but only works while the shop PC is on and connected.', 'The storage agent behind a Cloudflare Tunnel works, but depends on a PC and a quick-tunnel address that can change. Fragile for a first release.']; } },
    { d: 'Sun', slot: 'front', ev: 'Power cut at the shop. The PC goes off.', f(c) { return c.front === 'pcfront' ? ['fail', 'Nobody can open the app at all.', 'Serving the app from a PC means the app is down whenever the PC or its internet is. Static hosting on Vercel doesn\'t depend on the shop.'] : c.photos === 'pcphoto' ? ['warn', 'The app works, but photos can\'t be reached until the PC is back.', 'The rest of the system is in the cloud, so only the photo shelf goes dark.'] : ['pass', 'No effect. The app runs in the cloud.', 'Vercel, Render and Neon don\'t depend on the shop\'s power or internet.']; } },
  ];
  const ICON = { pass: 'check', warn: 'clock', fail: 'x' };

  function play(root, api) {
    const s = { cfg: {}, attempts: 0, running: false, res: null };
    const piece = (p) => `<button type="button" class="piece" data-drag data-id="${p.id}"><b>${esc(p.name)}</b><span>${esc(p.sub)}</span><span class="tc dev-only">${esc(p.tech)}</span></button>`;
    function paint(shown) {
      const used = Object.values(s.cfg), full = Object.keys(SLOTS).every((k) => s.cfg[k]);
      const stateOf = (k) => { if (!s.res) return ''; const r = s.res.filter((x, i) => DAYS[i].slot === k && (shown === undefined || i < shown)).map((x) => x.k); return r.includes('fail') ? 'fail' : r.includes('warn') ? 'warn' : r.length ? 'good' : ''; };
      root.innerHTML = `
      <div class="card pad"><p>Build the Shop-Books system. <b>Drag one piece into each of the five spots</b> (or tap a piece, then tap the spot). Then run a week of real events and see whether your design survives.</p></div>
      <div class="card ws-board">
        <div class="ws-phone">${LQ.icon('phone', 38)}<span>Phone</span></div><span class="ws-arrow a1">›</span><span class="ws-arrow a2">›</span><span class="ws-arrow a3">›</span>
        ${Object.keys(SLOTS).map((k) => `<div class="wslot ${s.cfg[k] ? 'has' : ''} ${stateOf(k)}" data-slot="${k}"><span class="st">${SLOTS[k][0]}</span>${s.cfg[k] ? piece(P[s.cfg[k]]) : `<span class="ph">${SLOTS[k][1]}<br>Drop a piece here.</span>`}</div>`).join('')}
      </div>
      <div class="card ws-tray" id="ws-tray">${Object.keys(SLOTS).map((k) => { const ps = PIECES.filter((p) => p.slot === k && !used.includes(p.id)); return ps.length ? `<div class="grp"><div class="gt">${SLOTS[k][0]}</div><div class="row">${ps.map(piece).join('')}</div></div>` : ''; }).join('') || '<p class="hint">Every piece is on the board.</p>'}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button type="button" class="btn primary big" id="ws-run" ${full && !s.running ? '' : 'disabled'}>Run the week</button><button type="button" class="btn" id="ws-clear" ${s.running ? 'disabled' : ''}>Clear the board</button><span class="hint">${full ? `Attempt ${s.attempts + 1}` : 'Fill all five spots to run the week.'}</span></div>
      ${s.res ? `<div class="ws-week">${DAYS.map((d, i) => { const r = s.res[i], on = shown === undefined || i < shown; return `<div class="ws-day ${on ? r.k : ''}"><b>${d.d}</b><span class="ev">${esc(d.ev)}</span>${on ? `<span class="res">${LQ.icon(ICON[r.k], 15)} ${esc(r.t)}</span>` : ''}</div>`; }).join('')}</div><div id="ws-feed"></div>` : ''}`;
    }
    LQ.drag(root, {
      item: '.piece', target: '.wslot, #ws-tray', onDrop(item, target) {
        if (s.running) return; const id = item.dataset.id, p = P[id];
        if (target.id === 'ws-tray') { Object.keys(s.cfg).forEach((k) => { if (s.cfg[k] === id) delete s.cfg[k]; }); }
        else if (target.dataset.slot !== p.slot) { LQ.sfx('bad'); target.classList.add('shake'); LQ.toast(`That piece belongs in <b>${esc(SLOTS[p.slot][0])}</b>.`); return; }
        else { Object.keys(s.cfg).forEach((k) => { if (s.cfg[k] === id) delete s.cfg[k]; }); s.cfg[p.slot] = id; }
        s.res = null; LQ.sfx('pop'); paint();
      },
    });
    root.addEventListener('click', (e) => {
      if (e.target.closest('#ws-clear')) { s.cfg = {}; s.res = null; paint(); return; }
      if (e.target.closest('#ws-run')) run();
      if (e.target.closest('#ws-finish')) { const warns = s.res.filter((r) => r.k === 'warn').length; const st = warns === 0 && s.attempts <= 2 ? 3 : warns <= 1 || s.attempts <= 4 ? 2 : 1; api.finish(st, { headline: 'Your system survived the week!', recap: ['Browsers can be changed by users, so <b>the rules live on a server</b>.', 'A server\'s disk is wiped on deploy, so <b>records live in a separate database</b>.', 'Safari blocks cross-site cookies, so <b>the app and API share one address</b>.'] }); }
    });
    function run() {
      s.attempts++; s.running = true;
      s.res = DAYS.map((d) => { const [k, t, dev] = d.f(s.cfg); return { k, t, dev }; });
      paint(0);
      s.res.forEach((r, i) => api.later(() => { paint(i + 1); LQ.sfx(r.k === 'fail' ? 'bad' : r.k === 'warn' ? 'pop' : 'ok'); }, LQ.reduce ? 0 : 700 * (i + 1)));
      api.later(() => {
        s.running = false; paint(); const fails = s.res.map((r, i) => ({ r, d: DAYS[i] })).filter((x) => x.r.k === 'fail'), warns = s.res.filter((r) => r.k === 'warn').length;
        const f = $('#ws-feed');
        if (fails.length) f.innerHTML = fails.map((x) => LQ.insight(`<b>${x.d.d}: ${esc(x.r.t)}</b>`, x.r.dev, 'bad')).join('') + '<p class="hint">Swap the pieces that failed and run the week again.</p>';
        else f.innerHTML = LQ.insight(`<b>Every day survived${warns ? `, with ${warns} warning${warns > 1 ? 's' : ''}` : ''}!</b> ${warns ? 'The amber days work but have a weakness. Can you remove them?' : 'This is the same design Shop-Books uses: Vercel forwarding to a Render API, PostgreSQL on Neon, a keep-awake Worker, and photos switched off until there is storage.'}`, s.res.filter((r) => r.k !== 'pass').map((r) => r.dev).join('<br>') || 'Vercel → Render (Express) → Neon (PostgreSQL), with a Cloudflare Worker keeping Render awake. See <code>docs/hosted-deployment.md</code>.', '') + '<div><button type="button" class="btn primary big" id="ws-finish">Finish the mission</button></div>';
        LQ.sfx(fails.length ? 'bad' : 'ok');
      }, LQ.reduce ? 10 : 700 * 8 + 100);
    }
    paint();
  }

  LQ.register({
    id: 'workshop', title: 'Build the system', icon: 'gear',
    open(root, api) {
      api.brief({ goal: 'Shop-Books is made of a few cloud parts. Choose the right piece for each spot on the board, then run a whole week of real events against your design. Weak designs break in front of your eyes.', how: ['Drag a piece into each of the five spots. Each piece only fits its own spot.', 'Press <b>Run the week</b>. Each day brings one event: a login, a deploy, a power cut…', 'Green days passed, amber days work but are fragile, red days broke. Fix the red ones and run again.'], tip: 'Some tempting pieces look simpler but fail on the right day. That\'s the whole point.' }, () => play(root, api));
    },
  });
})();
