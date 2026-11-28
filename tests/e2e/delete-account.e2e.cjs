// Browser check of in-app account deletion with a simulated Supabase client.
// NOT part of `npm test` (needs Playwright):  node tests/e2e/delete-account.e2e.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8768, '127.0.0.1', r));
  const browser = await chromium.launch();
  async function open() {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); } catch (_) {} });
    const page = await ctx.newPage(); const errors = [], dialogs = [];
    page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => { dialogs.push(d.message()); d.accept().catch(() => {}); });
    await page.goto('http://127.0.0.1:8768/', { waitUntil: 'load' }); await page.waitForTimeout(400);
    // Some saved data, and a signed-in session against a fake Supabase client.
    await page.evaluate(fail => {
      st.history.unshift({ date: '01/11/2026, 10:00:00', day: 'Legs', sets: [{ exercise: 'Squats', kg: 100, reps: 5 }] }); st.max.Squats = 100; save();
      window.__rpc = [];
      zagSb = { rpc: async (name) => { window.__rpc.push(name); return fail ? { error: { message: 'network down' } } : { error: null }; }, auth: { signOut: async () => ({}) }, from: () => ({}) };
      zagSession = { user: { id: 'u1', email: 'test@example.com', user_metadata: { username: 'tester' } } };
    }, false);
    return { ctx, page, errors, dialogs };
  }
  const S = (p, f, a) => p.evaluate(f, a);

  console.log('A. Delete account');
  { const { ctx, page, errors } = await open();
    await S(page, () => openZagAccount()); await page.waitForTimeout(100);
    ok(await S(page, () => /Delete account/.test(document.getElementById('zagAccountRoot').innerText)), 'Account panel has Delete account');
    await S(page, () => [...document.querySelectorAll('#zagAccountRoot button')].find(b => b.textContent === 'Delete account').click());
    const txt = await S(page, () => document.getElementById('modalRoot').innerText);
    ok(/permanently deletes/.test(txt) && /longest-standing member/.test(txt) && /erases this iPhone/.test(txt) && /billed by Apple/.test(txt) && /Type DELETE/.test(txt), 'explains what is deleted, groups, phone data and subscription');
    await S(page, () => { document.getElementById('zagDeleteConfirm').value = 'delet'; zagDeleteAccountConfirm(); });
    ok(await S(page, () => /Type DELETE/.test(document.getElementById('zagDeleteMsg').textContent) && window.__rpc.length === 0 && !!localStorage.getItem('zagScienceV2')), 'wrong confirmation does nothing');
    await S(page, () => { document.getElementById('zagDeleteConfirm').value = 'delete'; return zagDeleteAccountConfirm(); });
    await page.waitForTimeout(200);
    const r = await S(page, () => ({ rpc: window.__rpc, keys: Object.keys(localStorage), session: zagSession, modal: document.getElementById('modalRoot').innerText }));
    ok(JSON.stringify(r.rpc) === '["zag_delete_my_account"]', 'calls the deletion function once', r.rpc);
    ok(r.keys.length === 0 && r.session === null, 'phone data erased and signed out', r.keys);
    ok(/Account deleted/.test(r.modal), 'confirmation shown');
    await S(page, () => { st.max.Bench = 1; save(); zagQueueStateSync(); });
    ok(await S(page, () => Object.keys(localStorage).length === 0), 'nothing is written back after deletion');
    await S(page, () => location.reload()); await page.waitForTimeout(500);
    ok(await S(page, () => st.history.length === 0 && Object.keys(st.max).length === 0 && st.splitName === 'The Goat Split'), 'app starts fresh after OK');
    ok(errors.length === 0, 'no script errors', errors);
    await ctx.close(); }

  console.log('B. Server error keeps everything');
  { const { ctx, page, errors } = await open();
    await S(page, () => { zagSb.rpc = async (n) => { window.__rpc.push(n); return { error: { message: 'network down' } }; }; zagDeleteAccountStart(); document.getElementById('zagDeleteConfirm').value = 'DELETE'; return zagDeleteAccountConfirm(); });
    await page.waitForTimeout(150);
    const r = await S(page, () => ({ msg: document.getElementById('zagDeleteMsg').textContent, data: JSON.parse(localStorage.getItem('zagScienceV2') || 'null'), session: !!zagSession, btn: document.getElementById('zagDeleteGo').disabled }));
    ok(/could not be deleted: network down/.test(r.msg) && /Nothing has been removed/.test(r.msg), 'error shown', r.msg);
    ok(r.data && r.data.history.length === 1 && r.session && r.btn === false, 'data, sign-in and button kept so it can be retried');
    ok(errors.length === 0, 'no script errors', errors);
    await ctx.close(); }

  console.log('C. Signed out');
  { const { ctx, page, dialogs } = await open();
    await S(page, () => { zagSession = null; zagDeleteAccountStart(); });
    ok(dialogs.some(d => /Sign in to the account/.test(d)), 'asks to sign in first');
    await ctx.close(); }

  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
