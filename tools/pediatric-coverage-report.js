#!/usr/bin/env node
/* pediatric-coverage-report.js
 *
 * Pediatric medication coverage before and after, and a separate neonatal
 * report.
 *
 *     node tools/pediatric-coverage-report.js          human-readable
 *     node tools/pediatric-coverage-report.js --md     write docs/PEDIATRIC_COVERAGE.md
 *     node tools/pediatric-coverage-report.js --json   machine-readable
 *
 * ── WHAT "AFTER" MEANS, AND WHAT IT DOES NOT ────────────────────────────
 * "Before" is what the application does today and will keep doing until
 * records are approved: the shipped store, clinical-index.js, queried through
 * its own eligibility gate, with the patient context built exactly as
 * engine.html builds it.
 *
 * "After" is CONDITIONAL. It is what coverage WOULD become if every proposed
 * record were approved by the clinical owner and then published. Not one of
 * them is approved, so the after column describes a proposal, not a state of
 * the software. The two are kept visibly apart because a coverage table that
 * blurred them would claim the work was done.
 *
 * Nothing here says a drug is appropriate for a child. Every number is a fact
 * about the contents of this repository.
 */
'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

/* The shipped store runs in its own context, exactly as the gap report does,
   so nothing the pediatric files define can reach it. */
const sandbox = { window:{}, console };
sandbox.global = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(ROOT + '/clinical-index.js', 'utf8'), sandbox);
const CC = sandbox.window.ClinicalContent;

global.window = global;
require(path.join(ROOT, 'pediatric-engine.js'));
require(path.join(ROOT, 'pediatric-records.js'));
require(path.join(ROOT, 'pediatric-catalog.js'));
require(path.join(ROOT, 'pediatric-tci.js'));
require(path.join(ROOT, 'pediatric-approvals.js'));
const PE = global.PediatricEngine;
const R  = global.PediatricRecords;

/* ── THE PATIENTS ────────────────────────────────────────────────────────
   Built as engine.html builds them, including the ASA, because without one
   several adult records are withheld as `asa-unknown` and the report would
   under-count both columns equally and look like a pediatric finding. */
function legacyCtx(value, unit, weightKg){
  const years = unit === 'y' ? value
              : unit === 'mo' ? value / 12
              : unit === 'w' ? value / 52
              : value / 365;
  return {
    context:{ pediatric: years < R.LEGACY_ADULT_FROM_YEARS,
              adult: years >= R.LEGACY_ADULT_FROM_YEARS },
    age:{ value, unit },
    asa:'II'
  };
}
function pedPatient(value, unit, weightKg, extra){
  const p = { age:{ value, unit }, weightKg };
  if (extra) Object.keys(extra).forEach(function(k){ p[k] = extra[k]; });
  return p;
}

const PROFILES = [
  { id:'preterm-28',  label:'Preterm neonate, 28 weeks gestation, 2 days old',
    value:2, unit:'d', weightKg:1.0, extra:{ gestationWeeks:28 }, neonatal:true },
  { id:'preterm-32',  label:'Preterm neonate, 32 weeks gestation, 5 days old',
    value:5, unit:'d', weightKg:1.6, extra:{ gestationWeeks:32 }, neonatal:true },
  { id:'term-day1',   label:'Term neonate, day 1',
    value:1, unit:'d', weightKg:3.4, extra:{ gestationWeeks:40 }, neonatal:true },
  { id:'term-day10',  label:'Term neonate, day 10',
    value:10, unit:'d', weightKg:3.5, extra:{ gestationWeeks:40 }, neonatal:true },
  { id:'term-3w',     label:'Term neonate, 3 weeks',
    value:21, unit:'d', weightKg:3.8, extra:{ gestationWeeks:40 }, neonatal:true },
  { id:'infant-2mo',  label:'Infant, 2 months, 3 kg  (the reported case)',
    value:2, unit:'mo', weightKg:3, reported:true },
  { id:'infant-6mo',  label:'Infant, 6 months, 7 kg',  value:6,  unit:'mo', weightKg:7 },
  { id:'infant-1y',   label:'Infant, 1 year, 10 kg',   value:1,  unit:'y',  weightKg:10 },
  { id:'child-3y',    label:'Child, 3 years, 14 kg',   value:3,  unit:'y',  weightKg:14 },
  { id:'child-6y',    label:'Child, 6 years, 20 kg',   value:6,  unit:'y',  weightKg:20 },
  { id:'child-10y',   label:'Child, 10 years, 32 kg',  value:10, unit:'y',  weightKg:32 },
  { id:'teen-14y',    label:'Adolescent, 14 years, 50 kg', value:14, unit:'y', weightKg:50 },
  { id:'teen-16y',    label:'Adolescent, 16 years, 60 kg', value:16, unit:'y', weightKg:60 },
  { id:'teen-17y',    label:'Adolescent, 17 years, 65 kg', value:17, unit:'y', weightKg:65 },
  { id:'adult-35y',   label:'Adult, 35 years, 75 kg',  value:35, unit:'y', weightKg:75,
    adult:true },
  { id:'adult-80y',   label:'Adult, 80 years, 68 kg',  value:80, unit:'y', weightKg:68,
    adult:true }
];

