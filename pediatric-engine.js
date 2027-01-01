/* ============================================================================
   ANESTHEO — PEDIATRIC CLASSIFICATION, VALIDATION AND DOSE ARITHMETIC
   ----------------------------------------------------------------------------
   One place that answers four questions the whole application kept answering
   for itself, differently:

     1  WHAT KIND OF PATIENT IS THIS      lifeStage()
     2  IS THIS PATIENT EVEN PLAUSIBLE    validatePatient()
     3  WHAT DOES THIS RATE MEAN IN mL/h  infusion()
     4  IS THIS TCI MODEL VALIDATED HERE  tciEligibility()

   WHAT THIS FILE DOES NOT CONTAIN
   -------------------------------
   Not one milligram per kilogram. There is no dose in here, for any drug, at
   any age. Dose records live in clinical-index.js behind the evidence gate
   that already exists; this file is the arithmetic and the classification
   they are resolved THROUGH. Keeping it empty of clinical values is what lets
   it be unit-tested exhaustively without a reviewer in the loop, and what
   stops a "pediatric engine" from quietly becoming a second, ungoverned
   formulary.

   WHY CLASSIFICATION IS NOT ELIGIBILITY
   -------------------------------------
   lifeStage() reports which developmental band a patient falls in. It does
   NOT decide which doses they may see. clinical-index.js decides that, from
   each record's own reviewed age criteria, and it will keep deciding it.
   A drug licensed from 2 years does not care that the application calls a
   22-month-old a toddler. The bands are for description, triage and warning
   text; per-record criteria are for safety.

   ── THE ARITHMETIC RULE, INHERITED DELIBERATELY ──────────────────────────
   clinical-index.js refuses to convert a boundary through 365.25, because at
   16 years that moves the edge by four days and makes band membership depend
   on an approximation nobody reviewed. The same rule holds here, through the
   same mechanism:

     CALENDAR units  years, months   convert to each other exactly (x12)
     ELAPSED  units  weeks, days     convert to each other exactly (x7)
     ACROSS the two  compared as INTERVALS, and may be undecidable

   "2 months" is 56 to 62 days, so it is certainly past a 28-day boundary.
   "1 month" is 28 to 31 days, so against that same boundary it is genuinely
   undecidable, and this file says so rather than guessing. An undecidable
   stage is reported as `ambiguous` with both candidates named. Nothing
   downstream is permitted to read an ambiguous stage as the earlier or the
   later one; it is a prompt to enter the age more precisely.
   ==========================================================================*/
