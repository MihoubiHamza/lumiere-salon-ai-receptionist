'use strict';
// E1 - the salon time zone through engine/zone.js (IANA zone via Luxon), with three
// zones: Europe/London (GMT/BST, a second daylight-saving zone kept to prove the engine is not tied
// to one country), Europe/Paris (the France profile) and Africa/Algiers (the default).
//   Z*  the zone helper: times the clocks skip or repeat, 23- and 25-hour days
//   E*  the engine: parsing, Google Calendar offsets, opening hours, closures, refusals, fail closed
//   T*  confirmation texts: 12-hour English, 24-hour French / Spanish / Arabic, GMT <-> BST
//   B*  builds: both configurations build and check on their own; the France build differs only by zone and country code
//   A*  the default (Algerian) workflows: Europe's clock changes move nothing
// The France workflows themselves (bookings, changes, cancellations, Find, Check Availability,
// WhatsApp and website texts across the clock changes) are tested in tests/timezone.fr.test.js.
delete process.env.LUMIERE_PROFILE; // this suite always runs on the default configuration
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./lib/harness');
const { test, runTests } = require('./lib/t');
const { DateTime } = require('luxon');
const { createEngine } = require(path.join(H.ROOT, 'engine', 'engine.js'));
const { createConfirm } = require(path.join(H.ROOT, 'engine', 'confirm.js'));
const { createZone } = require(path.join(H.ROOT, 'engine', 'zone.js'));
const WB = require(path.join(H.ROOT, 'tools', 'build-workflows.js'));

const CFG = H.CFG;
const LON = 'Europe/London', ALG = 'Africa/Algiers';
const ZL = createZone(LON, DateTime), ZA = createZone(ALG, DateTime);
const C = createConfirm();
const engine = (tz, over) => createEngine(Object.assign({}, CFG, { TIMEZONE: tz }, over || {}), C, createZone(tz, DateTime));
const EL = engine(LON)._t, EA = engine(ALG)._t;
const Z = (iso) => Date.parse(iso); // an exact instant
const ISO = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
const NOW = H.START; // Monday 2026-10-05 07:00Z
const hours = (E, y, mo, d) => (E.dayEndOf({ y, mo, d }) - E.dayStartOf({ y, mo, d })) / 3600000;

// ================================================================= Z: the zone helper
test('Z1 London: a time the clocks skip is nonexistent, a repeated time is ambiguous; one instant everywhere else', () => {
  assert.strictEqual(ZL.ok, true); assert.strictEqual(ZA.ok, true);
  // spring forward: Sunday 28 March 2027, 01:00 GMT -> 02:00 BST
  assert.strictEqual(ISO(ZL.toMs(2027, 3, 28, 0, 59).ms), '2027-03-28T00:59:00Z');
  for (const [h, mi] of [[1, 0], [1, 30], [1, 59]]) assert.deepStrictEqual(ZL.toMs(2027, 3, 28, h, mi), { error: 'nonexistent' }, h + ':' + mi);
  assert.strictEqual(ISO(ZL.toMs(2027, 3, 28, 2, 0).ms), '2027-03-28T01:00:00Z');
  // fall back: Sunday 25 October 2026, 02:00 BST -> 01:00 GMT
  assert.strictEqual(ISO(ZL.toMs(2026, 10, 25, 0, 59).ms), '2026-10-24T23:59:00Z');
  for (const [h, mi] of [[1, 0], [1, 30], [1, 59]]) {
    const r = ZL.toMs(2026, 10, 25, h, mi);
    assert.strictEqual(r.error, 'ambiguous', h + ':' + mi);
    assert.deepStrictEqual(r.options.map(ISO), ['2026-10-25T00:' + String(mi).padStart(2, '0') + ':00Z', '2026-10-25T01:' + String(mi).padStart(2, '0') + ':00Z'].map((s) => (h === 1 ? s : s)));
  }
  assert.strictEqual(ISO(ZL.toMs(2026, 10, 25, 2, 0).ms), '2026-10-25T02:00:00Z');
  // other years follow the IANA data, not a hand-written rule
  assert.deepStrictEqual(ZL.toMs(2026, 3, 29, 1, 30), { error: 'nonexistent' });
  assert.strictEqual(ZL.toMs(2027, 10, 31, 1, 30).error, 'ambiguous');
  // Algeria has no daylight saving time: every one of those wall-clock times is one instant at +01:00
  for (const [y, mo, d] of [[2027, 3, 28], [2026, 10, 25], [2026, 3, 29], [2027, 10, 31]]) {
    const r = ZA.toMs(y, mo, d, 1, 30);
    assert.strictEqual(r.ms, Date.UTC(y, mo - 1, d, 0, 30), 'Algiers ' + y + '-' + mo + '-' + d);
    assert.strictEqual(ZA.offStr(r.ms), '+01:00');
  }
});

