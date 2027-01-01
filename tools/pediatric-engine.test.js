#!/usr/bin/env node
/* pediatric-engine.test.js
 *
 * The pediatric classification, validation and dose arithmetic, tested
 * without a browser. Everything under test is pure: no DOM, no network, no
 * clock. A failure here is a defect in the arithmetic, never a flaky render.
 *
 * ── WHAT THESE TESTS ARE FOR ──────────────────────────────────────────────
 * Three classes of bug, all of which this application has either shipped or
 * come close to:
 *
 *   1  A BOUNDARY THAT MOVES. Two age comparators in two files, agreeing
 *      today and disagreeing after someone "simplifies" one of them. The
 *      sweep in section 2 compares them across every unit pair and would
 *      fail on the first divergence.
 *
 *   2  A FACTOR OF 60 OR 1000. mcg/kg/min read as mcg/kg/h, or mg taken for
 *      mcg. Section 4 pins every conversion against a hand-computed value.
 *
 *   3  A NUMBER DERIVED FROM AN IMPOSSIBLE PATIENT. The 15 cm two-month-old
 *      that prompted this work. Section 3 asserts it is rejected, and
 *      asserts the rejection is an error rather than a warning.
 */
const fs = require('fs');
const vm = require('vm');

const REPO = '/home/user/anestheo-website';
const sandbox = { window:{}, console };
sandbox.global = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(REPO + '/pediatric-engine.js', 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(REPO + '/clinical-index.js', 'utf8'), sandbox);
const PE = sandbox.window.PediatricEngine;
const CC = sandbox.window.ClinicalContent;

let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, detail){
  if (cond){ pass++; }
  else { fail++; failures.push(name + (detail ? '  — ' + detail : '')); }
}
function eq(actual, expected, name){
  ok(actual === expected, name, 'expected ' + JSON.stringify(expected) +
                                ', got ' + JSON.stringify(actual));
}
function near(actual, expected, tol, name){
  ok(actual != null && Math.abs(actual - expected) <= tol, name,
     'expected ~' + expected + ' (+/-' + tol + '), got ' + actual);
}
function section(t){ console.log('\n── ' + t); }

/* ══ 1 · LIFE STAGE CLASSIFICATION ══════════════════════════════════════ */
section('1 · life stage classification');

const stageCases = [
  [{ value:0,  unit:'days'   }, 'term-neonate'],
  [{ value:1,  unit:'days'   }, 'term-neonate'],
  [{ value:27, unit:'days'   }, 'term-neonate'],
  [{ value:2,  unit:'weeks'  }, 'term-neonate'],
  [{ value:29, unit:'days'   }, 'young-infant'],
  [{ value:6,  unit:'weeks'  }, 'young-infant'],
  [{ value:2,  unit:'months' }, 'young-infant'],
  [{ value:3,  unit:'months' }, 'older-infant'],
  [{ value:6,  unit:'months' }, 'older-infant'],
  [{ value:11, unit:'months' }, 'older-infant'],
  [{ value:1,  unit:'years'  }, 'toddler'],
  [{ value:2,  unit:'years'  }, 'toddler'],
  [{ value:3,  unit:'years'  }, 'child'],
  [{ value:11, unit:'years'  }, 'child'],
  [{ value:12, unit:'years'  }, 'adolescent'],
  [{ value:17, unit:'years'  }, 'adolescent'],
  [{ value:18, unit:'years'  }, 'adult'],
  [{ value:80, unit:'years'  }, 'adult'],
];
for (const [age, expected] of stageCases){
  const c = PE.classify({ age });
  eq(c.stage, expected, 'stage of ' + age.value + ' ' + age.unit);
}

/* The user's reported patient, named explicitly so a regression is readable. */
{
  const c = PE.classify({ age:{ value:2, unit:'mo' } });
  eq(c.stage, 'young-infant', '2-month-old (short unit code "mo") classifies');
  eq(c.pediatric, true,       '2-month-old is paediatric');
  eq(c.neonatal,  false,      '2-month-old is not neonatal');
}

