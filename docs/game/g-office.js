/* Game 4: You're the architect. Make the design decision, jump "6 months later", live with the result. */
(function () {
  'use strict';
  const { $, esc } = LQ;
  LQ.css(`
  .ar-meters { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .ar-m { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 8px 11px; display: grid; gap: 4px; }
  .ar-m .l { display: flex; justify-content: space-between; font-size: 12px; font-weight: 650; color: var(--muted); } .ar-m .l b { font-family: var(--font-game); font-size: 15px; color: var(--fg); font-variant-numeric: tabular-nums; }
  .ar-bar { height: 8px; border-radius: 99px; background: var(--surface-3); overflow: hidden; } .ar-bar i { display: block; height: 100%; width: 50%; border-radius: inherit; background: var(--jade); transition: width 0.9s var(--ease), background 0.4s; }
  .ar-m.t i { background: var(--jade); } .ar-m.s i { background: var(--blue); } .ar-m.m i { background: var(--amber); } .ar-m.p i { background: oklch(0.6 0.15 300); }
  .ar-dl { font: 700 12px var(--font-mono); } .ar-dl.up { color: var(--jade-ink); } .ar-dl.dn { color: var(--red); }
  .ar-q { display: grid; gap: 10px; } .ar-q h2 { font-family: var(--font-game); font-size: 25px; font-weight: 800; line-height: 1.15; }
  .ar-opts { display: grid; gap: 8px; }
  .ar-opt { text-align: left; border: 2px solid var(--line-strong); background: var(--surface); border-radius: 13px; padding: 11px 14px; display: grid; gap: 2px; transition: border-color 0.15s, transform 0.12s, background 0.2s; }
  .ar-opt:hover:not(:disabled) { border-color: var(--jade); transform: translateX(3px); } .ar-opt b { font-size: 15.5px; } .ar-opt span { font-size: 13px; color: var(--muted); }
  .ar-opt:disabled { cursor: default; opacity: 0.55; } .ar-opt.picked { opacity: 1; border-color: var(--gold); background: var(--amber-soft); }
  .ar-time { text-align: center; padding: 26px 10px; display: grid; gap: 4px; justify-items: center; }
  .ar-time .m { font: 800 56px/1 var(--font-game); color: var(--jade-ink); font-variant-numeric: tabular-nums; } .ar-time .m small { font-size: 20px; color: var(--muted); }
  .ar-news { display: grid; gap: 8px; }
  .ar-head { font-family: var(--font-game); font-weight: 800; font-size: 22px; line-height: 1.15; }
  .ar-tag { display: inline-flex; gap: 6px; align-items: center; }
  .ar-sum { display: grid; gap: 6px; } .ar-sum .r { display: grid; grid-template-columns: 24px minmax(0, 1fr) auto; gap: 10px; align-items: center; font-size: 14px; padding: 7px 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
  @media (max-width: 640px) { .ar-meters { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `);

  const D = [
    { q: 'Asha enters ₹10.10 and ₹20.20. How should the app store and add money?', files: 'server/src/utils/money.ts',
      o: [{ t: 'Normal computer decimals', s: 'Just use numbers like 10.10.', k: 'risky', h: 'Month 6: "₹30.299999999999997"', l: 'One report shows ₹30.299999999999997, another ₹30.30. The auditor can\'t make the ledger match by a single paisa, and equality checks like "paid = bill" fail at random.', d: { t: -25, s: 0, m: 0, p: 5 } },
        { t: 'Whole paise as integers', s: 'Store 1010 + 2020 = 3030.', k: 'ok', h: 'Month 6: exact, but confusing', l: 'Totals are exact. But every export, screen and bug report shows "3030" instead of 30.30, and someone forgets to divide by 100 in one report.', d: { t: 15, s: 0, m: 0, p: -5 } },
        { t: 'Text decimals + exact database numbers', s: '"30.30" in the API, NUMERIC(14,2) in the database.', k: 'real', h: 'Month 6: exact and readable', l: 'Totals are exact to the paisa and values stay readable everywhere. The cost: a bit of parsing code, and a rule that JS numbers are never accepted as money.', d: { t: 20, s: 5, m: 0, p: -3 } }],
      why: 'Decimal text + <code>NUMERIC(14,2)</code> is exact and readable, and comparisons use whole paise (BigInt). Plain floats can\'t represent most decimals.', dev: 'IEEE-754 doubles can\'t hold 0.1 exactly. See <code>moneySchema</code>, <code>toPaise()</code> in <code>server/src/utils/money.ts</code>.' },
    { q: 'How should the app know what Sharma Stationers is owed?',  files: 'migrations 0006, 0007',
      o: [{ t: 'Keep a "balance" number and update it on every change', s: 'Quick to read.', k: 'risky', h: 'Month 6: two different answers', l: 'A void screen forgot to update the number. Sharma\'s page says ₹3,000 owed, but the ledger adds up to ₹1,500. Nobody knows which one is right.', d: { t: -25, s: 0, m: 0, p: 5 } },
        { t: 'Add up the entries every time', s: 'A database view calculates it fresh.', k: 'real', h: 'Month 6: everything agrees', l: 'The supplier page, the ledger, the dashboard, the Excel export and the monthly e-mail all show the same number, because they all add up the same entries.', d: { t: 25, s: 0, m: 0, p: -5 } },
        { t: 'Add up once a night into a summary table', s: 'Fast reports.', k: 'ok', h: 'Month 6: right, but late', l: 'Reports are quick. But during the day the dashboard disagrees with the ledger until the nightly job runs, and the owner keeps asking why.', d: { t: -5, s: 0, m: 0, p: 0 } }],
      why: 'Balances are <b>views over the entries</b> (<code>supplier_balances</code>, <code>customer_balances</code>), never stored, so they can\'t drift.', dev: 'A randomised reconciliation test replays thousands of operations and checks that figures always match.' },
    { q: 'Asha typed ₹5,000 instead of ₹500. How should mistakes be fixed?', files: 'modules/audit/financialAudit.ts',
      o: [{ t: 'Delete the row', s: 'Clean and simple.', k: 'risky', h: 'Month 6: the vanished bill', l: 'A manager deleted a bill that already had a payment against it. Past totals changed overnight, and nobody can say who did it or why.', d: { t: -25, s: -15, m: 0, p: 5 } },
        { t: 'Edit it silently', s: 'Just overwrite the amount.', k: 'risky', h: 'Month 6: the quiet change', l: 'Last month\'s total shifted by ₹4,500 and there is no trace of who changed the amount from ₹5,000 to ₹500.', d: { t: -20, s: -15, m: 0, p: 5 } },
        { t: 'Void it with a reason; keep the row', s: 'Crossed out, still visible.', k: 'real', h: 'Month 6: a clear paper trail', l: 'Every correction shows who, when and why. The owner can answer any "what happened to this bill?" in seconds.', d: { t: 20, s: 15, m: 0, p: -5 } }],
      why: 'Voiding keeps every original value, requires a reason, and writes an audit snapshot in the same transaction. A trigger forbids real deletes.', dev: '<code>BEFORE DELETE</code> triggers + append-only <code>financial_audit_events</code>.' },
    { q: 'On a slow phone, Asha taps Save twice. How do we stop two bills?', files: 'modules/idempotency/idempotency.ts',
      o: [{ t: 'Grey out the button after the first tap', s: 'Easy.', k: 'risky', h: 'Month 6: the twin bills', l: 'It stops quick double taps. But when the response is lost and Asha retries, two identical ₹5,000 bills appear anyway, and the month\'s spending is overstated.', d: { t: -15, s: 0, m: 0, p: 5 } },
        { t: 'Give every form a ticket number the server remembers', s: 'A repeated ticket gets the first answer back.', k: 'real', h: 'Month 6: nobody noticed', l: 'Retries, double taps and flaky networks all produce exactly one bill. It cost an extra table and a clean-up rule.', d: { t: 20, s: 0, m: 0, p: -5 } },
        { t: 'Nothing. People should be careful.', s: 'Less code.', k: 'risky', h: 'Month 6: "who entered this twice?"', l: 'Duplicates show up every week. Staff spend Fridays hunting them down.', d: { t: -25, s: 0, m: 0, p: 5 } }],
      why: 'Each "Add" form sends a random <code>Idempotency-Key</code>; the server stores it with the result and replays it on a repeat.', dev: '<code>runIdempotent()</code>: (user, operation, key) row with a hash of the normalised input, in the same transaction.' },
    { q: 'The owner and Asha edit the same bill at the same time. What should happen?', files: 'every *.service.ts update path',
      o: [{ t: 'Last save wins', s: 'Simple.', k: 'risky', h: 'Month 6: the vanishing fix', l: 'Asha corrected an amount to ₹4,200. Two minutes later the owner saved an older screen and silently put ₹5,000 back. Nobody noticed for a week.', d: { t: -20, s: 0, m: 0, p: 5 } },
        { t: 'A version number on every record', s: 'A stale save is refused with a clear message.', k: 'real', h: 'Month 6: "Asha changed this while you were editing"', l: 'The second person is told, keeps what they typed, and reloads. No silent overwrites.', d: { t: 20, s: 0, m: 0, p: -3 } },
        { t: 'Lock the bill while someone edits it', s: 'Only one editor at a time.', k: 'ok', h: 'Month 6: the stuck lock', l: 'No lost edits. But a phone that died mid-edit left a lock behind, and the owner couldn\'t open the bill until someone cleared it.', d: { t: 10, s: 0, m: 0, p: -10 } }],
      why: 'Optimistic locking: the form sends the <code>version</code> it opened; a mismatch gives <b>409 VERSION_CONFLICT</b> and nothing is written.', dev: 'Row locked <code>FOR UPDATE</code>, compare-and-bump the <code>version</code>.' },
    { q: 'Asha adds a bill. How should it appear on the owner\'s phone?', files: 'modules/sync/, web/src/features/sync/',
      o: [{ t: 'Keep a live connection open (WebSockets)', s: 'Instant.', k: 'ok', h: 'Month 6: fast, but fiddly', l: 'Updates are instant. But connections through the proxy and the free hosting plan drop often, reconnect logic grows, and more than one server would need a message broker.', d: { t: 0, s: 0, m: -5, p: -10 } },
        { t: 'Ask "anything new?" every 10 seconds', s: 'Peek through the window.', k: 'real', h: 'Month 6: boring and reliable', l: 'Bills appear within about 10 seconds with a small toast. It works through any proxy and with any number of servers, and costs one tiny query per phone.', d: { t: 10, s: 0, m: 0, p: -3 } },
        { t: 'Only when someone presses refresh', s: 'Zero effort.', k: 'ok', h: 'Month 6: stale screens', l: 'The owner often looks at old numbers and phones Asha to ask. Simple, but people stop trusting the screen.', d: { t: -10, s: 0, m: 0, p: 5 } }],
      why: 'A cheap <code>GET /sync/changes?after=cursor</code> poll that returns only ids, never amounts.', dev: 'Polls every 10 s while visible; pauses when hidden or idle; backs off to 60 s when the server is unreachable.' },
    { q: 'Where should the app and the server live?', files: 'web/vercel.json',
      o: [{ t: 'Each on its own separate address', s: 'No tricks.', k: 'risky', h: 'Month 1: iPhones keep logging out', l: 'Safari blocks login cookies sent between different sites, so iPhone users can never stay signed in. The team spends a week on workarounds.', d: { t: -10, s: -10, m: 0, p: -10 } },
        { t: 'One address; the front door forwards /api to the server', s: 'The phone sees a single website.', k: 'real', h: 'Month 6: just works', l: 'Cookies are first-party, logins work on every phone, and the cross-site protections stay strict. Each call takes one extra hop.', d: { t: 5, s: 10, m: 5, p: 0 } },
        { t: 'Buy a domain with app. and api. names', s: 'The tidy long-term answer.', k: 'ok', h: 'Month 6: great, but costly now', l: 'It works well and removes the extra hop. But it costs money before the shop is ready to spend it.', d: { t: 0, s: 10, m: -15, p: -5 } }],
      why: 'Vercel rewrites <code>/api/:path*</code> to Render, so the session cookie is first-party (<code>SameSite=Lax</code>). A domain is planned for later.', dev: '<code>web/vercel.json</code> rewrite + <code>TRUST_PROXY=2</code> in <code>render.yaml</code>.' },
    { q: 'Asha wants to attach photos of paper bills. There is no storage budget yet. What now?', files: 'docs/bill-attachments-postponed.md',
      o: [{ t: 'Save photos on the server\'s disk', s: 'Free and quick.', k: 'risky', h: 'Month 6: the great photo wipe', l: 'The next deploy resets the server\'s disk. Every bill photo ever uploaded is gone, and the shop only finds out when it needs one.', d: { t: -25, s: 0, m: 5, p: 5 } },
        { t: 'Switch photos off for now and say so honestly', s: 'Keep the code, add it back later.', k: 'real', h: 'Month 6: simple and honest', l: 'No lost files and no bill. The app plainly says photos are switched off, and the code and tables are ready for when storage exists.', d: { t: 10, s: 5, m: 15, p: -5 } },
        { t: 'Pay for cloud storage right now', s: 'A proper solution today.', k: 'ok', h: 'Month 6: works, with a bill', l: 'Photos are safe. It also needs a domain and a monthly bill the shop wasn\'t ready for yet.', d: { t: 5, s: 10, m: -20, p: -10 } }],
      why: 'Attachments were built, then <b>paused</b> (2026-11-10) until the shop can pay for permanent storage. Nothing was thrown away.', dev: '<code>DOCUMENT_STORAGE_DRIVER=disabled</code> ⇒ <code>503 BILL_ATTACHMENTS_DISABLED</code>.' },
  ];
  const METERS = [['t', 'Trust', 'Are the numbers right?'], ['s', 'Safety', 'Hard to cheat or lose data?'], ['m', 'Savings', 'Money kept in the bank'], ['p', 'Speed', 'How easy to build and run']];

  function play(root, api) {
    const s = { i: 0, v: { t: 50, s: 50, m: 50, p: 50 }, picks: [], delta: null };
    const clamp = (x) => Math.max(0, Math.min(100, x));
    const meters = () => `<div class="ar-meters">${METERS.map(([k, n, h]) => { const dl = s.delta && s.delta[k]; return `<div class="ar-m ${k}" title="${h}"><div class="l"><span>${n}</span><span><b>${s.v[k]}</b> ${dl ? `<span class="ar-dl ${dl > 0 ? 'up' : 'dn'}">${dl > 0 ? '+' : ''}${dl}</span>` : ''}</span></div><div class="ar-bar"><i style="width:${s.v[k]}%"></i></div></div>`; }).join('')}</div>`;
    function ask() {
      const d = D[s.i]; s.delta = null;
      root.innerHTML = `${meters()}<div class="card pad ar-q"><p class="eyebrow">Decision ${s.i + 1} of ${D.length}</p><h2>${esc(d.q)}</h2><div class="ar-opts">${d.o.map((o, j) => `<button type="button" class="ar-opt" data-o="${j}"><b>${esc(o.t)}</b><span>${esc(o.s)}</span></button>`).join('')}</div><p class="hint">Pick one. You will see what happens six months later.</p></div>`;
    }
    root.addEventListener('click', (e) => {
      const ob = e.target.closest('[data-o]');
      if (ob && !s.busy) { s.busy = true; pick(Number(ob.dataset.o)); return; }
      if (e.target.closest('#ar-next')) { s.i++; s.busy = false; s.i < D.length ? ask() : end(); $('#stage-body').scrollTop = 0; }
    });
    function pick(j) {
      const d = D[s.i], o = d.o[j]; s.picks.push({ d, o });
      $opts(j);
      const show = () => {
        s.delta = o.d; Object.keys(o.d).forEach((k) => (s.v[k] = clamp(s.v[k] + o.d[k])));
        const real = d.o.find((x) => x.k === 'real'), same = o.k === 'real';
        const tag = same ? '<span class="pill ok">Same choice as Shop-Books</span>' : o.k === 'ok' ? '<span class="pill wait">A fair alternative</span>' : '<span class="pill stop">A risky choice</span>';
        root.innerHTML = `${meters()}<div class="card pad ar-news pop-in"><p class="eyebrow">Six months later…</p><h2 class="ar-head">${esc(o.h)}</h2><p>${o.l}</p><p class="ar-tag">${tag}</p></div>
          ${LQ.insight(same ? `<b>You and Shop-Books agree.</b> ${d.why}` : `<b>Shop-Books chose: ${esc(real.t)}.</b> ${d.why}`, `${d.dev}<br>Where to look: <code>${esc(d.files)}</code>`, same ? '' : o.k === 'ok' ? 'warn' : 'bad')}
          <div><button type="button" class="btn primary big" id="ar-next">${s.i < D.length - 1 ? 'Next decision' : 'See the final report'}</button></div>`;
        LQ.sfx(o.k === 'risky' ? 'bad' : 'ok');
      };
      if (LQ.reduce) { show(); return; }
      let m = 0; root.innerHTML = `${meters()}<div class="card ar-time" aria-live="polite"><p class="eyebrow">You chose: ${esc(o.t)}</p><div class="m"><span id="ar-m">0</span> <small>months later…</small></div></div>`;
      const t = api.every(() => { m++; const el = $('#ar-m'); if (el) el.textContent = m; LQ.sfx('step'); if (m >= 6) clearInterval(t); }, 150);
      api.later(show, 150 * 6 + 200);
    }
    function $opts(j) { LQ.$$('.ar-opt', root).forEach((b, k) => { b.disabled = true; if (k === j) b.classList.add('picked'); }); }
    function end() {
      const risky = s.picks.filter((p) => p.o.k === 'risky').length, same = s.picks.filter((p) => p.o.k === 'real').length;
      const stars = risky === 0 ? 3 : risky <= 2 ? 2 : 1;
      const mk = { real: ['ok', 'Same as Shop-Books'], ok: ['wait', 'Fair alternative'], risky: ['stop', 'Risky'] };
      root.innerHTML = `${meters()}<div class="card pad ar-sum"><p class="eyebrow">Your architecture report</p><p><b>${same} of ${D.length}</b> of your choices matched Shop-Books. ${risky ? `<b>${risky}</b> ${risky === 1 ? 'was' : 'were'} risky.` : 'None were risky.'} Remember: a "fair alternative" can be right for another shop. Shop-Books picked what suits <em>one small shop on a tight budget</em>.</p>
        ${s.picks.map((p) => `<div class="r"><span>${LQ.icon(p.o.k === 'risky' ? 'x' : 'check', 16)}</span><span>${esc(p.d.q)}<br><span class="hint">${esc(p.o.t)}</span></span><span class="pill ${mk[p.o.k][0]}">${mk[p.o.k][1]}</span></div>`).join('')}</div>
        <div><button type="button" class="btn primary big" id="ar-done">Finish the mission</button></div>`;
      LQ.$('#ar-done', root).addEventListener('click', () => api.finish(stars, { headline: 'The owner signs off your design!', recap: ['Every design choice has a <b>"six months later"</b>: the cheap shortcut usually costs more later.', 'The right answer depends on the shop: Shop-Books picks <b>reliable, free and simple</b>.', 'Money, history and concurrency are where shortcuts hurt most.'] }));
    }
    ask();
  }

  LQ.register({
    id: 'office', title: "You're the architect", icon: 'users',
    open(root, api) {
      api.brief({ goal: 'You are the architect of Shop-Books. At eight turning points you choose how to build it. Then the game jumps six months ahead and shows what your choice did to the shop.', how: ['Read the situation and pick one option.', 'Watch the four meters (Trust, Safety, Savings, Speed) change, and read what happened six months later.', 'At the end, compare your choices with what Shop-Books really chose.'], tip: 'No choice is perfect. Some are risky, some are fair for another shop. Think about one small shop with a tight budget.' }, () => play(root, api));
    },
  });
})();
