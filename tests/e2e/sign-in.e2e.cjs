// Browser check: sign-in is by email only and never looks up an email from a username.
// Simulated Supabase client.  node tests/e2e/sign-in.e2e.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8769, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept().catch(() => {}));
  await page.goto('http://127.0.0.1:8769/', { waitUntil: 'load' }); await page.waitForTimeout(400);
  const S = (f, a) => page.evaluate(f, a);
  await S(() => {
    window.__log = [];
    const session = { access_token: 'a', refresh_token: 'r', user: { id: 'u1', email: 'x@y.z', user_metadata: { username: 'tester' } } };
    zagSb = { rpc: async (n) => { window.__log.push('rpc:' + n); return { error: { message: 'denied' } }; },
      auth: { signInWithPassword: async (c) => { window.__log.push('pw:' + c.email); return c.password === 'right' ? { data: { session, user: session.user }, error: null } : { data: {}, error: { message: 'Invalid login credentials' } }; },
              resetPasswordForEmail: async (e) => { window.__log.push('reset:' + e); return { error: null }; }, signOut: async () => ({}) },
      from: () => { throw new Error('offline in test'); } };
    zagSession = null;
  });
  const form = await S(() => { zagRenderAccount('signin'); const i = document.getElementById('zagAuthEmail'); return { type: i.type, ph: i.placeholder, label: i.closest('label').querySelector('span').textContent }; });
  ok(form.type === 'email' && form.label === 'Email' && form.ph === 'you@example.com', 'sign-in form asks for an email', form);
  const signIn = async (id, pw) => { await S(([id, pw]) => { zagRenderAccount('signin'); document.getElementById('zagAuthEmail').value = id; document.getElementById('zagAuthPassword').value = pw; return zagSubmitAuth(); }, [id, pw]); await page.waitForTimeout(150); };
  await signIn('tester', 'right');
  ok(await S(() => /Sign in with your email address/.test(document.getElementById('zagAuthMsg').textContent) && zagSession === null && window.__log.length === 0), 'a username is not accepted and nothing is looked up');
  await signIn('x@y.z', 'right');
  ok(await S(() => JSON.stringify(window.__log) === '["pw:x@y.z"]' && !!zagSession), 'email sign-in works');
  await S(() => { zagSession = null; window.__log = []; zagRenderAccount('signin'); document.getElementById('zagAuthEmail').value = 'tester'; return zagForgotPassword(); });
  ok(await S(() => /Enter your email address/.test(document.getElementById('zagAuthMsg').textContent) && window.__log.length === 0), 'password reset needs an email address');
  ok(!/zag_login_email_for_username/.test(fs.readFileSync(path.join(root, 'index.html'), 'utf8')), 'the app no longer contains the email lookup');
  // Creating an account needs the consent tick box, and records the consent with the account.
  await S(() => { window.__log = []; zagSb.auth.signUp = async (o) => { window.__log.push(o); return { data: { session: null }, error: null }; }; });
  const signUp = async (tick) => { await S((tick) => { zagRenderAccount('signup'); document.getElementById('zagAuthUsername').value = 'newbie'; document.getElementById('zagAuthEmail').value = 'n@e.w'; document.getElementById('zagAuthPassword').value = 'secret1'; document.getElementById('zagAuthConsent').checked = tick; return zagSubmitAuth(); }, tick); await page.waitForTimeout(150); };
  ok(await S(() => { zagRenderAccount('signup'); const c = document.getElementById('zagAuthConsent'); return !!c && !c.checked && /Privacy Policy/.test(c.closest('label').textContent) && /privacy\.html/.test(c.closest('label').innerHTML); }), 'sign-up shows an unticked consent box with the policy link');
  await signUp(false);
  ok(await S(() => /Tick the box/.test(document.getElementById('zagAuthMsg').textContent) && window.__log.length === 0), 'no account is created without consent');
  await signUp(true);
  const meta = await S(() => window.__log[0] && window.__log[0].options && window.__log[0].options.data);
  ok(meta && meta.username === 'newbie' && /^\d{4}-\d\d-\d\dT/.test(meta.privacy_consent_at) && meta.privacy_policy_version === '2026-11-29', 'consent date and policy version saved with the new account', meta);
  ok(await S(() => { settings(); return /privacy\.html/.test(document.getElementById('screen').innerHTML); }), 'Settings links to the Privacy Policy');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
