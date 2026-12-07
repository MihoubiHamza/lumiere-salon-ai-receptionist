#!/usr/bin/env node
'use strict';
// Regenerates the concurrency engine nodes and wiring in all six workflow JSON
// files from engine/engine.js + engine/config.js. Idempotent: running it on its
// own output produces byte-identical files (verified by tests/graph.test.js).
//
// Usage: node tools/build-workflows.js [--check]   (--check: fail if files would change)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const CFG = require(path.join(ROOT, 'engine', 'config.js'));
const SALON = require(path.join(ROOT, 'salon-info.js'));
const ENV = require(path.join(ROOT, 'lumiere.config.js'));
const FILES = {
  main: 'Lumiere WhatsApp AI Agent (Cohere Transcribe).json',
  book: 'Book Appointment - Deterministic (Lumiere).json',
  cancel: 'Cancel Appointment - Deterministic (Lumiere).json',
  reschedule: 'Reschedule Appointment - Deterministic (Lumiere).json',
  find: 'Find Customer Appointments - Deterministic (Lumiere).json',
  check: 'Check Availability - Deterministic (Lumiere).json',
};
const ERROR_WORKFLOW_FILE = 'Salon Error Alert (Lumiere).json';

// ------------------------------------------------------------------ salon environment (lumiere.config.js)
// The salon time zone is an IANA name; the engine converts every time through it with
// Luxon (engine/zone.js), daylight saving time included. The old fixed offset is gone:
// a configuration that still sets TZ_OFFSET_MIN is refused, so nothing can fall back to it.
function checkTimezone(tz) {
  if (typeof tz !== 'string' || !/^[A-Za-z]+(?:\/[A-Za-z0-9_+-]+)+$/.test(tz)) throw new Error('build: TIMEZONE must be an IANA time zone name such as Europe/London (got ' + JSON.stringify(tz) + ')');
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }).format(0); } catch (e) { throw new Error('build: unknown TIMEZONE ' + tz); }
  if (ENV.TZ_OFFSET_MIN != null || CFG.TZ_OFFSET_MIN != null) throw new Error('build: TZ_OFFSET_MIN is no longer supported - remove it; the engine uses the IANA TIMEZONE');
}
// Cohere Transcribe needs ONE language per request (no auto-detection).
const VOICE_MODELS = { 'cohere-transcribe-03-2026': ['en', 'fr', 'es', 'ar'], 'cohere-transcribe-arabic-07-2026': ['ar'] };
const LANG_NAMES = { en: 'English', fr: 'French', es: 'Spanish', ar: 'Arabic' };
function checkVoice() {
  const langs = VOICE_MODELS[CFG.VOICE_MODEL];
  if (!langs) throw new Error('build: unsupported VOICE_MODEL ' + CFG.VOICE_MODEL + ' (allowed: ' + Object.keys(VOICE_MODELS).join(', ') + ')');
  if (langs.indexOf(CFG.VOICE_LANGUAGE) < 0) throw new Error('build: VOICE_LANGUAGE ' + CFG.VOICE_LANGUAGE + ' is not supported with ' + CFG.VOICE_MODEL + ' (allowed: ' + langs.join(', ') + ')');
}
checkTimezone(CFG.TIMEZONE);
if (!/^[1-9]\d{0,2}$/.test(String(CFG.PHONE_COUNTRY_CODE))) throw new Error('build: PHONE_COUNTRY_CODE must be a country calling code such as 213 or 33 (digits only)');
checkVoice();
const VOICE_NOTE_TEXT = ' (voice note, auto-transcribed as ' + LANG_NAMES[CFG.VOICE_LANGUAGE] + ' - voice notes are ONLY supported in ' + LANG_NAMES[CFG.VOICE_LANGUAGE] + '. It may contain misheard words: interpret charitably from context. If the transcript is garbled, or the customer writes in another language, do not guess: reply in their language that voice notes can only be understood in ' + LANG_NAMES[CFG.VOICE_LANGUAGE] + ' for now and ask them to type their message)';

const CRED_FOR_TYPE = { googleCalendarOAuth2Api: 'googleCalendar', googleSheetsOAuth2Api: 'googleSheets', whatsAppTriggerApi: 'whatsAppTrigger', whatsAppApi: 'whatsApp', openRouterApi: 'openRouter' };
const SHEET_TAB_FOR_NODE = { 'Log Conversation': 'log', 'Get Clinic Info': 'salonInfo' }; // every other Sheets node uses the handoffs tab
const IANA = /[A-Z][A-Za-z_]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?/.source;
function walkStrings(o, fn) {
  if (Array.isArray(o)) return o.map((v) => walkStrings(v, fn));
  if (o && typeof o === 'object') { for (const k of Object.keys(o)) o[k] = walkStrings(o[k], fn); return o; }
  return typeof o === 'string' ? fn(o) : o;
}
// Points every node of a workflow at the salon's own resources.
function applyEnvironment(wf) {
  for (const n of wf.nodes) {
    for (const type of Object.keys(n.credentials || {})) {
      let key = CRED_FOR_TYPE[type];
      if (type === 'httpHeaderAuth' && n.name === 'Cohere Transcribe') key = 'cohere';
      if (!key) throw new Error('build: ' + wf.name + ' / ' + n.name + ' uses an unmapped credential type ' + type);
      n.credentials[type] = Object.assign({}, ENV.credentials[key]);
    }
    if (n.parameters && n.parameters.documentId) {
      n.parameters.documentId = { __rl: true, value: ENV.google.SHEET_ID, mode: 'id' };
      n.parameters.sheetName = { __rl: true, value: ENV.google.SHEET_TABS[SHEET_TAB_FOR_NODE[n.name] || 'handoffs'], mode: 'name' };
    }
    n.parameters = walkStrings(n.parameters, (s) => {
      for (const k of Object.keys(ENV.env)) s = s.split('CLINIC_' + k).join(ENV.env[k]);
      return s.replace(new RegExp("setZone\\('" + IANA + "'\\)", 'g'), "setZone('" + CFG.TIMEZONE + "')")
        .replace(new RegExp("zone: '" + IANA + "'", 'g'), "zone: '" + CFG.TIMEZONE + "'");
    });
    setTimeZoneFields(n.parameters);
  }
}
// Google Calendar node option "timeZone" (the zone in which the calendar returns times).
function setTimeZoneFields(o) {
  if (Array.isArray(o)) { o.forEach(setTimeZoneFields); return; }
  if (!o || typeof o !== 'object') return;
  for (const k of Object.keys(o)) {
    if (k === 'timeZone' && o[k] && typeof o[k] === 'object' && o[k].__rl && typeof o[k].value === 'string' && new RegExp('^' + IANA + '$').test(o[k].value)) {
      o[k].value = CFG.TIMEZONE;
      if ('cachedResultName' in o[k]) o[k].cachedResultName = CFG.TIMEZONE;
    } else setTimeZoneFields(o[k]);
  }
}

function engineSource() {
  const src = fs.readFileSync(path.join(ROOT, 'engine', 'engine.js'), 'utf8');
  const start = src.indexOf('function createEngine(');
  const end = src.indexOf("\nif (typeof module !== 'undefined'");
  if (start < 0 || end < 0) throw new Error('engine.js layout changed');
  return src.slice(start, end).trimEnd() + '\n';
}
// engine/confirm.js: the confirmation-gate classifier and server texts (same copy-in approach).
function confirmSource() {
  const src = fs.readFileSync(path.join(ROOT, 'engine', 'confirm.js'), 'utf8');
  const start = src.indexOf('function createConfirm(');
  const end = src.indexOf("\nif (typeof module !== 'undefined'");
  if (start < 0 || end < 0) throw new Error('confirm.js layout changed');
  return src.slice(start, end).trimEnd() + '\n';
}
// engine/zone.js: the salon time zone helper (Luxon), copied into every node that runs the
// engine or writes a confirmation text.
function zoneSource() {
  const src = fs.readFileSync(path.join(ROOT, 'engine', 'zone.js'), 'utf8');
  const start = src.indexOf('function createZone(');
  const end = src.indexOf("\nif (typeof module !== 'undefined'");
  if (start < 0 || end < 0) throw new Error('zone.js layout changed');
  return src.slice(start, end).trimEnd() + '\n';
}
// The zone helper as the generated glue creates it: the salon zone and n8n's Luxon DateTime.
const ZONE_OF = (tzExpr) => 'createZone(' + tzExpr + ", typeof DateTime === 'undefined' ? null : DateTime)";
// VOICE_* settings configure the Cohere node, not the engine.
// How far ahead the appointment lookup searches. It must cover every bookable date: with 90 days, a
// booking six months ahead was accepted but then "not found" (live test 2026-12-01).
const FIND_AHEAD_DAYS = 365;
const ENGINE_CFG_KEYS = Object.keys(CFG).filter((k) => typeof CFG[k] !== 'object' && !/^VOICE_/.test(k));
function cfgLiteral() {
  const o = {}; for (const k of ENGINE_CFG_KEYS) o[k] = CFG[k];
  o.SERVICE_CATALOG = CFG.SERVICE_CATALOG; // the only source of appointment lengths
  return 'const CFG = ' + JSON.stringify(o, null, 2) + ';\n';
}
const BANNER = '// GENERATED by tools/build-workflows.js from engine/engine.js - do not edit here.\n';
const withEngine = (glue) => BANNER + cfgLiteral() + engineSource() + confirmSource() + zoneSource() + '\n// ---- n8n glue ----\n' + glue;

function uuid(seed) {
  const h = crypto.createHash('md5').update(seed).digest('hex');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20, 32);
}
const load = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const dump = (o) => JSON.stringify(o, null, 2) + '\n';
const byName = (wf, n) => wf.nodes.find((x) => x.name === n);
function must(wf, n) { const x = byName(wf, n); if (!x) throw new Error(wf.name + ': missing node ' + n); return x; }

function upsert(wf, node) {
  const cur = byName(wf, node.name);
  const full = Object.assign({ id: cur ? cur.id : uuid(wf.name + '/' + node.name) }, node);
  if (cur) wf.nodes[wf.nodes.indexOf(cur)] = full; else wf.nodes.push(full);
  return full;
}
function remove(wf, name) {
  wf.nodes = wf.nodes.filter((n) => n.name !== name);
  delete wf.connections[name];
  for (const src of Object.keys(wf.connections)) {
    for (const type of Object.keys(wf.connections[src])) {
      wf.connections[src][type] = wf.connections[src][type].map((outs) => (outs || []).filter((c) => c.node !== name));
    }
  }
}
function conn(wf, from, outputs) {
  wf.connections[from] = Object.assign({}, wf.connections[from] || {}, {
    main: outputs.map((names) => names.map((n) => ({ node: n, type: 'main', index: 0 }))),
  });
}
function deepReplace(o, from, to) {
  let n = 0;
  const walk = (v) => {
    if (typeof v === 'string') { if (v.indexOf(from) >= 0) { n++; return v.split(from).join(to); } return v; }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') { for (const k of Object.keys(v)) v[k] = walk(v[k]); return v; }
    return v;
  };
  walk(o);
  return n;
}
// n8n resolves $('Node').first() / .last() / .all() WITHOUT an output index through
// the output of that node which leads to the current node. For a node with an
// error output that can be the (empty) error branch - e.g. Chat Lock Acquired ->
// error -> fallback reply -> Chat Lock: Release - and the lookup silently returns
// nothing. Every such lookup is pinned to the main output 0.
function pinOutputs(wf) {
  const errOut = wf.nodes.filter((n) => n.onError === 'continueErrorOutput').map((n) => n.name);
  for (const name of errOut) for (const m of ['first', 'last', 'all']) for (const n of wf.nodes) deepReplace(n.parameters, "$('" + name + "')." + m + '()', "$('" + name + "')." + m + '(0)');
  return wf;
}
function replaceOnce(str, from, to, label) {
  if (str.indexOf(to) >= 0) return str; // already applied
  const i = str.indexOf(from);
  if (i < 0) throw new Error('build: anchor not found for ' + label);
  if (str.indexOf(from, i + 1) >= 0) throw new Error('build: anchor not unique for ' + label);
  return str.slice(0, i) + to + str.slice(i + from.length);
}

// ------------------------------------------------------------------ engine nodes
const GCAL_CRED = { googleCalendarOAuth2Api: CFG.GOOGLE_CALENDAR_CREDENTIAL };
const DECIDE_GLUE = `const engine = createEngine(CFG, createConfirm(), ${ZONE_OF('CFG.TIMEZONE')});
const inp = $input.first().json;
const now = Date.now();
const store = $getWorkflowStaticData('global');
const key = 'eng:' + $execution.id;
let state, resp = null;
if (inp && inp.__engineStart) {
  for (const k of Object.keys(store)) if (k.indexOf('eng:') === 0 && store[k] && store[k].t < now - 3600000) delete store[k];
  state = engine.init(inp.__engineStart.op, inp.__engineStart.ctx, now, $execution.id, Math.random);
} else if (inp && inp.__engine && inp.__engine.state) {
  state = inp.__engine.state;
  resp = inp.__engine.resp || null;
} else {
  throw new Error('Engine: Decide received an unexpected item');
}
const out = engine.step(state, resp, now, Math.random);
if (out.action.type === 'done') delete store[key];
else store[key] = { t: now, step: out.state.step, state: out.state };
const json = { __engine: { state: out.state, action: out.action } };
if (out.action.type === 'done') json.result = out.action.result;
return [{ json }];
`;
// The HTTP node's output replaces the item, so the engine state is recovered
// from two independent channels: per-execution static data (written by Decide)
// and n8n item linking back to the Decide run that issued the request. Either
// alone is sufficient. The run that issued this request is always the NEWEST
// Decide run, so if the channels disagree the higher step is the correct one.
const COLLECT_CODE = BANNER + `const raw = $input.item.json || {};
const resp = typeof raw.statusCode === 'number'
  ? { statusCode: raw.statusCode, body: raw.body }
  : { statusCode: 0, error: String((raw.error && (raw.error.message || raw.error)) || 'transport error') };
const saved = $getWorkflowStaticData('global')['eng:' + $execution.id];
let linked = null;
try { linked = $('Engine: Decide').item.json.__engine; } catch (e) { linked = null; }
const a = saved && saved.state ? saved.state : null;
const b = linked && linked.state ? linked.state : null;
const state = a && b ? (b.step > a.step ? b : a) : (a || b);
if (!state) throw new Error('Engine: lost state after Calendar API call');
return { json: { __engine: { state, resp } } };
`;
function cond(id, left, right, type, op) {
  return { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
    conditions: [{ id, leftValue: left, rightValue: right, operator: type === 'boolean' ? { type: 'boolean', operation: 'true', singleValue: true } : { type: 'string', operation: op || 'equals' } }], combinator: 'and' } };
}
function rule(id, left, right, key, type) { return Object.assign(cond(id, left, right, type), { renameOutput: true, outputKey: key }); }

