'use strict';
// The France configuration (profiles/fr, Europe/Paris: CET +01:00 in winter, CEST +02:00 in
// summer; the clocks change at 02:00 / 03:00 local time), run on the REAL generated France
// workflows in the emulator with the fake Google Calendar:
//   K1  the suite really runs the France build (Europe/Paris, country code 33)
//   K2  bookings write the offset in force at that moment (+01:00 / +02:00), around both clock changes
//   K3  the clock-change Sundays (Sunday opening forced for the test): 02:00-02:59 is skipped in March
//       and repeated in October - refused, never shifted; long services end by closing time; the
//       25-hour day is fully covered
//   K4  reschedules CET -> CEST and CEST -> CET through the server's confirmation (texts in French and English)
//   K5  cancellations and Find on the 25-hour day, including late-evening and repeated-hour events
//   K6  Check Availability on the clock-change days (refusals, closing time, busy periods, closures)
//   K7  WhatsApp main workflow: a French customer cancels and moves with French texts; English 12-hour texts
//   K8  the website demo: free start times step by wall-clock time on 23- and 25-hour days
//   K9  French phone numbers: "06 ..." is +33 in this profile, +213 in the default one
process.env.LUMIERE_PROFILE = 'fr'; // always the France build in this suite (each suite runs in its own process)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const H = require('./lib/harness');
const { test, runTests } = require('./lib/t');
const { Sim } = require('./lib/sim');
const { FakeCalendar } = require('./lib/fake-calendar');
const { Runner } = require('./lib/runner');
const { CFG, makeEnv, callTool, callConfirmed, runAll, deliver, waMessage } = H;

const CAL = CFG.CALENDAR_ID;
const TZ = 'Europe/Paris';
const A = '33639980123', B = '33639980456'; // ARCEP numbers reserved for fiction (06 39 98 xx xx)
const one = async (env, f) => (await runAll(env, [f]))[0];
const appts = (env) => env.cal.events(CAL).filter((e) => e.status !== 'cancelled' && !/lock/.test(e.id));
const byId = (env, id) => env.cal.store(CAL).get(id).cur;
const writes = (env) => env.cal.log.filter((l) => l.method !== 'GET' && !/lock/.test(l.url));
const status = (r) => String(r.result || '').split(':')[0];
const book = (day, time, keys, phone, name) => ({ start_datetime: day + 'T' + time + ':00', service_keys: keys || 'mens_cut', summary: (name || 'Camille Martin') + ' - Coupe', notes: 'premier rendez-vous', phone_number: phone || A });
function seed(env, id, startIso, endIso, phone, summary) {
  return env.cal.seed(CAL, { id, summary: summary || 'Camille - Manucure', description: 'Phone: ' + (phone || A) + '. Notes: seeded', start: { dateTime: startIso, timeZone: TZ }, end: { dateTime: endIso, timeZone: TZ } });
}
// Copy of a France workflow with the salon settings changed in every engine node (CFG literal), e.g. Sunday opening.
function withCfg(key, pairs) {
  const w = JSON.parse(JSON.stringify(H.wf(key)));
  let n = 0;
  for (const node of w.nodes) {
    if (!node.parameters || typeof node.parameters.jsCode !== 'string' || node.parameters.jsCode.indexOf('const CFG = {') < 0) continue;
    for (const [from, to] of pairs) { assert.ok(node.parameters.jsCode.indexOf(from) >= 0, 'test setup: ' + from + ' in ' + node.name); node.parameters.jsCode = node.parameters.jsCode.split(from).join(to); }
    n++;
  }
  assert.ok(n > 0, 'test setup: no engine node in ' + key);
  return w;
}
const SUNDAY_OPEN = ['"CLOSED_WEEKDAY": 0,', '"CLOSED_WEEKDAY": -1,'];
const FROM_MIDNIGHT = ['"WORK_START": "09:00",', '"WORK_START": "00:00",'];
const envWith = (seedN, keys, pairs) => { const env = makeEnv({ seed: seedN }); env.wfOverrides = {}; for (const k of keys) env.wfOverrides[k] = withCfg(k, pairs); return env; };

