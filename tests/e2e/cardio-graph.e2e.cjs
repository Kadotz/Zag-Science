// Browser check (1.5): cardio activities on the Progress graph (Distance, Speed/Pace, Time over a distance, Heart rate).
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const types = { '.svg': 'image/svg+xml', '.html': 'text/html', '.js': 'text/javascript' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8781, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 1500 }, serviceWorkers: 'block', locale: 'en-GB' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, tips: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8781/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  await S(() => { window.zagApplyVerifiedEntitlement && window.zagApplyVerifiedEntitlement({ verified: true, active: true }); window.zagProEntitled = true;
    const d = n => { const x = new Date(); x.setDate(x.getDate() - n); x.setHours(9, 0, 0, 0); return x.toISOString(); };
    const c = zagCd(); c.sessions = [
      { id: 'a', type: 'run', dist: 5, time: 1800, date: d(60), hr: { avg: 150 } },
      { id: 'b', type: 'run', dist: 6, time: 2100, date: d(40), hr: { avg: 155 } },
      { id: 'c', type: 'run', dist: 5.2, time: 1680, date: d(20) },
      { id: 'd', type: 'run', dist: 3, time: 840, date: d(10), hr: { avg: 162 } },
      { id: 'e', type: 'run', dist: 10, time: 3300, date: d(3), hr: { avg: 158 } },
      { id: 's', type: 'swim', dist: 800, time: 960, date: d(5) }];
    save(); progressPage(); });
  const opts = await S(() => [...document.querySelector('select[aria-label="Exercise"]').options].map(o => o.value));
  ok(opts.includes('__cd:run') && opts.includes('__cd:swim') && !opts.includes('__cd:bike'), 'graph dropdown lists the cardio activities you have logged', opts.filter(o => o.startsWith('__cd')));
  ok(opts[0] === 'all' && opts[1] === '__bodyweight' && opts.includes('Bench Press Flat') !== undefined, 'weights options are still there');
  await S(() => { const s = document.querySelector('select[aria-label="Exercise"]'); s.value = '__cd:run'; s.onchange(); });
  let g = await S(() => ({ h: document.querySelector('.pagecard h2')?.textContent, dots: document.querySelectorAll('#zagStrengthChartContainer circle').length, show: [...document.querySelector('select[aria-label="Show"]').options].map(o => o.textContent), sel: document.querySelector('select[aria-label="Exercise"]').value, txt: document.getElementById('zagStrengthChartContainer').textContent }));
  ok(g.h === 'Cardio Progress' && g.sel === '__cd:run', 'choosing Run switches to the Cardio Progress graph', g);
  ok(JSON.stringify(g.show) === '["Distance","Speed","Time over a distance","Heart rate"]', 'Show: Distance, Speed, Time over a distance, Heart rate', g.show);
  ok(g.dots === 5 && / km/.test(g.txt), "Distance: one point per run, scale in km", g);
  const pbs = await S(() => zagCardioGraphPoints('run', 'distance', 0, 'all', 'workout').points.map(p => p.pb));
  ok(JSON.stringify(pbs) === '[true,true,false,false,true]', 'distance PBs marked (5, 6, then 10 km)', pbs);
  // Time over 5 km
  await S(() => { window.zagCdGraphMetric = 'time'; progressPage(); });
  const t5 = await S(() => ({ dist: document.querySelector('select[aria-label="Distance"]').value, pts: zagCardioGraphPoints('run', 'time', 5, 'all', 'workout').points.map(p => Math.round(p.v)) }));
  ok(JSON.stringify(t5.pts) === '[1800,1750,1615,1650]', 'Time over 5 km: only runs of 5 km+ count, timed at their pace (30:00, 29:10, 26:55, 27:30)', t5);
  ok(t5.dist === '10', 'distance picker defaults to the longest race distance you have done', t5.dist);
  const fasterHigher = await S(() => { window.zagCdGraphDist = 5; progressPage(); const c = [...document.querySelectorAll('#zagStrengthChartContainer circle')].map(e => Number(e.getAttribute('cy'))); return c; });
  ok(fasterHigher[2] < fasterHigher[0], 'faster times are drawn higher up the graph', fasterHigher);
  // Heart rate skips sessions without HR
  const hr = await S(() => zagCardioGraphPoints('run', 'hr', 0, 'all', 'workout').points.map(p => p.v));
  ok(JSON.stringify(hr) === '[150,155,162,158]', 'Heart rate: only sessions with watch heart rate', hr);
  // Period + weekly interval
  const p1 = await S(() => zagCardioGraphPoints('run', 'distance', 0, '1m', 'workout').points.length);
  ok(p1 === 3, 'Last month shows only the last month', p1);
  const wk = await S(() => zagCardioGraphPoints('run', 'speed', 0, 'all', 'month').points.length);
  ok(wk >= 2 && wk <= 3, 'Monthly interval groups sessions (best per month)', wk);
  // Swim: pace and metres
  await S(() => { window.zagStrengthExercise = '__cd:swim'; window.zagCdGraphMetric = 'speed'; progressPage(); });
  const sw = await S(() => ({ show: [...document.querySelector('select[aria-label="Show"]').options].map(o => o.textContent), txt: document.getElementById('zagStrengthChartContainer').textContent }));
  ok(sw.show[1] === 'Pace' && /\/100m/.test(sw.txt), 'Swim shows pace per 100 m', sw);
  // Back to weights
  await S(() => { const s = document.querySelector('select[aria-label="Exercise"]'); s.value = 'all'; s.onchange(); });
  ok(await S(() => document.querySelector('.pagecard h2')?.textContent === 'Strength Progress' && !!document.querySelector('select[aria-label="Exercise"] optgroup[label="Cardio"]')), 'switching back shows Strength Progress with the Cardio group still in the list');
  // No cardio logged -> no Cardio group
  await S(() => { zagCd().sessions = []; save(); progressPage(); });
  ok(await S(() => !document.querySelector('optgroup[label="Cardio"]')), 'no cardio logged: no Cardio options');
  await S(() => { window.zagStrengthExercise = '__cd:run'; progressPage(); });
  ok(await S(() => document.querySelector('.pagecard h2')?.textContent === 'Strength Progress'), 'a stale cardio choice falls back to Overall strength');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