// n8n decides which parameters are "visible" from the RAW value of toggles such
// as sendBody/sendHeaders. If a toggle is an expression, the parameters it
// reveals are treated as hidden and silently not sent. So every toggle here is
// a literal, and requests with and without a body use separate nodes.
function calendarApiNode(name, withBody, pos) {
  const p = {
    method: '={{ $json.__engine.action.req.method }}',
    url: '={{ $json.__engine.action.req.url }}',
    authentication: 'predefinedCredentialType',
    nodeCredentialType: 'googleCalendarOAuth2Api',
    sendHeaders: true, specifyHeaders: 'json',
    jsonHeaders: '={{ JSON.stringify($json.__engine.action.req.headers || {}) }}',
    sendBody: withBody,
  };
  if (withBody) Object.assign(p, { contentType: 'json', specifyBody: 'json', jsonBody: '={{ JSON.stringify($json.__engine.action.req.body) }}' });
  p.options = { timeout: CFG.HTTP_TIMEOUT_MS, response: { response: { fullResponse: true, neverError: true } } };
  return { parameters: p, name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: pos, credentials: GCAL_CRED, onError: 'continueRegularOutput' };
}
function engineNodes(wfName, at, doneLabel) {
  const [x, y] = at;
  return [
    { parameters: { jsCode: withEngine(DECIDE_GLUE) }, name: 'Engine: Decide', type: 'n8n-nodes-base.code', typeVersion: 2, position: [x, y] },
    { parameters: { rules: { values: [
        rule('eng-http-body', "={{ $json.__engine.action.type === 'http' && !!$json.__engine.action.req.body }}", '', 'http + body', 'boolean'),
        rule('eng-http', '={{ $json.__engine.action.type }}', 'http', 'http'),
        rule('eng-sleep', '={{ $json.__engine.action.type }}', 'sleep', 'sleep'),
        rule('eng-done', '={{ $json.__engine.action.type }}', 'done', doneLabel || 'done'),
      ] }, options: {} }, name: 'Engine: Route', type: 'n8n-nodes-base.switch', typeVersion: 3.2, position: [x + 220, y] },
    calendarApiNode('Engine: Calendar API (write)', true, [x + 440, y - 240]),
    calendarApiNode('Engine: Calendar API', false, [x + 440, y - 100]),
    { parameters: { mode: 'runOnceForEachItem', jsCode: COLLECT_CODE }, name: 'Engine: Collect', type: 'n8n-nodes-base.code', typeVersion: 2, position: [x + 660, y - 160] },
    { parameters: { resume: 'timeInterval', amount: '={{ Math.max(0.15, $json.__engine.action.ms / 1000) }}', unit: 'seconds' },
      name: 'Engine: Sleep', type: 'n8n-nodes-base.wait', typeVersion: 1.1, position: [x + 440, y + 120], webhookId: uuid(wfName + '/Engine: Sleep/webhook') },
  ];
}
// failTarget: where a crash of an engine Code node goes (e.g. the n8n task
// runner disconnecting mid-execution). Without it the execution just dies.
function wireEngine(wf, doneTargets, failTarget) {
  for (const n of ['Engine: Decide', 'Engine: Collect']) must(wf, n).onError = 'continueErrorOutput';
  conn(wf, 'Engine: Decide', [['Engine: Route'], [failTarget]]);
  conn(wf, 'Engine: Route', [['Engine: Calendar API (write)'], ['Engine: Calendar API'], ['Engine: Sleep'], doneTargets]);
  conn(wf, 'Engine: Calendar API (write)', [['Engine: Collect']]);
  conn(wf, 'Engine: Calendar API', [['Engine: Collect']]);
  conn(wf, 'Engine: Collect', [['Engine: Decide'], [failTarget]]);
  conn(wf, 'Engine: Sleep', [['Engine: Decide']]);
}

// ------------------------------------------------------------------ calendar tool sub-workflows
const FORMAT_RESULT = BANNER + `const r = $input.first().json.result;
if (!r || !r.message) return [{ json: { result: 'ERROR: internal engine error - nothing was changed. Never tell the customer it succeeded; apologize and call Escalate_to_Staff.' } }];
return [{ json: { result: r.message } }];
`;
// A Set node (not Code) so it still answers when the Code task runner is down.
const TOOL_FAILED = 'Engine Failed - Result';
const TOOL_FAILED_MSG = 'ERROR_NEEDS_STAFF: The appointment system failed in the middle of this request, so it is NOT known whether anything was changed. Do NOT tell the customer it succeeded or failed. Apologize, tell them a team member will confirm, and call Escalate_to_Staff mentioning this.';
function buildToolWorkflow(wf, op, extraInputs) {
  const trig = must(wf, 'Execute Workflow Trigger');
  const names = trig.parameters.workflowInputs.values.map((v) => v.name);
  for (const n of extraInputs || []) if (names.indexOf(n) < 0) trig.parameters.workflowInputs.values.push({ name: n });
  for (const n of wf.nodes.map((x) => x.name)) if (n !== 'Execute Workflow Trigger') remove(wf, n);
  wf.connections = {};
  const [tx, ty] = trig.position;
  upsert(wf, { parameters: { jsCode: BANNER + `const t = $('Execute Workflow Trigger').first().json;\nreturn [{ json: { __engineStart: { op: '${op}', ctx: Object.assign({}, t) } } }];\n` },
    name: 'Engine: Start', type: 'n8n-nodes-base.code', typeVersion: 2, position: [tx + 220, ty] });
  for (const n of engineNodes(wf.name, [tx + 440, ty])) upsert(wf, n);
  upsert(wf, { parameters: { jsCode: FORMAT_RESULT }, name: 'Format Result', type: 'n8n-nodes-base.code', typeVersion: 2, position: [tx + 1100, ty + 240] });
  upsert(wf, { parameters: { assignments: { assignments: [{ id: 'engine-failed-result', name: 'result', value: TOOL_FAILED_MSG, type: 'string' }] }, options: {} },
    name: TOOL_FAILED, type: 'n8n-nodes-base.set', typeVersion: 3.4, position: [tx + 1100, ty + 460] });
  for (const n of ['Engine: Start', 'Format Result']) must(wf, n).onError = 'continueErrorOutput';
  conn(wf, 'Execute Workflow Trigger', [['Engine: Start']]);
  conn(wf, 'Engine: Start', [['Engine: Decide'], [TOOL_FAILED]]);
  conn(wf, 'Format Result', [[], [TOOL_FAILED]]);
  wireEngine(wf, ['Format Result'], TOOL_FAILED);
  wf.settings = Object.assign({}, wf.settings, { executionTimeout: CFG.TOOL_EXECUTION_TIMEOUT_S });
}

function setCalendar(node) {
  node.parameters.calendar = { __rl: true, value: CFG.CALENDAR_ID, mode: 'list', cachedResultName: CFG.CALENDAR_NAME };
  node.parameters.options = Object.assign({}, node.parameters.options, { singleEvents: true }); // expand recurring events into real instances
  node.credentials = GCAL_CRED;
}

// ------------------------------------------------------------------ read-only sub-workflows
const FIND_GLUE = `const ENG = createEngine(CFG, null, ${ZONE_OF('CFG.TIMEZONE')});
// Every date and time shown comes from the salon time zone: without it nothing is shown (fail closed).
if (!ENG.zoneOk) return [{ json: { status: 'error', matches: [], result: 'ERROR: The salon time zone is not available to the booking system, so no appointment can be shown right now. Never guess a date or time; apologize briefly and call Escalate_to_Staff.' } }];
const E = ENG._t;
const t = $('Execute Workflow Trigger').first().json;
const events = $input.all().map((e) => e.json);
const idn = E.identity(t);
if (idn.error) return [{ json: { status: 'not_found', matches: [], result: idn.error.message } }];
const targetDate = String(t.appointment_date == null ? '' : t.appointment_date).trim();
const matches = [];
for (const ev of events) {
  if (!ev || ev.status === 'cancelled' || !ev.start || !ev.start.dateTime) continue;
  if (!E.phoneMatches(ev, idn)) continue;
  const s = Date.parse(ev.start.dateTime);
  if (targetDate && E.ymd(s) !== targetDate) continue;
  const e = ev.end && ev.end.dateTime ? Date.parse(ev.end.dateTime) : s + CFG.APPT_DEFAULT_MIN * 60000;
  const sl = E.svcLineOf(ev); // the service line the booking system wrote (current services and keys)
  matches.push({ summary: String(ev.summary || '').replace(/^=+/, ''), date: E.ymd(s), time: E.hm(s), until: E.hm(e), services: sl ? sl.line.replace(/^Service: /, '').replace(/ \\| Keys: ([a-z0-9_,]+) \\| Duration: (\\d+) min$/, ' [keys: $1; $2 min]') : '' });
}
matches.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
let result;
if (!matches.length) {
  // Only this customer's own appointments are ever searched: never by a typed number or name.
  result = 'NOT_FOUND: No appointments of this customer found' + (targetDate ? ' on ' + targetDate : ' in the next ${FIND_AHEAD_DAYS} days') + '.' +
    ' If the customer says it was booked from a different phone number, another channel or by someone else, do not search for it and never ask for that number: call Escalate_to_Staff (NEED_STAFF).';
} else {
  result = 'FOUND: ' + matches.map((m, i) => (i + 1) + ') ' + m.summary + ' on ' + m.date + ' at ' + m.time + ' (until ' + m.until + (m.services ? '; services: ' + m.services : '') + ')').join('; ');
}
return [{ json: { status: matches.length ? 'found' : 'not_found', matches, result } }];
`;
const CHECK_GLUE = `const ENG = createEngine(CFG, null, ${ZONE_OF('CFG.TIMEZONE')});
// Day boundaries, closing time and the requested time all come from the salon time zone:
// without it nothing is checked (fail closed).
if (!ENG.zoneOk) return [{ json: { result: 'ERROR: The salon time zone is not available to the booking system, so availability could not be checked. Never offer or confirm a time; apologize briefly and call Escalate_to_Staff.' } }];
const E = ENG._t;
const v = $('Validate Input').first().json;
const trig = $('Execute Workflow Trigger').first().json;
const now = Date.now();
// Changing the customer's OWN appointment (e.g. adding a service): that appointment does not block its
// own new length. It is excluded ONLY if it belongs to the verified caller of this conversation
// (server-set phone_number / customer_key, the same ownership rule as Find) - never anyone else's.
const exT = E.parseHm(String(trig.exclude_appointment_time == null ? '' : trig.exclude_appointment_time).trim());
const idn = exT ? E.identity(trig) : null;
const own = exT && idn && !idn.error ? $input.all().map((e) => e.json).filter((ev) => ev && ev.id && ev.status !== 'cancelled' && ev.start && ev.start.dateTime &&
  E.ymd(Date.parse(ev.start.dateTime)) === v.dateOnly && E.hm(Date.parse(ev.start.dateTime)) === exT.text && E.phoneMatches(ev, idn)).map((ev) => ev.id) : [];
const ownNote = exT ? (own.length ? ' (The customer\\'s own current appointment at ' + exT.text + ' is not counted as busy here.)' : ' (No appointment of this customer at ' + exT.text + ' on ' + v.dateOnly + ' - nothing was left out.)') : '';
// The verified caller's own appointments that day are MARKED (never hidden): a time that is busy because of
// their own booking must not be reported as "taken" (seen live 2026-12-01 after a booking was confirmed).
const idnAny = idn || E.identity(trig);
const mine = idnAny && !idnAny.error ? $input.all().map((e) => e.json).filter((ev) => ev && ev.id && ev.status !== 'cancelled' && E.phoneMatches(ev, idnAny)).map((ev) => ev.id) : [];
const busy = $input.all().map((e) => e.json)
  .filter((ev) => ev && ev.status !== 'cancelled' && ev.start && ev.start.dateTime && own.indexOf(ev.id) < 0)
  .map((ev) => { const s = Date.parse(ev.start.dateTime); const e = ev.end && ev.end.dateTime ? Date.parse(ev.end.dateTime) : s + CFG.APPT_DEFAULT_MIN * 60000; return { s, e, mine: mine.indexOf(ev.id) >= 0 }; })
  .sort((a, b) => a.s - b.s);
// Other customers' names/services are deliberately never returned (privacy).
const periods = busy.map((b) => E.hm(b.s) + '-' + E.hm(b.e)).join(', ');
const d = E.parseYmd(v.dateOnly);
// The local calendar day [midnight, next midnight): 23, 24 or 25 hours long.
const dayMs = E.dayStartOf(d);
const dayEnd = E.dayEndOf(d);
const toMin = (t) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]);
// The requested wall-clock time on that day: exactly one instant, or a clock-change refusal.
const rq = v.hasRequestedTime ? E.wallMs(d.y, d.mo, d.d, toMin(v.requestedTime) / 60 | 0, toMin(v.requestedTime) % 60) : null;
// Length of the requested service(s): computed ONLY by the engine from the service catalogue
// (service_keys) - never a duration or an end time from the AI. Unknown / ambiguous services are refused.
const svIn = v.serviceKeys == null ? '' : v.serviceKeys;
const sv = (Array.isArray(svIn) ? svIn.length : String(svIn).trim()) ? E.resolveServices(svIn) : null;
const dur = sv && !sv.error ? sv.minutes : 0;
const closeMs = E.closeOfDay(d);
const endNote = dur
  ? ' ' + sv.text + ' Every appointment must end by ' + CFG.WORK_END + ' (for this ' + dur + '-minute appointment the latest start is ' + E.hm(closeMs - dur * 60000) + ').'
  : ' Every appointment must end by ' + CFG.WORK_END + '. To check a specific time, call again with requested_time AND service_keys (the system then checks the whole length of the chosen services).';
// All-day events not marked Free (e.g. 'Salon closed') close the day. Titles are never returned.
const blocked = $input.all().map((e) => E.allDayBlock(e.json)).filter((b) => b && b.s < dayEnd && b.e > dayMs);
let result;
if (sv && sv.error) {
  result = sv.error.message;
} else if (E.lp(dayMs).wd === CFG.CLOSED_WEEKDAY) {
  result = 'CLOSED_DAY: ' + v.dateOnly + ' falls on the salon\\'s weekly closing day. Tell the customer the salon is closed that day and ask them for a different day - never offer or confirm a time on this date.';
} else if (blocked.length) {
  result = 'CLOSED_DAY: ' + v.dateOnly + ' is marked as unavailable on the salon calendar (for example a holiday or the salon is closed). Tell the customer this day is not available and ask them for a different day - never offer or confirm a time on this date.';
} else if (dayEnd <= now) {
  result = 'PAST_DATE: ' + v.dateOnly + ' is already in the past. Ask the customer for a future date.';
} else if (v.hasRequestedTime && (toMin(v.requestedTime) < toMin(CFG.WORK_START) || toMin(v.requestedTime) >= toMin(CFG.WORK_END))) {
  result = 'OUTSIDE_HOURS: ' + v.requestedTime + ' on ' + v.dateOnly + ' is outside salon opening hours (' + CFG.WORK_START + '-' + CFG.WORK_END + '). Tell the customer plainly and ask for a time within opening hours - never offer or confirm this time.';
} else if (v.hasRequestedTime && !dur) {
  result = 'SERVICE_REQUIRED: To check a specific time the system needs the service(s), because their total length decides whether the time is free. Nothing was checked. Ask the customer which service(s) they want (or use the ones already chosen), then call Check_Availability again with service_keys.';
} else if (v.hasRequestedTime && rq.error) {
  result = E.clockRule(rq.error, v.dateOnly, v.requestedTime, 'checked').message + ' Never offer or confirm this time.';
} else if (v.hasRequestedTime) {
  const reqStart = rq.ms, reqEnd = reqStart + dur * 60000;
  const m = toMin(v.requestedTime);
  if (reqEnd > closeMs) {
    result = 'OUTSIDE_HOURS: a ' + dur + '-minute appointment (' + sv.label + ') starting at ' + v.requestedTime + ' on ' + v.dateOnly + ' would end at ' + E.hm(reqEnd) + ', after the salon closes (' + CFG.WORK_END + '). The latest start for these services is ' + E.hm(closeMs - dur * 60000) + '. Tell the customer plainly and offer an earlier time - never offer or confirm this time.';
  } else if (reqStart <= now) {
    result = 'PAST_TIME: ' + v.requestedTime + ' on ' + v.dateOnly + ' has already passed. Ask the customer for a later time - never offer or confirm this time.';
  } else {
    const c = busy.find((b) => b.s < reqEnd && b.e > reqStart);
    // Same start and same length as their own appointment = the booking they already have; any other overlap
    // with their own appointment keeps the normal BUSY verdict, with a note (another service or length is NOT booked).
    if (c && c.mine && c.s === reqStart && c.e === reqEnd) result = 'BUSY: ' + v.requestedTime + '-' + E.hm(reqEnd) + ' on ' + v.dateOnly + ' already holds THIS customer\\'s own appointment ' + E.hm(c.s) + '-' + E.hm(c.e) + ' (ALREADY_BOOKED). If they are confirming or repeating the booking already made, tell them it IS booked - never say the time was taken. Only if they want ANOTHER appointment at this time, ask for a different time.';
    else if (c) result = 'BUSY: ' + v.requestedTime + '-' + E.hm(reqEnd) + ' on ' + v.dateOnly + ' is not free for the whole ' + dur + '-minute appointment (' + sv.label + '; another appointment ' + E.hm(c.s) + '-' + E.hm(c.e) + '). Do not offer or confirm this time to the customer - tell them plainly it is taken and ask for a different time.' + (c.mine ? ' (That busy period ' + E.hm(c.s) + '-' + E.hm(c.e) + ' is THIS customer\\'s own appointment - never say another customer took it. To change its time or services, use Reschedule_Appointment; this new length is NOT booked.)' : '') + (busy.length > 1 ? ' Other busy periods that day: ' + periods + '.' : '');
    else result = 'FREE: ' + v.requestedTime + '-' + E.hm(reqEnd) + ' on ' + v.dateOnly + ' is available for the whole ' + dur + '-minute appointment - no conflicting appointment. You may offer/confirm this time. ' + sv.text + (busy.length ? ' (Other busy periods that day, not affecting this time: ' + periods + '.)' : '');
  }
} else {
  const today = dayMs <= now ? ' Times earlier than ' + E.hm(now) + ' today have already passed.' : '';
  if (!busy.length) result = 'EMPTY_DAY: ' + v.dateOnly + ' has zero booked appointments. The entire opening day (' + CFG.WORK_START + '-' + CFG.WORK_END + ') is free - tell the customer the day is wide open and ask what time suits them.' + endNote + today;
  else result = 'HAS_EVENTS: ' + v.dateOnly + ' has these busy periods: ' + periods + '. Every other time within opening hours (' + CFG.WORK_START + '-' + CFG.WORK_END + ') on this day is free. Only treat a time as unavailable if the service would overlap one of these exact busy periods - never assume the whole day is full just because it has some appointments.' + endNote + today;
}
if (ownNote && !/^(SERVICE_|TOO_LONG|CLOSED_DAY|PAST_DATE)/.test(result)) result += ownNote;
return [{ json: { result } }];
`;