// ================================================================= K1
test('K1 the suite runs the France build: profiles/fr workflows, Europe/Paris everywhere, country code 33', () => {
  assert.strictEqual(CFG.TIMEZONE, TZ);
  assert.strictEqual(String(CFG.PHONE_COUNTRY_CODE), '33');
  assert.strictEqual(path.resolve(H.OUT_ROOT), path.resolve(H.ROOT, 'profiles', 'fr'));
  for (const k of ['book', 'cancel', 'reschedule', 'find', 'check', 'main']) {
    const text = JSON.stringify(H.wf(k));
    assert.ok(text.indexOf('Europe/Paris') >= 0 && text.indexOf('Africa/Algiers') < 0 && text.indexOf('Europe/London') < 0, k);
  }
});

// ================================================================= K2
test('K2 bookings write the offset in force at that moment: +01:00 in winter, +02:00 in summer, either side of both clock changes', async () => {
  for (const [day, off] of [['2026-10-06', '+02:00'], ['2026-10-24', '+02:00'], ['2026-10-26', '+01:00'], ['2026-11-24', '+01:00'], ['2027-03-27', '+01:00'], ['2027-03-29', '+02:00']]) {
    const env = makeEnv({ seed: 9200 });
    const r = await one(env, () => callTool(env, 'book', book(day, '10:00')));
    assert.ok(new RegExp('^SUCCESS: Booked "Camille Martin - Coupe" on ' + day + ' 10:00-10:30\\.').test(r.result), day + ': ' + r.result);
    const ev = appts(env)[0];
    assert.strictEqual(ev.start.dateTime, day + 'T10:00:00' + off, day); assert.strictEqual(ev.end.dateTime, day + 'T10:30:00' + off, day);
    assert.strictEqual(ev.start.timeZone, TZ); assert.strictEqual(ev.end.timeZone, TZ);
    const utcH = off === '+01:00' ? 9 : 8;
    assert.strictEqual(Date.parse(ev.start.dateTime), Date.parse(day + 'T' + String(utcH).padStart(2, '0') + ':00:00Z'), day + ' instant');
  }
});

// ================================================================= K3
test('K3 clock-change Sundays (Sunday opening forced): 02:00-02:59 skipped in March / repeated in October is refused, nothing is written', async () => {
  const env = envWith(9300, ['book', 'reschedule'], [SUNDAY_OPEN, FROM_MIDNIGHT]);
  for (const [day, time, st] of [['2027-03-28', '02:00', 'NONEXISTENT_TIME'], ['2027-03-28', '02:30', 'NONEXISTENT_TIME'], ['2027-03-28', '02:59', 'NONEXISTENT_TIME'],
    ['2026-10-25', '02:00', 'AMBIGUOUS_TIME'], ['2026-10-25', '02:30', 'AMBIGUOUS_TIME'], ['2026-10-25', '02:59', 'AMBIGUOUS_TIME']]) {
    const r = await one(env, () => callTool(env, 'book', book(day, time)));
    assert.strictEqual(status(r), st, day + ' ' + time + ': ' + r.result);
    assert.ok(/clocks (go forward|go back).*Nothing was booked.*ask them to choose another time/.test(r.result), r.result);
  }
  assert.strictEqual(appts(env).length, 0); assert.strictEqual(writes(env).length, 0, 'no calendar write at all');
  // the minutes either side are normal times with the right offsets
  for (const [day, time, iso, endIso] of [['2027-03-28', '01:59', '2027-03-28T01:59:00+01:00', '2027-03-28T03:29:00+02:00'], ['2027-03-28', '03:00', '2027-03-28T03:00:00+02:00', '2027-03-28T03:30:00+02:00'],
    ['2026-10-25', '01:59', '2026-10-25T01:59:00+02:00', '2026-10-25T02:29:00+02:00'], ['2026-10-25', '03:00', '2026-10-25T03:00:00+01:00', '2026-10-25T03:30:00+01:00']]) {
    const e1 = envWith(9301, ['book'], [SUNDAY_OPEN, FROM_MIDNIGHT]);
    const r = await one(e1, () => callTool(e1, 'book', book(day, time)));
    assert.ok(/^SUCCESS/.test(r.result), day + ' ' + time + ': ' + r.result);
    const ev = appts(e1)[0];
    // 30 minutes of real time: across the gap the end reads 03:29 CEST
    assert.deepStrictEqual([ev.start.dateTime, ev.end.dateTime], [iso, endIso], day + ' ' + time);
  }
  // ...and that 01:59 CET appointment really blocks 03:00 CEST (they overlap in real time)
  const e2 = envWith(9302, ['book'], [SUNDAY_OPEN, FROM_MIDNIGHT]);
  assert.ok(/^SUCCESS/.test((await one(e2, () => callTool(e2, 'book', book('2027-03-28', '01:59')))).result));
  const clash = await one(e2, () => callTool(e2, 'book', book('2027-03-28', '03:00', 'mens_cut', B, 'Karim Benali')));
  assert.ok(/^CONFLICT: .*another appointment at 01:59/.test(clash.result), clash.result);
});

