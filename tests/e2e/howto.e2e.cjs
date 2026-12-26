// Browser check (1.5): How to Zag Science = 12 tap-to-continue pictures.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const types = { '.svg': 'image/svg+xml', '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8795, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ tips: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:8795/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  const imgs = await S(() => [...document.querySelectorAll('#zagInfoOverlayV6 .zagInfoSlide img')].map(i => i.getAttribute('src')));
  ok(imgs.length === 12 && imgs.every((s, i) => s === `assets/images/howto-${String(i + 1).padStart(2, '0')}.webp`), '12 new How-to pictures, in order', imgs);
  ok(imgs.every(s => fs.existsSync(path.join(root, s))), 'all 12 picture files are in the app');
  ok(await S(() => !document.querySelector('#zagInfoOverlayV6 img[src*="guide-transparent"],#zagInfoOverlayV6 [style*="guide-transparent"]')), 'the old How-to pages are gone');
  await page.click('#zagPersistentInfo'); await page.waitForTimeout(300);
  let st1 = await S(() => { const o = document.getElementById('zagInfoOverlayV6'), f = document.getElementById('zagHTFrame').getBoundingClientRect(); return { open: o.classList.contains('open'), page: zagHowToPage(), full: f.height >= 800, ctrls: getComputedStyle(o.querySelector('.zagOverlayControls') || document.body).display, img: document.querySelector('#zagHTFrame .zagInfoSlide.active img').complete }; });
  ok(st1.open && st1.page === 0 && st1.full && st1.ctrls !== 'flex', 'tapping the How-to book opens picture 1 full screen (no old Previous / Next / X)', st1);
  await page.mouse.click(195, 400); await page.waitForTimeout(80);
  ok(await S(() => zagHowToPage()) === 1, 'tap the screen: picture 2');
  for (let i = 0; i < 4; i++) { await page.mouse.click(195, 600); await page.waitForTimeout(40); }
  ok(await S(() => zagHowToPage()) === 5, 'keeps going one picture per tap', await S(() => zagHowToPage()));
  // swipe right = back
  const sw = async (x1, x2) => S(([a, b]) => { const o = document.getElementById('zagInfoOverlayV6'); const t = (x) => [new Touch({ identifier: 1, target: o, clientX: x, clientY: 400 })]; o.dispatchEvent(new TouchEvent('touchstart', { touches: t(a), changedTouches: t(a), bubbles: true })); o.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: t(b), bubbles: true })); }, [x1, x2]);
  await sw(60, 260); await page.waitForTimeout(50);
  ok(await S(() => zagHowToPage()) === 4, 'swipe right goes back a picture');
  // Skip (top right)
  const skip = await S(() => { const r = document.getElementById('zagInfoCloseTop').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  ok(skip[0] > 300 && skip[1] > 50 && skip[1] < 110, 'Skip sits over the drawn Skip button', skip);
  await page.mouse.click(skip[0], skip[1]); await page.waitForTimeout(80);
  ok(await S(() => !document.getElementById('zagInfoOverlayV6').classList.contains('open')), 'Skip closes the guide');
  ok(await S(() => !JSON.parse(localStorage.getItem('zagGlowSeenV1')).howto), 'skipping early keeps the How-to book glowing');
  // reopen starts at 1, go to the end
  await page.click('#zagPersistentInfo'); await page.waitForTimeout(100);
  ok(await S(() => zagHowToPage()) === 0, 'reopening starts from picture 1');
  for (let i = 0; i < 11; i++) { await page.mouse.click(195, 500); await page.waitForTimeout(30); }
  ok(await S(() => zagHowToPage()) === 11, 'reaches picture 12 (LET\'S GO)', await S(() => [zagHowToPage(), document.getElementById('zagInfoOverlayV6').className]));
  await page.waitForTimeout(900);
  ok(await S(() => !!JSON.parse(localStorage.getItem('zagGlowSeenV1')).howto), 'reaching the last picture stops the How-to book glowing');
  await page.mouse.click(195, 810); await page.waitForTimeout(80);
  ok(await S(() => !document.getElementById('zagInfoOverlayV6').classList.contains('open')), 'tapping LET\'S GO closes the guide');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