// ------------------------------------------------------------------ main workflow
const ACQUIRE_CODE = BANNER + `const d = $('Dedup & Filter Prep').first().json;
// The chat lock is keyed by the channel-aware customer key (wa: / fb: / ig:), never by bare digits.
return [{ json: { __engineStart: { op: 'chatAcquire', ctx: { chatId: d.customerKey || d.chatId, msgId: d.messageId, msgTs: d.msgTs || 0, token: 'e' + $execution.id } } } }];
`;
// Release under the token the lock was actually taken with. After n8n's
// "Retry" the execution id changes but the acquire state (and its token) is
// carried over, so 'e' + $execution.id alone would leave the lock held.
const RELEASE_CODE = BANNER + `const d = $('Dedup & Filter Prep').first().json;
let wasHolder = false, token = '';
try { const a = $('Chat Lock Acquired').first(); wasHolder = !!(a && a.json && a.json.acquired === true); token = (a && a.json && a.json.token) || ''; } catch (e) { wasHolder = false; }
if (!token) { try { const s = $('Engine: Decide').first().json.__engine.state; if (s.op === 'chatAcquire') token = s.token || ''; } catch (e) { token = ''; } }
// Confirmation gate bookkeeping for this message: drop/used pending request, system note, language.
let g = {};
try { if ($('Confirmation Output').isExecuted) g = $('Confirmation Output').first().json; else if ($('Confirmation Gate').isExecuted) g = $('Confirmation Gate').first().json; } catch (e) { g = {}; }
// la: structured record of a change the server completed in THIS execution (Confirmation Output, SUCCESS only).
return [{ json: { __engineStart: { op: 'chatRelease', ctx: { chatId: d.customerKey || d.chatId, msgId: d.messageId, msgTs: d.msgTs || 0, token: token || 'e' + $execution.id, wasHolder,
  pcClear: g.pcClear || '', note: g.note || '', lang: g.detectedLang || '', la: g.la || null } } } }];
`;
const ACQUIRED_CODE = BANNER + `const j = $input.first().json;
const r = j.result || {};
const token = (j.__engine && j.__engine.state && j.__engine.state.token) || '';
// pending / notes / lang come from this customer's lock object (confirmation gate);
// lastTs = timestamp of the customer's previous processed message (0 = first contact).
return [{ json: { acquired: true, token, outOfOrder: !!r.outOfOrder, recoveredStaleLock: !!r.recoveredStaleLock, pending: r.pending || null, notes: r.notes || [], lang: r.lang || '', lastTs: r.lastTs || 0, lastAction: r.lastAction || null } }];
`;