test('K3b clock-change Sundays (Sunday opening forced): a 3-hour service ends by closing time; the offsets are right all day', async () => {
  for (const [day, off] of [['2027-03-28', '+02:00'], ['2026-10-25', '+01:00']]) {
    const env = envWith(9310, ['book'], [SUNDAY_OPEN]);
    const late = await one(env, () => callTool(env, 'book', book(day, '16:30', 'balayage')));
    assert.strictEqual(status(late), 'OUTSIDE_HOURS', late.result);
    assert.ok(/would end at 19:30, after the salon closes \(19:00\)/.test(late.result), late.result);
    const ok = await one(env, () => callTool(env, 'book', book(day, '16:00', 'balayage')));
    assert.ok(new RegExp('^SUCCESS: Booked .* on ' + day + ' 16:00-19:00\\.').test(ok.result), ok.result);
    const ev = appts(env)[0];
    assert.strictEqual(ev.start.dateTime, day + 'T16:00:00' + off); assert.strictEqual(ev.end.dateTime, day + 'T19:00:00' + off);
    assert.strictEqual(Date.parse(ev.end.dateTime) - Date.parse(ev.start.dateTime), 180 * 60000, 'exactly 3 hours of real time');
    const early = await one(env, () => callTool(env, 'book', book(day, '09:00', 'mens_cut', B, 'Karim Benali')));
    assert.ok(/^SUCCESS/.test(early.result) && appts(env).some((e) => e.start.dateTime === day + 'T09:00:00' + off), early.result);
  }
  // without the test override both Sundays are the weekly closing day
  const env = makeEnv({ seed: 9311 });
  for (const day of ['2027-03-28', '2026-10-25']) assert.strictEqual(status(await one(env, () => callTool(env, 'book', book(day, '10:00')))), 'CLOSED_DAY', day);
});

test('K3c the 25-hour day is read in full: an appointment at 23:00 on 25 October (after a "midnight + 24 hours" window) still blocks', async () => {
  // Midnight on 25 October is 22:00Z on the 24th (CEST); "+24 hours" would end at 22:00Z = 23:00 CET and miss this one.
  const env = envWith(9320, ['book'], [SUNDAY_OPEN, ['"WORK_END": "19:00",', '"WORK_END": "23:59",']]);
  seed(env, 'late2300', '2026-10-25T23:00:00+01:00', '2026-10-25T23:25:00+01:00', B, 'Equipe - creneau tardif');
  const r = await one(env, () => callTool(env, 'book', book('2026-10-25', '23:00')));
  assert.strictEqual(status(r), 'CONFLICT', r.result);
  assert.ok(/another appointment at 23:00/.test(r.result), r.result);
  // and an all-day closure blocks the whole 25-hour day, up to its last minute
  const env2 = envWith(9321, ['book'], [SUNDAY_OPEN, ['"WORK_END": "19:00",', '"WORK_END": "23:59",']]);
  env2.cal.seed(CAL, { id: 'closed25', summary: 'Salon fermé', start: { date: '2026-10-25' }, end: { date: '2026-10-26' } });
  for (const t of ['09:00', '23:00']) assert.strictEqual(status(await one(env2, () => callTool(env2, 'book', book('2026-10-25', t)))), 'CLOSED_DAY', t);
  assert.ok(/^SUCCESS/.test((await one(env2, () => callTool(env2, 'book', book('2026-10-26', '09:00')))).result), 'Monday is open again');
});