/* ── AMBIGUITY IS REPORTED, NOT GUESSED ──────────────────────────────────
   1 month spans 28–31 days and the neonate boundary is 28 days, so the stage
   is genuinely undecidable. The engine must say so and must still settle the
   questions every candidate agrees on. */
{
  const c = PE.classify({ age:{ value:1, unit:'months' } });
  eq(c.stage, null,      '1 month: no single stage asserted');
  eq(c.ambiguous, true,  '1 month: reported ambiguous');
  ok(c.candidates.includes('term-neonate') && c.candidates.includes('young-infant'),
     '1 month: both candidate stages named', JSON.stringify(c.candidates));
  eq(c.pediatric, true,  '1 month: paediatric is still decidable');
}

/* Every patient the application can represent lands somewhere. */
{
  let unplaced = 0;
  for (let d = 0; d <= 365 * 20; d += 7){
    const c = PE.classify({ age:{ value:d, unit:'days' } });
    if (!c.stage && !c.ambiguous) unplaced++;
  }
  eq(unplaced, 0, 'no gap between bands across 20 years sampled weekly');
}

/* ── PREMATURITY ─────────────────────────────────────────────────────── */
{
  const c = PE.classify({ age:{ value:10, unit:'days' }, gestationWeeks:28 });
  eq(c.premature, true, '28 weeks gestation is premature');
  near(c.postmenstrualWeeks, 29.4, 0.2, 'PMA = GA + postnatal age');
  const t = PE.classify({ age:{ value:10, unit:'days' }, gestationWeeks:39 });
  eq(t.premature, false, '39 weeks gestation is not premature');
  /* Prematurity survives infancy — it is not a band you age out of. */
  const old = PE.classify({ age:{ value:6, unit:'months' }, gestationWeeks:28 });
  eq(old.premature, true,        'ex-preterm at 6 months is still flagged premature');
  eq(old.stage,     'older-infant', 'ex-preterm at 6 months is still staged by postnatal age');
}

/* ══ 2 · THE TWO COMPARATORS MAY NOT DRIFT APART ════════════════════════
   clinical-index.js decides dose eligibility with its own compareAge().
   pediatric-engine.js decides band membership with its own. If they ever
   disagree, a patient is in one band and their dose is in another, which is
   precisely the class of bug that is invisible until it reaches a child. */
section('2 · age comparator agreement with clinical-index.js');
{
  const units = ['days','weeks','months','years'];
  const values = [0,1,2,3,7,12,16,18,27,28,29,30,31,52,60,100,364,365,366];
  let compared = 0, diverged = 0, firstDiff = null;
  for (const pu of units) for (const bu of units)
    for (const pv of values) for (const bv of values){
      const a = PE.compareAge({ value:pv, unit:pu }, { value:bv, unit:bu });
      const b = CC.compareAge({ value:pv, unit:pu }, { value:bv, unit:bu });
      compared++;
      if (a !== b){ diverged++; if (!firstDiff) firstDiff = `${pv}${pu} vs ${bv}${bu}: PE=${a} CC=${b}`; }
    }
  console.log('   compared ' + compared + ' age/boundary pairs');
  eq(diverged, 0, 'the two comparators agree on every pair', firstDiff || '');
}

/* ══ 3 · PATIENT INPUT VALIDATION ═══════════════════════════════════════ */
section('3 · patient input validation');

