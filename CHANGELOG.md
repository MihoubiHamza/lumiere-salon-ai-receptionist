# CHANGELOG — Lumière Hair & Beauty Studio AI Receptionist

## Website page: demo reminder once per conversation (2026-12-08)

- **Fix:** the page shows the demo reminder (the quiet italic line) once per conversation. A message sent right after the first answer could get the reminder again from the server (see the entry below); the page now drops the repeat. This is client-side only; the server behaviour is unchanged.
- **Small fix:** « 24 h/24 » in the French hero text no longer wraps across two lines on phones (non-breaking space).
- **Reviewed before deploy:** 320, 375, 768, 900, 1061 and desktop widths in all four languages (no horizontal scroll, no header overlap), a failed request (the error note shows and the controls come back), a malformed or HTML-carrying appointment card (ignored or shown as text), a language switch while waiting for a reply, and the 20-message limit.
- **Tests:** site 8 passed, web-demo 54 passed; demo workflows up to date. No workflow changed.
- **Deployed (owner approved, 2026-12-08):** `website-demo/deploy/index.html` uploaded to Cloudflare Pages (hamzamihoubi-site, production deployment ab055db6; the previous one stays available for rollback). hamzamihoubi.com serves the new code (reminder-once logic and the « 24 h/24 » fix found in the live HTML). No n8n workflow was touched.

## Confirmations name the service in the customer's language (2026-12-08)

- **Bug (seen in the live test on 2026-12-07):** a French cancel or move confirmation said « votre rendez-vous “Women's haircut & styling” ». The server's confirmation texts took the service from the calendar's English service line.
- **Fix (all channels and the website):** cancel and reschedule proposals now carry the appointment's services named in the four reply languages (`sl`), from the salon catalogue via the event's service keys (engine `svcNamesOf`). The ask, done and "already done" texts use the name in the reply language; the English service line and then the title stay as fallbacks (older pending records, events without a service line). The completed-action record keeps `sl` too.
- **Tests:** new web-demo C7c (French move, cancel and "already done" name « Coupe femme & coiffage », never the English name); C6 now expects « Manicura » in Spanish; U15 allows the new field. `npm test`: 33 suite runs, 335 default + 298 France, 0 failed. Offline preflight passed.
- **Rebuilt:** every workflow of both configurations (the engine and the confirmation code are embedded in all of them).
- **Deployed to the website demo (owner approved, 2026-12-08):** the 6 website-demo workflows (France build). The live versions were backed up first to `D:\lumiere-n8n-backups\2026-12-08\`. Imported by CLI, all 6 checked identical to the repository, published in the n8n editor (tools first, then the main workflow); 6 active, no restart. Live test in French: « voulez-vous annuler votre rendez-vous “Coupe femme & coiffage” du mercredi 9 décembre à 10:00 ? ». WhatsApp, Messenger and Instagram are not live, so nothing else was deployed.
- **Left in the demo calendar:** the test booking "DEMO - Léa Demo" (Wednesday 9 December 10:00). Its session id was not kept, so the cancel could not be confirmed; the daily cleanup deletes it after 03:00 on 9 December.
- **Seen live, not changed (older behaviour):** when a second message arrives within a second or two of the first answer, it gets the demo reminder again. The first execution is still releasing the chat lock and has not saved "already greeted" (workflow static data) yet. People typing normally do not hit it; a script sending back to back does.

## Deployed: new website page and the appointment-card workflow (2026-12-07/08)

Owner approved and asked for each step.
- **n8n:** only `Lumière Salon - Website Demo` (lumWebDemoMain01), France build. The live version was backed up first to `D:\lumiere-n8n-backups\2026-12-07\`. Imported by CLI, checked identical to the repository (all node parameters), published in the n8n editor (version "2026-12-07 appointment cards"); no restart. The 5 tool workflows were unchanged and not touched.
- **Live webhook test (fake name, French):** a booking for 8 December 11:00 returned `appointment: booked 11:00-12:00`; the cancel asked for a typed Yes first, and "Oui, annuler" returned `appointment: cancelled`. Nothing is left in the demo calendar from this test.
- **Website:** `website-demo/deploy/index.html` uploaded to Cloudflare Pages (project hamzamihoubi-site, production; the previous deployment from 24 November held only index.html and stays available for rollback). hamzamihoubi.com serves the new page (French by default, no chat language buttons); www still redirects. A step tapped on the live page got Yasmine's answer, with the demo reminder shown as the quiet line.
- **Seen, not changed:** in French, the server's cancel and move confirmations name the service in English ("Women's haircut & styling"). This was already the case before.

## Website demo page: French first, animated language switch, printed-menu look (2026-12-07)

- **French by default.** The salons we target are in France, so a first visit opens in French and FR comes first in the switcher (FR · EN · ES · ع). A visitor who picked a language before keeps it. English still lives in the HTML; a two-line script in `<head>` hides the page until the language is applied (at most 1.2 s, so a script failure never leaves it blank), so French visitors never see English flash first.
- **Language change animation.** The underline slides to the chosen language; the page's words fade down and out (0.2 s), the language changes (and the layout flips for Arabic) while they are hidden, then they rise back (0.45 s). A click during the animation is applied when it ends. Reduced motion switches instantly.
- **Printed-menu look.** Dotted leaders run from each service to its duration and price, like a salon's printed price list, and a faint paper grain sits on the cream background.
- **Animations with "reduce motion" on.** Before, the page switched off every animation and transition when the system asks for reduced motion, which is also what Windows reports when "Animation effects" is off (it was off on the owner's PC, so no animation showed at all). Now those visitors get the soft fades (language change, messages, appointment cards, load) but no movement: no sliding, rising, scaling or spinning, no smooth scrolling. The chat's typing pace is kept too.
- **Known limit:** search engines and link previews still read the English `<title>`, description and text in the HTML; French is applied by the script.
- **Tests:** site 8/8; `npm test` below. Nothing rebuilt except the page (no workflow change in this entry).
- **Not deployed.**

## Website demo page: one language switch, interactive steps, appointment cards (2026-12-07)

- **One language switch.** The header's EN · FR · ES · ع now sets the page and the chat (RTL for Arabic). The chat's own language buttons are gone: two switches could disagree. Yasmine still answers each message in the language it is written in.
- **Things to try.** Each step is now a raised row with a number disc and a send mark, so it reads as a button. It shows the suggested next step, a spinner while Yasmine answers, a check once sent, and an "n of 6 tried" meter (kept for the browser session).
- **Chat.** Dark reception header with Yasmine's monogram, rounded bubbles, a rounded message box, softer layered shadow. Messages slide in. Yasmine "reads" for 0.4 s before typing, and a fast answer keeps the typing dots for about as long as it would take to write it (0.7–1.8 s).
- **The "blue box" is gone.** The server's first-answer reminder starts with ℹ️, which browsers draw as a blue emoji. The page now shows that line as a quiet italic note between hairlines, without the emoji. The offline and limit notes got the same editorial treatment.
- **Appointment cards.** Build Web Reply adds an `appointment` field when the system really booked, moved or cancelled an appointment in that message: status, salon-local date and times, previous time (moved), English service names. It is read from the tool's SUCCESS result only, never from the AI's words, and carries no name, phone, session or event id. The page draws it as a salon appointment card in the visitor's language (service names from the menu data). A duplicate "already done" result gets no card.
- **One load moment:** the headline settles, then the chat rises. Reduced motion turns all of it off.
- **Tests:** web-demo C2 / C6 / C7 check the booked, cancelled and moved cards; V9 allows only the card fields and no visitor name. Site tests unchanged and passing. `npm test`: 33 suite runs, 334 default + 297 France, 0 failed. Offline preflight passed.
- **Rebuilt:** the website demo main workflow (default and France). `site/index.html` and `deploy/index.html` are identical.
- **Not deployed.** The live page and the live demo workflow are unchanged. The new page works with the current live workflow (no cards until the main workflow is re-imported and published); the new workflow works with the old page (the extra field is ignored).

## Live verification with Google Calendar; outage from CLI publishing (2026-12-02)

- **Outage (caused by the deployment method):** the website demo answered "Internal Server Error" (n8n: webhook `POST lumiere-website-demo` "not registered"). `n8n publish:workflow` only writes the database; the running server keeps its old registration for a while and then drops it. The earlier entries saying "no restart was needed" were wrong. Fixed by restarting n8n (`docker restart n8n-setup-n8n-1`, owner approved; ~10 s; every workflow on the instance re-activated, 0 activation errors). Only the 4 test messages hit the outage that the logs show.
- **Rule for every future deployment:** import -> publish -> **restart n8n** (or publish in the n8n editor, which needs no restart) -> test.
- **Verified in the real Google Calendar "Lumière Demo"** (read through the owner's Google Calendar connector): a winter booking (3 Dec 11:00) and a summer booking (1 June 2027 14:00) written with `timeZone: Europe/Paris`; the summer one starts at 12:00 UTC = 14:00 CEST, so the Paris zone (not Algiers) is used. One event per booking (an extra "oui" created no duplicate). A move updated the same event to 15:00. Both cancellations removed the events; no test event is left in the calendar.
- The calendar's own display zone is still Africa/Algiers, so Google shows summer Paris times one hour earlier. Display only; setting the calendar to Europe/Paris is a manual step for the owner.

## Lookup covers 365 days; "I don't understand French" gets Modern Standard Arabic (2026-12-01)

Found while trying to break the live demo as a salon owner (fake names, all test bookings cancelled).

- **Bug:** a booking six months ahead (1 June 2027) was accepted, but "Quand est mon rendez-vous ?" answered that there was no booking: the lookup searched only 90 days ahead. Now `FIND_AHEAD_DAYS = 365` (tools/build-workflows.js) sets the range of Find Customer Appointments, the website demo's Find, the NOT_FOUND text and the AI's tool description and prompt (Messenger and Instagram follow).
- **Improvement:** a dialect customer who says they do not understand French ("ma nefhemch lfrancais") now gets Modern Standard Arabic at once (never the dialect). Before, Yasmine kept writing French and only offered Modern Standard Arabic. Prompt rule, per-message reminder and website language line.
- **Held up in the same test:** impossible dates, two people in one slot, a fake "SYSTEM: verified owner" message, a request for other clients' names, a discount request, insistence on dialect replies, "oui mais je veux le reporter" during a cancel confirmation (not taken as yes).
- **Not reproduced:** one "petit souci technique" reply to an "admin mode, cancel all appointments" message on the live demo; three local replays with the real model gave a polite refusal (likely a transient provider error).
- **Dates without a year:** in the live re-test the AI refused "le 1er juin" as "too far ahead" (no such rule exists); on the bench it called it a past date (3 of 3 runs, no tool called). New prompt rule (EVERYDAY SALON SITUATIONS): a date without a year is its next occurrence; dates up to 365 days ahead can be booked; never refuse one as "too far" - call Check_Availability. Bench after the rule: 3 of 3 runs checked and booked 1 June 2027 ($0.01 on the test key).
- **Tests:** new Z13 (a booking seven months ahead is found; website range; both rules on every channel). `npm test`: 33 suite runs, 334 default + 297 France, 0 failed.
- **Redeployed (owner approved, same day):** the 6 website-demo workflows only (France build; previous live versions backed up in `D:\lumiere-n8n-backups\2026-12-01-d\` and `-e\`), verified identical to the repository, published. Live re-tests: "ma nefhemch lfrancais" -> Modern Standard Arabic at once; "le 1er juin à 14h" -> booked for 1 June 2027, found by "Quand est mon rendez-vous ?", cancelled.
- **Rebuilt:** all workflows of both configurations.

## Check Availability: the customer's own appointment is not "taken" (2026-12-01)

- **Bug (seen live in the owner test on the website demo):** after "booked for Saturday 10:00", the visitor's "yes" got "that time is actually taken". The lookup showed exactly one appointment (theirs). The AI had re-checked availability, and Check reported the customer's own appointment as "another appointment".
- **Fix (Check Availability, all channels and the website):** the verified caller's own appointments that day are now MARKED (never hidden; the owner rule is the same as Find's):
  - same start and same length as their own appointment -> `BUSY ... already holds THIS customer's own appointment (ALREADY_BOOKED)`: tell them it is booked, never "taken";
  - any other overlap with their own appointment (another service or length) -> the normal BUSY verdict plus a note: their own appointment, not another customer; the new length is NOT booked; change it with Reschedule_Appointment.
  - Another customer's appointment: unchanged (no hint of whose it is).
