/* Game 8: Notice board, "The road ahead". Plan the next eight months; steps that skip their prerequisites hit a problem. */
(function () {
  'use strict';
  const { $, $$, esc } = LQ;
  LQ.css(`
  .nb-line { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .nb-m { min-height: 96px; border: 2px dashed var(--line-strong); border-radius: 13px; background: var(--surface-2); padding: 7px 9px; display: grid; gap: 4px; align-content: start; position: relative; transition: background 0.3s, border-color 0.3s; }
  .nb-m .mn { font: 800 12px var(--font-game); color: var(--muted); letter-spacing: 0.05em; text-transform: uppercase; } .nb-m.has { border-style: solid; border-color: var(--line-strong); background: var(--surface); }
  .nb-m.dropok { background: var(--jade-soft); } .nb-m.ok { border-color: var(--jade); background: var(--jade-soft); } .nb-m.bad { border-color: var(--red); background: var(--red-soft); animation: shake 0.42s; } .nb-m.cur { box-shadow: 0 0 0 3px var(--gold); }
  .nb-card { text-align: left; border: 1.5px solid var(--line-strong); background: var(--surface); border-radius: 11px; padding: 7px 10px; display: grid; gap: 2px; box-shadow: var(--shadow); min-width: 0; }
  .nb-card b { font-size: 13.5px; line-height: 1.2; } .nb-card span { font-size: 12px; color: var(--muted); line-height: 1.3; } .nb-card .needs { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 3px; }
  .nb-m .nb-card { border: 0; box-shadow: none; background: transparent; padding: 0; }
  .nb-tray { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 8px; padding: 12px; min-height: 56px; } .nb-tray.dropok { background: var(--jade-soft); }
  .nb-choice { display: grid; gap: 8px; } .nb-choice .opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px; }
  .nb-opt { text-align: left; border: 2px solid var(--line-strong); background: var(--surface); border-radius: 13px; padding: 10px 13px; display: grid; gap: 3px; } .nb-opt:hover { border-color: var(--jade); } .nb-opt b { font-size: 14.5px; } .nb-opt .p { color: var(--jade-ink); font-size: 13px; } .nb-opt .c { color: var(--red); font-size: 13px; }
  @media (max-width: 700px) { .nb-line { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `);

  const ST = [
    { id: 'tests', n: 'Owner tests on real phones', s: 'Try every screen on real devices, including iPhones.', needs: [], bad: '' },
    { id: 'db', n: 'Upgrade the real database safely', s: 'Rehearse the 17 upgrades on a copy, then the real one.', needs: [], bad: '' },
    { id: 'deploy', n: 'Deploy Vercel + Render + Neon', s: 'Put the app on the internet, with the keep-awake helper.', needs: ['tests', 'db'], bad: 'You went live before the owner tested on real phones and before the database was upgraded. Real users hit bugs nobody had seen, and some screens failed because tables from the latest upgrades were missing.', choice: { q: 'How should the server run?', o: [['Free plans + the keep-awake Worker', 'Near-zero running cost.', 'Free-plan limits; an occasional slow first request.'], ['A paid always-on Render instance', 'No cold starts and no helper needed.', 'A monthly bill from day one.']] } },
    { id: 'clean', n: 'Automatic clean-ups', s: 'Tidy old logins, used ticket numbers and e-mail logs by itself.', needs: ['deploy'], bad: 'There is nothing running to clean yet, so the new job has no data and nobody can tell whether it works.' },
    { id: 'domain', n: 'Buy a domain', s: 'A proper address like app.yourshop.in.', needs: ['deploy'], bad: 'You bought a domain before there was anything live to point it at. The money was spent early, and the settings had to be redone later.', choice: { q: 'How should the new domain be used?', o: [['app. and api. subdomains', 'Cleanest cookies; removes the extra Vercel hop.', 'FRONTEND_URL, CORS and cookie settings must change.'], ['Keep the Vercel forwarder, just add the name', 'Smallest change.', 'Keeps the extra hop.']] } },
    { id: 'email', n: 'Pick an e-mail provider', s: 'So the monthly report really arrives in the owner\'s inbox.', needs: ['deploy', 'domain'], bad: 'The monthly reports went straight to spam. Without a verified domain (SPF/DKIM) or a live server to send from, no provider will vouch for the sender.', choice: { q: 'Which kind of e-mail service?', o: [['An HTTP e-mail API (Resend, Postmark, SES…)', 'Easy to code; delivery reports and idempotency keys.', 'Needs a verified domain.'], ['An SMTP relay', 'Works with many providers.', 'No idempotency keys; harder error handling.']] } },
    { id: 'photos', n: 'Bring back bill photos', s: 'Switch attachments on again with permanent storage.', needs: ['deploy', 'domain'], bad: 'There was no permanent address or paid storage to send the photos to, so uploads failed and users lost trust in the feature all over again.', choice: { q: 'Where should photos live?', o: [['Private cloud object storage (R2, B2, S3)', 'Always online and backed up; one new storage adapter.', 'Small monthly cost.'], ['The shop PC through a named tunnel', 'Free, and files stay in the shop.', 'The PC must be on; you own the backups.']] } },
    { id: 'stock', n: 'Stock & sales module', s: 'Count what is on the shelf and what sold.', needs: ['deploy', 'clean'], bad: 'You started a big new module on a shaky base. Old junk data and missing maintenance made the first stock reports untrustworthy.' },
  ];
  const S0 = Object.fromEntries(ST.map((s) => [s.id, s]));

  function play(root, api) {
    const S = { slots: Array(8).fill(null), attempts: 0, run: null, showNeeds: false, choices: [] };
    const card = (st) => `<button type="button" class="nb-card" data-drag data-id="${st.id}" ${S.run && !S.run.done ? 'data-nodrag' : ''}><b>${esc(st.n)}</b><span>${esc(st.s)}</span>${S.showNeeds && st.needs.length ? `<span class="needs">${st.needs.map((n) => `<span class="pill plain">needs: ${esc(S0[n].n.split(' ').slice(0, 3).join(' '))}</span>`).join('')}</span>` : ''}</button>`;
    function paint() {
      const tray = ST.filter((s) => !S.slots.includes(s.id)), r = S.run;
      root.innerHTML = `<div class="card pad"><p>The shop wants to open for real and grow. Plan the <b>next eight months</b>: drag each step into a month. Then run the plan. A step done too early hits a problem, and you'll see why.</p></div>
        <div class="nb-line">${S.slots.map((id, i) => { const res = r && r.res[i]; return `<div class="nb-m ${id ? 'has' : ''} ${res || ''} ${r && r.cur === i ? 'cur' : ''}" data-m="${i}"><span class="mn">Month ${i + 1}</span>${id ? card(S0[id]) : ''}</div>`; }).join('')}</div>
        <div class="card nb-tray" id="nb-tray">${tray.map(card).join('') || '<span class="hint">Every step has a month.</span>'}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button type="button" class="btn primary big" id="nb-run" ${S.slots.every(Boolean) && !S.run ? '' : 'disabled'}>Run the plan</button><button type="button" class="btn" id="nb-clear" ${S.run && !S.run.done ? 'disabled' : ''}>Clear the plan</button>${S.attempts ? `<button type="button" class="btn" id="nb-needs">${S.showNeeds ? 'Hide' : 'Show'} what each step depends on</button>` : ''}<span class="hint">${S.slots.every(Boolean) ? `Attempt ${S.attempts + 1}` : 'Fill all eight months to run the plan.'}</span></div>
        <div id="nb-feed">${S.feed || ''}</div>`;
    }
    LQ.drag(root, {
      item: '.nb-card', target: '.nb-m, #nb-tray', onDrop(item, target) {
        if (S.run && !S.run.done) return; const id = item.dataset.id, from = S.slots.indexOf(id); if (from >= 0) S.slots[from] = null;
        if (target.classList.contains('nb-m')) S.slots[Number(target.dataset.m)] = id;
        S.run = null; S.feed = ''; LQ.sfx('pop'); paint();
      },
    });
    function step(m) {
      const r = S.run; if (!r) return;
      if (m >= 8) return end();
      r.cur = m; const st = S0[S.slots[m]];
      const ok = st.needs.every((n) => r.done_.has(n));
      if (ok) { r.done_.add(st.id); r.res[m] = 'ok'; LQ.sfx('ok'); } else { r.res[m] = 'bad'; r.fails++; LQ.sfx('bad'); }
      S.feed = LQ.insight(ok ? `<b>Month ${m + 1}: ${esc(st.n)}.</b> Done, and its foundations were ready.` : `<b>Month ${m + 1}: ${esc(st.n)} hit a problem.</b> ${esc(st.bad)}`, ok ? '' : `Prerequisites missing: ${st.needs.filter((n) => !r.done_.has(n)).map((n) => `<code>${esc(S0[n].n)}</code>`).join(', ')}`, ok ? '' : 'bad');
      paint();
      if (ok && st.choice) { choose(m, st); return; }
      api.later(() => step(m + 1), LQ.reduce ? 0 : 900);
    }
    function choose(m, st) {
      const f = $('#nb-feed');
      f.innerHTML += `<div class="card pad nb-choice pop-in"><p class="eyebrow">Choice time</p><h3 class="game-h" style="font-size:20px">${esc(st.choice.q)}</h3><div class="opts">${st.choice.o.map((o, j) => `<button type="button" class="nb-opt" data-opt="${m}:${j}"><b>${esc(o[0])}</b><span class="p">+ ${esc(o[1])}</span><span class="c">− ${esc(o[2])}</span></button>`).join('')}</div></div>`;
      f.scrollIntoView({ block: 'nearest', behavior: LQ.reduce ? 'auto' : 'smooth' });
    }
    function end() {
      const r = S.run; r.done = true; r.cur = -1; S.attempts++;
      const fine = r.fails === 0;
      S.feed = fine ? LQ.insight('<b>The plan works!</b> Every step had its foundations in place when its month came. Notice how much depends on the first deploy: almost everything else waits for it.', 'Matches the production-readiness list in <code>docs/project-status.md</code>: manual acceptance and a rehearsed migration are blockers for deploying; e-mail and photos need a domain; maintenance jobs need something running.', '') + `<div><button type="button" class="btn primary big" id="nb-fin">Finish the mission</button></div>`
        : LQ.insight(`<b>${r.fails} step${r.fails > 1 ? 's' : ''} hit trouble.</b> Rearrange the months so each step comes after what it needs. Press "Show what each step depends on" if you're stuck.`, '', 'bad');
      LQ.sfx(fine ? 'win' : 'bad'); paint();
    }
    root.addEventListener('click', (e) => {
      if (e.target.closest('#nb-clear')) { S.slots = Array(8).fill(null); S.run = null; S.feed = ''; paint(); return; }
      if (e.target.closest('#nb-needs')) { S.showNeeds = !S.showNeeds; paint(); return; }
      if (e.target.closest('#nb-run')) { S.run = { res: Array(8).fill(null), cur: -1, fails: 0, done_: new Set(), done: false }; S.feed = ''; paint(); api.later(() => step(0), LQ.reduce ? 0 : 500); return; }
      const o = e.target.closest('[data-opt]');
      if (o) { const [m, j] = o.dataset.opt.split(':').map(Number), st = S0[S.slots[m]], ch = st.choice.o[j]; S.choices.push(`${st.choice.q} ${ch[0]}`); S.feed = LQ.insight(`<b>You chose: ${esc(ch[0])}.</b> <span style="color:var(--jade-ink)">+ ${esc(ch[1])}</span> <span style="color:var(--red)">− ${esc(ch[2])}</span> Both options are reasonable. The right one depends on the shop's budget and habits.`, '', 'info'); paint(); api.later(() => step(m + 1), LQ.reduce ? 0 : 1300); return; }
      if (e.target.closest('#nb-fin')) api.finish(S.attempts <= 2 ? 3 : S.attempts <= 4 ? 2 : 1, { headline: 'The road ahead is planned!', recap: ['<b>Test, upgrade and deploy</b> come first. Nearly everything waits on them.', 'A <b>domain</b> unlocks reliable e-mail and bill photos.', 'Big new features (stock and sales) belong on a <b>stable, maintained base</b>.'] });
    });
    paint();
  }

  LQ.register({
    id: 'board', title: 'The road ahead', icon: 'board',
    open(root, api) {
      api.brief({ goal: 'Shop-Books is built but not yet live. Plan the next eight months: testing, deploying, e-mail, photos and bigger ideas. Some steps need others to come first, and a few come with real decisions for you to make.', how: ['Drag the eight steps into months (or tap a step, then tap a month).', 'Press <b>Run the plan</b>. Each month plays out; steps with missing foundations hit a problem.', 'When a step finishes, you may be asked to make a real choice about it.'], tip: 'Stuck? After your first run you can reveal what each step depends on.' }, () => play(root, api));
    },
  });
})();