/* THE REPORTED DEFECT. A 15 cm height on a two-month-old was accepted and
   fed into body-surface-area. It must now be an error, not a warning, and
   calculation must be refused. */
{
  const v = PE.validatePatient({ age:{ value:2, unit:'mo' }, weightKg:3, heightCm:15 });
  eq(v.ok, false, '15 cm height is rejected');
  ok(v.errors.some(e => e.field === 'height'), 'the rejection names the height field',
     JSON.stringify(v.errors));
  eq(v.canCalculate, false, 'no calculation proceeds on an impossible height');
}
/* The same patient without the bad height is perfectly valid. */
{
  const v = PE.validatePatient({ age:{ value:2, unit:'mo' }, weightKg:3 });
  eq(v.ok, true,           '2-month-old 3 kg with no height is valid');
  eq(v.canCalculate, true, 'age and weight alone are enough to calculate');
  eq(v.warnings.length, 0, 'a normal infant raises no warnings',
     JSON.stringify(v.warnings));
}
/* A plausible infant height passes. */
{
  const v = PE.validatePatient({ age:{ value:2, unit:'mo' }, weightKg:5, heightCm:58 });
  eq(v.ok, true, '58 cm on a two-month-old is accepted');
}

const hardStops = [
  [{ age:{value:2,unit:'mo'}, weightKg:0 },         'weight', 'zero weight'],
  [{ age:{value:2,unit:'mo'}, weightKg:-3 },        'weight', 'negative weight'],
  [{ age:{value:2,unit:'mo'}, weightKg:900 },       'weight', 'impossible weight'],
  [{ age:{value:-1,unit:'y'}, weightKg:70 },        'age',    'negative age'],
  [{ age:{value:500,unit:'y'}, weightKg:70 },       'age',    'impossible age'],
  [{ age:{value:5,unit:'y'}, weightKg:20, heightCm:9 },   'height', 'impossible height'],
  [{ age:{value:5,unit:'y'}, weightKg:20, heightCm:400 }, 'height', 'impossible height (high)'],
  [{ age:{value:30,unit:'y'}, weightKg:70, gestationWeeks:60 }, 'gestationWeeks', 'impossible gestation'],
];
for (const [input, field, label] of hardStops){
  const v = PE.validatePatient(input);
  ok(!v.ok && v.errors.some(e => e.field === field),
     'hard stop: ' + label, JSON.stringify(v.errors));
  eq(v.canCalculate, false, 'hard stop blocks calculation: ' + label);
}

/* Warnings are advisory and must NOT block. */
const softWarnings = [
  [{ age:{value:1,unit:'d'},  weightKg:1.2 }, 'extremely low birthweight'],
  [{ age:{value:118,unit:'y'}, weightKg:50 }, 'very high age'],
  [{ age:{value:0.5,unit:'y'}, weightKg:7  }, 'fractional years'],
  [{ age:{value:2,unit:'mo'},  weightKg:40 }, 'weight high for stage'],
  [{ age:{value:40,unit:'y'},  weightKg:20 }, 'weight low for an adult'],
];
for (const [input, label] of softWarnings){
  const v = PE.validatePatient(input);
  ok(v.ok, 'warning does not block: ' + label, JSON.stringify(v.errors));
  ok(v.warnings.length > 0, 'warning is actually raised: ' + label);
  eq(v.canCalculate, true, 'calculation still proceeds: ' + label);
}