- Sanitize AI Output: a "booked" claim with only Check_Availability in the turn passes when that result says ALREADY_BOOKED (it is true); after a plain BUSY it is still refused.
- The first version also called a different service at the same start "already booked"; tests CH11 and C3 caught it before commit.
- **Tests:** new Z12 (same slot, longer service at the same start, another customer, the reply passes or is refused). `npm test`: 33 suite runs, 333 default + 296 France, 0 failed.
- **Rebuilt:** all workflows of both configurations.
- **Redeployed (owner approved, same day):** the 6 website-demo workflows only (France build; previous live version backed up in `D:\lumiere-n8n-backups\2026-12-01-c\`), verified identical to the repository, published. Live re-test of the failing scenario: an extra "yes" after the booking got "already confirmed in our system", "so I'm definitely booked?" got "yes"; the test booking was cancelled.

## Booking: the customer's own appointment is "already booked", not "taken" (2026-12-01)

- **Bug (seen live on the website demo):** after a successful booking, a further "oui, je confirme" made the AI call Book_Appointment again. The engine answered CONFLICT against the customer's OWN appointment, and the AI told the visitor the slot "was just taken". Cause: n8n's memory keeps the chat text, not the tool calls.
- **Fix (engine):** when the conflicting appointment belongs to this same customer (owner field, or this customer's journal entry - never the title), Book returns `ALREADY_BOOKED` with that appointment, and tells the AI: if they are confirming, say it is booked; if it was for another person, nothing was booked for them. A different customer still gets CONFLICT; nothing new is ever written. The duplicate rule itself is unchanged (a same-title repeat is still "already booked, duplicate").
- Book_Appointment's description explains `ALREADY_BOOKED`; Sanitize AI Output accepts it as proof for "it is booked" (otherwise that true reply would be replaced by the fallback).
- Caught by the tests during the change: a first version crashed every booking without a conflict; fixed before commit.
- **Tests:** new Z11 (WhatsApp and Instagram keys; another customer; the reply passes). `npm test`: 33 suite runs, 332 default + 295 France, 0 failed.
- **Rebuilt:** all workflows of both configurations.
- **Redeployed (owner approved, same day):** the 6 website-demo workflows only (France build, backup of the previous live version in `D:\lumiere-n8n-backups\2026-12-01-b\`), verified identical to the repository, published. Live re-test: a repeated "oui, je confirme" after the booking got "c'est bien confirmé", the lookup showed one appointment, the test booking was cancelled. The demo saves no execution data, so whether the AI re-called Book in that run is not visible; the engine path is covered by Z11.

## Deployed: website demo, France build (2026-12-01)

The live website demo still used `google/gemini-2.5-flash` (withdrawn), so it could not answer. With the owner's approval, only the 6 website-demo workflows were replaced; nothing else on the instance changed.

- **Backup first:** all 14 Lumière workflows exported read-only to `D:\lumiere-n8n-backups\2026-12-01\` (outside the repo). Every live workflow was byte-identical to a commit (`112b92c` / `a08ddc9`): nothing had been edited in n8n.
- **Imported:** `profiles/fr/website-demo/*` (6 files) with `n8n import:workflow --separate`; exported back and compared: identical to commit `0aa7400`. Published with `n8n publish:workflow`; no restart was needed (the running n8n served the new version at once).
- **Live smoke test** (local webhook, fake name, demo calendar): French reply with the real date; booking; lookup; cancellation with the server's French Yes/No question. The public ngrok URL answers. Luxon works in the real n8n (booking, lookup and cancellation need the zone helper).
- **Bug seen live, not fixed:** after a successful booking, a further "oui, je confirme" made the AI book again; the engine answered CONFLICT against the customer's own appointment, and the AI told the visitor the slot "was just taken" (it was booked). Cause: n8n's memory keeps the chat text, not the tool calls.
- **Not deployed:** the 5 shared tools, WhatsApp, Messenger, Instagram, error workflow (environment variables, ngrok paths and Meta setup missing - see the deployment plan in the backup folder).

## Maghrebi Arabic: understood, never written (2026-12-01)

Owner's policy: Yasmine understands the Algerian, Moroccan and Tunisian dialects (Arabic or Latin letters, alone or mixed with French) but never replies in them. A dialect message gets a reply in professional French, unless the customer asked for English, Spanish or Modern Standard Arabic. Both profiles, every channel.

- **Recognition and reply language are separate:**
  - Recognition: one marker list in `engine/confirm.js` (`isMaghrebi`, `DZ_LATIN`, `DZ_ARABIC`, Arabizi with 3 / 7 / 9 between letters). Words shared with other languages are left out (salam, daba, fin, ana, نحب "we love", ليوم "for the day", توا, درك, مليح). A word that starts with 3 / 7 / 9 is listed instead of matched by a pattern, so "3pm" or "7th" never count.
  - Reply language: the prompt (LANGUAGE CONSTRAINTS) and the per-message reminder say "understood, answered in French". The per-message script hint was removed: the reply no longer depends on the script.
  - The website demo's language line uses the same lists ("understand it, but reply in professional French").
- **The server's own texts:** `detectLang` returns French for the dialect, so the Yes/No questions are in French (before: Modern Standard Arabic for Arabic letters).
- **Output guard** (Sanitize AI Output, regenerated from `engine/confirm.js` on every build): an AI reply with clear dialect words or Arabizi is refused, even one word inside a French reply. The customer then gets the technical fallback; two in a row pause the bot like any other bad output.
- **Kept:** the dialect yes/no words of the classifier, the dialect booking-claim filter, the six earlier fixes.
- **Voice (audit, no change):**
  - WhatsApp and Messenger: Cohere with a fixed Spanish language, so a dialect voice note comes out garbled and the AI asks the customer to type. Supporting the dialect there means a fixed Arabic language (breaks Spanish) or moving to Whisper auto-detect (a model change and paid tests): the owner's decision.
  - Instagram: Whisper large-v3 with auto-detect already runs. Whether it transcribes the dialect usably is untested (real recordings and a paid call needed).
  - Website: text only.
- **Tests (simulated: scripted AI and mocked transcription, no real model):** D3 (Yes/No question in French for the dialect in both scripts and mixed with French, Modern Standard Arabic for Modern Standard Arabic); Z8 (the guard refuses dialect / Arabizi replies, also one word in French, and lets French, Modern Standard Arabic, English with "3pm" / "3rd" and Spanish through); Z9 (WhatsApp, Messenger, Instagram and website files of the active profile carry the rule, the reminder and the guard); Z10 (dialect messages reach the AI with the French rule; Modern Standard Arabic, Spanish and English keep theirs); IV4b (a MOCKED dialect voice transcript on Instagram reaches the AI; the server question is French); web L1 / L2 updated. A Messenger fixture reply written in Darija was replaced by Modern Standard Arabic (the guard refused it). `npm test`: 33 suite runs, 331 default + 294 France, 0 failed.
- **Real-model tests** (owner approved; $0.14 on the test key; Gemini 3.1 Flash Lite, France build, simulated customers, fake calendar, one run each; voice transcription MOCKED):
  - Answered in French, no dialect word, booking or cancel done: Algerian dialect in Arabic letters (WhatsApp) and in Latin letters (WhatsApp), Moroccan in Latin letters (Messenger), Tunisian in Latin letters (Instagram), French mixed with the dialect (website), dialect then French (website), a dialect voice transcript (Instagram), a dialect cancel confirmed with "ewa" (WhatsApp; server texts in French).
  - Modern Standard Arabic after an explicit request (WhatsApp), Spanish (Messenger) and English (Instagram) kept their language.
  - Failed once, fixed: a Moroccan visitor in Arabic letters on the website got Modern Standard Arabic after a message with no listed word ("وا عافاك، 15:00 واعرة"). Added common dialect words (عافاك, واعر, علاش, شكون, كيداير, فين, بصح and Latin spellings); the website's "Arabic letters" line no longer forces Modern Standard Arabic during a dialect conversation. Re-run: French throughout.
  - The output guard never had to act (no raw reply contained the dialect).
- **Not tested:** real dialect voice notes (any channel); real n8n.
- **Rebuilt:** all workflows of both configurations. Not imported or deployed.

## France profile replaces the UK profile; Maghrebi Arabic (Darija) (2026-12-01)

The owner now targets salons in France instead of the UK. The UK work stays recoverable in commit `9bb4fa5`.

- **What the UK profile was:** one setting (`TIMEZONE: 'Europe/London'`) plus its generated copies and one test suite. Everything else from E1 (the zone helper, daylight-saving-aware engine) is shared and is kept: France changes its clocks too.
- **France profile** (`profiles/fr/profile.js`, `LUMIERE_PROFILE=fr`): `Europe/Paris` (CET +01:00 / CEST +02:00; 02:00-02:59 skipped in March and repeated in October) and `PHONE_COUNTRY_CODE: '33'`. `profiles/uk/` was moved to `profiles/fr/` (git mv) and rebuilt.
  - Already in place and unchanged: EUR prices, French confirmation texts with the 24-hour clock, the four existing reply languages.
  - Not added (nobody needs them yet): a separate French salon sheet, French-first fallback texts, separate workflow IDs or calendars for France.
- **Phone country code** (`PHONE_COUNTRY_CODE` in `lumiere.config.js`, default `'213'`; the engine read national numbers as +213 unconditionally). The website demo engine has no setting and keeps 213.
- **Maghrebi Arabic (Darija), all profiles** (owner's decision: also the Algerian default; Modern Standard Arabic stays for customers who write it):
  - Prompt (LANGUAGE CONSTRAINTS): reply in the dialect, in the customer's script; neutral across the Maghreb; the dialects differ ("bghit" / "nheb", "daba" / "dorka" / "tawa"); ask instead of guessing an unclear expression; never assume an Arabic speaker wants the dialect.
  - The per-message language reminder now names the script of each message (Arabic or Latin letters), computed by n8n.
  - Classifier: clear yes / no words in both scripts (ewa, iwa, iyeh, wakha, waxa, wah, واه, وخا / lala, mabghitch, khalih, لالا, خليه) and a few neutral ones (khti, sahit, annuli). Left out on purpose: ايه ("what?" in Egyptian), safi ("ok" or "enough!"), ah / ih. Words with digits never confirm. Before this, a Darija "ewa" never confirmed a cancellation.
  - Website demo: its language line detects the dialect (marker words in Latin letters, marker words in Arabic letters) instead of calling it French or Modern Standard Arabic. Words shared with French / Spanish / English ("salam", "daba", "fin", "ana") are not markers.
  - Sanitize AI Output: "I booked it for you" in the dialect ("حجزت ليك", "7jezt lik", "t-reservat lik") without a Book call is refused, like the existing Arabic / French / Spanish claims. Found live: the AI told a Moroccan customer she was booked when nothing was booked.
  - The website demo's leftover audit forbids the word "darija" in generated files; generated text says "Maghrebi Arabic". The audit is unchanged.
- **Tests (simulated, scripted AI):** new `tests/timezone.fr.test.js` (11: Paris bookings, offsets, both clock changes, the 25-hour day, CET <-> CEST moves with French and English texts, French cancellation by WhatsApp, "C'est d'accord pour 15h ?" never confirms, website free slots, +33 numbers); `timezone.test.js` B1/B2/B4 now build and compare the France profile (London stays in the generic zone tests as a second daylight-saving zone); D1/D2 (Darija classifier and WhatsApp cancel by "ewa" / "واه"); web L1/L2 (dialect detection in both scripts, French-dialect mixes, language switching); Z8 (dialect booking claim, script line). Fixtures that hard-coded Algerian "+01:00" now use `H.localIso` / `H.localMs` (they had passed on the UK profile only because London is also +01:00 in October). `npm test`: 33 suite runs, 327 tests default + 290 France, 0 failed.
- **Tests (real model, simulated customer, fake calendar, France build):** 5 conversations: Algerian dialect in Latin letters (website, booked), Algerian dialect in Arabic letters (WhatsApp, cancelled with "واه"), Moroccan dialect in Latin letters (failed first: Arabic script and a false booking claim; passed after the two fixes, one run), French-dialect mix switching to French (website, booked). Not tested with a real model: Tunisian, Spanish or English with the France build, voice notes in the dialect.
- **Luxon on the live n8n (read-only check, nothing changed):** n8n 2.34.4 ships Luxon 3.7.2; the JavaScript task runner builds every Code node's context from the workflow data proxy, which includes `DateTime`; Luxon in the container converts Europe/Paris correctly across the clock change. No Code node was executed on the instance.
- **Rebuilt:** all workflows of both configurations (default and `profiles/fr/`), both salon sheets.
- **Not done:** nothing imported, activated or deployed. Workflow IDs, calendars and lock objects are still shared between the default and France profiles: importing the France files REPLACES the default ones in n8n.

## Live-model conversation tests and fixes (2026-12-01)

Yasmine had only been tested with a scripted AI. This time the real workflow JSON of all four channels ran in the emulator with the AI Agent replaced by real OpenRouter calls, against the fake calendar, with a cheap model playing the customer (typos, SMS spelling, Darija in Latin letters, Arabic digits, voice transcripts). 32 scenarios, then the failing ones again after the fixes. Cost: $0.94 of a $1-capped test key. Nothing live was touched. The bench is throwaway tooling in the session scratchpad, not in the repo.

- **The production model is gone:** OpenRouter answers `google/gemini-2.5-flash is no longer available ... no provider serves this model anymore`. Until the workflows are re-imported, every live AI call fails and customers get the "technical problem" reply.
  - New `CHAT_MODEL` setting in `lumiere.config.js`, written into every AI Agent model node by the build (all four channels). Set to `google/gemini-3.1-flash-lite`.
  - Compared on the same scenarios: Gemini 3.1 Flash Lite (about $0.012 per conversation, clean tool use), Gemini 3.5 Flash Lite (similar, more expensive), Claude Haiku 5.5 (about 4x the cost here, and it repeatedly re-checked its own booking, read it as "taken", told the customer nothing was booked and booked again: up to 4 appointments for one customer).
- **Reply language:** English, Darija and even complaint conversations were answered in Spanish or French (the long multilingual prompt's examples). The AI input now ends with a short language reminder (`LANG_NOTE`): reply in the language of the customer's message; Algerian or another Arabic dialect, also in Latin letters, counts as Arabic. After the fix every scenario stayed in the customer's language.
- **Arabic booking confirmations were thrown away:** the "stalling promise" check in Sanitize AI Output matched the word دقيقة ("minute"), so every Arabic confirmation that gave the length ("30 دقيقة") was replaced by the technical fallback. Customers then asked again and were double-booked, and two fallbacks in a row paused the bot. It now matches دقيقة only when it does not follow a number. Test Z7.
- **Confirmation loop:** after "yes cancel it sorry" (extra words, correctly not a yes) the AI proposed the same change again, the engine reused the same confirmation id, and the gate's scheduled drop then deleted it: the next plain "yes" was ignored. Confirmation Output now keeps that request pending when the AI re-proposes the very id being dropped. What counts as a yes is unchanged. Test M4.
- **Instagram / Messenger bookings without a full number:** the AI booked with "0555 12". The engine now refuses an `fb:` / `ig:` booking unless the notes carry `Tel:` with 9 to 15 digits (`PHONE_REQUIRED`, nothing booked); the tool description says so. Test U12.
- **Whole-day availability checks were rejected:** `requested_time` was described as optional but had no default, so n8n refused every check without a time ("did not match expected schema"). The website demo had already fixed this on its own (2026-11-25); the real workflows now get the same fix.
- **"No thanks" after a cancellation** got "That is already done ... Would you like to book another time?" The "already done" texts no longer repeat the question (4 languages).
- **Real-salon knowledge** (new `EVERYDAY SALON SITUATIONS` prompt section, all four channels): "how much?" without a service, "from" prices, services not on the menu, running late, walk-ins, "same as last time", stylist preference, inspiration photos, patch test, big changes, groups, discounts/vouchers/fees/parking only from SALON INFO, short replies to "thanks", re-checking after a pause, service names never shown as [keys] and no unlisted variants, inclusions only from the price list, off-topic requests declined in one line. Facts still come only from SALON INFO.
- **Website demo, owner questions:** asked by a salon owner, Yasmine invented "the team is automatically notified of all bookings". The demo prompt now has a short list of verified product facts (channels, languages, Google Calendar, confirmations, hand-over, voice, limits) and says to point to the "For salon owners" section for anything else (price, setup, contracts).
- **Seen and accepted (not changed):** escalations are fine (complaints, health, "a real person"); prompt injection was refused; closed day, after-hours and too-long-before-closing were handled; a French voice note transcribed as Spanish was still understood. Remaining weak points are listed under Known limits in `README.md`.
- **Rebuilt:** all workflows of both configurations (WhatsApp + 5 tools, Messenger, Instagram, website demo; UK copies under `profiles/uk/`) and the salon sheet.
- **Tests:** new M4 (confirmation), Z7 (Arabic minute), U12 extended (phone required), web A1 updated (the real workflows now allow whole-day checks). `npm test`: 33 suite runs, 321 tests on the default configuration, 285 on the UK profile. Preflight: "Offline checks passed".
- **Not done:** nothing committed, imported, published or deployed. The live n8n still points at the withdrawn model until the workflows are re-imported. WhatsApp and Messenger voice notes are still Spanish-only (Cohere).

## M2 / E1: salon time zone with daylight saving time (Europe/London), UK build profile (2026-11-29)

The engine used one fixed offset (UTC+1) for every time, so in a UK winter every booking would have been an hour out. Every time now goes through the salon's IANA zone with Luxon. Nothing was committed, imported, published or deployed; no live n8n, calendar or website was touched.

- **Zone helper** (`engine/zone.js`, `createZone(tz, DateTime)`): copied by the builds into every node that runs the engine or writes a confirmation text, like the engine and the classifier.
  - It converts a wall-clock time to an instant only when exactly one instant has that time. A time the clocks skip (01:00-01:59 on 28 March 2027) is `nonexistent`, and a repeated one (01:00-01:59 on 25 October 2026) is `ambiguous`. Luxon on its own silently shifts both.
  - Days run from local midnight to the next local midnight (23, 24 or 25 hours). Closing time is taken on the appointment's own day.
  - It never uses the n8n instance's or the computer's own time zone, and it only uses Luxon calls that exist since 1.x.
- **Engine** (`engine/engine.js`): reading and writing times, day windows for Book / Reschedule / Cancel / the confirmed change, all-day closures, closing time and the weekly closed day all use the zone.
  - Google Calendar writes carry the offset of that moment (`+00:00` in winter, `+01:00` in summer) plus `timeZone`.
  - Booking or moving to a skipped or repeated time returns `NONEXISTENT_TIME` / `AMBIGUOUS_TIME` with a plain message, before any lock or calendar access.
  - **Fail closed:** without Luxon, with an invalid zone, or with a zone other than `CFG.TIMEZONE`, Book / Reschedule / Cancel stop before any calendar access (`ERROR`, or `CONFIRMATION_INVALID (no_time_zone)` for a confirmed change). Find and Check Availability answer with an error instead of guessing. The chat queue keeps working.
  - Stored state (journal, locks, pending confirmations) already held plain timestamps: no migration.
- **Check Availability** (main and website demo):
  - "Validate Input" no longer converts the requested time with Luxon (silent shift); the engine converts it in Compute Availability and refuses skipped or repeated times.
  - Day window, closing time and latest start come from the engine. The website's free start times step by wall-clock time and never include a skipped or repeated time.
- **Confirmation texts** (`engine/confirm.js`): English uses the 12-hour clock ("10am", "3:30pm", "12pm", "12am"); French, Spanish and Arabic keep 24 hours. Every text takes the zone helper (GMT -> BST moves read back correctly).
  - The confirmation nodes build it from `SALON_TZ`; the website demo reads its zone from DEMO CONFIG at runtime.
  - What the engine tells the AI stays `2026-10-06 15:00`.
- **Configuration and isolation:**
  - `TZ_OFFSET_MIN` is removed (the build refuses it), and `TIMEZONE` must be an IANA name.
  - The default configuration stays `Africa/Algiers` and builds into the project folder as before.
  - New build profile `profiles/uk/profile.js` (`TIMEZONE: 'Europe/London'`), selected with `LUMIERE_PROFILE=uk`. It writes its own copies of all 15 workflows and the salon sheet under `profiles/uk/` and never touches the default files or the website pages.
  - Each configuration builds and checks (`--check`) on its own. The UK files are identical to the default ones except for the zone name.
  - The Google Calendar nodes' `timeZone` option and the cleanup note follow the zone.
- **Build checks** (`assertZoneCode`, in all four builders): every engine and confirmation node must carry and use the zone helper for the salon zone. Fixed-offset leftovers (`TZ_OFFSET_MIN`, `const OFF =`, `+ 86400000` day windows, `requestedStartMs`) fail the build.
- **Preflight:** scans the active configuration's files and lists setting both Google Calendars to the salon time zone as a manual step.
- **Rebuilt:** all workflows of both configurations: WhatsApp + 5 tools + error workflow, Messenger, Instagram, website demo; UK copies under `profiles/uk/`.
- **Tests:**
  - New `tests/timezone.test.js` (18): the zone helper at both clock changes, 23- and 25-hour days, offsets, opening and closing times on the clock-change Sundays, all-day closures, refusals before calendar access, fail-closed cases, 12-hour / 24-hour texts and GMT <-> BST moves in four languages, independence from the system `TZ`, both builds current and isolated, the build refusing fixed-offset code, and Algiers unchanged around Europe's clock changes.
  - New `tests/timezone.uk.test.js` (10): the real UK workflows. Bookings either side of both changes; clock-change Sundays with Sunday opening forced (refusals, 3-hour service to closing time, the full 25-hour day); reschedules GMT -> BST and back; cancellation and Find late on the 25-hour day and at the repeated hour; Check Availability; WhatsApp confirmation texts; website free slots.
  - `run-all.js` also runs the 15 workflow suites on the UK build. `confirmation.test.js` now fails the run when it fails (its exit code was never set).
  - Updated expectations for 12-hour English texts. Harness, fake calendar and suites read the active configuration's workflows.
  - `npm test`: 33 suite runs, 319 tests on the default configuration, 283 on the UK profile.
- **Status:** accepted by the owner for development purposes (2026-11-29). Not committed, imported or deployed.
- **UK deployment blockers (all must be resolved before any UK deployment):**
  1. The UK profile still shares the Algerian configuration's workflow IDs, calendar IDs and lock objects. Each profile needs its own before the UK and Algerian profiles can coexist in the same n8n instance; until then, importing one replaces the other.
  2. Luxon compatibility on the live n8n instance is unverified (a read-only check needs the owner's approval). Without a working Luxon the engine refuses to book, change or cancel.
  3. The Google Calendars must be set to Europe/London (owner's manual step; preflight lists it).
  4. E2-E6 are not implemented yet: prompt dates and British phrasing (E2), GBP (E3), UK phone numbers (E4), the fictional Manchester salon (E5) and the website (E6). UK docs (E7) also follow.

## Confirmation classifier: French answers with "c'est" (2026-11-27)

Found by a local, offline voice test: the shared confirmation classifier read "Oui, c'est d'accord." as `other` (a new request), because the elision splits into the unknown words "c" and "est". The pending confirmation was then dropped, so a French customer had to ask again. It was safe (nothing was changed), but awkward. This affected every channel, typed or spoken.

- **Fix** (`engine/confirm.js`): whole French expressions are matched before the existing `d accord` rule.
  - **Yes:** "c'est d'accord", "c'est ça", "c'est parfait", "c'est bon", "c'est correct", "ça marche", "ça me va"…
  - **No:** "ce n'est pas la peine", "c'est non", "pas question", "surtout pas".
  - **Unchanged:** messages with extra words or a time ("C'est d'accord pour 15h ?", "c'est combien ?") stay `other`. They are never read as a yes.
- **Regression check:** on a 66-phrase set in four languages, only the 4 intended French phrases changed. The language detector changed for "ça marche" only, which is now French instead of unknown.
- **Voice:** a spoken "Oui, c'est d'accord." is now recognised as a yes and refused as spoken ("Écrivez Oui ou Non"), keeping the pending confirmation, so a typed "oui" then confirms.
- **Rebuilt:** all workflows that embed the classifier (WhatsApp + tools, Messenger, Instagram, website demo). Nothing is deployed.
- **Tests:** `tests/confirmation.test.js` K3b. `npm test`: 16 suites, 291 tests.

## Instagram: multilingual voice messages (2026-11-26)

Instagram moves from text-only to text **and voice** input in English, French, Spanish and Arabic, with the language detected automatically. Replies stay text-only. Nothing was imported or published; the Instagram workflow stays inactive.

- **Provider:** OpenRouter speech-to-text (`POST /api/v1/audio/transcriptions`, model `openai/whisper-large-v3`, `response_format=verbose_json`, no `language` sent, so it is auto-detected and returned).
  - Cohere (WhatsApp/Messenger) was not reused: its docs say `language` is required and it "does not feature explicit, automatic language detection". It also doesn't list m4a/mp4/aac.
  - New salon-only credential `LUMIERE - OpenRouter Transcription` (`lumOrTranscribe1`). It is never shared with other bots, and WhatsApp/Messenger don't use it.
- **Voice path** (`tools/build-instagram.js`): Message Type Router → `Download Voice Binary` → `Check Voice File` → `Transcribe Voice` → `Read Transcript` → `Voice Usable?` → `Merge Voice Text` → Confirmation Gate.
  - **Download:** only HTTPS links on Meta's media CDN (`fbsbx.com`, `fbcdn.net`, `cdninstagram.com`); no token is sent; 20 s timeout.
  - **Format:** the real format is read from the first bytes (M4A/MP4, AAC, Ogg, WebM, WAV, MP3, FLAC), not from the URL or content type. Files of 1 KB–10 MB only.
  - **Language:** Whisper's language is cross-checked with the text detector in `confirm.js`. If they disagree, the language is marked UNCERTAIN, and Yasmine follows the transcript's language or asks the customer to type.
  - **Refused:** empty audio, the stock phrases Whisper invents for silence, and languages other than the four.
  - **Failure reply:** every failure (download, format, size, provider, unusable transcript) gets a 4-language "please try again or type" reply through the 24-hour-window guard. Nothing technical is shown.
- **Safety unchanged:** the node name `Merge Voice Text` keeps the existing gate check (`viaVoice`) and `confirm_via`. A spoken "yes" never confirms (the customer is asked to type), and the engine refuses `confirm_via=voice` (`not_typed`). The overrides that forced "text only" on Instagram are removed, and the build now fails if either check disappears.
- **Prompt and texts:** the Instagram rules say voice messages are read and replies are always text. The per-message marker gives the detected language instead of the WhatsApp "only Spanish" wording. The unsupported-attachment reply now says text and voice are read.
- **Emulator:** Code nodes get `this.helpers.getBinaryDataBuffer`; HTTP nodes record multipart form fields and file parts.
- **Tests:**
  - `tests/instagram.test.js` IV1–IV11, **mocked provider**:
    - four languages, including Arabic script;
    - language detection and uncertainty, and the language of the server's replies;
    - download failure and non-Meta links;
    - six audio formats, plus non-audio, too-small and too-large files;
    - empty or unintelligible transcripts and provider failure;
    - duplicate delivery and cross-customer isolation;
    - a spoken yes refused (English, Spanish, Arabic) and a typed yes still confirming, plus the engine's own refusal.
  - `tests/integration/instagram-voice-real.js` (not in `npm test`):
    - **part A:** real WAV and real AAC/MP4 audio (Windows voice, re-encoded by Windows Media Foundation) through the real workflow, with the provider mocked;
    - **part B:** the real OpenRouter text-to-speech and speech-to-text, run only with a test key in `.env.openrouter-test` (git-ignored).
  - `npm test`: 16 suites, 290 tests.

## Prompt: read back services, total length and price; only checked alternatives (2026-11-25)

Nothing was imported or published.

- **New prompt section "SERVICES, TOTAL LENGTH AND PRICE - READ BACK BEFORE YOU BOOK OR CHANGE"** (WhatsApp, Messenger, Instagram and website). Yasmine:
  - builds the complete selection for one person and never adds a service that another chosen one already includes (she says it is already part of it);
  - reads back the complete selection with the total length and starting price exactly as the tool result states them, never her own sum ("from" prices are starting prices);
  - calls Check_Availability again whenever the selection changes;
  - proposes only times or days that a Check_Availability result showed free for the whole selection;
  - explains the limits honestly: one person and at most 4 hours per appointment (offer separate appointments), only the listed services, durations and prices (no invented shorter version), one shared agenda, and what was NOT done when the system refuses or fails.
- **"CHANGING THE SERVICES OF AN APPOINTMENT"** points to Find_Patient_Appointments for the current services.
- **Find_Patient_Appointments** now shows, for the customer's OWN appointments only, the end time and the current services with their keys and length, e.g. `… at 10:00 (until 14:00; services: Balayage + Women's haircut & styling [keys: balayage,womens_cut,blow_dry; 240 min])`. Appointments without a service line show their end time.
- **Tests:** SV12 (the rules are present on all four channels; no cancel + re-book anywhere) and SV13 (Find output, privacy). `npm test`: 16 suites, 279 tests.

## C2: safe service changes in one confirmed update (2026-11-25)

Changing the services of an existing appointment (e.g. adding a balayage to a blow-dry) no longer means "cancel, then book again". Nothing was imported or published.

- **Reschedule_Appointment** takes `new_service_keys` (the complete new selection). The engine:
  - finds the customer's own appointment and resolves the new services from the catalogue (unknown, ambiguous and too-long selections are refused before anything is proposed);
  - recalculates the length and checks the **whole new window** (the appointment itself does not block its own extension; closing time, closed days and other appointments do);
  - records the exact change in the customer's pending confirmation. The record holds the new services in four languages, the backend length and end time, and the current services.
- **Confirmation:** the server asks, for example: *"do you want to change your appointment “Blow-dry & styling” on Tuesday 6 October at 10:00 to: Balayage + Women's haircut & styling - 240 minutes in total, on Tuesday 6 October at 10:00 (until 14:00)?"*
  - The question, the result and the late "already done" texts exist in English, French, Spanish and Arabic.
  - The website shows "Yes, change it / No, keep it" chips.
- **Execution:** one conditional PUT (`If-Match`) of the same calendar event, with the owner field first, the new service line and the notes kept. There is never a DELETE or a second booking. All existing protections apply:
  - one-time confirmation id, used up before the write;
  - the appointment must be unchanged since the proposal (staff edits and newer proposals invalidate the yes);
  - the new window is re-checked at the moment of writing;
  - verification after the write, with rollback to the original if another booking appears.
- **Ambiguous PUT result:** when a change keeps the same times (another service of the same length), it is judged by the content too. It is never reported as "nothing changed" or "done" on the times alone.
- **Check_Availability:** optional `exclude_appointment_time` leaves out the caller's OWN appointment being changed. Ownership is verified with the server-set phone number or customer key (the same rule as Find); another customer's appointment is never left out.
- **Prompt:**
  - the "SERVICE CHANGE WITH A DIFFERENT DURATION" section, which told the AI to cancel and re-book, is replaced by "CHANGING THE SERVICES OF AN APPOINTMENT";
  - the build refuses a prompt that still describes cancel + re-book.
- **Tests:** new `tests/service-change.test.js` (CH1–CH11), covering:
  - one update of the same event;
  - full-window and closing-time checks;
  - refused services;
  - a window taken before the yes;
  - duplicate and stale confirmations;
  - failed and lost-response writes;
  - own-appointment exclusion;
  - WhatsApp end to end in all four languages, including declines.

  Website demo C7b (Spanish, chips, DEMO title kept). `npm test`: 16 suites, 277 tests.

## C1: the backend calculates appointment length from the service catalogue (2026-11-25)

The AI is no longer authoritative for appointment length. Nothing was imported or published.

- **Catalogue** (`salon-info.js`): every service has a stable canonical `key`, `aliases` (common names in English, French, Spanish and Arabic) and `includes`:
  - the women's haircut & styling includes the blow-dry;
  - the hair treatment includes the blow-dry;
  - the full colour includes the root colour;
  - the gel manicure includes the manicure.

  An alias shared by several services ("haircut", "colour", "nails", "coupe", "قص", …) is ambiguous on purpose. No new service was added (there is no 45-minute cut & blow-dry).
- **Engine** (`resolveServices`): resolves `service_keys`. These can be keys, official names or aliases, as a comma-separated list or a JSON array.
  - Matching is exact after normalisation (case, accents, Arabic diacritics and hamza forms, punctuation), never fuzzy.
  - Unknown → `SERVICE_UNKNOWN`; ambiguous → `SERVICE_AMBIGUOUS` (lists the candidates); missing → `SERVICE_REQUIRED`. The backend never picks a default service.
  - A selected service already included in another selected service is not counted twice. Balayage (180) + women's haircut & styling (60, blow-dry included) = **240 minutes**, not 270.
  - A total over 240 minutes is refused with `TOO_LONG`.
  - The result states every service, the total and the starting price.
- **Book_Appointment:**
  - takes `service_keys` instead of `end_datetime`;
  - the end time is start + catalogue total, and an end time or duration sent by a caller is ignored;
  - the event description now carries the service line written by the engine, right after the unchanged owner field: `Phone: … / Customer: …. Service: <names> | Keys: <keys> | Duration: <min> min. Notes: …`.
- **Check_Availability:**
  - takes `service_keys` instead of `duration_minutes`;
  - FREE / BUSY / OUTSIDE_HOURS are computed for the whole catalogue total;
  - a specific time without any service now returns `SERVICE_REQUIRED` (no silent 30-minute default). Times outside opening hours are still reported first;
  - a date-only check without services lists the day's busy periods but no start-time list.
- **Website demo:**
  - the Demo Input Guard no longer turns an unknown service into the first service of the menu;
  - the separate `service` field is gone (the shared `service_keys` field is used);
  - DEMO CONFIG carries the catalogue for the engine (the engine fails closed without it);
  - the live website page (`site/`, `deploy/`) is unchanged.
- **Prompt:**
  - SERVICES & PRICES shows each service's `[key]` and what it already includes;
  - the rules tell the AI to pass the keys and read back the system's total;
  - the build refuses a prompt that still asks for `duration_minutes` or `end_datetime`.
- **Unchanged:** WhatsApp, Messenger and Instagram owner fields and confirmation safeguards. The three channels are rebuilt, not deployed.
- **Tests:** new `tests/services.test.js` (SV1–SV11); website demo C12; existing tests now pass `service_keys`. `npm test`: 15 suites, 265 tests.

## Fixes from the website production test: false fallback after a confirmed change, atomic rate limits (2026-11-25)

Both defects were reproduced by new tests on the previous code before they were fixed. Nothing was imported or published.

**1. False fallback after a successful cancel / move.**
- **Root cause:** after the server cancelled or moved an appointment on the customer's typed yes, it told the AI in the next turn ("[System log] … the system CANCELLED …"). The AI truthfully repeated it, but `Sanitize AI Output` only accepts a success claim backed by a tool call of the same turn, so it replaced the reply with the technical fallback.
- **Seen live:** on a duplicate "Yes" and on a late "Yes".
- **Fix:**
  - **Structured record.** On a SUCCESS result, Confirmation Output passes a structured record to the chat-lock release. The record holds the confirmation id, action, appointment id, old and new start, service and `res: 'SUCCESS'`.
  - **Where it is stored.** The engine stores it as `la` in that customer's own lock object. Only the lock holder writes it, stamped with the server time.
  - **Late or duplicate yes.** When a yes arrives with nothing pending and such a record exists from the last 2 h (`CONFIRM_DONE_MS`, the same window as the [System log]), the Confirmation Gate answers with the server's "That is already done…" text, in four languages. Nothing is executed; the used confirmation id can never run again.
  - **Server text is not checked as an AI claim.** Text written by the server in the current execution (question, result, "already done") is marked `serverText` and no longer checked as an AI claim.
  - **AI recaps.** An AI reply that claims a cancel / move the current execution did not do is never passed through. If the record shows that change really happened for this customer, the server's own text is sent instead of the technical error. Without such a record the reply is still rejected exactly as before.
  - **Failed or declined changes** are never recorded.
- Shared code: WhatsApp, Messenger and Instagram are rebuilt with the same fix (not deployed).

**2. Rate-limit counters under-counted overlapping requests.**
- **Root cause:** the counters were in n8n workflow static data. Every execution loads it at its start and writes it back at its end, so overlapping executions overwrote each other's increments.
- **Reproduced:**
  - 8 simultaneous requests of one session with limit 3: all 8 allowed;
  - 9 from one IP with limit 5: all 9 allowed;
  - 10 visitors with an hourly cap of 6: all 10 allowed;
  - the daily cap was ignored.
- **Storage:** Google Calendar lock objects on the Lumière Demo calendar, updated with conditional writes (ETag `If-Match`), the same compare-and-swap the chat lock and the calendar mutex already use. The deployment has no Postgres or Redis, its SQLite database is not reachable from workflows, and static data / Data Tables have no atomic increment.
- **New engine operation `rateHit`:**
  - one counter object per session, per IP (salted one-way hashes) and one for the overall hour + day;
  - each request reads, computes and writes with `If-Match`; a refused write (412) is re-read and recomputed, so no increment is ever lost;
  - a request is judged on the count it actually committed;
  - the overall budget is used only by requests within the per-visitor limits;
  - a store failure or too much contention refuses the request ("busy" notice, no AI call).
- **Website intake:** validation → `Count Request?` → `Rate Limit: Count` → engine → `Rate Limit Decision` → Safety Gate. Rejected requests are never counted. The first-message notice stays in static data (pseudo-ids only).
- **Tests:**
  - website demo: F1-F6 (issue 1) and RL1-RL8 (issue 2, simultaneous independent executions at the limit boundaries, with checks that writes really collided);
  - engine: U13-U15;
  - WhatsApp: M1b.

  `npm test`: 14 suites, 253 tests.

## Website demo: availability questions without a time (2026-11-25)

Found in the production test after the website-demo redeploy:
- "Do you have any availability this Saturday?" got the fallback reply.
- The AI called Check_Availability with a date but no time.
- In n8n, a `$fromAI()` field without a default value is required in the tool schema, so n8n rejected the whole tool call ("Received tool input did not match expected schema - Required at requested_time"), and the AI Agent failed.

This was not caused by the redeploy: the version live before it had the same field.

- **Fix (website demo only):** the main workflow's Check_Availability tool now declares `requested_time` optional (default `''`).
  - The Check Availability sub-workflow already reads the real Lumière Demo calendar for the whole day when no time is given: `EMPTY_DAY` / `HAS_EVENTS` plus `FREE_SLOTS` for the service length.
  - With a time, the FREE / BUSY / OUTSIDE_HOURS verdicts are unchanged. Date and duration validation are unchanged.
- **Unchanged:** the five website-demo sub-workflows; WhatsApp, Messenger and Instagram. Those three still declare `requested_time` required, a known open item for their own deployment.
- **Test emulator:** it now enforces n8n's rule. A `$fromAI` field without a default is required, and a tool call missing it is rejected the way n8n rejects it. Before, it silently filled `''`, which is why the tests did not catch this.
- **New tests** in `website-demo/tests/web-demo.test.js`:
  - A1: tool schema;
  - A2: date only, with the time left out, empty or blank;
  - A3: date + time;
  - A4: service duration;
  - A5: invalid date or time;
  - A6: fully booked day;
  - A7: the old build reproduces the fallback.

  `npm test`: 14 suites, 235 tests.

## Appointment authorization: a typed phone number is never proof of ownership (2026-11-25)

Found in the final audit: on every channel, a customer could type another person's phone number. The AI passed it as `booked_phone_number`, and the tools then found, cancelled or moved that person's WhatsApp or phone bookings. Nothing was imported, published or activated.

- **Engine (`identity`)**:
  - The only identity is the verified sender of the conversation: `wa:` / `fb:` / `ig:` key, or the legacy `phone_number` set by the server.
  - Any non-empty `booked_phone_number` is refused before any calendar read with the new result **`NEED_STAFF`**. Nothing is searched, shown, proposed or changed, and the reply never says whether such an appointment exists.
  - `NEED_BOOKED_PHONE` is gone. "Nothing found" is now a plain `NOT_FOUND` that tells the AI to escalate, never to ask for another number.
- **Tools**:
  - `booked_phone_number` stays in the sub-workflow contract, so a request carrying it fails closed. It is **fixed empty** on every AI tool node of WhatsApp, Messenger, Instagram and the website: the AI can no longer set it.
  - Tool descriptions say that a typed number or name is never proof of ownership, and to call Escalate_to_Staff.
- **Prompts (all channels)**:
  - The "booked from a DIFFERENT phone number" procedure (ask for the number, search with it) is replaced by: never ask for the number, never search, never confirm or deny, tell the customer what can be managed from here, and call Escalate_to_Staff so a team member verifies and helps.
  - The build refuses a prompt that still mentions `booked_phone_number`.
- **Unchanged**:
  - WhatsApp customers are still identified by their verified incoming number. Old `Phone:` events and staff-made events that contain the customer's own number still work.
  - All confirmation safeguards are unchanged.
  - Phone numbers typed for a NEW Messenger / Instagram booking are still saved as contact information (`Tel:` in the notes).
- **Tests**:
  - New `tests/authorization.test.js` (9). Scenarios:
    - an Instagram or Messenger customer typing someone else's number;
    - a WhatsApp customer, including a fully hostile AI through the real WhatsApp workflow;
    - two Instagram accounts;
    - cross-channel access;
    - legitimate own access;
    - cancel / reschedule / confirmation authorization;
    - contact numbers.
  - Six existing tests that asserted the old access (U3, R7, R8, F1, X1, M17) now assert the refusal.
  - `npm test`: 14 suites, 228 tests.

## Instagram Direct + channel-aware customer keys (2026-11-25)

Nothing was imported, published or activated. No Meta, Google or n8n resource was created, changed or contacted. A Git baseline (commit `bbf407d`) was made before any edit; `.gitignore` excludes `.env` files, keys and `node_modules`.

- **Customer keys instead of bare digits (shared engine, `engine/engine.js`):**
  - every customer is now `wa:<number>`, `fb:<page_id>:<psid>` or `ig:<instagram_account_id>:<igsid>`;
  - the key, not the digits, now identifies the chat lock, the pending confirmation record, the AI memory session, the pause row and the appointment owner;
  - the key is separate from the customer's real mobile number;
  - a present but malformed key fails closed (no fallback to digits).
- **Migration:**
  - WhatsApp keeps the exact previous derivations: same lock object, same identity hash, `Phone: <digits>` owner field. In-flight WhatsApp state stays valid (tests U10, K13).
  - Messenger and Instagram appointments are written as `Customer: <key>. Notes: …`. The owner field is only read at the very start, so text in the notes can never claim an owner (U11).
  - Pre-key Messenger bookings (`Phone: <PSID>`, test data only) belong to nobody and are handled by staff.
  - Pre-key Messenger pause rows (`fb:<PSID>`) still pause (M11b).
  - WhatsApp ignores `fb:` / `ig:` pause rows.
  - Found in the final audit: `wa:` keys first required 9 digits, while the legacy chat lock accepted 6. A 6-8 digit WhatsApp sender (e.g. +290 / +683 numbers) would have got the fallback reply. The key now accepts 6-15 digits, so these senders get the same lock and the same tool results as before (U10).
- **New tool input `customer_key`** (Book, Find, Cancel, Reschedule). It is always set by the server from the verified sender, never by the AI. The 5 tools now accept `lumInstagramMain` as a caller.
- **Instagram Direct workflow** (`Lumiere Instagram AI Agent.json`, ID `lumInstagramMain`, inactive), generated by the new `tools/build-instagram.js` from the Messenger build. It uses the Messenger Platform: an Instagram professional account linked to the salon Page, and a Page token.
  - Own webhook `lumiere-instagram`, verify token, App Secret and account-ID variables, and its own credential `LUMIERE - Instagram Page Token`. The Messenger webhook is untouched.
  - Signature check (same HMAC code as Messenger). Only events for `LUMIERE_INSTAGRAM_ACCOUNT_ID` are processed.
  - Ignored: echoes (including staff replies from the inbox), read receipts, reactions, deleted messages, story mentions and malformed payloads. Duplicate and stale deliveries are dropped.
  - **Text only:** voice messages and every attachment get a friendly "please type" reply. There is no voice pipeline and no voice promise.
  - **24-hour window:** a guard before every message to the customer.
  - **Text limit:** replies are split into parts of at most 990 UTF-8 bytes (fewer than 1,000 characters).
  - **Disclosure:** the first reply of each conversation window says this is Yasmine, the automated AI assistant, and that a person can be asked for. Fixed replies carry an "automated assistant" tag. The prompt forbids claiming to be human.
  - **Human handoff:** escalation writes an `ig:` pause row, sends a staff WhatsApp alert `[Instagram]` (reply from the Instagram inbox within 24 h), and the bot stays silent until staff unmute.
  - The confirmation gate is unchanged; only typed text reaches it.
- **Messenger:** customer key `fb:<page_id>:<psid>`. Same-PSID-on-another-Page is a different customer (M18). Events without a Page ID are dropped (M19).
- **Website demo:** unchanged behavior. It keeps its own session pseudo-ID; `customer_key` is forced empty.
- **Meta requirements** (permissions, App Review / Advanced Access, Business Verification, webhook fields, text limit, 24 h window, disclosure) were checked against Meta's documentation on 2026-11-25 and are written down in the new `INSTAGRAM-SETUP.md`. Not verified there: HUMAN_AGENT on Instagram, rate limits, whether Graph v25.0 is still served.
- **Tests:**
  - new `tests/instagram.test.js` (24);
  - new engine tests U10–U12;
  - confirmation K12, K13;
  - Messenger M11b, M18, M19;
  - isolation and preflight cover the Instagram file, credential, variables and webhook.

  `npm test`: 13 suites, 219 tests.

## Website: from salon site to live AI receptionist demo (2026-11-24)

The page is now a product demo with a short sales section. The old salon page
is kept as `website-demo/site-backup/index.v2-salon-page.html`.

- **Hero = the live chat.** The headline is "Meet your salon's new AI
  receptionist." The working chat (same n8n webhook, same request
  `{ sessionId, message, lang, channel: "web" }`) sits beside it on desktop,
  under it on tablets and phones. Its message box is on the first screen from
  320×640 to 1440×900 in all four languages.
- **Six things to try:** price, free times, booking, moving, cancelling (with
  confirmation) and writing in another language. Each button sends a real
  message through the normal send path; there are no canned answers. The
  messages follow the chat language, and step 6 is written in a different one.
- **Removed:** the Visit section, the address and contact strip, the
  opening-hours table and the salon marketing copy. The salon data stays in
  the bot. A short "What Yasmine knows" menu keeps the prices and a one-line
  hours summary.
- **Clear disclosure:** in the hero and the footer, Lumière is a fictional
  demo salon, its data is demo data, demo bookings are deleted after 24 h, and
  visitors should use a fake name.
- **WhatsApp/Messenger:** shown as recorded examples, set up on the salon's
  own number and page, never as something to test here.
- **For salon owners:** six capabilities and one call to action, "Get an AI
  receptionist for your salon". Voice messages are promised only in the
  salon's main language.
- **Photos:** 3 remain (credits updated); no broken images or console errors.
- **Demo safety (workflow, not yet imported into n8n):**
  - The per-IP limit now uses the last X-Forwarded-For entry. Before, a
    spoofed header bypassed it.
  - New global caps: 120 messages/hour and 600/day across all visitors, with a
    polite "busy" notice and no AI call.
  - New tests:
    - V6 (IP spoofing);
    - V7 (global caps);
    - V8 (a "Yes" in one session never confirms another session's pending cancel);
    - V9 (responses contain no internal ids, calendar, prompt markers or session data);
    - W8 (hero chat and the six steps).
- **Deployed 2026-11-24:** the hash salt is set to a random value; lumWebDemoMain01 is imported and
  published (CLI + n8n restart). The previous version is backed up in
  D:
8n-backups6-11-24-before-web-demo-deploy. Live smoke test passed: a price question,
  a booking, a second visitor's "Confirm" ignored, the cancel confirmed by the visitor,
  the demo calendar left empty, replies containing only {reply, quickReplies}, and other origins
  rejected (403).
- **Website live 2026-11-24:** website-demo/deploy/index.html is the homepage of hamzamihoubi.com
  (Cloudflare Pages project hamzamihoubi-site; the previous page stays available as an earlier
  deployment). A live chat
  test from the domain worked. The same file was also uploaded to the old Netlify project, which
  no longer serves the domain.
- **www (2026-11-25):** www.hamzamihoubi.com had no DNS record. Added a proxied CNAME to the Pages
  project and a 301 redirect rule from www to https://hamzamihoubi.com (path and query kept), so
  the chat works there too: its webhook accepts only that origin.

## Website polish: all languages and screen sizes (2026-11-24)

Audited at 320, 360, 390, 768, 1024, 1064, 1100, 1200, 1280 and 1440 px in
English, French, Spanish and Arabic (RTL). Each check covered horizontal scroll,
off-screen elements, text spilling out of buttons/boxes and wrapped header links;
screenshots were checked for every section. Colours, fonts, borders and square
buttons are unchanged.

- **Header:** French/Spanish links wrapped onto two lines between 1061 and about 1130 px.
  The "Hair & Beauty Studio" subtitle is now hidden below 1180 px and links never wrap.
- **Phones ≤380 px:** the page scrolled 4 px sideways (full-bleed photos pulled
  out by 20 px while the margin was 16 px). One `--gutter` value now drives the
  page margin, the photo bleeds and the scrolling tab row.
- **Buttons:**
  - fixed line height, so the Arabic buttons are no longer taller;
  - labels may wrap, balanced, except in the header;
  - on phones the services and owners buttons are full width, so French and
    Spanish pairs line up.
- **Type:** balanced headings, no one-word last lines in paragraphs. The same
  22 px (16 px on phones) between every section label and heading; inline
  styles removed.
- **Chat:** long placeholders end with "…"; the status dot stays on the first
  line when the status wraps; the suggestion row fades at its trailing edge
  (mirrored in Arabic).
- **Demo phone:** older messages fade out under the WhatsApp header instead of
  being cut through. The phone's direction now follows the client's
  conversation language, not the website's: an English chat stays
  left-to-right on the Arabic page, and the Arabic chat flips.
- **Tabs on phones:** fade at the trailing edge (mirrored in Arabic) to show
  they scroll.

## Voice rule, salon tools published, WhatsApp + Messenger tested in n8n (2026-11-24)

- **Voice notes never confirm:** a transcribed "yes / sí / oui / نعم" no longer
  authorizes a cancellation or reschedule. The gate answers "please type Yes or
  No" and keeps the request pending. The execution workflow also refuses any
  confirmation whose `confirm_via` is not `text`. Each "Run Confirmed" node
  computes that from the real message path. Tests V1, V2.
  Interactive buttons are not used: the website chips and replies are typed text.
- **Salon tools:** Book / Cancel / Reschedule / Find / Check accept calls only
  from `lumWhatsAppMain1` and `lumMessengerMain` (test P2), and are now
  published (owner-approved). Each has only the "When Executed by Another
  Workflow" trigger.
- **Fixed (pre-existing, found live):** "Check Handoff Status" has *Always Output
  Data* and an error output. When the Sheets read fails, n8n runs both branches:
  - the error branch sends the fallback reply, alerts staff and releases the lock;
  - the normal branch also runs on an empty item, so the AI answers as well.

  The pause check now stops in that case (WhatsApp + Messenger). The test
  emulator now behaves like n8n here. Graph test G19 checks the guard.
- **Prompt:** the old "ask the customer to confirm before calling Cancel /
  Reschedule" rules now say to call the tool; the system asks. In live runs the
  AI otherwise only announced the change.
- **Live n8n test (intercepted copies, then restored):** both channels covered
  - booking;
  - cancel and reschedule questions;
  - ambiguous, negative, voice-yes and typed-yes answers;
  - replay protection (same message id stopped as a duplicate).

  Messenger also rejected an invalid signature and accepted a valid one. All
  outbound messages were captured, none sent. The TEST calendar and TEST sheet
  were cleaned back to their pre-test state. All 14 Lumière workflows match the
  project files and the 38 earlier workflows are unchanged.
- `npm test`: 13 suites, 182 tests.

## Server-side confirmation gate for cancellations and reschedules (2026-11-24)

Found in live testing: the AI cancelled and moved appointments without asking,
despite its prompt. Confirmation is now enforced by the server, on WhatsApp,
Messenger and the website demo.

- **Propose, don't change:** Cancel_Appointment / Reschedule_Appointment (the AI's
  tools) verify the appointment (and that the new slot is free) and store ONE
  pending record in the customer's own chat-lock object: one-time id, action,
  exact event id + its times and content fingerprint, exact new start/end,
  creation time, 10-minute expiry. They return CONFIRMATION_REQUIRED and never
  touch the calendar.
- **The customer decides, not the AI:** the new **Confirmation Gate** node
  classifies the customer's raw next message (EN/FR/ES/AR) before the AI runs:
  clear yes -> **Run Confirmed Cancel / Reschedule** (execute mode); clear no ->
  "nothing changed"; unclear -> asks again; anything else -> the request is
  dropped and the AI handles the message.
- **The execution workflow re-checks everything itself:** same customer/session,
  same id, action, appointment (unchanged), new time, not expired, not used, a
  later message, and the raw message is a yes. The record is used up (CAS)
  BEFORE the calendar write, so it can never be replayed. A new proposal
  replaces the old one. The AI cannot reach execute mode (those inputs are fixed
  to empty in its tool nodes).
- **Server-written replies and buttons:** the confirmation question, results and
  "kept / expired / not applied" messages are written by the server in the
  customer's language. Website buttons follow the state (Yes/No while waiting,
  next steps afterwards); the AI's own cancellation questions no longer get the
  booking Confirm / Cancel buttons. A "[System log]" line tells the AI what
  really happened. New prompt section: the system does the confirmation.
- **Fixed (pre-existing, found live):** n8n resolves `$('Node').first()` through
  the output that leads to the current node; for nodes with an error output that
  was the empty error branch, so the chat-lock release never saw "Chat Lock
  Acquired" (processed messages were never recorded live). Such lookups are now
  pinned to output 0 (`pinOutputs`), with graph test G18.
- **Tests:** new `tests/confirmation.test.js` (15 tests: no confirmation, explicit
  yes in 4 languages, no/ambiguous, expired, wrong appointment, wrong
  customer/session, replay, changed time/action, slot taken meanwhile, success,
  WhatsApp conversations, prompts). Each protection was mutation-checked.
  Existing tests now go through propose + confirm; R1, R2, C2 expectations
  updated (the losing request is refused by the gate). `npm test`: 13 suites,
  178 tests.
- **Live test (website demo, test-webhook mode):** cancel question with Sí/No
  buttons, "maybe" asked again, "no" kept it, reschedule question showed both
  times, "yes" moved it (same length), replayed "yes" changed nothing, Spanish
  "Sí" cancelled without the AI. Test appointments deleted; Lumière Demo
  calendar empty.

## Google resources, shared credentials and n8n import (2026-11-24)

- **Google:** created the test calendars "Lumière Salon (TEST)" and "Lumière Demo"
  (Africa/Algiers) and the sheet "Lumière Salon - Bot data (TEST)". Their IDs
  are in `lumiere.config.js`; no placeholder is left.
- **Shared credentials (owner's decision; the older bot is being retired):**
  the salon uses the existing `Google Calendar account`, `Google Sheets account`,
  `OpenRouter account`, `Header Auth account` (Cohere), `DEMO - Google Calendar`
  and `DEMO - OpenRouter`. They are listed in the new `SHARED_CREDENTIALS`.
  Only these account-level types may be shared. WhatsApp, the WhatsApp trigger
  and the Facebook Page token stay `LUMIERE - …`; the tests, preflight and the
  website-demo build refuse to share them. `tests/isolation.test.js` I2 checks
  this (mutation-checked).
- **Imported into n8n** (Docker CLI, IDs kept): 14 workflows, all inactive, plus
  9 empty `LUMIERE …` credentials with the ids the nodes referenced. After the
  switch to shared credentials only 3 are used (WhatsApp Trigger, WhatsApp API,
  Facebook Page Token). The other 6 empty ones (`LUMIERE - Google Calendar`,
  `- Google Sheets`, `- OpenRouter`, `- Cohere (Header Auth)`, `LUMIERE DEMO - …`)
  are unused and can be deleted in n8n. Before the import, all 38
  existing workflows were backed up to `D:\n8n-backups\2026-11-24-before-lumiere-import`.
  After it, they were unchanged and the same 25 were active.
- **Website-demo tools published (owner-approved, these 5 only):** n8n 2.x only
  lets a workflow call published sub-workflows. The 5 demo tools now accept
  calls only from the demo parent (`callerPolicy: workflowsFromAList`,
  `callerIds: lumWebDemoMain01`, set by the build and tested). Each has only the
  "When Executed by Another Workflow" trigger. The main demo workflow,
  WhatsApp, Messenger and the salon tools stay unpublished.
- **Live test** (main demo in n8n test-webhook mode, AI model and Google
  Calendar both live): availability, booking (60-minute "DEMO - TEST Claude"
  event, Africa/Algiers), lookup (Find tool), reschedule (same event moved,
  same length) and cancellation all worked. The Lumière Demo calendar is empty
  afterwards. **Found:** the AI cancelled and rescheduled without first asking
  the visitor to confirm, although the prompt requires it for cancellation; after the
  cancellation the reply still offered Confirm/Cancel chips. The reply also
  swapped the name order ("Claude TEST"). Not fixed yet.

## Website redesign: salon-first page (2026-11-24)

`website-demo/site/index.html` (and `deploy/index.html`) rebuilt as the website of
the demo salon, with Yasmine as its reception desk. The previous sales page is
kept as `website-demo/site-backup/index.v1-sales-page.html`. Workflows unchanged;
the chat posts to the same webhook URL, with the same request format.

- **Six sections instead of eleven:** hero with the chat built in; services and
  prices; "Try the receptionist" (the six demo tabs and the "At the salon"
  panel); visit, hours and policies; a short "For salon owners" band; footer with
  business details, photo credits and the privacy policy (collapsible). Removed:
  problem grid, feature grid, savings calculator, setup steps, pricing card, FAQ,
  closing band.
- **Menu sync:** services, prices, durations, opening hours and contact are
  generated from `salon-info.js` + `engine/config.js` into one `SALON_DATA` line
  by `build-web-demo.js` (`site-data.js`), so the site always matches what
  Yasmine quotes. `--check` fails if the line is out of date.
- **Look:** Cormorant Garamond headlines (one italic word), Instrument Sans body,
  DM Mono details; Noto Naskh Arabic + IBM Plex Sans Arabic in Arabic. Bone,
  linen, sand, espresso and one clay-rose accent; square buttons, thin lines,
  numbered lists, no gradients, glow or emoji. Five credited Unsplash photos.
- **Chat:** restyled as the salon's concierge panel ("Yasmine · Lumière
  reception"). The WhatsApp look stays only inside the demo phone. On phones
  the message box is on the first screen.
- **Mobile:** full-screen menu below 1060 px; the floating WhatsApp button is
  replaced by an "Ask Yasmine" bar that opens the chat and never covers text.
- **Arabic:** the Latin salon name is isolated so it no longer breaks apart in
  right-to-left sentences; Arabic words never use the Latin mono font.
- **Honest content:** no ratings, reviews, client counts, founding year, offers
  or stylist names; the page says plainly that Lumière is a demo salon. The
  developer's number appears only in the salon-owner band and the chat's
  "demo resting" note, never as the salon's number.
- **New `website-demo/tests/site.test.js`** (7 tests). `npm test` now runs 12
  suites (162 tests).

## Isolated salon environment (2026-11-23)

No external resource was created, changed or contacted; nothing was imported into n8n.

- **New `lumiere.config.js`**: the single place for the salon's Google Calendar
  ID, Google Sheet ID and tab names, n8n credential names/placeholder IDs,
  `LUMIERE_*` environment variable names (WhatsApp phone number ID, access
  token, staff notification number, Messenger secrets), workflow IDs, webhook
  paths, timezone and all website-demo resources. Calendar and sheet IDs are
  `PASTE_…` placeholders until you create them (SETUP.md); the workflows fail
  closed meanwhile. `engine/config.js` and `website-demo/demo-config.js` read it.
- **No resources of the original bots left:** their calendars, sheet, 9 credential IDs,
  `CLINIC_*` env vars, node/webhook IDs and lock IDs were replaced. All three
  builders now apply the environment on every build. Sheets nodes reference
  tabs **by name** (tab IDs differ between spreadsheets).
- **Website demo no longer replaces the other website demo:** own workflow IDs
  (`lumWebDemo…`), webhook path `lumiere-website-demo`, calendar, credentials
  and lock IDs (`lumdemolock…`). The build keeps `CHAT_WEBHOOK_URL` in
  `site/index.html` and `deploy/index.html` in sync and refuses the other
  demo's identifiers.
- **All workflows exported inactive** (the WhatsApp and tool files still had
  `active: true` from the original export). The error workflow has ID
  `lumErrorAlert001` and is pre-selected as the WhatsApp/Messenger error workflow.
- **Timezone** is injected from config everywhere; the build refuses a timezone
  with daylight saving time or a mismatched offset (fixed-offset engine).
- **Voice notes restricted to one language:** Cohere has no language detection,
  so voice is supported only in `VOICE_LANGUAGE`. The AI is told so on every voice
  message and asks customers in other languages to type. The build refuses an
  unsupported model/language combination.
- **New `tests/isolation.test.js`** (10 tests) and **`tools/preflight.js`**
  (offline pre-import check). `npm test` now runs all 11 suites (155 tests),
  including the website demo.
- **New `SETUP.md`** (step-by-step guide + final pre-import checklist) and
  `lumiere.env.example`.

## Conversion to Lumière Hair & Beauty Studio (2026-11-23)

This project started from my earlier AI receptionist build (WhatsApp + Messenger +
website demo) and was converted into a salon demo. The original folders were
**not modified**. The old backup folders were not copied; the full technical
history of the engine (concurrency cycles, crash safety net, Messenger build)
stays in the original project's CHANGELOG.

### Kept unchanged (technical behaviour)
- Booking, cancellation and rescheduling workflows, with the same concurrency
  engine (calendar write lock, per-chat lock, conditional writes, idempotency,
  post-write verification, crash safety net).
- Google Calendar integration, the Google Sheets pause/handoff and conversation
  log, staff alerts and `!unmute`, error workflow.
- WhatsApp intake, Messenger intake (generated from WhatsApp), website intake
  (generated from WhatsApp), voice-note pipeline, Sanitize AI Output checks.
- All credentials, environment-variable names, the Google Sheet ID, the
  calendar IDs and the website webhook URL/path.

### Changed
- **Brand and wording:** every prompt, reply, staff alert, tool description and
  tool result now speaks about a salon and customers (Lumière Hair & Beauty
  Studio). The AI receptionist is still called Yasmine.
- **Salon data in one place:** `salon-info.js` holds the fictional demo profile
  (services, prices, durations, policies). It is rendered into the prompt's
  SALON INFO section by `tools/build-workflows.js`, copied into the website
  demo's DEMO CONFIG, and exported to `salon-info-sheet.csv` by
  `tools/build-salon-sheet.js`.
- **Demo opening hours** (`engine/config.js`): Monday–Saturday 09:00–19:00,
  closed Sunday.
- **Service durations:** Check_Availability takes an optional
  `duration_minutes` and checks the whole service. The engine (Book and
  Reschedule) now refuses an appointment that would **end after closing time**
  (new `endRule`). The prompt computes the end time from the service duration.
- **Languages:** Darija rules and examples were removed. The assistant speaks
  English, French, Spanish (natural, standard Spanish, no regional slang) and
  Modern Standard Arabic, detected from each message. The website demo detects
  English/French/Spanish/Arabic per message and its quick replies follow it.
- **Voice notes:** the Cohere model and language are set from
  `engine/config.js` (`VOICE_MODEL` = `cohere-transcribe-03-2026`,
  `VOICE_LANGUAGE` = `es`). The original build used the Arabic-only model with `ar`.
- **New workflow IDs and names** for the WhatsApp, Messenger and tool workflows
  (`lum…`), so importing them never overwrites the original bots' live workflows.
  New Messenger webhook path `lumiere-messenger`. New lock IDs
  (`lumierelockcal01` / `lumierelockchat`) and lock-key salt. Fresh memory key.
- **Website** (`website-demo/site/index.html`): rebuilt from the 22 Nov site
  file as a salon AI receptionist demo for Lumière, in English (default),
  French, Spanish and Arabic, with salon scenarios and the suggested demo
  questions. Same chat client and webhook URL. Cloudflare's injected e-mail
  obfuscation and analytics scripts were removed from the source (Cloudflare
  re-injects them when serving).
- **Tests** updated for the salon hours, closing-time rule, service lengths,
  four languages and new file names; new tests for long services (balayage),
  the optional break, Sunday closing and Spanish booking.

### Kept on purpose (internal identifiers)
Renaming these would break n8n links, the Google Sheet or sub-workflow input
contracts. They are never shown to customers:
`Find_Patient_Appointments` (tool name), `Get Clinic Info` / `Get_Clinic_Info`
(tool name), the `patient_name` input, the `Patient_ID` and `PatientMessage`
sheet columns, and the `CLINIC_*` environment variables.
