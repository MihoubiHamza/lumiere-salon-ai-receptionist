# HANDOFF - Lumière (Yasmine receptionist + Growth Engine)

Written 2026-12-02 at the end of a long session. Read this first, then `CLAUDE.md` and the top of `CHANGELOG.md`.

Two separate repositories:

| Project | Folder | Remote | State |
|---|---|---|---|
| **Yasmine** - AI receptionist (n8n + Google Calendar) | `D:\Lumiere Salon AI Receptionist` | github.com/MihoubiHamza/lumiere-salon-ai-receptionist (public) | clean; last commit `69c3d61` + this file |
| **Growth Engine** - the owner's sales CRM (find salons, outreach, inbox, Claude sales assistant) | `D:\lumiere-growth-engine` | github.com/MihoubiHamza/lumiere-growth-engine (public, pushed 2026-12-02) | clean; last commit `90797b2` |

The owner's goal: **get the first paying salon client in France.** Feature development is paused; the next work is outreach, not new features.

---

## 1. What was done this session

### Growth Engine (`D:\lumiere-growth-engine`)
- **M3a, commit `90797b2`:** Claude sales assistant on every lead (first email, Instagram DM, WhatsApp, follow-up, reply, objection, negotiation). Flow: Prepare with Claude -> copy prompt to claude.ai (owner's Pro account, no API, no billing) -> paste the JSON answer back -> the app checks it against two playbooks (prices only from configured packages, never below the minimum; only the demo / booking links; no placeholders) -> the owner sends it himself -> "I sent it" logs it in Calls & Visits.
- **Automatic sending is permanently locked off** (`SAFETY.autoSendAllowed = false` in `src/lib/safety.ts`). The owner sends every message.
- Earlier commits (before this session's M3a): real use for the owner (`3a0eba8`), Gmail OAuth / SMTP-IMAP mailbox in test mode (`51f40bc`), automatic sending built then locked (`bf3161b`).
- Tests at `90797b2`: 248 unit + 211 integration (459) + 35 Playwright browser tests, all passing.
- **Not started:** M3b (one-click generation through a Claude Code Channels session - research preview, must be re-verified against Anthropic's docs first), M3c (Today list).

### Yasmine receptionist (this repo) - commits `9bb4fa5` .. `69c3d61`
1. **Model replaced** (`9bb4fa5`): OpenRouter withdrew `google/gemini-2.5-flash`. New setting `CHAT_MODEL` in `lumiere.config.js` = `google/gemini-3.1-flash-lite`, written into every AI node by the build. Chosen after real-model comparisons (Claude Haiku 5.5 rejected: ~4x cost, re-booked its own bookings).
2. **Six bug fixes from real-model tests** (`9bb4fa5`): reply-language reminder next to each message; Arabic "دقيقة" no longer trips the stalling filter; a re-proposed confirmation is no longer dropped; Messenger / Instagram bookings need a full phone number (`PHONE_REQUIRED`); whole-day availability checks allowed; "already done" texts no longer re-ask.
3. **Prompt knowledge:** `EVERYDAY SALON SITUATIONS` block (running late, walk-ins, not on the menu, stylist requests, ...); website demo answers salon owners only from verified product facts.
4. **UK profile replaced by France** (`6fc499f`): `profiles/fr/profile.js` = `Europe/Paris` + `PHONE_COUNTRY_CODE: '33'`. The daylight-saving engine (`engine/zone.js`, Luxon) is shared and kept. UK work recoverable in `9bb4fa5`.
5. **Language policy** (`ce9f1ec`, `0aa7400`): Maghrebi Arabic (Darija, Algerian / Moroccan / Tunisian, Arabic or Latin letters, mixed with French) is **understood but never written** - answered in French (Modern Standard Arabic if the customer asks for it or says they don't understand French). Marker lists in `engine/confirm.js` (`isMaghrebi`, `DZ_LATIN`, `DZ_ARABIC`); an output guard in Sanitize AI Output refuses replies containing dialect words or Arabizi. Classifier knows Darija yes/no words (ewa, wakha, واه / lala, خليه); ambiguous ones (ايه, safi) left out on purpose.
6. **Live bugs found and fixed while testing the deployed demo:**
   - `9332d71` Book: the customer's own appointment -> `ALREADY_BOOKED`, not "taken".
   - `1c25442` Check Availability: same, when the AI re-checks after booking (same start and length only; any other overlap stays BUSY with a note).
   - `91a46df` Lookup range 90 -> 365 days (`FIND_AHEAD_DAYS` in `tools/build-workflows.js`); "I don't understand French" -> Modern Standard Arabic.
   - `fc89611` A date without a year means its next occurrence; never refuse a date as "too far".
7. **Deployment** (website demo only): see section 3.

### Files (receptionist repo, since `e7aaf08`)
- **Added:** `engine/zone.js`, `profiles/fr/` (profile, 15 generated workflows, salon sheet), `tests/timezone.test.js`, `tests/timezone.fr.test.js`, `HANDOFF.md`.
- **Deleted / moved:** `profiles/uk/` -> `profiles/fr/` (git mv), `tests/timezone.uk.test.js` -> `tests/timezone.fr.test.js`.
- **Edited sources:** `engine/config.js`, `engine/confirm.js`, `engine/engine.js`, `lumiere.config.js`, `tools/build-workflows.js`, `tools/build-messenger.js`, `tools/build-instagram.js`, `tools/build-salon-sheet.js`, `tools/preflight.js`, `website-demo/build-web-demo.js`, `website-demo/demo-config.js`.
- **Edited tests:** `tests/lib/harness.js` (`localIso` / `localMs`), `tests/lib/fake-calendar.js`, `tests/run-all.js`, and the authorization, confirmation, graph, instagram, isolation, messenger, regression.cycle4, service-change, services, tools.concurrency, unit.engine and `website-demo/tests/web-demo.test.js` suites.
- **Regenerated:** 29 workflow JSON files (default + France), never hand-edited.
- **Docs:** `CHANGELOG.md` (one dated entry per change), `README.md`, `SETUP.md`, `CLAUDE.md`.
- **Outside the repo:** live n8n backups in `D:\lumiere-n8n-backups\2026-12-01*\`, with `DEPLOYMENT-PLAN.md` (import plan + real-world test checklist) in `2026-12-01\`.

---

## 2. Key decisions and why

- **One prompt source, generated channels.** The WhatsApp JSON is the source; Messenger, Instagram and the website are built from it. Change sources + builds, never generated JSON.
- **Profiles share workflow IDs.** Default (Algiers) and France build into different folders, but in n8n they have the **same IDs, webhooks and calendars**: importing France replaces the default. Only one salon per n8n instance.
- **The server, not the AI, confirms.** Cancels / moves need a typed Yes/No from the customer; voice never confirms. Kept unchanged.
- **Fixes are deterministic where possible.** Darija output guard, `PHONE_REQUIRED`, `ALREADY_BOOKED`, own-appointment marking: enforced in code, not only in the prompt, because the model does not always obey.
- **Never weaken safety checks.** The website demo audit forbids the word "darija" in generated files (leftover detector from the original clinic bot), so generated text says "Maghrebi Arabic".
- **Voice notes unchanged:** WhatsApp / Messenger transcribe Spanish only (Cohere); Instagram uses Whisper auto-detect, untested on Darija. Owner decided: revisit on customer demand.
- **No more features now** (owner's decision): get the first client.

---

## 3. Current state

### Receptionist
- `npm test` (from `tests/`): **33 suite runs, 334 default + 297 France, 0 failed.** Preflight: "Offline checks passed". All four builders `--check`: up to date (both profiles).
- **Live n8n** (Docker `n8n-setup-n8n-1`, n8n 2.34.4, local only, exposed by ngrok):
  - **Website demo = France build, live and verified** (commit `fc89611` content): replies, booking, move, cancel, Darija -> French, Paris time confirmed in the real Google Calendar "Lumière Demo" (summer booking at 12:00 UTC = 14:00 CEST). Public ngrok URL answers.
  - Not deployed: WhatsApp, Messenger, Instagram, the 5 shared tools (still the 25 Nov version), error workflow. Blockers: none of the 9 `LUMIERE_*` env vars are set in the container, the ngrok allow-list only opens `/webhook/lumiere-website-demo`, no Meta app / webhooks, no Instagram credentials. See `D:\lumiere-n8n-backups\2026-12-01\DEPLOYMENT-PLAN.md` (phase B).
- **Deploy gotcha (caused an outage):** `n8n publish:workflow` only writes the database; the running server later drops the webhook ("not registered"). After a CLI import + publish, **restart n8n** (`docker restart n8n-setup-n8n-1`, ~10 s, also restarts the other client's bots - needs the owner's OK) or publish in the n8n editor.
- Known limits: model replies are probabilistic (rules raise the odds, the code guards catch the worst cases); Arabic replies sometimes use feminine forms; the "Lumière Demo" calendar display zone is still Algiers (shows summer Paris times 1 h early - owner to set Europe/Paris in Google Calendar).
- Test key `.env.openrouter-test`: limit $1.20, about $1.16 used.

### Growth Engine
- Clean, all tests passing at `90797b2`, pushed to GitHub (public). M3a not yet tried with a real Claude answer (paste-back format untested with real output).

---

## 4. Next steps (in this order)

1. **Owner, ~10 min:** open https://hamzamihoubi.com on a phone and chat once (the web page itself was never tested in a browser); check credit on the n8n credential `DEMO - OpenRouter`; set "Lumière Demo" calendar time zone to Paris.
2. **Outreach with the Growth Engine** (`cd D:\lumiere-growth-engine`):
   - `npm run db` (embedded Postgres), `npm run db:migrate` (once), `npm run dev` -> http://127.0.0.1:3000
   - Settings -> Outreach: sender identity. Settings -> Sales playbook: packages (else Claude may quote no price).
   - 5-10 French salons -> Prepare with Claude -> send yourself with the demo link -> "I sent it". Do not promise WhatsApp / Instagram as live yet.
3. **Later, on demand:** phase B (WhatsApp / Messenger / Instagram) per `DEPLOYMENT-PLAN.md`; Darija voice notes; Growth Engine M3b / M3c.

### Commands (receptionist, PowerShell, repo root)
```powershell
node tools/build-workflows.js; node tools/build-messenger.js; node tools/build-instagram.js; node website-demo/build-web-demo.js; node tools/build-salon-sheet.js
$env:LUMIERE_PROFILE = 'fr'; node tools/build-workflows.js; node tools/build-messenger.js; node tools/build-instagram.js; node website-demo/build-web-demo.js; node tools/build-salon-sheet.js; Remove-Item Env:LUMIERE_PROFILE
cd tests; npm test; cd ..
node tools/preflight.js
```
Website-demo redeploy (owner approval each time): back up the 6 `lumWebDemo*` workflows with `n8n export:workflow --id=...`, copy `profiles/fr/website-demo/*` into an empty container folder, `n8n import:workflow --separate --input=<folder>`, `n8n publish:workflow --id=...` for the 6, **restart n8n**, test. In Git Bash use `MSYS_NO_PATHCONV=1` for container paths.

### Rules that still apply
- Never import, activate or deploy without the owner's explicit OK; never touch the other client's bots, credentials or calendars (their identifiers live only in the git-ignored `tests/lib/clinic-fingerprints.local.json`).
- No paid API calls without approval. Never print secrets. Never weaken safety asserts.
