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
    const r3 = await page.evaluate(async () => { closeModal(); const r = await zagSyncHealthBodyweight(false); return { r, kg: st.bodyweightKg, modal: document.getElementById('modalRoot').textContent }; });
    ok(r3.r === 'asked' && r3.kg === 85 && /New weight from Apple Health/.test(r3.modal) && /84\.2/.test(r3.modal) && /keep 85/.test(r3.modal), 'a newer Health weigh-in found automatically asks first (nothing changed yet)', r3);
    const r3b = await page.evaluate(() => { zagAnswerHealthWeight(true); return { kg: st.bodyweightKg, last: st.bodyweightLog[st.bodyweightLog.length - 1].kg, modal: document.getElementById('modalRoot').textContent }; });
    ok(r3b.kg === 84.2 && r3b.last === 84.2 && /Bodyweight saved/.test(r3b.modal), 'answering Yes saves the Health weight', r3b);
    await page.evaluate(() => { closeModal(); window.__health = { found: true, kg: 83.9, date: new Date(Date.now() + 120e3).toISOString() }; });
    const r3c = await page.evaluate(async () => { await zagSyncHealthBodyweight(false); zagAnswerHealthWeight(false); const again = await zagSyncHealthBodyweight(false); return { kg: st.bodyweightKg, again, modal: document.getElementById('modalRoot').textContent }; });
    ok(r3c.kg === 84.2 && r3c.again === 'ignored' && !/New weight/.test(r3c.modal), 'answering No keeps the current weight and that weigh-in is not asked about again', r3c);
    await page.evaluate(() => { window.__health = { found: false }; });
    ok(await page.evaluate(async () => (await zagSyncHealthBodyweight(false)) === 'none' && st.bodyweightKg === 84.2), 'no Health data: nothing changes');
    await page.evaluate(() => { window.__health = { found: true, kg: 84, date: new Date(Date.now() + 300e3).toISOString() }; window.ZagNativePlugins.ZagHealth.latestBodyweight = () => new Promise(() => {}); });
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
    ok(/ZagHealthPlugin/.test(rb) && /com\.apple\.developer\.healthkit/.test(rb) && /NSHealthShareUsageDescription/.test(rb) && /MARKETING_VERSION'\] = '1\.\d+(\.\d+)?'/.test(rb) && (cm2.match(/ZagHealth: registerPlugin\('ZagHealth'\)/g) || []).length === 2, 'iOS build adds the Health plugin, permission, entitlement and a version number');
    ok(fs.existsSync(path.join(root, 'native-widget/ZagHealthPlugin.swift')) && /requestAuthorization\(toShare: nil/.test(fs.readFileSync(path.join(root, 'native-widget/ZagHealthPlugin.swift'), 'utf8')), 'Health plugin only asks to read (never to write)');
    ok(errors.length === 0, 'no script errors (1.1)', errors);
    await ctx.close();
  }
  console.log('H. Weight-stack camera');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
    await ctx.addInitScript(() => {
      try { localStorage.setItem('zagAccountGuideV2724', 'shown'); } catch (_) {}
      window.__scan = { cancelled: false, items: [] };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', registerPlugin: () => ({}) };
      window.ZagNativePlugins = { ZagPurchases: { products: async () => ({ products: [] }), entitlement: async () => ({ verified: true, active: false }), addListener: () => {} },
        ZagStackScan: { scan: async (o) => { window.__scanSource = o && o.source; return window.__scan; } } };
      window.supabase = { createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, from: () => { throw new Error('offline'); } }) };
    });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept().catch(() => {}));
    await page.goto('http://127.0.0.1:8771/', { waitUntil: 'load' }); await page.waitForTimeout(700);
    // Parsing: units, OCR quirks, dual-labelled stacks
    const p = await page.evaluate(() => ({
      plain: zagParseStackText([{ text: '5' }, { text: '10' }, { text: '15' }, { text: '20' }, { text: '25' }], 'kg'),
      lb: zagParseStackText([{ text: '10 LB' }, { text: '20 LBS' }, { text: '3O lb' }, { text: '40 Ib' }], 'kg'),
      both: zagParseStackText([{ text: '5 kg' }, { text: '10 lb' }, { text: '10 kg' }, { text: '20 lb' }, { text: '15 kg' }, { text: '30 lb' }], 'kg'),
      bothLb: zagParseStackText([{ text: '5 kg' }, { text: '10 lb' }, { text: '10 kg' }, { text: '20 lb' }], 'lb'),
      header: zagParseStackText([{ text: 'KG' }, { text: '7.5' }, { text: '12,5' }, { text: '17.5' }, { text: '2024' }], 'lb'),
    }));
    ok(p.plain.unit === 'kg' && JSON.stringify(p.plain.values) === '[5,10,15,20,25]', 'plain numbers read in the app unit', p.plain);
    ok(p.lb.unit === 'lb' && JSON.stringify(p.lb.values) === '[10,20,30,40]', 'lb stack recognised (including OCR "Ib" and "3O")', p.lb);
    ok(p.both.both && p.both.unit === 'kg' && JSON.stringify(p.both.values) === '[5,10,15]' && p.bothLb.unit === 'lb' && JSON.stringify(p.bothLb.values) === '[10,20]', 'stack marked in both: keeps the app unit', { a: p.both, b: p.bothLb });
    ok(p.header.unit === 'kg' && JSON.stringify(p.header.values) === '[7.5,12.5,17.5]', 'unit from a KG label, decimals with commas, silly numbers dropped', p.header);
    // Scan -> check screen -> save, on a lb stack while the app is in kg
    const ex = await page.evaluate(() => { st.weightUnit = st.weightUnit || 'kg'; st.day = 0; workout(); return zagEffectiveMains()[0]; });
    ok(await page.evaluate(() => !!document.querySelector('#exercise-0 .zagStackBtn')), 'each exercise has a camera button');
    await page.evaluate(() => { window.__scan = { cancelled: false, items: [{ text: '10 LB' }, { text: '20 LB' }, { text: '30 LB' }, { text: '40 LB' }, { text: '50 LB' }, { text: '60 LB' }, { text: '70 LB' }, { text: '80 LB' }, { text: '90 LB' }, { text: '100 LB' }] }; zagStackMenu(0); });
    ok(await page.evaluate(() => /Take photo of stack/.test(document.getElementById('modalRoot').textContent)), 'camera menu offers Take photo');
    await page.evaluate(() => zagStackScan(0, 'camera')); await page.waitForTimeout(200);
    const ed = await page.evaluate(() => ({ v: document.getElementById('zagStackValues').value, lbSel: document.getElementById('zagStackUnitLb').classList.contains('sel'), note: document.getElementById('zagStackConvertNote').textContent, src: window.__scanSource }));
    ok(ed.v === '10, 20, 30, 40, 50, 60, 70, 80, 90, 100' && ed.lbSel && /converted/.test(ed.note) && ed.src === 'camera', 'check screen shows the numbers, picks lb and says they will be converted', ed);
    await page.evaluate(() => zagStackSave(0));
    const saved = await page.evaluate((ex) => st.stacks[ex], ex);
    ok(saved && saved.unit === 'lb' && Math.abs(saved.kg[0] - 4.536) < 0.01 && Math.abs(saved.kg[9] - 45.359) < 0.01, 'saved in kg, converted from lb', saved);
    // Rounding to the nearest plate
    const rnd = await page.evaluate((ex) => ({ a: zagStackNearestKg(ex, 20), b: zagStackNearestKg(ex, 200), c: zagStackNearestKg(ex, 1), none: zagStackNearestKg('No Such Machine', 47.3) }), ex);
    ok(Math.abs(rnd.a - 18.144) < 0.01 && Math.abs(rnd.b - (45.359 + 68 * 5 / 2.20462262185)) < 0.01 && Math.abs(rnd.c - 4.536) < 0.01 && rnd.none === 47.3, 'weights snap to the nearest plate (bottom of the stack; above the top 5 lb add-ons); no stack = unchanged', rnd);
    const row = await page.evaluate(() => { const card = document.getElementById('exercise-0'); const inp = card.querySelector('table tr:nth-child(2) input.cell'); return { ph: inp.placeholder, on: card.querySelector('.zagStackBtn').classList.contains('on'), target: card.querySelector('table tr:nth-child(2) td:nth-child(3)').textContent }; });
    const expectPh = await page.evaluate((ex) => String(kgToDisplay(zagStackNearestKg(ex, sets(ex, zagSlotWeek(st.day, 0))[0].kg))), ex);
    ok(row.on && row.ph === expectPh && row.ph !== row.target, 'Actual Weight hint shows the nearest plate; Target Weight stays exact', { row, expectPh });
    await page.evaluate(() => { const btn = document.querySelector('#exercise-0 table tr:nth-child(2) .fist'); one(0, 0, btn); });
    const logged = await page.evaluate((ex) => { const k0 = Object.keys(st.draft)[0]; return { kg: st.draft[k0] && st.draft[k0].kg, expected: zagStackNearestKg(ex, sets(ex, zagSlotWeek(st.day, 0))[0].kg) }; }, ex);
    ok(logged.kg !== undefined && Math.abs(Number(logged.kg) - Number(logged.expected)) < 0.051, 'quick-log fist logs the nearest plate (as shown, to 0.1)', logged);
    // Type instead, kg, then remove
    await page.evaluate(() => { zagStackEditor(0); document.getElementById('zagStackValues').value = '5'; zagStackSetUnit('kg'); zagStackSave(0); });
    ok(await page.evaluate(() => /at least two/.test(document.getElementById('zagStackMsg').textContent)), 'needs at least two numbers');
    await page.evaluate(() => { document.getElementById('zagStackValues').value = '5, 10, 15, 20, 25, 30, 35, 40, 45, 50'; zagStackSave(0); });
    ok(await page.evaluate((ex) => st.stacks[ex].unit === 'kg' && st.stacks[ex].kg[4] === 25 && zagStackNearestKg(ex, 47) === 45 && zagStackNearestKg(ex, 48) === 50 && zagStackNearestKg(ex, 47.5) === 45, ex), 'typed kg stack saved; 47 -> 45, 48 -> 50, halfway -> lighter');
    await page.evaluate(() => { zagStackMenu(0); zagStackRemove(0); });
    ok(await page.evaluate((ex) => !st.stacks[ex] && !document.querySelector('#exercise-0 .zagStackBtn').classList.contains('on'), ex), 'stack can be removed');
    // No photo text found
    await page.evaluate(() => { window.__scan = { cancelled: false, items: [{ text: 'TECHNOGYM' }] }; });
    await page.evaluate(() => zagStackScan(0, 'library')); await page.waitForTimeout(150);
    ok(await page.evaluate(() => /No plate numbers could be read/.test(document.getElementById('modalRoot').textContent) && window.__scanSource === 'library'), 'unreadable photo explained; can choose a photo instead');
    ok(errors.length === 0, 'no script errors (stack camera)', errors);
    const rb = fs.readFileSync(path.join(root, 'native-widget/install.rb'), 'utf8');
    ok(/ZagStackScanPlugin/.test(rb) && /NSCameraUsageDescription/.test(rb) && fs.existsSync(path.join(root, 'native-widget/ZagStackScanPlugin.swift')), 'iOS build adds the scanner and camera permission text');
    await ctx.close();
  }
  console.log('I. 2 / 2.5 / 5 rounding buttons');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); } catch (_) {} });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept().catch(() => {}));
    await page.goto('http://127.0.0.1:8771/', { waitUntil: 'load' }); await page.waitForTimeout(600);
    const r = await page.evaluate(() => { st.units = 'kg'; return { a: zagRoundToStepKg(108.8, 5), b: zagRoundToStepKg(108.8, 2.5), c: zagRoundToStepKg(106.4, 2.5), d: zagRoundToStepKg(13.1, 2), e: zagRoundToStepKg(13, 2), f: zagRoundToStepKg(47.5, 5), g: zagRoundToStepKg(0, 5), h: zagRoundToStepKg('', 5) }; });
    ok(r.a === 110 && r.b === 110 && r.c === 107.5 && r.d === 14 && r.e === 12 && r.f === 45 && r.g === 0 && r.h === '', 'rounds to the nearest 2 / 2.5 / 5 (halfway goes lighter)', r);
    const lb = await page.evaluate(() => { st.units = 'lb'; const a = kgToDisplay(zagRoundToStepKg(50, 5)), b = kgToDisplay(zagRoundToStepKg(50, 10)), c = kgToDisplay(zagRoundToStepKg(20, 2.5)); st.units = 'kg'; return { a, b, c }; });
    ok(lb.a === 110 && lb.b === 110 && lb.c === 45, 'in lb mode it rounds in pounds (50 kg = 110.2 lb -> 110; 20 kg = 44.1 lb -> 45 on 2.5)', lb);
    await page.evaluate(() => { st.units = 'kg'; st.day = 0; const ex = zagEffectiveMains()[0]; st.max[ex] = 63; save(); workout(); });
    ok(await page.evaluate(() => { const b = [...document.querySelectorAll('#exercise-0 .zagWeightTools button')].map(x => x.textContent); return JSON.stringify(b) === '["📷","2","2.5","5","kg"]'; }), 'each exercise shows camera, 2, 2.5, 5 and the kg / lb button');
    await page.evaluate(() => { toggleExerciseCard(0); zagToggleRoundStep(0, 5); });
    const st5 = await page.evaluate(() => { const ex = zagEffectiveMains()[0], t = sets(ex, zagSlotWeek(st.day, 0)); const rows = [...document.querySelectorAll('#exercise-0 table tr')].slice(1); return { on: [...document.querySelectorAll('#exercise-0 .zagStepBtn.on')].map(x => x.textContent), ph: rows.map(r => r.querySelector('input.cell').placeholder), want: t.map(x => x.backoff ? '' : String(kgToDisplay(Math.round(x.kg / 5) * 5))), open: !document.getElementById('exercise-0').classList.contains('collapsed') }; });
    ok(JSON.stringify(st5.on) === '["5"]' && st5.open && st5.ph.every((p, i) => st5.want[i] === '' || Number(p) % 5 === 0), '5 on: hints are multiples of 5, card stays open', st5);
    await page.evaluate(() => zagToggleRoundStep(0, 2));
    ok(await page.evaluate(() => JSON.stringify([...document.querySelectorAll('#exercise-0 .zagStepBtn.on')].map(x => x.textContent)) === '["2"]'), 'only one rounding button on at a time');
    await page.evaluate(() => zagToggleRoundStep(0, 2));
    ok(await page.evaluate(() => document.querySelectorAll('#exercise-0 .zagStepBtn.on').length === 0 && !st.roundSteps[zagEffectiveMains()[0]]), 'tapping again turns it off');
    // Pounds: buttons become 2.5 / 5 / 10, and choices carry across a unit switch
    const sw = await page.evaluate(() => { const ex = zagEffectiveMains()[0]; const out = {};
      zagToggleRoundStep(0, 2); st.units = 'lb'; workout(); out.lbButtons = [...document.querySelectorAll('#exercise-0 .zagStepBtn')].map(x => x.textContent); out.lbOn = [...document.querySelectorAll('#exercise-0 .zagStepBtn.on')].map(x => x.textContent);
      zagToggleRoundStep(0, 10); st.units = 'kg'; workout(); out.kgOn = [...document.querySelectorAll('#exercise-0 .zagStepBtn.on')].map(x => x.textContent);
      st.units = 'lb'; zagToggleRoundStep(0, 2.5); st.units = 'kg'; workout(); out.kgFromLb25 = [...document.querySelectorAll('#exercise-0 .zagStepBtn.on')].map(x => x.textContent);
      st.roundSteps[ex] = 5; out.legacy = zagRoundStep(ex); st.units = 'lb'; out.legacyLb = zagRoundStep(ex); st.units = 'kg'; delete st.roundSteps[ex]; workout(); return out; });
    ok(JSON.stringify(sw.lbButtons) === '["2.5","5","10"]' && JSON.stringify(sw.lbOn) === '["5"]' && JSON.stringify(sw.kgOn) === '["5"]' && JSON.stringify(sw.kgFromLb25) === '["2.5"]' && sw.legacy === 5 && sw.legacyLb === 10, 'lb buttons are 2.5 / 5 / 10; kg 2 -> lb 5, lb 10 -> kg 5, lb 2.5 -> kg 2.5', sw);
    // Rounding beats a saved stack; saving a stack turns rounding off
    await page.evaluate(() => { zagStackEditor(0); document.getElementById('zagStackValues').value = '7, 14, 21, 28, 35, 42, 49, 56'; zagStackSetUnit('kg'); zagStackSave(0); zagToggleRoundStep(0, 5); });
    const both = await page.evaluate(() => { const ex = zagEffectiveMains()[0]; return { fill: zagStackFillKg(ex, 47), camOn: document.querySelector('#exercise-0 .zagStackBtn').classList.contains('on') }; });
    ok(both.fill === 45 && !both.camOn, 'a rounding button that is on is used instead of the stack', both);
    await page.evaluate(() => { zagStackEditor(0); zagStackSave(0); });
    ok(await page.evaluate(() => { const ex = zagEffectiveMains()[0]; return !st.roundSteps[ex] && zagStackFillKg(ex, 47) === 49; }), 'saving a stack switches rounding off and uses the stack again');
    await page.evaluate(() => { const ex = zagEffectiveMains()[0]; delete st.stacks[ex]; zagToggleRoundStep(0, 2.5); workout(); const btn = document.querySelector('#exercise-0 table tr:nth-child(7) .fist'); one(0, 5, btn); });
    const lg = await page.evaluate(() => { const ex = zagEffectiveMains()[0], t = sets(ex, zagSlotWeek(st.day, 0))[5]; const v = st.draft[k(ex, 5, zagSlotOcc(zagEffectiveMains(), 0))]; return { kg: Number(v.kg), planned: t.kg, r: v.r }; });
    ok(Math.abs(lg.kg / 2.5 - Math.round(lg.kg / 2.5)) < 1e-6 && Math.abs(lg.kg - lg.planned) <= 1.25, 'quick-log fist logs the 2.5-rounded weight', lg);
    const w = await page.evaluate(() => { const t = document.querySelector('#exercise-0 .exerciseControls'); return { sw: t.scrollWidth, cw: t.clientWidth }; });
    ok(w.sw <= w.cw + 1, 'buttons fit on a 390-wide phone without overflowing', w);
    ok(errors.length === 0, 'no script errors (rounding)', errors);
    await ctx.close();
  }
  console.log('J. Rounding fills real values, stack add-ons, PB repair');
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); } catch (_) {} });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); let lastAlert = ''; page.on('dialog', d => { lastAlert = d.message(); d.accept().catch(() => {}); });
    await page.goto('http://127.0.0.1:8771/', { waitUntil: 'load' }); await page.waitForTimeout(700);
    await page.evaluate(() => { st.units = 'kg'; st.day = 0; st.draft = {}; const ex = zagEffectiveMains()[0]; st.max[ex] = 63; delete (st.roundSteps || {})[ex]; delete (st.stacks || {})[ex]; save(); workout(); toggleExerciseCard(0); zagToggleRoundStep(0, 5); });
    const f = await page.evaluate(() => { const ex = zagEffectiveMains()[0], ts = sets(ex, zagSlotWeek(st.day, 0)); const rows = [...document.querySelectorAll('#exercise-0 table tr')].slice(1); return { vals: rows.map(r => r.querySelector('input.cell').value), want: ts.map(t => t.backoff ? '' : String(kgToDisplay(Math.round(t.kg / 5 - 1e-9) * 5))), auto: Object.values(st.draft).filter(v => v.kgAuto).length, n: ts.filter(t => !t.backoff).length }; });
    ok(f.vals.every((v, i) => f.want[i] === '' ? v === '' : Number(v) % 5 === 0 && v !== '') && f.auto === f.n, 'turning 5 on fills the Actual Weight boxes with real rounded values', f);
    // Typed weight is kept; auto values alone never count as a logged set
    await page.evaluate(() => { const ex = zagEffectiveMains()[0]; field(k(ex, 1, zagSlotOcc(zagEffectiveMains(), 0)), 'kg', '33'); });
    lastAlert = '';
    const fin = await page.evaluate(() => { const before = st.history.length; finish(); return { logged: st.history.length - before }; });
    await page.waitForTimeout(200); fin.alert = lastAlert;
    ok(/Log at least one valid set|Enter at least/.test(fin.alert) && fin.logged === 0, 'finishing with only auto weights (no reps) logs nothing', fin);
    await page.evaluate(() => { document.querySelector('.streakOverlay')?.remove(); workout(); });
    const typed = await page.evaluate(() => { const ex = zagEffectiveMains()[0], v = st.draft[k(ex, 1, zagSlotOcc(zagEffectiveMains(), 0))]; return { kg: v.kg, auto: !!v.kgAuto }; });
    ok(Number(typed.kg) === 33 && !typed.auto, 'a weight you type stays yours (not replaced by rounding)', typed);
    await page.evaluate(() => { const btn = document.querySelector('#exercise-0 table tr:nth-child(4) .fist'); one(0, 2, btn); });
    const one2 = await page.evaluate(() => { const ex = zagEffectiveMains()[0], ts = sets(ex, zagSlotWeek(st.day, 0)), v = st.draft[k(ex, 2, zagSlotOcc(zagEffectiveMains(), 0))]; return { kg: Number(v.kg), r: v.r, want: Math.round(ts[2].kg / 5 - 1e-9) * 5, wantR: ts[2].r }; });
    ok(one2.kg === one2.want && String(one2.r) === String(one2.wantR), 'the fist logs the rounded weight with the target reps', one2);
    await page.evaluate(() => zagToggleRoundStep(0, 5));
    const off = await page.evaluate(() => { const rows = [...document.querySelectorAll('#exercise-0 table tr')].slice(1); return rows.map(r => r.querySelector('input.cell').value); });
    ok(off[0] === '' && off[1] === '33' && off[2] !== '', 'turning it off clears auto weights but keeps typed / logged ones', off);
    await page.evaluate(() => { const ex = zagEffectiveMains()[0]; field(k(ex, 1, zagSlotOcc(zagEffectiveMains(), 0)), 'kg', ''); zagToggleRoundStep(0, 5); const before = st.history.length; finish(); window.__fin = { added: st.history.length - before }; document.querySelector('.streakOverlay')?.remove(); });
    ok(await page.evaluate(() => window.__fin.added === 1 && st.history[0].sets.length === 1), 'with rounding on, finishing logs only the set that was really done (auto weights alone are ignored)', await page.evaluate(() => ({ fin: window.__fin, sets: st.history[0] && st.history[0].sets })));
    // Stack add-on plates above the top
    const add = await page.evaluate(() => { const ex = 'Test Machine'; st.stacks = st.stacks || {}; st.stacks[ex] = { kg: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100], unit: 'kg', values: [] }; const a = [zagStackNearestKg(ex, 101), zagStackNearestKg(ex, 103.6), zagStackNearestKg(ex, 107), zagStackNearestKg(ex, 98)]; st.stacks[ex] = { kg: [10, 20].map(v => v / 2.20462262185).concat([200 / 2.20462262185]), unit: 'lb', values: [] }; st.units = 'lb'; const b = kgToDisplay(zagStackNearestKg(ex, 210 / 2.20462262185)); st.units = 'kg'; delete st.stacks[ex]; return { a, b }; });
    ok(JSON.stringify(add.a) === '[100,102.5,107.5,100]' && add.b === 210, 'above the top of the stack it adds 2.5 kg plates (5 lb on a lb stack)', add);
    // PB repair: the exact situation from 6 Nov / 2 Dec
    const rep = await page.evaluate(() => { const ex = 'Pin Machine Chest Fly'; localStorage.removeItem('zagManualPBOverridesV288');
      st.history.push({ date: '06/11/2026, 17:00:39', day: 'Chest 2', sets: [{ exercise: ex, kg: 112, reps: 2 }, { exercise: ex, kg: 124, reps: 1 }] });
      st.max[ex] = 100; st.repsAtMax[ex] = 0; const fixed = zagRepairPBsFromHistory(); return { fixed, max: st.max[ex], reps: st.repsAtMax[ex] }; });
    ok(rep.fixed.includes('Pin Machine Chest Fly') && rep.max === 124 && rep.reps === 1, 'a PB lost to an old cloud copy is rebuilt from the history (124 kg x 1)', rep);
    const man = await page.evaluate(() => { const ex = 'Pin Machine Chest Fly'; localStorage.setItem('zagManualPBOverridesV288', JSON.stringify({ [ex]: { kg: 110, reps: 1, at: Date.now() } })); st.max[ex] = 110; const fixed = zagRepairPBsFromHistory(); localStorage.removeItem('zagManualPBOverridesV288'); return { fixed, max: st.max[ex] }; });
    ok(!man.fixed.includes('Pin Machine Chest Fly') && man.max === 110, 'a max you set by hand is respected', man);
    const merge = await page.evaluate(() => { const ex = 'Pin Machine Chest Fly'; st.max[ex] = 124; st.repsAtMax[ex] = 1; zagMergeCloudPBMap({ [ex]: { kg: 100, reps: null }, 'Barbell Row': { kg: 999, reps: 1 } }); const out = { fly: st.max[ex], row: st.max['Barbell Row'] }; return out; });
    ok(merge.fly === 124 && merge.row === 999, 'first sync: an older cloud PB never lowers the phone; a stronger cloud PB is kept', merge);
    // Parse returns the raw text for the check screen
    ok(await page.evaluate(() => /7 · 100/.test(zagParseStackText([{ text: '7' }, { text: '100' }], 'kg').raw)), 'the check screen can show what the camera read');
    // Stack photos read with positions (modelled on real stacks): gaps, misreads, dual kg/lb, 1-2-3 tape, no numbers
    const sp = await page.evaluate(() => {
      const it = (text, x, y, h, nums) => ({ text, x, y, h, confidence: 0.9, numbers: nums || [] }), n = (text, x, y, h) => ({ text, x, y, h });
      const dual = (hideKg, extra) => { const rows = [[20,9,.23],[35,16,.32],[50,23,.39],[65,30,.46],[80,36,.53],[95,43,.60],[110,50,.66],[125,57,.72],[140,64,.77],[155,71,.82],[170,77,.87]], out = [];
        rows.forEach(([lb, kg, y], i) => { const h = .025 - i * .001, nums = [n(lb === 110 ? '11O' : String(lb), .43 + i * .002, y, h)]; if (!hideKg.includes(kg)) nums.push(n(String(kg), .565 - i * .001, y, h));
          out.push(it(nums.map(z => z.text).join(' '), .5, y, h, nums), it('LB. KG.', .5, y + h * .9, h * .4)); });
        return out.concat(extra || []); };
      const kgStack = []; for (let v = 5, i = 0; v <= 100; v += 5, i++) { if (v === 95) continue; const y = .17 + i * .024, x = .41 + i * .0015; kgStack.push(v === 50 ? it('S0KG', x, y, .012, [n('0', x, y, .012)]) : it(v + 'KG', x, y, .012, [n(String(v), x - .005, y, .012)])); }
      kgStack.push(it('CAUTION', .2, .3, .02));
      const tape = [it('Triceps Pectoralis Group', .4, .03, .02), it('CYBEX 1500-9', .45, .93, .01, [n('1500', .45, .93, .01)])];
      for (let v = 1; v <= 19; v++) { if ([3, 10, 11, 15, 16].includes(v)) continue; const t = v === 17 ? '13' : String(v), y = .14 + (v - 1) * .042, x = .29 + (v - 1) * .005; tape.push(it(t, x, y, .02, [n(t, x, y, .02)])); }
      const sn = []; [5,10,15,20,25,30,35,40,45,50,60,65,70,75,80,85,90].forEach(v => { const i = v / 5 - 1, y = .19 + i * .039, x = .39 + i * .0015; sn.push(it(v === 5 ? '5kg' : String(v), x, y, .015, [n(String(v), x, y, .015)])); });
      sn.push(it('S/N 105440', .47, .93, .012, [n('105440', .5, .93, .012)]), it('SM11 - Free Std Adj Pulley', .47, .91, .01, [n('11', .4, .91, .01)]));
      const none = [it('CAUTION', .2, .27, .03), it('Keep away from moving parts.', .2, .3, .01), it('400000216', .25, .34, .006, [n('400000216', .25, .34, .006)])];
      const j = r => ({ unit: r.unit, values: r.values.join(','), filled: (r.filled || []).join(','), both: r.both, numbered: r.numbered });
      return { dualKg: j(zagParseStackText(dual([36], [it('7', .6, .535, .02, [n('7', .6, .535, .02)])]), 'kg')), dualLb: j(zagParseStackText(dual([36]), 'lb')),
        dualHidden: j(zagParseStackText(dual([9, 16, 23, 36, 43, 57, 64, 71]), 'kg')), kgStack: j(zagParseStackText(kgStack, 'lb')), tape: j(zagParseStackText(tape, 'kg')),
        sn: j(zagParseStackText(sn, 'kg')), none: j(zagParseStackText(none, 'kg')) };
    });
    ok(sp.dualKg.unit === 'kg' && sp.dualKg.both && sp.dualKg.values === '9,16,23,30,36,43,50,57,64,71,77' && sp.dualKg.filled === '36', 'kg + lb stack in kg: kg side used, a covered 36 filled in from the lb side, stray 7 ignored', sp.dualKg);
    ok(sp.dualLb.unit === 'lb' && sp.dualLb.values === '20,35,50,65,80,95,110,125,140,155,170', 'kg + lb stack in lb: lb side used, "11O" read as 110', sp.dualLb);
    ok(sp.dualHidden.values.split(',').length === 11 && sp.dualHidden.values.startsWith('9,16,23,30'), 'mostly unreadable kg side: worked out from the lb side', sp.dualHidden);
    ok(sp.kgStack.unit === 'kg' && sp.kgStack.values === Array.from({ length: 20 }, (_, i) => (i + 1) * 5).join(',') && sp.kgStack.filled === '50,95', 'kg-labelled stack: rubbed-out 95 and misread 50 filled in by the 5 kg step', sp.kgStack);
    ok(sp.tape.numbered && sp.tape.values === Array.from({ length: 19 }, (_, i) => i + 1).join(','), 'handwritten 1, 2, 3... tape: gaps filled, misread 13 ignored, numbered 1-19', sp.tape);
    ok(sp.sn.values === '5,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,90' && sp.sn.unit === 'kg', 'missing 55 filled; serial and model numbers ignored', sp.sn);
    ok(sp.none.values === '', 'stack with no numbers: nothing invented', sp.none);
    const numbered = await page.evaluate(() => { zagStackEditor(0, { unit: 'kg', values: [], both: false, raw: '', filled: [] }); const intro = document.getElementById('modalRoot').textContent; document.getElementById('zagStackCount').value = '12'; zagStackNumberPlates(); return { intro, v: document.getElementById('zagStackValues').value }; });
    ok(/how many plates/.test(numbered.intro) && numbered.v === '1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12', 'plates without numbers: enter the count and they are numbered 1-12', numbered);
    await page.evaluate(() => closeModal());
    ok(errors.length === 0, 'no script errors (fixes J)', errors);
    await ctx.close();
  }
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
