'use strict';
// Cycle 4: n8n task-runner crashes ("Node execution failed" in Engine: Decide,
// execution #961) and n8n's Retry of such an execution.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const H = require('./lib/harness');
const { Runner } = require('./lib/runner');
const { test, runTests } = require('./lib/t');
const { CFG, STAFF } = H;
const chatLock = require(path.join(H.ROOT, 'engine', 'engine.js')).createEngine(CFG)._t.chatLockId;
const P1 = '213555000001';
const DAY = '2026-10-06';

const aiEnv = (seed) => H.makeEnv({ seed, ai: { behave: () => ({ output: 'مرحبا' }) } });
// Deliver through the real main workflow; `crash(name, run)` returning true
// makes that node fail the way n8n reports a disconnected task runner.
async function deliverWith(env, item, crash, wfOverride) {
  const hooks = Object.assign(H._mainHooks(env), {
    onNode: (name, run) => { if (crash && crash(name, run)) throw new Error('Node execution failed'); },
  });
  const r = new Runner(wfOverride || H.wf('main'), { sim: env.sim, persisted: env.persisted, envVars: env.envVars, opts: env.opts, hooks });
  return r.run('WhatsApp Trigger', [{ json: item.json }]);
}
const runsOf = (run, name) => (run.runData[name] || []).length;
const sends = (env, node, to) => env.rec.sends.filter((s) => s.node === node && (!to || s.to === to));
const lock = (env) => env.cal.lockState(CFG.LOCK_CALENDAR_ID, chatLock(P1));
function assertLockFree(env, label) {
  const st = lock(env);
  if (!st) return; // never created - nothing held
  assert.ok(!st.h || st.hx <= env.sim.now, label + ': chat lock still held');
  assert.deepStrictEqual(st.w || [], [], label + ': waiter left behind');
}
async function nextMessageIsFast(env, label) {
  const t0 = env.sim.now;
  await H.runAll(env, [() => H.deliver(env, H.waMessage(env, P1, { text: 'again' }))]);
  const ai = env.rec.ai.filter((a) => a.text === 'again');
  assert.strictEqual(ai.length, 1, label + ': next message not processed');
  assert.ok(ai[0].t0 - t0 < 10000, label + ': next message waited ' + (ai[0].t0 - t0) + 'ms');
}

test('Z1 a Retry-ed execution (new execution id, old lock token) still releases the chat lock', async () => {
  // Simulate n8n Retry: the lock is taken under a token that is NOT 'e' + this execution id.
  const retried = H.mutate('main', "token: 'e' + $execution.id }", "token: 'e961' }");
  const env = aiEnv(401);
  const [r] = await H.runAll(env, [() => deliverWith(env, H.waMessage(env, P1, { text: 'slm' }), null, retried)]);
  assert.ok(!r.error, r.error && r.error.message);
  assertLockFree(env, 'after retry');
  await nextMessageIsFast(env, 'after retry');

  // Load-bearing: the old release (always 'e' + execution id) leaves the lock held.
  const oldRelease = JSON.parse(JSON.stringify(retried));
  const rel = oldRelease.nodes.find((n) => n.name === 'Chat Lock: Release');
  rel.parameters.jsCode = rel.parameters.jsCode.replace("token: token || 'e' + $execution.id", "token: 'e' + $execution.id");
  const env2 = aiEnv(402);
  await H.runAll(env2, [() => deliverWith(env2, H.waMessage(env2, P1, { text: 'slm' }), null, oldRelease)]);
  const st = env2.cal.lockState(CFG.LOCK_CALENDAR_ID, chatLock(P1));
  assert.ok(st.h === 'e961' && st.hx > env2.sim.now, 'mutation check: old release should have left the lock held');
});

