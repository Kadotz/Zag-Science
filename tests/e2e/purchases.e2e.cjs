// Browser check of the Zag Pro purchase flow with a fake native StoreKit plugin.
// NOT part of `npm test` (needs Playwright):  node tests/e2e/purchases.e2e.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
// Fake native layer: StoreKit plugin plus inert notification plugins.
const fake = ({ entitled = null, eligible = true, restoreFinds = null } = {}) => `
 try { localStorage.setItem('zagAccountGuideV2724', 'shown'); } catch (_) {}
 window.__ent = ${JSON.stringify(entitled || { active: false, verified: true })};
 window.__calls = [];
 const listeners = {};
 window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', registerPlugin: () => ({}) };
 window.ZagNativePlugins = {
  LocalNotifications: { checkPermissions: async () => ({ display: 'denied' }), requestPermissions: async () => ({ display: 'denied' }), getPending: async () => ({ notifications: [] }), addListener: () => {} },
  PushNotifications: null,
  ZagPurchases: {
   products: async () => { window.__calls.push('products'); return { products: [
     { id: 'com.zagscience.app.pro.monthly', displayPrice: '£1.99', period: '1 month', ${eligible ? "introOffer: { displayPrice: '£0.00', period: '1 month', free: true }" : ''} },
     { id: 'com.zagscience.app.pro.lifetime', displayPrice: '£9.99' } ] }; },
   entitlement: async () => { window.__calls.push('entitlement'); return window.__ent; },
   purchase: async ({ productId }) => { window.__calls.push('purchase:' + productId); if (window.__cancel) return { outcome: 'cancelled' };
     window.__ent = { active: true, verified: true, productId, lifetime: productId.endsWith('lifetime'), expiresAt: productId.endsWith('lifetime') ? undefined : Date.now() + 30 * 864e5 };
     return { ...window.__ent, outcome: 'purchased' }; },
   restore: async () => { window.__calls.push('restore'); if (${JSON.stringify(restoreFinds)}) window.__ent = ${JSON.stringify(restoreFinds)}; return window.__ent; },
   manageSubscriptions: async () => { window.__calls.push('manage'); },
   addListener: (n, f) => { listeners[n] = f; },
  } };
 window.__fire = s => listeners.entitlementChanged && listeners.entitlementChanged(s);`;
