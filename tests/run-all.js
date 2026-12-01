'use strict';
// Runs every suite in its own process; exits non-zero if anything fails.
// 1. every suite on the default configuration (Africa/Algiers, the workflows in the project folder);
// 2. the time zone suites (timezone.test.js: both zones and both builds; timezone.fr.test.js: the France workflows);
// 3. the workflow suites again on the France build profile (LUMIERE_PROFILE=fr, profiles/fr/), so the
//    booking, confirmation, ownership and isolation rules are proven on both configurations.
const { spawnSync } = require('child_process');
const path = require('path');
const DEMO = (f) => path.join('..', 'website-demo', 'tests', f);
const suites = ['graph.test.js', 'unit.engine.test.js', 'services.test.js', 'service-change.test.js', 'tools.concurrency.test.js', 'confirmation.test.js', 'main.concurrency.test.js', 'regression.cycle2.test.js', 'regression.cycle3.test.js', 'regression.cycle4.test.js', 'messenger.test.js', 'instagram.test.js', 'authorization.test.js', 'isolation.test.js', DEMO('web-demo.test.js'), DEMO('site.test.js')];
const runs = suites.map((s) => ({ s, profile: '' }))
  .concat(['timezone.test.js', 'timezone.fr.test.js'].map((s) => ({ s, profile: '' })))
  // site.test.js checks the website pages, which belong to the default configuration only.
  .concat(suites.filter((s) => s !== DEMO('site.test.js')).map((s) => ({ s, profile: 'fr' })));
let failed = 0;
for (const { s, profile } of runs) {
  console.log('\n=== ' + (profile ? '[' + profile + '] ' : '') + s + ' ===');
  const env = Object.assign({}, process.env);
  delete env.LUMIERE_PROFILE;
  if (profile) env.LUMIERE_PROFILE = profile;
  const r = spawnSync(process.execPath, [path.join(__dirname, s)], { stdio: 'inherit', env });
  if (r.status !== 0) failed++;
}
console.log('\n' + (failed ? failed + ' suite(s) FAILED' : 'ALL SUITES PASSED') + ' (' + runs.length + ' suite runs: default + France profile)');
process.exit(failed ? 1 : 0);