/* Age unit support, all four, in both spellings. */
for (const u of ['d','w','mo','y','days','weeks','months','years']){
  const v = PE.validatePatient({ age:{ value:2, unit:u }, weightKg:10 });
  eq(v.ok, true, 'age unit accepted: ' + u);
}
{
  const v = PE.validatePatient({ age:{ value:2, unit:'fortnights' }, weightKg:10 });
  eq(v.ok, false, 'unknown age unit is rejected');
}
/* Decimal weights are required for neonates and must survive. */
{
  const v = PE.validatePatient({ age:{ value:1, unit:'d' }, weightKg:0.85 });
  eq(v.ok, true, 'decimal neonatal weight 0.85 kg accepted');
}
/* Missing weight: valid patient, but nothing may be calculated. */
{
  const v = PE.validatePatient({ age:{ value:3, unit:'y' } });
  eq(v.ok, true,            'missing weight is not an error');
  eq(v.canCalculate, false, 'missing weight blocks calculation');
}
/* Missing age: a weight alone can still be multiplied by. The Crisis Center
   is reachable before a full patient has been entered and an mg/kg figure
   does not need a band. */
{
  const v = PE.validatePatient({ weightKg:70 });
  eq(v.ok, true,            'missing age is not an error');
  eq(v.canCalculate, false, 'canCalculate still wants an age');
}
/* Both missing: nothing to say and nothing to refuse. */
{
  const v = PE.validatePatient({});
  eq(v.ok, true,            'an empty form is not an invalid patient');
  eq(v.issues.length, 0,    'an empty form raises nothing', JSON.stringify(v.issues));
  eq(v.canCalculate, false, 'an empty form calculates nothing');
}

/* ── THE AGE-UNIT SLIP, WHICH USED TO PASS IN SILENCE ───────────────────
   The stage ceiling covered only the first three months of life, so an adult
   weight typed against an infant age was returned with NO issues at all and
   every weight-based surface printed adult doses for an infant. Each of
   these must raise a warning; none of them may be rejected, because the
   figures are still the clinician's to confirm. */
const unitSlips = [
  [{ age:{value:8,unit:'mo'}, weightKg:70 },  '8 months at 70 kg'],
  [{ age:{value:1,unit:'y'},  weightKg:70 },  '1 year at 70 kg'],
  [{ age:{value:2,unit:'y'},  weightKg:60 },  '2 years at 60 kg'],
  [{ age:{value:5,unit:'y'},  weightKg:120 }, '5 years at 120 kg'],
  [{ age:{value:11,unit:'y'}, weightKg:95 },  '11 years at 95 kg'],
  [{ age:{value:4,unit:'y'},  weightKg:3 },   '4 years at 3 kg'],
  [{ age:{value:9,unit:'y'},  weightKg:4 },   '9 years at 4 kg'],
];
for (const [input, label] of unitSlips){
  const v = PE.validatePatient(input);
  ok(v.ok, 'unit slip is a warning, not a rejection: ' + label, JSON.stringify(v.errors));
  ok(v.warnings.some(w => w.field === 'weight' && /for-stage/.test(w.code)),
     'unit slip is flagged: ' + label, JSON.stringify(v.warnings));
  eq(v.canCalculate, true, 'unit slip still calculates: ' + label);
}

/* ── AND THE PATIENTS THAT MUST NOT BE FLAGGED ──────────────────────────
   A ceiling set to catch a typed-in adult weight is worthless if it also
   fires on a large child. These are real anthropometrics, including severe
   childhood obesity and a heavy adolescent, and every one must come back
   clean. A false warning on a real patient is the same failure as a missing
   warning on a slip: the banner stops being read. */
const realPatients = [
  [{ age:{value:1,unit:'d'},  weightKg:3.4 },  'term newborn'],
  [{ age:{value:1,unit:'d'},  weightKg:0.6 },  'extremely preterm newborn', true],
  [{ age:{value:28,unit:'d'}, weightKg:3.2 },  '28-day-old'],
  [{ age:{value:6,unit:'mo'}, weightKg:7 },    '6-month-old'],
  [{ age:{value:11,unit:'mo'},weightKg:12 },   '11-month-old, large'],
  [{ age:{value:1,unit:'y'},  weightKg:12 },   '1-year-old'],
  [{ age:{value:2,unit:'y'},  weightKg:20 },   '2-year-old, large'],
  [{ age:{value:3,unit:'y'},  weightKg:18 },   '3-year-old'],
  [{ age:{value:10,unit:'y'}, weightKg:55 },   '10-year-old'],
  [{ age:{value:11,unit:'y'}, weightKg:59 },   '11-year-old with obesity'],
  [{ age:{value:14,unit:'y'}, weightKg:110 },  '14-year-old with obesity'],
  [{ age:{value:17,unit:'y'}, weightKg:95 },   '17-year-old'],
  [{ age:{value:35,unit:'y'}, weightKg:80 },   'adult'],
  [{ age:{value:80,unit:'y'}, weightKg:48 },   'elderly, frail'],
];
for (const [input, label, warnAllowed] of realPatients){
  const v = PE.validatePatient(input);
  eq(v.ok, true, 'real patient accepted: ' + label, JSON.stringify(v.errors));
  eq(v.canCalculate, true, 'real patient calculates: ' + label);
  if (!warnAllowed)
    ok(!v.warnings.some(w => /for-stage/.test(w.code)),
       'real patient raises no stage warning: ' + label, JSON.stringify(v.warnings));
}

