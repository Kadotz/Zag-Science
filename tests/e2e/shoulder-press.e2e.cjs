// Browser check (1.3): existing installs get Plate Loaded Shoulder Press in their shoulder/push extras.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8775, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-GB' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8775/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  // Make this look like an older install: remove the exercise everywhere and clear the one-time flag.
  await page.evaluate(() => {
    const strip = d => (d || []).forEach(day => { if (Array.isArray(day[2])) day[2] = day[2].filter(x => x !== 'Plate Loaded Shoulder Press'); });
    strip(st.days); strip(st.plannedDays); st.customSplits = { Mine: JSON.parse(JSON.stringify(st.days)) };
    st.history = [{ date: '01/12/2026', sets: [{ exercise: 'Squats', kg: 100, reps: 5 }] }];
    save(); localStorage.removeItem('zagPlateShoulderPressV1');
  });
  const before = await page.evaluate(() => JSON.stringify(st.days).includes('Plate Loaded Shoulder Press'));
  ok(!before, 'older install starts without it');
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(600);
  const r = await page.evaluate(() => { const sh = st.days.filter(d => /Shoulders|Push/.test(d[0])); return { sh: sh.map(d => [d[0], d[2].includes('Plate Loaded Shoulder Press'), d[2].indexOf('Plate Loaded Shoulder Press') === d[2].indexOf('Landmine Shoulder Press') + 1 || d[2].indexOf('Landmine Shoulder Press') < 0]), custom: JSON.stringify(st.customSplits).includes('Plate Loaded Shoulder Press'), hist: st.history.length }; });
  ok(r.sh.length > 0 && r.sh.every(x => x[1] && x[2]), 'every shoulder / push day has it in the extras (next to Landmine Shoulder Press)', r);
  ok(r.custom, 'saved custom splits get it too', r);
  ok(r.hist === 1, 'workout history untouched', r);
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(400);
  ok(await page.evaluate(() => st.days.every(d => !Array.isArray(d[2]) || d[2].filter(x => x === 'Plate Loaded Shoulder Press').length <= 1)), 'not added twice on later launches');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
