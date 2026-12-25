// Browser check (1.5): Tips & Tricks = 12 tap-to-continue pictures.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const types = { '.svg': 'image/svg+xml', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8796, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8796/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  const imgs = await S(() => [...document.querySelectorAll('#zagTipsOverlay .zagTPSlide')].map(i => i.getAttribute('src')));
  ok(imgs.length === 12 && imgs.every((s, i) => s === `assets/images/tips-${String(i + 1).padStart(2, '0')}.webp`) && imgs.every(s => fs.existsSync(path.join(root, s))), '12 new tip pictures, in order, all in the app', imgs);
  ok(await S(() => !document.querySelector('#zagTipsOverlay [src*="tip-transparent"],#zagTipsOverlay [src*="tip-00"],#zagTipsOverlay .zagOverlayControls,#zagTipPrev') && zagTipImages.length === 12), 'old tip pages and Previous / Next / X are gone');
  await page.click('.zagTipsCard'); await page.waitForTimeout(400);
  const a = await S(() => { const f = document.getElementById('zagTPFrame').getBoundingClientRect(); return { open: document.getElementById('zagTipsOverlay').classList.contains('open'), i: zagTipsPage(), h: Math.round(f.height) }; });
  ok(a.open && a.i === 0 && a.h >= 800, 'Tips & Tricks opens tip 1 full screen', a);
  await page.screenshot({ path: '/tmp/tips1.png' });
  await page.mouse.click(195, 500); await page.waitForTimeout(60);
  ok(await S(() => zagTipsPage()) === 1, 'tap: next tip');
  await page.mouse.click(195, 500); await page.waitForTimeout(60); await page.screenshot({ path: '/tmp/tips3.png' });
  await S(() => { const o = document.getElementById('zagTipsOverlay'); const t = x => [new Touch({ identifier: 1, target: o, clientX: x, clientY: 400 })]; o.dispatchEvent(new TouchEvent('touchstart', { touches: t(60), changedTouches: t(60), bubbles: true })); o.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: t(260), bubbles: true })); });
  ok(await S(() => zagTipsPage()) === 1, 'swipe right: back a tip');
  const sk = await S(() => { const r = document.getElementById('zagTPSkip').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  ok(sk[0] > 320 && sk[1] > 50 && sk[1] < 110, 'Skip hit area over the drawn Skip', sk);
  await page.mouse.click(sk[0], sk[1]); await page.waitForTimeout(60);
  ok(await S(() => !document.getElementById('zagTipsOverlay').classList.contains('open')), 'Skip closes Tips & Tricks');
  ok(await S(() => !JSON.parse(localStorage.getItem('zagGlowSeenV1')).tips), 'skipping early keeps Tips glowing');
  await page.click('.zagTipsCard'); await page.waitForTimeout(150);
  ok(await S(() => zagTipsPage()) === 0, 'reopens at tip 1');
  for (let i = 0; i < 11; i++) { await page.mouse.click(195, 500); await page.waitForTimeout(30); }
  ok(await S(() => zagTipsPage()) === 11, 'reaches tip 12');
  await page.waitForTimeout(900);
  ok(await S(() => !!JSON.parse(localStorage.getItem('zagGlowSeenV1')).tips), 'reaching the last tip stops Tips glowing');
  await page.mouse.click(195, 500); await page.waitForTimeout(60);
  ok(await S(() => !document.getElementById('zagTipsOverlay').classList.contains('open')), 'tapping the last tip closes it');
  // How-to still independent
  await page.click('#zagPersistentInfo'); await page.waitForTimeout(150);
  ok(await S(() => document.getElementById('zagInfoOverlayV6').classList.contains('open') && !document.getElementById('zagTipsOverlay').classList.contains('open')), 'How-to still opens on its own');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