/* ── ONE MISTAKE, ONE MESSAGE ───────────────────────────────────────────
   A weight of 500 kg collected its hard error AND a stage warning, and a
   negative age — which has no band, so it classifies as a neonate — made
   every ordinary weight look like a second problem. A cross-check now sits
   out when either of the fields it compares is already wrong. */
{
  const v = PE.validatePatient({ age:{value:8,unit:'y'}, weightKg:500 });
  ok(v.errors.some(e => e.code === 'weight-implausible'), '500 kg is an error');
  ok(!v.warnings.some(w => /for-stage/.test(w.code)),
     'an already-rejected weight is not also warned about',
     JSON.stringify(v.warnings));
}
{
  const v = PE.validatePatient({ age:{value:-5,unit:'y'}, weightKg:25 });
  ok(v.errors.some(e => e.code === 'age-negative'), 'negative age is an error');
  ok(!v.warnings.some(w => /for-stage/.test(w.code)),
     'a weight is not judged against a stage derived from a rejected age',
     JSON.stringify(v.warnings));
}
/* A bad height does not contaminate the weight's verdict, and vice versa. */
{
  const v = PE.validatePatient({ age:{value:8,unit:'y'}, weightKg:25, heightCm:10 });
  eq(v.ok, false, 'the impossible height is still an error');
  ok(v.errors.every(e => e.field === 'height'),
     'only the height is at fault', JSON.stringify(v.errors));
}

/* ── VALID → INVALID → VALID ────────────────────────────────────────────
   The validator is pure: the same input must give the same verdict whatever
   it was asked before it. Nothing is cached and nothing is carried over. */
{
  const good = { age:{value:8,unit:'y'}, weightKg:25, heightCm:128 };
  const bad  = { age:{value:8,unit:'y'}, weightKg:500, heightCm:128 };
  const a = PE.validatePatient(good);
  const b = PE.validatePatient(bad);
  const c = PE.validatePatient(good);
  eq(a.ok, true,  'valid before');
  eq(b.ok, false, 'invalid between');
  eq(c.ok, true,  'valid again');
  eq(JSON.stringify(a), JSON.stringify(c),
     'the verdict on an unchanged patient is byte-identical across a bad one');
}
/* Switching between a child and an adult, repeatedly, in both directions. */
{
  const child = { age:{value:3,unit:'y'}, weightKg:14 };
  const adult = { age:{value:62,unit:'y'}, weightKg:78 };
  for (let i = 0; i < 3; i++){
    const cv = PE.validatePatient(child), av = PE.validatePatient(adult);
    eq(cv.stage, 'child',  'child classifies as a child on pass ' + i);
    eq(av.stage, 'adult',  'adult classifies as an adult on pass ' + i);
    eq(cv.canCalculate, true, 'child calculates on pass ' + i);
    eq(av.canCalculate, true, 'adult calculates on pass ' + i);
  }
}

/* ══ 4 · INFUSION ARITHMETIC ════════════════════════════════════════════ */
section('4 · infusion and bolus arithmetic');

