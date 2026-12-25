// Browser check (1.5): group PBs take free-weight maxes from any gym; machines stay main-gym only.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8788, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ serviceWorkers: 'block', locale: 'en-GB' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8788/', { waitUntil: 'load' }); await page.waitForTimeout(400);
  const S = (f, a) => page.evaluate(f, a);
  const free = await S(() => ['Bench Press Flat', 'Dumbbell Flat Chest Press', 'Barbell Row', 'Weighted Tricep Dips', 'Weighted Lat Pull Up', 'Squats', 'Deadlift', 'Close Grip Bench Press', 'Dumbbell Standing Bicep Curl'].map(zagIsFreeWeight));
  ok(free.every(Boolean), 'dumbbell, barbell, bench and weighted dips / pull ups count as free weights', free);
  const mach = await S(() => ['Pin Machine Flat Chest Press', 'Plate Loaded Row', 'Cable Rope Bicep Curl', 'Smith Incline Chest Press', 'Smith Shrug', 'Leg Extension', 'Hack Squat', 'Pin Machine Leg Press', 'Advanced Lat Pulldown', 'Cable EZ Bar Tricep Extension'].map(zagIsFreeWeight));
  ok(mach.every(x => !x), 'machines, cables and Smith do not', mach);
  const vals = await S(() => {
    st.max = { 'Bench Press Flat': 100, 'Pin Machine Flat Chest Press': 90, 'Dumbbell Row': 40 };
    st.gyms = { list: [{ id: 'g1', name: 'Main Gym' }, { id: 'g2', name: 'Holiday Gym' }], main: 'g1', next: 3 };
    zagGymStore('g2').max['Bench Press Flat'] = 110; zagGymStore('g2').max['Pin Machine Flat Chest Press'] = 120;
    zagGymStore('g2').max['Dumbbell Row'] = 35; zagGymStore('g2').max['Weighted Tricep Dips'] = 30; zagGymStore('g2').max['Cable Chest Fly'] = 50;
    return zagCurrentPBValues();
  });
  ok(vals['Bench Press Flat'] === 110, 'a heavier bench at another gym counts for groups', vals);
  ok(vals['Pin Machine Flat Chest Press'] === 90, 'a machine PB at another gym does not', vals);
  ok(vals['Dumbbell Row'] === 40, 'the main gym still wins when it is heavier', vals);
  ok(vals['Weighted Tricep Dips'] === 30 && vals['Cable Chest Fly'] === undefined, 'free weight only done at another gym counts; cable only there does not', vals);
  ok(await S(() => st.max['Bench Press Flat'] === 100 && zagGymStore('g2').max['Bench Press Flat'] === 110), 'each gym keeps its own Maxes page unchanged');
  const queued = await S(() => { let n = 0; const o = zagQueuePublishPBs; window.zagQueuePublishPBs = zagQueuePublishPBs = () => n++; zagGymRecordPB('g2', 'Barbell Row', 200, 1); const a = n; zagGymRecordPB('g2', 'Pin Machine Lateral Raise', 200, 1); return [a, n]; });
  ok(queued[0] === 1 && queued[1] === 1, 'a free-weight PB at another gym updates groups straight away (machine PB does not)', queued);
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
