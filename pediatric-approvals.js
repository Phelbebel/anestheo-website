/* ============================================================================
   ANESTHEO — PEDIATRIC APPROVAL LEDGER
   ----------------------------------------------------------------------------
   THIS FILE IS WRITTEN BY THE CLINICAL OWNER, NOT BY THE APPLICATION.

   It is the only route from `evidence-verified` to `clinician-approved`, and
   from `clinician-approved` to `published`. Nothing in pediatric-catalog.js
   can approve itself, and no script in tools/ writes decisions here.

   ── HOW TO USE IT ────────────────────────────────────────────────────────
   Open docs/pediatric-review.html in a browser. It lists every record with
   all seventeen review fields, the source excerpt it rests on, and the direct
   link to the retrieved document. Mark each record approve, reject or
   correct, write a note where one is needed, then copy the generated block
   and paste it into DECISIONS below. The page fills in the fingerprint for
   you; it does not decide anything.

   The same decisions can be written by hand. A decision is:

     { id:'midazolam.premed.im',        the record it is about
       decision:'approve',              approve | reject | correct | publish
       by:'Dr <name>',                  who decided, named
       date:'2026-12-21',               when
       fingerprint:'a1b2c3d4',          the record as it read when reviewed
       note:'...' }                     required for reject and correct

   ── WHY A FINGERPRINT ────────────────────────────────────────────────────
   An approval applies to the record as it read on the day it was read. If the
   record is edited afterwards, by a person or by an automated change, the
   fingerprint no longer matches and the decision stops applying: the record
   falls back to unapproved and the mismatch is reported rather than hidden.
   An edited record must be reviewed again. This is what stops an
   automatically written dose from inheriting a human signature.

   Run `node tools/pediatric-review-table.js --apply` to see which decisions
   applied, which were refused, and why.

   ── CURRENT STATE ────────────────────────────────────────────────────────
   Empty. No pediatric record has been clinically approved. Every record in
   the catalogue is `evidence-verified`, which means a source was located,
   read, and the numbers in the record match it, and means nothing about
   whether the dose is right for this practice. Nothing is actionable in
   production and nothing will be until decisions are written here and the
   approved records are then explicitly published.
   ==========================================================================*/
(function (global) {
'use strict';

var DECISIONS = [
  /* No decisions yet. See docs/PEDIATRIC_RECORD_REVIEW.md for the table. */
];

global.PediatricApprovals = { DECISIONS:DECISIONS };

/* Apply them if the store is already loaded. The store refuses any decision
   that is unsigned, undated, stale, or names a record that does not exist, so
   a wrong entry here cannot approve anything. */
if (global.PediatricRecords && global.PediatricRecords.applyDecisions)
  global.PediatricApprovals.report =
    global.PediatricRecords.applyDecisions(DECISIONS);

})(typeof window !== 'undefined' ? window : this);