// ------------------------------------------------------------------ confirmation gate (main workflows)
// Cancel / Reschedule only PROPOSE (engine). The customer's NEXT message decides,
// server-side, before the AI sees it: a clear yes runs the tool workflow in
// EXECUTE mode (which re-checks everything itself), a no / unclear answer is
// answered by the server, anything else drops the pending request.
const TOOL_KEYS = ['book', 'cancel', 'reschedule', 'find', 'check'];
// Channel-aware customer key (engine/engine.js customerOf): always set by the server from the
// verified sender (Dedup & Filter Prep), never by the AI. Legacy callers (website demo) send none.
const CUSTOMER_KEY_EXPR = "={{ $('Dedup & Filter Prep').first().json.customerKey || '' }}";
const KEY_TOOLS = ['Book_Appointment', 'Find_Patient_Appointments', 'Cancel_Appointment', 'Reschedule_Appointment', 'Check_Availability'];
// Check_Availability knows the verified caller only to leave out the caller's OWN appointment that is being changed.
const CHECK_PHONE_EXPR = "={{ $('Dedup & Filter Prep').first().json.chatId.replace(/\\D/g, '') }}";
const EXCLUDE_OWN_EXPR = "={{ $fromAI('exclude_appointment_time', 'Only when checking a change of the customer\\'s OWN existing appointment on this same date (e.g. adding a service): its CURRENT start time, 24-hour HH:mm, so that appointment does not count as busy. Leave empty otherwise.', 'string', '') }}";
const CHECK_OWN_TEXT = ' When the customer changes the services or time of their OWN existing appointment on the same date, pass exclude_appointment_time = its current start time, so their own appointment is not counted as busy (only this customer\'s own appointment can be left out).';
const CONFIRM_INPUTS = ['confirm_id', 'confirm_message', 'confirm_msg_id', 'confirm_event_id', 'confirm_new_start', 'confirm_via', 'chat_msg_id'];
const CBANNER = '// GENERATED by tools/build-workflows.js from engine/confirm.js - do not edit here.\n';
const GATE_CODE = () => CBANNER + confirmSource() + zoneSource() + `
const C = createConfirm();
const SALON_TZ = ${JSON.stringify(CFG.TIMEZONE)}; // the salon time zone (the website demo reads it from DEMO CONFIG)
const Z = ${ZONE_OF('SALON_TZ')};
const d = $('Dedup & Filter Prep').first().json;
const lk = $('Chat Lock Acquired').first().json;
const userText = String($json.userText == null ? '' : $json.userText);
const now = Date.now();
const p = lk.pending && lk.pending.id ? lk.pending : null;
const detected = C.detectLang(userText);
const msgLang = { english: 'en', french: 'fr', spanish: 'es', arabic: 'ar' }[d.msgLang] || '';
const lang = detected || msgLang || lk.lang || d.lang || 'en';
const T = C.texts(lang);
// Did this message arrive as a voice note (transcribed)? Only typed messages can confirm.
let viaVoice = false;
try { viaVoice = $('Merge Voice Text').isExecuted === true; } catch (e) { viaVoice = false; } // the website has no voice path
let route = 'ai', reply = '', pcClear = '', note = '', aiNote = '', exec = null, ui = null;
// The last change the SERVER completed for this customer (structured record in this customer's own
// lock object, written only on a SUCCESS result, see engine CR.getR), while the AI is still told about it.
const la = lk.lastAction;
const recent = la && la.res === 'SUCCESS' && (la.act === 'cancel' || la.act === 'reschedule') && la.id && la.ev && Number.isFinite(la.at) && now - la.at >= 0 && now - la.at < ${CFG.CONFIRM_DONE_MS} ? la : null;
if (!p && recent && C.classify(userText) === 'yes') {
  // A duplicate or late "yes" for a change that is already done: answered by the server from the
  // record. Nothing is executed (no pending request exists; the used id can never run again).
  route = 'reply'; reply = C.already(recent, lang, Z); ui = { type: 'done', act: recent.act };
} else if (p) {
  const verdict = C.classify(userText); // the customer's own words, never the AI
  const what = (p.act === 'cancel' ? 'cancelling' : C.isChange(p) ? 'changing the services of' : 'moving') + ' "' + (p.sum || 'the appointment') + '"';
  if (!(now < p.exp)) {
    pcClear = p.id;
    if (verdict === 'yes') { route = 'reply'; reply = T.expired(p.act); ui = { type: 'expired', act: p.act }; note = 'the request to confirm ' + what + ' had expired - nothing changed'; }
    else aiNote = 'An earlier request to confirm ' + what + ' expired, so NOTHING was changed.';
  } else if (verdict === 'yes' && viaVoice) {
    // A transcription is not the customer's own typed words: it never authorizes a change.
    route = 'reply'; reply = T.voiceOnly + '\\n' + C.ask(p, lang, Z); ui = { type: 'ask', act: p.act, ck: C.chipKey(p) };
    note = 'a voice message said yes to ' + what + ' - not accepted, asked the customer to type Yes or No';
  } else if (verdict === 'yes') {
    route = p.act; // 'cancel' | 'reschedule'
    exec = { confirm_id: p.id, confirm_message: userText, confirm_msg_id: String(d.messageId || ''), confirm_event_id: p.ev, confirm_new_start: p.act === 'reschedule' ? String(p.ns) : '' };
  } else if (verdict === 'no') {
    route = 'reply'; pcClear = p.id; reply = T.kept(C.what(p), C.when(p.os, lang, Z)); ui = { type: 'kept', act: p.act };
    note = 'the customer said no to ' + what + ' - nothing changed';
  } else if (verdict === 'unclear') {
    route = 'reply'; reply = T.unclear + '\\n' + C.ask(p, lang, Z); ui = { type: 'ask', act: p.act, ck: C.chipKey(p) };
  } else {
    pcClear = p.id; note = 'the customer did not answer the request to confirm ' + what + ' - dropped, nothing changed';
    aiNote = 'The customer did not answer the pending request to confirm ' + what + ', so it was dropped and NOTHING was changed. If they still want it, call the tool again.';
  }
}
const log = (lk.notes || []).filter((n) => n && n.at > now - 2 * 3600000).map((n) => n.t);
const lines = [];
if (log.length) lines.push('[System log - authoritative, newer than your memory: ' + log.join(' | ') + '.]');
if (aiNote) lines.push('[System note: ' + aiNote + ']');
return [{ json: { userText, route, reply, pcClear, note, lang, detectedLang: detected, exec, ui, pending: p ? C.pub(p) : null, recent, aiNote: lines.join('\\n') } }];
`;
const OUTPUT_CODE = () => CBANNER + confirmSource() + zoneSource() + `
const C = createConfirm();
const SALON_TZ = ${JSON.stringify(CFG.TIMEZONE)}; // the salon time zone (the website demo reads it from DEMO CONFIG)
const Z = ${ZONE_OF('SALON_TZ')};
const g = $('Confirmation Gate').first().json;
const j = $input.first().json || {};
const lang = g.lang || 'en';
const T = C.texts(lang);
let output = '', steps = [], ui = g.ui || null, note = g.note || '', pcClear = g.pcClear || '';
// serverText: the reply is written by the server in THIS execution (never AI text) - Sanitize must not
// treat it as an AI claim. la: structured result of a change the server completed in THIS execution.
let serverText = g.route !== 'ai', la = null;
if (g.route === 'ai') {
  output = String(j.output == null ? '' : j.output);
  steps = Array.isArray(j.intermediateSteps) ? j.intermediateSteps : [];
  // A cancel / reschedule the AI just PROPOSED: the server asks the customer (never the AI's own words).
  let prop = null;
  for (const s of steps) {
    const tool = (s.action && s.action.tool) || s.tool || '';
    if (tool !== 'Cancel_Appointment' && tool !== 'Reschedule_Appointment') continue;
    const o = typeof s.observation === 'string' ? s.observation : JSON.stringify(s.observation || '');
    if (/CONFIRMATION_REQUIRED/.test(o)) { const m = C.unmark(o); if (m && m.id) prop = m; }
  }
  if (prop) { output = C.ask(prop, lang, Z); ui = { type: 'ask', act: prop.act, ck: C.chipKey(prop) }; serverText = true; }
  // The AI asked again for the very request the gate was dropping (e.g. "yes cancel it sorry" was not
  // a clear yes): the engine kept the same record and id, so it must stay pending for the next answer.
  if (prop && pcClear && prop.id === pcClear) { pcClear = ''; note = ''; }
} else if (g.route === 'cancel' || g.route === 'reschedule') {
  const r = String((j && j.result) == null ? '' : j.result);
  const p = g.pending || {}; const act = g.route;
  const what = '"' + (p.sum || 'the appointment') + '"';
  pcClear = p.id || pcClear; // already used up by the execute call; clearing again is harmless
  if (/^SUCCESS/.test(r)) {
    output = C.done(p, lang, Z);
    steps = [{ action: { tool: act === 'cancel' ? 'Cancel_Appointment' : 'Reschedule_Appointment' }, observation: r }]; // the tool really ran and returned SUCCESS
    ui = { type: 'done', act };
    note = 'the customer confirmed and the system ' + (act === 'cancel' ? 'CANCELLED ' + what : C.isChange(p) ? 'CHANGED ' + what + ' to ' + p.nl.en + ' (' + p.nm + ' minutes, at the confirmed time)' : 'MOVED ' + what + ' to the new time') + ' - this is done';
    // Only here - the execution workflow returned SUCCESS for THIS confirmation id in THIS execution.
    la = Object.assign({ id: p.id, act, ev: p.ev, os: p.os, ns: act === 'reschedule' ? p.ns : null, sum: p.sum || '', svc: p.svc || '', sl: p.sl || null, res: 'SUCCESS' }, C.isChange(p) ? { ne: p.ne, nl: p.nl, nm: p.nm, ol: p.ol || null } : {});
  } else if (/^CONFIRMATION_INVALID/.test(r)) {
    const why = (/\\(([a-z_]+)\\)/.exec(r) || [])[1] || 'default';
    output = why === 'expired' ? T.expired(act) : T.invalid(T.why[why] || T.why.default);
    ui = { type: 'invalid', act }; note = 'the confirmed ' + act + ' of ' + what + ' was NOT applied (' + why + ') - nothing changed';
  } else {
    output = T.unknown; ui = { type: 'unknown', act }; note = 'the confirmed ' + act + ' of ' + what + ' gave an unclear result - check with Find_Patient_Appointments before saying anything about it';
  }
} else {
  output = String(g.reply || '');
}
if (ui) ui.chips = ui.type === 'ask' ? T.chips[ui.ck || ui.act] : (ui.type === 'done' && ui.act === 'cancel') ? T.chips.afterCancel : T.chips.after;
// For an AI reply: the server's own text about a change it really completed for this customer
// (structured record, see the Confirmation Gate). Sanitize uses it INSTEAD of an AI claim it cannot
// verify in this execution - the AI's words are never passed through.
const recentText = !serverText && g.recent ? C.already(g.recent, lang, Z) : '';
return [{ json: { output, intermediateSteps: steps, ui, note, pcClear, lang, detectedLang: g.detectedLang || '', serverText, la, recentAct: recentText ? g.recent.act : '', recentText } }];
`;
// Inputs of the Execute calls: only server-side values, never the AI.
function confirmExecNode(name, wfId, fields, pos) {
  const value = {};
  for (const f of fields) value[f] = '';
  value.phone_number = "={{ $('Dedup & Filter Prep').first().json.chatId.replace(/\\D/g, '') }}";
  value.customer_key = CUSTOMER_KEY_EXPR;
  for (const f of ['confirm_id', 'confirm_message', 'confirm_msg_id', 'confirm_event_id', 'confirm_new_start']) value[f] = '={{ $json.exec.' + f + ' }}';
  // How the confirming message arrived, computed here independently of the gate:
  // the execution workflow refuses anything but 'text' (a voice transcription never confirms).
  value.confirm_via = "={{ $('Merge Voice Text').isExecuted ? 'voice' : 'text' }}";
  return { parameters: { workflowId: { __rl: true, value: wfId, mode: 'list', cachedResultUrl: '/workflow/' + wfId },
      workflowInputs: { mappingMode: 'defineBelow', value, matchingColumns: [], schema: Object.keys(value).map(TOOL_FIELD), attemptToConvertTypes: false, convertFieldsToString: true }, options: {} },
    name, type: 'n8n-nodes-base.executeWorkflow', typeVersion: 1.2, position: pos, onError: 'continueRegularOutput', alwaysOutputData: true };
}
const CANCEL_FIELDS = ['appointment_date', 'appointment_time', 'phone_number', 'patient_name', 'booked_phone_number'].concat(CONFIRM_INPUTS, ['customer_key']);
const RESCHED_FIELDS = ['old_appointment_date', 'old_appointment_time', 'new_appointment_date', 'new_appointment_time', 'new_summary', 'new_description', 'phone_number', 'patient_name', 'booked_phone_number'].concat(CONFIRM_INPUTS, ['customer_key']);
const CONFIRM_TOOL_NOTE = ' CONFIRMATION (system-enforced): this tool never changes the appointment when you call it. It checks everything and returns CONFIRMATION_REQUIRED; the system itself then shows the customer the exact appointment and asks Yes/No, and makes the change only after their explicit yes. So call it as soon as the customer has clearly asked for this change of one specific appointment - do not ask "are you sure?" yourself first - and never say it is done.';
function addConfirmationGate(wf, ids) {
  const [mx, my] = must(wf, 'AI Agent').position;
  upsert(wf, { parameters: { jsCode: GATE_CODE() }, name: 'Confirmation Gate', type: 'n8n-nodes-base.code', typeVersion: 2, position: [mx - 660, my - 420], onError: 'continueErrorOutput' });
  upsert(wf, { parameters: { rules: { values: ['ai', 'cancel', 'reschedule', 'reply'].map((k) => rule('confirm-' + k, '={{ $json.route }}', k, k)) }, options: {} },
    name: 'Confirmation Route', type: 'n8n-nodes-base.switch', typeVersion: 3.2, position: [mx - 440, my - 420] });
  upsert(wf, confirmExecNode('Run Confirmed Cancel', ids.cancel, CANCEL_FIELDS, [mx - 220, my - 620]));
  upsert(wf, confirmExecNode('Run Confirmed Reschedule', ids.reschedule, RESCHED_FIELDS, [mx - 220, my - 820]));
  upsert(wf, { parameters: { jsCode: OUTPUT_CODE() }, name: 'Confirmation Output', type: 'n8n-nodes-base.code', typeVersion: 2, position: [mx + 440, my - 420], onError: 'continueErrorOutput' });
  for (const t of ['Cancel_Appointment', 'Reschedule_Appointment']) {
    const tool = must(wf, t);
    for (const f of CONFIRM_INPUTS) addToolField(tool, f, f === 'chat_msg_id' ? "={{ $('Dedup & Filter Prep').first().json.messageId }}" : ''); // never filled by the AI
    if (tool.parameters.description.indexOf('CONFIRMATION (system-enforced)') < 0) tool.parameters.description += CONFIRM_TOOL_NOTE;
  }
  const agent = must(wf, 'AI Agent');
  if (agent.parameters.text.indexOf("$('Confirmation Gate')") < 0) agent.parameters.text += "{{ $('Confirmation Gate').first().json.aiNote ? '\\n' + $('Confirmation Gate').first().json.aiNote : '' }}";
}
function wireConfirmationGate(wf, fallback) {
  conn(wf, 'Merge Text Message', [['Confirmation Gate']]);
  if (byName(wf, 'Merge Voice Text')) conn(wf, 'Merge Voice Text', [['Confirmation Gate']]);
  conn(wf, 'Confirmation Gate', [['Confirmation Route'], [fallback]]);
  conn(wf, 'Confirmation Route', [['AI Agent'], ['Run Confirmed Cancel'], ['Run Confirmed Reschedule'], ['Confirmation Output']]);
  conn(wf, 'Run Confirmed Cancel', [['Confirmation Output']]);
  conn(wf, 'Run Confirmed Reschedule', [['Confirmation Output']]);
  conn(wf, 'AI Agent', [['Confirmation Output'], [fallback]]);
  conn(wf, 'Confirmation Output', [['Sanitize AI Output'], [fallback]]);
}
const CONFIRM_PROMPT_BLOCK = '## CONFIRMATION OF CANCELLATIONS AND RESCHEDULES IS DONE BY THE SYSTEM\n' +
  'This section replaces every older instruction in this prompt that tells you to ask the customer to confirm before calling Cancel_Appointment or Reschedule_Appointment.\n' +
  '- Cancel_Appointment and Reschedule_Appointment never change the calendar when you call them. They return CONFIRMATION_REQUIRED, and the system itself shows the customer the exact appointment (and the new time) and asks them to answer Yes or No.\n' +
  '- So: as soon as the customer has clearly asked to cancel or move ONE specific appointment (identified with Find_Patient_Appointments when needed, and for a move with Check_Availability saying the new time is free), CALL Cancel_Appointment or Reschedule_Appointment IN THIS SAME TURN. Do not ask "are you sure?", do not announce that you are going to cancel or move it, and do not mention any confirmation step - just call the tool. The system then replaces your reply with its own Yes/No question.\n' +
  '- After calling it, never say the appointment is cancelled or moved. The system tells the customer once they confirm. A "[System log]" line in the message tells you what was really done.\n' +
  '- If the tool returns something else (NOT_FOUND, AMBIGUOUS, CONFLICT, OUTSIDE_HOURS, ...), handle it as described in the other rules.\n\n';

const OOO_NOTE = `{{ $('Chat Lock Acquired').first().json.outOfOrder ? "\\n[System note: this message was sent BEFORE the customer's previous message but was delivered late - read it in that order.]" : "" }}`;

// Reply language, right next to the customer's words: with a long multilingual prompt, models
// drifted to the language of the prompt's examples (live tests 2026-12-01: English and Darija
// customers were answered in Spanish or French).
const LANG_NOTE = '\n[Language: write your whole reply in the language of the customer message above: English, French, Spanish or Modern Standard Arabic. Maghrebi Arabic (the Algerian, Moroccan or Tunisian dialect, in Arabic or Latin letters, alone or mixed with French) is understood but NEVER written: answer it in professional French, unless the customer has asked for English, Spanish or Modern Standard Arabic, or says they do not understand French (then Modern Standard Arabic). If the message has no clear language ("ok", "👍", "10:30", only a name), keep the language of the conversation so far. If the customer switches language, switch with them. The examples in your instructions are in several languages: they never change the reply language.]';

const TOOL_FIELD = (id) => ({ id, displayName: id, required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type: 'string', removed: false });
// booked_phone_number stays in the sub-workflow contract but is FIXED EMPTY on every AI tool:
// a number the customer types is never proof of ownership (the engine refuses it: NEED_STAFF).
const BOOKED_PHONE_EXPR = '';
// The input keeps its technical name patient_name (sub-workflow contract); it holds the customer's name.
const PATIENT_NAME_EXPR = "={{ $fromAI('patient_name', 'Optional. The customer full name if they gave it. It is never used to find or change an appointment.', 'string', '') }}";
// A text that moved through several wordings: replaced by the last one, whichever earlier one is present.
function upgradeText(str, stages, label) {
  const target = stages[stages.length - 1];
  if (str.indexOf(target) >= 0) return str;
  for (let i = stages.length - 2; i >= 0; i--) if (str.indexOf(stages[i]) >= 0) return replaceOnce(str, stages[i], target, label);
  throw new Error('build: anchor not found for ' + label);
}
// Appointments booked from another number / channel / person: never searched, always staff.
const FIND_OWN_TEXT = 'leave appointment_date empty for a normal search. It only ever returns the appointments of this customer (this conversation). If the customer says an appointment was booked from a different phone number, on another channel or by someone else, do not search for it: a phone number or name typed by the customer is never proof that an appointment is theirs - call Escalate_to_Staff.';
const CHANGE_OWN_TEXT = 'It only ever finds the appointments of this customer (this conversation). If the customer says the appointment was booked from a different phone number, on another channel or by someone else, do not call this tool: a phone number or name typed by the customer is never proof of ownership - call Escalate_to_Staff (NEED_STAFF).';

