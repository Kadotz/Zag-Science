// Browser check (1.4): Progress tab (Maxes + History), remembered Maxes box, 5-tab bar, old routes,
// strength graph uses the best of the last 8 weeks (light weeks don't show as lost strength).
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8777, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-GB' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, tips: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8777/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  const nav = await S(() => [...document.querySelectorAll('.nav button')].map(b => b.textContent.trim()));
  ok(JSON.stringify(nav) === '["Home","Workout","Progress","Cardio","Groups","Settings"]', 'bottom bar: Home, Workout, Progress, Cardio, Groups, Settings', nav);
  await S(() => { st.max['Barbell Row'] = 150; save(); document.getElementById('nav-maxes').click(); });
  await page.waitForTimeout(200);
  const pg = await S(() => { const sc = document.getElementById('screen'); const kids = [...sc.children].map(e => (e.className || e.tagName) + ''); return { title: sc.querySelector('.title h1')?.textContent, order: [sc.querySelector('.zagPBCheckBtn'), document.getElementById('zagProgMax'), sc.querySelector('.zagProgHistTitle')].every(Boolean) && (sc.querySelector('.zagPBCheckBtn').compareDocumentPosition(document.getElementById('zagProgMax')) & 4) && (document.getElementById('zagProgMax').compareDocumentPosition(sc.querySelector('.zagProgHistTitle')) & 4), maxRows: document.querySelectorAll('#zagProgMax .maxrow').length, open: document.getElementById('zagProgMax').classList.contains('open'), del: /Delete data/i.test(sc.textContent), active: document.querySelector('.nav button.active')?.id }; });
  ok(pg.title === 'Progress' && pg.order && pg.maxRows > 10 && pg.del && pg.active === 'nav-maxes', 'Progress page: PB Logging Mistakes, Maxes box, then history and Delete data', pg);
  ok(pg.open, 'Maxes is open the first time');
  await S(() => document.querySelector('.zagProgMaxHead').click());
  ok(await S(() => !document.getElementById('zagProgMax').classList.contains('open') && getComputedStyle(document.querySelector('.zagProgMaxBody')).display === 'none'), 'tapping Maxes closes it');
  await S(() => { home(); }); await S(() => progressPage());
  ok(await S(() => !document.getElementById('zagProgMax').classList.contains('open')), 'it stays closed when you come back');
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(400); await S(() => progressPage());
  ok(await S(() => !document.getElementById('zagProgMax').classList.contains('open')), 'and after the app restarts');
  await S(() => document.querySelector('.zagProgMaxHead').click());
  await S(() => { maxes(); }); ok(await S(() => document.getElementById('zagProgMax').classList.contains('open') && document.querySelector('.title h1').textContent === 'Progress'), 'old maxes() and historyPage() open the Progress page');
  // editing a max still works from inside the box
  await S(() => { toggleMaxSection(0); }); 
  ok(await S(() => !document.getElementById('maxsec-0').classList.contains('collapsed')), 'split sections still expand inside Maxes');
  // resume route: last page "history" opens Progress
  await S(() => sessionStorage.setItem('zagActivePage', 'history'));
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(500);
  ok(await S(() => document.querySelector('.title h1')?.textContent === 'Progress'), 'reopening on the old History page lands on Progress');
  // Wording
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  ok(!/Max &amp; History|Max & History|>History<\/button>|open the <strong>Maxes<\/strong> tab|on the Maxes page/.test(html.replace(/\/\/[^\n]*/g, '')), 'no text still points at the old Maxes / History tabs');
  // Strength graph: heavy week then light weeks within 8 weeks keeps 100%+; a PB raises it
  const g = await S(() => {
    const d = n => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - n); return x.toLocaleDateString('en-GB'); };
    const recs = [
      { date: d(40), by: { Bench: 100, Row: 120 } },   // heavy week
      { date: d(33), by: { Bench: 60, Row: 70 } },     // light week (old code: big drop)
      { date: d(26), by: { Bench: 70, Row: 80 } },
      { date: d(19), by: { Bench: 105, Row: 120 } },   // Bench PB
      { date: d(2), by: { Bench: 65, Row: 75 } } ];    // light again
    const rolled = zagStrengthRolling(recs);
    return rolled.map(r => [r.by.Bench, r.by.Row]);
  });
  ok(JSON.stringify(g) === '[[100,120],[100,120],[100,120],[105,120],[105,120]]', 'first cycle: light weeks never drop below the start, and a PB inside the first 8 weeks DOES show as an increase', g);
  const g4 = await S(() => { const d = n => { const x = new Date(); x.setHours(12,0,0,0); x.setDate(x.getDate() - n); return x.toLocaleDateString('en-GB'); };
    return zagStrengthRolling([{ date: d(50), by: { B: 70 } }, { date: d(43), by: { B: 90 } }, { date: d(30), by: { B: 85 } }, { date: d(20), by: { B: 95 } }, { date: d(6), by: { B: 100 } }]).map(r => r.by.B); });
  ok(JSON.stringify(g4) === '[90,90,90,95,100]', 'starting level = best of the first 2 weeks (light first session is not a fake gain); later PBs climb', g4);
  const pct = await S(() => { window.zagProEntitled = true; st.history = []; const day = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString('en-GB'); };
    [[35, 100], [28, 70], [21, 105], [14, 80], [7, 110], [1, 75]].forEach(([n, kg]) => st.history.unshift({ day: 'Push 1', date: day(n), sets: [{ exercise: 'Bench Press Flat', kg, reps: 1 }] }));
    const r = zagStrengthRolling(zagStrengthRecords()).map(x => x.by['Bench Press Flat']); return r; });
  ok(pct[0] > 0 && Math.round(1000 * pct[pct.length - 1] / pct[0]) === 1100, 'new user (5 weeks of history) with PBs shows +10%, not +0%', pct);
  const g3 = await S(() => { const d = n => { const x = new Date(); x.setHours(12,0,0,0); x.setDate(x.getDate() - n); return x.toLocaleDateString('en-GB'); };
    return zagStrengthRolling([{ date: d(120), by: { B: 100 } }, { date: d(60), by: { B: 60 } }, { date: d(50), by: { B: 102 } }, { date: d(40), by: { B: 65 } }, { date: d(5), by: { B: 70 } }]).map(r => r.by.B); });
  ok(JSON.stringify(g3) === '[100,60,102,102,102]', 'after the first cycle: best of the last 8 weeks (PB lifts it, light weeks inside the window do not)', g3);
  const g2 = await S(() => { const d = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString('en-GB'); };
    return zagStrengthRolling([{ date: d(100), by: { Bench: 100 } }, { date: d(30), by: { Bench: 80 } }]).map(r => r.by.Bench); });
  ok(JSON.stringify(g2) === '[100,80]', 'a level not matched for a full 8-week cycle does show as a drop', g2);
  // Graph renders on the page with Pro
  await S(() => { window.zagApplyVerifiedEntitlement && window.zagApplyVerifiedEntitlement({ verified: true, active: true }); window.zagProEntitled = true; st.history = [];
    const day = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString('en-GB'); };
    [[40, 100], [33, 60], [26, 70], [19, 105], [2, 65]].forEach(([n, kg]) => st.history.unshift({ day: 'Push 1', date: day(n), sets: [{ exercise: 'Bench Press Flat', kg, reps: 1 }] })); save(); progressPage(); });
  const last = await S(() => { const t = document.getElementById('zagStrengthChartContainer')?.textContent || ''; return t; });
  ok(!/-\d/.test(last.replace(/\d{1,2} \w{3} \d{2}/g, '')) , 'overall graph never shows a fall from light weeks', last.slice(0, 200));
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