test('Z2 day boundaries: London has 23- and 25-hour days at the clock changes; Algiers always 24', () => {
  for (const [d, h] of [[[2027, 3, 27], 24], [[2027, 3, 28], 23], [[2027, 3, 29], 24], [[2026, 10, 24], 24], [[2026, 10, 25], 25], [[2026, 10, 26], 24]]) {
    assert.strictEqual(hours(EL, d[0], d[1], d[2]), h, 'London ' + d.join('-'));
    assert.strictEqual(hours(EA, d[0], d[1], d[2]), 24, 'Algiers ' + d.join('-'));
  }
  assert.strictEqual(ISO(EL.dayStartOf({ y: 2026, mo: 10, d: 25 })), '2026-10-24T23:00:00Z'); // midnight BST
  assert.strictEqual(ISO(EL.dayEndOf({ y: 2026, mo: 10, d: 25 })), '2026-10-26T00:00:00Z'); // midnight GMT
  assert.strictEqual(ISO(EL.dayStartOf({ y: 2027, mo: 3, d: 28 })), '2027-03-28T00:00:00Z');
  assert.strictEqual(ISO(EL.dayEndOf({ y: 2027, mo: 3, d: 28 })), '2027-03-28T23:00:00Z');
  // the local day of an instant: 23:30 GMT on 25 October still belongs to 25 October
  assert.strictEqual(EL.ymd(Z('2026-10-25T23:30:00Z')), '2026-10-25');
  assert.strictEqual(ISO(EL.dayStart(Z('2026-10-25T23:30:00Z'))), '2026-10-24T23:00:00Z');
  assert.strictEqual(EL.ymd(Z('2027-03-28T23:30:00Z')), '2027-03-29'); // 00:30 BST on the 29th
  // year end and month end
  assert.strictEqual(hours(EL, 2026, 12, 31), 24); assert.strictEqual(ISO(EL.dayEndOf({ y: 2026, mo: 12, d: 31 })), '2027-01-01T00:00:00Z');
});

test('Z3 invalid zones and a missing Luxon are refused (never the system zone, never a fixed offset)', () => {
  for (const [tz, dt, why] of [['Europe/Nowhere', DateTime, 'invalid_zone'], ['+01:00', DateTime, 'invalid_zone'], ['UTC+1', DateTime, 'invalid_zone'], ['', DateTime, 'invalid_zone'], [null, DateTime, 'invalid_zone'], ['local', DateTime, 'invalid_zone'], [LON, null, 'no_datetime'], [LON, {}, 'no_datetime']]) {
    const z = createZone(tz, dt);
    assert.strictEqual(z.ok, false, String(tz)); assert.strictEqual(z.error, why, String(tz));
    assert.strictEqual(typeof z.parts, 'undefined', 'a refused zone has no conversions');
  }
});

// ================================================================= E: the engine
test('E1 parsing and Google Calendar offsets: GMT in winter, BST in summer, the right offset on and around both clock changes', () => {
  const iso = (E, s) => E.isoLocal(E.parseDateTime(s));
  for (const [s, off] of [['2026-11-24T10:00', '+00:00'], ['2026-10-06T10:00', '+01:00'], ['2027-03-27T10:00', '+00:00'], ['2027-03-28T10:00', '+01:00'], ['2027-03-29T10:00', '+01:00'],
    ['2026-10-24T10:00', '+01:00'], ['2026-10-25T10:00', '+00:00'], ['2026-10-26T10:00', '+00:00'], ['2027-07-15T18:45', '+01:00'], ['2027-01-15T09:00', '+00:00']]) {
    assert.strictEqual(iso(EL, s), s + ':00' + off, 'London ' + s);
    assert.strictEqual(iso(EA, s), s + ':00+01:00', 'Algiers ' + s);
  }
  assert.strictEqual(EL.parseDateTime('2026-11-24T10:00'), Z('2026-11-24T10:00:00Z'));
  assert.strictEqual(EL.parseDateTime('2026-10-06T10:00'), Z('2026-10-06T09:00:00Z'));
  // nonexistent / ambiguous: parseLocal says so, parseDateTime gives NaN (never a shifted time)
  assert.deepStrictEqual(EL.parseLocal('2027-03-28T01:30'), { error: 'nonexistent', date: '2027-03-28', time: '01:30' });
  assert.deepStrictEqual(EL.parseLocal('2026-10-25T01:30:00'), { error: 'ambiguous', date: '2026-10-25', time: '01:30' });
  assert.ok(Number.isNaN(EL.parseDateTime('2027-03-28T01:30')) && Number.isNaN(EL.parseDateTime('2026-10-25T01:30')));
  // an explicit offset names the instant exactly (it is honoured, as before)
  assert.strictEqual(EL.parseDateTime('2026-10-25T01:30:00+01:00'), Z('2026-10-25T00:30:00Z'));
  assert.strictEqual(EL.parseDateTime('2026-10-25T01:30:00Z'), Z('2026-10-25T01:30:00Z'));
  // reading Google's times back: the wall clock in the salon zone
  assert.strictEqual(EL.fmtLocal(Z('2026-10-25T00:30:00Z')), '2026-10-25 01:30');
  assert.strictEqual(EL.fmtLocal(Z('2026-10-25T01:30:00Z')), '2026-10-25 01:30');
  assert.strictEqual(EL.fmtLocal(Z('2027-03-28T00:59:00Z')) + ' / ' + EL.fmtLocal(Z('2027-03-28T01:00:00Z')), '2027-03-28 00:59 / 2027-03-28 02:00');
});

