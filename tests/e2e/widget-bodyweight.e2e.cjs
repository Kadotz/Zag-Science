// Static check (1.4): widget has a "Show bodyweight line" option and draws a white line.
// (Swift can't be compiled here; the Codemagic build compiles it.)
const fs = require('fs'), path = require('path');
const sw = fs.readFileSync(path.join(__dirname, '../../zag_widget_starter/ZagStrengthWidget/ZagStrengthWidget.swift'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
let pass = 0, fail = 0; const ok = (c, l) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + l); } };
ok(/@Parameter\(title: "Show bodyweight line", default: false\) var showBodyweight: Bool/.test(sw), 'Edit Widget has a "Show bodyweight line" switch (off by default)');
ok(/var bodyweight: \[Double\?\] = \[\]/.test(sw), 'entry carries the bodyweight points');
ok(/configuration\.showBodyweight && selected != zagBodyweightSeries/.test(sw), 'line only when switched on and not already graphing Bodyweight');
ok(/streakState: streakState, bodyweight: bodyweight\)/.test(sw), 'bodyweight passed to the widget view');
ok(/\.stroke\(Color\.white\.opacity\(0\.92\)/.test(sw) && /Text\("— Bodyweight"\)/.test(sw), 'white line and a "— Bodyweight" key');
ok(/records\.push\(\{date:new Date\(p\.time\)\.toISOString\(\),by,order:records\.length\}\)/.test(html), 'app still sends bodyweight weigh-ins to the widget');
const strip = sw.replace(/"(\\.|[^"\\])*"/g, ''); ok((strip.match(/{/g) || []).length === (strip.match(/}/g) || []).length, 'braces balance');
console.log(`\n${pass} checks passed, ${fail} failed`); process.exit(fail ? 1 : 0);