/* ── BEFORE: the shipped store, through its own gate ─────────────────── */
function before(p){
  const ctx = legacyCtx(p.value, p.unit, p.weightKg);
  const pop = CC.patientPopulation(ctx);
  let doses = 0;
  const drugs = {}, withheld = {};
  (CC.DRUGS || []).forEach(function(d){
    (d.doses || []).forEach(function(dose){
      if (!CC.isDosePublishable(d, dose)) return;
      const v = CC.doseEligibility(dose, pop, d);
      if (v && v.eligible){ doses++; drugs[d.id || d.name] = true; }
      else {
        const why = (v && (v.withheld || v.reason || v.code)) || 'unknown';
        withheld[why] = (withheld[why] || 0) + 1;
      }
    });
  });
  return { doses, drugs:Object.keys(drugs).length, withheld };
}

/* ── AFTER: the proposal, if every record were approved and published ── */
function after(p){
  const patient = pedPatient(p.value, p.unit, p.weightKg, p.extra);
  const drugs = {}, groups = {}, blocked = {};
  let records = 0;
  R.RECORDS.forEach(function(r){
    const v = R.recordEligibility(r, patient);
    if (v.eligible){
      records++;
      drugs[r.drug] = true;
      groups[r.group] = (groups[r.group] || 0) + 1;
    } else {
      blocked[v.code || 'unknown'] = (blocked[v.code || 'unknown'] || 0) + 1;
    }
  });
  return { records, drugs:Object.keys(drugs).length, groups, blocked,
           drugList:Object.keys(drugs).sort() };
}

const THE_16 = ['midazolam','lidocaine-iv','atropine','glycopyrrolate',
                'fentanyl','remifentanil','alfentanil','morphine',
                'propofol','etomidate','ketamine','dexmedetomidine',
                'rocuronium','atracurium','mivacurium','suxamethonium'];
/* Labels come from the records, so a drug with NO record would otherwise
   appear under its internal id. Morphine is exactly that case, and the one
   row a reviewer is most likely to look for. */
const LABEL_16 = { 'morphine':'Morphine' };
R.RECORDS.forEach(function(r){ LABEL_16[r.drug] = r.drugLabel || r.drug; });
R.GAPS.forEach(function(g){
  if (!LABEL_16[g.drug] && g.drugLabel) LABEL_16[g.drug] = g.drugLabel;
});
THE_16.forEach(function(d){
  if (!LABEL_16[d]) throw new Error('no label for ' + d);
});

/* Per drug, for one patient: which records fit, and for the rest, why not.
   A reason is as important as a count: "no record below 1 month" and "this
   record needs a gestational age the patient has not given" are different
   problems with different fixes. */
function perDrug(p){
  const patient = pedPatient(p.value, p.unit, p.weightKg, p.extra);
  return THE_16.map(function(drug){
    const mine = R.RECORDS.filter(function(r){ return r.drug === drug; });
    const fits = [], refused = [];
    mine.forEach(function(r){
      const v = R.recordEligibility(r, patient);
      if (v.eligible) fits.push(r.id);
      else refused.push({ id:r.id, code:v.code, reason:v.reason });
    });
    const gap = R.GAPS.filter(function(g){ return g.drug === drug; });
    return { drug, label:LABEL_16[drug] || drug, total:mine.length,
             fits, refused, gaps:gap.length,
             state: mine.length === 0 ? 'no record at all'
                  : fits.length ? 'covered by ' + fits.length + ' record' +
                                  (fits.length > 1 ? 's' : '')
                  : 'records exist, none applies at this age' };
  });
}

