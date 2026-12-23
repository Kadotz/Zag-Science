// Browser check (1.5): Cardio tab — Casual (types, Speed/Distance/Both progression, logging, timer,
// PBs, streak) and Mission (Pro, plan building, realism check, auto-tick), Apple Health import, slider.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..');
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(root, p); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200); fs.createReadStream(f).pipe(res); });
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + label + (d !== undefined ? '  -> ' + JSON.stringify(d) : '')); } };
(async () => {
  await new Promise(r => server.listen(8780, '127.0.0.1', r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', locale: 'en-GB' });
  await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem('zagAccountGuideV2724', 'shown'); localStorage.setItem('zagGlowSeenV1', JSON.stringify({ howto: 1, tips: 1, pro: 1, gym: 1, guide: 1 })); } catch (_) {} });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept().catch(() => {}));
  await page.goto('http://127.0.0.1:8780/', { waitUntil: 'load' }); await page.waitForTimeout(500);
  const S = (f, a) => page.evaluate(f, a);
  ok(JSON.stringify(await S(() => [...document.querySelectorAll('.nav button')].map(b => b.textContent.trim()))) === '["Home","Workout","Progress","Cardio","Groups","Settings"]', 'bottom bar has Cardio');
  await S(() => document.getElementById('nav-cardio').click()); await page.waitForTimeout(150);
  ok(await S(() => document.querySelector('.title h1').textContent === 'Cardio' && document.getElementById('cdSeg').classList.contains('casual') && /What are you training/.test(document.getElementById('cdCasual').textContent)), 'opens on Casual with the type picker');
  // slider
  await S(() => zagCdSide('mission')); await page.waitForTimeout(500);
  const sl = await S(() => ({ seg: document.getElementById('cdSeg').className, tr: getComputedStyle(document.getElementById('cdTrackWrap')).transform, casHidden: document.getElementById('cdCasual').classList.contains('cdHidden'), side: st.cardio.side }));
  ok(sl.seg === 'cdSeg mission' && /matrix\(1, 0, 0, 1, -/.test(sl.tr) && sl.casHidden && sl.side === 'mission', 'tapping Mission slides the page across and remembers it', sl);
  ok(await S(() => /Mission · ZAG PRO/.test(document.getElementById('cdMission').textContent)), 'Mission is a Zag Pro feature');
  await S(() => zagCdSide('casual')); await page.waitForTimeout(500);
  // Casual setup
  await S(() => { zagCdSetupToggle('run'); zagCdSetupToggle('swim'); zagCdSetupToggle('treadmill'); zagCdSetupMode('treadmill', 'speed'); zagCdSetupSave(); });
  const cards = await S(() => [...document.querySelectorAll('#cdCasual .cdCard h2')].map(h => h.textContent));
  ok(cards.length === 3 && cards.every(t => /Week 1 of 8/.test(t)), 'one card per chosen type, all on week 1', cards);
  ok(await S(() => /Log your first run/.test(document.getElementById('cdCard-run').textContent)), 'first session sets the starting point');
  const log = async (type, d, t) => { await page.fill('#cdDist-' + type, String(d)); await page.fill('#cdTime-' + type, t); await S(ty => zagCdSave(ty), type); await page.waitForTimeout(80); };
  await log('run', 5, '30:00');
  ok(await S(() => /Week 2 of 8/.test(document.querySelector('#cdCard-run h2').textContent) && /Target distance/.test(document.getElementById('cdCard-run').textContent) && /4\.5 km/.test(document.getElementById('cdCard-run').textContent)), 'run (Distance) moves to week 2 with 90% of longest (4.5 km)');
  ok(await S(() => st.streak.lastWorkout === streakDayKey()), 'a cardio session counts for today\'s streak');
  await log('run', 6, '37:00');
  ok(await S(() => /New PB: longest run/.test(document.getElementById('cdMsg-run').textContent)), 'longer run shows a PB');
  await log('treadmill', 5, '25:00');
  ok(await S(() => { const t = document.getElementById('cdCard-treadmill').textContent; return /Week 2 of 8/.test(t) && /11\.5 km\/h/.test(t) && /26:0[23]/.test(t); }), 'treadmill (Speed): week 2 target is 96% of best speed over the same 5 km');
  await log('swim', 400, '8:00');
  ok(await S(() => /Week 2 of 8/.test(document.querySelector('#cdCard-swim h2').textContent) && /SPEED WEEK/.test(document.getElementById('cdCard-swim').textContent)), 'swim (Both) alternates: week 2 is a speed week');
  ok(await S(() => /2:00 \/100m/.test(document.querySelector('.cdPBRow:nth-of-type(3), .cdCard').parentElement.textContent)), 'swim PB shown as pace per 100 m');
  // validation
  await page.fill('#cdDist-run', '5'); await page.fill('#cdTime-run', '1:00'); await S(() => zagCdSave('run'));
  ok(await S(() => /looks wrong/.test(document.getElementById('cdMsg-run').textContent)), 'impossible speed is refused');
  // timer
  await S(() => { zagCd().timer = null; zagCdTimer('run'); zagCd().timer.start -= 1530000; zagCdTimer('run'); });
  ok(await S(() => document.getElementById('cdTime-run').value === '25:30'), 'Start / Finish timer fills in the time');
  // miles
  await S(() => zagCdToggleUnit());
  ok(await S(() => /mi/.test(document.getElementById('cdCard-run').textContent) && /Distance \(mi\)/.test(document.getElementById('cdCard-run').textContent)), 'km / miles switch');
  await S(() => zagCdToggleUnit());
  // Apple Health import (simulated plugin)
  await S(() => { window.zagHealthPlugin = () => ({ requestWorkoutAccess: async () => ({ requested: true }), recentWorkouts: async () => ({ workouts: [
    { id: 'W1', activity: 'running', indoor: false, start: new Date().toISOString(), duration: 1720, distKm: 5.1, floors: 0, source: 'Apple Watch' },
    { id: 'W2', activity: 'running', indoor: false, start: new Date(Date.now() - 86400000).toISOString(), duration: 1900, distKm: 0, floors: 0, source: 'WHOOP' },
    { id: 'W3', activity: 'cycling', indoor: true, start: new Date(Date.now() - 2 * 86400000).toISOString(), duration: 2400, distKm: 18, floors: 0, source: 'Strava' }] }) }); window.zagHealthTimeout = p => p; cardioPage(); });
  ok(await S(() => /Connect/.test(document.querySelector('.cdHealth').textContent)), 'Apple Health connect card');
  await S(() => zagCdHealthConnect()); await page.waitForTimeout(300);
  const hk = await S(() => ({ n: document.querySelectorAll('.cdHealth .cdRecent').length, txt: document.querySelector('.cdHealth').textContent, mapped: zagCd().healthPending.map(w => w.mapped) }));
  ok(hk.n === 3 && /no distance/.test(hk.txt) && JSON.stringify(hk.mapped) === '["run","run","spin"]', 'found workouts listed (indoor ride = spin bike, WHOOP with no distance)', hk);
  await S(() => zagCdHealthAdd('W2')); await page.fill('#cdHKDist', '5.5'); await S(() => zagCdHealthAddSave('W2')); await page.waitForTimeout(100);
  ok(await S(() => zagCd().sessions.some(s => s.hk === 'W2' && s.dist === 5.5 && s.source === 'health') && document.querySelectorAll('.cdHealth .cdRecent').length === 2), 'adding asks for the missing distance and saves it');
  await S(() => zagCdHealthIgnore('W3'));
  ok(await S(() => document.querySelectorAll('.cdHealth .cdRecent').length === 1), 'ignore hides a workout');

  // Heart rate & calories: timer window read from Apple Health; estimate without a watch
  const hr = await S(async () => {
    st.bodyweightKg = 80; const calls = [];
    const base = zagHealthPlugin();
    window.zagHealthPlugin = () => Object.assign({}, base, { heartRateWindow: async (o) => { calls.push(o); return window.__hrOn ? { count: 9, avg: 151.6, max: 171, kcal: 312.4, sources: ['Apple Watch'] } : { count: 0, kcal: 0, sources: [] }; } });
    zagCdSide('casual'); await new Promise(r => setTimeout(r, 450));
    zagCd().timer = null; zagCdTimer('treadmill'); zagCd().timer.start -= 25 * 60000; zagCdTimer('treadmill');
    document.getElementById('cdDist-treadmill').value = '5';
    window.__hrOn = false; zagCdSave('treadmill'); await new Promise(r => setTimeout(r, 150));
    const s1 = zagCd().sessions.slice(-1)[0];
    const waiting = { retry: !!s1.hrRetry, txt: document.getElementById('cdMsg-treadmill').textContent, win: calls[0] && (new Date(calls[0].end) - new Date(calls[0].start)) };
    window.__hrOn = true; await zagCdRetryHR(); await new Promise(r => setTimeout(r, 100));
    const s2 = zagCd().sessions.find(x => x.id === s1.id);
    return { waiting, hr: s2.hr, kcal: s2.kcal, src: s1.source, txt: document.getElementById('cdCasual').textContent };
  });
  ok(hr.waiting.retry && /Waiting for your watch/.test(hr.waiting.txt) && Math.abs(hr.waiting.win - 1500000) < 3000 && /~\d+ kcal \(estimated\)/.test(hr.waiting.txt.replace(/\s+/g, ' ')), 'timer asks Apple Health for exactly Start→Finish; shows estimate while waiting', hr.waiting);
  ok(hr.hr && hr.hr.avg === 152 && hr.hr.max === 171 && hr.kcal === 312 && hr.src === 'timer' && /Avg 152 · Max 171 bpm/.test(hr.txt.replace(/\s+/g, ' ')) && /312 kcal/.test(hr.txt), 'when the watch data arrives: avg / max heart rate and calories shown', hr);
  const est = await S(() => { st.bodyweightKg = 80; return zagCdKcal({ type: 'treadmill', dist: 5, time: 1500 }); });
  ok(est && est.est && est.kcal > 300 && est.kcal < 450, 'no watch: calories estimated from bodyweight and speed (12 km/h for 25 min, 80 kg)', est);
  // Mission with Pro
  await S(() => { window.zagApplyVerifiedEntitlement && window.zagApplyVerifiedEntitlement({ verified: true, active: true }); window.zagProEntitled = true; zagCdSide('mission'); });
  await page.waitForTimeout(450);
  const date = n => { const d = new Date(); d.setDate(d.getDate() + n * 7); return d.toISOString().slice(0, 10); };
  await S(d => { zagCdMF = { event: 'marathon', date: d, days: 4, longRun: '5', fiveK: '', longRide: '', longSwim: '' }; cardioPage(); zagCdBuildMission(); }, date(6));
  ok(await S(() => /isn't safe/.test(document.getElementById('cdMMsg').textContent) && /would fit this date/.test(document.getElementById('cdMMsg').textContent) && !zagCd().mission), 'unrealistic plan is refused with a suggestion', await S(() => document.getElementById('cdMMsg').textContent));
  await S(d => { zagCdMF = { event: 'half', date: d, days: 4, longRun: '8', fiveK: '27:30', longRide: '', longSwim: '' }; cardioPage(); zagCdBuildMission(); }, date(15));
  const plan = await S(() => { const m = zagCd().mission; return { weeks: m.plan.length, phases: [...new Set(m.plan.map(w => w.phase))], longs: m.plan.map(w => w.sessions[w.sessions.length - 1].t), race: m.plan[m.plan.length - 1].sessions.slice(-1)[0].race, n: m.plan[0].sessions.length }; });
  ok(plan.weeks === 15 && JSON.stringify(plan.phases) === '["Base","Build","Peak","Taper"]' && plan.race && plan.n === 4, 'half marathon: 15 weeks, Base → Build → Peak → Taper, race day last', plan);
  const longKm = plan.longs.slice(0, -1).map(t => parseFloat((t.match(/([\d.]+) km/) || [])[1]));
  ok(Math.max(...longKm) <= 18 && longKm[1] > longKm[0] && longKm[3] < longKm[2], 'long run grows ~10%, easier every 4th week, never over 18 km', longKm);
  ok(await S(() => /Predicted finish/.test(document.getElementById('cdMission').textContent) && /Week 1 of 15/.test(document.getElementById('cdMission').textContent)), 'plan page shows prediction and this week');
  await S(() => zagCdAddSession({ type: 'run', dist: 5, time: 1800, date: new Date().toISOString(), source: 'manual' }));
  ok(await S(() => Object.keys(zagCd().mission.done).length === 1), 'logging a run ticks off a run session in the plan');
  // Matching rules: right week (by the workout's date), that day's session first, 80% rule, Log this
  const mt = await S(() => {
    const m = zagCd().mission; m.done = {}; const mon = zagCdPlanMonday(m); const day = (n, h = 9) => { const d = new Date(mon); d.setDate(d.getDate() + n); d.setHours(h); return d.toISOString(); };
    const wk1 = m.plan[0].sessions; const fri = wk1.findIndex(x => x.day === 'FRI'), mon0 = wk1.findIndex(x => x.day === 'MON');
    zagCdMissionAutoTick({ type: 'run', dist: wk1[fri].km, time: 1800, date: day(4) });           // Friday run → Friday's session
    const a = Object.keys(m.done);
    zagCdMissionAutoTick({ type: 'run', dist: wk1[mon0].km * 0.5, time: 900, date: day(0) });    // half the Monday run → partly done
    const b = m.done['1-' + mon0];
    zagCdMissionAutoTick({ type: 'run', dist: wk1[mon0].km * 0.4, time: 900, date: day(0, 18) }); // second bit the same day adds up → done
    const c = m.done['1-' + mon0];
    zagCdMissionAutoTick({ type: 'run', dist: 5, time: 1800, date: day(7) });                    // next week's date → week 2
    const d = Object.keys(m.done).filter(k => k.startsWith('2-'));
    return { a, fri, b, c, d };
  });
  ok(JSON.stringify(mt.a) === JSON.stringify(['1-' + mt.fri]), 'a Friday run ticks Friday\'s session', mt);
  ok(mt.b && mt.b.of > 0 && mt.b.km > 0 && mt.c === true, 'under 80% = partly done; adding the rest completes it', mt);
  ok(mt.d.length === 1, 'a workout from another week ticks that week, not this one', mt);
  await S(() => { zagCd().mission.done = {}; cardioPage(); });
  ok(await S(() => document.querySelectorAll('#cdMission .cdLogThis').length >= 3), 'each plan session has Log this');
  const lt = await S(async () => { zagCdLogThis(1, 0); const inp = document.getElementById('cdLTDist').value; document.getElementById('cdLTTime').value = '30:00'; zagCdLogThisSave(1, 0); return { inp, done: zagCd().mission.done['1-0'], type: zagCd().sessions.slice(-1)[0].mission }; });
  ok(lt.inp !== '' && lt.done === true && lt.type && lt.type.w === 1 && lt.type.i === 0, 'Log this pre-fills the target and ticks exactly that session', lt);
  const lt2 = await S(async () => { zagCdLogThis(1, 2); zagCdLogThisTimer(1, 2); const running = !!document.querySelector('#cdMission .cdTimerBtn.on'); zagCd().timer.start -= 20 * 60000; zagCdLogThisFinish(); const t = document.getElementById('cdLTTime').value; document.getElementById('cdLTDist').value = '1'; zagCdLogThisSave(1, 2); return { running, t, part: zagCd().mission.done['1-2'] }; });
  ok(lt2.running && lt2.t === '20:00' && lt2.part && typeof lt2.part === 'object', 'Log this timer: Finish fills the time; a short session is partly done', lt2);
  ok(await S(() => /Partly done/.test(document.getElementById('cdMission').textContent)), 'partly done shows on the plan');
  await S(d => { zagCdMF = { event: 'tri-olympic', date: d, days: 2, longRun: '8', longRide: '30', longSwim: '800' }; zagCd().mission = null; cardioPage(); zagCdBuildMission(); }, date(16));
  ok(await S(() => /at least 3 training days/.test(document.getElementById('cdMMsg').textContent)), 'triathlon needs 3+ days');
  await S(d => { zagCdMF.days = 5; zagCdBuildMission(); }, date(16));
  ok(await S(() => { const m = zagCd().mission; return m && m.plan.some(w => w.sessions.some(s => /^Brick/.test(s.t))) && m.plan[0].sessions.some(s => s.f === 'swim'); }), 'triathlon plan has swims and brick sessions');
  ok(fs.readFileSync(path.join(root, 'native-widget/ZagHealthPlugin.swift'), 'utf8').includes('recentWorkouts') && fs.readFileSync(path.join(root, 'native-widget/ZagHealthPlugin.swift'), 'utf8').includes('heartRateWindow') && /workouts \(runs/.test(fs.readFileSync(path.join(root, 'native-widget/install.rb'), 'utf8')), 'Apple Health plugin reads workouts; permission text updated');
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(400); await S(() => cardioPage());
  ok(await S(() => document.getElementById('cdSeg').classList.contains('mission') && zagCd().sessions.length >= 5), 'side and sessions are kept after restart');
  ok(errors.length === 0, 'no script errors', errors);
  await browser.close(); server.close();
  console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAILURE', e); process.exit(2); });