test('E2 opening hours and closing time on the clock-change Sundays (Sunday opening forced for the test)', () => {
  const E = engine(LON, { CLOSED_WEEKDAY: -1 })._t;
  const slot = (s) => { const x = E.slotRule(E.parseDateTime(s), NOW, 'booked'); return x ? x.status : 'OK'; };
  const end = (s, min) => { const st = E.parseDateTime(s); const x = E.endRule(st, st + min * 60000, 'booked'); return x ? x.status : 'OK'; };
  for (const day of ['2027-03-28', '2026-10-25']) {
    assert.strictEqual(slot(day + 'T08:59'), 'OUTSIDE_HOURS', day); assert.strictEqual(slot(day + 'T09:00'), 'OK', day);
    assert.strictEqual(slot(day + 'T18:30'), 'OK', day); assert.strictEqual(slot(day + 'T19:00'), 'OUTSIDE_HOURS', day);
    assert.strictEqual(end(day + 'T16:00', 180), 'OK', day + ' balayage ends exactly at closing time');
    assert.strictEqual(end(day + 'T16:30', 180), 'OUTSIDE_HOURS', day);
    assert.strictEqual(end(day + 'T18:30', 30), 'OK', day); assert.strictEqual(end(day + 'T18:30', 45), 'OUTSIDE_HOURS', day);
  }
  // the closing instant is 19:00 on THAT day's clock (BST in March, GMT in October), never "midnight + 19 h"
  assert.strictEqual(ISO(E.closeOfDay({ y: 2027, mo: 3, d: 28 })), '2027-03-28T18:00:00Z');
  assert.strictEqual(ISO(E.closeOfDay({ y: 2026, mo: 10, d: 25 })), '2026-10-25T19:00:00Z');
  // with the normal configuration both Sundays are the weekly closing day (local weekday)
  for (const day of ['2027-03-28', '2026-10-25']) assert.strictEqual(EL.slotRule(EL.parseDateTime(day + 'T10:00'), NOW, 'booked').status, 'CLOSED_DAY', day);
  assert.strictEqual(EL.lp(Z('2026-10-25T23:30:00Z')).wd, 0, '23:30 GMT on Sunday is still Sunday');
  assert.strictEqual(EL.lp(Z('2027-03-28T23:30:00Z')).wd, 1, '00:30 BST is already Monday');
});

test('E3 all-day closures cover the whole local day: 25 hours on 25 October, 23 hours on 28 March', () => {
  const block = (E, a, b) => { const x = E.allDayBlock({ id: 'h', status: 'confirmed', start: { date: a }, end: { date: b } }); return [ISO(x.s), ISO(x.e)]; };
  assert.deepStrictEqual(block(EL, '2026-10-25', '2026-10-26'), ['2026-10-24T23:00:00Z', '2026-10-26T00:00:00Z']);
  assert.deepStrictEqual(block(EL, '2027-03-28', '2027-03-29'), ['2027-03-28T00:00:00Z', '2027-03-28T23:00:00Z']);
  assert.deepStrictEqual(block(EL, '2026-10-24', '2026-10-27'), ['2026-10-23T23:00:00Z', '2026-10-27T00:00:00Z']); // three days, 73 hours
  assert.deepStrictEqual(block(EA, '2026-10-25', '2026-10-26'), ['2026-10-24T23:00:00Z', '2026-10-25T23:00:00Z']);
  const noEnd = EL.allDayBlock({ id: 'h', start: { date: '2026-10-25' } });
  assert.strictEqual(noEnd.e - noEnd.s, 25 * 3600000, 'an all-day event without an end date blocks its own 25-hour day');
});

