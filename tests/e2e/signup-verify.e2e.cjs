// Browser check (1.3): verify-email box glows with an Open Mail button; an existing email says
// "account already exists"; the page is put back after the keyboard; new exercise listed.
// Simulated Supabase client.  node tests/e2e/signup-verify.e2e.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8771, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-GB' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept().catch(() => {}));
  await page.goto('http://127.0.0.1:8771/', { waitUntil: 'load' }); await page.waitForTimeout(400);
  const S = (f, a) => page.evaluate(f, a);
  await S(() => {
    window.__mode = 'new'; window.__urls = [];
    zagSb = { rpc: async () => ({ error: null }), from: () => { throw new Error('offline'); },
      auth: { signOut: async () => ({}),
        signUp: async (o) => {
          if (window.__mode === 'new') return { data: { session: null, user: { id: 'n', email: o.email, identities: [{ id: 'i' }] } }, error: null };
          if (window.__mode === 'exists') return { data: { session: null, user: { id: 'fake', email: o.email, identities: [] } }, error: null };
          if (window.__mode === 'exists-error') return { data: {}, error: { message: 'User already registered', code: 'user_already_exists' } };
          return { data: {}, error: { message: 'Database error saving new user' } };
        } } };
    zagSession = null;
    window.Capacitor = window.Capacitor || {}; window.Capacitor.Plugins = window.Capacitor.Plugins || {};
    window.Capacitor.Plugins.App = { openUrl: async (o) => { window.__urls.push(o.url); return {}; } };
  });
  const signUp = async (mode) => { await S((mode) => { window.__mode = mode; zagRenderAccount('signup'); document.getElementById('zagAuthUsername').value = 'newbie'; document.getElementById('zagAuthEmail').value = 'n@e.w'; document.getElementById('zagAuthPassword').value = 'secret1'; document.getElementById('zagAuthConsent').checked = true; return zagSubmitAuth(); }, mode); await page.waitForTimeout(250); };
  await signUp('new');
  const box = await S(() => { const b = document.querySelector('#zagAccountRoot .zagVerifyBox'); if (!b) return null; const cs = getComputedStyle(b); return { glow: b.classList.contains('zagVerifyGlow'), anim: cs.animationName, text: b.textContent, btn: !!b.querySelector('.zagOpenMailBtn') }; });
  ok(box && box.glow && box.anim === 'zagVerifyPulse', 'verify box flashes neon purple', box);
  ok(box && /VERIFY YOUR EMAIL/.test(box.text) && /n@e\.w/.test(box.text) && box.btn, 'verify box shows the email and an Open Mail button', box);
  await page.screenshot({ path: '/tmp/verify-box.png' });
  await S(() => document.querySelector('.zagOpenMailBtn').click()); await page.waitForTimeout(50);
  await S(() => document.querySelector('.zagOpenGmailBtn').click()); await page.waitForTimeout(50);
  ok(await S(() => JSON.stringify(window.__urls) === '["message://","googlegmail://"]'), 'Open Mail opens the Mail app (and Gmail button opens Gmail)', await S(() => window.__urls));
  await S(() => [...document.querySelectorAll('#zagAccountRoot button')].find(b => /verified/.test(b.textContent)).click()); await page.waitForTimeout(150);
  ok(await S(() => zagAuthMode === 'signin' && document.getElementById('zagAuthEmail').value === 'n@e.w'), "\"I've verified\" goes to Sign In with the email filled in");
  for (const mode of ['exists', 'exists-error']) {
    await signUp(mode);
    const r = await S(() => { const m = document.getElementById('zagAuthMsg'); return { t: m.textContent, b: !!m.querySelector('button'), v: !!document.querySelector('.zagVerifyBox') }; });
    ok(/ACCOUNT ALREADY EXISTS/.test(r.t) && r.b && !r.v, 'existing email says account already exists (' + mode + ')', r);
  }
  await page.screenshot({ path: '/tmp/exists.png' });
  await S(() => [...document.querySelectorAll('#zagAuthMsg button')][0].click()); await page.waitForTimeout(150);
  ok(await S(() => zagAuthMode === 'signin' && document.getElementById('zagAuthEmail').value === 'n@e.w'), 'Sign In instead button switches to sign-in');
  await signUp('db');
  ok(await S(() => /username may already be taken/.test(document.getElementById('zagAuthMsg').textContent)), 'database error explains the username may be taken');
  // Scroll put back after the keyboard closes.
  const y = await S(async () => { zagCloseAccount(); document.body.style.minHeight = '3000px'; window.scrollTo(0, 0); zagRenderAccount('signup'); const i = document.getElementById('zagAuthEmail'); i.focus(); window.scrollTo(0, 400); i.blur(); await new Promise(r => setTimeout(r, 250)); return window.scrollY; });
  ok(y === 0, 'page scroll restored after leaving a field', y);
  ok(await S(() => JSON.stringify(base).split('Plate Loaded Shoulder Press').length - 1 >= 2), 'Plate Loaded Shoulder Press is in the exercise lists');

  // Email not confirmed at sign-in -> verify box with Open Mail and Resend.
  const nc = await S(async () => { window.__resent = null; zagSb.auth.signInWithPassword = async () => ({ data: {}, error: { message: 'Email not confirmed' } }); zagSb.auth.resend = async (o) => { window.__resent = o; return { error: null }; };
    zagRenderAccount('signin'); document.getElementById('zagAuthEmail').value = 'w@k.r'; document.getElementById('zagAuthPassword').value = 'pw'; await zagSubmitAuth();
    const b = document.querySelector('.zagVerifyBox'); const r = [...document.querySelectorAll('#zagAccountRoot button')].find(x => /Resend/.test(x.textContent)); if (r) r.click(); await new Promise(q => setTimeout(q, 100));
    return { box: !!b && /hasn't been verified/.test(b.textContent) && !!b.querySelector('.zagOpenMailBtn'), resent: window.__resent && window.__resent.email, msg: document.getElementById('zagResendMsg')?.textContent }; });
  ok(nc.box && nc.resent === 'w@k.r' && /Sent/.test(nc.msg), 'unverified sign-in shows the verify box and can resend the email', nc);
  // PB sync: phone PB repaired from history after an old cloud value is uploaded, not just marked synced.
  const sync = await S(async () => {
    const rows = [{ user_id: 'u1', exercise_name: 'Barbell Row', weight_kg: 170, reps: 1, achieved_at: '2026-09-30T00:00:00Z' }, { user_id: 'u1', exercise_name: 'Barbell Row', weight_kg: 0, reps: null, achieved_at: '2026-12-08T00:00:00Z' }];
    const inserts = [];
    const q = () => { const o = { _f: {}, select() { return o }, eq(k, v) { o._f[k] = v; return o }, in() { return o }, order() { return o },
      then(res) { res({ data: rows.slice(), error: null }) }, insert(rs) { (Array.isArray(rs) ? rs : [rs]).forEach(x => { inserts.push(x); rows.push(x); }); return Promise.resolve({ error: null }) }, upsert() { return Promise.resolve({ error: { message: 'no unique' } }) }, update() { return { eq: async () => ({ error: null }) } } }; return o };
    const keep = zagSb; zagSb = { from: q, rpc: async () => ({ data: null, error: null }), auth: keep.auth };
    zagSession = { user: { id: 'u1' } };
    st.max = { 'Barbell Row': 150 }; st.repsAtMax = { 'Barbell Row': 3 };
    localStorage.setItem('zagPbCloudV14:u1', zagPBSignature());  // phone thinks it is in sync
    // simulate the bad old state: apply cloud zeros then repair from history puts 150 back
    window.zagRepairPBsFromHistory = function () { st.max['Barbell Row'] = 150; return [] };
    await zagInitPBSync();
    const br = inserts.filter(x => x.exercise_name === 'Barbell Row').map(x => x.weight_kg);
    inserts.length = 0; st.max['Barbell Row'] = 155; await zagPushOnePB('Barbell Row');
    const direct = inserts.map(x => x.weight_kg);
    zagSb = keep; zagSession = null;
    return { br, direct };
  });
  ok(JSON.stringify(sync.br) === '[150]' && JSON.stringify(sync.direct) === '[155]', 'PBs the cloud is missing are uploaded (no more stuck 170 / 0)', sync);
  ok(/group_joins_enabled/.test(fs.readFileSync(path.join(root, 'index.html'), 'utf8')) && await S(() => st.notifications.groupJoins === true), 'new group member alerts setting is on by default');

  // 1.3: the Maxes page is the source of truth. Cloud zeros never wipe it; groups get the Maxes list.
  const src = await S(async () => {
    const rows = [{ exercise_name: 'Barbell Row', weight_kg: 170, reps: 1, achieved_at: '2026-09-30T00:00:00Z' }, { exercise_name: 'Barbell Row', weight_kg: 0, reps: null, achieved_at: '2026-12-08T00:00:00Z' }, { exercise_name: 'Squats', weight_kg: 0, reps: null, achieved_at: '2026-12-08T00:00:00Z' }, { exercise_name: 'Leg Extension', weight_kg: 80, reps: 1, achieved_at: '2026-12-01T00:00:00Z' }];
    const inserts = [], published = [];
    const q = (t) => { const o = { select() { return o }, eq() { return o }, in() { return o }, order() { return o },
      then(res) { res({ data: rows.slice(), error: null }) }, insert(rs) { (Array.isArray(rs) ? rs : [rs]).forEach(x => { inserts.push(x.exercise_name + '=' + x.weight_kg); rows.push({ ...x }); }); return Promise.resolve({ error: null }) },
      upsert(r) { if (t === 'current_pbs') published.push(r); return Promise.resolve({ error: null }) }, update() { return { eq: async () => ({ error: null }) } } }; return o };
    const keep = zagSb; zagSb = { from: q, rpc: async () => ({ data: null, error: null }), auth: keep.auth };
    zagSession = { user: { id: 'u9' } };
    st.max = { 'Barbell Row': 150, 'Squats': 140 }; st.repsAtMax = { 'Barbell Row': 3, 'Squats': 1 };
    localStorage.setItem('zagPbCloudV14:u9', zagPBSignature());  // the bad old "already synced" marker
    await zagInitPBSync(); await new Promise(r => setTimeout(r, 1200));
    const out = { max: JSON.stringify(st.max), inserts: inserts.slice().sort(), pub: published.length ? published[published.length - 1].pb_values : null };
    zagSb = keep; zagSession = null; return out;
  });
  ok(src.max === JSON.stringify({ 'Barbell Row': 150, 'Squats': 140, 'Leg Extension': 80 }), 'cloud zeros never wipe the Maxes page; a missing PB is filled from the cloud', src);
  ok(JSON.stringify(src.inserts) === '["Barbell Row=150","Squats=140"]', 'the real PBs are uploaded (no zeros)', src);
  ok(src.pub && src.pub['Barbell Row'] === 150 && src.pub['Squats'] === 140 && src.pub['Leg Extension'] === 80, 'groups get exactly the Maxes-page list', src);
  ok(await S(() => JSON.stringify(zagCanonValsPreferCurrent({ 'DB Preacher Curl': 60, 'Dumbbell Preacher Curl': 32.5 })) === '{"Dumbbell Preacher Curl":32.5}'), 'an old exercise name no longer beats the current one (preacher 60 vs 32.5)');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
