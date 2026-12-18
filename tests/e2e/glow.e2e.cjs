// First-run glow: How to, Tips, Zag Pro, GYM and the workout guide pulse until viewed.  node tests/e2e/glow.e2e.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; } r.end(fs.readFileSync(f)); });
let pass = 0, fail = 0; const ok = (c, l, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + l + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8795, '127.0.0.1', r));
  const browser = await chromium.launch();
  const open = async (init) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-GB' });
    await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
    await ctx.addInitScript(init || (() => {}));
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:8795/'); await page.waitForTimeout(1200);
    return { ctx, page, errors };
  };
  const glows = p => p.evaluate(() => { home(); return new Promise(r => setTimeout(() => { const g = s => !!document.querySelector(s + '.zagGlow'); const home_ = { howto: g('#zagPersistentInfo'), tips: g('.zagTipsCard'), pro: g('.zagProCard'), gymCard: g('.zagGymCard') }; workout(); setTimeout(() => r(Object.assign(home_, { gymBar: g('.zagGymBar'), guide: g('.zagGuideLaunch') })), 700); }, 700)); });

  console.log('A. Brand-new install');
  {
    const { ctx, page, errors } = await open(() => { localStorage.setItem('zagAccountGuideV2724', 'shown'); });
    const g = await glows(page);
    ok(g.howto && g.tips && g.pro && g.gymCard && g.gymBar && g.guide, 'everything glows on first open', g);
    const anim = await page.evaluate(() => getComputedStyle(document.querySelector('.zagGuideLaunch')).animationName);
    ok(anim === 'zagGlowPulse', 'the glow pulses', anim);
    // Tips: opening alone is not enough; the last page clears it.
    await page.evaluate(() => { zagOpenTips(); });
    await page.waitForTimeout(700);
    const tipsMid = await page.evaluate(() => !window.zagGlowSeen().tips);
    await page.evaluate(() => { zagTipIndex = zagTipImages.length - 1; zagRenderTip(); }); await page.waitForTimeout(700);
    await page.evaluate(() => zagCloseTips());
    // Zag Pro: opening clears it.
    await page.evaluate(() => openZagPro()); await page.waitForTimeout(700); await page.evaluate(() => closeZagPro());
    // Gym picker.
    await page.evaluate(() => { workout(); zagPickWorkoutGym(); }); await page.waitForTimeout(700); await page.evaluate(() => closeModal());
    // Workout guide to the last page.
    await page.evaluate(() => { zagOpenWorkoutGuide(); for (let i = 0; i < 30; i++) { if (/^Done/.test(document.getElementById('zgNext').textContent)) break; zagGuideMove(1); } }); await page.waitForTimeout(700);
    await page.evaluate(() => zagCloseWorkoutGuide());
    const part = await glows(page);
    ok(tipsMid && !part.tips && !part.pro && !part.gymCard && !part.gymBar && !part.guide && part.howto, 'tips (last page), Pro, gyms and the guide (last page) stop glowing; How to still glows', { tipsMid, part });
    // How to: to the last page.
    await page.evaluate(() => { home(); document.getElementById('zagPersistentInfo').click(); });
    await page.waitForTimeout(500);
    await page.evaluate(() => { const o = document.getElementById('zagInfoOverlayV6'); const s = [...o.querySelectorAll('.zagInfoSlide')]; s.forEach((x, i) => x.classList.toggle('active', i === s.length - 1)); });
    await page.waitForTimeout(700);
    const done = await glows(page);
    ok(!done.howto && !Object.values(done).some(Boolean), 'after How to reaches its last page nothing glows', done);
    // Stays off after reopening the app.
    await page.reload(); await page.waitForTimeout(1200);
    const again = await glows(page);
    ok(!Object.values(again).some(Boolean), 'stays off after reopening', again);
    // First sign-in: everything glows again (once).
    await page.evaluate(() => { zagSession = { user: { id: 'u1' } }; }); await page.waitForTimeout(800);
    const login = await glows(page);
    ok(Object.values(login).every(Boolean), 'first sign-in on this phone: everything glows again', login);
    ok(errors.length === 0, 'no script errors', errors);
    await ctx.close();
  }
  console.log('B. Existing user updating');
  {
    const { ctx, page, errors } = await open(() => { localStorage.setItem('zagAccountGuideV2724', 'shown'); if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); } });
    // Make this an existing user: saved data with history, then relaunch without the glow record.
    await page.evaluate(() => { st.history = [{ date: '01/12/2026, 10:00:00', day: 'Pull 1', sets: [{ exercise: 'Barbell Row', kg: 100, reps: 5 }] }]; save(); localStorage.removeItem('zagGlowSeenV1'); localStorage.removeItem('zagGlowLoginDoneV1'); });
    await page.reload(); await page.waitForTimeout(1200);
    const g = await glows(page);
    ok(!Object.values(g).some(Boolean), 'someone already using the app sees no glow after updating', g);
    await page.evaluate(() => { zagSession = { user: { id: 'u1' } }; }); await page.waitForTimeout(800);
    const g2 = await glows(page);
    ok(!Object.values(g2).some(Boolean), '...and their usual sign-in does not start it', g2);
    ok(errors.length === 0, 'no script errors', errors);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