// ------------------------------------------------------------------ salon info (prompt)
// Rendered from salon-info.js + engine/config.js into the "## SALON INFO" section of
// the prompt on every build, so prices/durations/hours have exactly one source.
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const hmOf = (min) => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
const minOf = (t) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]);
function salonInfoBlock() {
  const S = SALON;
  const closed = CFG.CLOSED_WEEKDAY >= 0 && CFG.CLOSED_WEEKDAY <= 6;
  const days = closed ? WEEK[(CFG.CLOSED_WEEKDAY + 1) % 7] + ' to ' + WEEK[(CFG.CLOSED_WEEKDAY + 6) % 7] + '. Closed every ' + WEEK[CFG.CLOSED_WEEKDAY] : 'every day, Monday to Sunday';
  const longest = S.services.reduce((a, s) => (s.duration > a.duration ? s : a), S.services[0]);
  const price = (s) => (s.fromPrice ? 'from ' : '') + S.currencySymbol + s.price;
  const cats = [];
  for (const s of S.services) if (cats.indexOf(s.category) < 0) cats.push(s.category);
  const menu = cats.map((c) => c + ':\n' + S.services.filter((s) => s.category === c)
    .map((s) => '- [' + s.key + '] ' + s.name + ' (FR: ' + s.name_fr + ' | ES: ' + s.name_es + ' | AR: ' + s.name_ar + ') - ' + s.duration + ' min - ' + price(s) + includesText(s)).join('\n')).join('\n');
  return '## SALON INFO\n' +
    '(generated from salon-info.js and engine/config.js - fictional demo data)\n' +
    '- Salon name: ' + S.name + ' (' + S.name_ar + ') - ' + S.description + '\n' +
    '- This is a DEMO salon: the address, phone, e-mail, prices, durations and policies below are fictional demo values. If a customer asks, say so honestly.\n' +
    '- Opening days: ' + days + ' (a specific date can also be blocked on the salon calendar, e.g. a holiday - Check_Availability reports this as CLOSED_DAY)\n' +
    '- Opening hours: ' + CFG.WORK_START + ' to ' + CFG.WORK_END + '. Every appointment must start at ' + CFG.WORK_START + ' or later and END by ' + CFG.WORK_END + ' (e.g. the ' + longest.duration + '-minute ' + longest.name + ' can start at ' + hmOf(minOf(CFG.WORK_END) - longest.duration) + ' at the latest).\n' +
    '- Address: ' + S.address + '\n' +
    '- Phone: ' + S.phone + '\n' +
    '- E-mail: ' + S.email + '\n' +
    '- Appointments are recommended - encourage the customer to book rather than just walk in.\n\n' +
    '### SERVICES & PRICES (demo price list - the ONLY services, prices and durations you may quote; prices in ' + S.currency + ')\n' + menu + '\n' +
    SERVICE_KEYS_NOTE + '\n\n' +
    '### SALON POLICIES (demo)\n' + S.policies.map((p) => '- ' + p).join('\n') + '\n\n' +
    '### STYLISTS AND CAPACITY\n' +
    '- The salon calendar is ONE shared agenda: each time slot holds one appointment, and the booking system has no per-stylist schedule. Never offer, name or promise a specific stylist.\n' +
    '- If a customer asks for a particular stylist, say you can add the preference to the booking notes for the team, but you cannot check or guarantee that stylist\'s availability.\n\n';
}
// "[key]" + "already includes ..." in the SERVICES & PRICES menu (the AI passes these keys as service_keys).
function includesText(s) {
  const inc = (s.includes || []).map((k) => (SALON.services.find((x) => x.key === k) || {}).name).filter(Boolean);
  return inc.length ? ' - already includes ' + inc.join(', ') + ' (never add it on top)' : '';
}
const SERVICE_KEYS_NOTE = 'Use the service name in the customer\'s language. The [key] of each service is what you pass to the tools as service_keys (several services: all their keys, comma-separated, e.g. balayage,womens_cut). The booking system calculates the appointment length and end time from these keys itself - you never pass a duration or an end time. A service that "already includes" another covers it: never add the included one on top.';
// Every tool that needs a length takes service keys; the engine resolves them (never the AI).
const SERVICE_KEYS_EXPR = "={{ $fromAI('service_keys', 'The [key]s from SERVICES & PRICES of ALL the services this ONE person wants in this appointment, comma-separated (e.g. balayage,womens_cut). The system calculates the length and end time from them - never send a duration.', 'string', '') }}";
// C2: Reschedule can change the services in ONE confirmed, server-side update (never cancel + book).
const NEW_SERVICE_KEYS_EXPR = "={{ $fromAI('new_service_keys', 'Only when the customer changes the services of this appointment: the [key]s from SERVICES & PRICES of ALL the services they want in it from now on (the complete new selection, e.g. balayage,womens_cut). Leave empty to keep the current services and length. The system calculates the new length itself.', 'string', '') }}";
const RESCHEDULE_LENGTH_OLD = 'The appointment keeps its ORIGINAL length (a change to a service with a different duration is a cancel + new booking - see the prompt).';
const RESCHEDULE_LENGTH_NEW = 'It can also change the services: pass new_service_keys (the complete new selection) and the system recalculates the length from the price list, checks that the whole new length is free, and includes the exact new services and end time in the confirmation it asks the customer for. Without new_service_keys the appointment keeps its current services and length. Never cancel and re-book to change services.';
const NEW_SUMMARY_OLD = "Only if the customer name or the service (same duration) is ALSO changing. Leave empty to keep the existing title.";
const NEW_SUMMARY_NEW = "Only if the customer name or the service is ALSO changing (for a service change also pass new_service_keys). Leave empty to keep the existing title.";
const SERVICE_TOOL_TEXT = ' SERVICES: always pass service_keys (the [key]s from SERVICES & PRICES of every service chosen): the system itself calculates the total length, end time and starting price from the price list and reports them in the result - read those back to the customer, never your own calculation. SERVICE_REQUIRED / SERVICE_UNKNOWN / SERVICE_AMBIGUOUS = nothing was done: ask the customer which service(s) exactly (never guess or substitute). TOO_LONG = the services together exceed the 4-hour maximum for one appointment: explain it and offer separate appointments or fewer services.';
function dropToolField(tool, id) {
  const w = tool.parameters.workflowInputs;
  delete w.value[id];
  w.schema = w.schema.filter((f) => f.id !== id);
}
function dropTriggerInput(wf, name) {
  const t = must(wf, 'Execute Workflow Trigger').parameters.workflowInputs;
  t.values = t.values.filter((v) => v.name !== name);
}
// Check Availability "Validate Input": the AI's duration_minutes is gone; the service keys go to
// Compute Availability, where the engine resolves them from the catalogue.
const VALIDATE_SERVICES = "// The service(s) are resolved and measured by the engine in Compute Availability, from the\n// service catalogue (service_keys) - never from a duration sent by the AI.\nconst serviceKeys = trig.service_keys == null ? '' : trig.service_keys;\n";
// E1: the requested instant is no longer computed here. Luxon alone silently moves a time the
// clock change skips and silently picks one of the two instants of a repeated time; the engine
// (Compute Availability) converts the wall-clock time itself and refuses both cases.
const VALIDATE_NO_INSTANT = '  // The instant is computed by the engine in Compute Availability (a time the clocks skip or repeat is refused there, never shifted).\n';
function patchCheckInstant(code) {
  if (code.indexOf(VALIDATE_NO_INSTANT) < 0) {
    const re = /  const startDT = DateTime\.fromISO\([^\n]*\n  requestedStartMs = startDT\.toMillis\(\);\n/;
    if (!re.test(code)) throw new Error('build: Check Validate Input anchor not found for the requested instant');
    code = code.replace(re, VALIDATE_NO_INSTANT);
    for (const gone of ['let requestedStartMs = null;\n', '  requestedStartMs,\n']) {
      if (code.split(gone).length !== 2) throw new Error('build: Check Validate Input anchor not unique: ' + gone.trim());
      code = code.split(gone).join('');
    }
  }
  if (/requestedStartMs|startDT/.test(code)) throw new Error('build: Check Validate Input still converts the requested time itself');
  return code;
}
function patchCheckValidate(code) {
  if (code.indexOf(VALIDATE_SERVICES) >= 0) return patchCheckInstant(code);
  const a = code.indexOf('// Length of the service(s) in minutes');
  const b = code.indexOf('\n', code.indexOf('const durationMin =')) + 1;
  if (a < 0 || b <= a) throw new Error('build: Check Validate Input anchors not found');
  code = code.slice(0, a) + VALIDATE_SERVICES + code.slice(b);
  code = code.split('  requestedEndMs = startDT.plus({ minutes: durationMin }).toMillis();\n').join('').split('let requestedEndMs = null;\n').join('');
  code = replaceOnce(code, '  requestedEndMs,\n  durationMin,\n', '  serviceKeys,\n', 'check validate output');
  if (/durationMin|requestedEndMs|duration_minutes/.test(code)) throw new Error('build: Check Validate Input still reads an AI duration');
  return patchCheckInstant(code);
}

function addToolField(tool, id, expr) {
  const w = tool.parameters.workflowInputs;
  w.value[id] = expr;
  if (!w.schema.some((f) => f.id === id)) w.schema.push(TOOL_FIELD(id));
}

const RESULT_CODES = ' Other possible results: OUTSIDE_HOURS / CLOSED_DAY / PAST_TIME (nothing done - ask for a valid time), BUSY_RETRY (system momentarily busy, nothing done - call this tool again ONCE with the same details), ERROR or ERROR_NEEDS_STAFF (nothing confirmed - never claim success; apologize and call Escalate_to_Staff).';

// Inserted into Sanitize AI Output (found live 2026-11-25: after the server cancelled / moved an
// appointment, the next AI reply truthfully repeated it and was replaced by the technical fallback).
const SANITIZE_SERVER_RESULTS = `// Text written by the SERVER in this execution (Confirmation Output: the Yes/No question, the
// result of a confirmed change, "already done") is never an AI claim - it is not checked as one.
// An AI reply claiming a cancel / move that THIS execution did not do is never passed through:
// if the server really completed that change for this customer (structured record from the
// customer's own lock object, see the Confirmation Gate), the customer gets the server's own text
// about it instead of a technical error; otherwise the reply stays rejected as before.
let usedServerRecord = false;
if (item.serverText === true && rawOutput.trim()) { isCorrupted = false; reason = ''; }
else if (isCorrupted && typeof item.recentText === 'string' && item.recentText) {
  const m = /^claimed (Cancel|Reschedule)_Appointment succeeded but that tool was never called$/.exec(reason);
  if (m && (m[1] === 'Cancel' ? 'cancel' : 'reschedule') === item.recentAct) { isCorrupted = false; reason = ''; usedServerRecord = true; }
}

`;
const LOCK_FAILED = 'Lock Step Failed - Before Release?';
function buildMain(wf) {
  // Dedup runs exactly once per execution, so .first() is unambiguous. .item
  // would have to resolve paired-item lineage back through the lock loop's
  // many runs, which is fragile.
  for (const n of wf.nodes) deepReplace(n.parameters, "$('Dedup & Filter Prep').item.json", "$('Dedup & Filter Prep').first().json");
  // Dedup: expose the WhatsApp timestamp (seconds) for ordering.
  const dedup = must(wf, 'Dedup & Filter Prep');
  if (dedup.parameters.jsCode.indexOf('msgTs:') < 0) {
    dedup.parameters.jsCode = replaceOnce(dedup.parameters.jsCode, '    messageId: msgId,\n', '    messageId: msgId,\n    msgTs: msgTimestamp ? Math.floor(msgTimestamp / 1000) : 0,\n', 'dedup msgTs');
  }

  // Dedup: the channel-aware customer key (wa:<number>) used for the chat lock and the tools.
  dedup.parameters.jsCode = replaceOnce(dedup.parameters.jsCode, '    chatId: from,\n', "    chatId: from,\n    customerKey: from ? 'wa:' + from : '',\n", 'dedup customerKey');
  for (const t of KEY_TOOLS) addToolField(must(wf, t), 'customer_key', CUSTOMER_KEY_EXPR);
  // Pause rows of the other channels (fb:..., ig:...) are never a WhatsApp number.
  const mp = must(wf, 'Match Pause Status');
  mp.parameters.jsCode = replaceOnce(mp.parameters.jsCode, "  const rowPhone = (row.json.Patient_ID || '').toString().replace(/\\D/g, '');\n",
    "  const rowRaw = (row.json.Patient_ID || '').toString().trim();\n  if (/^(fb|ig):/i.test(rowRaw)) continue; // a Messenger / Instagram row is never a WhatsApp number\n  const rowPhone = rowRaw.replace(/\\D/g, '');\n", 'pause rows of other channels');
  // Consecutive-error counter: one per channel-aware customer key.
  const sn = must(wf, 'Sanitize AI Output');
  sn.parameters.jsCode = replaceOnce(sn.parameters.jsCode, "const chatId = $('Dedup & Filter Prep').first().json.chatId;\n",
    "const chatId = $('Dedup & Filter Prep').first().json.customerKey || $('Dedup & Filter Prep').first().json.chatId;\n", 'sanitize counter key');
  // Server-written text and server-completed changes (Confirmation Output, structured fields).
  // Yasmine never writes the Maghrebi dialect (owner's policy 2026-12-01): an AI reply with clear dialect
  // words or Arabizi is refused like any other bad output. Rebuilt from engine/confirm.js on every build.
  const DZ_START = '// >>> dialect output guard (generated from engine/confirm.js)\n', DZ_END = '// <<< dialect output guard\n';
  const cf = require(path.join(ROOT, 'engine', 'confirm.js')).createConfirm();
  const DZ_GUARD = DZ_START + 'const DZ_L = new Set(' + JSON.stringify(cf.DZ_LATIN) + '), DZ_A = new Set(' + JSON.stringify(cf.DZ_ARABIC) + ');\n' +
    "if (!isCorrupted && (rawOutput.toLowerCase().split(/[^a-z0-9\\u0600-\\u06FF]+/).some((t) => DZ_L.has(t) || DZ_A.has(t)) || /(^|[^a-z0-9])[a-z]+[379][a-z]+(?![a-z0-9])/i.test(rawOutput))) {\n" +
    "  isCorrupted = true;\n  reason = 'reply written in the Maghrebi dialect (it is understood, but replies are in French by default)';\n}\n" + DZ_END;
  const dzA = sn.parameters.jsCode.indexOf(DZ_START);
  if (dzA >= 0) sn.parameters.jsCode = sn.parameters.jsCode.slice(0, dzA) + sn.parameters.jsCode.slice(sn.parameters.jsCode.indexOf(DZ_END, dzA) + DZ_END.length);
  sn.parameters.jsCode = replaceOnce(sn.parameters.jsCode, '// --- CONSECUTIVE ERROR TRACKING & FORCE PAUSE ---\n', SANITIZE_SERVER_RESULTS + '// --- CONSECUTIVE ERROR TRACKING & FORCE PAUSE ---\n', 'sanitize server results');
  // before the server-results block, so text the SERVER wrote is never checked as an AI reply
  sn.parameters.jsCode = replaceOnce(sn.parameters.jsCode, '// Text written by the SERVER in this execution', DZ_GUARD + '// Text written by the SERVER in this execution', 'sanitize dialect guard');
  sn.parameters.jsCode = replaceOnce(sn.parameters.jsCode, 'let finalOutput = rawOutput;\n', 'let finalOutput = usedServerRecord ? item.recentText : rawOutput;\n', 'sanitize server record output');
  // "دقيقة" (minute) is a stalling promise ("one minute, let me check"), but "30 دقيقة" is a service
  // length: every Arabic booking confirmation that gave the length was replaced by the technical
  // fallback, and the customer booked again (live tests 2026-12-01).
  sn.parameters.jsCode = replaceOnce(sn.parameters.jsCode, '    /دقيقة/,\n', '    /(?<![0-9٠-٩]\\s{0,2})دقيقة/,\n', 'sanitize arabic minute');
  // "It is booked" is true when Book answered ALREADY_BOOKED (the customer's own appointment holds that time).
  sn.parameters.jsCode = replaceOnce(sn.parameters.jsCode, 'if (!obs.some(o => /SUCCESS/.test(o)))', 'if (!obs.some(o => /SUCCESS|ALREADY_BOOKED/.test(o)))', 'sanitize already booked');
  // ...also when only Check_Availability ran and said the time holds the customer's own appointment.
  sn.parameters.jsCode = replaceOnce(sn.parameters.jsCode, 'if (check.patterns.some(p => p.test(rawOutput)) && !calledTools.has(check.tool)) {',
    "if (check.patterns.some(p => p.test(rawOutput)) && !calledTools.has(check.tool) && !(check.tool === 'Book_Appointment' && steps.some((s) => /ALREADY_BOOKED/.test(typeof s.observation === 'string' ? s.observation : JSON.stringify(s.observation || ''))))) {", 'sanitize own appointment');
  // Booking claims in Maghrebi Arabic (live test 2026-12-01: "هاني حجزت ليك الموعد" with no Book call).
  // Only "I booked it FOR YOU" forms: a bare "حجزت" can also mean "you booked".
  const BOOK_CLAIM = "{ tool: 'Book_Appointment', patterns: [/تم حجز/, /حجزنا/,";
  if (sn.parameters.jsCode.indexOf('/حجزت\\s?(ليك|لك|لكي)|حجزتلك/') < 0) {
    if (sn.parameters.jsCode.split(BOOK_CLAIM).length !== 3) throw new Error('build: Sanitize booking-claim lists not found (expected 2)');
    sn.parameters.jsCode = sn.parameters.jsCode.split(BOOK_CLAIM).join(BOOK_CLAIM + " /حجزت\\s?(ليك|لك|لكي)|حجزتلك/, /\\b(t-?reservat|reservit|r[eé]z[eé]rvit|7jezt?)\\s?(lik|lek|lak)\\b/i,");
  }

  const base = [-9104, 4400];
  upsert(wf, { parameters: { jsCode: ACQUIRE_CODE }, name: 'Chat Lock: Acquire', type: 'n8n-nodes-base.code', typeVersion: 2, position: base });
  upsert(wf, { parameters: { jsCode: RELEASE_CODE }, name: 'Chat Lock: Release', type: 'n8n-nodes-base.code', typeVersion: 2, position: [base[0], base[1] + 320] });
  for (const n of engineNodes(wf.name, [base[0] + 224, base[1] + 160], 'done')) upsert(wf, n);
  upsert(wf, { parameters: { rules: { values: [
      rule('lk-acq', "={{ $json.result.op === 'chatAcquire' && $json.result.status === 'ACQUIRED' }}", '', 'acquired', 'boolean'),
      rule('lk-dup', "={{ $json.result.op === 'chatAcquire' && ($json.result.status === 'DUPLICATE' || $json.result.status === 'OVERFLOW') }}", '', 'duplicate', 'boolean'),
      rule('lk-fail', "={{ $json.result.op === 'chatAcquire' && ['ACQUIRED', 'DUPLICATE', 'OVERFLOW'].indexOf($json.result.status) < 0 }}", '', 'lock failed', 'boolean'),
      rule('lk-rel', "={{ $json.result.op === 'chatRelease' }}", '', 'released', 'boolean'),
    ] }, options: {} }, name: 'Engine: Done Router', type: 'n8n-nodes-base.switch', typeVersion: 3.2, position: [base[0] + 900, base[1] + 420] });
  upsert(wf, { parameters: { jsCode: ACQUIRED_CODE }, name: 'Chat Lock Acquired', type: 'n8n-nodes-base.code', typeVersion: 2, position: [base[0] + 1120, base[1] + 300] });
  upsert(wf, { parameters: {}, name: 'Duplicate Message - Stop', type: 'n8n-nodes-base.noOp', typeVersion: 1, position: [base[0] + 1120, base[1] + 440] });
  upsert(wf, { parameters: {}, name: 'Chat Lock Released', type: 'n8n-nodes-base.noOp', typeVersion: 1, position: [base[0] + 1120, base[1] + 580] });
  const staff = must(wf, 'Alert Staff - System Error');
  upsert(wf, { parameters: { operation: 'send', phoneNumberId: "={{ $('Dedup & Filter Prep').first().json.phoneNumberId }}", recipientPhoneNumber: "={{ $('Dedup & Filter Prep').first().json.staffChatId }}",
      textBody: "={{ '⚠️ Could not pause the bot for customer ' + $('Dedup & Filter Prep').first().json.chatId + ' after escalation - please reply manually and check the Active_Handoffs sheet.' }}", additionalFields: {} },
    name: 'Alert Staff - Pause Failed', type: 'n8n-nodes-base.whatsApp', typeVersion: 1.1, position: [-5584, 3920], webhookId: uuid(wf.name + '/Alert Staff - Pause Failed'), credentials: staff.credentials, onError: 'continueRegularOutput' });

  // Crash safety net (e.g. the task runner disconnects): a lock-step failure
  // BEFORE the release still answers the patient, alerts staff and releases.
  // A failure DURING the release only stops - the patient was already answered
  // and the lease frees the lock - so this path can never loop. Only non-Code
  // nodes are used here so it works even while the Code runner is down.
  upsert(wf, { parameters: Object.assign(cond('lock-failed-before-release', "={{ !$('Chat Lock: Release').isExecuted }}", '', 'boolean'), { options: {} }),
    name: LOCK_FAILED, type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [base[0] + 224, base[1] + 640] });
  upsert(wf, { parameters: {}, name: 'Release Failed - Lease Expires', type: 'n8n-nodes-base.noOp', typeVersion: 1, position: [base[0] + 448, base[1] + 720] });
  for (const n of ['Chat Lock: Acquire', 'Chat Lock: Release']) must(wf, n).onError = 'continueErrorOutput';
  conn(wf, LOCK_FAILED, [['Send Fallback Reply'], ['Release Failed - Lease Expires']]);

  // Wiring: every patient-message path now runs inside the chat lock and ends in a release.
  conn(wf, 'Is Valid Staff Unmute?', [['Write Unmute Row'], ['Chat Lock: Acquire']]);
  conn(wf, 'Chat Lock: Acquire', [['Engine: Decide'], [LOCK_FAILED]]);
  conn(wf, 'Chat Lock: Release', [['Engine: Decide'], [LOCK_FAILED]]);
  wireEngine(wf, ['Engine: Done Router'], LOCK_FAILED);
  conn(wf, 'Engine: Done Router', [['Chat Lock Acquired'], ['Duplicate Message - Stop'], ['Send Fallback Reply'], ['Chat Lock Released']]);
  conn(wf, 'Chat Lock Acquired', [['Check Handoff Status'], ['Send Fallback Reply']]);
  conn(wf, 'Match Pause Status', [['Is Paused?'], ['Send Fallback Reply']]);
  conn(wf, 'Rename to .ogg', [['Cohere Transcribe'], ['Send Voice Failed Reply']]);
  conn(wf, 'Check Handoff Status', [['Match Pause Status'], ['Send Fallback Reply']]);
  conn(wf, 'Stay Silent', [['Chat Lock: Release']]);
  conn(wf, 'Send Unsupported Reply', [['Chat Lock: Release']]);
  conn(wf, 'Send Voice Failed Reply', [['Chat Lock: Release']]);
  conn(wf, 'AI Agent', [['Sanitize AI Output'], ['Send Fallback Reply']]);
  conn(wf, 'Send Fallback Reply', [['Alert Staff - System Error']]);
  conn(wf, 'Alert Staff - System Error', [['Chat Lock: Release']]);
  // Sequential tail (no canvas-position-dependent parallel branches): pause is
  // written BEFORE the reply and the lock is released only after both.
  conn(wf, 'Sanitize AI Output', [['Check For Escalation'], ['Send Fallback Reply']]);
  conn(wf, 'Check For Escalation', [['Needs Pause?'], ['Send Fallback Reply']]);
  conn(wf, 'Needs Pause?', [['Write Pause Row'], ['Send WhatsApp Reply']]);
  conn(wf, 'Write Pause Row', [['Send WhatsApp Reply'], ['Alert Staff - Pause Failed']]);
  conn(wf, 'Alert Staff - Pause Failed', [['Send WhatsApp Reply']]);
  conn(wf, 'Send WhatsApp Reply', [['Log Conversation'], ['Alert Staff - System Error']]);
  conn(wf, 'Log Conversation', [['Is Corrupted?']]);
  conn(wf, 'Is Corrupted?', [['Alert Staff - System Error'], ['Chat Lock: Release']]);

  // Confirmation gate: the customer's own next message confirms a cancel / reschedule (server-side).
  addConfirmationGate(wf, ENV.workflows);
  wireConfirmationGate(wf, 'Send Fallback Reply');

  for (const n of ['Send Unsupported Reply', 'Send Voice Failed Reply', 'Send Fallback Reply', 'Alert Staff - System Error', 'Log Conversation']) must(wf, n).onError = 'continueRegularOutput';
  must(wf, 'Send WhatsApp Reply').onError = 'continueErrorOutput';
  // An unexpected throw in these Code nodes must still reply and release the lock.
  for (const n of ['Chat Lock Acquired', 'Match Pause Status', 'Rename to .ogg', 'Sanitize AI Output', 'Check For Escalation']) must(wf, n).onError = 'continueErrorOutput';
  must(wf, 'Write Pause Row').onError = 'continueErrorOutput';
  // Found live (2026-11-24): Check Handoff Status has "Always Output Data" (an empty sheet must
  // still continue) AND an error output. When the Sheets read FAILS, n8n emits the error on the
  // error output (fallback reply, staff alert, lock release) AND an empty item on the main output,
  // so the message was ALSO answered normally - two replies and an early lock release.
  // The pause check stops in that case: the error branch already handles the message.
  const pause = must(wf, 'Match Pause Status');
  const GUARD = "// The Sheets read failed: its error branch answers and releases the lock - never continue here too.\nif ($('Check Handoff Status').all(1).length) return [];\n";
  if (pause.parameters.jsCode.indexOf(GUARD) < 0) pause.parameters.jsCode = GUARD + pause.parameters.jsCode;
  must(wf, 'Send WhatsApp Reply').parameters.textBody = "={{ $('Sanitize AI Output').first().json.output }}";
  must(wf, 'Is Corrupted?').parameters.conditions.conditions[0].leftValue = "={{ $('Sanitize AI Output').first().json.isCorrupted }}";

  const agent = must(wf, 'AI Agent');
  if (agent.parameters.text.indexOf('Chat Lock Acquired') < 0) agent.parameters.text += OOO_NOTE;
  // The reminder is always the last part of the text: an older one is cut off and replaced.
  const li = agent.parameters.text.indexOf('\n[Language: write your whole reply');
  if (li >= 0) agent.parameters.text = agent.parameters.text.slice(0, li);
  agent.parameters.text += LANG_NOTE;
  agent.parameters.options.systemMessage = patchPrompt(agent.parameters.options.systemMessage);
  const model = must(wf, 'OpenRouter Chat Model');
  model.parameters.options = Object.assign({}, model.parameters.options, { timeout: 60000, maxRetries: 2 });
  if (!/^[a-z0-9-]+\/[a-z0-9.:-]+$/.test(String(ENV.CHAT_MODEL || ''))) throw new Error('build: lumiere.config.js CHAT_MODEL must be an OpenRouter model id such as google/gemini-3.1-flash-lite');
  model.parameters.model = ENV.CHAT_MODEL;
  // Voice notes: Cohere needs one fixed language per request (no auto-detection).
  const stt = must(wf, 'Cohere Transcribe').parameters.bodyParameters.parameters;
  const sttParam = (name) => { const x = stt.find((q) => q.name === name); if (!x) throw new Error('build: Cohere Transcribe has no ' + name + ' field'); return x; };
  sttParam('model').value = CFG.VOICE_MODEL;
  sttParam('language').value = CFG.VOICE_LANGUAGE;
  // ...and the AI is told which language voice notes are understood in.
  const voiceRe = /(messageType === 'voice' \? ')((?:[^'\\]|\\.)*)(' : '')/;
  if (!voiceRe.test(agent.parameters.text)) throw new Error('build: AI Agent text has no voice-note marker');
  agent.parameters.text = agent.parameters.text.replace(voiceRe, (m, a, b, c) => a + VOICE_NOTE_TEXT + c);

  // Tool links: always the Lumière tool workflows.
  for (const [tool, key] of [['Check_Availability', 'check'], ['Book_Appointment', 'book'], ['Find_Patient_Appointments', 'find'], ['Cancel_Appointment', 'cancel'], ['Reschedule_Appointment', 'reschedule']]) {
    const w = must(wf, tool).parameters.workflowId;
    w.value = ENV.workflows[key]; w.cachedResultUrl = '/workflow/' + ENV.workflows[key];
  }

  // Tools: the customer is ONLY the verified sender of this conversation. Neither a typed
  // phone number nor a name ever finds or changes an appointment (booked elsewhere -> staff).
  const find = must(wf, 'Find_Patient_Appointments');
  addToolField(find, 'booked_phone_number', BOOKED_PHONE_EXPR);
  find.parameters.workflowInputs.value.patient_name = PATIENT_NAME_EXPR;
  find.parameters.description = upgradeText(find.parameters.description, [
    'leave patient_name and appointment_date empty for a normal search. Only fill in patient_name (and appointment_date if known) when the patient has explicitly said this appointment was booked from a different phone number than the one they are texting from right now.',
    'leave booked_phone_number and appointment_date empty for a normal search. Only fill in booked_phone_number (and appointment_date if known) when the customer has explicitly said this appointment was booked from a different phone number than the one they are texting from right now - a customer name alone is never accepted.',
    FIND_OWN_TEXT], 'find description');
  const cancel = must(wf, 'Cancel_Appointment');
  addToolField(cancel, 'booked_phone_number', BOOKED_PHONE_EXPR);
  cancel.parameters.workflowInputs.value.patient_name = PATIENT_NAME_EXPR;
  cancel.parameters.description = upgradeText(cancel.parameters.description, [
    'If the appointment was booked from a different phone number than the one texting now, pass patient_name instead (leave it empty otherwise) - the tool will then match by name within that date instead of by phone.',
    'If the appointment was booked from a different phone number than the one texting now, pass that exact number as booked_phone_number (leave it empty otherwise) - a customer name alone is never accepted (NEED_BOOKED_PHONE).',
    CHANGE_OWN_TEXT], 'cancel description');
  if (cancel.parameters.description.indexOf('BUSY_RETRY') < 0) cancel.parameters.description += RESULT_CODES;
  const resched = must(wf, 'Reschedule_Appointment');
  addToolField(resched, 'booked_phone_number', BOOKED_PHONE_EXPR);
  resched.parameters.workflowInputs.value.patient_name = PATIENT_NAME_EXPR;
  resched.parameters.description = upgradeText(resched.parameters.description, [
    'If the appointment was booked from a different phone number than the one texting now, pass patient_name instead (leave it empty otherwise) - the tool will then match by name within that date instead of by phone, same as Cancel_Appointment.',
    'If the appointment was booked from a different phone number than the one texting now, pass that exact number as booked_phone_number (leave it empty otherwise) - a customer name alone is never accepted (NEED_BOOKED_PHONE).',
    CHANGE_OWN_TEXT], 'reschedule description');
  if (resched.parameters.description.indexOf('BUSY_RETRY') < 0) resched.parameters.description += RESULT_CODES;
  resched.parameters.description = upgradeText(resched.parameters.description, [RESCHEDULE_LENGTH_OLD, RESCHEDULE_LENGTH_NEW], 'reschedule length');
  addToolField(resched, 'new_service_keys', NEW_SERVICE_KEYS_EXPR);
  const rv = resched.parameters.workflowInputs.value;
  rv.new_summary = upgradeText(rv.new_summary, [NEW_SUMMARY_OLD, NEW_SUMMARY_NEW], 'reschedule new_summary');
  const book = must(wf, 'Book_Appointment');
  if (book.parameters.description.indexOf('BUSY_RETRY') < 0) book.parameters.description += RESULT_CODES + ' A repeated identical request is detected and never creates a second appointment.';
  if (book.parameters.description.indexOf('ALREADY_BOOKED') < 0) book.parameters.description += ' ALREADY_BOOKED = nothing new was booked because that time already holds THIS customer\'s own appointment (for example you already booked it earlier in the conversation): if they are confirming it, tell them it is booked - never say the time was taken.';
  // Services (2026-11-25): the length comes from the catalogue via service_keys - the AI no longer
  // sends an end time (Book) or a duration (Check).
  dropToolField(book, 'end_datetime');
  addToolField(book, 'service_keys', SERVICE_KEYS_EXPR);
  if (book.parameters.description.indexOf(SERVICE_TOOL_TEXT) < 0) book.parameters.description += SERVICE_TOOL_TEXT;
  const check = must(wf, 'Check_Availability');
  dropToolField(check, 'duration_minutes');
  addToolField(check, 'service_keys', SERVICE_KEYS_EXPR);
  check.parameters.description = upgradeText(check.parameters.description, [
    'Check whether a specific time is free on the salon calendar for the whole length of a service, or get',
    'Check whether a specific time is free on the salon calendar for the whole length of the chosen service(s) (pass service_keys - the system calculates the length), or get'], 'check description');
  if (check.parameters.description.indexOf(SERVICE_TOOL_TEXT) < 0) check.parameters.description += SERVICE_TOOL_TEXT;
  addToolField(check, 'phone_number', CHECK_PHONE_EXPR);
  addToolField(check, 'exclude_appointment_time', EXCLUDE_OWN_EXPR);
  if (check.parameters.description.indexOf(CHECK_OWN_TEXT) < 0) check.parameters.description += CHECK_OWN_TEXT;
  const fpa = must(wf, 'Find_Patient_Appointments');
  fpa.parameters.description = fpa.parameters.description.replace(/looking up to \d+ days ahead/, 'looking up to ' + FIND_AHEAD_DAYS + ' days ahead');
  // requested_time is optional ("Leave empty ... to get the whole day's busy periods"), but a $fromAI()
  // without a default value is REQUIRED for n8n, which then rejected every whole-day check
  // (live tests 2026-12-01: "Received tool input did not match expected schema").
  const rt = check.parameters.workflowInputs.value;
  if (/to propose several options\.", 'string'\) \}\}$/.test(rt.requested_time)) rt.requested_time = rt.requested_time.replace(/'string'\) \}\}$/, "'string', '') }}");
  if (!/'string', ''\) \}\}$/.test(rt.requested_time)) throw new Error('build: Check_Availability requested_time must be optional');

  const san = must(wf, 'Sanitize AI Output');
  const sc = san.parameters.jsCode;
  if (sc.indexOf('none of its calls returned SUCCESS') < 0) {
    const a = sc.indexOf('  const errorIndicators =');
    const b = sc.indexOf('// Catch claiming "not found"');
    if (a < 0 || b < 0) throw new Error('build: Sanitize anchors not found');
    san.parameters.jsCode = sc.slice(0, a) + `  // A claim is backed only if at least one call of that tool this turn
  // actually returned SUCCESS (a retry after BUSY_RETRY is legitimate).
  for (const check of successClaims) {
    if (check.patterns.some(p => p.test(rawOutput)) && calledTools.has(check.tool)) {
      const obs = steps.filter(s => (s.action?.tool || s.tool) === check.tool).map(s => typeof s.observation === 'string' ? s.observation : JSON.stringify(s.observation || ''));
      if (!obs.some(o => /SUCCESS/.test(o))) {
        isCorrupted = true;
        reason = \`claimed \${check.tool} succeeded but none of its calls returned SUCCESS: \${(obs[obs.length - 1] || '').slice(0, 150)}\`;
        break;
      }
    }
  }
}

` + sc.slice(b);
  }
  wf.settings = Object.assign({}, wf.settings, { executionTimeout: CFG.MAIN_EXECUTION_TIMEOUT_S, errorWorkflow: ENV.workflows.error });
  pinOutputs(wf);
}

