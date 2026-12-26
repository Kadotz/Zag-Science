// Browser check (1.5): cardio sessions count towards the streak, also on earlier days.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const types = { '.svg': 'image/svg+xml', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8798, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8798/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  const run = (gap) => S((gap) => {
    const k = n => { const d = new Date(); d.setDate(d.getDate() - n); return streakDayKey(d); };
    const at = n => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(12, 0, 0, 0); return d.toISOString(); };
    st.history = []; st.streakRestDays = 0;
    st.streak = { count: 5, lastWorkout: k(1), lastProcessed: k(3), weekKey: '', restUsed: 0, lastPopup: '', weekRest: {}, justLost: false };
    zagCd().sessions = gap ? [] : [{ id: 'x1', type: 'run', dist: 5, time: 1800, date: at(2) }];
    processStreakCalendar();
    return { count: st.streak.count, lost: st.streak.justLost };
  }, gap);
  const a = await run(false);
  ok(a.count === 5 && !a.lost, 'a run two days ago keeps the streak going (no rest day used)', a);
  const b = await run(true);
  ok(b.count === 0, 'control: with no session that day (and no rest days) the streak is lost', b);
  const c = await S(() => {
    st.streak = { count: 3, lastWorkout: '', lastProcessed: streakDayKey(), weekKey: '', restUsed: 0, lastPopup: '', weekRest: {}, justLost: false };
    zagCdAddSession({ type: 'swim', dist: 400, time: 480, date: new Date().toISOString() });
    return { count: st.streak.count, today: st.streak.lastWorkout === streakDayKey() };
  });
  ok(c.count === 4 && c.today, 'logging a cardio session today adds a day to the streak', c);
  const d = await S(() => { zagCdAddSession({ type: 'bike', dist: 10, time: 1500, date: new Date().toISOString() }); return st.streak.count; });
  ok(d === 4, 'a second session the same day does not count twice', d);
  const e = await S(() => { home(); return /Workout complete/.test(document.querySelector('.streakWidget').textContent); });
  ok(e, 'home streak card shows today as done after cardio');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
