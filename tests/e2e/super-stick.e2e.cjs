// Browser check (1.5): Stick Week pop-up and Super Stick Week (1 working set + 1 back-off).
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const types = { '.svg': 'image/svg+xml', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8787, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8787/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  page.on('dialog', d => d.accept());
  await S(() => { st.stickWeek = false; st.superStick = false; st.day = 0; const ex = zagEffectiveMains()[0]; st.max[ex] = 100; st.repsAtMax[ex] = 3; save(); home(); });
  await page.click('.zagStickSwitch'); await page.waitForTimeout(150);
  const pop = await S(() => ({ txt: document.getElementById('modalRoot').textContent, stick: st.stickWeek }));
  ok(/Super Stick Week/.test(pop.txt) && /Stick Week/.test(pop.txt) && pop.stick === false, 'switching Stick Week on asks which kind (nothing changes yet)', pop);
  await page.click('.zagStickOpt.super'); await page.waitForTimeout(150);
  const a = await S(() => ({ stick: st.stickWeek, sup: st.superStick, bar: document.querySelector('.zagStickSwitch').textContent, open: !!document.getElementById('modalRoot').textContent.trim() }));
  ok(a.stick && a.sup && /Super Stick/.test(a.bar) && /1 working set \+ 1 back-off/.test(a.bar) && !a.open, 'Super Stick Week on: Home switch says so, pop-up closed', a);
  await S(() => { workout(); toggleExerciseCard(0); });
  const rows = await S(() => [...document.querySelectorAll('#exercise-0 table tr')].slice(1).map(r => [...r.children].slice(0, 4).map(c => c.textContent.trim()).join('|')));
  ok(rows.length === 2 && rows[0] === 'PB|100|3|' && rows[1].startsWith('B|'), 'each exercise shows one working set at the max (beat your reps) and one back-off set', rows);
  const hdr = await S(() => [...document.querySelectorAll('#exercise-0 table tr:first-child th')].map(h => h.textContent.trim()));
  ok(!hdr.includes('%') && hdr[1] === 'TargetWeight', 'no % column in Super Stick Week', hdr);
  const ex2 = await S(() => document.querySelectorAll('#exercise-1 table tr').length - 1);
  ok(ex2 === 2, 'same on every exercise', ex2);
  // log the working set with more reps → new PB on finish
  await S(() => { const ex = zagEffectiveMains()[0]; const inputs = document.querySelectorAll('#exercise-0 table tr:nth-child(2) input'); inputs[0].value = '100'; inputs[0].dispatchEvent(new Event('change')); inputs[1].value = '5'; inputs[1].dispatchEvent(new Event('change')); });
  ok(await S(() => { const ex = zagEffectiveMains()[0]; return Object.keys(st.draft).some(k => k.includes('|' + ex + '|') && st.draft[k].kg == 100 && st.draft[k].r == 5); }), 'working set logs like any other set');
  // switch off: straight back to the 8-week plan
  await S(() => home()); await page.click('.zagStickSwitch'); await page.waitForTimeout(100);
  ok(await S(() => !st.stickWeek && !st.superStick && !document.getElementById('modalRoot').textContent.trim()), 'switching off goes straight back to the 8-week plan (no pop-up)');
  // normal Stick Week still the old layout, back-offs labelled B1..B4
  await page.click('.zagStickSwitch'); await page.waitForTimeout(100); await page.click('.zagStickOpt:not(.super)'); await page.waitForTimeout(100);
  const s2 = await S(() => { workout(); toggleExerciseCard(0); return [...document.querySelectorAll('#exercise-0 table tr')].slice(1).map(r => r.children[0].textContent.trim()); });
  const h2 = await S(() => [...document.querySelectorAll('#exercise-0 table tr:first-child th')].map(h => h.textContent.trim()));
  ok(h2[1] === '%', 'plain Stick Week keeps the % column', h2);
  ok(s2.join() === 'W1,W2,W3,W4,1,2,3,B1,B2,B3,B4', 'plain Stick Week unchanged (warm-ups, 3 PB sets, back-offs B1–B4)', s2);
  // Settings button opens the same choice
  await S(() => { st.stickWeek = false; st.superStick = false; save(); settings(); toggleStickWeek(); });
  ok(await S(() => /Super Stick Week/.test(document.getElementById('modalRoot').textContent)), 'Settings Stick Week button asks the same question');
  await S(() => zagStickChoose('super', 'settings'));
  ok(await S(() => document.querySelector('.stickWeekSwitch').textContent.trim() === 'Super'), 'Settings shows Super when it is on');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