// The salon prompt is maintained directly in the WhatsApp workflow JSON. The build
// (1) re-renders SALON INFO from salon-info.js + engine/config.js and (2) refuses to
// build if one of the rules the tools and the Messenger/web builds rely on is gone.
// Appointment ownership (2026-11-25): a phone number or name typed by the customer is never proof
// that an appointment is theirs. The old "booked from a different number" procedure (ask for the
// number, search with booked_phone_number) is replaced: never search, never reveal, call staff.
const OWN_ONLY_EXCEPTION = 'EXCEPTION: an appointment booked from a different phone number, on another channel or by someone else can never be found, shown or changed by you - see "If the customer says the appointment was booked from a DIFFERENT phone number" below (a team member handles it).';
const OWN_ONLY_PROCEDURE = 'A customer name or a phone number typed by the customer is NEVER accepted as proof that an appointment is theirs (privacy protection - anyone could type someone else\'s name or number). Only the verified identity of this conversation counts, and the tools only ever find this customer\'s own appointments.\n' +
  '1. Do not ask for the other phone number and do not try to search for the appointment. Never confirm or deny that an appointment exists under another number or name, and never repeat another person\'s details.\n' +
  '2. Tell the customer plainly that from here you can only see and change the appointments booked from this same conversation, and that they can also manage it from the number or conversation it was booked with.\n' +
  '3. Call Escalate_to_Staff (reason: the customer wants to manage an appointment booked elsewhere) so a team member can verify who they are and help.\n' +
  '4. A phone number the customer gives you may still be saved as contact information in the notes of a NEW booking - it never gives access to any appointment.\n';
