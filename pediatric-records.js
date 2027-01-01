/* ============================================================================
   ANESTHEO — PEDIATRIC CLINICAL RECORDS: LIFECYCLE, SCHEMA AND ELIGIBILITY
   ----------------------------------------------------------------------------
   The governed store for pediatric dosing. Four things live here and
   nothing else:

     1  THE LIFECYCLE   five states, and which of them may reach a clinician
     2  THE SCHEMA      what a record must carry to be well formed
     3  ELIGIBILITY     per-medication age criteria, not a global Boolean
     4  THE LEDGER      how a clinician's decision reaches a record, and why a
                        decision stops applying once the record is edited

   ── WHY A SECOND STORE AND NOT MORE ROWS IN clinical-index.js ────────────
   clinical-index.js holds the shipped adult formulary behind a gate that has
   been reviewed and is byte-identical to production. Adding a five-state
   lifecycle to it would mean editing the function every adult dose passes
   through, to serve records that are not yet approved for anybody. The two
   stores are joined at the point of rendering, not at the point of storage,
   so an unapproved pediatric record cannot alter what an adult sees even if
   this entire file is wrong.

   ── NOTHING HERE IS ACTIONABLE UNTIL IT IS PUBLISHED ─────────────────────
   `isActionable()` returns true for exactly one state. Evidence verification
   is not clinical approval, and clinical approval is not publication. A
   record may be perfectly sourced, correct, and still invisible, because the
   clinical owner has not said otherwise. That is the intended behaviour and
   the tests assert it.
   ==========================================================================*/
