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
  console.log('D. Account email links open in the app');
  {
    const { ctx, page, errors } = await open({ fakeSupabase: true });
    const jwt = sub => 'h.' + Buffer.from(JSON.stringify({ sub })).toString('base64url') + '.s';
    const setup = async (cur) => page.evaluate(([cur]) => {
      window.__log = []; zagLastAuthLink = '';
      zagSb = { auth: {
        getSession: async () => ({ data: { session: cur ? { user: { id: cur } } : null } }),
        setSession: async (t) => { window.__log.push('set:' + t.refresh_token); return t.refresh_token === 'bad' ? { data: {}, error: { message: 'Invalid Refresh Token' } } : { data: { session: { user: { id: 'u1' }, access_token: t.access_token } }, error: null }; },
        updateUser: async (o) => { window.__log.push('pw:' + o.password); return { error: o.password === 'same12' ? { message: 'New password should be different from the old password.' } : null }; },
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
        from: () => { throw new Error('offline'); }, rpc: async () => ({}) };
    }, [cur]);
    const link = (q) => page.evaluate(u => zagHandleAuthLink(u), 'zagscience://auth-callback#' + q);
    const modalText = () => page.evaluate(() => document.getElementById('modalRoot').textContent);
    await setup(null);
    ok(await page.evaluate(() => zagHandleAuthLink('https://example.com/#access_token=x')) === false, 'other links are ignored');
    await link(`access_token=${jwt('u1')}&refresh_token=R1&type=signup`);
    ok(/Email Confirmed/.test(await modalText()) && await page.evaluate(() => JSON.stringify(window.__log) === '["set:R1"]'), 'confirm-email link signs you in and says so', await page.evaluate(() => window.__log));
    await setup(null);
    await link(`access_token=${jwt('u1')}&refresh_token=R2&type=recovery`);
    ok(/Choose a New Password/.test(await modalText()), 'reset link opens the new-password form in the app');
    const save = async (a, b) => { await page.evaluate(([a, b]) => { document.getElementById('zagNewPw1').value = a; document.getElementById('zagNewPw2').value = b; return zagSaveNewPassword(); }, [a, b]); return page.evaluate(() => (document.getElementById('zagNewPwMsg') || {}).textContent || document.getElementById('modalRoot').textContent); };
    ok(/at least 6/.test(await save('abc', 'abc')), 'too-short password refused');
    ok(/do not match/.test(await save('abcdef', 'abcdeg')), 'mismatched passwords refused');
    ok(/different from your old/.test(await save('same12', 'same12')), 'server message shown plainly');
    ok(/Password Updated/.test(await save('newpass1', 'newpass1')) && await page.evaluate(() => window.__log.includes('pw:newpass1')), 'new password saved in the app');
    await setup('someone-else');
    await link(`access_token=${jwt('u1')}&refresh_token=R3&type=recovery`);
    ok(/Different Account/.test(await modalText()) && await page.evaluate(() => window.__log.length === 0), 'a link for another account does not switch accounts');
    await setup(null);
    await link('error=access_denied&error_code=otp_expired&error_description=expired');
    ok(/Link Expired/.test(await modalText()), 'expired link explained');
    await setup(null);
    await link(`access_token=${jwt('u1')}&refresh_token=bad&type=signup`);
    ok(/Link Expired/.test(await modalText()), 'a used-up link is explained, not crashed on');
    ok(!/prompt\('Enter your new Zag Science password/.test(html), 'old pop-up password box removed');
    const rb = fs.readFileSync(path.join(root, 'native-widget/install.rb'), 'utf8');
    ok(/CFBundleURLSchemes' => \['zagscience'\]/.test(rb) && /AppPlugin/.test(rb) && (cm.match(/import \{ App \} from '@capacitor\/app'/g) || []).length === 2 && pkg.dependencies['@capacitor/app'], 'iOS build registers zagscience:// and the App plugin');
    ok(errors.length === 0, 'no script errors handling links', errors);
    await ctx.close();
  }
  console.log('E. Release build');
  {
    const { ctx, page, errors } = await open({ fakeSupabase: true });
    const r = await page.evaluate(() => { localStorage.setItem('zag_dev_pro_test_only', '1'); settings(); const panel = document.getElementById('zag-dev-pro-panel');
      return { hidden: !panel || getComputedStyle(panel).display === 'none', sw: window.zagSetDevPro(true), pro: window.zagProEntitled === true || window.zagRequirePro() === true }; });
    await page.evaluate(() => closeModal && closeModal());
    ok(r.hidden && r.sw === false && !r.pro, 'no Developer Test Mode panel and no free Pro switch', r);
    ok(await page.evaluate(() => { st.history = [{ day: 'Pull 1', date: 'x', sets: [{}] }, { day: 'Push 1', date: 'y', sets: [{}, {}] }]; historyPage(); const t = document.getElementById('screen').textContent; return /1 completed set(?!s)/.test(t) && /2 completed sets/.test(t); }), 'History says "1 completed set" and "2 completed sets"');
    ok(await page.evaluate(() => zagNoEmail('dpzagni@gmail.com') === 'dpzagni' && zagNoEmail('Wee Jamie Lee') === 'Wee Jamie Lee' && zagNoEmail(' a.b@c.co.uk ') === 'a.b' && zagNoEmail(null) === ''), 'email addresses used as names show only the part before the @');
    ok(/name:zagNoEmail\(m\.display_name\|\|m\.username\)/.test(html) && /name:zagNoEmail\(pr\.display_name\|\|pr\.username\)/.test(html), 'group lists use the email-hiding names');
    ok(errors.length === 0, 'no script errors (release build)', errors);
    await ctx.close();
  }
  console.log('F. Leave Group');
  {
    const { ctx, page, errors } = await open({ fakeSupabase: true });
    await page.evaluate(() => {
      window.zagApplyVerifiedEntitlement({ verified: true, active: true });
      window.__log = [];
      window.__groups = [{ id: 'g1', name: "Zag's Group", owner_id: 'host1', invite_code: 'ABC123', my_role: 'member' }];
      const chain = () => { const c = new Proxy(function () {}, { get: (t, k) => k === 'then' ? (res) => res({ data: null, error: null }) : () => c, apply: () => c }); return c; };
      zagSession = { user: { id: 'me1', email: 'me@x.y', user_metadata: { username: 'me' } }, access_token: 't' };
      zagSb = { auth: { getSession: async () => ({ data: { session: zagSession } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
        from: () => chain(),
        rpc: async (n, a) => { window.__log.push(n + (a ? ':' + JSON.stringify(a) : ''));
          if (n === 'zag_my_groups') return { data: window.__groups, error: null };
          if (n === 'zag_group_members') return { data: [{ user_id: 'host1', username: 'host', display_name: 'Host', role: 'owner', pb_values: {} }, { user_id: 'me1', username: 'me', display_name: 'Me', role: 'member', pb_values: {} }], error: null };
          if (n === 'zag_group_config') return { data: null, error: null };
          if (n === 'zag_leave_group') { window.__groups = window.__groups.filter(g => g.id !== a.target_group_id); return { data: 'left', error: null }; }
          return { data: null, error: null }; } };
    });
    await page.evaluate(() => zagOpenOnlineGroup('g1')); await page.waitForTimeout(300);
    await page.evaluate(() => zagEditOnlineGroup());
    ok(await page.evaluate(() => /Only the group host can edit/.test(document.getElementById('modalRoot').textContent) && !!document.querySelector('#modalRoot [onclick="zagConfirmLeaveGroup()"]')), 'members see Leave Group under Edit Group');
    await page.evaluate(() => zagConfirmLeaveGroup());
    ok(await page.evaluate(() => /Leave Zag's Group\?/.test(document.getElementById('zagLeaveGroupConfirm').textContent) && /rejoin later/.test(document.getElementById('zagLeaveGroupConfirm').textContent) && !window.__log.some(x => x.startsWith('zag_leave_group'))), 'asks to confirm first; nothing happens yet');
    await page.evaluate(() => zagLeaveOnlineGroup()); await page.waitForTimeout(400);
    ok(await page.evaluate(() => window.__log.includes('zag_leave_group:{"target_group_id":"g1"}') && /You've left/.test(document.getElementById('modalRoot').textContent) && !/Zag's Group/.test(document.getElementById('screen').textContent)), 'leaving calls zag_leave_group and the group disappears', await page.evaluate(() => window.__log));
    // host: sees Leave Group and Exile Group, and is told the group is handed over
    await page.evaluate(() => { window.__groups = [{ id: 'g2', name: 'Host Group', owner_id: 'me1', invite_code: 'XYZ', my_role: 'owner' }]; closeModal(); });
    await page.evaluate(() => zagOpenOnlineGroup('g2')); await page.waitForTimeout(300);
    await page.evaluate(() => { zagEditOnlineGroup(); zagConfirmLeaveGroup(); });
    ok(await page.evaluate(() => !!document.querySelector('#modalRoot [onclick="zagConfirmOnlineExile()"]') && /handed to the member who has been in it longest/.test(document.getElementById('zagLeaveGroupConfirm').textContent)), 'host sees Leave Group (hand-over explained) and Exile Group');
    ok(errors.length === 0, 'no script errors (leave group)', errors);
    ok(/create or replace function public\.zag_leave_group/.test(fs.readFileSync(path.join(root, 'supabase/003_leave_group.sql'), 'utf8')), 'server function file included');
    await ctx.close();
  }
  console.log('G. Version 1.1: Apple Health bodyweight + rating prompt');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
    await ctx.addInitScript(() => {
      try { localStorage.setItem('zagAccountGuideV2724', 'shown'); } catch (_) {}
      window.__calls = []; window.__health = { found: true, kg: 84.6, date: new Date(Date.now() - 3600e3).toISOString(), source: 'Scales' };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', registerPlugin: () => ({}) };
      window.ZagNativePlugins = {
        ZagPurchases: { products: async () => ({ products: [] }), entitlement: async () => ({ verified: true, active: false }), addListener: () => {}, requestReview: async () => { window.__calls.push('review'); } },
        ZagHealth: { isAvailable: async () => ({ available: true }), requestBodyweightAccess: async () => { window.__calls.push('healthAccess'); return { available: true, requested: true }; }, latestBodyweight: async () => { window.__calls.push('healthRead'); return window.__health; } } };
      window.supabase = { createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, from: () => { throw new Error('offline'); } }) };
    });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept().catch(() => {}));
    await page.goto('http://127.0.0.1:8771/', { waitUntil: 'load' }); await page.waitForTimeout(3200);
    ok(await page.evaluate(() => !window.__calls.includes('healthRead') && st.healthBodyweight !== true), 'Apple Health is off until turned on: nothing read at launch');
    await page.evaluate(() => { st.bodyweightKg = 86; st.bodyweightLog = [{ at: new Date(Date.now() - 5 * 864e5).toISOString(), kg: 86 }]; save(); settings(); });
    ok(await page.evaluate(() => !!document.getElementById('zagHealthToggle') && document.getElementById('zagHealthToggle').textContent === 'Off' && /never writes to Health/.test(document.getElementById('screen').textContent)), 'Settings shows an Apple Health switch under Bodyweight');
    await page.evaluate(() => zagToggleHealthBodyweight()); await page.waitForTimeout(300);
    const r1 = await page.evaluate(() => ({ calls: window.__calls.slice(), kg: st.bodyweightKg, log: st.bodyweightLog.length, modal: document.getElementById('modalRoot').textContent, on: st.healthBodyweight }));
    ok(r1.on && r1.calls.includes('healthAccess') && r1.kg === 84.6 && r1.log === 2 && /Bodyweight updated/.test(r1.modal) && /84\.6/.test(r1.modal), 'turning it on asks for access and picks up the newer Health weight', r1);
    ok(await page.evaluate(() => /Last from Health: 84\.6/.test(document.getElementById('screen').textContent)), 'Settings shows the last weight read from Health');
    // A weight typed in Zag Science after the Health reading wins
    await page.evaluate(() => { closeModal(); const i = document.getElementById('zagBodyweightInput'); i.value = '85'; zagSaveBodyweight(i); closeModal(); });
    const r2 = await page.evaluate(async () => { const r = await zagSyncHealthBodyweight(false); return { r, kg: st.bodyweightKg }; });
    ok(r2.r === 'older' && r2.kg === 85, 'an older Health reading does not overwrite a newer typed weight', r2);
    // A newer Health weigh-in is picked up when the app comes back to the front
    await page.evaluate(() => { window.__health = { found: true, kg: 84.2, date: new Date(Date.now() + 60e3).toISOString() }; });
    const r3 = await page.evaluate(async () => { const r = await zagSyncHealthBodyweight(false); return { r, kg: st.bodyweightKg, last: st.bodyweightLog[st.bodyweightLog.length - 1].kg }; });
    ok(r3.r === 'updated' && r3.kg === 84.2 && r3.last === 84.2, 'a newer Health weigh-in updates bodyweight and the log', r3);
    await page.evaluate(() => { window.__health = { found: false }; });
    ok(await page.evaluate(async () => (await zagSyncHealthBodyweight(false)) === 'none' && st.bodyweightKg === 84.2), 'no Health data: nothing changes');
    await page.evaluate(() => { zagToggleHealthBodyweight(); });
    ok(await page.evaluate(() => st.healthBodyweight === false && document.getElementById('zagHealthToggle').textContent === 'Off'), 'can be turned off again');
    // Rating prompt
    const rev = await page.evaluate(() => { const out = []; window.__calls = []; st.reviewAsk = null;
      st.history = Array.from({ length: 4 }, () => ({ day: 'x', sets: [{}] })); out.push(zagMaybeAskForReview());
      st.history.push({ day: 'x', sets: [{}] }); out.push(zagMaybeAskForReview()); out.push(zagMaybeAskForReview());
      for (let i = 0; i < 29; i++) st.history.push({}); out.push(zagMaybeAskForReview());
      st.history.push({}); out.push(zagMaybeAskForReview());
      return { out, calls: window.__calls.filter(c => c === 'review').length }; });
    ok(JSON.stringify(rev.out) === '[false,true,false,false,true]' && rev.calls === 2, 'rating asked after the 5th workout, then not again until 30 more', rev);
    ok(/setTimeout\(zagMaybeAskForReview,1500\)/.test(html), 'rating prompt runs after the Workout Complete pop-up is closed');
    const rb = fs.readFileSync(path.join(root, 'native-widget/install.rb'), 'utf8'), cm2 = fs.readFileSync(path.join(root, 'codemagic.yaml'), 'utf8');
    ok(/ZagHealthPlugin/.test(rb) && /com\.apple\.developer\.healthkit/.test(rb) && /NSHealthShareUsageDescription/.test(rb) && /MARKETING_VERSION'\] = '1\.1'/.test(rb) && (cm2.match(/ZagHealth: registerPlugin\('ZagHealth'\)/g) || []).length === 2, 'iOS build adds the Health plugin, permission, entitlement and version 1.1');
    ok(fs.existsSync(path.join(root, 'native-widget/ZagHealthPlugin.swift')) && /requestAuthorization\(toShare: nil/.test(fs.readFileSync(path.join(root, 'native-widget/ZagHealthPlugin.swift'), 'utf8')), 'Health plugin only asks to read (never to write)');
    ok(errors.length === 0, 'no script errors (1.1)', errors);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
