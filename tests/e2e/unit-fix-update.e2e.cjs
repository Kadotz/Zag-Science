// Browser check (1.5): PB Logging Mistakes → wrong-unit converter, and the new-version pop-up.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const types = { '.svg': 'image/svg+xml', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8799, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true });
  let lookupVersion = '1.6';
  await ctx.route('**/*', r => { const u = r.request().url(); if (u.startsWith('https://itunes.apple.com/lookup')) return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ resultCount: 1, results: [{ version: lookupVersion, releaseNotes: 'Cardio tab\nLive Activity timer', trackViewUrl: 'https://apps.apple.com/app/id6821406634' }] }) }); return u.startsWith('http://127.0.0.1') ? r.continue() : r.abort(); });
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8799/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  page.on('dialog', d => d.accept());
  // ---------- wrong-unit converter ----------
  const setup = () => S(() => {
    const g = zagMainGymId();
    st.history = [
      { date: '2026-11-01T10:00:00Z', gym: g, sets: [{ exercise: 'Pin Machine Chest Press', kg: 100, reps: 8 }, { exercise: 'Barbell Row', kg: 60, reps: 8 }] },
      { date: '2026-11-08T10:00:00Z', gym: g, sets: [{ exercise: 'Pin Machine Chest Press', kg: 110, reps: 6 }] }
    ];
    st.max['Pin Machine Chest Press'] = 110; st.repsAtMax['Pin Machine Chest Press'] = 6; st.max['Barbell Row'] = 60;
    st.prHistory['Pin Machine Chest Press'] = [{ date: '2026-11-01T10:00:00Z', from: 0, to: 100, reps: 8 }, { date: '2026-11-08T10:00:00Z', from: 100, to: 110, reps: 6 }];
    zagGymMaps(g).stacks['Pin Machine Chest Press'] = { kg: [10, 20, 30], unit: 'kg', values: [10, 20, 30], at: 1 };
    localStorage.setItem(zagManualPBKey, JSON.stringify({ 'Pin Machine Chest Press': { kg: 110, reps: 6, at: 1 } }));
    save();
  });
  await setup();
  await S(() => { progressPage(); zagPBReview(); });
  ok(await S(() => !!document.querySelector('#modalRoot .zagUFBox') && /Logged in the wrong unit/.test(document.getElementById('modalRoot').textContent)), 'PB Logging Mistakes shows "Logged in the wrong unit?"');
  await S(() => zagUnitFixOpen());
  const opts = await S(() => [...document.querySelectorAll('#zagUFList .zagUFItem')].map(o => o.getAttribute('data-ex')));
  ok(opts.includes('Pin Machine Chest Press') && opts.includes('Barbell Row'), 'exercise list has the exercises with saved weights', opts);
  await page.fill('#zagUFSearch', 'chest pin');
  const found = await S(() => [...document.querySelectorAll('#zagUFList .zagUFItem')].map(o => o.getAttribute('data-ex')));
  ok(found.length === 1 && found[0] === 'Pin Machine Chest Press', 'search box filters the list (any word order)', found);
  await page.click('#zagUFList .zagUFItem');
  await page.fill('#zagUFSearch', '');
  ok(await S(() => document.querySelector('#zagUFList .zagUFItem[data-ex="Pin Machine Chest Press"]').classList.contains('on') && /1 selected/.test(document.getElementById('zagUFCount').textContent)), 'tapped exercise stays ticked after clearing the search');
  await page.check('input[name=zagUFDir][value=lb2kg]');
  const prev = await S(() => document.getElementById('zagUFPrev').textContent);
  ok(/2 workout sets/.test(prev) && /2 PB log lines/.test(prev) && /110 kg → 49\.9 kg/.test(prev), 'preview shows what will change', prev);
  await page.click('#zagUFGo'); await page.waitForTimeout(150);
  const a = await S(() => ({ sets: st.history.flatMap(h => h.sets).map(s => s.exercise + ':' + s.kg), max: st.max['Pin Machine Chest Press'], reps: st.repsAtMax['Pin Machine Chest Press'], pr: st.prHistory['Pin Machine Chest Press'].map(p => p.from + '>' + p.to), manual: JSON.parse(localStorage.getItem(zagManualPBKey))['Pin Machine Chest Press'].kg, stack: st.stacks['Pin Machine Chest Press'], txt: document.getElementById('modalRoot').textContent }));
  ok(a.sets.join() === 'Pin Machine Chest Press:45.359,Barbell Row:60,Pin Machine Chest Press:49.895', 'workout sets converted (pounds → kg), other exercises untouched', a.sets);
  ok(Math.abs(a.max - 49.895) < 0.001 && a.reps === 6 && Math.abs(a.manual - 49.895) < 0.001, 'max and typed-in max converted, reps kept', a);
  ok(a.pr.join() === '0>45.359,45.359>49.895', 'PB log converted', a.pr);
  ok(a.stack.unit === 'lb' && a.stack.values.join() === '10,20,30' && Math.abs(a.stack.kg[2] - 13.608) < 0.001, 'machine stack now read as pounds', a.stack);
  ok(/Max is now 49\.9 kg/.test(a.txt), 'confirmation shows the new max', a.txt);
  await S(() => save()); ok(await S(() => Math.abs(st.max['Pin Machine Chest Press'] - 49.895) < 0.001), 'conversion survives a save (typed-in max not put back)');
  // Undo
  await page.click('text=Undo'); await page.waitForTimeout(100);
  const u = await S(() => ({ sets: st.history.flatMap(h => h.sets).map(s => s.kg).join(), max: st.max['Pin Machine Chest Press'], manual: JSON.parse(localStorage.getItem(zagManualPBKey))['Pin Machine Chest Press'].kg, stack: st.stacks['Pin Machine Chest Press'].unit, pr: st.prHistory['Pin Machine Chest Press'].map(p => p.to).join() }));
  ok(u.sets === '100,60,110' && u.max === 110 && u.manual === 110 && u.stack === 'kg' && u.pr === '100,110', 'Undo puts everything back', u);
  // Several at once (one Undo for all)
  await S(() => zagUnitFixOpen());
  await page.click('#zagUFList .zagUFItem[data-ex="Pin Machine Chest Press"]'); await page.click('#zagUFList .zagUFItem[data-ex="Barbell Row"]');
  await page.check('input[name=zagUFDir][value=lb2kg]');
  ok(await S(() => /2 selected/.test(document.getElementById('zagUFCount').textContent) && /Convert 2 exercises/.test(document.getElementById('zagUFGo').textContent)), 'pick several exercises: button says Convert 2 exercises');
  await page.click('#zagUFGo'); await page.waitForTimeout(150);
  const mm = await S(() => ({ a: st.max['Pin Machine Chest Press'], b: st.max['Barbell Row'], txt: document.getElementById('modalRoot').textContent }));
  ok(Math.abs(mm.a - 49.895) < 0.001 && Math.abs(mm.b - 27.216) < 0.001 && /Barbell Row/.test(mm.txt), 'both exercises converted', mm);
  await page.click('text=Undo'); await page.waitForTimeout(100);
  ok(await S(() => st.max['Pin Machine Chest Press'] === 110 && st.max['Barbell Row'] === 60 && st.history[0].sets[1].kg === 60), 'one Undo puts both back');
  await S(() => closeModal());
  // Other direction
  const b = await S(() => { zagUnitFixApply(zagMainGymId(), 'Barbell Row', 'kg2lb'); return { kg: st.history[0].sets[1].kg, max: st.max['Barbell Row'] }; });
  ok(Math.abs(b.kg - 132.277) < 0.001 && Math.abs(b.max - 132.277) < 0.001, 'kilograms logged as pounds: multiplied by 2.2046', b);
  // ---------- update pop-up ----------
  await S(() => { closeModal(); window.ZagNativePlugins = { App: { getInfo: async () => ({ version: '1.5', build: '1150' }) } }; localStorage.removeItem('zagUpdateLater'); });
  ok(await S(() => zagVersionNewer('1.6', '1.5') && zagVersionNewer('1.10', '1.9') && !zagVersionNewer('1.5', '1.5') && !zagVersionNewer('1.4.9', '1.5') && zagVersionNewer('2', '1.9.9')), 'version comparison');
  const r1 = await S(() => zagCheckForUpdate(true)); await page.waitForTimeout(200);
  const pop = await S(() => document.getElementById('modalRoot').textContent);
  ok(r1 && r1.shown && /Update available/.test(pop) && /1\.6/.test(pop) && /You have 1\.5/.test(pop) && /Live Activity timer/.test(pop) && /Update now/.test(pop) && /Later/.test(pop), 'newer App Store version → pop-up with Update now / Later and what\'s new', { r1, pop });
  await page.click('button:has-text("Later")'); await page.waitForTimeout(100);
  ok(await S(() => !document.getElementById('modalRoot').textContent.trim()), 'Later closes it');
  await S(() => localStorage.removeItem('zagUpdateCheckedAt'));
  const r2 = await S(() => zagCheckForUpdate(false));
  ok(r2 === null, 'not shown in a normal web browser (iPhone app only)', r2);
  await S(() => { window.zagIsNativeIOS = () => true; localStorage.removeItem('zagUpdateCheckedAt'); });
  const r3 = await S(() => zagCheckForUpdate(false));
  ok(r3 && r3.shown === false, 'after Later, not asked again the same day', r3);
  lookupVersion = '1.5';
  await S(() => { localStorage.removeItem('zagUpdateCheckedAt'); localStorage.removeItem('zagUpdateLater'); });
  const r4 = await S(() => zagCheckForUpdate(false)); await page.waitForTimeout(100);
  const empty4 = await S(() => !document.getElementById('modalRoot').textContent.trim());
  ok(r4 && r4.shown === false && empty4, 'up to date → no pop-up', r4);
  const r5 = await S(() => zagCheckForUpdate(false));
  ok(r5 === null, 'checks at most every 12 hours', r5);
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