/* Hand-computed reference case.
   0.1 mcg/kg/min x 3 kg            = 0.3   mcg/min
                                    = 18    mcg/h
   concentration 8 mcg/mL           -> 2.25 mL/h                            */
{
  const r = PE.infusion({ rate:0.1, rateUnit:'mcg/kg/min', weightKg:3,
                          concentration:8, concentrationUnit:'mcg', perMl:1 });
  eq(r.ok, true, 'infusion resolves');
  near(r.mcgPerMin,  0.3,  1e-9, 'mcg/min');
  near(r.mcgPerHour, 18,   1e-9, 'mcg/h');
  near(r.mgPerHour,  0.018,1e-9, 'mg/h');
  near(r.mlPerHour,  2.25, 1e-9, 'mL/h');
}
/* The same prescription written four ways must give one answer. */
{
  const base = { weightKg:10, concentration:1, concentrationUnit:'mg', perMl:1 };
  const a = PE.infusion({ ...base, rate:10,   rateUnit:'mcg/kg/min' });
  const b = PE.infusion({ ...base, rate:600,  rateUnit:'mcg/kg/h'   });
  const c = PE.infusion({ ...base, rate:0.6,  rateUnit:'mg/kg/h'    });
  const d = PE.infusion({ ...base, rate:0.01, rateUnit:'mg/kg/min'  });
  near(a.mlPerHour, 6, 1e-9, 'mcg/kg/min -> 6 mL/h');
  near(b.mlPerHour, 6, 1e-9, 'mcg/kg/h   -> same answer');
  near(c.mlPerHour, 6, 1e-9, 'mg/kg/h    -> same answer');
  near(d.mlPerHour, 6, 1e-9, 'mg/kg/min  -> same answer');
}
/* ng/kg/min, for the drugs that are actually dosed there. */
{
  const r = PE.infusion({ rate:50, rateUnit:'ng/kg/min', weightKg:20,
                          concentration:10, concentrationUnit:'mcg', perMl:1 });
  near(r.mcgPerMin, 1,   1e-9, 'ng/kg/min reduces correctly');
  near(r.mlPerHour, 6,   1e-9, 'ng/kg/min -> mL/h');
}
/* NOTHING IS ASSUMED. No concentration means no volume — and the mass rates
   are still returned, because they are knowable without one. */
{
  const r = PE.infusion({ rate:0.1, rateUnit:'mcg/kg/min', weightKg:3 });
  eq(r.ok, false,                      'no concentration: not ok');
  eq(r.mlPerHour, null,                'no concentration: no volume invented');
  eq(r.reason, 'concentration-required','no concentration: reason given');
  near(r.mcgPerMin, 0.3, 1e-9,         'no concentration: mass rate still correct');
}
/* Weight is mandatory for a weight-based rate. */
{
  const r = PE.infusion({ rate:0.1, rateUnit:'mcg/kg/min',
                          concentration:8, concentrationUnit:'mcg', perMl:1 });
  eq(r.reason, 'weight-required', 'weight-based rate without a weight is refused');
}
/* Units are not a mass and are never converted to one. */
{
  const r = PE.infusion({ rate:0.0003, rateUnit:'units/kg/min', weightKg:10,
                          concentration:1, concentrationUnit:'units', perMl:1 });
  near(r.unitsPerHour, 0.18, 1e-9, 'units/kg/min -> units/h');
  near(r.mlPerHour,    0.18, 1e-9, 'units/kg/min -> mL/h');
  eq(r.mcgPerMin, null, 'a Unit is never reported as a mass');
}
/* Unknown units fail closed. */
eq(PE.infusion({ rate:1, rateUnit:'spoons/day', weightKg:10 }).reason,
   'rate-unit-unknown', 'unknown rate unit is refused');
eq(PE.infusion({ rate:1, rateUnit:'mcg/kg/min', weightKg:10,
                 concentration:1, concentrationUnit:'drams', perMl:1 }).reason,
   'concentration-unit-unknown', 'unknown concentration unit is refused');

