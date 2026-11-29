// Browser check for the remaining fixes: reopening on a non-Home page, escaping of other people's
// text inside group buttons, and how the Supabase library is loaded.  node tests/e2e/fixes.e2e.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
(async () => {
  await new Promise(r => server.listen(8771, '127.0.0.1', r));
  const browser = await chromium.launch();
  const open = async ({ resume, fakeSupabase }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const external = [];
    await ctx.route('**/*', r => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1')) return r.continue(); external.push(u); return r.abort(); });
    await ctx.addInitScript(([resume, fake]) => {
      try { localStorage.setItem('zagAccountGuideV2724', 'shown'); if (resume) sessionStorage.setItem('zagActivePage', resume); } catch (_) {}
      if (fake) window.supabase = { createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, from: () => { throw new Error('offline'); } }) };
    }, [resume, fakeSupabase]);
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept().catch(() => {}));
    await page.goto('http://127.0.0.1:8771/', { waitUntil: 'load' }); await page.waitForTimeout(500);
    return { ctx, page, errors, external };
  };
  console.log('A. Reopening the app on another page');
  for (const [pg, re] of [['history', /History/i], ['settings', /Export Backup/], ['groups', /Group/i], ['maxes', /\S/]]) {
    const { ctx, page, errors } = await open({ resume: pg, fakeSupabase: true });
    const st = await page.evaluate(() => ({ text: document.getElementById('screen').textContent.trim(), active: sessionStorage.getItem('zagActivePage') }));
    ok(st.text.length > 20 && re.test(st.text), `reopens on ${pg} with the page drawn`, st.text.slice(0, 80));
    ok(errors.length === 0, `no script errors reopening on ${pg}`, errors);
    await ctx.close();
  }
  console.log('B. Other people\'s text inside group buttons');
  ok(!/onclick="[^"]*'\$\{E\((?!q\()/.test(html), 'no onclick puts E(...) inside quotes without q(...)');
  {
    const { ctx, page } = await open({ fakeSupabase: true });
    const names = ["Farmer's Walk", "x');window.__pwned=1;('", 'Back\\slash', '<b>Bold</b> "Press"'];
    const Esrc = html.match(/const E=(x=>String\(x\?\?""\)\.replace\([^\n]*?\}\[c\]\)\));/)[1];
    const got = await page.evaluate(([names, Esrc]) => {
      const E = eval(Esrc);
      window.__got = []; window.__probe = n => window.__got.push(n);
      const box = document.createElement('div');
      box.innerHTML = names.map(n => `<button onclick="__probe('${E(q(n))}')">${E(n)}</button>`).join('');
      document.body.appendChild(box); box.querySelectorAll('button').forEach(b => b.click()); box.remove();
      return { got: window.__got, pwned: !!window.__pwned };
    }, [names, Esrc]);
    ok(JSON.stringify(got.got) === JSON.stringify(names) && !got.pwned, 'awkward names reach the button handler unchanged and run no code', got);
    await ctx.close();
  }
  console.log('C. Supabase library');
  {
    const { ctx, external } = await open({ fakeSupabase: true });
    ok(!external.some(u => /jsdelivr/.test(u)), 'bundled copy present: nothing downloaded from jsDelivr', external);
    await ctx.close();
  }
  {
    const { ctx, external } = await open({ fakeSupabase: false });
    const cdn = external.filter(u => /jsdelivr/.test(u));
    ok(cdn.length === 1 && cdn[0] === 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js', 'no bundled copy: falls back to the fixed version only', cdn);
    await ctx.close();
  }
  ok(!/supabase-js@2"/.test(html), 'no "latest version 2" Supabase link left');
  const cm = fs.readFileSync(path.join(root, 'codemagic.yaml'), 'utf8'), pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  ok((cm.match(/import \{ createClient \} from '@supabase\/supabase-js'/g) || []).length === 2 && pkg.dependencies['@supabase/supabase-js'] === '2.49.4', 'iOS builds bundle the version fixed in package.json');
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