// Drives the engine with a calendar that must never be called (every refusal happens before any read or write).
function firstAction(E, op, ctx) {
  const s = E.init(op, ctx, NOW, 'x1', () => 0.5);
  return E.step(s, null, NOW, () => 0.5).action;
}
const BOOK = (start) => ({ start_datetime: start, service_keys: 'mens_cut', summary: 'Anna Smith - Men\'s haircut', notes: '', phone_number: '447700900123' });
test('E4 booking or moving to a time the clocks skip or repeat is refused before any calendar access, with a clear message', () => {
  const E = engine(LON, { CLOSED_WEEKDAY: -1, WORK_START: '00:00' }); // so that 01:30 is otherwise a valid time
  const b1 = firstAction(E, 'book', BOOK('2027-03-28T01:30:00'));
  assert.strictEqual(b1.type, 'done'); assert.strictEqual(b1.result.status, 'NONEXISTENT_TIME');
  assert.ok(/01:30 on 2027-03-28 does not exist .*clocks go forward.*Nothing was booked.*choose another time/.test(b1.result.message), b1.result.message);
  const b2 = firstAction(E, 'book', BOOK('2026-10-25T01:30'));
  assert.strictEqual(b2.result.status, 'AMBIGUOUS_TIME');
  assert.ok(/01:30 on 2026-10-25 happens twice .*clocks go back.*Nothing was booked/.test(b2.result.message), b2.result.message);
  const rs = (nd, nt) => ({ old_appointment_date: '2026-10-20', old_appointment_time: '10:00', new_appointment_date: nd, new_appointment_time: nt, phone_number: '447700900123' });
  assert.strictEqual(firstAction(E, 'reschedule', rs('2027-03-28', '01:15')).result.status, 'NONEXISTENT_TIME');
  const r2 = firstAction(E, 'reschedule', rs('2026-10-25', '01:45')).result;
  assert.strictEqual(r2.status, 'AMBIGUOUS_TIME'); assert.ok(/Nothing was changed/.test(r2.message));
  // the refusal comes first even with normal opening hours (an honest reason, never "outside hours" for a time that does not exist)
  assert.strictEqual(firstAction(engine(LON), 'book', BOOK('2027-03-28T01:30')).result.status, 'NONEXISTENT_TIME');
  // Algiers: the same wall-clock time is a normal time (closed Sunday, outside opening hours)
  assert.strictEqual(firstAction(engine(ALG), 'book', BOOK('2026-10-25T01:30')).result.status, 'CLOSED_DAY');
  // a normal time goes on to the calendar lock (an http request)
  assert.strictEqual(firstAction(E, 'book', BOOK('2027-03-28T10:00')).type, 'http');
});

test('E5 fail closed: without Luxon, with an invalid zone or with another zone than CFG.TIMEZONE, nothing is booked, changed or cancelled', () => {
  for (const z of [createZone(LON, null), createZone('Europe/Nowhere', DateTime), createZone(ALG, DateTime), undefined]) {
    const E = createEngine(Object.assign({}, CFG, { TIMEZONE: LON }), C, z);
    assert.strictEqual(E.zoneOk, false);
    for (const [op, ctx] of [['book', BOOK('2026-11-24T10:00')], ['cancel', { appointment_date: '2026-11-24', appointment_time: '10:00', phone_number: '447700900123' }],
      ['reschedule', { old_appointment_date: '2026-11-24', old_appointment_time: '10:00', new_appointment_date: '2026-11-25', new_appointment_time: '10:00', phone_number: '447700900123' }]]) {
      const a = firstAction(E, op, ctx);
      assert.strictEqual(a.type, 'done', op + ': no calendar request');
      assert.strictEqual(a.result.status, 'ERROR', op); assert.ok(/time zone is not available.*NOTHING was/.test(a.result.message), a.result.message);
    }
    // a confirmed change (execute call) is refused as invalid - nothing is applied
    const x = firstAction(E, 'cancel', { confirm_id: 'cfabc', confirm_message: 'yes', phone_number: '447700900123' });
    assert.strictEqual(x.result.status, 'CONFIRMATION_INVALID'); assert.strictEqual(x.result.reason, 'no_time_zone');
    // the chat queue does not need the zone and keeps working (the customer still gets a reply)
    assert.strictEqual(firstAction(E, 'chatAcquire', { chatId: 'wa:447700900123', msgId: 'm1', msgTs: 1 }).type, 'http');
    assert.throws(() => E._t.lp(NOW), /time zone .* is not available/);
  }
  assert.strictEqual(engine(LON).zoneOk, true);
});

