// Browser check (1.5): Cardio timer → Lock Screen / Dynamic Island Live Activity calls.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': f.endsWith('.svg') ? 'image/svg+xml' : f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8783, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-GB' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, tips: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {}
    window.__la = []; window.__url = null;
    window.ZagNativePlugins = { ZagLiveActivity: { start: async p => { window.__la.push(['start', p]); return { started: true }; }, end: async () => { window.__la.push(['end']); return { ended: true }; } },
      App: { addListener: (n, f) => { if (n === 'appUrlOpen') window.__url = f; }, getLaunchUrl: async () => ({}) } }; });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8783/', { waitUntil: 'load' }); await page.waitForTimeout(400);
  const S = (f, a) => page.evaluate(f, a);
  // Pretend to be the iPhone app from here on.
  await S(() => { window.Capacitor = { getPlatform: () => 'ios', isNativePlatform: () => true }; });
  await page.waitForTimeout(1600);
  let la = await S(() => window.__la);
  ok(la.length === 1 && la[0][0] === 'end', 'on launch with no timer running, any old Live Activity is cleared', la);
  await S(() => { window.__la = []; const c = zagCd(); c.side = 'casual'; c.casual.types = [{ type: 'run', mode: 'both', week: 1 }]; save(); cardioPage(); window.__la = []; });
  await S(() => { zagCdTimer('run'); });
  await page.waitForTimeout(50);
  la = await S(() => window.__la);
  ok(la.length === 1 && la[0][0] === 'start' && la[0][1].activity === 'Run' && la[0][1].icon === '🏃' && la[0][1].art === 'run' && la[0][1].detail === 'Training' && Math.abs(la[0][1].start - Date.now()) < 5000, 'pressing Start shows "Run · Training" with the run picture and the start time', la);
  await S(() => { save(); save(); }); await page.waitForTimeout(50);
  ok((await S(() => window.__la)).length === 1, 'other saves while the timer runs do not restart it');
  await S(() => { zagCdTimer('run'); }); await page.waitForTimeout(50);
  la = await S(() => window.__la);
  ok(la.length === 2 && la[1][0] === 'end', 'pressing Finish removes it', la);
  // Mission "Log this" timer
  await S(() => { window.__la = []; const c = zagCd(); c.mission = { event: '5k', date: '', days: 3, plan: [{ sessions: [{ day: 'Sun', t: 'Long run', d: '', f: 'run', km: 8 }] }], done: {} }; c.timer = { type: 'run', start: Date.now(), mission: { w: 1, i: 0 } }; save(); });
  await page.waitForTimeout(50);
  la = await S(() => window.__la);
  ok(la[0] && la[0][1].detail === 'Mission · Long run · 8 km', 'Mission timer shows the session and distance', la);
  // Group Beat it timer keeps the goal text
  await S(() => { window.__la = []; const c = zagCd(); c.timer = { type: 'run', start: Date.now() + 1, gc: { gid: 'g', idx: 0, goal: 'Run 5 km · beat 26:55' } }; save(); });
  await page.waitForTimeout(50);
  la = await S(() => window.__la);
  ok(la[0] && la[0][1].detail === 'Run 5 km · beat 26:55', 'Beat it timer shows the time to beat', la);
  await S(() => { zagCd().timer = null; save(); });
  // Tapping the Live Activity opens Cardio
  await S(() => { home(); window.__url && window.__url({ url: 'zagscience://cardio' }); });
  ok(await S(() => document.getElementById('nav-cardio').classList.contains('active')), 'tapping it opens the Cardio page');
  // Relaunch with a timer still running: re-shown
  await S(() => { const c = zagCd(); c.timer = { type: 'swim', start: Date.now() - 600000 }; localStorage.setItem('zagScienceV2', JSON.stringify(st)); });
  await page.reload({ waitUntil: 'load' }); await S(() => { window.Capacitor = { getPlatform: () => 'ios', isNativePlatform: () => true }; }); await page.waitForTimeout(1700);
  la = await S(() => window.__la);
  ok(la.some(x => x[0] === 'start' && x[1].activity === 'Swim'), 'reopening the app with a timer running shows it again', la);
  // Swift + build script wiring
  const rb = fs.readFileSync(path.join(root, 'native-widget/install.rb'), 'utf8'), cm = fs.readFileSync(path.join(root, 'codemagic.yaml'), 'utf8');
  const bundle = fs.readFileSync(path.join(root, 'zag_widget_starter/ZagStrengthWidget/ZagStrengthWidget.swift'), 'utf8');
  ok(/NSSupportsLiveActivities'\] = true/.test(rb) && /ZagLiveActivityPlugin'\]/.test(rb) && /ZagCardioActivity\.swift/.test(rb) && /ZagCardioLiveActivity\.swift/.test(rb), 'build script installs the plugin, the widget view, the shared data file and NSSupportsLiveActivities');
  ok((cm.match(/ZagLiveActivity: registerPlugin\('ZagLiveActivity'\)/g) || []).length === 2, 'both Codemagic workflows expose the plugin to the app');
  ok(/ZagCardioLiveActivity\(\)/.test(bundle), 'widget bundle includes the Live Activity');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