const report = PROFILES.map(function(p){
  return { profile:p, before:before(p), after:after(p) };
});

/* ── OUTPUT ──────────────────────────────────────────────────────────── */

function plain(){
  const out = [];
  out.push('PEDIATRIC MEDICATION COVERAGE');
  out.push('');
  out.push('BEFORE = the shipped store today.  AFTER = the proposal, IF approved.');
  out.push('Nothing is approved, so AFTER is not what the application does.');
  out.push('');
  out.push('  ' + 'patient'.padEnd(46) + 'before        after (proposed)');
  out.push('  ' + '-'.repeat(46) + '-'.repeat(32));
  report.forEach(function(r){
    out.push('  ' + r.profile.label.padEnd(46) +
             (r.before.doses + ' doses/' + r.before.drugs + ' drugs').padEnd(14) +
             r.after.records + ' records/' + r.after.drugs + ' drugs');
  });
  out.push('');
  out.push('NEONATAL DETAIL');
  PROFILES.filter(function(p){ return p.neonatal; }).forEach(function(p){
    out.push('');
    out.push('  ' + p.label);
    perDrug(p).forEach(function(d){
      out.push('    ' + d.label.padEnd(18) + d.state +
               (d.gaps ? '   [' + d.gaps + ' documented gap' +
                         (d.gaps > 1 ? 's]' : ']') : ''));
    });
  });
  return out.join('\n');
}