// ================================================================= K4
const rsIn = (od, ot, nd, nt, phone) => ({ old_appointment_date: od, old_appointment_time: ot, new_appointment_date: nd, new_appointment_time: nt, new_summary: '', new_description: '', new_service_keys: '', phone_number: phone || A, patient_name: '', booked_phone_number: '', chat_msg_id: 'msg-propose-' + nd });
test('K4 reschedule CET -> CEST and CEST -> CET: confirmed by the customer, same length, new offset written; French and English texts', async () => {
  // vendredi 26 mars 2027 10:00 CET -> mardi 30 mars 2027 10:00 CEST
  const env = makeEnv({ seed: 9400 });
  seed(env, 'mar26', '2027-03-26T10:00:00+01:00', '2027-03-26T10:45:00+01:00');
  const up = await one(env, () => callConfirmed(env, 'reschedule', rsIn('2027-03-26', '10:00', '2027-03-30', '10:00'), null, { message: 'oui' }));
  assert.ok(/^SUCCESS: Rescheduled appointment "Camille - Manucure" from 2027-03-26 10:00 to 2027-03-30 10:00/.test(up.result), up.result);
  assert.strictEqual(up.confirm.os, Date.parse('2027-03-26T09:00:00Z')); assert.strictEqual(up.confirm.ns, Date.parse('2027-03-30T08:00:00Z'));
  const ev = byId(env, 'mar26');
  assert.strictEqual(ev.start.dateTime, '2027-03-30T10:00:00+02:00'); assert.strictEqual(ev.end.dateTime, '2027-03-30T10:45:00+02:00');
  assert.strictEqual(ev.start.timeZone, TZ);
  assert.strictEqual(H.CONF.ask(up.confirm, 'fr', H.zone()), 'Pour confirmer : voulez-vous déplacer votre rendez-vous “Camille - Manucure” du vendredi 26 mars à 10:00 au mardi 30 mars à 10:00 ? Répondez Oui ou Non.');
  // vendredi 23 octobre 2026 15:00 CEST -> mardi 27 octobre 2026 15:00 CET
  const env2 = makeEnv({ seed: 9401 });
  seed(env2, 'oct23', '2026-10-23T15:00:00+02:00', '2026-10-23T16:00:00+02:00');
  const down = await one(env2, () => callConfirmed(env2, 'reschedule', rsIn('2026-10-23', '15:00', '2026-10-27', '15:00')));
  assert.ok(/^SUCCESS: Rescheduled .* from 2026-10-23 15:00 to 2026-10-27 15:00/.test(down.result), down.result);
  const e2 = byId(env2, 'oct23');
  assert.strictEqual(e2.start.dateTime, '2026-10-27T15:00:00+01:00'); assert.strictEqual(e2.end.dateTime, '2026-10-27T16:00:00+01:00');
  // the server's own texts read back the right local times
  assert.strictEqual(H.CONF.ask(down.confirm, 'en', H.zone()), 'Just to confirm: do you want to move your appointment “Camille - Manucure” from Friday 23 October at 3pm to Tuesday 27 October at 3pm? Please reply Yes or No.');
  assert.strictEqual(H.CONF.done(down.confirm, 'fr', H.zone()), 'C\'est fait : votre rendez-vous “Camille - Manucure” est maintenant le mardi 27 octobre à 15:00 (au lieu du vendredi 23 octobre à 15:00). À bientôt !');
  // moving to a time the clocks skip or repeat is refused before anything is proposed (Sunday opening + midnight start forced)
  const env3 = envWith(9402, ['reschedule'], [SUNDAY_OPEN, FROM_MIDNIGHT]);
  seed(env3, 'mar27', '2027-03-27T10:00:00+01:00', '2027-03-27T10:30:00+01:00');
  const gap = await one(env3, () => callTool(env3, 'reschedule', rsIn('2027-03-27', '10:00', '2027-03-28', '02:30')));
  assert.strictEqual(status(gap), 'NONEXISTENT_TIME', gap.result);
  assert.ok(/Nothing was changed/.test(gap.result));
  assert.strictEqual(byId(env3, 'mar27').start.dateTime, '2027-03-27T10:00:00+01:00');
  const amb = await one(env3, () => callTool(env3, 'reschedule', rsIn('2027-03-27', '10:00', '2026-10-25', '02:30')));
  assert.strictEqual(status(amb), 'AMBIGUOUS_TIME', amb.result);
  assert.strictEqual(writes(env3).length, 0, 'refused before the calendar lock or any write');
});