// ================================================================= T: confirmation texts
const REC = (act, os, ns, extra) => Object.assign({ act, id: 'cf1', ev: 'e1', os: Z(os), oe: Z(os) + 1800000, ns: ns ? Z(ns) : null, ne: ns ? Z(ns) + 1800000 : null, sum: 'Anna - Manicure' }, extra || {});
test('T1 English uses the 12-hour clock (3pm, 3:30pm, 12pm, 12am); French, Spanish and Arabic keep 24 hours', () => {
  const w = (iso, l) => C.when(Z(iso), l, ZL);
  assert.strictEqual(w('2026-11-24T10:00:00Z', 'en'), 'Tuesday 24 November at 10am');
  assert.strictEqual(w('2026-11-24T15:00:00Z', 'en'), 'Tuesday 24 November at 3pm');
  assert.strictEqual(w('2026-11-24T15:30:00Z', 'en'), 'Tuesday 24 November at 3:30pm');
  assert.strictEqual(w('2026-11-24T09:05:00Z', 'en'), 'Tuesday 24 November at 9:05am');
  assert.strictEqual(w('2026-11-24T12:00:00Z', 'en'), 'Tuesday 24 November at 12pm');
  assert.strictEqual(w('2026-11-24T12:30:00Z', 'en'), 'Tuesday 24 November at 12:30pm');
  assert.strictEqual(w('2026-11-24T00:00:00Z', 'en'), 'Tuesday 24 November at 12am');
  assert.strictEqual(w('2026-11-24T23:59:00Z', 'en'), 'Tuesday 24 November at 11:59pm');
  assert.strictEqual(w('2026-11-24T15:30:00Z', 'fr'), 'mardi 24 novembre à 15:30');
  assert.strictEqual(w('2026-11-24T15:30:00Z', 'es'), 'martes 24 de noviembre a las 15:30');
  assert.strictEqual(w('2026-11-24T15:30:00Z', 'ar'), 'الثلاثاء 24 نوفمبر الساعة 15:30');
  assert.strictEqual(w('2026-11-24T09:05:00Z', 'fr'), 'mardi 24 novembre à 09:05');
  assert.strictEqual(w('2026-11-24T15:30:00Z', 'de'), 'Tuesday 24 November at 3:30pm', 'unknown language: English');
  // summer time: the same UTC hour is an hour later on the London clock
  assert.strictEqual(w('2026-10-06T14:00:00Z', 'en'), 'Tuesday 6 October at 3pm');
  assert.strictEqual(w('2026-10-06T14:00:00Z', 'fr'), 'mardi 6 octobre à 15:00');
  // Algiers (default configuration)
  assert.strictEqual(C.when(Z('2026-11-24T14:00:00Z'), 'en', ZA), 'Tuesday 24 November at 3pm');
  assert.strictEqual(C.when(Z('2026-11-24T14:00:00Z'), 'es', ZA), 'martes 24 de noviembre a las 15:00');
});