test('Z2 runner crash in the lock loop BEFORE the AI -> patient gets the fallback, staff alerted, lock released', async () => {
  for (const k of [1, 2, 3, 4, 5]) { // crash on the k-th Engine: Decide run (different acquire phases)
    const env = aiEnv(410 + k);
    let done = false;
    const crash = (name, run) => { if (!done && name === 'Engine: Decide' && runsOf(run, name) === k) return (done = true); return false; };
    const [r] = await H.runAll(env, [() => deliverWith(env, H.waMessage(env, P1, { text: 'slm' }), crash)]);
    assert.ok(done, 'crash was injected');
    assert.ok(!r.error, 'k=' + k + ': execution must not die: ' + (r.error && r.error.message));
    assert.strictEqual(env.rec.ai.length, 0, 'k=' + k);
    assert.strictEqual(sends(env, 'Send Fallback Reply', P1).length, 1, 'k=' + k + ': patient must get the fallback');
    assert.strictEqual(sends(env, 'Alert Staff - System Error', STAFF).length, 1, 'k=' + k + ': staff must be alerted');
    assertLockFree(env, 'k=' + k);
    assert.deepStrictEqual(env.cal.violations, []);
    await nextMessageIsFast(env, 'k=' + k);
  }
});

test('Z3 Code runner completely down after Dedup -> fallback + staff alert, and the execution ends (no loop)', async () => {
  const env = aiEnv(420);
  const crash = (name, run) => run.nodes.get(name).type === 'n8n-nodes-base.code' && name !== 'Dedup & Filter Prep';
  const [r] = await H.runAll(env, [() => deliverWith(env, H.waMessage(env, P1, { text: 'slm' }), crash)]);
  assert.ok(!r.error && !r.killed, 'execution must end cleanly');
  assert.strictEqual(sends(env, 'Send Fallback Reply', P1).length, 1);
  assert.strictEqual(sends(env, 'Alert Staff - System Error', STAFF).length, 1);
  assert.ok(r.runner.trace.some((t) => t.node === 'Release Failed - Lease Expires'), 'release crash must end at the lease-expiry stop');
  assert.ok(r.runner.trace.length < 40, 'no retry loop: ' + r.runner.trace.length + ' node runs');
});

test('Z4 runner crash DURING the release -> one normal reply, no fallback, no loop; the lease frees the patient', async () => {
  const env = aiEnv(430);
  let done = false;
  const crash = (name, run) => { if (!done && name === 'Engine: Decide' && runsOf(run, 'Chat Lock: Release') > 0) return (done = true); return false; };
  const [r] = await H.runAll(env, [() => deliverWith(env, H.waMessage(env, P1, { text: 'slm' }), crash)]);
  assert.ok(done && !r.error);
  assert.strictEqual(sends(env, 'Send WhatsApp Reply', P1).length, 1);
  assert.strictEqual(sends(env, 'Send Fallback Reply').length, 0, 'patient was already answered - no fallback');
  assert.ok(r.runner.trace.some((t) => t.node === 'Release Failed - Lease Expires'));
  // the next message waits for the lease but is still answered (not dropped)
  await H.runAll(env, [() => H.deliver(env, H.waMessage(env, P1, { text: 'again' }))]);
  assert.strictEqual(env.rec.ai.filter((a) => a.text === 'again').length, 1);
});

test('Z5 runner crash inside Book_Appointment -> ERROR_NEEDS_STAFF (never a success), calendar recovers', async () => {
  const env = H.makeEnv({ seed: 440 });
  const bk = (phone, time, summary) => ({ start_datetime: DAY + 'T' + time + ':00', service_keys: 'mens_cut', summary, notes: 'Patient: ' + summary, phone_number: phone });
  for (const k of [1, 3, 5]) {
    let done = false;
    const onNode = (name, run) => { if (!done && name === 'Engine: Decide' && runsOf(run, name) === k) { done = true; throw new Error('Node execution failed'); } };
    const [r] = await H.runAll(env, [() => H.callTool(env, 'book', bk('21355500010' + k, '1' + k + ':00', 'K' + k + ' - x'), { onNode })]);
    assert.ok(done, 'crash injected');
    assert.ok(/^ERROR_NEEDS_STAFF/.test(r.result), 'k=' + k + ': ' + r.result);
  }
  // a crashed holder's calendar lease expires; the next booking succeeds
  const [ok] = await H.runAll(env, [H.at(env, CFG.CAL_LOCK_TTL_MS + 1000, () => H.callTool(env, 'book', bk('213555000200', '16:00', 'Next - x')))]);
  assert.ok(/^SUCCESS/.test(ok.result), ok.result);
  assert.deepStrictEqual(env.cal.violations, []);
});

