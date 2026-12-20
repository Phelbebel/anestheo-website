#!/usr/bin/env node
/* pediatric-gap-report.js
 *
 * Reads the clinical dataset and reports, per drug, what a paediatric
 * patient can and cannot be shown — and why.
 *
 * THIS IS GENERATED, NOT WRITTEN. A hand-maintained coverage table goes
 * stale the first time someone adds a record and forgets to update it, and a
 * stale coverage table is worse than none because it is believed. Run it
 * again after any change to clinical-index.js:
 *
 *     node tools/pediatric-gap-report.js            # human-readable
 *     node tools/pediatric-gap-report.js --json     # machine-readable
 *     node tools/pediatric-gap-report.js --md       # markdown table
 *
 * It asserts nothing clinical. Every statement it makes is a fact about the
 * contents of this repository: how many dose records exist, which population
 * class each carries, and which the eligibility gate admits for a given
 * patient. It never says a drug is appropriate or inappropriate for a child.
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const REPO = path.resolve(__dirname, '..');
const sandbox = { window:{}, console };
sandbox.global = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(REPO + '/clinical-index.js', 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(REPO + '/pediatric-engine.js', 'utf8'), sandbox);
const CC = sandbox.window.ClinicalContent;
const PE = sandbox.window.PediatricEngine;

/* The patient context, built exactly as engine.html builds it, so the report
   describes what the application actually does rather than what this script
   thinks it should do. */
/* AN ASA IS SUPPLIED, AND THAT CHANGES THE ANSWER.
   The first version of this report passed asa:null and reported propofol as
   having no coverage for anyone, adults included. That was an artefact of
   the probe, not a fact about the data: all three propofol records carry
   `applicability.asa`, so without an ASA they are withheld with reason
   `asa-unknown` — a gap the clinician closes in one keystroke, not a missing
   record. Counting that as "no pediatric record" would have sent a reviewer
   hunting for evidence that is already present.

   So the sweep runs a fully-specified patient (ASA II), and `asa-unknown` is
   counted and reported in its own column rather than folded into the gap. */
function ctxFor(value, unit, weightKg, asa){
  const days = unit === 'd' ? value : unit === 'w' ? value * 7
             : unit === 'mo' ? value * 30.4375 : value * 365.25;
  const y = days / 365.25;
  const band = days < 28 ? 'neonate' : y < 1 ? 'infant'
             : y < 12 ? 'child' : y < 16 ? 'adolescent' : 'adult';
  return {
    age:{ value, unit, years:y, days, band },
    context:{ pediatric:y < 16, neonate:band === 'neonate', infant:band === 'infant',
              child:band === 'child', adolescent:band === 'adolescent', adult:y >= 16 },
    asa:(asa === undefined ? 'II' : asa), dosingScalars:{ tbw:weightKg }
  };
}

const PROFILES = [
  { label:'Preterm neonate 1.2 kg', v:1,  u:'d',  w:1.2 },
  { label:'Term neonate 3 kg',      v:3,  u:'d',  w:3   },
  { label:'2-month infant 3 kg',    v:2,  u:'mo', w:3   },
  { label:'6-month infant 7 kg',    v:6,  u:'mo', w:7   },
  { label:'1-year 10 kg',           v:1,  u:'y',  w:10  },
  { label:'3-year 15 kg',           v:3,  u:'y',  w:15  },
  { label:'6-year 20 kg',           v:6,  u:'y',  w:20  },
  { label:'10-year 35 kg',          v:10, u:'y',  w:35  },
  { label:'16-year 60 kg',          v:16, u:'y',  w:60  },
  { label:'35-year 75 kg',          v:35, u:'y',  w:75  },
  { label:'80-year 65 kg',          v:80, u:'y',  w:65  }
];

const DRUGS = CC.DRUGS || [];

/* ── PER-DRUG COVERAGE ─────────────────────────────────────────────────── */
const child = ctxFor(6, 'y', 20);          /* the representative paediatric case */
const adult = ctxFor(35, 'y', 75);
const popChild = CC.patientPopulation(child);
const popAdult = CC.patientPopulation(adult);

