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
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-GB' });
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
  console.log('H. Fixes: streak dates, faded borrowed max, hand-set max stays');
  const dates = await page.evaluate(() => {
    // UK phone: "12/11/2026, 17:00:39" is 12 November, not 11 December.
    const d = zagHistDate({ date: '12/11/2026, 17:00:39' }, '12/11/2026, 17:00:39');
    const exact = zagHistDate({ date: '12/11/2026, 17:00:39', at: new Date(2026, 11, 11, 9).getTime() }, '12/11/2026, 17:00:39');
    st.history = [{ date: '12/11/2026, 17:00:39', day: 'Arms', sets: [{ exercise: 'X', kg: 10, reps: 5 }] }];
    st.streak = { count: 5, lastWorkout: '', lastProcessed: '', weekKey: '', restUsed: 0, lastPopup: '', weekRest: {}, justLost: false };
    const k = streakDayKey(new Date(2026, 11, 11));
    return { day: d.getDate(), month: d.getMonth() + 1, exactDay: exact.getDate(), dayFirst: zagDayFirst, doneOn11Dec: zagTodayWorkoutDone(k) };
  });
  ok(dates.day === 12 && dates.month === 11 && dates.exactDay === 11 && dates.dayFirst && dates.doneOn11Dec === false, 'a workout on 12 Nov no longer counts as training on 11 Dec', dates);
  const fin2 = await page.evaluate(() => { st.history = []; const mains = zagEffectiveMains(), ex = mains[0]; st.draft[k(ex, 0, zagSlotOcc(mains, 0))] = { kg: 50, r: 5, done: true }; finish(); document.querySelector('.streakOverlay')?.remove(); return { at: Number.isFinite(st.history[0].at) }; });
  ok(fin2.at, 'new workouts save their exact time');
  const faded = await page.evaluate(() => { st.day = 0; const ex = zagEffectiveMains()[0]; st.max[ex] = 100; const town = zagGyms().list[1].id; delete st.gymData[town].max[ex]; st.activeGym = town; workout();
    const a = document.querySelector('#exercise-0 .titleMaxTop'); const borrowed = a.classList.contains('zagMaxBorrowed'), style = getComputedStyle(a).fontStyle;
    st.gymData[town].max[ex] = 80; workout(); const own = document.querySelector('#exercise-0 .titleMaxTop').classList.contains('zagMaxBorrowed');
    st.activeGym = null; workout(); const main = document.querySelector('#exercise-0 .titleMaxTop').classList.contains('zagMaxBorrowed'); return { borrowed, style, own, main }; });
  ok(faded.borrowed && faded.style === 'italic' && !faded.own && !faded.main, 'max borrowed from the main gym is faded and italic; own or main max is normal', faded);
  const floor = await page.evaluate(() => {
    const ex = 'Weighted Tricep Dips';
    st.history = [{ date: '01/12/2026, 10:00:00', gym: zagMainGymId(), sets: [{ exercise: ex, kg: 200, reps: 1 }] }];
    st.max[ex] = 200; st.repsAtMax[ex] = 1; zagSetMax(ex, '45', '6', zagMainGymId());
    const afterSet = st.max[ex]; zagRepairPBsFromHistory(); const afterRepair = st.max[ex];
    zagRecordPB(ex, 47.5, 5); const afterPB = st.max[ex]; zagRepairPBsFromHistory(); save(); const afterPBRepair = st.max[ex];
    return { afterSet, afterRepair, afterPB, afterPBRepair };
  });
  ok(floor.afterSet === 45 && floor.afterRepair === 45 && floor.afterPB === 47.5 && floor.afterPBRepair === 47.5, 'a max fixed by hand (200 -> 45) stays fixed, even after a new PB and a history check', floor);
  console.log('I. Check my PBs');
  const rv = await page.evaluate(() => {
    const ex = 'Weighted Tricep Dips', pc = 'Dumbbell Preacher Curl', g = zagMainGymId();
    localStorage.removeItem('zagManualPBOverridesV288'); st.pbReviewKept = {};
    // Like Kieron's data: test numbers on 25/10, real progress since.
    st.history = [
      { date: '25/10/2026, 12:00:00', sets: [{ exercise: 'Tri Dips', kg: 200, reps: 1 }, { exercise: pc, kg: 90, reps: 1 }] },
      { date: '03/12/2026, 18:00:00', gym: g, sets: [{ exercise: pc, kg: 32.5, reps: 1 }] },
      { date: '11/12/2026, 18:00:00', gym: g, sets: [{ exercise: ex, kg: 50, reps: 3 }, { exercise: ex, kg: 55, reps: 3 }] },
    ];
    st.prHistory[ex] = [{ date: '11/12/2026', from: 50, to: 55, reps: 3 }, { date: '11/12/2026', from: 45, to: 50, reps: 3 }, { date: '25/10/2026', from: 40, to: 100, reps: 1 }, { date: '25/10/2026', from: 45, to: 50, reps: 1 }, { date: '25/10/2026', from: 45, to: 200, reps: 1 }];
    st.prHistory[pc] = [{ date: '03/12/2026', from: 30, to: 32.5, reps: 1 }, { date: '25/10/2026', from: 30, to: 90, reps: 1 }, { date: '25/10/2026', from: 60, to: 90, reps: 1 }];
    st.max[ex] = 200; st.repsAtMax[ex] = 1; st.max[pc] = 32.5; st.repsAtMax[pc] = 1;
    const found = zagSuspectPBs().map(r => r.ex + ' ' + r.kg + ' ' + r.src);
    maxes(); const btn = document.querySelector('.zagPBCheckBtn')?.textContent;
    zagPBReview(); const modalTxt = document.getElementById('modalRoot').textContent;
    // Remove everything flagged
    let guard = 0; while (window.zagPBReviewList.length && guard++ < 20) zagPBReviewRemove(0);
    zagRepairPBsFromHistory();
    return { found, btn, hasRemove: /Remove/.test(modalTxt), dips: st.max[ex], dipsReps: st.repsAtMax[ex], pc: st.max[pc], log: st.prHistory[ex].map(p => p.to).join(','), hist200: st.history.some(h => h.sets.some(s => s.kg === 200)), left: zagSuspectPBs().length };
  });
  ok(rv.found.some(f => /Weighted Tricep Dips 200/.test(f)) && rv.found.some(f => /Dumbbell Preacher Curl 90/.test(f)) && !rv.found.some(f => / 55 /.test(f)) && /PB Logging Mistakes\?/.test(rv.btn) && rv.hasRemove, 'Check my PBs finds the 25/10 test PBs (200, 100, 90) and not the real ones', rv);
  ok(rv.dips === 55 && rv.dipsReps === 3 && rv.pc === 32.5 && rv.log === '55,50,50' && !rv.hist200 && rv.left === 0, 'removing them puts dips back to 55 x 3, clears the PB log and workout set, and a history check can\'t bring 200 back', rv);
  const above = await page.evaluate(() => { const ex = 'Barbell Row'; st.history.unshift({ date: '01/12/2026, 10:00:00', gym: zagMainGymId(), sets: [{ exercise: ex, kg: 150, reps: 1 }] }); st.prHistory[ex] = [{ date: '05/12/2026', from: 100, to: 170, reps: 1 }];
    let asked = ''; const real = window.confirm; window.confirm = m => { asked = m; return true; };
    zagSetMax(ex, '120', '1', zagMainGymId());
    return new Promise(r => setTimeout(() => { window.confirm = real; r({ asked, txt: document.getElementById('modalRoot').textContent, n: (window.zagPBReviewList || []).length }); }, 50)); });
  ok(/2 saved records are heavier/.test(above.asked) && above.n === 2 && /Edit workout weights instead/.test(above.txt), 'saving a lower max on the Maxes page still pops up, now including PB-log lines', above);
  const logx = await page.evaluate(() => { const ex = 'Barbell Row'; closeModal(); showPR(ex); const has = !!document.querySelector('.zagPBLogRemove'); zagRemovePBLogLine(ex, 0); const ask = document.getElementById('modalRoot').textContent; document.querySelector('#modalRoot .pick.danger').click(); return { has, ask: /Remove this PB/.test(ask), log: (st.prHistory[ex] || []).length }; });
  ok(logx.has && logx.ask && logx.log === 0, 'each PB log line has a remove button (with a confirm)', logx);
  console.log('J. Delete data + tip 18');
  const dd = await page.evaluate(() => {
    st.history = [
      { date: '05/10/2026, 10:00:00', day: 'Pull 1', sets: [{ exercise: 'Barbell Row', kg: 100, reps: 5 }] },
      { date: '20/11/2026, 10:00:00', day: 'Push 1', sets: [{ exercise: 'Bench Press', kg: 90, reps: 5 }, { exercise: 'Bench Press', kg: 95, reps: 3 }] },
      { date: '10/12/2026, 10:00:00', day: 'Legs', sets: [{ exercise: 'Squats', kg: 140, reps: 5 }] },
    ];
    st.bodyweightKg = 86; st.bodyweightLog = [{ at: '2026-10-01T08:00:00Z', kg: 88 }, { at: '2026-11-15T08:00:00Z', kg: 87 }, { at: '2026-12-10T08:00:00Z', kg: 86 }];
    const maxBefore = st.max['Bench Press'];
    historyPage(); const btn = !!document.querySelector('.zagDeleteDataBtn');
    // Weights lifted, 1 Nov - 30 Nov
    zagDeleteDataForm(); zagDeletePick('when', 'range'); document.getElementById('zagDelFrom').value = '2026-11-01'; document.getElementById('zagDelTo').value = '2026-11-30';
    zagDeleteDataReview(); const confirmTxt = document.getElementById('modalRoot').textContent; zagDeleteDataNow();
    const afterRange = st.history.map(h => h.day).join(',');
    // Bodyweight, all time
    zagDeleteDataForm(); zagDeletePick('what', 'body'); zagDeletePick('when', 'all'); zagDeleteDataReview(); const bwTxt = document.getElementById('modalRoot').textContent; zagDeleteDataNow();
    const bw = st.bodyweightLog.map(x => x.kg).join(',');
    // Bad range
    zagDeleteDataForm(); zagDeletePick('what', 'weights'); zagDeletePick('when', 'range'); document.getElementById('zagDelFrom').value = '2026-12-10'; document.getElementById('zagDelTo').value = '2026-12-01'; zagDeleteDataReview(); const bad = document.getElementById('zagDelMsg').textContent;
    closeModal();
    return { btn, confirmTxt: /1 workout \(2 sets\)/.test(confirmTxt) && /20\/11|01\/11\/2026 to 30\/11\/2026/.test(confirmTxt) && /can't be undone/.test(confirmTxt), afterRange, bwTxt: /3 bodyweight weigh-ins/.test(bwTxt), bw, bad, maxSame: st.max['Bench Press'] === maxBefore, tip18: zagTipImages[zagTipImages.length - 1] };
  });
  ok(dd.btn && dd.confirmTxt && dd.afterRange === 'Pull 1,Legs' && dd.maxSame, 'Delete data: weights lifted between two dates removes only those workouts (after a confirm); maxes untouched', dd);
  ok(dd.bwTxt && dd.bw === '86' && /before/.test(dd.bad), 'Delete data: all bodyweight weigh-ins (graph restarts from current weight); a back-to-front date range is refused', dd);
  ok(/tips-12\.webp$/.test(dd.tip18), 'the last tip page is "Do your graphs look wrong?" (PB Logging Mistakes)', dd.tip18);
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
