// Browser check for gyms: per-gym PBs, stacks, rounding, main gym swap, home / workout / maxes UI.
// node tests/e2e/gyms.e2e.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8773, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); } catch (_) {}
    window.supabase = { createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, from: () => { throw new Error('offline'); } }) }; });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept().catch(() => {}));
  await page.goto('http://127.0.0.1:8773/', { waitUntil: 'load' }); await page.waitForTimeout(800);

  console.log('A. Home');
  await page.evaluate(() => home());
  const h = await page.evaluate(() => { const c = [...document.querySelectorAll('.zagHomeCards .zagHomeCard')]; return { n: c.length, txt: c.map(x => x.innerText.replace(/\n/g, '|')), gymImg: !!document.querySelector('.zagGymCard img[src*="gym-house"]'), widths: c.map(x => Math.round(x.getBoundingClientRect().width)), hts: c.map(x => Math.round(x.getBoundingClientRect().height)), over: document.documentElement.scrollWidth > innerWidth }; });
  ok(h.n === 4 && /How to\|Zag Science/.test(h.txt[0]) && /Tips &\|Tricks/.test(h.txt[1]) && /Unlock the\|full app/.test(h.txt[3]) && /Gyms/.test(h.txt[2]) && h.gymImg, 'home: How / Tips stacked, Gyms card with the house picture, then Zag Pro', h);
  ok(h.widths[0] < h.widths[3] && h.widths[1] < h.widths[2] && h.widths[2] < h.widths[3] && h.hts.every(x => x === h.hts[0]) && h.hts[0] <= 130 && !h.over, 'How and Tips squashed to the left, cards filled without big gaps, no sideways scroll', h);
  await page.screenshot({ path: path.join(require('os').tmpdir(), 'zag-gyms-home.png') });

  console.log('B. Create gyms');
  const setup = await page.evaluate(() => {
    st.day = 0; const ex = zagEffectiveMains()[0]; st.max[ex] = 100; st.repsAtMax[ex] = 1;
    zagManageGyms(); const before = document.getElementById('modalRoot').textContent;
    zagNewGymForm('manage'); document.getElementById('zagGymNameInput').value = 'Town Gym'; zagCreateGym('manage');
    zagNewGymForm('manage'); document.getElementById('zagGymNameInput').value = 'town gym'; zagCreateGym('manage'); const dup = document.getElementById('zagGymMsg')?.textContent;
    zagNewGymForm('manage'); document.getElementById('zagGymNameInput').value = 'Hotel Gym'; zagCreateGym('manage');
    return { ex, before, dup, list: zagGyms().list.map(g => g.name), main: zagGymName(zagMainGymId()), after: document.getElementById('modalRoot').textContent };
  });
  ok(/Main Gym/.test(setup.before) && /MAIN/.test(setup.before), 'existing data becomes "Main Gym"', setup.before);
  ok(JSON.stringify(setup.list) === '["Main Gym","Town Gym","Hotel Gym"]' && /already have/.test(setup.dup || ''), 'gyms created; duplicate names refused', setup);
  const ex = setup.ex;

  console.log('C. Workout at another gym');
  await page.evaluate(() => { closeModal(); workout(); });
  const bar = await page.evaluate(() => { const b = document.querySelector('.zagGymBar'); const top = document.querySelector('.top'); return { txt: b && b.textContent, before: b && top && (b.compareDocumentPosition(top) & Node.DOCUMENT_POSITION_FOLLOWING) > 0, img: !!(b && b.querySelector('img[src*="gym-house"]')) }; });
  ok(/GYM:/.test(bar.txt) && /Main Gym/.test(bar.txt) && bar.before && bar.img, 'GYM: bar above the day title, showing the main gym', bar);
  const mainTargets = await page.evaluate((ex) => sets(ex, 1).map(t => t.kg).join(','), ex);
  await page.evaluate(() => { zagPickWorkoutGym(); });
  ok(await page.evaluate(() => /Town Gym/.test(document.getElementById('modalRoot').textContent) && /New gym/.test(document.getElementById('modalRoot').textContent)), 'picker lists gyms and New gym');
  await page.evaluate(() => zagSelectWorkoutGym(zagGyms().list[1].id));
  const town = await page.evaluate((ex) => ({ bar: document.querySelector('.zagGymBar').innerText, targets: sets(ex, 1).map(t => t.kg).join(','), label: document.querySelector('#exercise-0 .titleMaxTop')?.textContent }), ex);
  ok(/Town Gym/.test(town.bar) && town.targets === mainTargets && /100/.test(town.label), 'no PB at the new gym yet: targets use the main gym\'s max', { town, mainTargets });
  // A PB at Town Gym stays at Town Gym
  const pb = await page.evaluate((ex) => { const r = zagRecordPB(ex, 80, 5); const tid = zagGyms().list[1].id; return { r, town: st.gymData[tid].max[ex], main: st.max[ex], dirty: (typeof zagPBDirty !== 'undefined') && zagPBDirty.has(ex), targets: sets(ex, 1).map(t => t.kg).join(','), log: st.gymData[tid].prHistory[ex].length }; }, ex);
  ok(pb.r && pb.town === 80 && pb.main === 100 && !pb.dirty && pb.log === 1, 'a PB at Town Gym is saved there only (main PB untouched, nothing sent to groups)', pb);
  ok(pb.targets !== mainTargets, 'targets now come from Town Gym\'s own max', pb.targets);
  // Stacks and rounding are per gym
  const stk = await page.evaluate((ex) => { zagStacks()[ex] = { kg: [10, 20, 30], unit: 'kg', values: [10, 20, 30] }; zagToggleRoundStep(0, 2.5); const tid = zagGyms().list[1].id;
    return { townStack: !!st.gymData[tid].stacks[ex], mainStack: !!(st.stacks && st.stacks[ex]), townRound: !!st.gymData[tid].roundSteps[ex], mainRound: !!(st.roundSteps && st.roundSteps[ex]) }; }, ex);
  ok(stk.townStack && !stk.mainStack && stk.townRound && !stk.mainRound, 'stack photo and rounding button saved for Town Gym only', stk);
  await page.screenshot({ path: path.join(require('os').tmpdir(), 'zag-gyms-workout.png') });

  console.log('D. Finishing goes back to the main gym; history keeps the gym');
  const fin = await page.evaluate((ex) => { const mains = zagEffectiveMains(), occ = zagSlotOcc(mains, 0); st.draft[k(ex, 0, occ)] = { kg: 85, r: 3, done: true }; finish(); document.querySelector('.streakOverlay')?.remove();
    const tid = zagGyms().list[1].id; return { gym: st.history[0].gym === tid, active: st.activeGym, town: st.gymData[tid].max[ex], main: st.max[ex], after: zagActiveGymId() === zagMainGymId() }; }, ex);
  ok(fin.gym && fin.active === null && fin.town === 85 && fin.main === 100 && fin.after, 'finish: history tagged Town Gym, Town PB 85, main still 100, next workout back at main', fin);
  const rep = await page.evaluate((ex) => { const tid = zagGyms().list[1].id; st.gymData[tid].max[ex] = 10; st.max[ex] = 100; const f = zagRepairPBsFromHistory(); return { town: st.gymData[tid].max[ex], main: st.max[ex], f }; }, ex);
  ok(rep.town === 85 && rep.main === 100, 'PB repair: Town Gym PB rebuilt from its own workouts; its sets never raise the main gym', rep);

  console.log('E. Maxes page');
  await page.evaluate(() => { maxes(); document.querySelectorAll('.maxsection').forEach(s => s.classList.remove('collapsed')); });
  const mx = await page.evaluate((ex) => { const row = [...document.querySelectorAll('.maxrow')].find(r => r.querySelector('[data-zag-max-ex]').dataset.zagMaxEx === ex); return { btn: row.querySelector('.zagMaxGymBtn')?.textContent, val: row.querySelector('[data-zag-max-ex]').value }; }, ex);
  ok(/Main Gym/.test(mx.btn) && Number(mx.val) === 100, 'Maxes shows the main gym by default', mx);
  await page.evaluate((ex) => { zagPickMaxGym(ex); zagSetMaxGym(ex, zagGyms().list[1].id); }, ex);
  const mx2 = await page.evaluate((ex) => { const row = [...document.querySelectorAll('.maxrow')].find(r => r.querySelector('[data-zag-max-ex]').dataset.zagMaxEx === ex); return { btn: row.querySelector('.zagMaxGymBtn')?.textContent, val: row.querySelector('[data-zag-max-ex]').value, gym: row.dataset.zagGym }; }, ex);
  ok(/Town Gym/.test(mx2.btn) && Number(mx2.val) === 85, 'tapping the gym button shows that gym\'s PB', mx2);
  const sv = await page.evaluate((ex) => { const row = [...document.querySelectorAll('.maxrow')].find(r => r.querySelector('[data-zag-max-ex]').dataset.zagMaxEx === ex); row.querySelector('[data-zag-max-ex]').value = '90'; zagSaveMaxRow(row.querySelector('button.btn')); const tid = zagGyms().list[1].id; return { town: st.gymData[tid].max[ex], main: st.max[ex] }; }, ex);
  ok(sv.town === 90 && sv.main === 100, 'saving on the Maxes page saves to the chosen gym', sv);
  await page.screenshot({ path: path.join(require('os').tmpdir(), 'zag-gyms-maxes.png') });

  console.log('F. Make another gym main; delete a gym');
  const sw = await page.evaluate((ex) => { const town = zagGyms().list[1].id, g1 = zagGyms().list[0].id; zagSetMainGym(town);
    return { main: zagMainGymId() === town, stmax: st.max[ex], oldKept: st.gymData[g1].max[ex], oldStack: !!st.stacks[ex], dirty: zagPBDirty.has(ex), history: st.history.length }; }, ex);
  ok(sw.main && sw.stmax === 90 && sw.oldKept === 100 && sw.oldStack && sw.dirty, 'Town Gym becomes main: its PBs and stack are now the main ones; Main Gym keeps its 100', sw);
  const sw2 = await page.evaluate((ex) => { const g1 = zagGyms().list[0].id; zagSetMainGym(g1); const f = zagRepairPBsFromHistory(); return { stmax: st.max[ex], town: st.gymData[zagGyms().list[1].id].max[ex], f }; }, ex);
  ok(sw2.stmax === 100 && sw2.town === 90, 'switching back restores everything', sw2);
  const del = await page.evaluate(() => { const hotel = zagGyms().list[2].id; st.activeGym = hotel; zagDeleteGymAsk(hotel); const txt = document.getElementById('modalRoot').textContent; zagDeleteGym(hotel); zagDeleteGym(zagMainGymId());
    return { txt, names: zagGyms().list.map(g => g.name), active: st.activeGym, hasData: !!(st.gymData && st.gymData[hotel]) }; });
  ok(/can't be undone/.test(del.txt) && JSON.stringify(del.names) === '["Main Gym","Town Gym"]' && del.active === null && !del.hasData, 'delete gym (with warning) removes it and its data; the main gym can\'t be deleted', del);
  const persisted = await page.evaluate(() => { save(); const s = JSON.parse(localStorage.getItem('zagScienceV2')); return s.gyms && s.gyms.list.length === 2 && !!s.gymData; });
  ok(persisted, 'gyms are saved with the app data (and so in backups)');
  console.log("G. I'll Be Back");
  await page.evaluate(() => { closeModal(); workout(); });
  const bb = await page.evaluate(() => { const b = document.querySelector('.zagBeBack'), f = document.querySelector('button.finish'); return { txt: b && b.textContent, after: !!(b && f && (f.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)) }; });
  ok(bb.txt === "I'll Be Back" && bb.after, "I'll Be Back button sits under Finish Workout", bb);
  const run = await page.evaluate(() => {
    const day = st.day, weeks = () => zagDaySlots(day).map(s => zagClampWeek(s.w)).join(',');
    const before = weeks(), hist = st.history.length, mains = zagEffectiveMains(), ex = mains[0], occ = zagSlotOcc(mains, 0);
    st.max[ex] = 100; st.draft[k(ex, 0, occ)] = { kg: 120, r: 2, done: true };
    zagFinishBeBack(); document.querySelector('.streakOverlay')?.remove();
    const held = weeks(), saved = st.history.length === hist + 1, pb = st.max[ex], draft = Object.keys(st.draft).length;
    // A normal finish of the same day still moves the weeks on.
    st.day = day; const m2 = zagEffectiveMains(); st.draft[k(m2[0], 0, zagSlotOcc(m2, 0))] = { kg: 50, r: 5, done: true }; finish(); document.querySelector('.streakOverlay')?.remove();
    return { before, held, saved, pb, draft, normal: weeks(), flag: window.zagHoldWeeks };
  });
  ok(run.held === run.before && run.saved && run.pb === 120 && run.draft === 0, "I'll Be Back saves the workout and PB, clears the sheet, and keeps the same weeks", run);
  ok(run.normal !== run.before && run.flag === false, 'Finish Workout still moves the weeks on', run);
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