const rows = DRUGS.map(d => {
  const doses = (d.doses || []).filter(x => CC.isDosePublishable(d, x));
  const classes = {};
  for (const x of doses){
    const k = x.populationClass || (x.population ? 'legacy:' + x.population : 'unclassified');
    classes[k] = (classes[k] || 0) + 1;
  }
  const eligChild = doses.filter(x => CC.doseEligibility(x, popChild, d).eligible).length;
  const eligAdult = doses.filter(x => CC.doseEligibility(x, popAdult, d).eligible).length;
  const reasons = {};
  for (const x of doses){
    const e = CC.doseEligibility(x, popChild, d);
    if (!e.eligible) reasons[e.reason] = (reasons[e.reason] || 0) + 1;
  }
  /* Withheld for a reason the clinician can resolve, as opposed to a record
     that does not exist. Reported separately so the two never merge. */
  const askable = reasons[CC.WITHHELD.ASA] || 0;
  return {
    id:d.id, name:d.name, group:d.group || null,
    provenance:(d.provenance && d.provenance.state) || null,
    publishableDoses:doses.length,
    classes, eligibleChild:eligChild, eligibleAdult:eligAdult,
    childWithholdReasons:reasons, childAskable:askable,
    pediatricCoverage: doses.length === 0 ? 'no-records'
                     : eligChild === 0    ? 'none'
                     : eligChild < doses.length ? 'partial' : 'full'
  };
});

/* ── PROFILE SWEEP ─────────────────────────────────────────────────────── */
const profileSummary = PROFILES.map(p => {
  const pc = ctxFor(p.v, p.u, p.w);
  const pop = CC.patientPopulation(pc);
  const stage = PE.classify({ age:{ value:p.v, unit:p.u } });
  let total = 0, elig = 0;
  const drugsWithDose = new Set();
  for (const d of DRUGS) for (const x of (d.doses || [])){
    if (!CC.isDosePublishable(d, x)) continue;
    total++;
    if (CC.doseEligibility(x, pop, d).eligible){ elig++; drugsWithDose.add(d.name); }
  }
  return { label:p.label, stage:stage.stage, legacyBand:pc.age.band,
           eligibleDoses:elig, totalDoses:total, drugsWithAnyDose:drugsWithDose.size,
           totalDrugs:DRUGS.length };
});

/* ── THE PRIORITY LIST FROM THE BRIEF ──────────────────────────────────── */
const REQUESTED = {
  'Premedication and adjuncts':['midazolam','lidocaine-iv','atropine','glycopyrrolate','clonidine'],
  'Opioids and analgesia':['fentanyl','remifentanil','alfentanil','morphine','paracetamol','ibuprofen','ketorolac','ketamine'],
  'Hypnotics and induction':['propofol','ketamine','etomidate','dexmedetomidine','sevoflurane'],
  'Neuromuscular blockers':['rocuronium','atracurium','cisatracurium','mivacurium','suxamethonium'],
  'Reversal':['sugammadex','neostigmine','glycopyrrolate','atropine','naloxone','flumazenil'],
  'Antiemetics and adjuncts':['dexamethasone','ondansetron'],
  'Vasopressors and inotropes':['adrenaline','noradrenaline','phenylephrine','ephedrine','dopamine','dobutamine','milrinone','vasopressin'],
  'Local anesthetics':['bupivacaine','levobupivacaine','ropivacaine','lidocaine']
};
const byId = {};
for (const r of rows) byId[r.id.replace(/^drug\./,'')] = r;

const requested = [];
for (const [cat, list] of Object.entries(REQUESTED)){
  for (const key of list){
    /* Match on the drug id stem, then on a name prefix, so phenylephrine's
       two records (bolus and infusion) are both found. */
    const hits = rows.filter(r => {
      const stem = r.id.replace(/^drug\./,'');
      return stem === key || stem.startsWith(key + '-') ||
             (r.name || '').toLowerCase().replace(/[^a-z]/g,'').startsWith(key.replace(/[^a-z]/g,''));
    });
    requested.push({
      category:cat, requested:key,
      present:hits.length > 0,
      records:hits.map(h => ({ id:h.id, doses:h.publishableDoses,
                               pediatric:h.pediatricCoverage }))
    });
  }
}