function markdown(){
  const cov = R.coverage();
  const out = [];
  out.push('# Pediatric medication coverage, before and after');
  out.push('');
  out.push('Generated by `tools/pediatric-coverage-report.js`. Do not edit by hand.');
  out.push('');
  out.push('## What the two columns mean');
  out.push('');
  out.push('**Before** is what the application does today, and will keep doing');
  out.push('until records are approved: the shipped store `clinical-index.js`,');
  out.push('queried through its own eligibility gate, with the patient context');
  out.push('built exactly as `engine.html` builds it.');
  out.push('');
  out.push('**After is conditional.** It is what coverage *would* become if every');
  out.push('proposed record were approved by the clinical owner and then published.');
  out.push('Right now **' + cov.total + ' records are proposed, ' +
           (cov['clinician-approved'] || 0) + ' are approved and ' +
           cov.actionable + ' are live**, so the after column describes a');
  out.push('proposal and not a property of the software.');
  out.push('');
  out.push('Nothing here says a drug is appropriate for a child. Every number is a');
  out.push('fact about the contents of this repository.');
  out.push('');
  out.push('## Coverage by patient');
  out.push('');
  out.push('| Patient | Before: eligible doses | Before: drugs | After: eligible records | After: drugs |');
  out.push('| --- | ---: | ---: | ---: | ---: |');
  report.forEach(function(r){
    out.push('| ' + r.profile.label + ' | ' + r.before.doses + ' | ' +
             r.before.drugs + ' | ' + r.after.records + ' | ' +
             r.after.drugs + ' |');
  });
  out.push('');
  out.push('The adult rows are the regression check: they must not move. A change');
  out.push('in the adult "before" figures would mean this work had altered the');
  out.push('shipped store, which it does not touch.');
  out.push('');

  /* ── THE NEONATAL REPORT, SEPARATE AS ASKED ───────────────────────── */
  out.push('## Neonatal coverage');
  out.push('');
  out.push('Reported separately because the neonate is where the catalogue is');
  out.push('thinnest and where a dose carried over from an older child does the');
  out.push('most harm. Three things in this catalogue run the opposite way to');
  out.push('intuition and all three are neonatal:');
  out.push('');
  out.push('- **Suxamethonium is given at twice the dose** in a neonate or infant,');
  out.push('  2 mg/kg against 1 mg/kg in an older child. Rounding it down by');
  out.push('  analogy with other agents would under-dose exactly the patient least');
  out.push('  able to tolerate a failed intubation.');
  out.push('- **Midazolam infusion halves below 32 weeks gestation**, and no');
  out.push('  loading dose is given at all below 6 months. A gestational age the');
  out.push('  eligibility gate did not read would hand a 28-week neonate twice its');
  out.push('  dose; the gate now reads it, and refuses when it is absent.');
  out.push('- **Atropine is licensed from birth but only above 3 kg**, which is a');
  out.push('  syringe minimum-volume limit rather than a pharmacological one. The');
  out.push('  smallest patients are excluded by the equipment, not by the drug.');
  out.push('');
  PROFILES.filter(function(p){ return p.neonatal; }).forEach(function(p){
    const a = after(p), b = before(p);
    out.push('### ' + p.label);
    out.push('');
    out.push('Today: **' + b.doses + ' eligible doses across ' + b.drugs +
             ' drugs.** Proposed: **' + a.records + ' eligible records across ' +
             a.drugs + ' drugs**, none of them live.');
    out.push('');
    out.push('| Medication | State | Applies | Withheld, and why |');
    out.push('| --- | --- | ---: | --- |');
    perDrug(p).forEach(function(d){
      const why = {};
      d.refused.forEach(function(x){
        why[x.code || 'unknown'] = (why[x.code || 'unknown'] || 0) + 1;
      });
      const whyText = Object.keys(why).length
        ? Object.keys(why).map(function(k){ return k + ' ×' + why[k]; }).join(', ')
        : (d.total === 0 ? 'no record exists for this drug at any age' : 'none');
      out.push('| **' + d.label + '** | ' + d.state + ' | ' + d.fits.length +
               ' of ' + d.total + ' | ' + whyText + ' |');
    });
    out.push('');
  });

  out.push('### What the withholding codes mean');
  out.push('');
  out.push('| Code | Meaning |');
  out.push('| --- | --- |');
  out.push('| `below-min-age` | The record states a lower age bound and this patient is under it. |');
  out.push('| `min-age-undocumented` | The source states no lowest age. Withheld at every age until the clinical owner sets one. |');
  out.push('| `above-max-age` | The record states an upper age bound and this patient is over it. |');
  out.push('| `below-min-weight` | The record states a weight floor, usually a syringe-volume limit. |');
  out.push('| `gestation-required` | The record splits on gestational age and none was given. Refusing is the point: guessing it would pick a dose. |');
  out.push('| `below-min-gestation` / `above-max-gestation` | The patient is outside the record\'s gestational band. |');
  out.push('| `age-required` | The record is age bounded and no age was given. |');
  out.push('| `not-publishable` | The record is not published, which is true of every record today. |');
  out.push('');

  /* ── THE 16 DRUGS, END TO END ─────────────────────────────────────── */
  out.push('## The sixteen induction medications');
  out.push('');
  out.push('| Medication | Group | Proposed records | Documented gaps | Youngest age any record reaches |');
  out.push('| --- | --- | ---: | ---: | --- |');
  THE_16.forEach(function(drug){
    const mine = R.RECORDS.filter(function(r){ return r.drug === drug; });
    const gaps = R.GAPS.filter(function(g){ return g.drug === drug; }).length;
    const group = mine.length ? mine[0].group : '—';
    /* The youngest profile at which any record for this drug applies. */
    let youngest = 'none';
    for (let i = 0; i < PROFILES.length; i++){
      const p = PROFILES[i];
      const patient = pedPatient(p.value, p.unit, p.weightKg, p.extra);
      if (mine.some(function(r){ return R.recordEligibility(r, patient).eligible; })){
        youngest = p.label; break;
      }
    }
    out.push('| **' + (LABEL_16[drug] || drug) + '** | ' + group + ' | ' +
             mine.length + ' | ' + gaps + ' | ' + youngest + ' |');
  });
  out.push('');
  out.push('Morphine has no record by design: neither retrieved label gives a');
  out.push('pediatric intravenous dose, and the gap says what source would close');
  out.push('it rather than an adult dose being scaled down to fill the row.');
  out.push('');
  return out.join('\n') + '\n';
}

const arg = process.argv[2] || '';
if (arg === '--md'){
  const p = path.join(ROOT, 'docs', 'PEDIATRIC_COVERAGE.md');
  fs.writeFileSync(p, markdown());
  console.log('wrote ' + path.relative(ROOT, p));
} else if (arg === '--json'){
  console.log(JSON.stringify({
    generated:new Date().toISOString().slice(0, 10),
    approved:(R.coverage()['clinician-approved'] || 0),
    actionable:R.coverage().actionable,
    profiles:report.map(function(r){
      return { id:r.profile.id, label:r.profile.label,
               before:r.before, after:r.after };
    }),
    neonatal:PROFILES.filter(function(p){ return p.neonatal; })
      .map(function(p){ return { id:p.id, label:p.label, drugs:perDrug(p) }; })
  }, null, 2));
} else {
  console.log(plain());
}