(function (global) {
'use strict';

/* ── UNITS ────────────────────────────────────────────────────────────────
   The same four the rest of the application speaks, under both the short
   <select> codes engine.html stores and the whole words the clinical model
   uses, so a caller may hand over either. */
var UNIT_LONG  = { d:'days', w:'weeks', mo:'months', y:'years' };
var FAMILY     = { years:'cal', months:'cal', weeks:'ela', days:'ela' };
var IN_FAMILY  = { years:12, months:1, weeks:7, days:1 };   /* -> months | -> days */
/* The days a quantity could possibly span. Conservative on purpose: a month
   is 28 to 31 days because we are not told which month. */
var SPAN       = { days:[1,1], weeks:[7,7], months:[28,31], years:[365,366] };

function longUnit(u){ return UNIT_LONG[u] || (FAMILY[u] ? u : null); }

/* A patient age as given: { value, unit }, unit in either spelling. */
function normAge(age){
  if (!age || age.value == null || !isFinite(age.value)) return null;
  var u = longUnit(age.unit);
  if (!u) return null;
  return { value:Number(age.value), unit:u };
}

function spanDays(q){
  var s = SPAN[q.unit];
  return s ? [q.value * s[0], q.value * s[1]] : null;
}

/* -1 | 0 | 1 | null(undecidable). Identical in behaviour to compareAge() in
   clinical-index.js, and deliberately so: two age comparators that disagree
   on a boundary would put a patient in one band and their dose in another.
   The test suite asserts the two agree across a sweep. */
function compareAge(patient, bound){
  if (!patient || !bound || patient.value == null || bound.value == null) return null;
  var pf = FAMILY[patient.unit], bf = FAMILY[bound.unit];
  if (!pf || !bf) return null;
  if (pf === bf){
    /* An age is COMPLETED units and the bound sets the granularity, so
       203 months against a bound in years is 16, not 16.9. */
    var p = Math.floor((patient.value * IN_FAMILY[patient.unit]) / IN_FAMILY[bound.unit]);
    return p < bound.value ? -1 : (p > bound.value ? 1 : 0);
  }
  var ps = spanDays(patient), bs = spanDays(bound);
  if (!ps || !bs) return null;
  if (ps[1] < bs[0]) return -1;
  if (ps[0] > bs[1]) return 1;
  return null;
}

/* ── THE LIFE STAGES ──────────────────────────────────────────────────────
   Ordered, non-overlapping, and each one's lower edge is the previous one's
   upper edge, so there is no gap a patient can fall through. `from` is
   inclusive, `to` is exclusive, and an absent bound is open.

   PREMATURE NEONATE IS NOT AN AGE BAND and is not in this list. Prematurity
   is a gestational fact, not a postnatal one: a baby born at 28 weeks is
   premature on day 1 and still has a corrected age at six months. It is
   resolved separately, from gestational age, in classify(). Putting it in
   this table would have made "premature" something a patient grows out of
   at 28 days, which is not what the word means.                            */
var STAGES = [
  { id:'term-neonate',  label:'Term neonate',
    from:null,                        to:{ value:28, unit:'days'   } },
  { id:'young-infant',  label:'Young infant',
    from:{ value:28, unit:'days'   }, to:{ value:3,  unit:'months' } },
  { id:'older-infant',  label:'Older infant',
    from:{ value:3,  unit:'months' }, to:{ value:1,  unit:'years'  } },
  { id:'toddler',       label:'Toddler',
    from:{ value:1,  unit:'years'  }, to:{ value:3,  unit:'years'  } },
  { id:'child',         label:'Child',
    from:{ value:3,  unit:'years'  }, to:{ value:12, unit:'years'  } },
  { id:'adolescent',    label:'Adolescent',
    from:{ value:12, unit:'years'  }, to:{ value:18, unit:'years'  } },
  { id:'adult',         label:'Adult',
    from:{ value:18, unit:'years'  }, to:null }
];
var STAGE_BY_ID = {};
for (var si = 0; si < STAGES.length; si++) STAGE_BY_ID[STAGES[si].id] = STAGES[si];

/* ── PREMATURITY ──────────────────────────────────────────────────────────
   Term is 37 completed weeks. Below that the patient is premature, and stays
   premature: the band is reported alongside the postnatal stage rather than
   instead of it, because a preterm two-month-old is both a young infant and
   an ex-preterm infant and a dose rule may key on either.

   POSTMENSTRUAL AGE is gestational age plus postnatal age, in weeks. It is
   the parameter most neonatal records are actually written against, and it
   is computed here once so no caller has to add two numbers in two units.  */
var TERM_WEEKS = 37;

function weeksFromAge(a){
  /* Postnatal age in weeks. Elapsed units are exact; calendar units are not,
     so a month is taken at its mean length and the result is marked
     approximate. PMA is a continuous quantity used for description and for
     model gating, never for a band edge, so an approximation is admissible
     here in a way it is not in compareAge(). */
  if (!a) return null;
  if (a.unit === 'days')   return { weeks:a.value / 7,       exact:true  };
  if (a.unit === 'weeks')  return { weeks:a.value,           exact:true  };
  if (a.unit === 'months') return { weeks:a.value * 4.348,   exact:false };
  if (a.unit === 'years')  return { weeks:a.value * 52.1775, exact:false };
  return null;
}

/* ── CLASSIFY ─────────────────────────────────────────────────────────────
   Returns, for any patient this application can represent:

     { stage, label, ambiguous, candidates, premature, gestationWeeks,
       postmenstrualWeeks, pediatric, neonatal }

   `stage` is null exactly when the age is missing or the boundary comparison
   is undecidable; in the undecidable case `candidates` names every stage the
   patient could be in and `ambiguous` is true. A caller that needs a single
   answer must handle null — there is no default and no nearest match.      */
function classify(patient){
  var p = patient || {};
  var age = normAge(p.age);
  var ga  = (p.gestationWeeks != null && isFinite(p.gestationWeeks))
              ? Number(p.gestationWeeks) : null;

  var out = { stage:null, label:null, ambiguous:false, candidates:[],
              premature:null, gestationWeeks:ga, postmenstrualWeeks:null,
              pediatric:null, neonatal:null, ageKnown:!!age };

  if (ga != null) out.premature = ga < TERM_WEEKS;

  if (!age) return out;

  /* PMA = GA + postnatal age, both in weeks. Only computable with a GA. */
  if (ga != null){
    var w = weeksFromAge(age);
    if (w) out.postmenstrualWeeks = Math.round((ga + w.weeks) * 10) / 10;
  }

  /* Walk the ordered bands. A stage matches when the patient is at or past
     its lower edge and strictly below its upper edge. Any comparison that
     comes back undecidable makes that stage a CANDIDATE rather than a match,
     and candidates accumulate: 1 month is undecidable against the 28-day
     edge, so term-neonate and young-infant are both possible and neither is
     asserted. */
  var matched = null, candidates = [];
  for (var i = 0; i < STAGES.length; i++){
    var s = STAGES[i];
    var aboveLow = true, belowHigh = true, unsure = false;
    if (s.from){
      var c = compareAge(age, s.from);
      if (c === null) unsure = true; else aboveLow = (c >= 0);
    }
    if (s.to){
      var c2 = compareAge(age, s.to);
      if (c2 === null) unsure = true; else belowHigh = (c2 < 0);
    }
    if (unsure){
      /* Undecidable on one edge: possible only if the decidable edge allows. */
      if (aboveLow && belowHigh) candidates.push(s.id);
    } else if (aboveLow && belowHigh){
      matched = s; candidates.push(s.id);
    }
  }

  if (matched && candidates.length === 1){
    out.stage = matched.id; out.label = matched.label;
  } else if (candidates.length){
    out.ambiguous = true;
  }
  out.candidates = candidates;

  /* PEDIATRIC AND NEONATAL, derived from the stage rather than re-tested, so
     there is exactly one boundary in this file and not three. Both are null
     while the stage is unknown — "not yet known" is not "no". */
  if (out.stage){
    out.pediatric = (out.stage !== 'adult');
    out.neonatal  = (out.stage === 'term-neonate');
  } else if (out.ambiguous){
    /* An ambiguous stage can still settle these two questions when every
       candidate agrees: 1 month is either a term neonate or a young infant,
       and both are paediatric. */
    var allPeds = candidates.every(function(id){ return id !== 'adult'; });
    var noPeds  = candidates.every(function(id){ return id === 'adult'; });
    out.pediatric = allPeds ? true : (noPeds ? false : null);
    var allNeo = candidates.every(function(id){ return id === 'term-neonate'; });
    var noNeo  = candidates.every(function(id){ return id !== 'term-neonate'; });
    out.neonatal = allNeo ? true : (noNeo ? false : null);
  }
  return out;
}

/* ── PATIENT INPUT VALIDATION ─────────────────────────────────────────────
   TWO SEVERITIES, AND THE DIFFERENCE IS WHETHER ARITHMETIC MAY PROCEED.

     error    the value cannot be true of any patient, so every number
              derived from it would be wrong. Calculation must not run.
     warning  the value is unusual but a real patient could have it. The
              clinician is told and the calculation proceeds.

   A 15 cm height on a two-month-old is the case that prompted this. It is
   not a plausible height for anyone — the shortest recorded adults are near
   55 cm and a 24-week fetus is about 30 cm — so it is an error, and it was
   previously accepted silently and fed into body-surface-area.

   THE PLAUSIBILITY WINDOWS ARE DELIBERATELY WIDE. They are there to catch a
   unit confusion or a typo (3 kg typed as 30, 15 cm meant as 51), not to
   second-guess a clinician looking at a real child. Anything inside human
   variation passes without comment. These bounds are engineering limits on
   what the arithmetic can be trusted with; they are NOT a growth reference,
   and nothing here estimates a weight or a height from an age.            */
var LIMITS = {
  /* Absolute survivable extremes, generously outside any real patient. */
  weightKg: { error:[0.3, 400],  warn:[2.0, 200] },
  heightCm: { error:[25,  260],  warn:[45,  220] },
  ageYears: { error:[0,   130],  warn:[0,   115] },
  gestationWeeks: { error:[20, 45], warn:[22, 43] }
};

function issue(sev, field, code, message){
  return { severity:sev, field:field, code:code, message:message };
}

/* Cross-checks that need two fields at once live here, separately from the
   single-field ranges, because they can only run when both are present and
   they must not fire as "missing field" noise while one is still being
   typed. */
function consistencyIssues(stage, weight, height, ageYears){
  var out = [];
  /* A neonate who weighs more than a small adult, or an adult who weighs
     less than a newborn, is a unit or an age-unit error far more often than
     it is a patient. The thresholds are set where no real patient lives. */
  if (stage && weight != null){
    /* ── THE CEILING ONLY EXISTED FOR THE FIRST THREE MONTHS ────────────
       This rule covered term-neonate and young-infant and stopped there, so
       "8 months, 70 kg" and "1 year, 70 kg" — the commonest age-unit slip
       there is, a weight typed for the adult the clinician had in mind — were
       returned with no issues at all. The Crisis Center then printed 175 mg
       of dantrolene and a 105 mL lipid bolus for an infant and said nothing,
       because a panel can only repeat a warning the validator raises.

       THESE ARE UNIT-SLIP DETECTORS, NOT CLINICAL LIMITS, and they are
       warnings in every case: nothing is rejected, no dose is withheld, and
       the calculation proceeds. Each threshold is set roughly at twice the
       97th centile for the band, which is far outside any growth chart and
       well clear of severe childhood obesity, so a real patient — including
       a large one — is not flagged. Adolescents have no ceiling at all,
       because the weights in question are ordinary at that age.

       A CEILING IS NOT A CENTILE. No growth-reference data is asserted here
       and none is needed: the question is whether the number could have come
       from the wrong field or the wrong unit, not what a child should weigh. */
    var CEIL = { 'term-neonate':15, 'young-infant':15, 'older-infant':20,
                 'toddler':30, 'child':60 };
    var LABEL = { 'term-neonate':'under 3 months', 'young-infant':'under 3 months',
                  'older-infant':'under 1 year', 'toddler':'aged 1 to 3 years',
                  'child':'aged 3 to 12 years' };
    if (Object.prototype.hasOwnProperty.call(CEIL, stage) && weight > CEIL[stage])
      out.push(issue('warning','weight','weight-high-for-stage',
        'Weight is high for a patient ' + LABEL[stage] +
        '. Check the age unit and the weight unit.'));
    /* The same slip the other way: a year typed as a month, or a weight in
       pounds read as kilograms, on a patient old enough that no human being
       weighs this little. 5 kg is below the 0.1st centile at two years. */
    if ((stage === 'toddler' || stage === 'child' || stage === 'adolescent') && weight < 5)
      out.push(issue('warning','weight','weight-low-for-stage',
        'Weight is low for a patient of this age. Check the age unit and the weight unit.'));
    if (stage === 'adult' && weight < 25)
      out.push(issue('warning','weight','weight-low-for-stage',
        'Weight is low for an adult. Check whether the age unit should be months rather than years.'));
  }
  /* Height and weight that cannot describe the same body. BMI is not valid
     in small children, so this only runs where height is large enough for
     the ratio to mean anything, and it is a warning in every case. */
  if (weight != null && height != null && height >= 100){
    var bmi = weight / Math.pow(height / 100, 2);
    if (bmi < 8)
      out.push(issue('warning','weight','bmi-implausible-low',
        'Height and weight are inconsistent: the implied BMI is below 8. Check both values.'));
    if (bmi > 70)
      out.push(issue('warning','weight','bmi-implausible-high',
        'Height and weight are inconsistent: the implied BMI is above 70. Check both values.'));
  }
  /* Height recorded as shorter than a term newborn on a patient who is well
     past newborn. Catches cm/inch confusion and dropped digits. */
  if (height != null && ageYears != null && ageYears >= 2 && height < 60)
    out.push(issue('error','height','height-impossible-for-age',
      'Height is impossible for a patient of this age. Check the unit — this field is centimetres.'));
  return out;
}

/* validatePatient({ age:{value,unit}, weightKg, heightCm, gestationWeeks })
     -> { ok, errors, warnings, issues, canCalculate, stage }

   `ok` is true when there is no error. `canCalculate` is stricter: it also
   requires the parameters dose arithmetic actually needs — an age and a
   weight — to be present and sound. A page may render a patient banner when
   `ok`; it may multiply a dose only when `canCalculate`.                   */
function validatePatient(input){
  var p = input || {};
  var issues = [];
  var age = normAge(p.age);
  var weight = (p.weightKg == null || p.weightKg === '') ? null : Number(p.weightKg);
  var height = (p.heightCm == null || p.heightCm === '') ? null : Number(p.heightCm);
  var ga = (p.gestationWeeks == null || p.gestationWeeks === '') ? null : Number(p.gestationWeeks);

  /* ── AGE ── */
  if (p.age && p.age.value != null && p.age.value !== '' && !age)
    issues.push(issue('error','age','age-unit-unknown',
      'Age unit is not recognised. Use days, weeks, months or years.'));
  if (age){
    if (!isFinite(age.value))
      issues.push(issue('error','age','age-not-a-number','Age is not a number.'));
    else if (age.value < 0)
      issues.push(issue('error','age','age-negative','Age cannot be negative.'));
    else {
      var yrs = age.unit === 'years'  ? age.value
              : age.unit === 'months' ? age.value / 12
              : age.unit === 'weeks'  ? age.value * 7 / 365.25
              :                         age.value / 365.25;
      if (yrs > LIMITS.ageYears.error[1])
        issues.push(issue('error','age','age-implausible',
          'Age exceeds any recorded human lifespan. Check the value and the unit.'));
      else if (yrs > LIMITS.ageYears.warn[1])
        issues.push(issue('warning','age','age-very-high',
          'Age is unusually high. Confirm the value and the unit.'));
      /* A whole-number age in years on an infant is the commonest unit slip
         in this form: "2" meaning two months, left on the default of years. */
      if (age.unit === 'years' && age.value > 0 && age.value < 1)
        issues.push(issue('warning','age','age-fractional-years',
          'Age is a fraction of a year. Entering it in months or weeks is more precise.'));
    }
  }

  /* ── WEIGHT ── */
  if (weight != null){
    if (!isFinite(weight))
      issues.push(issue('error','weight','weight-not-a-number','Weight is not a number.'));
    else if (weight <= 0)
      issues.push(issue('error','weight','weight-not-positive',
        'Weight must be greater than zero. Every dose on this page is multiplied by it.'));
    else if (weight < LIMITS.weightKg.error[0] || weight > LIMITS.weightKg.error[1])
      issues.push(issue('error','weight','weight-implausible',
        'Weight is outside any plausible human range. Check the unit — this field is kilograms.'));
    else if (weight < LIMITS.weightKg.warn[0] || weight > LIMITS.weightKg.warn[1])
      issues.push(issue('warning','weight','weight-unusual',
        'Weight is unusual. Confirm the value before using a calculated dose.'));
  }

  /* ── HEIGHT ── */
  if (height != null){
    if (!isFinite(height))
      issues.push(issue('error','height','height-not-a-number','Height is not a number.'));
    else if (height <= 0)
      issues.push(issue('error','height','height-not-positive','Height must be greater than zero.'));
    else if (height < LIMITS.heightCm.error[0] || height > LIMITS.heightCm.error[1])
      issues.push(issue('error','height','height-implausible',
        'Height is outside any plausible human range. Check the unit — this field is centimetres.'));
    else if (height < LIMITS.heightCm.warn[0] || height > LIMITS.heightCm.warn[1])
      issues.push(issue('warning','height','height-unusual',
        'Height is unusual. Confirm the value before using a derived measure.'));
  }

  /* ── GESTATIONAL AGE ── */
  if (ga != null){
    if (!isFinite(ga) || ga < LIMITS.gestationWeeks.error[0] || ga > LIMITS.gestationWeeks.error[1])
      issues.push(issue('error','gestationWeeks','gestation-implausible',
        'Gestational age at birth should be between 20 and 45 weeks.'));
    else if (ga < LIMITS.gestationWeeks.warn[0] || ga > LIMITS.gestationWeeks.warn[1])
      issues.push(issue('warning','gestationWeeks','gestation-extreme',
        'Gestational age is at the edge of viability or past term. Confirm the value.'));
  }

  var cls = classify({ age:p.age, gestationWeeks:ga });
  var ageYearsForCheck = age
    ? (age.unit === 'years' ? age.value : age.unit === 'months' ? age.value / 12
       : age.unit === 'weeks' ? age.value * 7 / 365.25 : age.value / 365.25)
    : null;
  /* ── A CROSS-CHECK NEEDS TWO FIELDS THAT ARE BOTH WORTH COMPARING ──────
     These ran unconditionally, so a weight of 500 kg collected its hard
     "outside any plausible human range" error AND a "high for a patient aged
     3 to 12 years" warning, and an age of -5 years — which classifies as a
     neonate because nothing below zero has a band — made every weight above
     15 kg look like a second, separate problem. Two messages for one mistake
     is how a clinician learns to stop reading the banner.

     A field that is already wrong is excluded from the comparison; the field
     it would have been compared against keeps its own checks. */
  var errSoFar = {};
  for (var ei = 0; ei < issues.length; ei++)
    if (issues[ei].severity === 'error') errSoFar[issues[ei].field] = true;
  issues = issues.concat(consistencyIssues(
    errSoFar.age ? null : cls.stage,
    errSoFar.weight ? null : weight,
    errSoFar.height ? null : height,
    errSoFar.age ? null : ageYearsForCheck));

  if (cls.ambiguous)
    issues.push(issue('warning','age','age-band-ambiguous',
      'This age falls on a band boundary and could be ' +
      cls.candidates.map(function(id){ return (STAGE_BY_ID[id]||{}).label || id; }).join(' or ') +
      '. Enter the age in days for an exact classification.'));

  var errors   = issues.filter(function(i){ return i.severity === 'error';   });
  var warnings = issues.filter(function(i){ return i.severity === 'warning'; });

  return {
    ok: errors.length === 0,
    errors: errors, warnings: warnings, issues: issues,
    canCalculate: errors.length === 0 && !!age && weight != null && weight > 0,
    stage: cls.stage, classification: cls
  };
}

/* ── INFUSION ARITHMETIC ──────────────────────────────────────────────────
   THE CONVERSION THAT KILLS PEOPLE IS mcg/mg AND min/h, so it is done once,
   here, from an explicit table, and never inline at a call site.

   Every rate is reduced to a canonical mcg/kg/min, then expanded again. No
   pair of units is converted directly into another pair, which is how a
   factor of 60 gets applied twice or not at all.                           */
var RATE_TO_MCG_KG_MIN = {
  'mcg/kg/min': 1,
  'mcg/kg/h'  : 1 / 60,
  'mg/kg/h'   : 1000 / 60,
  'mg/kg/min' : 1000,
  'ng/kg/min' : 1 / 1000,
  'mcg/min'   : null,          /* not weight-based — handled separately */
  'units/kg/h': null,
  'units/kg/min': null
};
/* Mass units, to micrograms. `units` is deliberately absent: a Unit is not a
   mass and cannot be converted to one. Vasopressin and insulin are dosed in
   Units and the arithmetic carries them through untouched. */
var MASS_TO_MCG = { ng:0.001, mcg:1, mg:1000, g:1000000 };

function isWeightBasedRate(unit){
  return Object.prototype.hasOwnProperty.call(RATE_TO_MCG_KG_MIN, unit) &&
         RATE_TO_MCG_KG_MIN[unit] != null;
}

/* ── PRACTICAL DELIVERY THRESHOLDS ────────────────────────────────────────
   These are PUMP AND SYRINGE limits, not clinical recommendations, and they
   are labelled as such everywhere they surface. A syringe driver asked for
   0.02 mL/h is being asked for roughly one drop every two hours, which it
   cannot deliver evenly and which makes the actual plasma concentration a
   function of the pump's stiction rather than of the prescription. The
   answer is a more dilute solution, which is why the flag names dilution.

   A bolus below 0.1 mL cannot be measured accurately in a 2 mL syringe and
   is the classic neonatal ten-fold error. Both numbers are stated here so a
   reviewer can change them in one place.                                   */
var PRACTICAL = { minRateMlH:0.5, minBolusMl:0.1, maxSensibleRateMlH:200 };

/* infusion({ rate, rateUnit, weightKg, concentration, concentrationUnit,
              perMl })
     rate                the prescribed number
     rateUnit            one of RATE_TO_MCG_KG_MIN's keys
     weightKg            patient weight
     concentration       amount of drug per `perMl` millilitres, in
                         concentrationUnit. Example: 4 mg in 1 mL ->
                         { concentration:4, concentrationUnit:'mg', perMl:1 }

   Returns { ok, mlPerHour, mcgPerMin, mcgPerHour, mgPerHour, flags[], reason }

   NOTHING IS ASSUMED. With no concentration supplied the function returns
   the mass rates and `mlPerHour:null`, with reason 'concentration-required'.
   It never picks a "standard" bag or a "usual" dilution, because the syringe
   in the room is the only concentration that matters and the application
   cannot see it.                                                           */
function infusion(spec){
  var s = spec || {};
  var flags = [];
  var out = { ok:false, mlPerHour:null, mcgPerMin:null, mcgPerHour:null,
              mgPerHour:null, flags:flags, reason:null };

  if (s.rate == null || !isFinite(s.rate) || s.rate < 0){
    out.reason = 'rate-invalid'; return out;
  }
  var unit = s.rateUnit;
  if (!Object.prototype.hasOwnProperty.call(RATE_TO_MCG_KG_MIN, unit)){
    out.reason = 'rate-unit-unknown'; return out;
  }

  /* UNIT-DOSED DRUGS leave the mass pathway entirely. */
  var unitDosed = (unit === 'units/kg/h' || unit === 'units/kg/min');
  if (unitDosed){
    if (s.weightKg == null || !(s.weightKg > 0)){ out.reason = 'weight-required'; return out; }
    var perHourU = unit === 'units/kg/h' ? s.rate * s.weightKg
                                         : s.rate * s.weightKg * 60;
    out.unitsPerHour = perHourU;
    if (s.concentration != null && s.concentrationUnit === 'units' && s.perMl > 0){
      out.mlPerHour = perHourU / (s.concentration / s.perMl);
    } else {
      out.reason = 'concentration-required';
    }
    out.ok = out.mlPerHour != null;
    applyPracticalFlags(out, flags);
    return out;
  }

  if (!isWeightBasedRate(unit)){ out.reason = 'rate-unit-unsupported'; return out; }
  if (s.weightKg == null || !(s.weightKg > 0)){ out.reason = 'weight-required'; return out; }

  /* Canonical form, then back out. One multiplication each way. */
  var mcgKgMin = s.rate * RATE_TO_MCG_KG_MIN[unit];
  out.mcgPerMin  = mcgKgMin * s.weightKg;
  out.mcgPerHour = out.mcgPerMin * 60;
  out.mgPerHour  = out.mcgPerHour / 1000;

  if (s.concentration == null || !(s.concentration > 0) || !(s.perMl > 0)){
    out.reason = 'concentration-required';
    return out;                                   /* mass rates are still valid */
  }
  var cUnit = s.concentrationUnit;
  if (!Object.prototype.hasOwnProperty.call(MASS_TO_MCG, cUnit)){
    out.reason = 'concentration-unit-unknown'; return out;
  }
  var mcgPerMl = (s.concentration * MASS_TO_MCG[cUnit]) / s.perMl;
  out.mlPerHour = out.mcgPerHour / mcgPerMl;
  out.ok = true;
  applyPracticalFlags(out, flags);
  return out;
}

function applyPracticalFlags(out, flags){
  if (out.mlPerHour == null) return;
  if (out.mlPerHour > 0 && out.mlPerHour < PRACTICAL.minRateMlH)
    flags.push({ code:'rate-below-practical',
      message:'Calculated rate is below ' + PRACTICAL.minRateMlH +
              ' mL/h. A syringe driver cannot deliver this evenly — use a more ' +
              'dilute solution and recalculate.' });
  if (out.mlPerHour > PRACTICAL.maxSensibleRateMlH)
    flags.push({ code:'rate-above-practical',
      message:'Calculated rate is above ' + PRACTICAL.maxSensibleRateMlH +
              ' mL/h. Check the concentration — a more concentrated solution ' +
              'is usually intended.' });
}

/* bolusVolume({ dose, doseUnit, weightKg, perKg, concentration,
                 concentrationUnit, perMl })
   The same discipline for a single dose. `perKg` says whether `dose` is per
   kilogram or already a total.                                             */
function bolusVolume(spec){
  var s = spec || {};
  var flags = [];
  var out = { ok:false, totalMcg:null, totalMg:null, volumeMl:null,
              flags:flags, reason:null };
  if (s.dose == null || !isFinite(s.dose) || s.dose < 0){ out.reason = 'dose-invalid'; return out; }
  if (!Object.prototype.hasOwnProperty.call(MASS_TO_MCG, s.doseUnit)){
    out.reason = 'dose-unit-unknown'; return out;
  }
  var total = s.dose * MASS_TO_MCG[s.doseUnit];
  if (s.perKg){
    if (s.weightKg == null || !(s.weightKg > 0)){ out.reason = 'weight-required'; return out; }
    total *= s.weightKg;
  }
  out.totalMcg = total;
  out.totalMg  = total / 1000;

  if (s.concentration == null || !(s.concentration > 0) || !(s.perMl > 0)){
    out.reason = 'concentration-required'; return out;
  }
  if (!Object.prototype.hasOwnProperty.call(MASS_TO_MCG, s.concentrationUnit)){
    out.reason = 'concentration-unit-unknown'; return out;
  }
  var mcgPerMl = (s.concentration * MASS_TO_MCG[s.concentrationUnit]) / s.perMl;
  out.volumeMl = total / mcgPerMl;
  out.ok = true;
  if (out.volumeMl > 0 && out.volumeMl < PRACTICAL.minBolusMl)
    flags.push({ code:'volume-below-measurable',
      message:'Calculated volume is below ' + PRACTICAL.minBolusMl +
              ' mL and cannot be measured accurately. Dilute before drawing up.' });
  return out;
}

/* ── TCI MODEL POPULATIONS ────────────────────────────────────────────────
   WHAT THIS TABLE IS, AND WHAT IT IS NOT.

   It records the population each pharmacokinetic model was DEVELOPED AND
   VALIDATED IN, and the patient parameters each one requires. That is a
   bibliographic fact about the model, and it is the fact needed to answer
   "may I use this model on this patient".

   IT CONTAINS NO TARGET CONCENTRATIONS. Not one. A target is a clinical
   recommendation and this application holds no reviewed record for any of
   them — engine.html already says so, and this table does not quietly
   contradict it. Ranges go in only through the evidence gate in
   clinical-index.js, after review.

   `evidence` on each entry is the citation for the population bounds. Where
   this repository has not yet verified a bound against the primary paper the
   field is `null` and `verified:false`, and tciEligibility() reports the
   model as unverified rather than asserting a limit it cannot support.    */
var TCI_MODELS = [
  { id:'marsh', drug:'propofol', label:'Marsh',
    requires:['weight'],
    population:{ minAgeYears:16, maxAgeYears:null },
    targeting:['plasma','effect-site'],
    verified:false, evidence:null,
    note:'Adult model. Weight is the only covariate; it does not adjust for age.' },

  { id:'schnider', drug:'propofol', label:'Schnider',
    requires:['weight','height','age','sex'],
    population:{ minAgeYears:16, maxAgeYears:null },
    targeting:['plasma','effect-site'],
    verified:false, evidence:null,
    note:'Adult model. Requires height and sex for lean body mass; behaves unreliably at extremes of body habitus.' },

  { id:'kataria', drug:'propofol', label:'Kataria',
    requires:['weight','age'],
    population:{ minAgeYears:3, maxAgeYears:11 },
    targeting:['plasma'],
    verified:false, evidence:null,
    note:'Paediatric model derived in children. Not derived in infants or neonates.' },

  { id:'paedfusor', drug:'propofol', label:'Paedfusor',
    requires:['weight','age'],
    population:{ minAgeYears:1, maxAgeYears:16 },
    targeting:['plasma'],
    verified:false, evidence:null,
    note:'Paediatric model. Not derived in neonates.' },

  { id:'eleveld-propofol', drug:'propofol', label:'Eleveld (propofol)',
    requires:['weight','height','age','sex'],
    population:{ minAgeYears:null, maxAgeYears:null },
    targeting:['plasma','effect-site'],
    verified:false, evidence:null,
    note:'General-purpose model pooled across a wide age range. Population bounds not yet verified in this repository.' },

  { id:'minto', drug:'remifentanil', label:'Minto',
    requires:['weight','height','age','sex'],
    population:{ minAgeYears:12, maxAgeYears:null },
    targeting:['plasma','effect-site'],
    verified:false, evidence:null,
    note:'Adult model. Requires lean body mass, so height and sex are mandatory.' },

  { id:'eleveld-remifentanil', drug:'remifentanil', label:'Eleveld (remifentanil)',
    requires:['weight','height','age','sex'],
    population:{ minAgeYears:null, maxAgeYears:null },
    targeting:['plasma','effect-site'],
    verified:false, evidence:null,
    note:'General-purpose model. Population bounds not yet verified in this repository.' }
];

/* tciEligibility(modelId, patient)
     -> { model, usable, state, missing[], reason }

   `state` is one of:
     'outside-population'   the model's validated range excludes this patient
     'parameters-missing'   in range, but a required covariate is absent
     'unverified-bounds'    this repository has not verified the model's
                            population limits, so no claim is made either way
     'in-population'        in range and fully parameterised

   `usable` is true ONLY for 'in-population'. An unverified model is not
   presented as usable: absence of a verified bound is not evidence that the
   patient is inside it.                                                    */
function tciEligibility(modelId, patient){
  var m = null;
  for (var i = 0; i < TCI_MODELS.length; i++) if (TCI_MODELS[i].id === modelId) m = TCI_MODELS[i];
  if (!m) return { model:null, usable:false, state:'unknown-model', missing:[],
                   reason:'No such pharmacokinetic model.' };

  var p = patient || {};
  var cls = classify(p);
  var missing = [];
  if (m.requires.indexOf('weight') >= 0 && !(p.weightKg > 0)) missing.push('weight');
  if (m.requires.indexOf('height') >= 0 && !(p.heightCm > 0)) missing.push('height');
  if (m.requires.indexOf('age')    >= 0 && !cls.ageKnown)     missing.push('age');
  if (m.requires.indexOf('sex')    >= 0 && !p.sex)            missing.push('sex');

  if (!m.verified)
    return { model:m, usable:false, state:'unverified-bounds', missing:missing,
             reason:'The validated population for ' + m.label + ' has not been verified ' +
                    'against its source publication in this application, so it is not ' +
                    'offered for any patient.' };

  var age = normAge(p.age);
  if (age && m.population){
    if (m.population.minAgeYears != null){
      var cMin = compareAge(age, { value:m.population.minAgeYears, unit:'years' });
      if (cMin === -1)
        return { model:m, usable:false, state:'outside-population', missing:missing,
                 reason:m.label + ' was validated from ' + m.population.minAgeYears +
                        ' years. This patient is below that range.' };
    }
    if (m.population.maxAgeYears != null){
      var cMax = compareAge(age, { value:m.population.maxAgeYears, unit:'years' });
      if (cMax === 1)
        return { model:m, usable:false, state:'outside-population', missing:missing,
                 reason:m.label + ' was validated to ' + m.population.maxAgeYears +
                        ' years. This patient is above that range.' };
    }
  }
  if (missing.length)
    return { model:m, usable:false, state:'parameters-missing', missing:missing,
             reason:m.label + ' needs ' + missing.join(', ') + ' before it can run.' };

  return { model:m, usable:true, state:'in-population', missing:[],
           reason:null };
}

/* Every model's verdict for one patient, for the TIVA panel to render as a
   list rather than as a single yes or no. */
function tciOptions(patient, drug){
  return TCI_MODELS
    .filter(function(m){ return !drug || m.drug === drug; })
    .map(function(m){ return tciEligibility(m.id, patient); });
}

global.PediatricEngine = {
  /* classification */
  STAGES:STAGES, STAGE_BY_ID:STAGE_BY_ID, TERM_WEEKS:TERM_WEEKS,
  classify:classify, compareAge:compareAge, normAge:normAge,
  /* validation */
  LIMITS:LIMITS, validatePatient:validatePatient,
  /* arithmetic */
  PRACTICAL:PRACTICAL, RATE_UNITS:RATE_TO_MCG_KG_MIN, MASS_TO_MCG:MASS_TO_MCG,
  infusion:infusion, bolusVolume:bolusVolume,
  /* TCI */
  TCI_MODELS:TCI_MODELS, tciEligibility:tciEligibility, tciOptions:tciOptions
};
})(typeof window !== 'undefined' ? window : this);