test('Z6 error workflow alerts staff on WhatsApp with the failed execution details', async () => {
  const file = path.join(H.ROOT, require(path.join(H.ROOT, 'tools', 'build-workflows.js')).ERROR_WORKFLOW_FILE);
  const wf = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(wf.nodes.some((n) => n.type === 'n8n-nodes-base.errorTrigger'));
  const env = aiEnv(450);
  const r = new Runner(wf, { sim: env.sim, persisted: env.persisted, envVars: env.envVars, opts: env.opts, hooks: H._mainHooks(env) });
  const payload = { execution: { id: '961', url: 'https://n8n.example/execution/961', lastNodeExecuted: 'Engine: Decide', error: { message: 'Node execution failed' } }, workflow: { id: 'x', name: 'Lumière WhatsApp AI Agent (Cohere Transcribe)' } };
  const p = r.run('Error Trigger', [{ json: payload }]);
  await env.sim.run();
  const res = await p;
  assert.ok(!res.error, res.error && res.error.message);
  const s = env.rec.sends.filter((x) => x.to === STAFF);
  assert.strictEqual(s.length, 1);
  for (const part of ['961', 'Engine: Decide', 'Node execution failed', 'https://n8n.example/execution/961']) assert.ok(s[0].text.indexOf(part) >= 0, 'alert is missing ' + part);
});

test('Z7 an Arabic booking confirmation that gives the length ("30 دقيقة") reaches the customer; "دقيقة" as a stalling promise is still refused (live test 2026-12-01)', async () => {
  const cases = [
    ['تم حجز موعدك يا محمد العربي غداً الثلاثاء 6 أكتوبر الساعة 11:00. مدة الخدمة 30 دقيقة والسعر 25 يورو. ننتظرك!', true],
    ['تم حجز موعدك غداً الساعة 11:00، المدة ٣٠ دقيقة. ننتظرك!', true],
    ['خليني نشوف دقيقة', false],
    ['دقيقة واحدة من فضلك', false],
  ];
  for (const [output, passes] of cases) {
    const env = H.makeEnv({ seed: 41, ai: { behave: () => ({ output, tools: async () => [{ action: { tool: 'Book_Appointment' }, observation: 'SUCCESS: Booked "Mohamed - Men\'s haircut" on 2026-10-06 11:00-11:30' }] }) } });
    await H.runAll(env, [() => H.deliver(env, H.waMessage(env, P1, { text: 'ابغى احجز بكره ١١' }))]);
    const got = env.rec.sends.filter((s) => s.to === P1).map((s) => s.text);
    assert.strictEqual(got.length, 1, output);
    assert.strictEqual(got[0] === output, passes, (passes ? 'refused: ' : 'passed: ') + output + ' -> ' + got[0].slice(0, 60));
  }
});

