/* Game 6: Two phones, one shop. A tiny live simulation of the shared server, live updates, version checks and double taps. */
(function () {
  'use strict';
  const { $, $$, esc } = LQ;
  LQ.css(`
  .ph-grid { display: grid; grid-template-columns: minmax(0, 262px) minmax(0, 1fr) minmax(0, 262px); gap: 14px; align-items: start; }
  .phone { border: 8px solid #20242e; border-radius: 30px; background: var(--surface); box-shadow: var(--shadow-raised); overflow: hidden; display: grid; grid-template-rows: auto auto 1fr; min-height: 470px; position: relative; }
  .ph-bar { background: #20242e; color: #e8ecf4; padding: 5px 12px 6px; display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 700; }
  .ph-net { display: flex; gap: 3px; padding: 6px 8px; background: var(--surface-2); border-bottom: 1px solid var(--line); }
  .ph-net button { flex: 1; border: 1px solid var(--line-strong); background: var(--surface); border-radius: 8px; font-size: 11.5px; font-weight: 650; padding: 3px 0; color: var(--muted); } .ph-net button[aria-pressed="true"] { background: var(--fg); color: var(--bg); border-color: var(--fg); }
  .ph-body { padding: 10px; display: grid; gap: 8px; align-content: start; font-size: 13.5px; }
  .ph-ring { font-size: 11.5px; color: var(--muted); display: flex; align-items: center; gap: 6px; } .ph-ring .bar { flex: 1; height: 4px; border-radius: 3px; background: var(--surface-3); overflow: hidden; } .ph-ring .bar i { display: block; height: 100%; background: var(--jade); transition: width 1s linear; }
  .ph-row { display: flex; justify-content: space-between; gap: 8px; align-items: center; border: 1px solid var(--line); border-radius: 10px; padding: 7px 10px; background: var(--surface); text-align: left; width: 100%; }
  .ph-row:hover { border-color: var(--jade); } .ph-row b { font-weight: 650; } .ph-row .v { font: 600 10.5px var(--font-mono); color: var(--muted); } .ph-row.new { animation: flash 1.4s var(--ease); } @keyframes flash { from { background: var(--jade-soft); } }
  .ph-form { border: 1px solid var(--line-strong); border-radius: 12px; padding: 10px; display: grid; gap: 7px; background: var(--surface-2); } .ph-form input { width: 100%; font-size: 14px; padding: 6px 9px; } .ph-form .r { display: flex; gap: 6px; }
  .ph-banner { border-radius: 9px; padding: 7px 10px; font-size: 12.5px; } .ph-banner.err { background: var(--red-soft); color: var(--red); } .ph-banner.warn { background: var(--amber-soft); color: var(--amber); } .ph-banner.info { background: var(--blue-soft); color: var(--blue); }
  .ph-toast { position: absolute; left: 8px; right: 8px; top: 62px; background: var(--fg); color: var(--bg); border-radius: 10px; padding: 7px 10px; font-size: 12.5px; box-shadow: var(--shadow-raised); animation: rise 0.3s var(--ease); z-index: 2; }
  .ph-mid { display: grid; gap: 12px; min-width: 0; }
  .ph-ms { list-style: none; margin: 0; padding: 0; display: grid; gap: 7px; } .ph-ms li { display: grid; grid-template-columns: 24px minmax(0, 1fr); gap: 8px; font-size: 13.5px; } .ph-ms .ck { width: 22px; height: 22px; border-radius: 50%; background: var(--surface-3); display: grid; place-items: center; color: var(--on-jade); } .ph-ms li.done .ck { background: var(--jade); } .ph-ms li.done b { text-decoration: line-through; color: var(--muted); } .ph-ms small { display: block; color: var(--muted); font-size: 12px; }
  .ph-log { font: 11.5px/1.5 var(--font-mono); background: var(--surface-2); border-radius: 10px; padding: 8px 10px; min-height: 96px; overflow: hidden; white-space: pre-wrap; color: var(--muted); } .ph-log .bad { color: var(--red); } .ph-log .ok { color: var(--jade-ink); }
  @media (max-width: 900px) { .ph-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .ph-mid { grid-column: 1 / -1; order: -1; } }
  @media (max-width: 600px) { .ph-grid { grid-template-columns: minmax(0, 1fr); } }
  `);

  const MISSIONS = [
    { t: 'Live updates', d: 'On Asha\'s phone press <b>Add expense</b> and Save. Then watch the owner\'s phone notice (or press Skip ahead).', plain: 'The owner\'s phone found out without anybody refreshing. Every 10 seconds each open app quietly asks the server "anything new since #N?" and pops a small toast for other people\'s changes.', dev: '<code>GET /api/v1/sync/changes?after=&lt;cursor&gt;</code> over <code>financial_audit_events</code>. Events carry ids only, never amounts. Polls every 10 s while visible, pauses when hidden/idle, backs off to 60 s offline.' },
    { t: 'Edit conflict', d: 'Open the <b>same expense</b> on both phones. Save a new amount on one phone, then save on the other.', plain: 'The second phone was refused: "changed while you were editing". Nothing was overwritten, and what it typed was kept. Without this check, the last save would silently win.', dev: 'Optimistic locking: the edit form sends the <code>version</code> it opened with. A stale version gets <b>409 VERSION_CONFLICT</b>; nothing is written.' },
    { t: 'Twin bills', d: 'Switch the <b>tickets OFF</b>, set Asha\'s phone to <b>Slow</b>, open Add expense and tap Save 3 times quickly.', plain: 'Three taps, three identical bills! On a slow network nothing seemed to happen, so each tap sent a fresh request, and the server couldn\'t tell a retry from a new bill.', dev: 'Without an <code>Idempotency-Key</code> every <code>POST /expenses</code> creates a row.' },
    { t: 'Ticket numbers', d: 'Switch the <b>tickets ON</b> and do it again: Slow, Add expense, tap Save 3 times.', plain: 'Now there is one bill. Each form carries a ticket number; the server saw the same ticket three times and sent back the first answer each time.', dev: '<code>runIdempotent()</code>: same key replays the stored 201 (<code>Idempotent-Replayed: true</code>). Keys are scoped per user and expire after about 30 days.' },
    { t: 'No signal', d: 'Set Asha\'s phone to <b>Offline</b> and try to save something.', plain: 'Nothing was saved, and the phone says so plainly. Shop-Books never keeps money data offline on a phone: a lost phone holds no books, and two phones can never disagree.', dev: 'The service worker precaches static assets only (<code>runtimeCaching: []</code>) and every <code>/api</code> response is <code>Cache-Control: no-store</code>.' },
  ];

  function play(root, api) {
    const S = { exp: [{ id: 1, label: 'Chai for staff', amount: 40, ver: 1 }, { id: 2, label: 'Packing tape', amount: 250, ver: 1 }], feed: [], nid: 3, keys: {}, used: new Set(), dupes: 0, replays: 0, tickets: true, log: [], flags: {}, done: [] };
    const mk = (who) => ({ who, net: 'online', list: S.exp.map((e) => ({ ...e })), cursor: 0, left: 10, screen: 'list', form: null, editId: 0, editVer: 0, editVal: '', banner: null, toast: null, pending: 0, fresh: 0 });
    const ph = { A: mk('Owner'), B: mk('Asha') };
    const key = () => Math.random().toString(36).slice(2, 10);
    const log = (t, c) => { S.log.push({ t, c }); if (S.log.length > 8) S.log.shift(); };

    function server(kind, p, who) {
      if (kind === 'create') {
        if (S.tickets && S.keys[p.key]) { S.replays++; log(`POST /expenses  201 replayed (ticket ${p.key.slice(0, 4)})`, 'ok'); return { status: 201, replay: true }; }
        if (!S.tickets && S.used.has(p.key)) S.dupes++;
        S.used.add(p.key);
        const e = { id: S.nid++, label: p.label, amount: p.amount, ver: 1 }; S.exp.push(e); S.keys[p.key] = e.id;
        S.feed.push({ who, text: `${who} added “${e.label}” · ₹${e.amount}`, id: e.id, kind: 'add' }); log(`POST /expenses  201 ${S.tickets ? '' : '(no ticket)'}`, 'ok'); return { status: 201 };
      }
      const e = S.exp.find((x) => x.id === p.id);
      if (p.ver !== e.ver) { log(`PATCH /expenses/${e.id}  409 VERSION_CONFLICT`, 'bad'); return { status: 409 }; }
      e.amount = p.amount; e.ver++; S.feed.push({ who, text: `${who} changed “${e.label}” to ₹${e.amount}`, id: e.id, kind: 'edit' }); log(`PATCH /expenses/${e.id}  200 (v${e.ver})`, 'ok'); return { status: 200 };
    }
    function send(p, kind, payload) {
      if (p.net === 'offline') { p.banner = { k: 'err', t: 'You are offline. Nothing was saved. What you typed is still here.' }; S.flags.offline = true; log(`${p.who}: (no connection)`, 'bad'); LQ.sfx('bad'); paint(); check(); return; }
      const d = p.net === 'slow' ? [400, 3000] : [100, 250];
      p.pending++; LQ.sfx('pop');
      api.later(() => { const res = server(kind, payload, p.who); check(); api.later(() => { p.pending = Math.max(0, p.pending - 1); reply(p, kind, res, payload); paint(); check(); }, d[1]); }, d[0]);
      paint();
    }
    function refresh(p) { p.list = S.exp.map((e) => ({ ...e })); p.cursor = S.feed.length; }
    function reply(p, kind, res, payload) {
      if (res.status === 409) { p.banner = { k: 'err', t: `${p.who === 'Asha' ? 'The owner' : 'Asha'} changed this while you were editing. Your typed amount is kept below.` }; S.flags.conflict = true; LQ.sfx('bad'); return; }
      refresh(p); p.banner = null;
      if (kind === 'create' && p.form && p.form.key === payload.key) { p.form = null; p.screen = 'list'; }
      if (kind === 'update') { p.screen = 'list'; p.editId = 0; }
      p.fresh = S.exp[S.exp.length - 1].id; LQ.sfx('ok');
    }
    function poll(p) {
      p.left = 10; if (p.net === 'offline') return;
      const ev = S.feed.slice(p.cursor).filter((e) => e.who !== p.who); p.cursor = S.feed.length;
      if (!ev.length) return;
      p.list = S.exp.map((e) => ({ ...e })); p.toast = ev[ev.length - 1].text; p.fresh = ev[ev.length - 1].id;
      if (ev.some((e) => e.who === 'Asha' && e.kind === 'add') && p.who === 'Owner') S.flags.live = true;
      if (p.screen === 'edit' && ev.some((e) => e.id === p.editId)) p.banner = { k: 'warn', t: `${ev[0].who} changed this expense while you were editing it.` };
      api.later(() => { if (p.toast === ev[ev.length - 1].text) { p.toast = null; paint(); } }, 3500); LQ.sfx('coin');
    }
    function check() {
      const ok = [S.flags.live, S.flags.conflict, S.dupes >= 2, S.replays >= 2, S.flags.offline];
      ok.forEach((v, i) => { if (v && !S.done.includes(i)) { S.done.push(i); LQ.confetti(30); LQ.sfx('win'); S.insight = LQ.insight(`<b>Mission ${i + 1} complete: ${MISSIONS[i].t}.</b> ${MISSIONS[i].plain}`, MISSIONS[i].dev, ''); paint(); } });
    }

    const phoneHtml = (p, k) => {
      const f = p.form, ed = p.screen === 'edit', e = ed ? p.list.find((x) => x.id === p.editId) : null;
      return `<div class="phone" data-p="${k}"><div class="ph-bar"><span>${p.who === 'Owner' ? 'Owner' : 'Asha (manager)'}</span><span>${p.net === 'offline' ? 'No signal' : p.net === 'slow' ? 'Slow 2G' : 'Wi-Fi'}</span></div>
        <div class="ph-net" role="group" aria-label="${p.who}'s connection">${['online', 'slow', 'offline'].map((n) => `<button type="button" data-net="${k}:${n}" aria-pressed="${p.net === n}">${n[0].toUpperCase() + n.slice(1)}</button>`).join('')}</div>
        ${p.toast ? `<div class="ph-toast" role="status">${esc(p.toast)}</div>` : ''}
        <div class="ph-body"><div class="ph-ring"><span data-ring="${k}">Checking in ${p.left}s</span><span class="bar"><i data-bar="${k}" style="width:${(p.left / 10) * 100}%"></i></span></div>
        ${p.banner ? `<div class="ph-banner ${p.banner.k}" role="alert">${esc(p.banner.t)}</div>` : ''}
        ${ed ? `<div class="ph-form"><b>${esc(e ? e.label : '')}</b><label class="hint" for="ev-${k}">New amount (₹)</label><input type="text" id="ev-${k}" data-ev="${k}" inputmode="numeric" value="${esc(p.editVal)}"><div class="r"><button type="button" class="btn primary small" data-save-edit="${k}">Save</button><button type="button" class="btn small" data-cancel="${k}">Cancel</button></div>${p.banner && p.banner.k === 'err' ? `<button type="button" class="btn small" data-reload="${k}">Reload latest</button>` : ''}</div>`
          : f ? `<div class="ph-form"><b>New expense</b><label class="hint" for="fl-${k}">What for?</label><input type="text" id="fl-${k}" data-fl="${k}" value="${esc(f.label)}"><label class="hint" for="fa-${k}">Amount (₹)</label><input type="text" id="fa-${k}" data-fa="${k}" inputmode="numeric" value="${esc(f.amount)}"><div class="r"><button type="button" class="btn primary small" data-save-add="${k}">Save${p.pending ? ` (sending ${p.pending}…)` : ''}</button><button type="button" class="btn small" data-cancel="${k}">Cancel</button></div></div>`
          : `<button type="button" class="btn small primary" data-add="${k}">+ Add expense</button>${p.list.slice().reverse().map((x) => `<button type="button" class="ph-row ${p.fresh === x.id ? 'new' : ''}" data-open="${k}:${x.id}"><span><b>${esc(x.label)}</b></span><span>₹${x.amount} <span class="v">v${x.ver}</span></span></button>`).join('')}`}
        </div></div>`;
    };
    function paint() {
      const act = document.activeElement, aid = act && act.id, pos = act && act.selectionStart;
      root.innerHTML = `<div class="ph-grid">${phoneHtml(ph.A, 'A')}<div class="ph-mid">
        <div class="card pad"><p class="eyebrow">Missions</p><ul class="ph-ms">${MISSIONS.map((m, i) => `<li class="${S.done.includes(i) ? 'done' : ''}"><span class="ck">${S.done.includes(i) ? LQ.icon('check', 14) : ''}</span><span><b>${m.t}</b><small>${m.d}</small></span></li>`).join('')}</ul></div>
        <div class="card pad" style="display:grid;gap:8px"><p class="eyebrow">The server in the middle</p><label class="switch"><input type="checkbox" id="ph-tk" ${S.tickets ? 'checked' : ''}> Ticket numbers (idempotency keys) ${S.tickets ? 'ON' : 'OFF'}</label>
          <div class="ph-log" aria-label="Server log">${S.log.map((l) => `<div class="${l.c}">${esc(l.t)}</div>`).join('') || 'Server log will appear here…'}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn small" id="ph-skip">Skip ahead 10 seconds</button>${S.done.length === MISSIONS.length ? '<button type="button" class="btn primary" id="ph-fin">Finish the mission</button>' : ''}</div></div>
        <div id="ph-feed">${S.insight || ''}</div></div>${phoneHtml(ph.B, 'B')}</div>`;
      if (aid) { const n = document.getElementById(aid); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) {} } }
    }

    root.addEventListener('click', (e) => {
      const t = e.target, g = (sel) => t.closest(sel);
      let m;
      if ((m = g('[data-net]'))) { const [k, n] = m.dataset.net.split(':'); ph[k].net = n; if (n === 'online') poll(ph[k]); paint(); return; }
      if ((m = g('[data-add]'))) { const p = ph[m.dataset.add]; p.form = { label: 'Samosa', amount: '60', key: key() }; p.screen = 'add'; p.banner = null; paint(); return; }
      if ((m = g('[data-open]'))) { const [k, id] = m.dataset.open.split(':'), p = ph[k], x = p.list.find((y) => y.id === Number(id)); p.screen = 'edit'; p.editId = x.id; p.editVer = x.ver; p.editVal = String(x.amount); p.banner = null; paint(); return; }
      if ((m = g('[data-cancel]'))) { const p = ph[m.dataset.cancel]; p.screen = 'list'; p.form = null; p.banner = null; paint(); return; }
      if ((m = g('[data-save-add]'))) { const p = ph[m.dataset.saveAdd], f = p.form; const amt = Number(f.amount); if (!f.label.trim() || !Number.isFinite(amt) || amt <= 0) { p.banner = { k: 'err', t: 'Enter what it was for and an amount above zero.' }; paint(); return; } send(p, 'create', { label: f.label.trim(), amount: Math.round(amt), key: f.key }); return; }
      if ((m = g('[data-save-edit]'))) { const p = ph[m.dataset.saveEdit], amt = Number(p.editVal); if (!Number.isFinite(amt) || amt <= 0) { p.banner = { k: 'err', t: 'Enter an amount above zero.' }; paint(); return; } send(p, 'update', { id: p.editId, amount: Math.round(amt), ver: p.editVer }); return; }
      if ((m = g('[data-reload]'))) { const p = ph[m.dataset.reload]; refresh(p); const x = p.list.find((y) => y.id === p.editId); p.editVer = x.ver; p.editVal = String(x.amount); p.banner = { k: 'info', t: 'Reloaded the latest version. Edit again if you still want to.' }; paint(); return; }
      if (g('#ph-skip')) { poll(ph.A); poll(ph.B); paint(); check(); return; }
      if (g('#ph-fin')) api.finish(3, { headline: 'Both phones agree!', recap: ['Open apps <b>ask "anything new?" every 10 seconds</b> and refresh quietly.', 'A <b>version number</b> turns a silent overwrite into a clear "changed while you were editing".', '<b>Ticket numbers</b> make a repeated tap harmless, even on a slow network.'] });
    });
    root.addEventListener('input', (e) => { const t = e.target, d = t.dataset; if (d.fl) ph[d.fl].form.label = t.value; else if (d.fa) ph[d.fa].form.amount = t.value; else if (d.ev) ph[d.ev].editVal = t.value; });
    root.addEventListener('change', (e) => { if (e.target.id === 'ph-tk') { S.tickets = e.target.checked; paint(); } });
    api.every(() => {
      ['A', 'B'].forEach((k) => { const p = ph[k]; p.left--; if (p.left <= 0) { poll(p); paint(); } else { const r = $(`[data-ring="${k}"]`), b = $(`[data-bar="${k}"]`); if (r) r.textContent = `Checking in ${p.left}s`; if (b) b.style.width = (p.left / 10) * 100 + '%'; } });
    }, 1000);
    paint();
  }

  LQ.register({
    id: 'phones', title: 'Two phones, one shop', icon: 'phone',
    open(root, api) {
      api.brief({ goal: 'The owner and Asha both use Shop-Books at once, on their own phones. Play with two live phones and one shared server to see live updates, edit conflicts and double taps for yourself.', how: ['You control <b>both</b> phones. Add an expense on one and watch the other.', 'Use the Online / Slow / Offline buttons to change a phone\'s connection.', 'Complete the five missions in the middle panel. The server log shows every request.'], tip: 'The real app checks every 10 seconds. Press "Skip ahead" if you don\'t want to wait.' }, () => play(root, api));
    },
  });
})();
