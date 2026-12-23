// Browser check (1.5): Cardio group challenges — edit box, fastest time over a distance, longest distance,
// leaderboards, bests from logged Cardio sessions.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8784, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-GB' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, tips: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept().catch(() => {}));
  await page.goto('http://127.0.0.1:8784/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  await S(() => {
    window.zagApplyVerifiedEntitlement && window.zagApplyVerifiedEntitlement({ verified: true, active: true }); window.zagProEntitled = true;
    window.__db = { group: { id: 'g1', name: 'Zag Gym', owner_id: 'me1', invite_code: 'ABC123', reps: false, rep_challenges: [], cardio: false, cardio_challenges: [] }, cb: [], updates: [] };
    zagSession = { user: { id: 'me1', email: 'me@x.y', user_metadata: { username: 'me' } }, access_token: 't' };
    const q = (table) => { const o = { _op: 'select', select() { return o }, eq() { return o }, in() { return o }, order() { return o }, maybeSingle() { return o }, single() { return o },
      update(b) { o._op = 'update'; o._b = b; return o }, insert() { return Promise.resolve({ error: null }) },
      upsert(rows) { if (table === 'cardio_bests') (Array.isArray(rows) ? rows : [rows]).forEach(r => { const i = window.__db.cb.findIndex(x => x.user_id === r.user_id && x.type === r.type && x.kind === r.kind && x.dist === r.dist); if (i >= 0) window.__db.cb[i] = r; else window.__db.cb.push(r); }); return Promise.resolve({ error: null }) },
      then(res) { if (table === 'groups') { if (o._op === 'update') { window.__db.updates.push(o._b); Object.assign(window.__db.group, o._b); } res({ data: { ...window.__db.group }, error: null }); } else res({ data: [], error: null }); } }; return o; };
    zagSb = { auth: { getSession: async () => ({ data: { session: zagSession } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, from: q,
      rpc: async (n) => {
        if (n === 'zag_my_groups') return { data: [{ ...window.__db.group, my_role: 'owner' }], error: null };
        if (n === 'zag_group_members') return { data: [{ user_id: 'me1', username: 'me', display_name: 'Me', role: 'owner', pb_values: {} }, { user_id: 'r2', username: 'Ryan26', display_name: 'Ryan26', role: 'member', pb_values: {} }, { user_id: 't3', username: 'Tren', display_name: 'Tren Zagni', role: 'member', pb_values: {} }], error: null };
        if (n === 'zag_group_config') return { data: [{ combined: true, bodyweight: true, individual: true, ratio_combined: true, ratio_individual: true, exercises: ['Barbell Row'] }], error: null };
        if (n === 'zag_group_cardio_bests') return { data: window.__db.cb.concat([{ user_id: 'r2', type: 'run', kind: 'time', dist: 5, value: 1620 }, { user_id: 't3', type: 'run', kind: 'time', dist: 5, value: 1500 }, { user_id: 'r2', type: 'swim', kind: 'distance', dist: 0, value: 1200 }]), error: null };
        return { data: null, error: null };
      } };
    st.cardio = { side: 'casual', unit: 'km', casual: { types: [] }, sessions: [
      { id: 'a', type: 'run', dist: 5.2, time: 1612, date: new Date(Date.now() - 86400000).toISOString() },   // 5.2 km in 26:52 → 5 km ≈ 25:50
      { id: 'b', type: 'run', dist: 3, time: 800, date: new Date().toISOString() },                           // too short for 5 km
      { id: 'c', type: 'swim', dist: 1500, time: 2100, date: new Date().toISOString() } ], healthSeen: {}, healthPending: [] };
    st.onlineGroupConfigs = {};
  });
  await S(() => zagOpenOnlineGroup('g1')); await page.waitForTimeout(400);
  await S(() => zagEditOnlineGroup());
  ok(await S(() => { const c = document.getElementById('gCardioOuter'), r = document.getElementById('gRepsOuter'); return !!c && !!r && (r.compareDocumentPosition(c) & 4) && !c.classList.contains('selected'); }), 'Cardio box under Reps in Edit Group, off by default');
  await S(() => { document.getElementById('gCardioOuter').click(); });
  ok(await S(() => document.getElementById('gCardioOuter').classList.contains('selected') && /Add cardio challenge/.test(document.getElementById('gCardioPanel').textContent)), 'tapping Cardio lights it and shows Add cardio challenge');
  await S(() => { zagGcAdd(); zagGcAdd(); zagGcSet(1, 'type', 'swim'); zagGcSet(1, 'kind', 'distance'); });
  const panel = await S(() => ({ rows: document.querySelectorAll('#gCardioPanel .zagGcRow').length, dist: document.querySelector('#gCardioPanel .zagGcDist input')?.value, txt: document.getElementById('gCardioPanel').textContent }));
  ok(panel.rows === 2 && panel.dist === '5' && /Fastest time/.test(panel.txt) && /Longest distance/.test(panel.txt), 'two challenges: Run 5 km fastest, Swim longest', panel);
  await page.screenshot({ path: '/tmp/gc-edit.png' });
  await S(() => zagSaveOnlineGroupEdit()); await page.waitForTimeout(700);
  const upd = await S(() => window.__db.updates[0]);
  ok(upd && upd.cardio === true && JSON.stringify(upd.cardio_challenges) === '[{"type":"run","kind":"time","dist":5},{"type":"swim","kind":"distance","dist":0}]', 'saved to the group', upd);
  const tabs = await S(() => [...document.querySelectorAll('.groupMainTab')].map(b => b.textContent));
  ok(tabs.includes('Cardio'), 'group shows a Cardio tab', tabs);
  ok(await S(() => window.__db.cb.some(r => r.type === 'run' && r.kind === 'time' && r.value === Math.round(1612 * 5 / 5.2)) && window.__db.cb.some(r => r.type === 'swim' && r.kind === 'distance' && r.value === 1500)), 'my bests worked out from Cardio sessions and uploaded', await S(() => window.__db.cb));
  await S(() => zagRenderRealGroup('cardio', '0')); await page.waitForTimeout(80);
  const b1 = await S(() => [...document.querySelectorAll('.zagOnlineMember')].map(r => r.textContent.replace(/\s+/g, ' ').trim()));
  ok(b1.length === 3 && /Tren.*25:00/.test(b1[0]) && /Me.*25:5\d/.test(b1[1]) && /Ryan26.*27:00/.test(b1[2]), 'Run 5 km: fastest time first', b1);
  await page.screenshot({ path: '/tmp/gc-board.png' });
  await S(() => zagRenderRealGroup('cardio', '1')); await page.waitForTimeout(80);
  const b2 = await S(() => [...document.querySelectorAll('.zagOnlineMember')].map(r => r.textContent.replace(/\s+/g, ' ').trim()));
  ok(/Me.*1500 m/.test(b2[0]) && /Ryan26.*1200 m/.test(b2[1]) && /Tren.*—/.test(b2[2]), 'Swim longest: biggest distance first, no swim shows —', b2);

  // Beat it
  await S(() => zagRenderRealGroup('cardio', '0'));
  ok(await S(() => !/Log in Cardio/.test(document.getElementById('screen').textContent) && !!document.querySelector('[onclick="zagGcBeatIt(0)"]')), 'Beat it button replaces Log in Cardio');
  const m1 = await S(() => { zagGcBeatIt(0); return { txt: document.getElementById('modalRoot').textContent.replace(/\s+/g, ' '), dist: document.getElementById('gcBDist').value }; });
  ok(/Time to beat: 25:00 \(Tren Zagni\)/.test(m1.txt) && /Your best: 25:5\d/.test(m1.txt) && m1.dist === '5', 'shows time to beat, your best, distance filled in', m1);
  await page.screenshot({ path: '/tmp/gc-beat.png' });
  const m2 = await S(async () => { zagGcBeatTimer(0); const running = !!document.querySelector('.cdTimerBtn.on'); zagCd().timer.start -= (24 * 60 + 30) * 1000; zagGcBeatFinish(); const t = document.getElementById('gcBTime').value; await zagGcBeatSave(0); await new Promise(r => setTimeout(r, 200));
    return { running, t, rows: [...document.querySelectorAll('.zagOnlineMember')].map(r => r.textContent.replace(/\s+/g, ' ').trim()), modal: document.getElementById('modalRoot').textContent, sess: zagCd().sessions.slice(-1)[0] }; });
  ok(m2.running && m2.t === '24:30' && /Me.*24:30/.test(m2.rows[0]) && /New best/.test(m2.modal) && m2.sess.source === 'timer' && m2.sess.dist === 5, 'timer → Finish → Save: new best, top of the leaderboard, saved to Cardio', m2);
  await S(() => { closeModal(); zagRenderRealGroup('cardio', '1'); zagGcBeatIt(1); });
  ok(await S(() => /Distance to beat: 1200 m \(Ryan26\)/.test(document.getElementById('modalRoot').textContent) && document.getElementById('gcBDist').value === ''), 'longest distance: distance to beat shown');
  await S(() => closeModal());
  ok(/create table if not exists public\.cardio_bests/.test(fs.readFileSync(path.join(root, 'supabase/007_cardio_challenges.sql'), 'utf8')), 'server SQL included');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