(function (global) {
'use strict';

/* ── 1 · THE LIFECYCLE ────────────────────────────────────────────────────
   Ordered. A record moves forward one state at a time and the gate between
   `clinician-review-pending` and `clinician-approved` is a person, not a
   process: nothing in this file, and nothing any script can do, advances a
   record across it.

   WHY `evidence-verified` IS NOT ENOUGH. It means a human-readable source
   was located, read, and the numbers in the record match it. It says nothing
   about whether the dose is right for this application's users, this
   practice, or this country. Only the clinical owner decides that.          */
var STATUS = {
  DRAFT:      'draft',                       /* assembled, evidence incomplete  */
  VERIFIED:   'evidence-verified',           /* source read; record matches it  */
  PENDING:    'clinician-review-pending',    /* submitted to the clinical owner */
  APPROVED:   'clinician-approved',          /* the clinical owner said yes     */
  PUBLISHED:  'published'                    /* live, actionable, in production */
};
var STATUS_ORDER = [STATUS.DRAFT, STATUS.VERIFIED, STATUS.PENDING,
                    STATUS.APPROVED, STATUS.PUBLISHED];
var STATUS_LABEL = {};
STATUS_LABEL[STATUS.DRAFT]     = 'Draft';
STATUS_LABEL[STATUS.VERIFIED]  = 'Evidence verified';
STATUS_LABEL[STATUS.PENDING]   = 'Clinician review pending';
STATUS_LABEL[STATUS.APPROVED]  = 'Clinician approved';
STATUS_LABEL[STATUS.PUBLISHED] = 'Published';

/* THE ONE PREDICATE THAT MATTERS. Everything that renders a dose asks this
   and nothing else. It is deliberately not `>= APPROVED`: approval and
   publication are separate acts so the owner can approve a batch and release
   it when they choose. */
function isActionable(rec){
  return !!rec && rec.status === STATUS.PUBLISHED;
}
/* Visible to a reviewer in the review table, which is everything that has
   left draft. Draft records are listed too, but marked as incomplete. */
function isReviewable(rec){
  return !!rec && STATUS_ORDER.indexOf(rec.status) >= 0;
}

/* ── 2 · THE SCHEMA ───────────────────────────────────────────────────────
   Required fields are required because a record missing one cannot be
   checked by a reviewer or rendered safely:

     drug, indication, route   identity. The same drug for induction and for
                               procedural sedation is TWO records, never one
                               with a range wide enough to cover both.
     eligibility               who this record is for, in its own terms
     dose                      the number, its unit, and its basis
     evidence                  where it came from, precisely enough to check
     status                    where it is in the lifecycle

   Everything else is optional because not every drug has one: a maximum
   single dose, an infusion range, a dilution, a neonatal restriction.

   AN OPTIONAL FIELD LEFT OUT IS NOT THE SAME AS ONE SET TO null. `maxSingle:
   null` asserts there is no maximum; omitting it asserts nothing. The
   validator distinguishes them, because "no maximum" is a clinical claim.  */
var REQUIRED = ['id','drug','indication','route','eligibility','evidence','status'];

/* `dose` IS NOT IN THAT LIST, AND `infusion` IS NOT EITHER, because some
   records legitimately have one and not the other. The midazolam neonatal
   sedation infusions carry no bolus at all: the SmPC states a loading dose is
   NOT recommended in preterm infants, neonates or children up to 6 months,
   and requiring a bolus field would have invited one to be invented to satisfy
   the validator. What is required is that a record carry AT LEAST ONE of
   them, which the checks below enforce. */

/* A well-formed record. Returns [] when valid, else a list of complaints.
   This checks SHAPE, never clinical correctness — a record can be perfectly
   well formed and clinically wrong, which is what review is for. */
function validateRecord(rec){
  var out = [];
  if (!rec || typeof rec !== 'object') return ['record is not an object'];
  REQUIRED.forEach(function(k){
    if (rec[k] == null) out.push('missing required field: ' + k);
  });
  if (rec.status && STATUS_ORDER.indexOf(rec.status) < 0)
    out.push('unknown status: ' + rec.status);

  var e = rec.evidence || {};
  /* A RECORD THAT CLAIMS VERIFICATION MUST CARRY ITS SOURCE. The same rule
     clinical-index.js applies to its own reviewed doses. A verified record
     with an empty citation is an unverified record with a flag set. */
  if (rec.status && rec.status !== STATUS.DRAFT){
    if (!e.source)   out.push('status ' + rec.status + ' requires evidence.source');
    if (!e.url)      out.push('status ' + rec.status + ' requires evidence.url');
    if (!e.excerpt)  out.push('status ' + rec.status + ' requires evidence.excerpt');
    if (!e.retrieved) out.push('status ' + rec.status + ' requires evidence.retrieved');
  }
  if (rec.status === STATUS.APPROVED || rec.status === STATUS.PUBLISHED){
    if (!rec.approval || !rec.approval.by)
      out.push('status ' + rec.status + ' requires approval.by');
    if (!rec.approval || !rec.approval.date)
      out.push('status ' + rec.status + ' requires approval.date');
  }

  /* EVERY RECORD MUST ANSWER THE NEONATAL QUESTION EXPLICITLY. An omission
     is read as 'not-stated', which withholds, so forgetting it is safe; the
     complaint is here so it is also visible. */
  var elig = rec.eligibility || {};
  if (rec.eligibility != null){
    if (elig.neonates == null)
      out.push('eligibility.neonates is required: say covered, excluded or ' +
               'not-stated');
    else if (['covered','excluded','not-stated'].indexOf(elig.neonates) < 0)
      out.push('eligibility.neonates must be covered, excluded or not-stated, ' +
               'not ' + elig.neonates);
    if (elig.minAgeUndocumented && elig.minAge)
      out.push('eligibility.minAgeUndocumented cannot accompany a minAge');
  }

  /* A record must give a number somewhere. Which field it is in depends on the
     route, so the requirement is on the pair, not on either one. */
  if (rec.dose == null && rec.infusion == null)
    out.push('record carries neither a dose nor an infusion rate');

  var d = rec.dose || {};
  if (rec.dose != null){
    if (d.min == null && d.max == null && d.value == null)
      out.push('dose carries no number');
    if (!d.unit) out.push('dose.unit is required');
    if (!d.basis) out.push('dose.basis is required (per-kg, total, ...)');
    if (d.min != null && d.max != null && d.min > d.max)
      out.push('dose.min exceeds dose.max');
  }

  var inf = rec.infusion || {};
  if (rec.infusion != null){
    if (inf.min == null && inf.max == null)
      out.push('infusion carries no rate');
    if (!inf.unit) out.push('infusion.unit is required');
    if (inf.min != null && inf.max != null && inf.min > inf.max)
      out.push('infusion.min exceeds infusion.max');
    /* A starting rate outside the range it is a starting rate for is a
       transcription error, and a silent one: the interface would show both. */
    if (inf.start != null && inf.min != null && inf.start < inf.min)
      out.push('infusion.start is below infusion.min');
    if (inf.start != null && inf.max != null && inf.start > inf.max)
      out.push('infusion.start is above infusion.max');
    /* An hourly ceiling is applied by the resolver, so it has to be one the
       resolver can apply: a positive mass per hour on a per-kg-hour rate. */
    if (inf.maxRate != null &&
        (!(inf.maxRate.value > 0) || inf.unit !== inf.maxRate.unit.replace('/h', '/kg/h')))
      out.push('infusion.maxRate must be a positive rate in the infusion mass unit per hour');
  }

  /* A supplemental or cumulative figure in the wrong unit is the kind of
     mistake that reads correctly and doses wrongly. */
  if (rec.supplemental != null){
    if (!rec.supplemental.unit) out.push('supplemental.unit is required');
    if (rec.dose && rec.dose.unit && rec.supplemental.unit &&
        rec.supplemental.unit !== rec.dose.unit)
      out.push('supplemental.unit (' + rec.supplemental.unit +
               ') differs from dose.unit (' + rec.dose.unit + ')');
  }
  if (rec.cumulative != null && !rec.cumulative.unit)
    out.push('cumulative.unit is required');

  var el = rec.eligibility || {};
  if (rec.eligibility != null && el.minAge == null && el.maxAge == null &&
      el.minWeightKg == null && el.maxWeightKg == null && !el.note)
    out.push('eligibility carries no criterion');
  return out;
}

/* ── 3 · PER-MEDICATION AGE ELIGIBILITY ───────────────────────────────────
   THE GLOBAL BOOLEAN IS THE THING BEING REPLACED.

   `pediatric = age < 16` decided, for every drug at once, who could see a
   dose. That is wrong in both directions. A sixteen-year-old having a hernia
   repair is dosed as an adult for almost everything, and a drug licensed
   from two years is not suddenly appropriate for a neonate because both are
   "paediatric".

   So each record carries its own `eligibility`, in the units its source
   used, and this function answers one question about one record:

     { eligible, reason, code }

   with `code` naming the criterion that failed, so the interface can say
   "licensed from 2 years" rather than "not available".

   THE AGE COMPARISON IS pediatric-engine.js's. There is exactly one age
   comparator in this application and it is not reimplemented here.         */
function ageEligibility(el, patient, PE){
  var age = PE.normAge(patient && patient.age);
  if (!age) return { eligible:false, code:'age-required',
                     reason:'An age is required to check this record.' };
  if (el.minAge){
    var c = PE.compareAge(age, el.minAge);
    if (c === null) return { eligible:false, code:'age-undecidable',
      reason:'This age cannot be compared exactly with the record\u2019s lower ' +
             'bound of ' + el.minAge.value + ' ' + el.minAge.unit +
             '. Enter the age in days.' };
    /* `inclusive` defaults to true for a lower bound: "from 2 years" admits
       a child on their second birthday. */
    if (c < 0 || (c === 0 && el.minAge.inclusive === false))
      return { eligible:false, code:'below-min-age',
        reason:'This record applies from ' + el.minAge.value + ' ' +
               el.minAge.unit + '.' };
  }
  if (el.maxAge){
    var c2 = PE.compareAge(age, el.maxAge);
    if (c2 === null) return { eligible:false, code:'age-undecidable',
      reason:'This age cannot be compared exactly with the record\u2019s upper ' +
             'bound of ' + el.maxAge.value + ' ' + el.maxAge.unit +
             '. Enter the age in days.' };
    /* `inclusive` defaults to true for an upper bound: "to 12 years" admits
       a twelve-year-old, because compareAge() floors to completed units. */
    if (c2 > 0 || (c2 === 0 && el.maxAge.inclusive === false))
      return { eligible:false, code:'above-max-age',
        reason:'This record applies up to ' + el.maxAge.value + ' ' +
               el.maxAge.unit + '.' };
  }
  return { eligible:true };
}

function weightEligibility(el, patient){
  var w = patient && patient.weightKg;
  if (el.minWeightKg == null && el.maxWeightKg == null) return { eligible:true };
  if (w == null || !(w > 0))
    return { eligible:false, code:'weight-required',
             reason:'A weight is required to check this record.' };
  if (el.minWeightKg != null && w < el.minWeightKg)
    return { eligible:false, code:'below-min-weight',
             reason:'This record applies from ' + el.minWeightKg + ' kg.' };
  if (el.maxWeightKg != null && w > el.maxWeightKg)
    return { eligible:false, code:'above-max-weight',
             reason:'This record applies up to ' + el.maxWeightKg + ' kg.' };
  return { eligible:true };
}

/* GESTATIONAL AND POSTMENSTRUAL CRITERIA, for the records that carry them.
   A neonatal record written against postmenstrual age cannot be checked
   without a gestational age, and the honest answer when one is missing is to
   ask for it, not to assume term. */
function maturityEligibility(el, patient, PE){
  if (el.minPostmenstrualWeeks == null && el.termOnly !== true &&
      el.minGestationWeeks == null && el.maxGestationWeeks == null)
    return { eligible:true };
  var cls = PE.classify(patient);

  /* GESTATIONAL AGE AT BIRTH, for the records written against it. The
     midazolam sedation infusions split at 32 weeks gestation and give half
     the dose below it, so a record that carried a gestational bound the gate
     did not read would hand a 28-week neonate twice its dose. These two
     branches exist because that record exists. */
  if (el.minGestationWeeks != null || el.maxGestationWeeks != null){
    if (cls.gestationWeeks == null)
      return { eligible:false, code:'gestation-required',
               reason:'This record is defined by gestational age at birth. Enter it.' };
    if (el.minGestationWeeks != null && cls.gestationWeeks < el.minGestationWeeks)
      return { eligible:false, code:'below-min-gestation',
               reason:'This record applies from ' + el.minGestationWeeks +
                      ' weeks gestational age at birth.' };
    /* An upper gestational bound is EXCLUSIVE: "born before 32 weeks" does
       not include a baby born at 32 weeks, who belongs to the next record. */
    if (el.maxGestationWeeks != null && cls.gestationWeeks >= el.maxGestationWeeks)
      return { eligible:false, code:'above-max-gestation',
               reason:'This record applies to infants born before ' +
                      el.maxGestationWeeks + ' weeks gestation.' };
  }

  /* ── termOnly IS A STATEMENT ABOUT NEONATES, AND ONLY ABOUT NEONATES ────
     THIS GATE USED TO WITHHOLD ROCURONIUM FROM A SIX-YEAR-OLD. Its licence
     reads "term neonates (0 to 27 days), infants (28 days to 2 months),
     toddlers, children and adolescents": the word "term" qualifies the
     neonatal band, and the bands above it carry no such qualifier. Asked
     unconditionally, the gate demanded a gestational age at birth for every
     patient up to seventeen, and since the patient form does not collect one
     the answer was always "Enter the gestational age at birth" — so the only
     reviewed pediatric intubating dose in the set for a school-age child was
     unreachable, for a question nobody was being asked.

     The gate now runs while the patient is a NEONATE, which is the band the
     distinction belongs to and the only band where the source draws it. A
     28-week preterm neonate is still excluded by name, and a term-looking
     neonate with no gestational age stated is still refused rather than
     assumed to be term. Past the neonatal period, gestational age at birth
     is not a bar this record's own words place on the dose.

     NO DOSE, AGE BOUND OR SOURCE CHANGES. This is an eligibility gate
     correction; the arithmetic and the records are untouched.             */
  if (el.termOnly === true && cls.neonatal === true){
    if (cls.premature === null)
      return { eligible:false, code:'gestation-required',
               reason:'This record applies to term infants. Enter the gestational age at birth.' };
    if (cls.premature === true)
      return { eligible:false, code:'preterm-excluded',
               reason:'This record applies to term infants only.' };
  }
  if (el.minPostmenstrualWeeks != null){
    if (cls.postmenstrualWeeks == null)
      return { eligible:false, code:'pma-required',
               reason:'This record is defined by postmenstrual age. Enter the ' +
                      'gestational age at birth.' };
    if (cls.postmenstrualWeeks < el.minPostmenstrualWeeks)
      return { eligible:false, code:'below-min-pma',
               reason:'This record applies from ' + el.minPostmenstrualWeeks +
                      ' weeks postmenstrual age.' };
  }
  return { eligible:true };
}

/* recordEligibility(record, patient)
     -> { eligible, actionable, code, reason, status }

   `eligible` is about the PATIENT. `actionable` is about the RECORD'S state
   and is false for everything that is not published, however well it fits.
   Both are reported, because a reviewer needs to see that a record would
   have matched, and a clinician must not be shown it until it is live.     */
/* ── THE NEONATE IS NOT AN UNSTATED DEFAULT ───────────────────────────────
   A record whose source says "children" with no lower age does NOT thereby
   cover a neonate. The coverage report made this concrete: with no such
   rule, a 28-week preterm neonate matched three ketamine records and two
   alfentanil records, because the Ketalar SmPC gives one range for "adults,
   elderly and children" without a lower bound and Rapifen says "older
   children" without saying older than what. Neither label was making a
   statement about a 1 kg preterm infant, and silently reading one into it is
   exactly the kind of assumption the whole exercise exists to prevent.

   So every record states `eligibility.neonates` explicitly:

     'covered'    the source gives a dose that applies to a neonate
     'excluded'   the source states neonates are excluded or not recommended
     'not-stated' the source says nothing either way

   A neonate is eligible only for 'covered'. The other two are withheld with
   different reasons, because "the label says no" and "the label is silent"
   are different facts and the reviewer must be able to tell them apart. A
   record that omits the field is treated as 'not-stated' and the schema
   check complains, so the omission is visible rather than permissive.      */
function neonatalEligibility(el, patient, PE){
  var cls = PE.classify(patient || {});
  if (!cls.ageKnown) return { eligible:true };
  /* The engine's own neonatal flag, the first 28 days, plus anyone still
     premature: a baby born at 28 weeks is not out of the neonatal question
     at 6 weeks of life because the calendar says so. */
  var isNeonate = cls.neonatal === true || cls.premature === true;
  if (!isNeonate) return { eligible:true };
  var state = el.neonates || 'not-stated';
  if (state === 'covered') return { eligible:true };
  if (state === 'excluded')
    return { eligible:false, code:'neonate-excluded',
             reason:'The source states that this record does not apply to ' +
                    'neonates.' };
  return { eligible:false, code:'neonate-not-stated',
           reason:'The source gives no dose for a neonate and does not say ' +
                  'this record applies to one. A dose stated for "children" ' +
                  'is not extended downwards here.' };
}

/* ── A RECORD WHOSE SOURCE STATES NO LOWER AGE IS WITHHELD ─────────────────
   Without a bound such a record would apply from 28 days, which no source
   says. It is withheld at EVERY age, approved or not, until the clinical
   owner sets `minAge` and the flag is removed. Setting a bound changes the
   fingerprint, so the corrected record needs its own approval.             */
function undocumentedFloor(el){
  if (!el.minAgeUndocumented) return { eligible:true };
  return { eligible:false, code:'min-age-undocumented',
           reason:'The source states no lowest age for this dose. The record is ' +
                  'withheld until the clinical owner sets one.' };
}

/* ── A PEDIATRIC RECORD IS NOT AN ADULT RECORD ────────────────────────────
   A record with no stated upper age would otherwise apply to an 80-year-old,
   which made the coverage report show twenty-one "pediatric" records
   matching an adult. Adults are served by clinical-index.js, which this work
   does not touch. The ceiling is the clinical owner's own classification
   boundary, 18 years, and a record may state its own maxAge above it if a
   source ever warrants that.                                               */
var PEDIATRIC_CEILING_YEARS = 18;
function pediatricCeiling(el, patient, PE){
  if (el.maxAge) return { eligible:true };         /* it states its own */
  var age = PE.normAge(patient && patient.age);
  if (!age) return { eligible:true };
  var c = PE.compareAge(age, { value:PEDIATRIC_CEILING_YEARS, unit:'years' });
  if (c === 1 || c === 0)
    return { eligible:false, code:'above-pediatric-ceiling',
             reason:'This is a pediatric record and the patient is ' +
                    PEDIATRIC_CEILING_YEARS + ' years or older. Adult dosing ' +
                    'comes from the shipped formulary, not from here.' };
  return { eligible:true };
}

function recordEligibility(rec, patient){
  var PE = global.PediatricEngine;
  if (!PE) return { eligible:false, actionable:false, code:'engine-missing',
                    reason:'The pediatric engine is not loaded.' };
  var el = (rec && rec.eligibility) || {};
  /* The neonatal question is asked FIRST, because for a neonate it is the
     most informative answer. A record with a lower bound of 1 month and a
     source that excludes neonates would otherwise report `below-min-age`,
     which is true but tells a reviewer reading a neonatal report less than
     `neonate-excluded` does. Every other gate still runs for everyone else;
     for a non-neonate this stage is a no-op. */
  var chain = [neonatalEligibility(el, patient, PE),
               ageEligibility(el, patient, PE),
               weightEligibility(el, patient),
               maturityEligibility(el, patient, PE),
               pediatricCeiling(el, patient, PE),
               undocumentedFloor(el)];
  for (var i = 0; i < chain.length; i++){
    if (!chain[i].eligible)
      return { eligible:false, actionable:false, code:chain[i].code,
               reason:chain[i].reason, status:rec && rec.status };
  }
  return { eligible:true, actionable:isActionable(rec), code:null,
           reason:isActionable(rec) ? null
                : 'This record is ' + (STATUS_LABEL[rec.status] || rec.status).toLowerCase() +
                  ' and is not yet released for clinical use.',
           status:rec && rec.status };
}

/* ── THE TRANSITIONAL ADULT THRESHOLD ─────────────────────────────────────
   The clinical owner has set the general classification boundary at 18, and
   has required that 16- and 17-year-olds keep the dosing coverage they have
   today until per-medication eligibility is in place for them.

   Those two requirements conflict unless the threshold is written down
   somewhere explicit, because the legacy adult records in clinical-index.js
   are admitted by `pop.adult`, which engine.html derives from `age >= 16`.
   Flipping that to 18 would withhold all 56 adult records from a
   seventeen-year-old overnight.

   So the legacy threshold stays at 16 and is NAMED here rather than left
   implicit in an expression. It is a property of the LEGACY store, not a
   clinical claim about adolescence, and each new record in this file states
   its own bounds instead of inheriting it.                                 */
var LEGACY_ADULT_FROM_YEARS = 16;

/* ── 4 · THE STORE ────────────────────────────────────────────────────────
   Empty of published records, and that is the current clinical state rather
   than an oversight. Records are added here as evidence is verified, and
   each one enters at `evidence-verified` or below. None may be moved to
   `clinician-approved` except by the clinical owner.                       */
var RECORDS = [];

function all(){ return RECORDS.slice(); }
function byStatus(s){ return RECORDS.filter(function(r){ return r.status === s; }); }
function forDrug(drugId){
  return RECORDS.filter(function(r){ return r.drug === drugId; });
}
/* Published records this patient is eligible for, which is the only list a
   clinical surface may render. Returns [] today, by construction. */
function actionableFor(patient, drugId){
  return RECORDS.filter(function(r){
    if (drugId && r.drug !== drugId) return false;
    if (!isActionable(r)) return false;
    return recordEligibility(r, patient).eligible;
  });
}
/* Everything a REVIEWER should see for this patient: records that fit, in
   any state, each annotated with why it is or is not live. */
function reviewableFor(patient, drugId){
  return RECORDS.filter(function(r){ return !drugId || r.drug === drugId; })
    .map(function(r){
      var v = recordEligibility(r, patient);
      return { record:r, eligible:v.eligible, actionable:v.actionable,
               reason:v.reason, code:v.code };
    });
}

function coverage(){
  var c = { total:RECORDS.length };
  STATUS_ORDER.forEach(function(s){ c[s] = byStatus(s).length; });
  c.actionable = RECORDS.filter(isActionable).length;
  c.rejected = RECORDS.filter(function(r){ return !!r.rejected; }).length;
  c.corrections = RECORDS.filter(function(r){ return !!r.correction; }).length;
  return c;
}

/* ── 4 · THE APPROVAL LEDGER ──────────────────────────────────────────────
   A record is approved by a decision written in pediatric-approvals.js, which
   is a human-authored file and the ONLY route from evidence-verified to
   clinician-approved. Nothing in the catalogue can approve itself.

   WHY A DECISION CARRIES A FINGERPRINT. A clinician approves a record as it
   read on the day they read it. If the record is afterwards edited, by anyone
   or anything, the approval must not carry over to the new text, or an edit
   would inherit a human signature it never had. Each decision therefore names
   the fingerprint of the record it was made against, and a decision whose
   fingerprint no longer matches does not apply: the record stays unapproved
   and the mismatch is reported. This is the mechanism that keeps an
   automatically written record from ever being marked clinician approved.

   The fingerprint covers the clinically material fields and the citation.
   Prose that a reviewer did not approve as a number, such as a note, is
   outside it on purpose: fixing a typo in a note should not void an approval,
   while changing a dose, an age bound, a warning or a source must.          */
var MATERIAL = ['drug','indication','route','eligibility','dose','supplemental',
                'cumulative','maxSingle','rate','infusion','dilution','neonatal',
                'contraindications','warnings','regulatory'];
/* A TIVA or TCI record asserts something different, so a different set of
   fields is material to it. Fingerprinting a model against the dose fields
   would hash fifteen nulls and let its verdict or its validated population
   be rewritten under a standing approval. */
var TCI_MATERIAL = ['drug','kind','label','validatedPopulation','pediatricUse',
                    'verdict','targeting','requires','usesRecords',
                    'pumpLimitations','warnings','ageFromYears','ageToYears',
                    'ageFromDays','ageFromPMAWeeks','weightFromKg','weightToKg'];

function stable(v){
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (typeof v === 'object'){
    return '{' + Object.keys(v).sort().filter(function(k){
      return k !== 'note' && k !== 'derived';
    }).map(function(k){ return k + ':' + stable(v[k]); }).join(',') + '}';
  }
  return String(v);
}
/* FNV-1a, 32 bit, hex. Not a security hash and not used as one: it detects
   accidental drift between a decision and the record it was made against. */
function hash(s){
  var h = 0x811c9dc5, i;
  for (i = 0; i < s.length; i++){
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return ('0000000' + h.toString(16)).slice(-8);
}
function fingerprint(rec){
  var e = rec.evidence || {};
  var c = rec.corroboration || {};
  var fields = rec.kind ? TCI_MATERIAL : MATERIAL;
  var parts = fields.map(function(k){ return k + '=' + stable(rec[k]); });
  parts.push('evidence=' + stable({ url:e.url, excerpt:e.excerpt, file:e.file }));
  parts.push('corroboration=' + stable({ url:c.url, excerpt:c.excerpt, file:c.file }));
  return hash(parts.join('\n'));
}

var DECISIONS = ['approve', 'reject', 'correct', 'publish'];

/* Applies one decision and says what happened. Never throws: a malformed or
   stale decision is reported, not obeyed. */
function applyDecision(d){
  var i, rec = null;
  if (!d || !d.id) return { id:null, applied:false, why:'decision names no record' };
  /* Dose records and TIVA/TCI records share one ledger, so a model is
     approved, rejected or corrected by exactly the same act as a dose, and
     the fingerprint rule applies to both. */
  var pools = [RECORDS, global.PediatricRecords && global.PediatricRecords.TCI_RECORDS];
  for (var p = 0; p < pools.length && !rec; p++){
    if (!pools[p]) continue;
    for (i = 0; i < pools[p].length; i++)
      if (pools[p][i].id === d.id){ rec = pools[p][i]; break; }
  }
  if (!rec) return { id:d.id, applied:false, why:'no record has this id' };
  if (DECISIONS.indexOf(d.decision) < 0)
    return { id:d.id, applied:false, why:'unknown decision: ' + d.decision };
  if (!d.by)   return { id:d.id, applied:false, why:'decision names no clinician' };
  if (!d.date) return { id:d.id, applied:false, why:'decision carries no date' };

  var fp = fingerprint(rec);
  if (!d.fingerprint)
    return { id:d.id, applied:false, why:'decision carries no fingerprint; the ' +
             'record now fingerprints as ' + fp };
  if (d.fingerprint !== fp)
    return { id:d.id, applied:false, stale:true,
             why:'the record has changed since it was reviewed: decision cites ' +
                 d.fingerprint + ', record is now ' + fp };

  if (d.decision === 'approve'){
    rec.status = STATUS.APPROVED;
    rec.approval = { by:d.by, date:d.date, note:d.note || null, fingerprint:fp };
    return { id:d.id, applied:true, status:rec.status };
  }
  if (d.decision === 'publish'){
    /* Publication is a second act. A record may only be published from
       approved, and only by a decision that is itself signed. */
    if (rec.status !== STATUS.APPROVED && !(rec.approval && rec.approval.by))
      return { id:d.id, applied:false,
               why:'cannot publish a record that is not clinician approved' };
    rec.status = STATUS.PUBLISHED;
    rec.published = { by:d.by, date:d.date, fingerprint:fp };
    return { id:d.id, applied:true, status:rec.status };
  }
  if (d.decision === 'reject'){
    /* Rejection is not a lifecycle state: it is a terminal mark on a record
       that stays in the file so the reason survives. It is never actionable
       and the review table shows it as rejected rather than hiding it. */
    rec.rejected = { by:d.by, date:d.date, reason:d.note || null, fingerprint:fp };
    rec.approval = null;
    if (rec.status === STATUS.APPROVED || rec.status === STATUS.PUBLISHED)
      rec.status = STATUS.VERIFIED;
    return { id:d.id, applied:true, status:rec.status, rejected:true };
  }
  /* correct */
  rec.correction = { by:d.by, date:d.date, asked:d.note || null, fingerprint:fp };
  rec.approval = null;
  if (rec.status === STATUS.APPROVED || rec.status === STATUS.PUBLISHED)
    rec.status = STATUS.VERIFIED;
  return { id:d.id, applied:true, status:rec.status, correction:true };
}

function applyDecisions(list){
  var results = (list || []).map(applyDecision);
  return {
    results:results,
    applied:results.filter(function(r){ return r.applied; }).length,
    refused:results.filter(function(r){ return !r.applied; })
  };
}

global.PediatricRecords = {
  STATUS:STATUS, STATUS_ORDER:STATUS_ORDER, STATUS_LABEL:STATUS_LABEL,
  isActionable:isActionable, isReviewable:isReviewable,
  REQUIRED:REQUIRED, validateRecord:validateRecord,
  ageEligibility:ageEligibility, weightEligibility:weightEligibility,
  maturityEligibility:maturityEligibility, recordEligibility:recordEligibility,
  LEGACY_ADULT_FROM_YEARS:LEGACY_ADULT_FROM_YEARS,
  RECORDS:RECORDS, all:all, byStatus:byStatus, forDrug:forDrug,
  actionableFor:actionableFor, reviewableFor:reviewableFor, coverage:coverage,
  MATERIAL:MATERIAL, fingerprint:fingerprint, DECISIONS:DECISIONS,
  applyDecision:applyDecision, applyDecisions:applyDecisions
};
})(typeof window !== 'undefined' ? window : this);