/* ── IMPRACTICAL VOLUMES ARE FLAGGED, NOT ROUNDED AWAY ──────────────────
   A 1.2 kg preterm on a dilute solution produces a rate no syringe driver
   can deliver evenly. The engine must say so rather than print 0.0 mL/h. */
{
  const r = PE.infusion({ rate:0.05, rateUnit:'mcg/kg/min', weightKg:1.2,
                          concentration:1, concentrationUnit:'mg', perMl:1 });
  eq(r.ok, true, 'tiny rate still computes');
  ok(r.mlPerHour < 0.5, 'tiny rate really is tiny', String(r.mlPerHour));
  ok(r.flags.some(f => f.code === 'rate-below-practical'),
     'impractically small rate is flagged for dilution', JSON.stringify(r.flags));
}
{
  const r = PE.infusion({ rate:20, rateUnit:'mcg/kg/min', weightKg:80,
                          concentration:10, concentrationUnit:'mcg', perMl:1 });
  ok(r.flags.some(f => f.code === 'rate-above-practical'),
     'implausibly large rate is flagged');
}
/* Bolus volumes, and the neonatal ten-fold error. */
{
  const b = PE.bolusVolume({ dose:10, doseUnit:'mcg', perKg:true, weightKg:3,
                             concentration:50, concentrationUnit:'mcg', perMl:1 });
  near(b.totalMcg, 30,  1e-9, 'bolus total mcg');
  near(b.volumeMl, 0.6, 1e-9, 'bolus volume mL');
  eq(b.flags.length, 0, 'a measurable bolus is not flagged');
}
{
  const b = PE.bolusVolume({ dose:1, doseUnit:'mcg', perKg:true, weightKg:1.2,
                             concentration:50, concentrationUnit:'mcg', perMl:1 });
  ok(b.volumeMl < 0.1, 'sub-measurable bolus volume computed', String(b.volumeMl));
  ok(b.flags.some(f => f.code === 'volume-below-measurable'),
     'sub-measurable bolus demands dilution');
}
/* Bolus rounding must not destroy small numbers. */
{
  const b = PE.bolusVolume({ dose:0.01, doseUnit:'mg', perKg:true, weightKg:3,
                             concentration:1, concentrationUnit:'mg', perMl:1 });
  near(b.totalMg, 0.03, 1e-12, 'small bolus retains precision, not rounded to zero');
}

/* ══ 5 · TCI MODEL POPULATION GATING ════════════════════════════════════ */
section('5 · TCI model population gating');

/* Every model in the table is currently unverified against its source, so
   none may be offered. This test will need updating the day a model's bounds
   are verified — which is the point: it makes publication deliberate. */
{
  const infant = { age:{ value:2, unit:'mo' }, weightKg:3 };
  const opts = PE.tciOptions(infant);
  eq(opts.length, PE.TCI_MODELS.length, 'every model is reported on');
  eq(opts.filter(o => o.usable).length, 0,
     'no unverified model is offered as usable');
  ok(opts.every(o => o.state === 'unverified-bounds'),
     'unverified models say so explicitly',
     JSON.stringify(opts.map(o => o.state)));
  ok(opts.every(o => o.reason && o.reason.length > 20),
     'each model gives a specific reason, not a generic error');
}
/* The gating logic itself is exercised by temporarily verifying one model —
   proving the branch works before any real model is switched on. */
{
  const marsh = PE.TCI_MODELS.find(m => m.id === 'marsh');
  marsh.verified = true;
  try {
    const infant = PE.tciEligibility('marsh', { age:{ value:2, unit:'mo' }, weightKg:3 });
    eq(infant.state, 'outside-population', 'adult model rejects an infant');
    eq(infant.usable, false,               'adult model is not usable on an infant');
    ok(/16 years/.test(infant.reason),     'rejection names the validated bound',
       infant.reason);

    const adult = PE.tciEligibility('marsh', { age:{ value:40, unit:'y' }, weightKg:75 });
    eq(adult.state, 'in-population', 'adult model accepts an adult');
    eq(adult.usable, true,           'adult model is usable on an adult');

    const noWeight = PE.tciEligibility('marsh', { age:{ value:40, unit:'y' } });
    eq(noWeight.state, 'parameters-missing', 'missing covariate is distinguished');
    ok(noWeight.missing.includes('weight'), 'the missing covariate is named');
  } finally { marsh.verified = false; }
}
eq(PE.tciEligibility('nonesuch', {}).state, 'unknown-model', 'unknown model id is refused');