// Replies a Maghrebi-dialect customer can get (scripted AI = these exact texts; NOT a test of what a real model writes).
async function replyTo(customerText, output, steps) {
  const env = H.makeEnv({ seed: 42, ai: { behave: () => ({ output, tools: async () => steps || [] }) } });
  await H.runAll(env, [() => H.deliver(env, H.waMessage(env, P1, { text: customerText }))]);
  return { sent: env.rec.sends.filter((s) => s.to === P1).map((s) => s.text)[0], prompt: env.rec.ai[0].prompt };
}
const BOOKED = [{ action: { tool: 'Book_Appointment' }, observation: 'SUCCESS: Booked "Khadija Alaoui - Manucure" on 2026-10-10 16:00-16:45' }];
test('Z8 the Maghrebi dialect is never written: dialect words or Arabizi in a reply are refused, even after a real booking and even one word inside a French reply (owner policy 2026-12-01)', async () => {
  const refused = [
    ['مرحبا خديجة، هاني حجزت ليك الموعد ديالك نهار السبت على الساعة 16:00.', BOOKED], // Moroccan, Arabic letters
    ['Wakha, 7jezt lik rdv nhar sebt 3la 16:00.', BOOKED], // Arabizi
    ['Salam, kayen rdv ghedwa 3la 15:00.', []], // Algerian, Latin letters
    ['Parfait Khadija, votre rendez-vous est confirmé samedi à 16:00. Nchoufek sebt !', BOOKED], // one dialect word inside French
    ['Votre rdv est bien noté, on se voit m3a 16:00.', BOOKED], // Arabizi inside French
    ['واش بغيتي نحجز ليك نهار السبت على 16:00؟', []],
  ];
  for (const [output, steps] of refused) assert.notStrictEqual((await replyTo('salam, bghit rdv nhar sebt', output, steps)).sent, output, 'must be refused: ' + output);
  const allowed = [
    ['Bonjour Khadija, votre rendez-vous manucure est confirmé pour samedi 10 octobre à 16:00 (45 minutes). À samedi !', BOOKED], // French
    ['تم حجز موعدك يوم السبت 10 أكتوبر الساعة 16:00. ننتظرك!', BOOKED], // Modern Standard Arabic
    ['Your manicure is booked for Saturday 10 October at 4pm, on the 3rd floor. See you then!', BOOKED], // English, 12-hour clock
    ['Tu cita de manicura está reservada para el sábado 10 de octubre a las 16:00.', BOOKED], // Spanish
  ];
  for (const [output, steps] of allowed) assert.strictEqual((await replyTo('salam, bghit rdv nhar sebt', output, steps)).sent, output, 'must pass: ' + output);
});
test('Z9 every channel and the active profile carry the policy: understood, answered in French; the dialect output guard; one per-message reminder', () => {
  const files = ['Lumiere WhatsApp AI Agent (Cohere Transcribe).json', 'Lumiere Messenger AI Agent.json', 'Lumiere Instagram AI Agent.json', path.join('website-demo', 'Lumiere Salon - Website Demo.json')];
  for (const f of files) {
    const w = JSON.parse(fs.readFileSync(path.join(H.OUT_ROOT, f), 'utf8'));
    const a = w.nodes.find((n) => n.name === 'AI Agent');
    const sys = a.parameters.options.systemMessage, text = a.parameters.text;
    assert.ok(sys.indexOf('- NEVER reply in the dialect: no dialect words, no Arabizi') >= 0 && sys.indexOf('gets a reply in professional, natural French') >= 0, f + ': prompt rule');
    assert.ok(sys.indexOf('- Modern Standard Arabic: a customer who writes Modern Standard Arabic gets clear, simple Modern Standard Arabic.') >= 0, f + ': MSA kept');
    assert.ok(!/gets a reply in that dialect|reply in that dialect|simple and polite, in the SAME script/.test(sys + text), f + ': no rule tells the AI to write the dialect');
    assert.strictEqual((text.match(/\[Language: write your whole reply/g) || []).length, 1, f + ': one reminder');
    assert.ok(text.indexOf('is understood but NEVER written: answer it in professional French') >= 0, f + ': reminder says French');
    assert.ok(w.nodes.find((n) => n.name === 'Sanitize AI Output').parameters.jsCode.indexOf('// >>> dialect output guard') >= 0, f + ': output guard');
  }
});
test('Z10 WhatsApp: the dialect in Arabic letters, in Latin letters and mixed with French reaches the AI unchanged with the French reply rule; Modern Standard Arabic and Spanish keep their own language', async () => {
  for (const t of ['السلام عليكم، كاين موعد غدوة العشية؟', 'salam khti, kayen rdv ghedwa 3la 15h?', 'salam, bghit nakhod rdv dyal manucure nhar sebt', 'aslema, nheb rdv tawa ken famma blasa', 'wesh, je voudrais un rdv ghedwa, kayen?']) {
    const { prompt } = await replyTo(t, 'OK');
    assert.ok(prompt.indexOf(t) >= 0 && /is understood but NEVER written: answer it in professional French/.test(prompt), t);
  }
  const C = require(path.join(H.ROOT, 'engine', 'confirm.js')).createConfirm();
  assert.strictEqual(C.detectLang('أريد حجز موعد لقص الشعر يوم الثلاثاء'), 'ar', 'Modern Standard Arabic');
  assert.strictEqual(C.detectLang('hola, quiero una cita para el viernes'), 'es');
  assert.strictEqual(C.detectLang('hi, can I book a haircut please'), 'en');
});

test('Z11 booking a slot that already holds THIS customer\'s own appointment -> ALREADY_BOOKED (nothing new booked); another customer -> CONFLICT; "it is booked" then reaches the customer (live bug 2026-12-01)', async () => {
  const IGK = 'ig:17841400000000001:5512345678909999';
  const req = (who, summary) => Object.assign({ start_datetime: '2026-10-06T10:00:00', service_keys: 'blow_dry', summary, notes: 'Instagram - Tel: +33 6 39 98 01 23 | x' }, /^ig:/.test(who) ? { phone_number: '', customer_key: who } : { phone_number: who, customer_key: 'wa:' + who });
  for (const who of [P1, IGK]) {
    const env = H.makeEnv({ seed: 44 });
    const [first, again, other] = (await H.runAll(env, [async () => [
      await H.callTool(env, 'book', req(who, 'Test Proprietaire - Brushing')),
      await H.callTool(env, 'book', req(who, 'Test Proprietaire - Blow-dry & styling')), // the AI books again with another title
      await H.callTool(env, 'book', req('213555000777', 'Someone Else - Brushing')),
    ]]))[0];
    assert.ok(/^SUCCESS: Booked/.test(first.result), first.result);
    assert.ok(/^ALREADY_BOOKED: Nothing new was booked\. This time already holds THIS customer's own appointment "Test Proprietaire - Brushing" at 2026-10-06 10:00-10:30/.test(again.result), who + ': ' + again.result);
    assert.ok(/^CONFLICT: That time is already booked/.test(other.result), 'another customer: ' + other.result);
    assert.strictEqual(env.cal.events(H.CFG.CALENDAR_ID).filter((e) => e.status !== 'cancelled' && !/lock/.test(e.id)).length, 1, 'still one appointment');
  }
  const ok = "C'est bien noté : votre brushing est réservé pour demain à 10:00.";
  const steps = [{ action: { tool: 'Book_Appointment' }, observation: 'ALREADY_BOOKED: Nothing new was booked. This time already holds THIS customer\'s own appointment "Test - Brushing" at 2026-10-06 10:00-10:30 (booked earlier).' }];
  assert.strictEqual((await replyTo('oui, je confirme', ok, steps)).sent, ok, 'the true "it is booked" is not replaced by the fallback');
});

test('Z12 Check_Availability on a time that holds THIS customer\'s own appointment says so (ALREADY_BOOKED), another customer gets the normal BUSY; "you are booked" passes only after the own-appointment result (live bug 2026-12-01)', async () => {
  const env = H.makeEnv({ seed: 45 });
  const chk = (who) => ({ requested_date: '2026-10-06', requested_time: '10:00', service_keys: 'blow_dry', phone_number: who, customer_key: 'wa:' + who, exclude_appointment_time: '' });
  const [booked, mineChk, otherChk] = (await H.runAll(env, [async () => [
    await H.callTool(env, 'book', { start_datetime: '2026-10-06T10:00:00', service_keys: 'blow_dry', summary: 'Anna Test - Blow-dry', notes: '', phone_number: P1, customer_key: 'wa:' + P1 }),
    await H.callTool(env, 'check', chk(P1)),
    await H.callTool(env, 'check', chk('213555000777')),
  ]]))[0];
  assert.ok(/^SUCCESS: Booked/.test(booked.result), booked.result);
  assert.ok(/^BUSY: 10:00-10:30 on 2026-10-06 already holds THIS customer's own appointment 10:00-10:30 \(ALREADY_BOOKED\)\. If they are confirming/.test(mineChk.result), mineChk.result);
  assert.ok(/^BUSY: .*another appointment 10:00-10:30\)\. Do not offer or confirm this time/.test(otherChk.result) && !/ALREADY_BOOKED|own appointment/.test(otherChk.result), 'no hint about someone else: ' + otherChk.result);
  // a different length at the same start (a 3-hour balayage over the 30-minute blow-dry) is NOT "already booked"
  const longer = (await H.runAll(env, [() => H.callTool(env, 'check', Object.assign(chk(P1), { service_keys: 'balayage' }))]))[0];
  assert.ok(/^BUSY: 10:00-13:00 .*Do not offer or confirm this time/.test(longer.result) && /is THIS customer's own appointment - never say another customer took it/.test(longer.result) && !/ALREADY_BOOKED/.test(longer.result), longer.result);
  const claim = "You're booked for Tuesday 6 October at 10:00, see you then!";
  const ownStep = [{ action: { tool: 'Check_Availability' }, observation: mineChk.result }];
  const otherStep = [{ action: { tool: 'Check_Availability' }, observation: otherChk.result }];
  assert.strictEqual((await replyTo('yes', claim, ownStep)).sent, claim, 'true claim after the own-appointment result');
  assert.notStrictEqual((await replyTo('yes', claim, otherStep)).sent, claim, 'still refused after a plain BUSY');
});

test('Z13 a booking months ahead is found again (lookup covers 365 days, live bug 2026-12-01: a 1 June booking was "not found"); the "does not understand French" rule is on every channel', async () => {
  const env = H.makeEnv({ seed: 46 });
  const [booked, found] = (await H.runAll(env, [async () => [
    await H.callTool(env, 'book', { start_datetime: '2027-05-04T14:00:00', service_keys: 'womens_cut', summary: 'Julie Test - Coupe', notes: '', phone_number: P1, customer_key: 'wa:' + P1 }),
    await H.callTool(env, 'find', { phone_number: P1, customer_key: 'wa:' + P1, appointment_date: '', patient_name: '', booked_phone_number: '' }),
  ]]))[0];
  assert.ok(/^SUCCESS: Booked/.test(booked.result), booked.result);
  assert.ok(/^FOUND: 1\) Julie Test - Coupe on 2027-05-04 at 14:00/.test(found.result), 'seven months ahead: ' + found.result);
  const demoFind = JSON.parse(fs.readFileSync(path.join(H.OUT_ROOT, 'website-demo', 'Lumiere Salon - Website Demo - Find Appointments.json'), 'utf8'));
  assert.ok(/plus\(\{days: 365\}\)/.test(JSON.stringify(demoFind)), 'website lookup range');
  for (const f of ['Lumiere WhatsApp AI Agent (Cohere Transcribe).json', 'Lumiere Messenger AI Agent.json', 'Lumiere Instagram AI Agent.json', path.join('website-demo', 'Lumiere Salon - Website Demo.json')]) {
    const s = JSON.stringify(JSON.parse(fs.readFileSync(path.join(H.OUT_ROOT, f), 'utf8')));
    assert.ok(s.indexOf('do not understand French') >= 0 && !/next 90 days|up to 90 days/.test(s), f);
    assert.ok(s.indexOf('means its NEXT occurrence') >= 0 && s.indexOf('never refuse a date as') >= 0, f + ': a date without a year is its next occurrence');
  }
});

if (require.main === module) runTests('regression.cycle4').then((r) => process.exit(r.fail ? 1 : 0));