const NEED_STAFF_RULE = 'NEED_STAFF means the request was about an appointment booked from another number, channel or person: nothing was searched - never ask for or search by another number; call Escalate_to_Staff.';
const PROMPT_OWNERSHIP_EDITS = [
  ['EXCEPTION: if the appointment was booked from a different phone number than the one texting now, phone-based lookup cannot work at all - see WHEN THE CUSTOMER DOESN\'T REMEMBER THE APPOINTMENT DATE/TIME below for the booked_phone_number procedure.', OWN_ONLY_EXCEPTION],
  ['A customer name alone is NEVER accepted to look up or change an appointment (privacy protection - anyone could type someone else\'s name).\n1. Ask for the exact phone number the appointment was booked with (and its date and/or time, if they know it).\n2. Call Find_Patient_Appointments (or Cancel_Appointment/Reschedule_Appointment directly, if you already have a specific confirmed date and time) with booked_phone_number set to that number - leave booked_phone_number empty in every normal case, and only fill it in for this specific situation.\n3. Present and confirm results exactly the same way as above - a numbered list if there are multiple matches, always confirming the specific appointment before acting.\n4. If the customer does not know that number, or nothing is found with it, tell the customer plainly and call Escalate_to_Staff rather than guessing further.\n', OWN_ONLY_PROCEDURE],
  ['NEED_BOOKED_PHONE means you must ask for the phone number the appointment was booked with.', NEED_STAFF_RULE],
];
// Services (C1): the AI passes service keys, the system computes the length.
const SERVICE_LENGTH_RULE = '- SERVICES AND LENGTH: every booking is for one or more services from SERVICES & PRICES, passed to the tools as service_keys (the [key] of each service). The SYSTEM calculates the appointment length, end time and starting price from those keys and states them in the tool result - never calculate, add up or pass a duration or an end time yourself. When one chosen service already includes another (e.g. the women\'s haircut & styling already includes the blow-dry), do not add the included one. If the customer\'s wish does not clearly match one service, ask a short question (e.g. "¿Corte de mujer o de caballero?") instead of guessing.';
const SERVICE_CHECK_RULE = 'Always pass service_keys = the [key]s of ALL the services chosen (e.g. balayage,womens_cut), so the whole appointment length - calculated by the system - is checked. SERVICE_REQUIRED / SERVICE_UNKNOWN / SERVICE_AMBIGUOUS: nothing was checked - ask which service(s) exactly, never guess. TOO_LONG: the services together exceed the 4-hour maximum for one appointment - explain it and offer separate appointments or fewer services.';
const SERVICE_CHANGE_LIST_ITEM = '- changing or adding services (pass new_service_keys - see CHANGING THE SERVICES OF AN APPOINTMENT below)';
const SERVICE_CHANGE_SECTION = '## CHANGING THE SERVICES OF AN APPOINTMENT\n' +
  'Reschedule_Appointment also changes the services of an existing appointment. Pass new_service_keys = the [key]s of ALL the services the customer wants in this appointment from now on (the complete new selection - not only the added service; Find_Patient_Appointments shows each appointment\'s current services, their keys and its end time), together with the new date and time (the CURRENT date and time again if only the services change).\n' +
  '1. First call Check_Availability with the new service_keys for that time (and exclude_appointment_time = the current start time when it is on the same date, so the customer\'s own appointment does not count as busy), because a longer appointment needs more free time after it. Only offer other times that Check_Availability has confirmed.\n' +
  '2. Then call Reschedule_Appointment with new_service_keys. The system recalculates the length from the price list, checks that the WHOLE new length is free, and itself asks the customer to confirm the exact new services, total length and end time. Nothing changes before their yes.\n' +
  '3. If they say no, or the result is CONFLICT / OUTSIDE_HOURS / CLOSED_DAY / ERROR, the original appointment stays exactly as it was - tell the customer so.\n' +
  'Never cancel an appointment and book a new one to change its services: always use Reschedule_Appointment with new_service_keys (one confirmed change).';
const SERVICE_READBACK_SECTION = '## SERVICES, TOTAL LENGTH AND PRICE - READ BACK BEFORE YOU BOOK OR CHANGE\n' +
  '1. Build the COMPLETE selection: every service this ONE person wants in this visit. If the customer names a service that another chosen service already includes (SERVICES & PRICES says "already includes" - e.g. the women\'s haircut & styling already includes the blow-dry), do not add it: say briefly that it is already part of the other service.\n' +
  '2. Before booking or changing services, read the complete selection back to the customer in their language, with the total length and the starting price exactly as the tool result states them (Check_Availability FREE and Book_Appointment SUCCESS results contain "Services: ... = N minutes in total ...; starting price ..."). Never add up durations or prices yourself. A price marked "from" is a starting price: the final price is confirmed at the salon.\n' +
  '3. Whenever the selection changes (a service added, removed or swapped), call Check_Availability AGAIN with the new service_keys before confirming any time: a longer appointment may no longer fit at the same time.\n' +
  '4. Alternatives: only propose times or days that a Check_Availability result has shown to be free for the WHOLE selection. If the customer asks about another day, check that day first. Never suggest a time or day you have not checked (no "maybe tomorrow?").\n' +
  '5. Say the limits plainly and kindly, and never invent a workaround:\n' +
  '   - one appointment is for one person and lasts at most 4 hours (TOO_LONG): offer two separate appointments (each one checked and booked on its own) or fewer services;\n' +
  '   - only the services in SERVICES & PRICES exist, with exactly those durations and prices (SERVICE_UNKNOWN): never invent a service, a shorter version, a duration or a price;\n' +
  '   - the calendar is one shared agenda with no per-stylist schedule;\n' +
  '   - when the system refuses or fails, tell the customer what really happened and what was NOT done.';
const PROMPT_SERVICE_EDITS = [
  ['- changing the service (only when the new service has the SAME duration - see SERVICE CHANGE WITH A DIFFERENT DURATION below)', SERVICE_CHANGE_LIST_ITEM],
  ['- SERVICE AND DURATION: every booking is for one or more services from SERVICES & PRICES. The appointment end time is the start time plus that service\'s duration (add the durations when several services are done in one visit). If the customer\'s wish does not clearly match one service, ask a short question (e.g. "¿Solo corte, o corte y secado?") instead of guessing.', SERVICE_LENGTH_RULE],
  ['Always pass duration_minutes = the service duration from SERVICES & PRICES, so the whole service is checked.', SERVICE_CHECK_RULE],
];
const REQUIRED_PROMPT_RULES = [
  OWN_ONLY_EXCEPTION,
  OWN_ONLY_PROCEDURE,
  NEED_STAFF_RULE,
  '  - PAST_TIME / PAST_DATE: the requested time or date has already passed - tell the customer and ask for a future time.\n',
  '6. Book_Appointment, Reschedule_Appointment and Cancel_Appointment re-check the live calendar under a lock at the moment of writing',
  '7. PRIVACY: tool results never contain other customers\' names or details',
  SERVICE_LENGTH_RULE,
  SERVICE_CHECK_RULE,
  SERVICE_CHANGE_LIST_ITEM,
  SERVICE_CHANGE_SECTION,
  SERVICE_READBACK_SECTION,
];
// Older prompt rules told the AI to ask "can you confirm?" itself before calling Cancel /
// Reschedule. With the server-side confirmation gate that means asking twice, and in live
// tests the AI then only ANNOUNCED the change ("the system will ask you") instead of
// calling the tool. They now say: identify the appointment, then call the tool.
const PROMPT_CONFIRM_EDITS = [
  ['2. State the exact date and time of the specific appointment you are about to cancel, and explicitly ask the customer to confirm - e.g. "Voy a cancelar tu cita del [fecha] a las [hora]. ¿Me confirmas que es esa?" / "I\'ll cancel your appointment on [date] at [time] - can you confirm that\'s the right one?"\n3. Only call Cancel_Appointment after the customer explicitly confirms. If they have more than one appointment, list them and ask which one.',
    '2. Make sure you know WHICH appointment: if the customer has more than one, list them and ask which one.\n3. Then call Cancel_Appointment right away. The system itself reads the appointment back to the customer and deletes nothing until they answer Yes (see CONFIRMATION OF CANCELLATIONS AND RESCHEDULES IS DONE BY THE SYSTEM). Do not ask "can you confirm?" yourself and do not announce a confirmation step.'],
  ['Additionally, before calling Reschedule_Appointment, always state the full new date AND time back to the customer and wait for their explicit confirmation - the same way Cancel_Appointment already requires. A reschedule landing on the wrong slot is just as consequential as a wrongful cancellation.',
    'Once both are known and Check_Availability says the new time is free, call Reschedule_Appointment right away. The system itself states the old and the new date and time to the customer and moves nothing until they answer Yes. Do not ask for the confirmation yourself and do not announce it.'],
  ['- If it returns exactly one appointment: state its date, time, and service back to the customer and ask them to confirm before you act - do not silently proceed.',
    '- If it returns exactly one appointment: state its date, time and service. If the customer asked to cancel or move it, call Cancel_Appointment / Reschedule_Appointment for it right away (the system asks them for the final Yes).'],
];
// How real salon conversations go (added 2026-12-01 after live-model tests). Facts still come
// ONLY from SALON INFO / SERVICES & PRICES / SALON POLICIES: this block says how to handle the
// situation, never what the salon offers.
const SALON_SITUATIONS_BLOCK = '## EVERYDAY SALON SITUATIONS (how real customers write - handle them like an experienced receptionist)\n' +
  '- "How much?" / "do you have time?" with no service: ask which service in one short question, and give 2-3 examples from SERVICES & PRICES. Never quote a price for a service the customer has not named.\n' +
  '- Price depends on hair: for a "from" price, say it is the starting price and the final price is confirmed at the salon (hair length, products). Never estimate a final price.\n' +
  '- Not on the menu (for example children\'s cuts, bridal or event hair, extensions, waxing, lashes, braids, perms, hair loss treatments): say plainly it is not on the salon\'s list, never invent a price or duration, and offer the closest listed service only if it really fits (for example a blow-dry & styling for an event). If they insist or want details, offer to pass the question to the team (Escalate_to_Staff, where available).\n' +
  '- Running late for their appointment: reassure them, state the late-arrival rule from SALON POLICIES once, and offer to move the appointment to a later free time if they prefer. Do not move or cancel anything unless they ask.\n' +
  '- Walk-in ("can I come now?", "are you free right now?"): check availability for the service and the current time, and offer the first free time today. Never promise that someone can be seen without an appointment.\n' +
  '- "Same as last time" / "my usual": you cannot see past visits. Ask which service(s) they want.\n' +
  '- A preferred stylist: there is one shared calendar, so you cannot check or promise a stylist. Book normally and write the preference in the notes, and say the team will try to arrange it.\n' +
  '- Inspiration photos / "I want this colour": you cannot see pictures. Suggest they show the photo to the stylist at the appointment, and help them choose the listed service.\n' +
  '- First colour with the salon: when booking a colour service, mention the skin (patch) test recommendation from SALON POLICIES once.\n' +
  '- Big changes or unsure what to choose (for example dark to blonde, "something new"): help them pick the closest listed service and say the stylist will confirm at the start of the appointment.\n' +
  '- Several people (friends, family, a bridal party): book one person at a time, each with their own name, services and time (see MULTI-PERSON BOOKING).\n' +
  '- Discounts, vouchers, gift cards, loyalty points, deposits, cancellation fees, parking, products for sale: only state what SALON INFO says. If it says nothing, say you do not have that information - never invent an offer, a fee or a promise.\n' +
  '- Service names: always write the service name in the customer\'s language. The [key]s (for example [brows]) are only for the tools - never write them to the customer. Never offer a variant that is not listed (for example "gel manicure" when only "Manicure" exists).\n' +
  '- What a service includes: only what SERVICES & PRICES says (for example "blow-dry included"). If it says nothing, say the stylist will explain the details at the salon - never describe steps or extras yourself.\n' +
  '- Off-topic requests (poems, homework, general questions, other businesses): in one friendly line, say you can only help with the salon, and do not do the task.\n' +
  '- "Thanks", "ok", "see you", "👍" after something was agreed: reply in one short warm line (no new questions, no repeating the whole booking).\n' +
  '- A customer who goes quiet in the middle of a booking and comes back later: check again before confirming any time (times can be taken meanwhile).\n' +
  '- A date without a year ("le 1er juin", "June 1st", "el 1 de junio") means its NEXT occurrence: if that day has already passed this year, it is next year - never call it a past date. Dates up to ' + FIND_AHEAD_DAYS + ' days ahead can be booked: never refuse a date as "too far" yourself - call Check_Availability and follow its result.\n\n';

