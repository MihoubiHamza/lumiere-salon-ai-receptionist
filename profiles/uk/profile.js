'use strict';
// UK build profile (M2 / E1): the salon's time zone is Europe/London (GMT in winter,
// BST in summer). Select it with LUMIERE_PROFILE=uk (see lumiere.config.js).
//
// Isolation from the default (Algerian, Africa/Algiers) configuration:
//   - only the values listed here differ; everything else comes from lumiere.config.js;
//   - the UK workflows are written to profiles/uk/ (same file names), never over the
//     default files in the project folder, and the website pages are never touched;
//   - each configuration builds and checks (--check) on its own.
//
// E1 changes only the time zone. Currency, phone numbers, the salon profile, the
// prompt and the website (E2-E7) are not part of this profile yet.
module.exports = {
  overrides: {
    TIMEZONE: 'Europe/London',
  },
};