// ================================================================= K5
const cnIn = (date, time, phone) => ({ appointment_date: date, appointment_time: time, phone_number: phone || A, patient_name: '', booked_phone_number: '', chat_msg_id: 'msg-propose-c' });
test('K5 cancellation on the 25-hour day finds late-evening and repeated-hour appointments; Find shows Paris times', async () => {
  const env = makeEnv({ seed: 9500 });
  seed(env, 'late', '2026-10-25T23:30:00+01:00', '2026-10-25T23:55:00+01:00', A, 'Camille - Tardif');
  const r = await one(env, () => callConfirmed(env, 'cancel', cnIn('2026-10-25', '23:30'), null, { message: 'oui annulez svp' }));
  assert.ok(/^SUCCESS: Cancelled appointment "Camille - Tardif" on 2026-10-25 23:30/.test(r.result), r.result);
  assert.strictEqual(byId(env, 'late').status, 'cancelled');
  // the first and the second 02:30 on 25 October are both "02:30": asking by that time finds both and asks which
  const env2 = makeEnv({ seed: 9501 });
  seed(env2, 'cest0230', '2026-10-25T02:30:00+02:00', '2026-10-25T02:45:00+02:00', A, 'Camille - first 02:30');
  seed(env2, 'cet0230', '2026-10-25T02:30:00+01:00', '2026-10-25T02:45:00+01:00', A, 'Camille - second 02:30');
  const amb = await one(env2, () => callTool(env2, 'cancel', cnIn('2026-10-25', '02:30')));
  assert.strictEqual(status(amb), 'AMBIGUOUS', amb.result);
  assert.ok(/first 02:30 at 2026-10-25 02:30.*second 02:30 at 2026-10-25 02:30/.test(amb.result), amb.result);
  for (const id of ['cest0230', 'cet0230']) assert.strictEqual(byId(env2, id).status, 'confirmed', id + ' untouched');
  assert.ok(!env2.cal.log.some((l) => (l.method === 'PUT' || l.method === 'DELETE') && /cest0230|cet0230/.test(l.url)), 'no write on either appointment');
  // Find: winter and summer events in local time, with their end times
  const env3 = makeEnv({ seed: 9502 });
  seed(env3, 'summer', '2026-10-06T08:00:00Z', '2026-10-06T09:00:00Z', A, 'Camille - Ete');
  seed(env3, 'winter', '2026-11-24T09:00:00Z', '2026-11-24T09:30:00Z', A, 'Camille - Hiver');
  seed(env3, 'sun25', '2026-10-25T22:30:00Z', '2026-10-25T22:55:00Z', A, 'Camille - Dimanche soir');
  const f = await one(env3, () => callTool(env3, 'find', { phone_number: A, appointment_date: '', patient_name: '', booked_phone_number: '', customer_key: '' }));
  assert.ok(/^FOUND: 1\) Camille - Ete on 2026-10-06 at 10:00 \(until 11:00\); 2\) Camille - Dimanche soir on 2026-10-25 at 23:30 \(until 23:55\); 3\) Camille - Hiver on 2026-11-24 at 10:00 \(until 10:30\)$/.test(f.result), f.result);
});

