// Browser check (1.3): "Reps" group challenges — edit box, exercise + weight picker, saving,
// Reps tab with podium/leaderboard; reps come only from logged workouts (exact weight).
// Simulated Supabase client.  node tests/e2e/reps.e2e.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8773, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-GB' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, tips: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); const alerts = []; page.on('dialog', d => { alerts.push(d.message()); d.accept().catch(() => {}); });
  await page.goto('http://127.0.0.1:8773/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  await S(() => {
    window.zagApplyVerifiedEntitlement && window.zagApplyVerifiedEntitlement({ verified: true, active: true });
    window.zagProEntitled = true;
    window.__db = { group: { id: 'g1', name: 'Zag Gym', owner_id: 'me1', invite_code: 'ABC123', reps: false, rep_challenges: [] }, rep_bests: [], updates: [], upserts: [] };
    zagSession = { user: { id: 'me1', email: 'me@x.y', user_metadata: { username: 'me' } }, access_token: 't' };
    const q = (table) => { const o = { _op: 'select', _body: null, _f: {},
      select() { return o }, eq(k, v) { o._f[k] = v; return o }, in() { return o }, order() { return o },
      update(b) { o._op = 'update'; o._body = b; return o },
      upsert(rows) { window.__db.upserts.push(rows); (Array.isArray(rows) ? rows : [rows]).forEach(r => { const i = window.__db.rep_bests.findIndex(x => x.user_id === r.user_id && x.exercise_name === r.exercise_name && x.weight_kg === r.weight_kg); if (i >= 0) window.__db.rep_bests[i] = r; else window.__db.rep_bests.push(r); }); return Promise.resolve({ error: null }) },
      insert() { return Promise.resolve({ error: null }) },
      maybeSingle() { return o }, single() { return o },
      then(res) { if (table === 'groups') { if (o._op === 'update') { window.__db.updates.push(o._body); Object.assign(window.__db.group, o._body); } res({ data: { ...window.__db.group }, error: null }); } else res({ data: [], error: null }); } }; return o; };
    zagSb = { auth: { getSession: async () => ({ data: { session: zagSession } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
      from: q,
      rpc: async (n) => {
        if (n === 'zag_my_groups') return { data: [{ ...window.__db.group, my_role: 'owner' }], error: null };
        if (n === 'zag_group_members') return { data: [{ user_id: 'me1', username: 'me', display_name: 'Me', role: 'owner', pb_values: {} }, { user_id: 'r2', username: 'Ryan26', display_name: 'Ryan26', role: 'member', pb_values: {} }, { user_id: 't3', username: 'Tren', display_name: 'Tren Zagni', role: 'member', pb_values: {} }], error: null };
        if (n === 'zag_group_config') return { data: [{ combined: true, bodyweight: true, individual: true, ratio_combined: true, ratio_individual: true, exercises: ['Barbell Row'] }], error: null };
        if (n === 'zag_group_rep_bests') { const ch = window.__db.group.rep_challenges || []; return { data: window.__db.rep_bests.filter(r => ch.some(c => c.exercise === r.exercise_name && Math.abs(c.kg - r.weight_kg) < 0.001)).concat([{ user_id: 'r2', exercise_name: 'Bench Press Flat', weight_kg: 100, reps: 8 }, { user_id: 't3', exercise_name: 'Bench Press Flat', weight_kg: 100, reps: 3 }]), error: null }; }
        return { data: null, error: null };
      } };
    // My logged sets: 6 reps at exactly 100 kg, 10 reps at 90 kg (does not count), 4 reps at 105 (does not count)
    st.history = [{ date: '01/12/2026', at: Date.now() - 86400000, sets: [{ exercise: 'Bench Press Flat', kg: 100, reps: 6 }, { exercise: 'Bench Press Flat', kg: 90, reps: 10 }, { exercise: 'Bench Press Flat', kg: 105, reps: 4 }] }];
    st.onlineGroupConfigs = {}; st.repManual = {}; st.repSynced = {}; st.units = 'kg';
  });
  await S(() => zagOpenOnlineGroup('g1')); await page.waitForTimeout(400);
  ok(await S(() => ![...document.querySelectorAll('.groupMainTab')].some(b => /Reps/.test(b.textContent))), 'no Reps tab until the host switches it on');
  await S(() => zagEditOnlineGroup());
  const box = await S(() => { const b = document.getElementById('gRepsOuter'); const ratio = document.getElementById('gRatioOuter'); const ex = document.querySelector('#modalRoot .exerciseChooser'); return { exists: !!b, order: !!(ratio && b && ex && (ratio.compareDocumentPosition(b) & 4) && (b.compareDocumentPosition(ex) & 4)), sel: b && b.classList.contains('selected'), panel: document.getElementById('gRepsPanel').innerHTML }; });
  ok(box.exists && box.order && !box.sel && box.panel === '', 'Reps box sits between Bodyweight Ratio and Exercises, off by default', box);
  await S(() => document.getElementById('gRepsOuter').click()); await page.waitForTimeout(50);
  ok(await S(() => document.getElementById('gRepsOuter').classList.contains('selected') && /Select exercises/.test(document.getElementById('gRepsPanel').textContent)), 'tapping Reps lights it up and shows Select exercises');
  await S(() => document.querySelector('#gRepsPanel .zagRepPickHead').click()); await page.waitForTimeout(50);
  ok(await S(() => [...document.querySelectorAll('#gRepsPanel .groupExercisePill')].some(b => b.textContent === 'Bench Press Flat') && [...document.querySelectorAll('#gRepsPanel .groupExercisePill')].some(b => b.textContent === 'Plate Loaded Shoulder Press')), 'exercise list opens (includes Plate Loaded Shoulder Press)');
  await S(() => [...document.querySelectorAll('#gRepsPanel .groupExercisePill')].find(b => b.textContent === 'Bench Press Flat').click()); await page.waitForTimeout(80);
  ok(await S(() => { const r = document.querySelector('#gRepsPanel .zagRepRow'); return !!r && /Bench Press Flat/.test(r.textContent) && !!r.querySelector('input') && /kg/.test(r.textContent); }), 'chosen exercise shows with a weight box next to it');
  await S(() => { window.__alert = ''; }); await S(() => zagSaveOnlineGroupEdit()); await page.waitForTimeout(150);
  ok(await S(() => window.__db.updates.length === 0), 'cannot save Reps without a weight');
  await page.fill('#gRepsPanel .zagRepRow input', '100');
  await page.screenshot({ path: '/tmp/reps-edit.png' });
  await S(() => zagSaveOnlineGroupEdit()); await page.waitForTimeout(600);
  const upd = await S(() => window.__db.updates[0]);
  ok(upd && upd.reps === true && JSON.stringify(upd.rep_challenges) === '[{"exercise":"Bench Press Flat","kg":100}]', 'saves reps + challenge (exercise and kg) to the group', upd);
  const tab = await S(() => [...document.querySelectorAll('.groupMainTab')].map(b => b.textContent));
  ok(tab.includes('Reps') && tab.length === 4, 'group shows a 4th Reps tab', tab);
  const up = await S(() => window.__db.rep_bests.find(r => r.user_id === 'me1'));
  ok(up && up.reps === 6 && up.logged_reps === 6 && up.weight_kg === 100, 'my reps at exactly 100 kg (6) were worked out from my workouts and uploaded', up);
  await S(() => zagRenderRealGroup('reps', '0')); await page.waitForTimeout(80);
  const board = await S(() => { const rows = [...document.querySelectorAll('.zagOnlineMember')].map(r => r.textContent.replace(/\s+/g, ' ').trim()); return { rows, mine: document.querySelector('.zagRepsMine')?.textContent.replace(/\s+/g, ' '), strip: document.querySelector('.exerciseTabStrip')?.textContent }; });
  ok(board.rows.length === 3 && /Ryan26.*8 reps/.test(board.rows[0]) && /Me.*6 reps/.test(board.rows[1]) && /Tren.*3 reps/.test(board.rows[2]), 'Reps leaderboard ranks by reps', board);
  ok(/Bench Press Flat · 100 kg/.test(board.strip) && !board.mine && /from your logged workouts/.test(await S(() => document.getElementById('screen').textContent)), 'shows the challenge; no "Your best / Enter my reps" box', board);
  await page.screenshot({ path: '/tmp/reps-board.png', fullPage: false });
  // Manual entry: 9 reps -> leads; cannot go below logged 6
  ok(await S(() => !/Enter my reps/.test(document.getElementById('screen').textContent)), 'no Enter my reps button');
  await S(() => { st.repManual = { [zagRepKey('Bench Press Flat', 100)]: 9 }; st.repSynced = {}; return zagSyncRepBests(); });
  ok(await S(() => window.__db.rep_bests.find(r => r.user_id === 'me1').reps === 6 && window.__db.rep_bests.find(r => r.user_id === 'me1').manual_reps === null), 'old typed-in reps are ignored: only workout history counts');
  await S(() => { zagRenderRealGroup('reps', '0'); });
  ok(await S(() => /Me.*6 reps/.test([...document.querySelectorAll('.zagOnlineMember')].map(r => r.textContent.replace(/\s+/g, ' ')).join('|'))), 'leaderboard shows my logged 6 reps');
  await S(() => { st.history.push({ date: '02/12/2026', at: Date.now(), sets: [{ exercise: 'Bench Press Flat', kg: 100, reps: 11 }] }); return zagSyncRepBests(); });
  ok(await S(() => window.__db.rep_bests.find(r => r.user_id === 'me1').reps === 11), 'a newly logged set at that weight updates my reps');

  // Same exercise at two weights
  await S(() => { closeModal(); zagEditOnlineGroup(); }); await page.waitForTimeout(80);
  await S(() => document.querySelector('#gRepsPanel .zagRepPickHead').click());
  ok(await S(() => [...document.querySelectorAll('#gRepsPanel .groupExercisePill')].some(b => b.textContent === 'Bench Press Flat')), 'an exercise already in Reps can be picked again');
  await S(() => [...document.querySelectorAll('#gRepsPanel .groupExercisePill')].find(b => b.textContent === 'Bench Press Flat').click());
  const ins = await page.$$('#gRepsPanel .zagRepRow input'); await ins[1].fill('100');
  await S(() => { window.__db.updates = []; return zagSaveOnlineGroupEdit(); }); await page.waitForTimeout(150);
  ok(await S(() => window.__db.updates.length === 0), 'the same exercise twice at the same weight is refused');
  await ins[1].fill('120'); await S(() => zagSaveOnlineGroupEdit()); await page.waitForTimeout(600);
  ok(await S(() => JSON.stringify(window.__db.updates[0]?.rep_challenges) === '[{"exercise":"Bench Press Flat","kg":100},{"exercise":"Bench Press Flat","kg":120}]'), 'Bench Press Flat saved at 100 kg and 120 kg', await S(() => window.__db.updates));
  await S(() => zagRenderRealGroup('reps', '1')); await page.waitForTimeout(80);
  ok(await S(() => [...document.querySelectorAll('.exerciseTabStrip .exerciseTab')].map(b => b.textContent).join('|') === 'Bench Press Flat · 100 kg|Bench Press Flat · 120 kg'), 'both weights get their own leaderboard');
  ok(/create table if not exists public\.rep_bests/.test(fs.readFileSync(path.join(root, 'supabase/005_rep_challenges.sql'), 'utf8')), 'server SQL file included');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