/* NO TARGET CONCENTRATION MAY LIVE IN THIS FILE. A target is a clinical
   recommendation and this file holds none. Asserted structurally so a later
   edit cannot slip one in. */
{
  const src = fs.readFileSync(REPO + '/pediatric-engine.js', 'utf8');
  /* Looks for a target FIELD or a literal concentration with units. The
     earlier version of this regex ended in `ce\s*:` and matched `evidence:`,
     so it failed on a file that was in fact clean — a test that cannot pass
     is not a safety net. */
  const targetish = /\btarget(Range|Ce|Conc\w*)?\s*:|\d\s*(mcg|ng)\s*\/\s*mL/i.test(src);
  ok(!targetish, 'pediatric-engine.js declares no target concentration');
}

/* ══ 6 · THE ELEVEN CLINICAL PROFILES ═══════════════════════════════════ */
section('6 · the eleven representative patient profiles');

const PROFILES = [
  ['premature neonate 1.2 kg', { value:1,  unit:'d'  }, 1.2, 'term-neonate', 28],
  ['term neonate 3 kg',        { value:3,  unit:'d'  }, 3,   'term-neonate', null],
  ['2-month infant 3 kg',      { value:2,  unit:'mo' }, 3,   'young-infant', null],
  ['6-month infant 7 kg',      { value:6,  unit:'mo' }, 7,   'older-infant', null],
  ['1-year 10 kg',             { value:1,  unit:'y'  }, 10,  'toddler',      null],
  ['3-year 15 kg',             { value:3,  unit:'y'  }, 15,  'child',        null],
  ['6-year 20 kg',             { value:6,  unit:'y'  }, 20,  'child',        null],
  ['10-year 35 kg',            { value:10, unit:'y'  }, 35,  'child',        null],
  ['16-year 60 kg',            { value:16, unit:'y'  }, 60,  'adolescent',   null],
  ['35-year 75 kg',            { value:35, unit:'y'  }, 75,  'adult',        null],
  ['80-year 65 kg',            { value:80, unit:'y'  }, 65,  'adult',        null],
];
for (const [label, age, wt, expectedStage, ga] of PROFILES){
  const v = PE.validatePatient({ age, weightKg:wt, gestationWeeks:ga });
  eq(v.stage, expectedStage, 'profile stage: ' + label);
  eq(v.canCalculate, true,   'profile can calculate: ' + label);
  ok(v.errors.length === 0,  'profile has no errors: ' + label, JSON.stringify(v.errors));
}
/* The preterm profile must additionally be flagged as preterm. */
{
  const v = PE.validatePatient({ age:{value:1,unit:'d'}, weightKg:1.2, gestationWeeks:28 });
  eq(v.classification.premature, true, 'preterm profile is flagged premature');
}

/* ══ SUMMARY ═══════════════════════════════════════════════════════════ */
console.log('\n' + '='.repeat(64));
console.log('pediatric-engine: ' + pass + ' passed, ' + fail + ' failed');
if (fail){
  console.log('\nFAILURES:');
  for (const f of failures) console.log('  ✗ ' + f);
}
console.log('='.repeat(64));
process.exit(fail ? 1 : 0);