test('T2 moves across the clock changes: GMT -> BST and BST -> GMT read back the right local times in all four languages', () => {
  // Friday 26 March 2027 10:00 GMT -> Tuesday 30 March 2027 10:00 BST
  const up = REC('reschedule', '2027-03-26T10:00:00Z', '2027-03-30T09:00:00Z');
  assert.strictEqual(C.ask(up, 'en', ZL), 'Just to confirm: do you want to move your appointment “Anna - Manicure” from Friday 26 March at 10am to Tuesday 30 March at 10am? Please reply Yes or No.');
  assert.strictEqual(C.ask(up, 'fr', ZL), 'Pour confirmer : voulez-vous déplacer votre rendez-vous “Anna - Manicure” du vendredi 26 mars à 10:00 au mardi 30 mars à 10:00 ? Répondez Oui ou Non.');
  assert.ok(C.ask(up, 'es', ZL).indexOf('del viernes 26 de marzo a las 10:00 al martes 30 de marzo a las 10:00') >= 0, C.ask(up, 'es', ZL));
  assert.ok(C.ask(up, 'ar', ZL).indexOf('من الجمعة 26 مارس الساعة 10:00 إلى الثلاثاء 30 مارس الساعة 10:00') >= 0, C.ask(up, 'ar', ZL));
  // Friday 23 October 2026 15:00 BST -> Tuesday 27 October 2026 15:00 GMT
  const down = REC('reschedule', '2026-10-23T14:00:00Z', '2026-10-27T15:00:00Z');
  assert.strictEqual(C.done(down, 'en', ZL), 'Done: your appointment “Anna - Manicure” is now on Tuesday 27 October at 3pm (instead of Friday 23 October at 3pm). See you then!');
  assert.strictEqual(C.already(down, 'en', ZL), 'That is already done: your appointment “Anna - Manicure” is on Tuesday 27 October at 3pm (moved from Friday 23 October at 3pm). Nothing else was changed.');
  assert.ok(C.done(down, 'fr', ZL).indexOf('le mardi 27 octobre à 15:00 (au lieu du vendredi 23 octobre à 15:00)') >= 0, C.done(down, 'fr', ZL));
  // cancellation on the 25-hour Sunday, late evening (still Sunday on the London clock)
  const late = REC('cancel', '2026-10-25T23:30:00Z');
  assert.strictEqual(C.ask(late, 'en', ZL), 'Just to confirm: do you want to cancel your appointment “Anna - Manicure” on Sunday 25 October at 11:30pm? Please reply Yes or No.');
  assert.strictEqual(C.ask(late, 'en', ZA), 'Just to confirm: do you want to cancel your appointment “Anna - Manicure” on Monday 26 October at 12:30am? Please reply Yes or No.');
  // a service change: the end time follows the same clock
  const change = REC('reschedule', '2026-11-24T10:00:00Z', '2026-11-24T10:00:00Z', { ne: Z('2026-11-24T14:00:00Z'), nm: 240, nl: { en: 'Balayage + Women\'s haircut & styling', fr: 'Balayage + Coupe femme & coiffage', es: 'Balayage + Corte', ar: 'بالياج' }, svc: 'Blow-dry & styling' });
  assert.strictEqual(C.ask(change, 'en', ZL), 'Just to confirm: do you want to change your appointment “Blow-dry & styling” on Tuesday 24 November at 10am to: Balayage + Women\'s haircut & styling - 240 minutes in total, on Tuesday 24 November at 10am (until 2pm)? Please reply Yes or No.');
  assert.ok(/le mardi 24 novembre à 10:00 \(jusqu'à 14:00\)/.test(C.ask(change, 'fr', ZL)), C.ask(change, 'fr', ZL));
});

test('T3 the texts fail closed without the salon zone (no date is ever written from a guessed clock)', () => {
  const rec = REC('cancel', '2026-11-24T10:00:00Z');
  for (const z of [undefined, null, 60, createZone(LON, null), { ok: true }]) {
    assert.throws(() => C.ask(rec, 'en', z), /time zone is not available/, String(z));
    assert.throws(() => C.when(rec.os, 'fr', z), /time zone is not available/, String(z));
  }
});

test('T4 the results the AI sees stay in unambiguous 24-hour ISO-like form ("2026-11-24 15:00")', () => {
  assert.strictEqual(EL.fmtLocal(Z('2026-11-24T15:00:00Z')), '2026-11-24 15:00');
  assert.strictEqual(EL.fmtLocal(Z('2026-10-06T14:00:00Z')), '2026-10-06 15:00');
});

// The conversions must not depend on the computer's / n8n instance's own time zone.
test('T5 a different system time zone (TZ) changes nothing', () => {
  const script = "const { DateTime } = require('luxon'); const { createZone } = require(" + JSON.stringify(path.join(H.ROOT, 'engine', 'zone.js')) + ");" +
    "const { createConfirm } = require(" + JSON.stringify(path.join(H.ROOT, 'engine', 'confirm.js')) + "); const Z = createZone('Europe/London', DateTime); const C = createConfirm();" +
    "const out = [Z.toMs(2026,11,24,10,0).ms, Z.toMs(2026,10,6,10,0).ms, Z.toMs(2027,3,28,1,30).error, Z.toMs(2026,10,25,1,30).error, Z.nextDayStart(2026,10,25) - Z.dayStart(2026,10,25), Z.offStr(Date.UTC(2027,0,1)), C.when(Date.UTC(2026,9,6,14), 'en', Z), new Date().getTimezoneOffset() !== 0 || process.env.TZ];" +
    "console.log(JSON.stringify(out));";
  const runIn = (tz) => { const r = spawnSync(process.execPath, ['-e', script], { cwd: __dirname, encoding: 'utf8', env: Object.assign({}, process.env, { TZ: tz }) }); assert.strictEqual(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const a = runIn('Pacific/Auckland'), b = runIn('America/New_York'), c = runIn('UTC');
  assert.deepStrictEqual(a.slice(0, 7), c.slice(0, 7)); assert.deepStrictEqual(b.slice(0, 7), c.slice(0, 7));
  assert.deepStrictEqual(c.slice(0, 7), [Z('2026-11-24T10:00:00Z'), Z('2026-10-06T09:00:00Z'), 'nonexistent', 'ambiguous', 25 * 3600000, '+00:00', 'Tuesday 6 October at 3pm']);
  assert.ok(a[7] === true && b[7] === true, 'the child processes really ran in another system time zone');
});

// ================================================================= B: builds
const PROFILE_ENV = (p) => { const e = Object.assign({}, process.env); delete e.LUMIERE_PROFILE; if (p) e.LUMIERE_PROFILE = p; return e; };
const BUILDERS = ['tools/build-workflows.js', 'tools/build-messenger.js', 'tools/build-instagram.js', 'website-demo/build-web-demo.js'];
test('B1 both configurations build and are up to date on their own (default and France, --check)', () => {
  for (const p of ['', 'fr']) {
    for (const b of BUILDERS) {
      const r = spawnSync(process.execPath, [path.join(H.ROOT, b), '--check'], { cwd: H.ROOT, encoding: 'utf8', env: PROFILE_ENV(p) });
      assert.strictEqual(r.status, 0, (p || 'default') + ' ' + b + ':\n' + r.stdout + r.stderr);
      if (p) assert.ok(/\[profile fr\]|up to date/.test(r.stdout), r.stdout);
    }
  }
});

const FR_DIR = path.join(H.ROOT, 'profiles', 'fr');
const PAR = 'Europe/Paris';
const builtFiles = () => Object.values(WB.OUTPUT_FILES).concat(['Lumiere Messenger AI Agent.json', 'Lumiere Instagram AI Agent.json'])
  .concat(fs.readdirSync(path.join(FR_DIR, 'website-demo')).map((f) => path.join('website-demo', f)));
test('B2 the France configuration is isolated: its own files under profiles/fr/, identical to the default except the zone name and the phone country code', () => {
  const files = builtFiles();
  assert.strictEqual(files.length, 15);
  for (const f of files) {
    const fr = fs.readFileSync(path.join(FR_DIR, f), 'utf8'), dz = fs.readFileSync(path.join(H.ROOT, f), 'utf8');
    assert.ok(fr.indexOf('Africa/Algiers') < 0, 'France ' + f + ' mentions Algiers');
    assert.ok(dz.indexOf(PAR) < 0, 'default ' + f + ' mentions Paris');
    // the country code also appears JSON-escaped inside the Code nodes' CFG literal
    assert.strictEqual(fr.split(PAR).join('Africa/Algiers').replace(/(PHONE_COUNTRY_CODE\\*": \\*")33(\\*")/g, '$1213$2'), dz, f + ' differs from the default in more than the zone and the country code');
  }
  // the France build writes only inside profiles/fr/ and never the website pages
  const r = spawnSync(process.execPath, ['-e', "const W=require('./tools/build-workflows.js'),D=require('./website-demo/build-web-demo.js');console.log(JSON.stringify([W.OUT_ROOT,D.OUT_DIR,D.SITE_DIR,D.PROFILED,W.CFG.TIMEZONE]))"], { cwd: H.ROOT, encoding: 'utf8', env: PROFILE_ENV('fr') });
  const [out, demo, site, profiled, tz] = JSON.parse(r.stdout);
  assert.strictEqual(path.resolve(out), path.resolve(FR_DIR)); assert.strictEqual(path.resolve(demo), path.resolve(FR_DIR, 'website-demo'));
  assert.strictEqual(path.resolve(site), path.resolve(H.ROOT, 'website-demo')); assert.strictEqual(profiled, true); assert.strictEqual(tz, PAR);
  assert.strictEqual(path.resolve(WB.OUT_ROOT), path.resolve(H.ROOT), 'the default configuration builds into the project folder');
  // an unknown profile, or a profile setting that does not exist, is refused
  const bad = spawnSync(process.execPath, ['-e', "require('./lumiere.config.js')"], { cwd: H.ROOT, encoding: 'utf8', env: PROFILE_ENV('nowhere') });
  assert.notStrictEqual(bad.status, 0); assert.ok(/unknown LUMIERE_PROFILE "nowhere"/.test(bad.stderr), bad.stderr);
  const inj = spawnSync(process.execPath, ['-e', "require('./lumiere.config.js')"], { cwd: H.ROOT, encoding: 'utf8', env: PROFILE_ENV('../fr') });
  assert.notStrictEqual(inj.status, 0); assert.ok(/invalid LUMIERE_PROFILE/.test(inj.stderr), inj.stderr);
});

test('B3 the build refuses fixed-offset leftovers and engine / confirmation code without the salon zone', () => {
  const wf = JSON.parse(fs.readFileSync(path.join(H.ROOT, WB.FILES.main), 'utf8'));
  WB.assertZoneCode(wf, ALG); // the real file passes
  assert.throws(() => WB.assertZoneCode(wf, LON), /does not use the salon time zone Europe\/London/);
  const mutate = (node, from, to) => { const w = JSON.parse(JSON.stringify(wf)); const n = w.nodes.find((x) => x.name === node); assert.ok(n.parameters.jsCode.indexOf(from) >= 0, 'test setup: ' + from); n.parameters.jsCode = n.parameters.jsCode.split(from).join(to); return w; };
  const cases = [
    ['Engine: Decide', "createEngine(CFG, createConfirm(), createZone(CFG.TIMEZONE, typeof DateTime === 'undefined' ? null : DateTime))", 'createEngine(CFG, createConfirm())', /without the salon time zone/],
    ['Engine: Decide', '"TIMEZONE": "Africa/Algiers",', '"TIMEZONE": "Africa/Algiers",\n  "TZ_OFFSET_MIN": 60,', /fixed-offset time code/],
    ['Engine: Decide', 'function createZone(', 'function createZoneX(', /no time zone helper/],
    ['Confirmation Gate', 'reply = C.already(recent, lang, Z)', 'reply = C.already(recent, lang, 60)', /without the zone helper/],
    ['Confirmation Gate', "const Z = createZone(SALON_TZ, typeof DateTime === 'undefined' ? null : DateTime);", 'const OFF = 60; const Z = OFF;', /fixed-offset|without the salon time zone/],
    ['Confirmation Output', 'const SALON_TZ = "Africa/Algiers";', 'const SALON_TZ = "Europe/Paris";', /do not use the salon time zone/],
  ];
  for (const [node, from, to, re] of cases) assert.throws(() => WB.assertZoneCode(mutate(node, from, to), ALG), re, node + ': ' + to);
  const check = JSON.parse(fs.readFileSync(path.join(H.ROOT, WB.FILES.check), 'utf8'));
  WB.assertZoneCode(check, ALG);
  const comp = (w) => w.nodes.find((n) => n.name === 'Compute Availability');
  const c2 = JSON.parse(JSON.stringify(check)); comp(c2).parameters.jsCode = comp(c2).parameters.jsCode.replace('const dayEnd = E.dayEndOf(d);', 'const dayEnd = dayMs + 86400000;');
  assert.throws(() => WB.assertZoneCode(c2, ALG), /fixed-offset time code/);
  // the configuration no longer has a fixed offset at all
  assert.strictEqual(require(path.join(H.ROOT, 'lumiere.config.js')).TZ_OFFSET_MIN, undefined);
  assert.strictEqual(CFG.TZ_OFFSET_MIN, undefined);
});

test('B4 Check Availability: Validate Input no longer converts the requested time itself (no silent Luxon shift); the engine does', () => {
  for (const dir of [H.ROOT, FR_DIR]) {
    const w = JSON.parse(fs.readFileSync(path.join(dir, WB.FILES.check), 'utf8'));
    const v = w.nodes.find((n) => n.name === 'Validate Input').parameters.jsCode;
    assert.ok(!/startDT|requestedStartMs|toMillis/.test(v), v);
    const c = w.nodes.find((n) => n.name === 'Compute Availability').parameters.jsCode;
    assert.ok(/const rq = v\.hasRequestedTime \? E\.wallMs\(/.test(c) && /E\.clockRule\(rq\.error/.test(c) && /const dayEnd = E\.dayEndOf\(d\);/.test(c) && /const closeMs = E\.closeOfDay\(d\);/.test(c), dir);
  }
  const demo = JSON.parse(fs.readFileSync(path.join(FR_DIR, 'website-demo', 'Lumiere Salon - Website Demo - Check Availability.json'), 'utf8'));
  const dc = demo.nodes.find((n) => n.name === 'Compute Availability').parameters.jsCode;
  assert.ok(/const w = E\.wallMs\(d\.y, d\.mo, d\.d, m \/ 60 \| 0, m % 60\);/.test(dc) && !/dayMs \+ m \* 60000/.test(dc), 'website free slots step by wall-clock time');
});

// ================================================================= A: the default (Algerian) workflows
const A_PHONE = '213555000001';
const appts = (env) => env.cal.events(CFG.CALENDAR_ID).filter((e) => e.status !== 'cancelled' && !/lock/.test(e.id));
test('A1 Algiers bookings keep +01:00 on and around Europe\'s clock changes and in winter (default workflows)', async () => {
  for (const day of ['2026-10-24', '2026-10-26', '2026-11-24', '2027-03-27', '2027-03-29']) {
    const env = H.makeEnv({ seed: 9100 });
    const r = (await H.runAll(env, [() => H.callTool(env, 'book', { start_datetime: day + 'T10:00:00', service_keys: 'mens_cut', summary: 'Sara - Men\'s haircut', notes: '', phone_number: A_PHONE })]))[0];
    assert.ok(/^SUCCESS: Booked .* on [0-9-]+ 10:00-10:30\./.test(r.result), r.result);
    const ev = appts(env)[0];
    assert.strictEqual(ev.start.dateTime, day + 'T10:00:00+01:00'); assert.strictEqual(ev.end.dateTime, day + 'T10:30:00+01:00');
    assert.strictEqual(ev.start.timeZone, ALG);
  }
});

let finished = false;
process.on('exit', () => { if (!finished) { console.log('timezone: STOPPED before every test finished'); process.exitCode = 1; } });
runTests('timezone').then((r) => { finished = true; process.exit(r.fail ? 1 : 0); });