(async () => {
  await new Promise(r => server.listen(8767, '127.0.0.1', r));
  const browser = await chromium.launch();
  async function open(opts, keepStore) {
    const ctx = keepStore || await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    if (!keepStore) await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
    const page = await ctx.newPage(); const errors = [], dialogs = [];
    page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => { dialogs.push(d.message()); d.accept().catch(() => {}); });
    if (opts) await page.addInitScript(fake(opts));
    await page.goto('http://127.0.0.1:8767/', { waitUntil: 'load' });
    await page.evaluate(() => { localStorage.setItem('zagAccountGuideV2724', 'shown'); });
    await page.waitForTimeout(500);
    return { ctx, page, errors, dialogs };
  }
  const S = (p, f, a) => p.evaluate(f, a);
  const plans = p => S(p, () => (document.getElementById('zagProPlans') || {}).innerText || '');

  console.log('A. Free user, eligible for the trial');
  { const { ctx, page, errors } = await open({});
    ok(await S(page, () => window.zagProEntitled === false && window.zagVerifiedProEntitled === false), 'starts as Free');
    await S(page, () => openZagPro()); await page.waitForTimeout(300);
    const t = await plans(page);
    ok(/£1\.99 \/ month/.test(t) && /First month FREE · then £1\.99\/month/.test(t) && /£9\.99 LIFETIME/.test(t), 'Apple prices and trial shown', t);
    ok(/Restore Purchases/.test(t) && /auto-renewing subscription/.test(t) && /After the 1-month free trial/.test(t) && /Terms of Use/.test(t) && /Privacy Policy/.test(t), 'restore button, renewal terms and links shown');
    await page.screenshot({ path: process.env.ZAG_SHOT || '/dev/null' }).catch(() => {});
    await S(page, () => { window.__cancel = true; }); await S(page, () => zagPurchase('monthly')); await page.waitForTimeout(200);
    ok(await S(page, () => window.zagProEntitled === false && document.getElementById('zagProOverlay').classList.contains('open')), 'cancelling leaves the user on Free with the paywall open');
    await S(page, () => { window.__cancel = false; }); await S(page, () => zagPurchase('monthly')); await page.waitForTimeout(300);
    ok(await S(page, () => window.zagVerifiedProEntitled === true && window.zagProEntitled === true && window.zagRequirePro() === true), 'monthly purchase unlocks Pro');
    ok(await S(page, () => /Welcome to Zag Pro/.test(document.getElementById('modalRoot').innerText) && !document.getElementById('zagProOverlay').classList.contains('open')), 'welcome message, paywall closed');
    await S(page, () => { closeModal(); settings(); });
    await page.waitForTimeout(200); const stx = await S(page, () => document.getElementById('screen').textContent.replace(/\s+/g, ' ').slice(0, 600));
    ok(/Zag Pro Monthly · renews or ends/.test(stx), 'Settings shows the subscription', stx);
    // Apple reports the subscription ended (expired or refunded).
    await S(page, () => window.__fire({ active: false, verified: true })); await page.waitForTimeout(200);
    ok(await S(page, () => window.zagProEntitled === false && window.zagVerifiedProEntitled === false), 'Pro removed when Apple says the subscription ended');
    ok(await S(page, () => /Status\s*Free/.test(document.getElementById('screen').textContent)), 'Settings redrawn as Free');
    ok(errors.length === 0, 'no script errors', errors);
    await ctx.close(); }

  console.log('B. Not eligible for the trial; restore');
  { const { ctx, page, errors } = await open({ eligible: false, restoreFinds: { active: true, verified: true, productId: 'com.zagscience.app.pro.lifetime', lifetime: true } });
    await S(page, () => openZagPro()); await page.waitForTimeout(300);
    const t = await plans(page);
    ok(!/FREE/.test(t) && /Cancel anytime/.test(t) && !/After the/.test(t), 'no free trial advertised to an ineligible user', t);
    await S(page, () => zagRestorePurchases()); await page.waitForTimeout(300);
    const rs = await S(page, () => ({ v: window.zagVerifiedProEntitled, m: document.getElementById('modalRoot').innerText, calls: window.__calls, ent: window.__ent }));
    ok(rs.v === true && /Zag Pro is active/.test(rs.m), 'restore finds lifetime and unlocks Pro', rs);
    await S(page, () => { closeModal(); openZagPro(); }); await page.waitForTimeout(200);
    ok(/You have Zag Pro/.test(await plans(page)) && /Zag Pro Lifetime/.test(await plans(page)), 'paywall shows owned lifetime');
    ok(errors.length === 0, 'no script errors', errors);
    await ctx.close(); }

  console.log('C. Restore with nothing to restore; relaunch uses the last Apple answer until Apple replies');
  { const { ctx, page, errors } = await open({});
    await S(page, () => zagRestorePurchases()); await page.waitForTimeout(300);
    ok(await S(page, () => window.zagProEntitled === false && /No Zag Pro purchase was found/.test(document.getElementById('modalRoot').innerText)), 'nothing found message, still Free');
    await S(page, () => localStorage.setItem('zagProEntitlementCacheV1', JSON.stringify({ active: true, lifetime: true, at: 1 })));
    const p2 = await ctx.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(e.message));
    await p2.addInitScript(fake({ entitled: { active: false, verified: true } }) + ';window.ZagNativePlugins.ZagPurchases.entitlement=()=>new Promise(r=>setTimeout(()=>r({active:false,verified:true}),1500));');
    await p2.goto('http://127.0.0.1:8767/', { waitUntil: 'load' }); await p2.waitForTimeout(300);
    ok(await S(p2, () => window.zagProEntitled === true), 'cached Apple answer used straight away on launch');
    await p2.waitForTimeout(1800);
    ok(await S(p2, () => window.zagProEntitled === false), 'Apple\'s fresh answer replaces the cache');
    ok(errors.length === 0 && e2.length === 0, 'no script errors', errors.concat(e2));
    await ctx.close(); }

  console.log('D. Web (no native plugin)');
  { const { ctx, page, errors, dialogs } = await open(null);
    await S(page, () => openZagPro()); await page.waitForTimeout(200);
    ok(/£1\.99 \/ month/.test(await plans(page)), 'paywall still renders');
    await S(page, () => zagPurchase('monthly')); await page.waitForTimeout(100);
    ok(dialogs.some(d => /iPhone app/.test(d)) && await S(page, () => window.zagProEntitled === false), 'explains purchases are in the iPhone app; stays Free');
    ok(errors.length === 0, 'no script errors', errors);
    await ctx.close(); }

  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
