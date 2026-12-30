// Browser check (1.5): home switches (Stick Week, Chill Mode), Chill Mode PPL split, sign-in welcome.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': f.endsWith('.svg') ? 'image/svg+xml' : f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8785, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-GB' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, tips: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  await page.goto('http://127.0.0.1:8785/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  // Fresh launch: Home must show the Stick Week / Chill Mode bar without tapping Home first.
  const fresh = await S(() => ({ bar: !!document.querySelector('#screen .zagModeBar'), stick: !!document.querySelector('#screen .zagStickSwitch'), chill: !!document.querySelector('#screen .zagChillSwitch'), before: (() => { const b = document.querySelector('#screen .zagModeBar'); return !!b && !!b.previousElementSibling && b.previousElementSibling.classList.contains('zagHomeCards'); })() }));
  ok(fresh.bar && fresh.stick && fresh.chill && fresh.before, 'switch bar shows on Home straight after the app opens, under the 4 info buttons', fresh);
  const reloaded = await (async () => { await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(500); return S(() => document.querySelectorAll('#screen .zagModeBar').length); })();
  ok(reloaded === 1, 'exactly one bar after a reload (no duplicates)', reloaded);

  await S(() => { st.max['Bench Press Flat'] = 100; st.max['Barbell Row'] = 90; st.max['Squats'] = 140; st.max['Leg Extension'] = 60; save(); home(); });
  const bar = await S(() => { const sc = document.getElementById('screen'), b = sc.querySelector('.zagModeBar'), cards = sc.querySelector('.zagHomeCards'), streak = sc.querySelector('.streakWidget,.streakCard,[class*=streak]'); return { has: !!b, after: !!(cards && b && (cards.compareDocumentPosition(b) & 4)), txt: b && b.textContent }; });
  ok(bar.has && bar.after && /Stick Week/.test(bar.txt) && /Chill Mode/.test(bar.txt) && /Switch to select your exercises/.test(bar.txt), 'home bar under the info buttons with Stick Week and Chill Mode switches', bar);
  const before = await S(() => JSON.stringify({ days: st.days, name: st.splitName, day: st.day, stick: st.stickWeek }));
  // Stick Week switch
  await S(() => document.querySelector('.zagStickSwitch').click());
  await S(() => document.querySelector('.zagStickOpt:not(.super)').click());
  ok(await S(() => st.stickWeek === true && document.querySelector('.zagStickSwitch').classList.contains('on')), 'Stick Week switch turns Stick Week on (same setting as Settings)');
  await S(() => document.querySelector('.zagStickSwitch').click());
  ok(await S(() => st.stickWeek === false), 'and off again');
  // Chill picker
  await S(() => { st.day = 3; save(); document.querySelector('.zagChillSwitch').click(); });
  const pk = await S(() => ({ title: document.querySelector('#modalRoot h2')?.textContent, groups: [...document.querySelectorAll('.zagChillGroup')].map(e => e.textContent), chips: document.querySelectorAll('.zagChillChip').length, seg: [...document.querySelectorAll('.zagChillSeg b')].map(e => e.textContent) }));
  ok(pk.title === 'Chill Mode' && JSON.stringify(pk.groups) === '["PUSH DAY","PULL DAY","LEGS DAY"]' && pk.chips > 90 && JSON.stringify(pk.seg) === '["Week","Stick"]', 'picker: list of every exercise by Push / Pull / Legs and a Week / Stick choice', pk);
  ok(await S(() => !zagChillOn()), 'opening the picker alone does not change the split');
  await S(() => { zagChillStart(); });
  ok(await S(() => /Pick at least one/.test(document.getElementById('zagChillMsg').textContent)), 'needs at least one exercise');
  await S(() => { zagChillSearch('bench press flat'); });
  ok(await S(() => document.querySelectorAll('.zagChillChip').length === 1), 'search filters the list');
  await S(() => { zagChillSearch(''); ['Bench Press Flat', 'Pin Machine Lateral Raise', 'Barbell Row', 'Squats', 'Leg Extension'].forEach(x => document.querySelector(`.zagChillChip[data-ex="${x}"]`).click()); zagChillStart(); });
  const ch = await S(() => ({ name: st.splitName, days: st.days.map(d => [d[0], d[1]]), stick: st.stickWeek, title: document.querySelector('.title h1').textContent, bar: document.querySelector('.zagChillSwitch').classList.contains('on'), edit: !!document.querySelector('.zagChillEdit') }));
  ok(ch.name === 'Chill Mode' && JSON.stringify(ch.days) === JSON.stringify([['Push', ['Pin Machine Lateral Raise', 'Bench Press Flat']], ['Pull', ['Barbell Row']], ['Legs', ['Leg Extension', 'Squats']]]), 'workout split becomes Push / Pull / Legs with only the chosen exercises', ch.days);
  ok(ch.stick === false && ch.title === 'Chill Mode' && ch.bar && ch.edit, 'Week chosen: 8-week progression, switch shows On with "Change my exercises"', ch);
  ok(await S(() => !!st.chillGoat && st.chillGoat.days.length === 14), 'the Goat split is kept safely while Chill Mode is on');
  // Workout: only the chosen exercises; log one of them only
  await S(() => { st.day = 0; save(); workout(); });
  ok(await S(() => [...document.querySelectorAll('.exercise .name')].map(e => e.textContent).join('|') === 'Pin Machine Lateral Raise|Bench Press Flat'), 'Push day shows just the chosen push exercises');
  const w0 = await S(() => zagDaySlots(0).map(x => x.w));
  await S(() => { const ts = sets('Bench Press Flat', zagSlotWeek(0, 1)); st.draft[k('Bench Press Flat', ts.length - 1, 0)] = { kg: 80, r: 5, done: true }; save(); finish(); document.querySelector('.streakOverlay')?.remove(); });
  const after = await S(() => ({ h: st.history[0] && st.history[0].sets.map(x => x.exercise), w: zagDaySlots(0).map(x => x.w) }));
  const nx = w => w >= 8 ? 1 : w + 1;
  ok(JSON.stringify(after.h) === '["Bench Press Flat"]', 'finishing with just one exercise logged works and saves to history (counts for groups/PBs)', after);
  ok(JSON.stringify(after.w) === JSON.stringify([w0[0], nx(w0[1])]), 'only the exercise you logged moves on a week', after.w);
  // Change exercises keeps positions
  await S(() => { zagChillPicker(); document.querySelector('.zagChillChip[data-ex="Dumbbell Row"]').click(); zagChillStart(); });
  ok(await S(a => JSON.stringify(st.days[1][1]) === '["Barbell Row","Dumbbell Row"]' && JSON.stringify(zagDaySlots(0).map(x => x.w)) === a, JSON.stringify(after.w)), 'changing exercises keeps your weeks', await S(() => [st.days[1][1], zagDaySlots(0).map(x => x.w)]));
  // Stick mode via picker
  await S(() => { zagChillPicker(); zagChillMode('stick'); zagChillStart(); });
  ok(await S(() => st.stickWeek === true && st.chill.mode === 'stick'), 'Stick chosen: just keep track (Stick Week)');
  // Off: Goat split back exactly
  await S(() => document.querySelector('.zagChillSwitch').click());
  const back = await S(() => JSON.stringify({ days: st.days, name: st.splitName, day: st.day, stick: st.stickWeek }));
  ok(back === before.replace('"day":0', '"day":3') || JSON.parse(back).name === 'The Goat Split' && JSON.stringify(JSON.parse(back).days) === JSON.stringify(JSON.parse(before).days) && JSON.parse(back).stick === false && JSON.parse(back).day === 3, 'switching off puts the Goat split, the day and Stick Week back exactly as they were');
  ok(await S(() => !st.chillGoat && st.chill.on === false && !document.querySelector('.zagChillSwitch').classList.contains('on') && st.history.length >= 1), 'history and PBs stay after switching off');
  ok(await S(() => JSON.stringify(st.chill.exercises).includes('Dumbbell Row')), 'your chosen exercises are remembered for next time');
  // Survives reload
  await S(() => { zagChillPicker(); zagChillStart(); });
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(500);
  await S(() => home());
  const rl = await S(() => ({ on: zagChillOn(), n: st.days.length, sw: document.querySelector('.zagChillSwitch')?.classList.contains('on') }));
  ok(rl.on && rl.n === 3 && rl.sw, 'Chill Mode stays on after the app restarts', rl);
  await S(() => zagChillOff());
  // Loading a saved split leaves chill mode cleanly
  await S(() => { zagChillPicker(); zagChillStart(); loadOriginal(); closeModal(); });
  ok(await S(() => !zagChillOn() && st.splitName === 'The Goat Split' && st.days.length === 14), 'loading a split from Edit Split leaves Chill Mode');
  // Sign-in welcome
  await S(() => { workout(); zagSignedInWelcome('kieron'); }); await page.waitForTimeout(300);
  const w = await S(() => ({ page: document.querySelector('.nav button.active')?.id, t: document.querySelector('#modalRoot')?.textContent }));
  ok(w.page === 'nav-home' && /Signed in as kieron/.test(w.t) && /Look for the flashing information buttons/.test(w.t), 'after signing in: Home page and the "look for the flashing information buttons" pop-up', w);
  ok(/zagSignedInWelcome\(data\.user/.test(fs.readFileSync(path.join(root, 'index.html'), 'utf8')), 'sign-in uses the welcome pop-up');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