/* ── OUTPUT ────────────────────────────────────────────────────────────── */
const totals = {
  drugs:DRUGS.length,
  publishableDoses:rows.reduce((a,r) => a + r.publishableDoses, 0),
  drugsWithFullPeds:rows.filter(r => r.pediatricCoverage === 'full').length,
  drugsWithPartialPeds:rows.filter(r => r.pediatricCoverage === 'partial').length,
  drugsWithNoPeds:rows.filter(r => r.pediatricCoverage === 'none').length,
  requestedMissingEntirely:requested.filter(r => !r.present).length,
  requestedPresentNoPeds:requested.filter(r => r.present &&
      r.records.every(x => x.pediatric === 'none' || x.pediatric === 'no-records')).length
};

const payload = { generatedFrom:'clinical-index.js', totals, profileSummary, rows, requested };

if (process.argv.includes('--json')){
  console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}

if (process.argv.includes('--md')){
  const L = [];
  L.push('| Drug | Publishable doses | Eligible for a 6-year-old | Eligible for an adult | Pediatric coverage |');
  L.push('|---|---|---|---|---|');
  for (const r of rows.slice().sort((a,b) => a.name.localeCompare(b.name)))
    L.push(`| ${r.name} | ${r.publishableDoses} | ${r.eligibleChild} | ${r.eligibleAdult} | ${r.pediatricCoverage} |`);
  console.log(L.join('\n'));
  process.exit(0);
}

const pad = (s,n) => String(s).padEnd(n);
console.log('\n' + '='.repeat(78));
console.log('ANESTHEO — PEDIATRIC CLINICAL DATA GAP REPORT');
console.log('generated from clinical-index.js; no clinical judgement is expressed here');
console.log('='.repeat(78));

console.log('\n── TOTALS');
console.log(`   drugs in dataset ................................ ${totals.drugs}`);
console.log(`   publishable dose records ....................... ${totals.publishableDoses}`);
console.log(`   drugs with FULL pediatric coverage ............. ${totals.drugsWithFullPeds}`);
console.log(`   drugs with PARTIAL pediatric coverage .......... ${totals.drugsWithPartialPeds}`);
console.log(`   drugs with NO pediatric coverage ............... ${totals.drugsWithNoPeds}`);
console.log(`   medications named in the brief, absent ......... ${totals.requestedMissingEntirely}`);
console.log(`   medications named in the brief, present but`);
console.log(`   with no pediatric record ....................... ${totals.requestedPresentNoPeds}`);

console.log('\n── WHAT EACH PATIENT ACTUALLY SEES');
console.log('   ' + pad('profile',26) + pad('stage',15) + pad('doses',12) + 'drugs with a dose');
console.log('   ' + '-'.repeat(72));
for (const p of profileSummary)
  console.log('   ' + pad(p.label,26) + pad(p.stage || '?',15) +
              pad(p.eligibleDoses + '/' + p.totalDoses,12) +
              p.drugsWithAnyDose + '/' + p.totalDrugs);

console.log('\n── PER-DRUG COVERAGE');
console.log('   ' + pad('drug',26) + pad('doses',7) + pad('child',7) + pad('adult',7) + 'pediatric');
console.log('   ' + '-'.repeat(72));
for (const r of rows.slice().sort((a,b) => {
  const order = { 'none':0, 'no-records':1, 'partial':2, 'full':3 };
  return (order[a.pediatricCoverage] - order[b.pediatricCoverage]) ||
         a.name.localeCompare(b.name);
}))
  console.log('   ' + pad(r.name,26) + pad(r.publishableDoses,7) +
              pad(r.eligibleChild,7) + pad(r.eligibleAdult,7) + r.pediatricCoverage);

console.log('\n── MEDICATIONS NAMED IN THE BRIEF THAT ARE ABSENT FROM THE DATASET');
const absent = requested.filter(r => !r.present);
if (!absent.length) console.log('   (none)');
else {
  const seen = new Set();
  for (const r of absent){
    if (seen.has(r.requested)) continue;
    seen.add(r.requested);
    console.log('   ' + pad(r.requested,24) + r.category);
  }
}

console.log('\n── PRESENT, BUT WITH NO DOSE A CHILD MAY SEE');
const noPeds = requested.filter(r => r.present &&
    r.records.every(x => x.pediatric === 'none' || x.pediatric === 'no-records'));
const seen2 = new Set();
for (const r of noPeds){
  if (seen2.has(r.requested)) continue;
  seen2.add(r.requested);
  console.log('   ' + pad(r.requested,24) + r.category);
}
console.log('\n' + '='.repeat(78) + '\n');