// ================================================================= K6
const chk = (date, time, keys) => ({ requested_date: date, requested_time: time || '', service_keys: keys == null ? 'mens_cut' : keys, phone_number: A, customer_key: '', exclude_appointment_time: '' });
test('K6 Check Availability on the clock-change days: refusals, closing time, busy periods in Paris time, closures', async () => {
  const env = envWith(9600, ['check'], [SUNDAY_OPEN, FROM_MIDNIGHT]);
  const c = async (args) => (await one(env, () => callTool(env, 'check', args))).result;
  const gap = await c(chk('2027-03-28', '02:30'));
  assert.ok(/^NONEXISTENT_TIME: 02:30 on 2027-03-28 does not exist .*Never offer or confirm this time\.$/.test(gap), gap);
  const amb = await c(chk('2026-10-25', '02:30'));
  assert.ok(/^AMBIGUOUS_TIME: 02:30 on 2026-10-25 happens twice .*Never offer or confirm this time\.$/.test(amb), amb);
  assert.ok(/^FREE: 03:00-03:30 on 2027-03-28/.test(await c(chk('2027-03-28', '03:00'))));
  const before = await c(chk('2027-03-28', '01:30'));
  assert.ok(/^FREE: 01:30-03:00 on 2027-03-28 .*30-minute appointment/.test(before), '01:30 CET + 30 minutes of real time ends at 03:00 CEST: ' + before);
  const env2 = envWith(9601, ['check'], [SUNDAY_OPEN]);
  const c2 = async (args) => (await one(env2, () => callTool(env2, 'check', args))).result;
  for (const day of ['2027-03-28', '2026-10-25']) {
    assert.ok(new RegExp('^FREE: 16:00-19:00 on ' + day).test(await c2(chk(day, '16:00', 'balayage'))), day);
    const late = await c2(chk(day, '16:30', 'balayage'));
    assert.ok(/^OUTSIDE_HOURS: a 180-minute appointment .* would end at 19:30, after the salon closes \(19:00\)\. The latest start for these services is 16:00\./.test(late), day + ': ' + late);
    const whole = await c2(chk(day, '', 'balayage'));
    assert.ok(/^EMPTY_DAY: .* latest start is 16:00\)/.test(whole), whole);
  }
  // busy periods are shown on the Paris clock (CET after the change)
  seed(env2, 'b1', '2026-10-25T09:00:00Z', '2026-10-25T10:00:00Z', B, 'Autre');
  seed(env2, 'b2', '2026-10-24T09:00:00Z', '2026-10-24T10:00:00Z', B, 'Autre');
  assert.ok(/^HAS_EVENTS: 2026-10-25 has these busy periods: 10:00-11:00\./.test(await c2(chk('2026-10-25', ''))));
  assert.ok(/^HAS_EVENTS: 2026-10-24 has these busy periods: 11:00-12:00\./.test(await c2(chk('2026-10-24', ''))), 'Saturday 24 October is still CEST');
  assert.ok(/^BUSY: 10:30-11:00 on 2026-10-25 .*another appointment 10:00-11:00/.test(await c2(chk('2026-10-25', '10:30'))));
  env2.cal.seed(CAL, { id: 'closed28', summary: 'Salon fermé', start: { date: '2027-03-28' }, end: { date: '2027-03-29' } });
  assert.ok(/^CLOSED_DAY: 2027-03-28 is marked as unavailable/.test(await c2(chk('2027-03-28', '10:00'))));
  const env3 = makeEnv({ seed: 9602 });
  assert.ok(/^CLOSED_DAY: 2026-10-25 falls on the salon's weekly closing day/.test((await one(env3, () => callTool(env3, 'check', chk('2026-10-25', '10:00')))).result));
  assert.ok(/^FREE: 10:00-10:30 on 2026-11-24/.test((await one(env3, () => callTool(env3, 'check', chk('2026-11-24', '10:00')))).result), 'winter weekday');
});

