/* Game 7: Storeroom drills. Three quick crates: match tools to jobs, sort files into folders, order the build stages. */
(function () {
  'use strict';
  const { $, $$, esc } = LQ;
  LQ.css(`
  .sr-steps { display: flex; gap: 8px; flex-wrap: wrap; } .sr-step { display: flex; gap: 7px; align-items: center; padding: 4px 12px 4px 6px; border-radius: 999px; border: 1px solid var(--line-strong); background: var(--surface); font-size: 13px; font-weight: 650; color: var(--muted); }
  .sr-step .n { width: 22px; height: 22px; border-radius: 50%; background: var(--surface-3); display: grid; place-items: center; font: 800 12px var(--font-game); } .sr-step.cur { color: var(--fg); border-color: var(--gold); } .sr-step.cur .n { background: var(--gold); color: var(--on-gold); } .sr-step.done .n { background: var(--jade); color: var(--on-jade); }
  .sr-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 8px; }
  .sr-job { border: 2px dashed var(--line-strong); border-radius: 12px; padding: 8px 10px; display: grid; gap: 6px; background: var(--surface-2); min-height: 82px; align-content: start; } .sr-job .jt { font-size: 13.5px; font-weight: 550; }
  .sr-job.has { border-style: solid; border-color: var(--line-strong); background: var(--surface); } .sr-job.ok { border-color: var(--jade); background: var(--jade-soft); } .sr-job.no { border-color: var(--red); background: var(--red-soft); animation: shake 0.42s; } .sr-job.dropok { background: var(--jade-soft); }
  .sr-tray { display: flex; gap: 8px; flex-wrap: wrap; min-height: 52px; padding: 12px; } .sr-tray.dropok { background: var(--jade-soft); }
  .sr-chip { border: 1.5px solid var(--line-strong); background: var(--surface); border-radius: 10px; padding: 6px 12px; font-size: 13.5px; font-weight: 650; box-shadow: var(--shadow); } .sr-chip.mono { font-family: var(--font-mono); font-size: 12px; font-weight: 500; overflow-wrap: anywhere; text-align: left; }
  .sr-buckets { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; } .sr-b { border: 2px dashed var(--line-strong); border-radius: 13px; padding: 9px; display: grid; gap: 6px; align-content: start; min-height: 150px; background: var(--surface-2); } .sr-b.dropok { background: var(--jade-soft); }
  .sr-b h3 { font: 800 15px var(--font-game); } .sr-b .hint { margin-top: -4px; }
  .sr-tl { display: grid; gap: 6px; } .sr-ti { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 10px; align-items: center; border: 1.5px solid var(--line-strong); background: var(--surface); border-radius: 12px; padding: 8px 10px; } .sr-ti .no { width: 28px; height: 28px; border-radius: 50%; background: var(--surface-3); display: grid; place-items: center; font: 800 13px var(--font-game); }
  .sr-ti.ok { border-color: var(--jade); background: var(--jade-soft); } .sr-ti.no2 { border-color: var(--red); background: var(--red-soft); } .sr-ti b { font-size: 14px; } .sr-ti span.s { display: block; font-size: 12.5px; color: var(--muted); } .sr-ti .ar { display: flex; gap: 4px; }
  .sr-ti.dropok { outline: 2px dashed var(--jade); }
  `);

  const TOOLS = [['React', 'Builds the screens you see and tap', 'UI components in <code>web/src/</code>.'], ['Express', 'Runs the rules on the server', 'Express 5 API in <code>server/src/app.ts</code>.'], ['PostgreSQL', 'Keeps every record safely', 'Via <code>pg</code>, with handwritten SQL migrations.'], ['Argon2id', 'Scrambles passwords so they can\'t be read back', '<code>@node-rs/argon2</code>, m=19 MiB, t=2, p=1.'], ['Zod', 'Checks that data has the right shape', 'Strict schemas on the server; same language in the web forms.'], ['ExcelJS', 'Makes the Excel files for reports', 'Frozen headers, ₹ formats, formula-injection protection.'], ['Playwright', 'A robot that uses a real browser to test the app', 'End-to-end specs in <code>web/e2e/</code>, run on Edge.'], ['pg_trgm', 'Lets product search fix typos like "clasmate"', 'Trigram GIN index + a vocabulary table (migrations 0015–0016).']];
  const FILES = [['web/src/routes/DashboardPage.tsx', 0], ['server/src/middleware/auth.ts', 1], ['docs/architecture.md', 2], ['server/src/database/migrations/0006_supplier_payments.sql', 1], ['web/src/components/ui/button.tsx', 0], ['infrastructure/render-keepalive-worker/src/keepalive.ts', 3], ['docs/project-status.md', 2], ['web/vercel.json', 0], ['server/src/modules/reports/reports.service.ts', 1]];
  const BUCKETS = [['Screen app', 'web/ · what you see and tap'], ['Brain app', 'server/ · rules, database, reports'], ['Notes', 'docs/ · written explanations'], ['Keep-awake helper', 'infrastructure/ · the tiny Worker']];
  const STAGES = [['Foundation', 'Two apps, database connection, safe settings'], ['Logging in', 'Owner, helpers, passwords, lockouts'], ['Expenses & suppliers', 'Writing down bills, categories, who sent them'], ['Paying suppliers later', 'Payments and which bills they settle'], ['Customers', 'Dues, advances, refunds'], ['Dashboard & reports', 'Totals and charts'], ['Excel & monthly e-mail', 'Downloads and the monthly summary'], ['Product catalogue', 'Everything the shop sells, with search']];

  function play(root, api) {
    const S = { r: 0, first: [0, 0, 0], total: [TOOLS.length, FILES.length, STAGES.length], checked: [false, false, false], a: { place: {} }, b: { place: {} }, c: { order: LQ.shuffle(STAGES.map((_, i) => i)), res: null }, resA: null, resB: null, drag: null, ok: [false, false, false] };
    const shufT = LQ.shuffle(TOOLS.map((_, i) => i)), shufF = LQ.shuffle(FILES.map((_, i) => i));
    const head = () => `<div class="sr-steps" aria-label="Crates">${['Tools & jobs', 'Folder sorter', 'Build timeline'].map((n, i) => `<span class="sr-step ${i === S.r ? 'cur' : ''} ${S.ok[i] ? 'done' : ''}"><span class="n">${S.ok[i] ? '✓' : i + 1}</span>${n}</span>`).join('')}</div>`;
    const feed = (h) => { const f = $('#sr-feed'); if (f) f.innerHTML = h; };
    const nextBtn = () => `<div><button type="button" class="btn primary big" id="sr-next">${S.r < 2 ? 'Next crate' : 'Finish the drills'}</button></div>`;

    function paintA() {
      const placed = Object.keys(S.a.place).map(Number);
      const unplaced = shufT.filter((i) => !Object.values(S.a.place).includes(i));
      root.innerHTML = `${head()}<div class="card pad"><p>Match each <b>tool</b> to the <b>job</b> it does in Shop-Books. Drag a tool onto a job card (or tap a tool, then tap a job).</p></div>
        <div class="sr-grid">${TOOLS.map((t, j) => { const ti = S.a.place[j], state = S.resA ? S.resA[j] : ''; return `<div class="sr-job ${ti !== undefined ? 'has' : ''} ${state}" data-job="${j}"><span class="jt">${esc(t[1])}</span>${ti !== undefined ? `<button type="button" class="sr-chip" data-drag data-t="${ti}" ${state === 'ok' ? 'data-nodrag' : ''}>${esc(TOOLS[ti][0])}</button>` : ''}</div>`; }).join('')}</div>
        <div class="card sr-tray" id="sr-tray">${unplaced.map((i) => `<button type="button" class="sr-chip" data-drag data-t="${i}">${esc(TOOLS[i][0])}</button>`).join('') || '<span class="hint">All tools are placed.</span>'}</div>
        <div><button type="button" class="btn primary" id="sr-check" ${unplaced.length ? 'disabled' : ''}>Check my matches</button></div><div id="sr-feed"></div>`;
    }
    function paintB() {
      const placedIdx = Object.keys(S.b.place).map(Number), un = shufF.filter((i) => !placedIdx.includes(i));
      root.innerHTML = `${head()}<div class="card pad"><p>Sort each <b>file path</b> into the folder it belongs to. The first part of the path is the clue.</p></div>
        <div class="card sr-tray" id="sr-tray">${un.map((i) => `<button type="button" class="sr-chip mono" data-drag data-f="${i}">${esc(FILES[i][0])}</button>`).join('') || '<span class="hint">Every file is sorted.</span>'}</div>
        <div class="sr-buckets">${BUCKETS.map((b, k) => `<div class="sr-b" data-bk="${k}"><h3>${b[0]}</h3><span class="hint">${b[1]}</span>${placedIdx.filter((i) => S.b.place[i] === k).map((i) => { const st = S.resB ? S.resB[i] : ''; return `<button type="button" class="sr-chip mono ${st === 'ok' ? '' : ''}" style="${st === 'ok' ? 'border-color:var(--jade);background:var(--jade-soft)' : st === 'no' ? 'border-color:var(--red);background:var(--red-soft)' : ''}" data-drag data-f="${i}" ${st === 'ok' ? 'data-nodrag' : ''}>${esc(FILES[i][0])}</button>`; }).join('')}</div>`).join('')}</div>
        <div><button type="button" class="btn primary" id="sr-check" ${un.length ? 'disabled' : ''}>Check my sorting</button></div><div id="sr-feed"></div>`;
    }
    function paintC() {
      const ord = S.c.order;
      root.innerHTML = `${head()}<div class="card pad"><p>Put the build stages in the order they were built. Each stage builds on the last: you can't pay suppliers before bills exist. Use the arrows, or drag one card onto another to swap them.</p></div>
        <div class="sr-tl">${ord.map((si, pos) => { const st = S.c.res ? (S.c.res[pos] ? 'ok' : 'no2') : ''; return `<div class="sr-ti ${st}" data-ti="${pos}"><span class="no" data-drag data-pos="${pos}" title="Drag me onto another stage to swap" style="cursor:grab;touch-action:none">${pos + 1}</span><span><b>${esc(STAGES[si][0])}</b><span class="s">${esc(STAGES[si][1])}</span></span><span class="ar"><button type="button" class="btn small" data-up="${pos}" aria-label="Move up" ${pos === 0 ? 'disabled' : ''}>${LQ.icon('up', 14)}</button><button type="button" class="btn small" data-dn="${pos}" aria-label="Move down" ${pos === ord.length - 1 ? 'disabled' : ''}>${LQ.icon('down', 14)}</button></span></div>`; }).join('')}</div>
        <div><button type="button" class="btn primary" id="sr-check">Check the order</button></div><div id="sr-feed"></div>`;
    }
    const paint = () => [paintA, paintB, paintC][S.r]();

    LQ.drag(root, {
      item: '[data-drag]', target: '.sr-job, .sr-b, .sr-tray, .sr-ti', onDrop(item, tg) {
        if (S.r === 0) {
          const t = Number(item.dataset.t); Object.keys(S.a.place).forEach((k) => { if (S.a.place[k] === t) delete S.a.place[k]; });
          if (tg.classList.contains('sr-job')) { const j = Number(tg.dataset.job); if (S.resA && S.resA[j] === 'ok') return; S.a.place[j] = t; }
          S.resA = null; LQ.sfx('pop'); paintA();
        } else if (S.r === 1) {
          const f = Number(item.dataset.f); delete S.b.place[f]; if (tg.classList.contains('sr-b')) S.b.place[f] = Number(tg.dataset.bk);
          S.resB = null; LQ.sfx('pop'); paintB();
        } else if (S.r === 2 && tg.classList.contains('sr-ti') && item.dataset.pos !== undefined) {
          const a = Number(item.dataset.pos), b = Number(tg.dataset.ti), o = S.c.order; [o[a], o[b]] = [o[b], o[a]]; S.c.res = null; LQ.sfx('pop'); paintC();
        }
      },
    });
    root.addEventListener('click', (e) => {
      const up = e.target.closest('[data-up]'), dn = e.target.closest('[data-dn]');
      if (up || dn) { const p = Number((up || dn).dataset.up ?? (up || dn).dataset.dn), q = up ? p - 1 : p + 1, o = S.c.order; [o[p], o[q]] = [o[q], o[p]]; S.c.res = null; LQ.sfx('pop'); paintC(); return; }
      if (e.target.closest('#sr-next')) { if (S.r < 2) { S.r++; paint(); $('#stage-body').scrollTop = 0; } else { const tot = S.first.reduce((a, b) => a + b, 0) / S.total.reduce((a, b) => a + b, 0); api.finish(tot >= 0.85 ? 3 : tot >= 0.6 ? 2 : 1, { headline: 'The storeroom is tidy!', recap: [`You got <b>${S.first.reduce((a, b) => a + b, 0)} of ${S.total.reduce((a, b) => a + b, 0)}</b> right on the first check.`, '<b>React, Express, PostgreSQL</b> are the screen, the brain and the memory.', 'The project is two apps (<code>web/</code>, <code>server/</code>), notes (<code>docs/</code>) and one tiny helper (<code>infrastructure/</code>).'] }); } return; }
      if (!e.target.closest('#sr-check')) return;
      if (S.r === 0) {
        const res = {}; let good = 0; TOOLS.forEach((_, j) => { const ok = S.a.place[j] === j; res[j] = ok ? 'ok' : 'no'; if (ok) good++; }); S.resA = res;
        if (!S.checked[0]) { S.first[0] = good; S.checked[0] = true; }
        Object.keys(S.a.place).forEach((j) => { if (res[j] === 'no') delete S.a.place[j]; }); paintA();
        if (good === TOOLS.length) { S.ok[0] = true; LQ.sfx('win'); feed(LQ.insight('<b>All 8 matched!</b> Each tool has one clear job. Nobody on the team writes their own password scrambler or Excel-file maker. They pick a proven tool and spend their time on the shop\'s real problems.', TOOLS.map((t) => `<b>${t[0]}</b>: ${t[2]}`).join('<br>'), '') + nextBtn()); }
        else { LQ.sfx('bad'); feed(LQ.insight(`<b>${good} of 8 are right.</b> The wrong ones went back to the tray. Try them again.`, '', 'bad')); }
      } else if (S.r === 1) {
        const res = {}; let good = 0; FILES.forEach((f, i) => { const ok = S.b.place[i] === f[1]; res[i] = ok ? 'ok' : 'no'; if (ok) good++; }); S.resB = res;
        if (!S.checked[1]) { S.first[1] = good; S.checked[1] = true; }
        Object.keys(S.b.place).forEach((i) => { if (res[i] === 'no') delete S.b.place[i]; }); paintB();
        if (good === FILES.length) { S.ok[1] = true; LQ.sfx('win'); feed(LQ.insight('<b>Every file is in the right folder!</b> The first part of a path tells you which app it belongs to: <code>web/</code> is the screen, <code>server/</code> is the brain.', 'Two independent npm projects (<code>web/package.json</code>, <code>server/package.json</code>); the root <code>package.json</code> only holds convenience scripts (no workspaces).', '') + nextBtn()); }
        else { LQ.sfx('bad'); feed(LQ.insight(`<b>${good} of ${FILES.length} are right.</b> The wrong ones went back to the tray. Check the first folder name in each path.`, '', 'bad')); }
      } else {
        const res = S.c.order.map((si, pos) => si === pos); S.c.res = res; const good = res.filter(Boolean).length;
        if (!S.checked[2]) { S.first[2] = good; S.checked[2] = true; }
        paintC();
        if (good === STAGES.length) { S.ok[2] = true; LQ.sfx('win'); feed(LQ.insight('<b>Perfect order!</b> Foundation first, then logins, then expenses. Each stage rests on the one before: suppliers need bills, payments need suppliers, reports need all of it.', 'See <code>docs/project-status.md</code>: stages 1 → 2 → 3A → 3C → 3D → 4 → 5 → 9 (3B bill photos was built, then paused).', '') + nextBtn()); }
        else { LQ.sfx('bad'); feed(LQ.insight(`<b>${good} of ${STAGES.length} are in the right place.</b> Green ones are correct. Think about what each stage needs before it can exist.`, '', 'bad')); }
      }
    });
    paint();
  }

  LQ.register({
    id: 'storeroom', title: 'Storeroom drills', icon: 'box',
    open(root, api) {
      api.brief({ goal: 'Three quick crates to unpack: match the tools to their jobs, sort project files into their folders, and put the build stages in order. Fast warm-ups that make the rest of the project easier to read.', how: ['Crate 1: drag each tool onto the job it does.', 'Crate 2: drag each file path into the right folder.', 'Crate 3: put the eight build stages in order, then press Check.'], tip: 'Your score counts what you got right on the first check, so think before you press it.' }, () => play(root, api));
    },
  });
})();
