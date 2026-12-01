// Lumière salon time zone helper: the salon's IANA time zone (e.g. Europe/London,
// Africa/Algiers) through Luxon. SOURCE OF TRUTH. The builders copy createZone()
// verbatim into every Code node that runs the engine or the confirmation texts, so
// it must stay self-contained (no require, no globals besides Date/Math/JSON/String).
//
// DT is Luxon's DateTime class (n8n Code nodes provide it as the global DateTime;
// the tests pass the same library). Every conversion names the salon zone
// explicitly: nothing here depends on the n8n instance's or the computer's own time
// zone. Only Luxon calls that exist since Luxon 1.x are used (fromMillis with a zone,
// isValid, offset, startOf('day'), toMillis and the date/time fields).
//
// Clock changes: Luxon on its own silently moves a time that does not exist (01:30
// on the morning the clocks go forward becomes 02:30) and silently picks one of the
// two instants of a time that happens twice (01:30 on the morning the clocks go
// back). toMs() never does that: it lists every instant whose wall clock shows the
// requested time and accepts the time only when there is exactly one.
function createZone(tz, DT) {
  'use strict';
  const fail = (error) => ({ ok: false, tz: String(tz == null ? '' : tz), error });
  if (!DT || typeof DT.fromMillis !== 'function') return fail('no_datetime');
  // An IANA name only ("Area/City"): never a fixed offset, "local" or the system zone.
  if (typeof tz !== 'string' || !/^[A-Za-z]+(?:\/[A-Za-z0-9_+-]+)+$/.test(tz)) return fail('invalid_zone');
  let probe = null;
  try { probe = DT.fromMillis(0, { zone: tz }); } catch (e) { probe = null; }
  if (!probe || !probe.isValid) return fail('invalid_zone');

  const pad = (n) => String(n).padStart(2, '0');
  const at = (ms) => DT.fromMillis(Number(ms), { zone: tz });
  // Wall-clock fields of an instant in the salon zone (wd: 0 = Sunday ... 6 = Saturday).
  function parts(ms) {
    const d = at(ms);
    if (!Number.isFinite(Number(ms)) || !d.isValid) throw new Error('zone: invalid instant ' + ms);
    return { y: d.year, mo: d.month, d: d.day, h: d.hour, mi: d.minute, s: d.second, wd: d.weekday % 7 };
  }
  // UTC offset at that instant, in minutes (+60 for BST and for Algiers, 0 for GMT).
  const offsetMin = (ms) => at(ms).offset;
  function offStr(ms) {
    const o = offsetMin(ms), a = Math.abs(o);
    return (o < 0 ? '-' : '+') + pad(Math.floor(a / 60)) + ':' + pad(a % 60);
  }
  // Every instant whose wall clock in the salon zone reads y-mo-d h:mi:s, oldest first:
  // none in a spring-forward gap, two in a fall-back overlap, one otherwise. The offsets
  // in force from 36 hours before to 36 hours after are tried, so every offset that can
  // apply to that wall-clock time is covered.
  function instants(y, mo, d, h, mi, s) {
    const H = h || 0, M = mi || 0, S = s || 0;
    const naive = Date.UTC(y, mo - 1, d, H, M, S);
    const out = [];
    for (const k of [-3, -1, 0, 1, 3]) {
      const ms = naive - offsetMin(naive + k * 43200000) * 60000;
      if (out.indexOf(ms) >= 0) continue;
      const p = parts(ms);
      if (p.y === y && p.mo === mo && p.d === d && p.h === H && p.mi === M && p.s === S) out.push(ms);
    }
    return out.sort((a, b) => a - b);
  }
  // Wall clock -> instant. { ms } only when exactly ONE instant has that wall-clock time;
  // otherwise { error: 'nonexistent' } (gap) or { error: 'ambiguous', options } (overlap).
  function toMs(y, mo, d, h, mi, s) {
    const c = instants(y, mo, d, h, mi, s);
    if (c.length === 1) return { ms: c[0] };
    return c.length ? { error: 'ambiguous', options: c } : { error: 'nonexistent' };
  }
  // Local midnight that starts the calendar day y-mo-d. Days are 23, 24 or 25 hours
  // long, so the end of a day is always the start of the next one, never "+ 24 hours".
  function dayStart(y, mo, d) {
    const noon = Date.UTC(y, mo - 1, d, 12);
    const ms = at(noon - offsetMin(noon) * 60000).startOf('day').toMillis();
    const p = parts(ms);
    if (p.y !== y || p.mo !== mo || p.d !== d) throw new Error('zone: cannot find the start of ' + y + '-' + pad(mo) + '-' + pad(d));
    return ms;
  }
  function nextDayStart(y, mo, d) {
    const n = new Date(Date.UTC(y, mo - 1, d + 1));
    return dayStart(n.getUTCFullYear(), n.getUTCMonth() + 1, n.getUTCDate());
  }
  // A configured boundary on a calendar day (opening or closing time, minutes after
  // midnight). If a clock change ever falls on it, the conservative instant is used:
  // the later one for an opening time, the earlier one for a closing time, and the
  // first existing minute after a gap.
  function atMinute(y, mo, d, min, kind) {
    for (let m = min; m < min + 180; m++) {
      const c = instants(y, mo, d, Math.floor(m / 60), m % 60, 0);
      if (c.length) return kind === 'open' ? c[c.length - 1] : c[0];
    }
    throw new Error('zone: no valid time near minute ' + min + ' on ' + y + '-' + pad(mo) + '-' + pad(d));
  }
  return { ok: true, tz, parts, offsetMin, offStr, instants, toMs, dayStart, nextDayStart, atMinute };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { createZone };
