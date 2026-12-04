/* Game 5: Bug detective. Inspect the evidence, name the culprit, pick the fix. */
(function () {
  'use strict';
  const { $, $$, esc } = LQ;
  LQ.css(`
  .dt-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
  .dt-dots { display: flex; gap: 5px; } .dt-dots i { width: 26px; height: 8px; border-radius: 5px; background: var(--surface-3); } .dt-dots i.clean { background: var(--jade); } .dt-dots i.dirty { background: var(--amber); } .dt-dots i.cur { background: var(--gold); }
  .dt-file { display: grid; gap: 10px; } .dt-file h2 { font-family: var(--font-game); font-size: 27px; font-weight: 800; line-height: 1.1; }
  .dt-story { font-size: 16.5px; }
  .dt-ev { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px; }
  .dt-evb { text-align: left; border: 2px dashed var(--line-strong); background: var(--surface-2); border-radius: 12px; padding: 10px 12px; display: grid; gap: 3px; min-height: 70px; transition: border-color 0.15s; }
  .dt-evb:hover { border-color: var(--jade); } .dt-evb .ic { color: var(--jade-ink); } .dt-evb b { font-size: 13.5px; } .dt-evb .out { font-size: 13.5px; line-height: 1.4; }
  .dt-evb.open { border-style: solid; border-color: var(--jade); background: var(--surface); animation: rise 0.3s var(--ease); cursor: default; } .dt-evb .out code, .dt-evb .out .mono { white-space: pre-wrap; }
  .dt-opts { display: grid; gap: 7px; }
  .dt-opt { text-align: left; border: 2px solid var(--line-strong); background: var(--surface); border-radius: 12px; padding: 10px 14px; font-size: 14.5px; font-weight: 550; transition: border-color 0.15s, background 0.2s; }
  .dt-opt:hover:not(:disabled) { border-color: var(--jade); } .dt-opt.right { border-color: var(--jade); background: var(--jade-soft); color: var(--jade-ink); } .dt-opt.wrong { border-color: var(--red); background: var(--red-soft); color: var(--red); }
  .dt-opt:disabled { cursor: default; }
  .dt-step { font-family: var(--font-game); font-weight: 800; font-size: 18px; }
  `);

  const CASES = [
    { title: 'The penny that vanished', story: 'Asha adds two prices, ₹10.10 and ₹20.20. The screen says the total is <b>₹30.299999999999997</b>. The owner is not amused.',
      ev: [['phone', 'Look at the screen', 'The total reads <span class="mono">30.299999999999997</span>. Another report says <span class="mono">30.30</span>.'], ['code', 'Read the code', 'The total is worked out with <span class="mono">a + b</span> on plain computer numbers.'], ['users', 'Ask Asha', '"I typed exactly 10.10 and 20.20. Nothing else, I promise."']],
      culprit: ['Computers store decimals in binary, so 0.1 and 0.2 are never exact', 'Asha mistyped a number', 'The network was slow', 'The phone had the wrong date'],
      fix: ['Count money exactly: whole paise, or exact decimals in the database', 'Round the number on screen to two decimals', 'Ask Asha to type slower'],
      fixWhy: 'Rounding the screen only hides the symptom. Inside, "paid = bill" checks still fail at random. The cure is exact arithmetic.',
      plain: 'Case closed! Binary can\'t hold 0.1 exactly, just like 1/3 can\'t be written exactly as 0.333… The fix is to count money exactly, so Shop-Books sends money as text like "30.30", stores it as <code>NUMERIC(14,2)</code>, and compares whole paise.', dev: '<code>server/src/utils/money.ts</code>: <code>moneySchema</code>, <code>toPaise()</code> (BigInt). JS numbers are rejected as money.' },
    { title: 'The twin bills', story: 'The books show <b>two identical ₹5,000 bills</b>, three seconds apart. Asha swears she only meant to add one.',
      ev: [['clock', 'Check the server log', '<span class="mono">10:02:11 POST /expenses 201\n10:02:14 POST /expenses 201\n(same body both times)</span>'], ['phone', 'Check Asha\'s phone', 'Slow network. The Save button just spun, so she <b>tapped it again</b>.'], ['cloud', 'Check the first answer', 'The server saved the first bill, but its reply <b>never reached the phone</b>.']],
      culprit: ['A retry created a second bill, because the server couldn\'t tell a retry from a new bill', 'The database copied the row by itself', 'Asha typed the bill twice on purpose', 'The server clock was wrong'],
      fix: ['Give every form a ticket number; a repeated ticket returns the first answer', 'Grey out the Save button after one tap', 'Tell staff to hunt for duplicates on Fridays'],
      fixWhy: 'Greying the button stops fast double taps, but not a retry after a lost reply. The server itself needs to recognise a repeat.',
      plain: 'Caught! The first reply got lost, so the phone sent the same request again. With a <b>ticket number</b> (idempotency key) the server says "I already did that one" and sends back the first answer.', dev: '<code>server/src/modules/idempotency/idempotency.ts</code>: <code>runIdempotent()</code>. Same key + same body ⇒ replay (<code>Idempotent-Replayed: true</code>); same key + different body ⇒ <code>409 IDEMPOTENCY_KEY_REUSED</code>.' },
    { title: 'Asha\'s vanishing fix', story: 'At 10:05 Asha corrected a bill from ₹5,000 to <b>₹4,200</b>. By 10:10 it says ₹5,000 again, and nobody knows why.',
      ev: [['users', 'Ask the owner', '"I opened that bill at 10:00 to look at it, and pressed Save at 10:07 to add a note."'], ['clock', 'Check the server log', '<span class="mono">10:05 PATCH /expenses/7 200\n10:07 PATCH /expenses/7 200</span>\nBoth saves were accepted.'], ['book', 'Check the bill', 'The bill has no version number. The server just overwrites whatever is there.']],
      culprit: ['The later save overwrote the earlier one with an older copy (last save wins)', 'A cache is showing old data', 'Asha\'s phone clock is wrong', 'Somebody hacked the account'],
      fix: ['Add a version number; refuse a save made from an old version', 'Make people phone each other before editing', 'Hide the Edit button for managers'],
      fixWhy: 'Phoning each other doesn\'t scale, and hiding Edit removes a feature. The system itself should notice a stale save.',
      plain: 'Got it! The owner\'s screen was a copy from 10:00. When he saved at 10:07 it silently replaced Asha\'s newer fix. With a <b>version number</b>, the second save is refused with "someone changed this while you were editing".', dev: 'Optimistic locking: forms send the <code>version</code> they opened. A mismatch ⇒ <b>409 VERSION_CONFLICT</b>, nothing written. Rows are locked <code>FOR UPDATE</code> while comparing.' },
    { title: 'The stale dashboard', story: 'Asha records a <b>₹2,000 expense</b>. The owner\'s dashboard still shows the old total, even after a minute of staring at it. <em>(This is a real bug found during Shop-Books\' safety review.)</em>',
      ev: [['clock', 'Look at the app\'s memory', 'The dashboard keeps its answers for <b>30 seconds</b> so it loads fast.'], ['code', 'Read the save code', 'After saving an expense, <b>nothing told the dashboard</b> its numbers were out of date.'], ['refresh', 'Wait and refresh', 'After 30 seconds the dashboard shows the right total.']],
      culprit: ['Remembered (cached) numbers were never marked out of date after the change', 'The database lost the expense', 'The time zone is wrong', 'The expense was voided'],
      fix: ['After every save, mark all report data as out of date so it reloads', 'Turn off remembering numbers everywhere', 'Tell people to wait 30 seconds'],
      fixWhy: 'Turning the memory off makes every screen slow, and asking people to wait is not a fix.',
      plain: 'Solved! The dashboard remembered an old answer. Now every save tells the app "the reports are out of date", so they reload when needed. That one change fixed the whole class of bug.', dev: '<code>web/src/app/query-client.ts</code>: every mutation now invalidates the <code>[\'reports\']</code> query root (Stage 6 fix).' },
    { title: 'The e-mail to a ghost', story: 'The monthly report went to <b>Meena</b>, who left the team and was removed from the recipient list the day before. <em>(Another real Stage 6 bug.)</em>',
      ev: [['clock', 'Check the timeline', '<span class="mono">6:00 am  monthly job created\n8:00 am  Meena removed\n9:00 am  delivery sent</span>'], ['db', 'Check the delivery row', 'Each delivery stores the address <b>when the month\'s job is created</b>.'], ['users', 'Check the recipient list', 'Meena is marked removed there. The queued delivery never looked.']],
      culprit: ['A queued delivery kept the old address and nobody re-checked it before sending', 'The e-mail service is faulty', 'Meena signed up again', 'A spam filter forwarded it'],
      fix: ['Re-check the recipient right before sending; if removed, fail the delivery', 'Delete all queued e-mails every night', 'Only send reports early in the morning'],
      fixWhy: 'Nightly deletion would also drop good deliveries, and timing doesn\'t stop a removed person receiving private figures.',
      plain: 'Found it! The delivery was queued while Meena was still on the list. Now the scheduler <b>re-checks</b> just before sending; a removed recipient gets nothing, and the owner is told why.', dev: '<code>modules/monthlyReports/scheduler.ts</code>: delivery marked <code>failed</code> ("recipient was removed or their address changed"); manual retry refused with <code>409 RECIPIENT_REMOVED</code>.' },
    { title: 'The balance that lies', story: 'Sharma\'s page says the shop owes <b>₹3,000</b>. But when you add up the ledger rows, they make <b>₹1,500</b>. Which one is right?',
      ev: [['db', 'Look at the balance', 'It is a <b>stored number</b>, updated by code every time a bill or payment is saved.'], ['code', 'Read the "void a bill" code', 'It cancels the bill but <b>never updates the stored number</b>.'], ['book', 'Check the ledger rows', 'The source rows are all correct. Only the summary is wrong.']],
      culprit: ['A stored balance fell out of sync with the entries behind it', 'The ledger has a rounding error', 'Sharma changed his bill', 'The browser is showing an old page'],
      fix: ['Calculate the balance from the entries every time (a database view)', 'Add a nightly job that corrects balances', 'Update the stored balance in even more places'],
      fixWhy: 'A nightly fix leaves the numbers wrong all day, and more update spots means more places to forget one.',
      plain: 'Case closed! Anything you store and update by hand can drift from the truth. Shop-Books never stores balances: the supplier page, ledger, dashboard, exports and e-mails all <b>add up the same entries</b>.', dev: 'Migrations 0006 and 0007: views <code>supplier_balances</code> and <code>customer_balances</code>. A randomised reconciliation test replays thousands of operations to prove they always match.' },
  ];

  function play(root, api) {
    const s = { i: 0, clean: [], clues: new Set(), step: 'culprit', wrongC: 0, wrongF: 0, order: null };
    const shuffle = LQ.shuffle;
    function setup() { const c = CASES[s.i]; s.clues = new Set(); s.step = 'culprit'; s.wrongC = 0; s.wrongF = 0; s.order = { c: shuffle(c.culprit.map((t, i) => [t, i])), f: shuffle(c.fix.map((t, i) => [t, i])) }; s.picked = {}; }
    function paint() {
      const c = CASES[s.i];
      root.innerHTML = `
      <div class="dt-top"><p class="eyebrow">Case ${s.i + 1} of ${CASES.length}</p><div class="dt-dots" aria-hidden="true">${CASES.map((_, i) => `<i class="${i < s.i ? (s.clean[i] ? 'clean' : 'dirty') : i === s.i ? 'cur' : ''}"></i>`).join('')}</div></div>
      <div class="card pad dt-file"><h2>${esc(c.title)}</h2><p class="dt-story">${c.story}</p>
        <p class="hint">Tap the evidence to inspect it.</p>
        <div class="dt-ev">${c.ev.map(([ic, t, out], i) => `<button type="button" class="dt-evb ${s.clues.has(i) ? 'open' : ''}" data-ev="${i}" ${s.clues.has(i) ? 'aria-expanded="true"' : ''}>${LQ.icon(ic, 18)}<b>${esc(t)}</b>${s.clues.has(i) ? `<span class="out">${out}</span>` : ''}</button>`).join('')}</div></div>
      <div class="card pad dt-file"><p class="dt-step">1. What is the culprit?</p><div class="dt-opts">${s.order.c.map(([t, i]) => `<button type="button" class="dt-opt ${s.picked['c' + i] || ''}" data-c="${i}" ${s.step !== 'culprit' ? 'disabled' : ''}>${esc(t)}</button>`).join('')}</div></div>
      ${s.step !== 'culprit' ? `<div class="card pad dt-file pop-in"><p class="dt-step">2. How do we fix it?</p><div class="dt-opts">${s.order.f.map(([t, i]) => `<button type="button" class="dt-opt ${s.picked['f' + i] || ''}" data-f="${i}" ${s.step !== 'fix' ? 'disabled' : ''}>${esc(t)}</button>`).join('')}</div></div>` : ''}
      <div id="dt-feed">${s.feed || ''}</div>`;
      s.feed = '';
    }
    root.addEventListener('click', (e) => {
      const ev = e.target.closest('[data-ev]');
      if (ev) { s.clues.add(Number(ev.dataset.ev)); LQ.sfx('pop'); const f = $('#dt-feed'); const keep = f ? f.innerHTML : ''; s.feed = keep; paint(); return; }
      const cb = e.target.closest('[data-c]');
      if (cb && s.step === 'culprit') {
        const i = Number(cb.dataset.c);
        if (i === 0) { s.picked['c0'] = 'right'; s.step = 'fix'; LQ.sfx('ok'); s.feed = LQ.insight('<b>That\'s the culprit.</b> Now, how do we fix it for good?', '', ''); }
        else { s.picked['c' + i] = 'wrong'; s.wrongC++; LQ.sfx('bad'); s.feed = LQ.insight('Not quite. That doesn\'t explain the evidence. ' + (s.clues.size ? 'Look at the clues again.' : 'Try inspecting the evidence first.'), '', 'bad'); }
        paint(); return;
      }
      const fb = e.target.closest('[data-f]');
      if (fb && s.step === 'fix') {
        const i = Number(fb.dataset.f), c = CASES[s.i];
        if (i === 0) { s.picked['f0'] = 'right'; s.step = 'done'; s.clean[s.i] = !s.wrongC && !s.wrongF; LQ.sfx('ok'); s.feed = LQ.insight('<b>Case closed!</b> ' + c.plain, c.dev, '') + `<div><button type="button" class="btn primary big" id="dt-next">${s.i < CASES.length - 1 ? 'Next case' : 'Close the files'}</button></div>`; if (s.clean[s.i]) LQ.confetti(25); }
        else { s.picked['f' + i] = 'wrong'; s.wrongF++; LQ.sfx('bad'); s.feed = LQ.insight('<b>Not that one.</b> ' + c.fixWhy, '', 'bad'); }
        paint(); return;
      }
      if (e.target.closest('#dt-next')) { s.i++; if (s.i < CASES.length) { setup(); paint(); $('#stage-body').scrollTop = 0; } else { const n = s.clean.filter(Boolean).length; api.finish(n >= 5 ? 3 : n >= 3 ? 2 : 1, { headline: `${n} of ${CASES.length} cases solved first time!`, recap: ['<b>Floating decimals</b> make money drift, so count money exactly.', '<b>Retries, stale saves and stale screens</b> are the everyday bugs of any shared app.', 'A number you <b>store and update by hand</b> will eventually lie. Calculate it instead.'] }); } }
    });
    setup(); paint();
  }

  LQ.register({
    id: 'detective', title: 'Bug detective', icon: 'search',
    open(root, api) {
      api.brief({ goal: 'Six things have gone wrong in the shop. Each case file has evidence to inspect. Find the culprit, then choose the right fix. Two of the cases are real bugs found while building Shop-Books.', how: ['Tap the evidence cards to read the clues.', 'Pick what you think is the culprit.', 'Then choose the fix that cures the cause, not just the symptom.'], tip: 'Solve a case without a wrong guess to mark it clean. Five clean cases earn all three stars.' }, () => play(root, api));
    },
  });
})();
