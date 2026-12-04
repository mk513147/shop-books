/* Game 2: Guard the gate. Arrange the server's guards, then watch real kinds of requests walk through them. */
(function () {
  'use strict';
  const { $, $$, esc } = LQ;
  LQ.css(`
  .gt-board { display: grid; grid-template-columns: 168px repeat(7, minmax(84px, 1fr)) 150px; gap: 6px; align-items: stretch; min-width: 940px; }
  .gt-scroll { overflow-x: auto; padding: 12px; }
  .gt-h { font-size: 11px; font-weight: 700; letter-spacing: 0.07em; text-transform: uppercase; color: var(--muted); align-self: end; padding-bottom: 2px; }
  .gslot { min-height: 76px; border: 2px dashed var(--line-strong); border-radius: 12px; display: grid; place-items: center; position: relative; padding: 4px; background: var(--surface-2); }
  .gslot .num { position: absolute; top: 3px; left: 7px; font: 700 11px var(--font-mono); color: var(--muted); }
  .gslot.has { border-style: solid; border-color: var(--jade); background: var(--surface); }
  .gslot.dropok { background: var(--jade-soft); }
  .gcard { text-align: left; border: 1.5px solid var(--line-strong); background: var(--surface); border-radius: 11px; padding: 7px 10px; display: grid; gap: 2px; box-shadow: var(--shadow); min-width: 0; }
  .gcard b { font-size: 13.5px; line-height: 1.2; } .gcard span { font-size: 12px; color: var(--muted); line-height: 1.3; }
  .gcard .tc { font: 600 10.5px var(--font-mono); color: var(--jade-ink); }
  .gslot .gcard { border: 0; box-shadow: none; background: transparent; padding: 14px 2px 2px; width: 100%; text-align: center; } .gslot .gcard span, .gslot .gcard .tc { display: none; } .gslot .gcard b { font-size: 12.5px; }
  .gtray { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 8px; min-height: 60px; padding: 12px; }
  .gtray.dropok { background: var(--jade-soft); }
  .gt-req { align-self: center; font-size: 13px; line-height: 1.3; } .gt-req b { display: block; font-size: 13.5px; } .gt-req span { color: var(--muted); font-size: 12px; }
  .gt-cell { height: 38px; align-self: center; border-radius: 9px; background: var(--surface-3); display: grid; place-items: center; font-size: 11px; font-weight: 700; color: var(--muted); transition: background 0.2s, color 0.2s; }
  .gt-cell.pass { background: var(--jade-soft); color: var(--jade-ink); } .gt-cell.stop { background: var(--red); color: #fff; } .gt-cell.skip { opacity: 0.5; }
  .gt-res { align-self: center; font-size: 12.5px; font-weight: 650; line-height: 1.3; }
  .gt-res.ok { color: var(--jade-ink); } .gt-res.bad { color: var(--red); } .gt-res.leak { color: var(--amber); }
  .gt-tools { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  `);

  const GUARDS = [
    { id: 'origin', name: 'Website check', sub: 'Did this come from the real Shop-Books site?', tech: 'verifyOrigin', short: 'Site' },
    { id: 'json', name: 'Form-type check', sub: 'Only JSON, no plain web forms', tech: 'requireJson', short: 'JSON' },
    { id: 'auth', name: 'Login check', sub: 'Show your pass. No pass, no entry.', tech: 'requireAuth', short: 'Login' },
    { id: 'csrf', name: 'Secret handshake', sub: 'Say the secret word only the real app knows', tech: 'requireCsrf', short: 'Hand' },
    { id: 'pwd', name: 'New-password check', sub: 'Still on a temporary password? Change it first', tech: 'requirePasswordCurrent', short: 'Pass' },
    { id: 'role', name: 'Owner-only door', sub: 'Some rooms are only for the owner', tech: "requireRole('owner')", short: 'Owner' },
    { id: 'zod', name: 'Form inspector', sub: 'Is every box filled in properly?', tech: 'Zod schema', short: 'Form' },
    { id: 'battery', name: 'Battery check', sub: 'Is the phone above 20% battery?', tech: '(not a real guard)', short: 'Batt' },
    { id: 'everyone', name: 'Block everyone', sub: 'Nobody gets in. Safest, right?', tech: '(not a real guard)', short: 'Block' },
  ];
  const G = Object.fromEntries(GUARDS.map((g) => [g.id, g]));

  const REQS = [
    { id: 'asha', name: 'Asha saves an expense', sub: 'Signed in manager, valid form', method: 'POST', session: true, origin: 'ok', json: true, csrf: true, valid: true, role: 'manager', route: 'expenses', want: 'pass' },
    { id: 'stranger', name: 'A stranger reads expenses', sub: 'No login at all', method: 'GET', session: false, want: 'auth' },
    { id: 'junk', name: 'A stranger posts junk', sub: 'No login, broken form', method: 'POST', session: false, origin: 'ok', json: true, csrf: false, valid: false, want: 'auth' },
    { id: 'evil', name: 'A trick website', sub: 'Uses your login cookie from another site', method: 'POST', session: true, origin: 'evil', json: true, csrf: false, valid: true, role: 'manager', want: 'origin' },
    { id: 'temp', name: 'New manager, temp password', sub: 'Hasn\'t chosen a password yet', method: 'GET', session: true, pwdChange: true, role: 'manager', want: 'pwd' },
    { id: 'mgrusers', name: 'A manager opens Users', sub: 'Owner-only screen', method: 'GET', session: true, route: 'users', role: 'manager', want: 'role' },
    { id: 'owner', name: 'The owner opens Users', sub: 'Allowed in', method: 'GET', session: true, route: 'users', role: 'owner', want: 'pass' },
    { id: 'amount', name: 'Asha types ₹12.345', sub: 'Too many decimals', method: 'POST', session: true, origin: 'ok', json: true, csrf: true, valid: false, role: 'manager', route: 'expenses', want: 'zod' },
  ];

  /* What each guard actually does to a request. `before` = guards that ran earlier in the line. */
  function runGuard(id, r, before) {
    const has = (x) => before.includes(x), post = r.method === 'POST';
    switch (id) {
      case 'origin': return post && r.origin === 'evil' ? { code: 403 } : null;
      case 'json': return post && !r.json ? { code: 415 } : null;
      case 'auth': return !r.session ? { code: 401 } : null;
      case 'csrf': if (!post) return null; if (!has('auth')) return { code: 403, blind: true }; return !r.csrf ? { code: 403 } : null;
      case 'pwd': return has('auth') && r.pwdChange ? { code: 403 } : null;
      case 'role': return has('auth') && r.route === 'users' && r.role !== 'owner' ? { code: 403 } : null;
      case 'zod': return post && !r.valid ? { code: 400, leak: !r.session } : null;
      case 'everyone': return { code: 403 };
      default: return null;
    }
  }
  function simulate(slots, r) {
    const trace = [], before = []; let stop = null;
    slots.forEach((id, i) => {
      if (stop) { trace.push('skip'); return; }
      if (!id) { trace.push('pass'); return; }
      const out = runGuard(id, r, before); before.push(id);
      if (out) { stop = Object.assign({ id, i }, out); trace.push('stop'); } else trace.push('pass');
    });
    const shouldPass = r.want === 'pass';
    let kind, text;
    if (!stop) { kind = shouldPass ? 'ok' : 'breach'; text = shouldPass ? 'Let in. Correct.' : 'Got inside!'; }
    else if (shouldPass) { kind = 'blocked'; text = `Wrongly stopped by "${G[stop.id].name}"`; }
    else if (stop.leak) { kind = 'leak'; text = 'Stopped, but too late: it learned about our form'; }
    else { kind = 'ok'; text = stop.id === r.want ? `Stopped by "${G[stop.id].name}". Correct.` : `Stopped by "${G[stop.id].name}" (a backup guard)`; }
    return { trace, stop, kind, text };
  }
  const why = (r, res) => {
    const nm = esc(r.name);
    if (res.kind === 'breach') return { plain: `<b>${nm}</b> got inside. ${{ asha: '', stranger: 'Nothing checks for a login pass.', junk: 'Nothing checks for a login pass.', evil: 'Neither the website check nor the secret handshake was in place after the login check.', temp: 'The new-password check only works if the login check came first, so the server knows who is asking.', mgrusers: 'The owner-only door only works if the login check came first, so the server knows who is asking.', amount: 'No form inspector caught the 3 decimals.' }[r.id] || ''}`, dev: { evil: 'CSRF layers: <code>verifyOrigin</code> (Origin ∈ FRONTEND_URL) and <code>requireCsrf</code> (HMAC token). Either stops it.', temp: '<code>requirePasswordCurrent</code> reads <code>auth.user.mustChangePassword</code>, which exists only after <code>requireAuth</code>.', mgrusers: '<code>requireRole</code> reads the role loaded by <code>requireAuth</code>.' }[r.id] || '' };
    if (res.kind === 'blocked') return { plain: `<b>${nm}</b> was wrongly stopped by <b>${esc(G[res.stop.id].name)}</b>. ${res.stop.id === 'everyone' ? '"Block everyone" is safe the way a shop with no door is safe: nobody can use it.' : res.stop.blind ? 'The secret handshake can only be checked once the server knows who you are, so it has to come <em>after</em> the login check. Placed too early, it can\'t find your session and refuses everybody.' : 'That guard should not have stopped this request.'}`, dev: res.stop.blind ? '<code>requireCsrf</code> compares the header with an HMAC of <em>the session token</em>, which <code>requireAuth</code> sets up.' : '' };
    if (res.kind === 'leak') return { plain: `<b>${nm}</b> was stopped by the Form inspector <em>before</em> the login check. So a stranger could keep posting junk and learn exactly which fields our form wants. Strangers should only ever hear "please sign in".`, dev: 'Validation errors carry <code>details[].path</code>. Zod runs inside the route, after <code>requireAuth</code>, so unauthenticated callers always get a plain 401.' };
    return null;
  };

  function play(root, api) {
    const s = { slots: Array(7).fill(null), attempts: 0, running: false, results: null, doneAll: false };
    let drag;
    const cardHtml = (g, inSlot) => `<button type="button" class="gcard" data-drag data-id="${g.id}" ${s.running ? 'data-nodrag' : ''}><b>${esc(g.name)}</b><span>${esc(g.sub)}</span><span class="tc dev-only">${esc(g.tech)}</span></button>`;
    function paint() {
      const tray = GUARDS.filter((g) => !s.slots.includes(g.id));
      const rows = REQS.map((r, ri) => {
        const res = s.results && s.results[ri];
        return `<div class="gt-req"><b>${esc(r.name)}</b><span>${esc(r.sub)}</span></div>${s.slots.map((id, i) => `<div class="gt-cell" data-c="${ri}-${i}" title="${id ? esc(G[id].name) : ''}">${res ? '' : id ? esc(G[id].short) : ''}</div>`).join('')}<div class="gt-res ${res && res.shown ? (res.kind === 'ok' ? 'ok' : res.kind === 'leak' ? 'leak' : 'bad') : ''}" data-r="${ri}">${res && res.shown ? esc(res.text) : ''}</div>`;
      }).join('');
      root.innerHTML = `
        <div class="card pad"><p>Drag guards into the line, from the <b>front door</b> (slot 1) to the <b>kitchen</b> (slot 7). Seven guards are real; two are traps. Then open the gates and watch eight different visitors walk through.</p></div>
        <div class="card gt-scroll"><div class="gt-board"><div class="gt-h">Visitor</div>${s.slots.map((id, i) => `<div class="gslot ${id ? 'has' : ''}" data-i="${i}"><span class="num">${i + 1}</span>${id ? cardHtml(G[id], true) : ''}</div>`).join('')}<div class="gt-h">What happened</div>${rows}</div></div>
        <div class="card"><div class="gtray" id="gt-tray"><span class="hint" ${tray.length ? 'hidden' : ''}>All guards are in place.</span>${tray.map((g) => cardHtml(g)).join('')}</div></div>
        <div class="gt-tools"><button type="button" class="btn primary big" id="gt-run" ${s.running || !s.slots.some(Boolean) ? 'disabled' : ''}>Open the gates</button><button type="button" class="btn" id="gt-clear" ${s.running ? 'disabled' : ''}>Clear the line</button><button type="button" class="btn" id="gt-hint">I need a hint</button><span class="hint">Attempt ${s.attempts}</span></div>
        <div id="gt-feed"></div>`;
    }
    const feed = (h) => { const f = $('#gt-feed'); if (f) f.innerHTML = h; };
    drag = LQ.drag(root, {
      item: '.gcard', target: '.gslot, .gtray', onDrop(item, target) {
        if (s.running) return; const id = item.dataset.id; const from = s.slots.indexOf(id); if (from >= 0) s.slots[from] = null;
        if (target.classList.contains('gslot')) { const i = Number(target.dataset.i); s.slots[i] = id; }
        s.results = null; LQ.sfx('pop'); paint();
      },
    });
    root.addEventListener('click', (e) => {
      if (e.target.closest('#gt-clear')) { s.slots = Array(7).fill(null); s.results = null; paint(); return; }
      if (e.target.closest('#gt-hint')) { feed(LQ.insight('Three of the guards need to know <b>who</b> is asking before they can do their job: the Secret handshake, the New-password check and the Owner-only door. Which guard finds out who you are? Put that one before them.', 'Rule of thumb in <code>server/src/routes/index.ts</code>: public routes, then <code>requireAuth</code>, then <code>requireCsrf</code>, <code>requirePasswordCurrent</code>, then role checks, and Zod validation last, inside the route.', 'info')); return; }
      if (e.target.closest('#gt-run')) run();
      if (e.target.closest('#gt-finish')) { const st = s.attempts <= 2 ? 3 : s.attempts <= 4 ? 2 : 1; api.finish(st, { headline: 'The gate holds!', recap: ['Every request walks through the <b>same line of guards</b>, and the order matters.', 'Some guards (handshake, new-password, owner-only) <b>need the login check first</b> to know who is asking.', 'Strangers should only ever hear "please sign in", so the <b>form inspector goes last</b>.'] }); }
    });
    function run() {
      s.attempts++; s.running = true;
      s.results = REQS.map((r) => simulate(s.slots, r));
      paint();
      s.results.forEach((res, ri) => {
        res.trace.forEach((st, i) => api.later(() => {
          const c = $(`[data-c="${ri}-${i}"]`); if (!c) return;
          c.className = 'gt-cell ' + st; const id = s.slots[i]; c.textContent = st === 'stop' ? '✕' : st === 'pass' ? (id ? '✓' : '·') : '';
          if (st === 'stop') LQ.sfx('bad'); else if (st === 'pass' && id && !LQ.reduce) LQ.sfx('step');
        }, (LQ.reduce ? 0 : ri * 260 + i * 230)));
        api.later(() => { res.shown = true; const r = $(`[data-r="${ri}"]`); if (r) { r.textContent = res.text; r.className = 'gt-res ' + (res.kind === 'ok' ? 'ok' : res.kind === 'leak' ? 'leak' : 'bad'); } }, LQ.reduce ? 0 : ri * 260 + 8 * 230 + 100);
      });
      api.later(() => {
        s.running = false;
        const bad = REQS.map((r, i) => ({ r, res: s.results[i] })).filter((x) => x.res.kind !== 'ok');
        ['#gt-run', '#gt-clear'].forEach((q) => { const b = $(q); if (b) b.disabled = false; }); $$('.gcard').forEach((c) => c.removeAttribute('data-nodrag'));
        if (!bad.length) { LQ.sfx('ok'); feed(LQ.insight('<b>All eight visitors were handled correctly!</b> Good guests came in, and every bad visitor was stopped. Notice that some were stopped by a <em>backup</em> guard: the real server layers its defences too.', 'Order in <code>server/src/routes/index.ts</code>: <code>verifyOrigin → requireJson → public routes → requireAuth → requireCsrf → /auth → requirePasswordCurrent → feature modules (+ requireRole) → Zod in the route</code>. Several layers overlap on purpose (defence in depth).', '') + '<div><button type="button" class="btn primary big" id="gt-finish">Finish the mission</button></div>'); }
        else { const w = why(bad[0].r, bad[0].res); feed(LQ.insight(`<b>${bad.length} of 8 visitors went wrong.</b> ${w ? w.plain : ''} ${bad.length > 1 ? `(${bad.length - 1} more went wrong too.)` : ''} Rearrange the guards and try again.`, w && w.dev, 'bad')); LQ.sfx('bad'); }
      }, LQ.reduce ? 10 : 7 * 260 + 8 * 230 + 300);
    }
    paint();
  }

  LQ.register({
    id: 'gate', title: 'Guard the gate', icon: 'shield',
    open(root, api) {
      api.brief({ goal: 'Every click in the app becomes a request that walks through a line of guards on the server. Put the guards in the right order, then see what happens to eight very different visitors.', how: ['Drag each guard card into a slot (or tap a card, then tap a slot). Two cards are traps.', 'Press <b>Open the gates</b>. Visitors walk left to right; ✓ means they passed a guard and ✕ means it stopped them.', 'Fix the order until all eight visitors are treated correctly.'], tip: 'Good guests must get in. Bad ones must be stopped, and strangers must not learn anything about us.' }, () => play(root, api));
    },
  });
})();