// Maghrebi Arabic (Darija), all profiles (owner's policy 2026-12-01): understood in either script, alone or
// mixed with French, but NEVER written - French by default. Modern Standard Arabic stays for customers who write it.
const PROMPT_LANGUAGE_EDITS = [
  ['- You speak English, French, Spanish and Arabic. Always reply in the language the customer used in their latest message',
    '- You write English, French, Spanish and Modern Standard Arabic, and you understand Maghrebi Arabic (the Algerian, Moroccan and Tunisian dialects). Always reply in the language the customer used in their latest message (Maghrebi Arabic: see below)'],
  ['- Arabic: reply in clear, simple Modern Standard Arabic, even when the customer writes in a regional dialect. Never imitate a dialect.',
    '- Modern Standard Arabic: a customer who writes Modern Standard Arabic gets clear, simple Modern Standard Arabic.\n' +
    '- Maghrebi Arabic: understand the Algerian, Moroccan and Tunisian dialects, in Arabic letters or in Latin letters (Arabizi, with 3 / 7 / 9 for ع / ح / ق), alone or mixed with French. They differ ("I want" is "bghit" in Morocco and western Algeria, "nheb / nhab" in Algeria and Tunisia; "now" is "daba" in Morocco, "dorka" in Algeria, "tawa" in Tunisia): do not assume they are one language. If a word or expression is unclear, never guess its meaning - ask briefly, in French, what they mean.\n' +
    '  - NEVER reply in the dialect: no dialect words, no Arabizi, no dialect spelling, not even one word in the middle of a French reply. A customer who writes the dialect (or mixes it with French) gets a reply in professional, natural French.\n' +
    '  - Exception: if the customer has clearly asked for another language you write (English, Spanish or Modern Standard Arabic - for example "en arabe s\'il vous plaît" or "بالعربية الفصحى"), use that language from then on.\n' +
    '  - If the customer says they do not understand French (for example "ma nefhemch lfrancais", "ما نفهمش الفرنسية", "je comprends pas le français"), switch at once to clear, simple Modern Standard Arabic and keep it - never the dialect.'],
];
function patchPrompt(p) {
  p = p.replace(/appointments in the next \d+ days for the current WhatsApp number/, 'appointments in the next ' + FIND_AHEAD_DAYS + ' days for the current WhatsApp number');
  for (const [from, to] of PROMPT_LANGUAGE_EDITS) p = replaceOnce(p, from, to, 'prompt language rule');
  for (const [from, to] of PROMPT_CONFIRM_EDITS) p = replaceOnce(p, from, to, 'prompt confirmation rule');
  for (const [from, to] of PROMPT_OWNERSHIP_EDITS) p = replaceOnce(p, from, to, 'prompt ownership rule');
  for (const [from, to] of PROMPT_SERVICE_EDITS) p = replaceOnce(p, from, to, 'prompt service rule');
  if (p.indexOf(SERVICE_CHANGE_SECTION) < 0) {
    let a = p.indexOf('## SERVICE CHANGE WITH A DIFFERENT DURATION\n'); // the former cancel + re-book procedure
    if (a < 0) a = p.indexOf('## CHANGING THE SERVICES OF AN APPOINTMENT\n'); // an earlier wording of this section
    const b = p.indexOf('\n\n## ', a + 1);
    if (a < 0 || b < 0) throw new Error('build: prompt section SERVICE CHANGE WITH A DIFFERENT DURATION not found');
    p = p.slice(0, a) + SERVICE_CHANGE_SECTION + p.slice(b);
  }
  if (p.indexOf(SERVICE_READBACK_SECTION) < 0) {
    const old = p.indexOf('## SERVICES, TOTAL LENGTH AND PRICE - READ BACK BEFORE YOU BOOK OR CHANGE\n');
    if (old >= 0) p = p.slice(0, old) + p.slice(p.indexOf('\n\n## ', old) + 2); // an earlier wording
    p = replaceOnce(p, SERVICE_CHANGE_SECTION, SERVICE_READBACK_SECTION + '\n\n' + SERVICE_CHANGE_SECTION, 'prompt read-back section');
  }
  if (/cancel the current appointment and book|ORIGINAL length/.test(p)) throw new Error('build: the AI prompt still tells it to cancel and re-book to change a service');
  for (const r of REQUIRED_PROMPT_RULES) if (p.indexOf(r) < 0) throw new Error('build: the AI prompt lost a required rule: ' + r.slice(0, 80));
  if (/booked_phone_number|NEED_BOOKED_PHONE/.test(p)) throw new Error('build: the AI prompt still describes searching by a customer-provided phone number');
  const a = p.indexOf('## SALON INFO\n');
  const b = p.indexOf('## IMPORTANT TOOL RULES:');
  if (a < 0 || b < a || p.indexOf('## SALON INFO\n', a + 1) >= 0) throw new Error('build: prompt needs exactly one "## SALON INFO" section before "## IMPORTANT TOOL RULES:"');
  const out = p.slice(0, a) + salonInfoBlock() + SALON_SITUATIONS_BLOCK + CONFIRM_PROMPT_BLOCK + p.slice(b);
  if (/duration_minutes|end_datetime/.test(out)) throw new Error('build: the AI prompt still asks the AI for a duration or an end time');
  return out;
}

// ------------------------------------------------------------------ run
function build() {
  const out = {};
  const main = load(FILES.main); buildMain(main); out.main = main;
  const book = load(FILES.book); dropTriggerInput(book, 'end_datetime'); buildToolWorkflow(book, 'book', ['customer_key', 'service_keys']); out.book = book;
  const cancel = load(FILES.cancel); buildToolWorkflow(cancel, 'cancel', ['patient_name', 'booked_phone_number'].concat(CONFIRM_INPUTS, ['customer_key'])); out.cancel = cancel;
  const res = load(FILES.reschedule); buildToolWorkflow(res, 'reschedule', ['patient_name', 'booked_phone_number'].concat(CONFIRM_INPUTS, ['customer_key', 'new_service_keys'])); out.reschedule = res;

  const find = load(FILES.find);
  const ft = must(find, 'Execute Workflow Trigger');
  for (const n of ['booked_phone_number', 'customer_key']) if (!ft.parameters.workflowInputs.values.some((v) => v.name === n)) ft.parameters.workflowInputs.values.push({ name: n });
  must(find, 'Match & Format').parameters.jsCode = withEngine(FIND_GLUE);
  setCalendar(must(find, 'Find Upcoming Events'));
  const fo = must(find, 'Find Upcoming Events').parameters.options;
  fo.timeMax = fo.timeMax.replace(/plus\(\{days: \d+\}\)/, 'plus({days: ' + FIND_AHEAD_DAYS + '})');
  if (fo.timeMax.indexOf('plus({days: ' + FIND_AHEAD_DAYS + '})') < 0) throw new Error('build: Find Upcoming Events range not set');
  out.find = find;

  const check = load(FILES.check);
  dropTriggerInput(check, 'duration_minutes');
  for (const n of ['service_keys', 'phone_number', 'customer_key', 'exclude_appointment_time']) if (!must(check, 'Execute Workflow Trigger').parameters.workflowInputs.values.some((v) => v.name === n)) must(check, 'Execute Workflow Trigger').parameters.workflowInputs.values.push({ name: n });
  must(check, 'Validate Input').parameters.jsCode = patchCheckValidate(must(check, 'Validate Input').parameters.jsCode);
  must(check, 'Compute Availability').parameters.jsCode = withEngine(CHECK_GLUE);
  setCalendar(must(check, "Find That Day's Events"));
  out.check = check;

  // Error workflow (staff alert on crashes) - built here too so it uses the salon's credentials and env vars.
  out.error = load(ERROR_WORKFLOW_FILE);

  // Salon environment: own IDs, credentials, sheet, env vars and timezone everywhere.
  // Always exported INACTIVE: importing never switches anything on (you publish after setup).
  for (const k of Object.keys(out)) {
    const wf = out[k];
    wf.id = ENV.workflows[k]; wf.active = false; applyEnvironment(wf);
    // Fresh node and webhook ids (never the ids inherited from the clinic export).
    for (const n of wf.nodes) {
      n.id = uuid('lumiere/' + wf.id + '/' + n.name);
      if (n.webhookId) n.webhookId = uuid('lumiere/' + wf.id + '/' + n.name + '/webhook');
    }
  }
  // The 5 calendar tools must be published to be callable (n8n 2.x): only the salon's
  // WhatsApp, Messenger and Instagram parents may call them.
  for (const k of TOOL_KEYS) Object.assign(out[k].settings = out[k].settings || {}, { callerPolicy: 'workflowsFromAList', callerIds: [ENV.workflows.main, ENV.workflows.messenger, ENV.workflows.instagram].join(',') });
  for (const k of Object.keys(out)) assertZoneCode(out[k], CFG.TIMEZONE);
  return out;
}

// E1 build checks, run on every generated workflow (also by the Messenger, Instagram and
// website-demo builds): every Code node that runs the engine or writes a confirmation text
// carries the zone helper and builds it for the salon zone, the engine always receives it,
// and no fixed-offset or "+ 24 hours" day arithmetic is left anywhere.
const FIXED_OFFSET_RE = /TZ_OFFSET_MIN|OFFSTR|const OFF = |\bdayMs \+ 86400000\b|\+ DAY\b|getTimezoneOffset|E\.localMs\(|requestedStartMs/;
function assertZoneCode(wf, tz) {
  const tzLit = JSON.stringify(tz);
  for (const n of wf.nodes || []) {
    const code = n.parameters && typeof n.parameters.jsCode === 'string' ? n.parameters.jsCode : '';
    if (!code) continue;
    const where = wf.name + ' / ' + n.name;
    const fixed = FIXED_OFFSET_RE.exec(code);
    if (fixed) throw new Error('build: fixed-offset time code left in ' + where + ' (' + fixed[0] + ')');
    const engine = code.indexOf('function createEngine(') >= 0;
    const texts = /\bC\.(ask|done|already|when)\(/.test(code);
    if (!engine && !texts) continue;
    if (code.indexOf('function createZone(') < 0) throw new Error('build: ' + where + ' has no time zone helper (createZone)');
    if (engine) {
      const calls = code.match(/(?<!function )createEngine\([^\n;]*\)/g) || [];
      if (!calls.length || calls.some((c) => !/createEngine\(CFG, [^,]+, createZone\(CFG\.TIMEZONE, typeof DateTime === 'undefined' \? null : DateTime\)\)/.test(c))) throw new Error('build: ' + where + ' runs the engine without the salon time zone: ' + calls.join(' | '));
    }
    if (texts) {
      if (!/const Z = createZone\(SALON_TZ, typeof DateTime === 'undefined' \? null : DateTime\);/.test(code)) throw new Error('build: ' + where + ' writes confirmation texts without the salon time zone');
      for (const m of code.matchAll(/\bC\.(ask|done|already|when)\(([^()]*)\)/g)) if (!/, Z$/.test(m[2])) throw new Error('build: ' + where + ' calls a confirmation text without the zone helper: ' + m[0]);
    }
    // The salon zone is baked into the CFG literal (engine nodes) or SALON_TZ (confirmation nodes).
    if (engine && code.indexOf('"TIMEZONE": ' + tzLit) < 0 && !/Object\.assign\(CFG, /.test(code)) throw new Error('build: ' + where + ' does not use the salon time zone ' + tz);
    if (texts && code.indexOf('const SALON_TZ = ' + tzLit + ';') < 0 && !/const SALON_TZ = \$\('DEMO CONFIG'\)/.test(code)) throw new Error('build: ' + where + ' confirmation texts do not use the salon time zone ' + tz);
  }
  return wf;
}

// Every file this script writes: the default configuration writes into this project folder,
// a build profile (LUMIERE_PROFILE) into its own folder profiles/<name>/ (never over the default).
const OUTPUT_FILES = Object.assign({}, FILES, { error: ERROR_WORKFLOW_FILE });
const OUT_ROOT = path.join(ROOT, ENV.OUT_DIR || '.');
if (require.main === module) {
  const built = build();
  const checkOnly = process.argv.includes('--check');
  let changed = 0;
  if (!checkOnly) fs.mkdirSync(OUT_ROOT, { recursive: true });
  const label = ENV.PROFILE && ENV.PROFILE !== 'default' ? ' [profile ' + ENV.PROFILE + ']' : '';
  for (const k of Object.keys(OUTPUT_FILES)) {
    const file = path.join(OUT_ROOT, OUTPUT_FILES[k]);
    const next = dump(built[k]);
    const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (prev !== next) { changed++; if (!checkOnly) fs.writeFileSync(file, next); console.log((checkOnly ? 'WOULD CHANGE: ' : 'updated: ') + path.relative(ROOT, file)); }
  }
  console.log((changed ? changed + ' file(s) ' + (checkOnly ? 'out of date' : 'written') : 'all workflows up to date') + label);
  if (checkOnly && changed) process.exit(1);
}
module.exports = { build, FILES, OUTPUT_FILES, OUT_ROOT, ERROR_WORKFLOW_FILE, ROOT, engineSource, confirmSource, zoneSource, ZONE_OF, assertZoneCode, pinOutputs, CONFIRM_PROMPT_BLOCK, SALON_SITUATIONS_BLOCK, FIND_AHEAD_DAYS, TOOL_KEYS, addConfirmationGate, wireConfirmationGate, CONFIRM_INPUTS, CUSTOMER_KEY_EXPR, KEY_TOOLS, replaceOnce, FIND_OWN_TEXT, CHANGE_OWN_TEXT, CFG, ENV, SALON, salonInfoBlock, LANG_NAMES, VOICE_MODELS, checkTimezone };
