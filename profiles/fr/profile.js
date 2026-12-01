'use strict';
// France build profile: a salon in France. Select it with LUMIERE_PROFILE=fr (see lumiere.config.js).
//   - Europe/Paris: CET (+01:00) in winter, CEST (+02:00) in summer; the clocks change at
//     02:00 -> 03:00 (last Sunday of March) and 03:00 -> 02:00 (last Sunday of October).
//   - national numbers typed without a code ("06 12 34 56 78") are read as +33.
// Everything else (EUR prices, the four reply languages, French confirmation texts with the
// 24-hour clock) is shared with the default configuration.
//
// Isolation from the default (Algerian, Africa/Algiers) configuration:
//   - only the values listed here differ; everything else comes from lumiere.config.js;
//   - the France workflows are written to profiles/fr/ (same file names), never over the
//     default files in the project folder, and the website pages are never touched;
//   - each configuration builds and checks (--check) on its own.
// NOT YET SEPARATE: workflow IDs, calendars and lock objects are the default ones, so importing
// this profile into the same n8n instance REPLACES the default workflows (see CHANGELOG).
module.exports = {
  overrides: {
    TIMEZONE: 'Europe/Paris',
    PHONE_COUNTRY_CODE: '33',
  },
};
