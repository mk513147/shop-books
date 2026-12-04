/* Game 1: Run the shop counter. Record real shop events; the app's real rules accept or refuse each move. */
(function () {
  'use strict';
  const { $, $$, esc } = LQ, R = LQ.rupee;
  LQ.css(`
  .ct-top { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 12px; align-items: stretch; }
  .ct-mission { display: grid; gap: 8px; align-content: start; }
  .ct-mission .story { font-size: 16.5px; }
  .ct-prog { display: flex; gap: 4px; }
  .ct-prog i { flex: 1; height: 7px; border-radius: 4px; background: var(--surface-3); } .ct-prog i.done { background: var(--jade); } .ct-prog i.cur { background: var(--gold); }
  .ct-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .ct-tile { position: relative; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 9px 12px 9px 15px; min-width: 0; overflow: hidden; }
  .ct-tile::before { content: ""; position: absolute; left: 0; top: 9px; bottom: 9px; width: 3px; border-radius: 0 3px 3px 0; background: var(--tone); }
  .ct-tile .l { font-size: 12px; color: var(--muted); font-weight: 600; } .ct-tile .v { font-family: var(--font-game); font-size: 23px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.25; transition: color 0.3s; }
  .ct-tile.bump .v { animation: rise 0.4s var(--ease); color: var(--jade-ink); } .ct-tile .s { font-size: 11.5px; color: var(--muted); }
  .ct-grid { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 12px; align-items: start; }
  .ct-t td:nth-child(1) { white-space: nowrap; } .ct-t td:nth-child(2) { min-width: 190px; } .ct-t { min-width: 720px; }
  .ct-form { display: grid; gap: 10px; }
  .ct-form .chips .chip { padding: 4px 11px; font-size: 13px; }
  .ct-form label { display: grid; gap: 3px; font-size: 12.5px; font-weight: 650; color: var(--muted); }
  .ct-form input, .ct-form select { width: 100%; }
  .ct-ledger { overflow-x: auto; }
  table.ct-t { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 560px; }
  .ct-t th { text-align: left; font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); font-weight: 650; padding: 8px 10px; background: var(--surface-2); border-bottom: 1px solid var(--line); }
  .ct-t td { padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; } .ct-t tr:last-child td { border-bottom: 0; }
  .ct-t .n { text-align: right; font-family: var(--font-mono); font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .ct-t .up { color: var(--amber); } .ct-t .dn { color: var(--jade-ink); } .ct-t .ad { color: var(--blue); } .ct-t .z { color: var(--line-strong); }
  .ct-t tr.void td:not(.ac) { text-decoration: line-through; color: var(--muted); }
  .ct-t tr.fresh td { animation: flash 1.2s var(--ease); } @keyframes flash { from { background: var(--jade-soft); } }
  .ct-t .who { font-size: 12px; color: var(--muted); } .ct-t .ac { white-space: nowrap; text-align: right; }
  .ct-vf { display: inline-flex; gap: 5px; align-items: center; flex-wrap: wrap; justify-content: flex-end; } .ct-vf select { font-size: 12.5px; padding: 3px 6px; }
  @media (max-width: 760px) { .ct-top, .ct-grid { grid-template-columns: minmax(0, 1fr); } }
  `);

  const PEOPLE = [{ n: 'Sharma Stationers', t: 's' }, { n: 'Gupta Traders', t: 's' }, { n: 'Riya', t: 'c' }, { n: 'Aman', t: 'c' }];
  const typeOf = (n) => { const p = PEOPLE.find((x) => x.n === n); return p ? p.t : ''; };
  const KINDS = [['expense', 'Expense'], ['suppay', 'Pay a supplier'], ['due', 'Customer owes'], ['duepay', 'Customer pays'], ['adv', 'Advance'], ['refund', 'Refund']];
  const KIND_HELP = { expense: 'A bill or cost. Pick a supplier if one sent it. "Paid now" is what you hand over today.', suppay: 'Money you pay a supplier later, for a bill you already recorded.', due: 'A customer takes things now and will pay later. No money moves today.', duepay: 'A customer pays back some of what they owe.', adv: 'A customer pays money before getting anything.', refund: 'You give a customer their advance back.' };
  const parse = (s) => { s = String(s || '').trim().replace(/^₹/, '').replace(/,/g, ''); if (s === '') return 0; if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null; const [w, f = ''] = s.split('.'); return Number(w) * 100 + Number((f + '00').slice(0, 2)); };

  function bal(es) {
    const o = { spent: 0, sup: {}, due: {}, adv: {} };
    es.forEach((e) => {
      if (e.voided) return; const a = e.amount, p = e.person;
      if (e.kind === 'expense') { o.spent += a; if (p) o.sup[p] = (o.sup[p] || 0) + a - e.paid; }
      else if (e.kind === 'suppay') o.sup[p] = (o.sup[p] || 0) - a;
      else if (e.kind === 'due') o.due[p] = (o.due[p] || 0) + a;
      else if (e.kind === 'duepay') o.due[p] = (o.due[p] || 0) - a;
      else if (e.kind === 'adv') o.adv[p] = (o.adv[p] || 0) + a;
      else if (e.kind === 'refund') o.adv[p] = (o.adv[p] || 0) - a;
    });
    return o;
  }
  const sum = (m) => Object.keys(m).reduce((a, k) => a + m[k], 0);
  const brokenBy = (b) => ['sup', 'due', 'adv'].some((k) => Object.keys(b[k]).some((p) => b[k][p] < 0));

  /* The shop's real rules, in miniature. Returns null if the move is allowed, else why it is refused. */
  function refuse(kind, person, amount, paid, es) {
    const b = bal(es), t = typeOf(person);
    if (amount === null || amount <= 0) return { plain: 'Type an amount above zero, like 1250 or 1250.50. Money has at most two decimal places (paise).', dev: 'Zod <code>moneySchema</code>: <code>^(0|[1-9]\\d{0,11})(\\.\\d{1,2})?$</code>. JS numbers are never accepted as money.' };
    if (kind === 'expense') {
      if (person && t !== 's') return { plain: `${esc(person)} is a customer. A bill comes from a supplier (or from nobody, like the electricity board).`, dev: 'Expenses reference <code>suppliers</code> only; customers are a separate table.' };
      if (paid === null || paid > amount) return { plain: `You can't pay more than the bill. The bill is ${R(amount)}.`, dev: 'CHECK <code>0 &lt;= amount_paid &lt;= amount</code> in <code>expenses</code> (migration 0003).' };
      if (!person && paid !== amount) return { plain: 'A bill with no supplier has to be paid in full. If nobody sent the bill, there is nobody to owe the money to. Only supplier bills can stay unpaid.', dev: '400 on <code>payments</code>: an expense without a supplier must be paid in full (compared in integer paise). Rule in <code>expenses.service.ts</code>, DB-backed by migration 0010.' };
    } else if (kind === 'suppay') {
      if (t !== 's') return { plain: 'Supplier payments go to a supplier. Pick Sharma Stationers or Gupta Traders.', dev: 'Payments reference <code>suppliers</code>; <code>supplierId</code> must exist.' };
      const owed = b.sup[person] || 0;
      if (owed <= 0) return { plain: `The shop doesn't owe ${esc(person)} anything yet. Record their bill first (as an Expense), then pay it.`, dev: '400 on <code>supplierId</code>: payments only for a supplier with <code>payable &gt; 0</code> (view <code>supplier_balances</code>).' };
      if (amount > owed) return { plain: `The shop only owes ${esc(person)} ${R(owed)}. You can't pay ${R(amount)}. Shop-Books refuses it twice: once in the server, and again inside the database.`, dev: 'Allocation ≤ bill payable, enforced under row locks <code>FOR UPDATE</code> and again by DB triggers (migration 0006).' };
    } else {
      if (t !== 'c') return { plain: `${esc(person || 'Nobody')} isn't a customer. Pick Riya or Aman.`, dev: 'Customer entries reference <code>customers</code>.' };
      if (kind === 'duepay') { const d = b.due[person] || 0; if (d <= 0) return { plain: `${esc(person)} doesn't owe anything. Record what they owe first.`, dev: '409: a due payment must reference an open due of the same customer.' }; if (amount > d) return { plain: `${esc(person)} only owes ${R(d)}, so ${R(amount)} is too much.`, dev: 'Due payment ≤ the due\'s remaining amount; customer row locked <code>FOR UPDATE</code>, then re-checked by a deferred trigger at commit.' }; }
      if (kind === 'refund') { const a = b.adv[person] || 0; if (a <= 0) return { plain: `The shop holds no advance for ${esc(person)}, so there is nothing to give back.`, dev: 'Refund ≤ available advance (active advances − active refunds).' }; if (amount > a) return { plain: `The shop only holds ${R(a)} for ${esc(person)}. You can't refund ${R(amount)}.`, dev: 'Refund ≤ available advance, never taken from dues.' }; }
    }
    return null;
  }

  const MISSIONS = [
    { story: 'Sharma Stationers delivers 100 notebooks. The bill is <b>₹5,000</b>. You hand over <b>₹2,000</b> cash now and will pay the rest later. Record the bill.', hint: { kind: 'expense', person: 'Sharma Stationers', amt: '5000', paid: '2000' },
      ok: (es) => es.some((e) => !e.voided && e.kind === 'expense' && e.person === 'Sharma Stationers' && e.amount === 500000 && e.paid === 200000),
      plain: 'Saved! The shop spent ₹5,000 and paid ₹2,000, so it still owes Sharma ₹3,000. Look: nobody typed the ₹3,000. The app worked it out from the entry.', dev: 'Expense row <code>amount 5000.00</code> + <code>expense_payments [cash 2000.00]</code>. <code>outstanding = amount − amount_paid − allocations</code> is derived by SQL and never stored. See <code>server/src/modules/expenses/expenses.service.ts</code>.' },
    { story: 'The <b>electricity bill</b> is <b>₹1,200</b>, paid by UPI right now. There is no supplier for this one. Record it. (Curious? Try typing 0 in "Paid now" first.)', hint: { kind: 'expense', person: '', amt: '1200', paid: '1200' },
      ok: (es) => es.some((e) => !e.voided && e.kind === 'expense' && !e.person && e.amount === 120000 && e.paid === 120000),
      plain: 'Done. Notice that a bill with no supplier has nobody to owe money to, so Shop-Books insists it is paid in full. Only supplier bills can be left unpaid.', dev: 'Rule from migration 0010: no supplier ⇒ <code>payments = amount</code>. Historic exceptions stay editable but cannot change their amounts.' },
    { story: 'Riya, a regular customer, takes <b>₹800</b> of school supplies and promises to pay later. Write down what she owes. (No money moves today.)', hint: { kind: 'due', person: 'Riya', amt: '800', paid: '' },
      ok: (es) => es.some((e) => !e.voided && e.kind === 'due' && e.person === 'Riya' && e.amount === 80000),
      plain: 'Riya now owes ₹800 in the third box. "Shop spent" did not change, because a due is not spending. It is a promise.', dev: '<code>customer_transactions</code> with <code>txn_type = due</code>, <code>payment_mode NULL</code>. The balance comes from the view <code>customer_balances</code>.' },
    { story: 'Riya comes back and pays <b>₹500</b> of what she owes. Record her payment.', hint: { kind: 'duepay', person: 'Riya', amt: '500', paid: '' },
      ok: (es) => es.some((e) => !e.voided && e.kind === 'duepay' && e.person === 'Riya' && e.amount === 50000),
      plain: 'Riya now owes ₹300. Each payment just joins the list; the balance is added up fresh every time.', dev: '<code>due_payment</code> linked to the due by <code>due_id</code>, written under a <code>FOR UPDATE</code> lock on the customer row so two payments can\'t race.' },
    { story: 'Aman pays <b>₹1,000</b> in advance for a book order that has not arrived. Record it.', hint: { kind: 'adv', person: 'Aman', amt: '1000', paid: '' },
      ok: (es) => es.some((e) => !e.voided && e.kind === 'adv' && e.person === 'Aman' && e.amount === 100000),
      plain: 'The shop is holding ₹1,000 for Aman, in its own blue box. It is not income yet. And look at Riya: she still owes ₹300. Dues and advances are never mixed or cancelled against each other.', dev: 'Two independent balances in <code>customer_balances</code>. An advance never pays a due automatically, and no net figure exists anywhere in the UI, reports, exports or e-mail.' },
    { story: 'Time to pay Sharma <b>₹1,500</b> by bank transfer towards the notebook bill. (Feeling bold? Try paying ₹5,000 first.)', hint: { kind: 'suppay', person: 'Sharma Stationers', amt: '1500', paid: '' },
      ok: (es) => es.some((e) => !e.voided && e.kind === 'suppay' && e.person === 'Sharma Stationers' && e.amount === 150000),
      plain: 'Paid. The shop now owes Sharma ₹1,500. And "Shop spent" didn\'t go up. Paying a bill you already counted is not new spending.', dev: 'A supplier payment is a separate transaction, never an expense. It is allocated to the open bill; <code>supplier_balances</code> recomputes the payable.', inject: null },
    { story: 'Oops! Asha accidentally entered the <b>electricity bill twice</b>. Find the copy and <b>Void</b> it with a reason. (You can also press Erase to see what happens.)', setup: true,
      ok: (es) => { const el = es.filter((e) => e.kind === 'expense' && !e.person && e.amount === 120000); return el.length === 2 && el.filter((e) => e.voided).length === 1; },
      plain: 'Crossed out, not erased! The copy stays in the list, with its reason, and no longer counts. Anyone can see who voided it, and why.', dev: 'Void = status change with <code>reason</code> + the row <code>version</code>. A <code>BEFORE DELETE</code> trigger makes real deletion impossible; the audit event is written in the same transaction (<code>financialAudit.ts</code>).' },
    { story: 'Aman changed his mind and wants his <b>₹1,000 advance</b> back. Give it back.', hint: { kind: 'refund', person: 'Aman', amt: '1000', paid: '' },
      ok: (es) => es.some((e) => !e.voided && e.kind === 'refund' && e.person === 'Aman' && e.amount === 100000),
      plain: 'The advance box is empty again, and Riya\'s ₹300 due was never touched.', dev: '<code>advance_refund</code> ≤ available advance. The real app adds a confirmation step showing the advance before and after.' },
  ];

  function play(root, api) {
    const s = { es: [], id: 1, mi: 0, mistakes: 0, hints: 0, pv: null, clock: 570, fresh: 0, feed: '', form: { kind: 'expense', person: '', amt: '', paid: '' }, prev: null, done: false };
    const clock = () => { s.clock += 6 + Math.floor(Math.random() * 9); const h = Math.floor(s.clock / 60), m = s.clock % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
    const label = (e) => ({ expense: e.person ? `Bill from ${e.person}` : 'Expense (no supplier)', suppay: `Paid ${e.person}`, due: `${e.person} owes`, duepay: `${e.person} paid back`, adv: `Advance from ${e.person}`, refund: `Refund to ${e.person}` }[e.kind]);
    const detail = (e) => e.dup ? 'Entered by Asha (again)' : e.kind === 'expense' ? `${R(e.amount)} · paid ${R(e.paid)} now` : '';
    const add = (e) => { e.id = s.id++; e.time = clock(); s.es.push(e); s.fresh = e.id; };
    function startMission() { const m = MISSIONS[s.mi]; if (m.setup) add({ kind: 'expense', person: '', amount: 120000, paid: 120000, dup: true }); }

    function paint() {
      const b = bal(s.es), m = MISSIONS[s.mi];
      const tiles = [['Shop spent', R(b.spent), 'var(--jade)', 'Total of all bills'], ['Shop owes suppliers', R(sum(b.sup)), 'var(--amber)', Object.keys(b.sup).filter((k) => b.sup[k]).map((k) => `${esc(k.split(' ')[0])} ${R(b.sup[k])}`).join(' · ') || 'nobody'], ['Customers owe the shop', R(sum(b.due)), 'var(--amber)', Object.keys(b.due).filter((k) => b.due[k]).map((k) => `${esc(k)} ${R(b.due[k])}`).join(' · ') || 'nobody'], ['Advances the shop holds', R(sum(b.adv)), 'var(--blue)', Object.keys(b.adv).filter((k) => b.adv[k]).map((k) => `${esc(k)} ${R(b.adv[k])}`).join(' · ') || 'none']];
      const f = s.form, ex = f.kind === 'expense';
      const rows = s.es.slice().reverse().map((e) => {
        const z = { spent: 0, sup: 0, due: 0, adv: 0 };
        if (e.kind === 'expense') { z.spent = e.amount; z.sup = e.person ? e.amount - e.paid : 0; } else if (e.kind === 'suppay') z.sup = -e.amount; else if (e.kind === 'due') z.due = e.amount; else if (e.kind === 'duepay') z.due = -e.amount; else if (e.kind === 'adv') z.adv = e.amount; else z.adv = -e.amount;
        const c = (v, cl) => (v === 0 ? '<td class="n z">·</td>' : `<td class="n ${cl}">${v > 0 ? '+' : '−'}${R(Math.abs(v))}</td>`);
        const act = e.voided ? '<span class="pill stop">Voided</span>' : s.pv === e.id ? `<span class="ct-vf"><select aria-label="Reason" id="ct-reason"><option>Typed the wrong amount</option><option>Entered twice by mistake</option><option>Customer cancelled</option></select><button type="button" class="btn small primary" data-vok="${e.id}">Confirm</button><button type="button" class="btn small ghost" data-vno>Cancel</button></span>` : `<button type="button" class="btn small" data-void="${e.id}">Void</button> <button type="button" class="btn small ghost" data-erase="${e.id}">Erase</button>`;
        return `<tr class="${e.voided ? 'void' : ''}${s.fresh === e.id ? ' fresh' : ''}"><td class="mono">${e.time}</td><td><div>${esc(label(e))}</div><div class="who">${esc(detail(e))}${e.voided ? ' · reason: ' + esc(e.reason) : ''}</div></td>${c(z.spent, '')}${c(z.sup, z.sup > 0 ? 'up' : 'dn')}${c(z.due, z.due > 0 ? 'up' : 'dn')}${c(z.adv, 'ad')}<td class="ac">${act}</td></tr>`;
      }).join('');
      root.innerHTML = `
      <div class="ct-top">
        <div class="card pad ct-mission"><div class="ct-prog" aria-hidden="true">${MISSIONS.map((_, i) => `<i class="${i < s.mi ? 'done' : i === s.mi ? 'cur' : ''}"></i>`).join('')}</div>
          <p class="eyebrow">Event ${s.mi + 1} of ${MISSIONS.length}</p><p class="story">${m.story}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">${m.hint ? '<button type="button" class="btn small" id="ct-hint">Show me how</button>' : ''}<button type="button" class="btn small ghost" id="ct-restart">Restart the day</button></div></div>
        <div class="ct-tiles" aria-live="polite">${tiles.map(([l, v, tone, sub], i) => `<div class="ct-tile ${s.prev && s.prev[i] !== v ? 'bump' : ''}" style="--tone:${tone}"><div class="l">${l}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`).join('')}</div>
      </div>
      <div class="ct-grid">
        <form class="card pad ct-form" id="ct-form" novalidate><p class="eyebrow">Record it</p>
          <div class="chips" role="group" aria-label="Type of entry">${KINDS.map(([k, n]) => `<button type="button" class="chip" data-kind="${k}" aria-pressed="${f.kind === k}">${n}</button>`).join('')}</div>
          <p class="hint">${KIND_HELP[f.kind]}</p>
          <label>Who<select id="ct-person"><option value="">— nobody —</option>${PEOPLE.map((p) => `<option value="${esc(p.n)}" ${f.person === p.n ? 'selected' : ''}>${esc(p.n)} (${p.t === 's' ? 'supplier' : 'customer'})</option>`).join('')}</select></label>
          <label>Amount (₹)<input type="text" id="ct-amt" inputmode="decimal" autocomplete="off" placeholder="e.g. 1250" value="${esc(f.amt)}"></label>
          ${ex ? `<label>Paid now (₹)<input type="text" id="ct-paid" inputmode="decimal" autocomplete="off" placeholder="0 if you'll pay later" value="${esc(f.paid)}"></label>` : ''}
          <button type="submit" class="btn primary big">Save entry</button></form>
        <div class="card ct-ledger"><table class="ct-t"><thead><tr><th>Time</th><th>Entry</th><th class="n">Spent</th><th class="n">Supplier owed</th><th class="n">Customer owes</th><th class="n">Advance held</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="7" class="hint" style="padding:16px">The book is empty. Record the first event above.</td></tr>'}</tbody></table></div>
      </div>
      <div id="ct-feed">${s.feed}</div>`;
      s.prev = tiles.map((t) => t[1]); s.fresh = 0;
    }

    function check() {
      const m = MISSIONS[s.mi];
      if (!m.ok(s.es)) return false;
      LQ.sfx('ok');
      if (s.mi === MISSIONS.length - 1) { s.feed = LQ.insight(m.plain, m.dev, '') + '<div><button type="button" class="btn primary big" id="ct-end">Close the day</button></div>'; s.done = true; return true; }
      s.feed = LQ.insight('<b>Event complete!</b> ' + m.plain, m.dev, '') + '<div><button type="button" class="btn primary" id="ct-next">Next event</button></div>';
      return true;
    }

    root.addEventListener('click', (e) => {
      const t = e.target;
      const kb = t.closest('[data-kind]'); if (kb) { s.form.kind = kb.dataset.kind; if (['due', 'duepay', 'adv', 'refund'].includes(s.form.kind) && typeOf(s.form.person) !== 'c') s.form.person = ''; paint(); return; }
      if (t.closest('#ct-hint')) { s.hints++; const h = MISSIONS[s.mi].hint; s.form = { kind: h.kind, person: h.person, amt: h.amt, paid: h.paid }; s.feed = LQ.insight(`I filled the form for you. Check the numbers, then press <b>Save entry</b>.`, 'Hints used here lower your star rating a little.', 'info'); paint(); return; }
      if (t.closest('#ct-restart')) { api.replay(); return; }
      if (t.closest('#ct-next')) { s.mi++; s.feed = ''; startMission(); paint(); LQ.sfx('pop'); return; }
      if (t.closest('#ct-end')) { const stars = s.mistakes <= 2 && s.hints <= 1 ? 3 : s.mistakes <= 5 && s.hints <= 4 ? 2 : 1; api.finish(stars, { headline: 'The day is done, books balanced!', recap: ['Balances are <b>worked out from the entries</b> every time, never typed in or stored.', 'Shop-Books <b>refuses impossible moves</b>: over-paying a supplier, an unpaid no-supplier bill, an empty refund.', 'Mistakes are <b>voided, never erased</b>, and dues and advances never mix.'] }); return; }
      const v = t.closest('[data-void]'); if (v) { s.pv = Number(v.dataset.void); paint(); const sel = $('#ct-reason'); sel && sel.focus(); return; }
      if (t.closest('[data-vno]')) { s.pv = null; paint(); return; }
      const ok = t.closest('[data-vok]');
      if (ok) {
        const id = Number(ok.dataset.vok), en = s.es.find((x) => x.id === id), reason = $('#ct-reason').value;
        en.voided = true; en.reason = reason; const broke = brokenBy(bal(s.es)); s.pv = null;
        if (broke) {
          en.voided = false; en.reason = ''; s.mistakes++; LQ.sfx('bad');
          const why = en.kind === 'expense' ? ['A payment has already been counted against this bill. Void or reverse that payment first, then the bill.', '409 <code>EXPENSE_HAS_ALLOCATIONS</code>: a bill with active allocations can\'t be voided.'] : en.kind === 'due' ? ['Riya already paid something against this. Reverse her payment first.', '409 <code>DUE_HAS_PAYMENTS</code>.'] : en.kind === 'adv' ? ['This advance was already given back. Reverse the refund first.', '409 <code>ADVANCE_ALREADY_REFUNDED</code>.'] : ['That would push a balance below zero.', 'Reversal refused to keep every balance ≥ 0.'];
          s.feed = LQ.insight('<b>Refused.</b> ' + why[0], why[1], 'bad');
        } else { const isDup = en.dup || (MISSIONS[s.mi].setup && en.kind === 'expense' && !en.person && en.amount === 120000); if (!isDup) s.mistakes++; LQ.sfx('pop'); s.feed = LQ.insight(`Crossed out, and your reason is saved: “${esc(reason)}”.`, 'Void keeps every original value, records who/when/why, bumps <code>version</code> and writes an audit snapshot in the same transaction.', 'info'); if (check()) { /* mission done */ } }
        paint(); return;
      }
      const er = t.closest('[data-erase]'); if (er) { LQ.sfx('bad'); s.feed = LQ.insight('<b>Not possible.</b> Nothing in the money book can be erased. That is on purpose: if rows could vanish, nobody could trust the totals. Use <b>Void</b> instead: it crosses the entry out but keeps it.', 'There is no DELETE route. <code>BEFORE DELETE</code> triggers on expenses, payments and customer entries refuse it in SQL as well (migrations 0003, 0006, 0007).', 'bad'); paint(); }
    });
    root.addEventListener('input', (e) => { const id = e.target.id; if (id === 'ct-amt') s.form.amt = e.target.value; else if (id === 'ct-paid') s.form.paid = e.target.value; });
    root.addEventListener('change', (e) => { if (e.target.id === 'ct-person') s.form.person = e.target.value; });
    root.addEventListener('submit', (e) => {
      e.preventDefault(); if (s.done) return;
      const f = s.form, amount = parse(f.amt), paid = f.kind === 'expense' ? parse(f.paid) : 0;
      const why = refuse(f.kind, f.person, amount, paid, s.es);
      if (why) { s.mistakes++; LQ.sfx('bad'); s.feed = LQ.insight('<b>Refused.</b> ' + why.plain, why.dev, 'bad'); paint(); const fm = $('#ct-form'); fm && fm.classList.add('shake'); return; }
      add({ kind: f.kind, person: f.person, amount, paid: f.kind === 'expense' ? paid : 0 });
      s.form.amt = ''; s.form.paid = '';
      if (!check()) { s.feed = LQ.insight('Saved. But that is not quite what this event asked for. Check the details in the ledger, then <b>Void</b> it and try again.', 'Wrong-but-valid entries are allowed: the books just reflect what you recorded. That is why Void exists.', 'warn'); LQ.sfx('pop'); }
      paint();
    });
    startMission(); paint();
  }

  LQ.register({
    id: 'counter', title: 'Run the shop counter', icon: 'cash',
    open(root, api) {
      api.brief({ goal: 'Customers and suppliers keep coming. Record each event in the shop\'s books and watch the four money boxes add themselves up. Shop-Books will refuse anything impossible.', how: ['Read the event, then choose the type of entry and fill in who and how much.', 'Press <b>Save entry</b>. The boxes update; the app explains anything it refuses.', 'Made a mistake? <b>Void</b> it. Nothing in this book can be erased.'], tip: 'Stuck on an event? "Show me how" fills the form for you, but too many hints cost you a star.' }, () => play(root, api));
    },
  });
})();
