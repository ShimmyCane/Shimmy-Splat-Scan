// Tests for web/settings.js: units, eye height and the feet-and-inches text.
// Usage: node tests/settings.test.cjs   (no inputs; runs the same code the page runs, in Node)
const { loadWeb } = require('./lib/load-web.cjs');

const MS = loadWeb('layers.js', 'settings.js');
const S = MS.settings;

let failed = 0;
function check(ok, name, detail = '') {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? `  [${detail}]` : ''));
  if (!ok) failed++;
}

// Defaults: US units and an eye height of 5 ft 3 in, about 1.6 m.
check(S.DEFAULTS.units === 'imperial' && S.DEFAULTS.eyeHeightIn === 63, 'defaults are feet and inches, 63 in');
check(Math.abs(S.eyeHeightM() - 1.6002) < 1e-3, `default eye height is ${S.eyeHeightM().toFixed(4)} m (about 1.6 m)`);

// Sanitising: bad values fall back to the defaults, and the eye height is kept between 36 and 90 inches.
const bad = S.sanitize({ units: 'furlongs', eyeHeightIn: 'tall' });
check(bad.units === 'imperial' && bad.eyeHeightIn === 63, 'bad values fall back to the defaults');
check(S.sanitize({ eyeHeightIn: 10 }).eyeHeightIn === 36 && S.sanitize({ eyeHeightIn: 200 }).eyeHeightIn === 90,
  'eye height is kept between 36 and 90 inches');
check(S.sanitize({ units: 'metric' }).units === 'metric', 'metric is accepted');

// Feet and inches. Rounding is to whole inches. Under a foot it reads as inches only.
check(S.feetInches(0.9144) === '3 ft 0 in', `0.9144 m is ${S.feetInches(0.9144)}`);
check(S.feetInches(0.1016) === '4 in', `0.1016 m is ${S.feetInches(0.1016)}`);
check(S.feetInches(1.6) === '5 ft 3 in', `1.6 m is ${S.feetInches(1.6)}`);
check(S.feetInches(-0.3048) === '-1 ft 0 in', `-0.3048 m is ${S.feetInches(-0.3048)}`);

// The same numbers as the page already shows for a foot and more (layers.feetInches).
let agree = true;
for (const m of [0.9144, 1.2, 1.6, 2.4, 3.7, 5.11]) {
  if (S.feetInches(m) !== MS.layers.feetInches(m)) agree = false;
}
check(agree, 'feet and inches match layers.feetInches for a foot and more');

// Length text. Imperial shows feet and inches first, with metres beside it. Metric shows metres only.
check(S.length(0.9144) === '3 ft 0 in (0.91 m)', `imperial length: "${S.length(0.9144)}"`);
S.set({ units: 'metric' });
check(S.length(0.9144) === '0.91 m', `metric length: "${S.length(0.9144)}"`);
S.set({ units: 'imperial' });

// Changes are passed to listeners, and the eye height follows the setting.
let seen = null;
S.onChange((s) => { seen = s; });
S.set({ eyeHeightIn: 70 });
check(seen !== null && seen.eyeHeightIn === 70, 'a change notifies the listeners with the new settings');
check(Math.abs(S.eyeHeightM() - 70 * 0.0254) < 1e-9, `eye height now ${S.eyeHeightM().toFixed(4)} m`);
S.set({ eyeHeightIn: 63 });

console.log(failed ? `${failed} settings check(s) FAILED` : 'all settings checks passed');
process.exit(failed ? 1 : 0);