// ================================================================= K7
const sendsTo = (env, to) => env.rec.sends.filter((s) => s.to === to).map((s) => s.text);
const chat = (env, text) => one(env, () => deliver(env, waMessage(env, A, { text })));
const msgIdOf = (run) => run.accessor()('Dedup & Filter Prep').first().json.messageId;
test('K7 WhatsApp (France build): a French customer cancels and moves with French texts in Paris time; English keeps the 12-hour clock', async () => {
  const env = makeEnv({ seed: 9700 });
  seed(env, 'nov24', '2026-11-24T15:30:00+01:00', '2026-11-24T16:15:00+01:00', A, 'Camille - Manucure');
  env.ai.behave = () => ({ output: "C'est annulé.", tools: async (e, run) => {
    const r = await callTool(e, 'cancel', Object.assign(cnIn('2026-11-24', '15:30'), { chat_msg_id: msgIdOf(run) }));
    return [{ action: { tool: 'Cancel_Appointment' }, observation: r.result }];
  } });
  await chat(env, 'bonjour je voudrais annuler mon rdv du 24 novembre svp');
  assert.strictEqual(sendsTo(env, A).slice(-1)[0], 'Pour confirmer : voulez-vous annuler votre rendez-vous “Camille - Manucure” du mardi 24 novembre à 15:30 ? Répondez Oui ou Non.');
  env.ai.behave = () => { throw new Error('the AI must not decide a confirmation'); };
  await chat(env, "oui c'est bon");
  assert.strictEqual(byId(env, 'nov24').status, 'cancelled');
  assert.ok(/^C'est fait : votre rendez-vous “Camille - Manucure” du mardi 24 novembre à 15:30 est annulé\./.test(sendsTo(env, A).slice(-1)[0]), sendsTo(env, A).slice(-1)[0]);
  // "c'est d'accord pour 15h ?" is a new request, never a yes
  const env1 = makeEnv({ seed: 9702 });
  seed(env1, 'nov25', '2026-11-25T10:00:00+01:00', '2026-11-25T10:45:00+01:00', A, 'Camille - Manucure');
  env1.ai.behave = () => ({ output: 'OK', tools: async (e, run) => {
    const r = await callTool(e, 'cancel', Object.assign(cnIn('2026-11-25', '10:00'), { chat_msg_id: msgIdOf(run) }));
    return [{ action: { tool: 'Cancel_Appointment' }, observation: r.result }];
  } });
  await chat(env1, 'annulez mon rdv de mercredi');
  env1.ai.behave = () => ({ output: 'Je regarde 15h.' });
  await chat(env1, "C'est d'accord pour 15h ?");
  assert.strictEqual(byId(env1, 'nov25').status, 'confirmed', 'a message with a time never confirms');
  // a summer appointment: CEST on the Paris clock (08:00Z = 10am), English customer
  const env2 = makeEnv({ seed: 9701 });
  seed(env2, 'oct06', '2026-10-06T08:00:00Z', '2026-10-06T08:45:00Z', A, 'Camille - Manicure');
  env2.ai.behave = () => ({ output: 'OK', tools: async (e, run) => {
    const r = await callTool(e, 'cancel', Object.assign(cnIn('2026-10-06', '10:00'), { chat_msg_id: msgIdOf(run) }));
    return [{ action: { tool: 'Cancel_Appointment' }, observation: r.result }];
  } });
  await chat(env2, 'Cancel my Tuesday appointment please');
  assert.ok(/on Tuesday 6 October at 10am\? Please reply Yes or No\.$/.test(sendsTo(env2, A).slice(-1)[0]), sendsTo(env2, A).slice(-1)[0]);
  env2.ai.behave = () => { throw new Error('the AI must not decide a confirmation'); };
  await chat(env2, 'Yes');
  assert.strictEqual(byId(env2, 'oct06').status, 'cancelled');
});

// ================================================================= K8
const DEMO_DIR = path.join(H.OUT_ROOT, 'website-demo');
const DEMO = require(path.join(H.ROOT, 'website-demo', 'demo-config.js'));
async function demoCheck(args, cfgOver) {
  const sim = new Sim(H.START, 9800);
  const env = { sim, cal: new FakeCalendar(sim), persisted: new Map(), envVars: {}, opts: { staticBroken: false, itemLinkBroken: false, enforceTimeout: false } };
  const wf = JSON.parse(fs.readFileSync(path.join(DEMO_DIR, 'Lumiere Salon - Website Demo - Check Availability.json'), 'utf8'));
  const tool = Object.assign({}, DEMO.tool, { CALENDAR_ID: 'demo-cal@group.calendar.google.com', LOCK_CALENDAR_ID: 'demo-cal@group.calendar.google.com', SERVICE_CATALOG: CFG.SERVICE_CATALOG }, cfgOver || {});
  const r = new Runner(wf, { sim, persisted: env.persisted, envVars: {}, opts: env.opts, hooks: { http: (req) => env.cal.request(req), nodes: {},
    types: { 'n8n-nodes-base.googleCalendar': async (items, run, node) => {
      const ctx = run.exprCtx(items[0], 0, items); const p = node.parameters;
      assert.strictEqual(run.evalExpr(p.options.timeZone.value, ctx), TZ);
      const url = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(run.evalExpr(p.calendar.value, ctx)) + '/events?timeMin=' + encodeURIComponent(new Date(run.evalExpr(p.options.timeMin, ctx)).toISOString()) + '&timeMax=' + encodeURIComponent(new Date(run.evalExpr(p.options.timeMax, ctx)).toISOString()) + '&maxResults=2500';
      const res = await env.cal.request({ method: 'GET', url, timeout: 10000 });
      const evs = res.body.items || [];
      return evs.length ? evs.map((e) => ({ json: e })) : (node.alwaysOutputData ? [{ json: {} }] : []);
    } } } });
  const p = r.run('Execute Workflow Trigger', [{ json: Object.assign({ phone_number: '', customer_key: '', exclude_appointment_time: '', demo_config: JSON.stringify(tool) }, args) }]);
  await sim.run();
  const res = await p;
  if (res.error) throw res.error;
  return res.output[0].json.result;
}
test('K8 website demo (France build): the zone comes from DEMO CONFIG; free start times step by wall-clock time on 23- and 25-hour days', async () => {
  assert.strictEqual(DEMO.tool.TIMEZONE, TZ);
  const main = JSON.parse(fs.readFileSync(path.join(DEMO_DIR, 'Lumiere Salon - Website Demo.json'), 'utf8'));
  for (const n of ['Confirmation Gate', 'Confirmation Output']) assert.ok(main.nodes.find((x) => x.name === n).parameters.jsCode.indexOf("const SALON_TZ = $('DEMO CONFIG').first().json.tool.TIMEZONE;") >= 0, n);
  assert.ok(/"TIMEZONE": "Europe\/Paris"/.test(main.nodes.find((x) => x.name === 'DEMO CONFIG').parameters.jsCode));
  const expected = [];
  for (let m = 9 * 60; m + 30 <= 19 * 60; m += 30) expected.push(String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
  for (const day of ['2027-03-28', '2026-10-25', '2026-11-24']) {
    const r = await demoCheck({ requested_date: day, requested_time: '', service_keys: 'mens_cut' }, { CLOSED_WEEKDAY: -1 });
    const slots = r.split('FREE_SLOTS: ')[1].split(' (free start times')[0].split(', ');
    assert.deepStrictEqual(slots, expected, day + ': ' + r);
  }
  // a time the clocks skip or repeat is never a slot (opening forced to 00:00 for the test)
  for (const day of ['2027-03-28', '2026-10-25']) {
    const r = await demoCheck({ requested_date: day, requested_time: '', service_keys: 'mens_cut' }, { CLOSED_WEEKDAY: -1, WORK_START: '00:00' });
    const s = r.split('FREE_SLOTS: ')[1];
    assert.ok(/^00:00, 00:30, 01:00, 01:30, 03:00, 03:30, /.test(s) && !/02:00|02:30/.test(s), day + ': ' + s);
  }
  const amb = await demoCheck({ requested_date: '2026-10-25', requested_time: '02:30', service_keys: 'mens_cut' }, { CLOSED_WEEKDAY: -1, WORK_START: '00:00' });
  assert.ok(/^AMBIGUOUS_TIME: 02:30 on 2026-10-25/.test(amb), amb);
});

// ================================================================= K9
test('K9 French phone numbers: a national "06 ..." number is +33 in the France profile, +213 in the default one; international forms are kept', () => {
  const { createEngine } = require(path.join(H.ROOT, 'engine', 'engine.js'));
  const fr = createEngine(CFG, null, H.zone())._t.normPhone;
  assert.strictEqual(fr('06 39 98 01 23'), '33639980123');
  assert.strictEqual(fr('639980123'), '33639980123', 'nine digits without the leading 0');
  assert.strictEqual(fr('+33 6 39 98 01 23'), '33639980123');
  assert.strictEqual(fr('0033 6 39 98 01 23'), '33639980123');
  assert.strictEqual(fr('+213 555 12 34 56'), '213555123456', 'an Algerian number written with its code stays Algerian');
  const dz = createEngine(Object.assign({}, CFG, { PHONE_COUNTRY_CODE: '213' }), null, H.zone())._t.normPhone;
  assert.strictEqual(dz('0555 12 34 56'), '213555123456');
  const legacy = createEngine(Object.assign({}, CFG, { PHONE_COUNTRY_CODE: undefined }), null, H.zone())._t.normPhone;
  assert.strictEqual(legacy('0555 12 34 56'), '213555123456', 'no setting (website demo engine) keeps the former 213');
});

let finished = false;
process.on('exit', () => { if (!finished) { console.log('timezone.fr: STOPPED before every test finished'); process.exitCode = 1; } });
runTests('timezone.fr').then((r) => { finished = true; process.exit(r.fail ? 1 : 0); });
