#!/usr/bin/env node
/* pediatric-catalog.test.js
 *
 * Tests the governed pediatric store and the record catalogue:
 *
 *   1  LIFECYCLE        only a published record is actionable
 *   2  SCHEMA           what a malformed record is rejected for
 *   3  ELIGIBILITY      per-medication age, weight and maturity bounds
 *   4  CITATION FIDELITY every excerpt appears in the document it cites
 *   5  TRANSITION       16- and 17-year-olds keep the coverage they have
 *   6  THE ORIGINAL BUG the 2-month-old 3 kg patient
 *
 * SECTION 4 IS THE ONE THAT EARNS ITS KEEP. It reads the files in
 * docs/sources and checks that every quoted excerpt actually appears in the
 * document it is attributed to. It caught three real defects on first run: a
 * misquotation of the atracurium label ("neuromuscular blockade" for
 * "neuromuscular block"), two dropped cross-references in the remifentanil
 * SmPC quote, and a midazolam excerpt that joined two non-adjacent passages
 * without marking the elision. Without it, each would have shipped as a
 * verified citation that did not say what it claimed.
 *
 *     node tools/pediatric-catalog.test.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
global.window = global;
require(path.join(ROOT, 'pediatric-engine.js'));
require(path.join(ROOT, 'pediatric-records.js'));
require(path.join(ROOT, 'pediatric-catalog.js'));

const PE = global.PediatricEngine;
const R  = global.PediatricRecords;

let pass = 0, fail = 0;
const failures = [];
function ok(cond, what, detail){
  if (cond) { pass++; return true; }
  fail++; failures.push(what + (detail ? '  [' + detail + ']' : ''));
  return false;
}
function eq(a, b, what){
  return ok(a === b, what, 'got ' + JSON.stringify(a) + ', expected ' + JSON.stringify(b));
}
function section(t){ console.log('\n' + t); }

/* A record of each status, built from a real one so only the status varies. */
function withStatus(status){
  const base = R.RECORDS.find(r => r.id === 'rocuronium.intubation.routine');
  const copy = JSON.parse(JSON.stringify(base));
  copy.status = status;
  if (status === R.STATUS.APPROVED || status === R.STATUS.PUBLISHED)
    copy.approval = { by:'test', date:'2026-12-21' };
  return copy;
}

/* ─── 1 · LIFECYCLE ──────────────────────────────────────────────────── */
section('1  Lifecycle');

R.STATUS_ORDER.forEach(function(s){
  const expected = (s === R.STATUS.PUBLISHED);
  eq(R.isActionable(withStatus(s)), expected,
     'isActionable is ' + expected + ' for ' + s);
});
ok(!R.isActionable(null), 'isActionable(null) is false');
ok(!R.isActionable({}),   'isActionable({}) is false');
eq(R.isActionable(withStatus(R.STATUS.APPROVED)), false,
   'clinician approval alone does NOT make a record actionable');

/* The whole point of the store. */
eq(R.RECORDS.filter(R.isActionable).length, 0,
   'NO record in the shipped catalogue is actionable');
eq(R.byStatus(R.STATUS.APPROVED).length, 0,
   'NO record in the shipped catalogue is clinician-approved');
eq(R.byStatus(R.STATUS.PUBLISHED).length, 0,
   'NO record in the shipped catalogue is published');
ok(R.RECORDS.every(r => r.approval === null),
   'every record carries approval:null');
ok(R.RECORDS.length > 0, 'the catalogue is not empty');

/* actionableFor() must return nothing for anybody, at any age, today. */
[ { age:{value:2,unit:'months'}, weightKg:3 },
  { age:{value:5,unit:'years'},  weightKg:18 },
  { age:{value:35,unit:'years'}, weightKg:75 } ].forEach(function(p, i){
  eq(R.actionableFor(p).length, 0,
     'actionableFor returns nothing for test patient ' + (i + 1));
});

/* ─── 2 · SCHEMA ─────────────────────────────────────────────────────── */
section('2  Schema');

ok(R.validateRecord(R.RECORDS[0]).length === 0, 'a real record validates');
ok(R.validateRecord(null).length > 0, 'null is rejected');

function complains(rec, needle, what){
  const v = R.validateRecord(rec);
  return ok(v.some(m => m.indexOf(needle) >= 0), what,
            'complaints were ' + JSON.stringify(v));
}

/* A non-draft record must carry its source, all four parts of it. */
['source','url','excerpt','retrieved'].forEach(function(field){
  const r = withStatus(R.STATUS.VERIFIED);
  delete r.evidence[field];
  complains(r, 'evidence.' + field,
            'evidence-verified without evidence.' + field + ' is rejected');
});
/* ...but a draft need not. */
(function(){
  const r = withStatus(R.STATUS.DRAFT);
  r.evidence = {};
  ok(!R.validateRecord(r).some(m => m.indexOf('evidence.') >= 0),
     'a draft may be missing its evidence fields');
})();

/* Approval must name a person and a date. */
['by','date'].forEach(function(field){
  const r = withStatus(R.STATUS.APPROVED);
  delete r.approval[field];
  complains(r, 'approval.' + field,
            'clinician-approved without approval.' + field + ' is rejected');
});

complains(Object.assign(withStatus(R.STATUS.VERIFIED), { status:'nonsense' }),
          'unknown status', 'an unknown status is rejected');

/* A record must give a number somewhere, but may give it in either field. */
(function(){
  const r = withStatus(R.STATUS.VERIFIED);
  r.dose = null; r.infusion = null;
  complains(r, 'neither a dose nor an infusion rate',
            'a record with no dose and no infusion is rejected');
})();
(function(){
  const r = withStatus(R.STATUS.VERIFIED);
  r.dose = null;
  r.infusion = { min:0.03, max:0.03, unit:'mg/kg/h' };
  ok(R.validateRecord(r).length === 0,
     'an infusion-only record with no bolus is valid');
})();

/* Transcription errors the validator exists to catch. */
(function(){
  const r = withStatus(R.STATUS.VERIFIED);
  r.dose = { min:5, max:1, unit:'mg/kg', basis:'per-kg' };
  complains(r, 'dose.min exceeds dose.max', 'an inverted dose range is rejected');
})();
(function(){
  const r = withStatus(R.STATUS.VERIFIED);
  r.infusion = { min:0.5, max:1.5, start:9, unit:'mcg/kg/h' };
  complains(r, 'infusion.start is above infusion.max',
            'a starting rate above the range is rejected');
})();
(function(){
  const r = withStatus(R.STATUS.VERIFIED);
  r.dose = { min:1, max:3, unit:'mcg/kg', basis:'per-kg' };
  r.supplemental = { min:1, max:1.25, unit:'mg/kg' };
  complains(r, 'differs from dose.unit',
            'a supplemental dose in a different unit from the main dose is rejected');
})();

/* Every record in the catalogue must be well formed. */
(function(){
  const bad = R.RECORDS.filter(r => R.validateRecord(r).length > 0);
  ok(bad.length === 0, 'every catalogue record is well formed',
     bad.map(r => r.id + ': ' + R.validateRecord(r).join('; ')).join(' || '));
})();

/* Identity must be unique, or the review table cannot address a record. */
(function(){
  const seen = {}, dupes = [];
  R.RECORDS.forEach(r => { if (seen[r.id]) dupes.push(r.id); seen[r.id] = 1; });
  ok(dupes.length === 0, 'record ids are unique', dupes.join(', '));
})();

/* ─── 3 · ELIGIBILITY ────────────────────────────────────────────────── */
section('3  Per-medication eligibility');

function elig(id, patient){
  const r = R.RECORDS.find(x => x.id === id);
  if (!r) throw new Error('no record ' + id);
  return R.recordEligibility(r, patient);
}
function code(id, patient){ return elig(id, patient).code; }

/* ── THE NEONATE IS NOT A DEFAULT ───────────────────────────────────────
   Every record declares whether its source covers a neonate, and a neonate
   gets only the records that say so. The coverage report is what found this:
   before the rule, a 28-week preterm matched three ketamine records and two
   alfentanil records, because the Ketalar SmPC gives one range for "adults,
   elderly and children" with no lower age and Rapifen says "older children"
   without saying older than what. Neither label was talking about a 1 kg
   preterm infant. */
(function(){
  const neonate  = { age:{value:3,unit:'days'}, weightKg:3.4, gestationWeeks:40 };
  const preterm  = { age:{value:2,unit:'days'}, weightKg:1.0, gestationWeeks:28 };
  /* A baby born at 28 weeks is still the neonatal question at 6 weeks of
     life: calendar age alone must not take them out of it. */
  const exPreterm = { age:{value:6,unit:'weeks'}, weightKg:1.6, gestationWeeks:28 };
  const infant   = { age:{value:6,unit:'months'}, weightKg:7 };

  R.RECORDS.forEach(function(r){
    ok(['covered','excluded','not-stated'].indexOf(r.eligibility.neonates) >= 0,
       r.id + ' declares whether its source covers a neonate',
       String(r.eligibility.neonates));
  });

  /* A source that is silent withholds, and says it is silent. "The label
     says no" and "the label says nothing" are different facts. */
  eq(code('ketamine.induction.iv', neonate), 'neonate-not-stated',
     'ketamine withholds from a neonate because its label gives no neonatal dose');
  eq(code('alfentanil.induction.bolus', neonate), 'neonate-not-stated',
     'alfentanil withholds from a neonate: "older children" names no boundary');
  eq(code('propofol.induction.1mo-3y', neonate), 'neonate-excluded',
     'propofol says neonates are excluded, which is a different statement');
  eq(code('propofol.induction.1mo-3y', infant), null,
     'the neonatal rule does not touch a 6-month-old');
  eq(code('ketamine.induction.iv', infant), 'min-age-undocumented',
     'ketamine refuses a 6-month-old for want of a lowest age, not as a neonate');
  eq(code('ketamine.induction.iv', exPreterm), 'neonate-not-stated',
     'a 28-week baby at 6 weeks of life is still inside the neonatal rule');

  /* And the records whose sources DO cover a neonate still reach one. */
  eq(code('suxamethonium.intubation.iv.infant', neonate), null,
     'suxamethonium reaches a term neonate, at twice the older-child dose');
  eq(code('midazolam.sedation.infusion.preterm', preterm), null,
     'the preterm midazolam infusion reaches a 28-week neonate');
  eq(code('rocuronium.intubation.routine', preterm), 'preterm-excluded',
     'rocuronium is for term neonates and refuses a preterm one');
  eq(code('atropine.premed.iv', preterm), 'below-min-weight',
     'atropine refuses a 1 kg patient on the syringe-volume limit');
})();

/* ── A PEDIATRIC RECORD IS NOT AN ADULT RECORD ──────────────────────────
   A record with no stated upper age would otherwise apply to an 80-year-old.
   The coverage report showed twenty-one of them doing exactly that. */
(function(){
  const adult = { age:{value:35,unit:'years'}, weightKg:75 };
  const old   = { age:{value:80,unit:'years'}, weightKg:68 };
  const just18 = { age:{value:18,unit:'years'}, weightKg:65 };
  const under18 = { age:{value:17,unit:'years'}, weightKg:65 };
  [adult, old, just18].forEach(function(p){
    const n = R.RECORDS.filter(function(r){
      return R.recordEligibility(r, p).eligible; }).length;
    eq(n, 0, 'no pediatric record applies at ' + p.age.value + ' years');
  });
  ok(R.RECORDS.filter(function(r){
       return R.recordEligibility(r, under18).eligible; }).length > 0,
     'records still apply at 17 years');
  eq(code('ketamine.induction.iv', adult), 'above-pediatric-ceiling',
     'an unbounded record is refused above the pediatric ceiling');
})();

/* ── NO DOCUMENTED LOWEST AGE MEANS NO DOSE AT ANY AGE ──────────────────
   Five records quote a source that gives no lower bound. They must stay
   withheld even if approved and published, and no other record may reach a
   child without either a bound, a weight floor or an explicit neonatal
   answer. */
(function(){
  const FIVE = ['alfentanil.induction.bolus', 'alfentanil.maintenance.infusion',
                'ketamine.induction.im', 'ketamine.induction.iv',
                'ketamine.maintenance.infusion'];
  eq(R.RECORDS.filter(r => r.eligibility.minAgeUndocumented).map(r => r.id).sort().join(),
     FIVE.join(), 'exactly five records are withheld for want of a lowest age');
  FIVE.forEach(function(id){
    const rec = R.RECORDS.find(r => r.id === id);
    [[29,'days',4],[6,'months',7],[2,'years',12],[11,'years',35],
     [12,'years',40],[17,'years',65]].forEach(function(a){
      const p = { age:{ value:a[0], unit:a[1] }, weightKg:a[2] };
      eq(code(id, p), 'min-age-undocumented', id + ' is withheld at ' + a[0] + ' ' + a[1]);
      const live = Object.assign({}, rec, { status:'published',
        approval:{ by:'Dr X', date:'2027-01-01' }, published:{ by:'Dr X', date:'2027-01-01' } });
      const e = R.recordEligibility(live, p);
      ok(!e.eligible && !e.actionable,
         id + ' stays withheld at ' + a[0] + ' ' + a[1] + ' even if published');
    });
  });
  R.RECORDS.filter(r => !r.eligibility.minAgeUndocumented).forEach(function(r){
    const el = r.eligibility;
    ok(!!el.minAge || el.neonates === 'covered',
       r.id + ' states a lowest age or covers neonates');
  });
  const both = Object.assign({}, R.RECORDS.find(r => r.id === FIVE[0]), {
    eligibility:{ neonates:'not-stated', minAgeUndocumented:true,
                  minAge:{ value:12, unit:'years' } } });
  ok(R.validateRecord(both).some(m => /minAgeUndocumented/.test(m)),
     'a record cannot state a lowest age and say it has none');
})();

/* Age bounds, at the boundary and either side of it. */
eq(code('fentanyl.intraop.2-11y', { age:{value:23,unit:'months'}, weightKg:11 }),
   'below-min-age', 'fentanyl 2-11y refuses a 23-month-old');
eq(code('fentanyl.intraop.2-11y', { age:{value:24,unit:'months'}, weightKg:12 }),
   null, 'fentanyl 2-11y admits a 24-month-old');
eq(code('fentanyl.intraop.2-11y', { age:{value:11,unit:'years'}, weightKg:35 }),
   null, 'fentanyl 2-11y admits an 11-year-old');
eq(code('fentanyl.intraop.2-11y', { age:{value:12,unit:'years'}, weightKg:40 }),
   'above-max-age', 'fentanyl 2-11y refuses a 12-year-old');

/* An exclusive upper bound must exclude the boundary itself. */
eq(code('dexmedetomidine.procedural.2-18y', { age:{value:17,unit:'years'}, weightKg:60 }),
   null, 'dexmedetomidine 2 to <18y admits a 17-year-old');
eq(code('dexmedetomidine.procedural.2-18y', { age:{value:18,unit:'years'}, weightKg:65 }),
   'above-max-age', 'dexmedetomidine 2 to <18y refuses an 18-year-old');

/* The exclusive bound that stops the two propofol induction records
   overlapping. */
eq(code('propofol.induction.1mo-3y', { age:{value:3,unit:'years'}, weightKg:14 }),
   'above-max-age', 'propofol 1mo to <3y refuses a 3-year-old');
eq(code('propofol.induction.over-3y', { age:{value:3,unit:'years'}, weightKg:14 }),
   null, 'propofol 3y and over admits a 3-year-old');
eq(code('propofol.induction.1mo-3y', { age:{value:35,unit:'months'}, weightKg:13 }),
   null, 'propofol 1mo to <3y admits a 35-month-old');

/* Weight bounds: atropine's floor is the syringe, not the drug. */
eq(code('atropine.premed.iv', { age:{value:1,unit:'days'}, weightKg:2.4 }),
   'below-min-weight', 'atropine refuses a 2.4 kg neonate');
eq(code('atropine.premed.iv', { age:{value:1,unit:'days'}, weightKg:3.2 }),
   null, 'atropine admits a 3.2 kg neonate');

/* Maturity: term-only, and the gestational split in the midazolam infusions. */
eq(code('rocuronium.intubation.routine',
        { age:{value:3,unit:'days'}, weightKg:3.1, gestationWeeks:30 }),
   'preterm-excluded', 'rocuronium refuses a 30-week preterm neonate');
eq(code('rocuronium.intubation.routine',
        { age:{value:3,unit:'days'}, weightKg:3.4, gestationWeeks:39 }),
   null, 'rocuronium admits a term neonate');
eq(code('rocuronium.intubation.routine', { age:{value:3,unit:'days'}, weightKg:3.4 }),
   'gestation-required', 'rocuronium asks for a gestational age when none is given');

eq(code('midazolam.sedation.infusion.preterm',
        { age:{value:5,unit:'days'}, weightKg:1.2, gestationWeeks:28 }),
   null, 'the preterm midazolam infusion admits a 28-week neonate');
eq(code('midazolam.sedation.infusion.preterm',
        { age:{value:5,unit:'days'}, weightKg:3.2, gestationWeeks:34 }),
   'above-max-gestation',
   'the preterm midazolam infusion refuses a 34-week neonate');
eq(code('midazolam.sedation.infusion.term-to-6mo',
        { age:{value:5,unit:'days'}, weightKg:1.2, gestationWeeks:28 }),
   'below-min-gestation',
   'the 32-weeks-and-over midazolam infusion refuses a 28-week neonate');
eq(code('midazolam.sedation.infusion.term-to-6mo',
        { age:{value:5,unit:'days'}, weightKg:3.2, gestationWeeks:34 }),
   null, 'the 32-weeks-and-over midazolam infusion admits a 34-week neonate');

/* THE TWO GESTATIONAL RECORDS MUST NEVER BOTH MATCH. They differ by a factor
   of two in dose, so an overlap would mean the interface showed 0.03 and
   0.06 mg/kg/h side by side for the same baby. */
[24, 28, 31, 32, 33, 36, 40, 42].forEach(function(gw){
  const p = { age:{value:5,unit:'days'}, weightKg:2.0, gestationWeeks:gw };
  const a = elig('midazolam.sedation.infusion.preterm', p).eligible;
  const b = elig('midazolam.sedation.infusion.term-to-6mo', p).eligible;
  ok(!(a && b), 'the two midazolam neonatal infusions are mutually exclusive at ' +
     gw + ' weeks');
  ok(a || b, 'one of the two midazolam neonatal infusions matches at ' + gw + ' weeks');
});

/* An unknown age must not quietly pass a bounded record. */
eq(code('fentanyl.intraop.2-11y', { weightKg:12 }),
   'age-required', 'a bounded record asks for an age when none is given');

/* ─── 4 · CITATION FIDELITY ──────────────────────────────────────────── */
section('4  Citation fidelity');

/* Normalisation absorbs the differences that extraction introduces and
   nothing else: dash and quote variants, the three spellings of microgram,
   sentence punctuation, and the missing spaces between a number and a unit
   that the source HTML itself contains ("0.5 to2 mcg/kg/min" appears that
   way in the Rapifen SmPC). It does NOT absorb changed words, dropped
   clauses or invented connectives, which is the point. */
function norm(s){
  return String(s)
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/micrograms?|\u00b5g|\u03bcg|mcg/gi, 'MCG')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/(\d)(?=[a-z])/gi, '$1 ')
    .replace(/([a-z])(?=\d)/gi, '$1 ')
    .replace(/[^a-z0-9.\-]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim().toLowerCase();
}
const bodyCache = {};
function body(file){
  if (!bodyCache[file]){
    const p = path.join(ROOT, file);
    bodyCache[file] = fs.existsSync(p) ? norm(fs.readFileSync(p, 'utf8')) : null;
  }
  return bodyCache[file];
}

let checked = 0;
R.RECORDS.forEach(function(r){
  [r.evidence, r.corroboration].forEach(function(e){
    if (!e) return;
    ok(!!e.file, r.id + ': evidence names a file');
    ok(!!e.url,  r.id + ': evidence carries a url');
    const b = body(e.file);
    if (!ok(b !== null, r.id + ': ' + e.file + ' exists on disk')) return;

    /* A table quote lists the document's own cells in document order; a prose
       quote is verbatim with every elision marked by an ellipsis. */
    const parts = (e.quote === 'table')
      ? [e.excerpt.replace(/\s*\|\s*/g, ' ')]
      : e.excerpt.split(/\s*\.\.\.\s*/);
    parts.forEach(function(frag){
      const f = norm(frag);
      if (f.length < 25) return;
      checked++;
      ok(b.indexOf(f) >= 0,
         r.id + ': excerpt appears in ' + e.file.split('/').pop(),
         f.slice(0, 110));
    });
  });
});
ok(checked >= 80, 'enough excerpt fragments were checked to mean something',
   'checked ' + checked);

/* A set id in a citation must be the one in the file it points at, and the
   url must contain it. This is what the placeholder set ids failed. */
R.RECORDS.forEach(function(r){
  [r.evidence, r.corroboration].forEach(function(e){
    if (!e || !e.setid) return;
    ok(e.url.indexOf(e.setid) >= 0,
       r.id + ': the url contains the set id it cites');
    const head = fs.readFileSync(path.join(ROOT, e.file), 'utf8').split('\n====')[0];
    ok(head.indexOf(e.setid) >= 0,
       r.id + ': the set id matches the retrieved document');
  });
});

/* A real citation is not the same as a citation that supports the number.
   Every figure a record asserts - bolus, supplement, cumulative total,
   maximum single dose, infusion rate - must appear in that record's own
   quoted text, not merely somewhere in the document or on a sibling record.
   Eight records failed this when it was first run: some carried an adult
   figure the excerpt never quoted, one carried a ceiling stated for a
   different route. A figure that is genuine arithmetic on the label's own
   numbers is exempt only when the field says so in `derived`, which makes
   the derivation visible to the reviewer instead of silent. */
(function(){
  const FIELDS = {
    dose:        ['min', 'max', 'value'],
    supplemental:['min', 'max', 'value'],
    cumulative:  ['min', 'max', 'value'],
    maxSingle:   ['min', 'max', 'value'],
    infusion:    ['min', 'max', 'start']
  };
  let asserted = 0;
  R.RECORDS.forEach(function(r){
    /* The numbers the record's own citations put on the page. */
    const quoted = {};
    [r.evidence, r.corroboration].forEach(function(e){
      if (!e) return;
      (norm(e.excerpt).match(/\d+(?:\.\d+)?/g) || [])
        .forEach(function(t){ quoted[parseFloat(t)] = true; });
    });
    Object.keys(FIELDS).forEach(function(field){
      const f = r[field];
      if (!f || typeof f !== 'object') return;
      const derived = Array.isArray(f.derived) ? f.derived : [];
      FIELDS[field].forEach(function(key){
        const v = f[key];
        if (typeof v !== 'number') return;
        if (derived.indexOf(key) >= 0) return;   /* declared arithmetic */
        asserted++;
        ok(quoted[v] === true,
           r.id + ': ' + key + ' of ' + field + ' (' + v + ') appears in its own excerpt',
           'quoted numbers: ' + Object.keys(quoted).join(', '));
      });
    });
    /* A declared derivation must still explain itself. */
    Object.keys(FIELDS).forEach(function(field){
      const f = r[field];
      if (!f || !Array.isArray(f.derived) || !f.derived.length) return;
      ok(typeof f.note === 'string' && f.note.length > 40,
         r.id + ': the derived ' + field + ' explains how it was derived');
    });
  });
  ok(asserted >= 60, 'enough asserted figures were traced to their excerpts',
     'traced ' + asserted);
  console.log('     traced ' + asserted + ' asserted figures to their own excerpts');
})();

/* Every drug cited must be one the fetcher actually retrieved. */
(function(){
  const files = fs.readdirSync(path.join(ROOT, 'docs', 'sources'))
                  .filter(f => f.endsWith('.txt'));
  ok(files.length >= 30, 'the source directory holds the retrieved documents',
     files.length + ' files');
})();

/* ─── 5 · THE 16 AND 17 YEAR TRANSITION ──────────────────────────────── */
section('5  Adolescent coverage during the transition');

/* The clinical owner set the general classification boundary at 18 and
   required that 16- and 17-year-olds keep the coverage they have today. The
   legacy adult formulary admits them through pop.adult, which engine.html
   derives from age >= 16, so the threshold is named rather than implied. */
eq(R.LEGACY_ADULT_FROM_YEARS, 16,
   'the legacy adult threshold is still 16 and is named explicitly');

/* The classifier calls them pediatric, which is the new boundary... */
[16, 17].forEach(function(age){
  const c = PE.classify({ age:{ value:age, unit:'years' }, weightKg:60 });
  eq(c.pediatric, true, 'a ' + age + '-year-old classifies as pediatric');
  eq(c.stage, 'adolescent', 'a ' + age + '-year-old is an adolescent');
});
/* ...and 18 is where adulthood begins. */
eq(PE.classify({ age:{ value:18, unit:'years' }, weightKg:65 }).stage, 'adult',
   'an 18-year-old is an adult');
eq(PE.classify({ age:{ value:18, unit:'years' }, weightKg:65 }).pediatric, false,
   'an 18-year-old does not classify as pediatric');

/* The load-bearing assertion: the legacy adult store must still admit them.
   This runs the SHIPPED eligibility function over the SHIPPED dataset, so it
   fails if anything in this work narrows adult coverage for that band. */
(function(){
  require(path.join(ROOT, 'clinical-index.js'));
  const C = global.ClinicalContent;
  if (!C || !C.doseEligibility || !C.patientPopulation){
    ok(false, 'clinical-index.js exposes its eligibility functions');
    return;
  }

  /* Built exactly as engine.html builds it: engine.html sets
     context.pediatric from age < 16 and context.adult from the complement,
     and patientPopulation() reads the age AS ENTERED rather than converted.
     Reproducing that here rather than hand-rolling a population object is
     what makes this a regression test of the shipped path. */
  function popFor(years){
    return C.patientPopulation({
      context:{ pediatric:(years < R.LEGACY_ADULT_FROM_YEARS),
                adult:(years >= R.LEGACY_ADULT_FROM_YEARS) },
      age:{ value:years, unit:'y' },
      asa:'II'
    });
  }
  function countEligible(years){
    const pop = popFor(years);
    let n = 0;
    (C.DRUGS || []).forEach(function(dr){
      (dr.doses || []).forEach(function(dose){
        if (!C.isDosePublishable(dr, dose)) return;
        const v = C.doseEligibility(dose, pop, dr);
        if (v && v.eligible === true) n++;
      });
    });
    return n;
  }
  const at16 = countEligible(16), at17 = countEligible(17), at35 = countEligible(35);
  ok(at16 > 0, '16-year-olds have dose coverage', 'count ' + at16);
  eq(at16, at35, '16-year-old coverage equals adult coverage');
  eq(at17, at35, '17-year-old coverage equals adult coverage');
  console.log('     eligible doses: 16y=' + at16 + '  17y=' + at17 + '  35y=' + at35);

  /* And the pediatric end is still gated: this is the number the
     investigation measured, and nothing in Phase 2 may have changed it,
     because no record in the new catalogue is published. */
  const atTwoMonths = (function(){
    const pop = C.patientPopulation({
      context:{ pediatric:true, adult:false },
      age:{ value:2, unit:'mo' }, asa:'II' });
    let n = 0;
    (C.DRUGS || []).forEach(function(dr){
      (dr.doses || []).forEach(function(dose){
        if (!C.isDosePublishable(dr, dose)) return;
        const v = C.doseEligibility(dose, pop, dr);
        if (v && v.eligible === true) n++;
      });
    });
    return n;
  })();
  console.log('     eligible doses for the 2-month-old in the LEGACY store: ' +
              atTwoMonths);
  ok(atTwoMonths < at35,
     'the legacy store still withholds most doses from a 2-month-old',
     atTwoMonths + ' of ' + at35);
})();

/* ─── 6 · THE PATIENT THE INVESTIGATION STARTED FROM ─────────────────── */
section('6  The 2-month-old, 3 kg patient');

(function(){
  const patient = { age:{ value:2, unit:'months' }, weightKg:3,
                    heightCm:58, sex:'M', gestationWeeks:40 };

  const cls = PE.classify(patient);
  eq(cls.stage, 'young-infant', 'the patient classifies as a young infant');
  eq(cls.premature, false, 'the patient is not premature at 40 weeks gestation');

  const seen = R.reviewableFor(patient);
  const fits = seen.filter(v => v.eligible);
  ok(fits.length > 0,
     'the 2-month-old now matches proposed records where there were none',
     'matched ' + fits.length + ' of ' + seen.length);

  /* Every one of them must still be unavailable in production. */
  ok(fits.every(v => v.actionable === false),
     'every record the 2-month-old matches is NOT actionable');
  ok(fits.every(v => /not yet released/.test(v.reason || '')),
     'each one says why it is not available');

  /* And the drugs they belong to should span the cockpit, not one group. */
  const groups = {};
  fits.forEach(v => { groups[v.record.group] = (groups[v.record.group] || 0) + 1; });
  ok(Object.keys(groups).length >= 3,
     'the matched records span at least three cockpit groups',
     JSON.stringify(groups));

  console.log('     matched ' + fits.length + ' records across ' +
              Object.keys(groups).length + ' groups: ' + JSON.stringify(groups));
})();

/* Gaps are documented, not silent. */
section('7  Documented gaps');
ok(Array.isArray(R.GAPS) && R.GAPS.length > 0, 'gaps are recorded');
R.GAPS.forEach(function(g){
  ok(!!g.drug && !!g.indication, 'a gap names its drug and indication');
  ok(!!g.whatIsMissing && !!g.whatTheSourcesSay && !!g.needed,
     g.drug + ' gap says what is missing, what the sources say and what is needed');
  ok(Array.isArray(g.sources) && g.sources.length > 0,
     g.drug + ' gap cites the sources that were checked');
});
/* A gap must not also be a record: that would mean the catalogue both claims
   a dose and claims none exists. */
R.GAPS.forEach(function(g){
  const overlapping = R.RECORDS.filter(r => r.drug === g.drug &&
                                            r.indication === g.indication);
  ok(overlapping.length === 0,
     'the ' + g.drug + ' gap does not duplicate a record of the same indication',
     overlapping.map(r => r.id).join(', '));
});

/* ─── 8 · THE APPROVAL LEDGER ────────────────────────────────────────── */
section('8  The approval ledger');

/* The shipped ledger must be empty. If this ever fails, something approved a
   record without a person doing it, which is the single thing the brief
   forbids outright. */
(function(){
  const A = require(path.join(ROOT, 'pediatric-approvals.js')) &&
            global.PediatricApprovals;
  ok(!!A, 'the approval ledger file loads');
  ok(Array.isArray(A.DECISIONS), 'the ledger holds a decisions array');
  ok(A.DECISIONS.length === 0,
     'the shipped ledger is empty: no record has been clinically approved',
     JSON.stringify(A.DECISIONS));
  const cov = R.coverage();
  ok((cov[R.STATUS.APPROVED] || 0) === 0, 'no record is clinician approved');
  ok((cov[R.STATUS.PUBLISHED] || 0) === 0, 'no record is published');
  ok(cov.actionable === 0, 'nothing is actionable in production');
  R.RECORDS.forEach(function(r){
    ok(r.approval == null, r.id + ' carries no approval');
  });
})();

/* The ledger refuses what it must refuse. These run against a throwaway
   record so the catalogue is not touched. */
(function(){
  const probe = {
    id:'__probe__', drug:'__probe__', group:'nmb',
    indication:'probe', route:'IV',
    eligibility:{ minAge:{ value:1, unit:'y' } },
    dose:{ value:1, unit:'mg/kg', basis:'per-kg' },
    evidence:{ source:'probe', url:'https://example.invalid/x',
               excerpt:'probe', retrieved:'2026-12-21' },
    status:R.STATUS.VERIFIED, approval:null
  };
  /* Capture the real count rather than hard-coding one. The assertion below
     checks that the probe is removed, which is what it is for; pinning a
     literal made it fail whenever a record was legitimately added or split. */
  var countBeforeProbe = R.RECORDS.length;
  R.RECORDS.push(probe);
  const fp = R.fingerprint(probe);
  const today = '2026-12-21';

  function refused(d, what){
    const res = R.applyDecision(d);
    ok(res.applied === false, what, res.why || 'it was applied');
    return res;
  }
  refused({ id:'__nope__', decision:'approve', by:'Dr X', date:today, fingerprint:fp },
          'a decision naming no existing record is refused');
  refused({ id:'__probe__', decision:'approve', date:today, fingerprint:fp },
          'an unsigned approval is refused');
  refused({ id:'__probe__', decision:'approve', by:'Dr X', fingerprint:fp },
          'an undated approval is refused');
  refused({ id:'__probe__', decision:'approve', by:'Dr X', date:today },
          'an approval with no fingerprint is refused');
  refused({ id:'__probe__', decision:'approve', by:'Dr X', date:today,
            fingerprint:'deadbeef' },
          'an approval citing the wrong fingerprint is refused');
  refused({ id:'__probe__', decision:'bless', by:'Dr X', date:today, fingerprint:fp },
          'an unknown decision verb is refused');
  refused({ id:'__probe__', decision:'publish', by:'Dr X', date:today, fingerprint:fp },
          'a record that is not approved cannot be published');

  /* A signed, dated, matching approval applies. */
  let res = R.applyDecision({ id:'__probe__', decision:'approve', by:'Dr X',
                              date:today, fingerprint:fp });
  ok(res.applied === true, 'a signed, dated, matching approval applies', res.why);
  eq(probe.status, R.STATUS.APPROVED, 'the record is now clinician approved');
  ok(R.isActionable(probe) === false,
     'approval alone does not make a record actionable');

  /* THE PROPERTY THAT MATTERS. An approved record that is then edited must
     lose the approval next time the ledger is applied, so an automated edit
     cannot inherit a clinician's signature. */
  probe.dose = { value:2, unit:'mg/kg', basis:'per-kg' };
  ok(R.fingerprint(probe) !== fp,
     'editing the dose changes the fingerprint');
  res = R.applyDecision({ id:'__probe__', decision:'approve', by:'Dr X',
                          date:today, fingerprint:fp });
  ok(res.applied === false && res.stale === true,
     'the approval no longer applies once the record has been edited', res.why);

  /* A note is outside the fingerprint on purpose: fixing wording must not
     void an approval, while any clinical field must. */
  probe.dose = { value:1, unit:'mg/kg', basis:'per-kg' };
  eq(R.fingerprint(probe), fp, 'restoring the dose restores the fingerprint');
  probe.dose.note = 'a wording change a reviewer did not approve as a number';
  eq(R.fingerprint(probe), fp, 'a note is outside the fingerprint');
  const warned = (probe.warnings || []).slice();
  probe.warnings = ['a new clinical warning'];
  ok(R.fingerprint(probe) !== fp, 'a changed warning IS inside the fingerprint');
  probe.warnings = warned;

  /* Publication is a second, separately signed act. */
  res = R.applyDecision({ id:'__probe__', decision:'publish', by:'Dr X',
                          date:today, fingerprint:R.fingerprint(probe) });
  ok(res.applied === true, 'an approved record can then be published', res.why);
  ok(R.isActionable(probe) === true, 'a published record is actionable');

  /* Rejection and correction both drop it back out of production. */
  R.applyDecision({ id:'__probe__', decision:'reject', by:'Dr X', date:today,
                    note:'wrong', fingerprint:R.fingerprint(probe) });
  ok(R.isActionable(probe) === false, 'a rejected record is no longer actionable');
  ok(probe.approval == null, 'a rejected record carries no approval');

  R.RECORDS.pop();
  eq(R.RECORDS.length, countBeforeProbe, 'the probe record is removed again');
  eq(R.coverage().actionable, 0, 'the catalogue is still entirely unpublished');
})();

/* ─── 9 · THE TIVA AND TCI REVIEW ────────────────────────────────────── */
section('9  TIVA and TCI review');

require(path.join(ROOT, 'pediatric-tci.js'));

(function(){
  const T = R.TCI_RECORDS;
  ok(Array.isArray(T) && T.length >= 10, 'the TCI catalogue loads',
     T ? T.length + ' records' : 'none');

  /* THE INVARIANT THE BRIEF ASKED FOR IN WORDS. Not one target
     concentration, for any model, at any age. Checked structurally against
     the file's own text, so a number cannot be added in a field the schema
     does not know about. */
  const tciSrc = fs.readFileSync(path.join(ROOT, 'pediatric-tci.js'), 'utf8');
  /* Two things make a target concentration: a field that holds one, or a
     concentration written near the words that make it a target. Bare
     concentrations are NOT flagged, because the file legitimately discusses
     dilutions - the remifentanil record's whole point is that the pediatric
     bag is 20 to 25 micrograms/ml against 50 for adults, which is a
     statement about what is hanging, not about what to aim for. */
  const flat = tciSrc.replace(/\s*\+\s*\n\s*'/g, '').replace(/\s+/g, ' ');
  const field = /\b(target|targetRange|targetCe|targetConc\w*|ce50|cet|ceTarget)\s*:/i;
  const nearby =
    /(target|effect[- ]site concentration|plasma concentration of|aim for|titrat\w+ to)[^.]{0,80}\d+(\.\d+)?\s*(mcg|ng|micrograms?)\s*\/\s*m[lL]\b|\d+(\.\d+)?\s*(mcg|ng|micrograms?)\s*\/\s*m[lL]\b[^.]{0,40}\btarget/i;
  ok(!field.test(flat), 'pediatric-tci.js has no target concentration field',
     (flat.match(field) || [''])[0]);
  ok(!nearby.test(flat), 'pediatric-tci.js names no concentration as a target',
     (flat.match(nearby) || [''])[0]);
  T.forEach(function(r){
    ok(r.target == null && r.targetRange == null,
       r.id + ' carries no target concentration');
  });

  /* Nothing is approved and nothing is usable. */
  T.forEach(function(r){
    eq(r.status, R.STATUS.VERIFIED, r.id + ' is evidence verified, no further');
    ok(r.approval == null, r.id + ' carries no approval');
    ok(R.isActionable(r) === false, r.id + ' is not actionable');
  });

  /* Every model names its own validated population, its pump limitations,
     and what it would take to settle it. A record that says a model is
     unusable without saying what is missing is not reviewable. */
  T.forEach(function(r){
    ok(!!r.validatedPopulation && r.validatedPopulation.length > 40,
       r.id + ' states the population it was validated in');
    ok(!!r.verdict, r.id + ' states a verdict');
    ok(!!r.pumpLimitations, r.id + ' states its pump limitations');
    ok(!!r.needed, r.id + ' says what would settle it');
    ok(Array.isArray(r.warnings) && r.warnings.length > 0,
       r.id + ' carries at least one warning');
    ok(['validated', 'outside-validation', 'unverified'].indexOf(r.pediatricUse) >= 0,
       r.id + ' classifies its pediatric use', r.pediatricUse);
  });

  /* The six models the brief named are each evaluated individually. */
  ['marsh', 'schnider', 'kataria', 'paedfusor', 'minto'].forEach(function(n){
    ok(T.some(function(r){ return r.id === 'tci.' + n; }),
       n + ' is evaluated as its own record');
  });
  ok(T.filter(function(r){ return /eleveld/.test(r.id); }).length === 2,
     'Eleveld is evaluated separately for propofol and for remifentanil');

  /* An adult-derived model must not be classified as validated in children.
     This is the assertion that would have caught the original table, which
     called Schnider a model "from 16 years". */
  ['tci.schnider', 'tci.minto'].forEach(function(id){
    const r = T.filter(function(x){ return x.id === id; })[0];
    eq(r.pediatricUse, 'outside-validation',
       id + ' is marked as outside its validated population for children');
    ok(r.ageFromYears == null && r.ageFromDays == null && r.ageFromPMAWeeks == null,
       id + ' claims no pediatric lower bound');
  });

  /* A manual infusion record must point at the drug records that hold the
     numbers, and those records must exist. The first draft of this file
     named six record ids that did not exist, which would have left the TIVA
     panel linking to nothing. */
  const ids = {};
  R.RECORDS.forEach(function(r){ ids[r.id] = true; });
  let refs = 0;
  T.filter(function(r){ return r.kind === 'manual-infusion'; }).forEach(function(r){
    ok(Array.isArray(r.usesRecords) && r.usesRecords.length > 0,
       r.id + ' names the dose records it uses');
    ok(r.evidence === null && !!r.evidenceNote,
       r.id + ' restates no dose of its own');
    (r.usesRecords || []).forEach(function(x){
      refs++;
      ok(ids[x] === true, r.id + ' references an existing record: ' + x);
    });
  });
  ok(refs >= 10, 'the manual infusion records reference the catalogue',
     refs + ' references');

  /* Citations into the retrieved abstracts are verbatim, the same rule the
     drug excerpts follow. */
  let tciChecked = 0;
  T.forEach(function(r){
    [r.evidence, r.corroboration].forEach(function(e){
      if (!e) return;
      ok(!!e.pmid && e.url.indexOf(e.pmid) >= 0,
         r.id + ': the url contains the PMID it cites');
      const b = body(e.file);
      if (!ok(b !== null, r.id + ': ' + e.file + ' exists on disk')) return;
      e.excerpt.split(/\s*\.\.\.\s*/).forEach(function(frag){
        const f = norm(frag);
        if (f.length < 25) return;
        tciChecked++;
        ok(b.indexOf(f) >= 0, r.id + ': excerpt appears in ' +
           e.file.split('/').pop(), f.slice(0, 110));
      });
    });
  });
  ok(tciChecked >= 10, 'enough TCI excerpt fragments were checked',
     'checked ' + tciChecked);

  /* Gaps, including the one that matters most: no target concentrations. */
  ok(Array.isArray(R.TCI_GAPS) && R.TCI_GAPS.length >= 3, 'TCI gaps are recorded');
  ok(R.TCI_GAPS.some(function(g){ return /target concentration/i.test(g.topic); }),
     'the absence of target concentrations is recorded as a gap');

  /* The engine still offers no model to anybody, which is the live
     behaviour the records have not changed. */
  const PE = global.PediatricEngine;
  const infant = { age:{ value:2, unit:'mo' }, weightKg:3, heightCm:58, sex:'m' };
  const teen = { age:{ value:16, unit:'y' }, weightKg:60, heightCm:170, sex:'f' };
  [infant, teen].forEach(function(p){
    PE.TCI_MODELS.forEach(function(m){
      ok(PE.tciEligibility(m.id, p).usable === false,
         m.id + ' is offered to nobody while it is unverified');
    });
  });
  /* A model record goes through the SAME ledger as a dose record, and its
     fingerprint must cover what is material to a model. Fingerprinting it
     against the dose fields would hash fifteen nulls and let a verdict be
     rewritten under a standing approval. */
  (function(){
    const m = T.filter(function(x){ return x.id === 'tci.kataria'; })[0];
    const fp = R.fingerprint(m);
    const today = '2026-12-21';
    let res = R.applyDecision({ id:'tci.kataria', decision:'approve',
                                by:'Dr X', date:today, fingerprint:'deadbeef' });
    ok(res.applied === false, 'a model approval with a wrong fingerprint is refused');

    const keep = m.verdict;
    m.verdict = 'NOW OFFERED TO EVERYONE.';
    ok(R.fingerprint(m) !== fp, 'changing a model verdict changes its fingerprint');
    m.verdict = keep;
    const kp = m.validatedPopulation;
    m.validatedPopulation = 'children of any age';
    ok(R.fingerprint(m) !== fp,
       'changing a model validated population changes its fingerprint');
    m.validatedPopulation = kp;
    eq(R.fingerprint(m), fp, 'restoring both restores the fingerprint');

    res = R.applyDecision({ id:'tci.kataria', decision:'approve', by:'Dr X',
                            date:today, fingerprint:fp });
    ok(res.applied === true, 'a model can be approved through the same ledger',
       res.why);
    ok(R.isActionable(m) === false,
       'an approved model is still not actionable until it is published');
    /* Put it back: the shipped catalogue is unapproved. */
    m.status = R.STATUS.VERIFIED; m.approval = null;
    ok(T.every(function(r){ return r.approval == null; }),
       'the TIVA catalogue is left unapproved');
  })();

  console.log('     ' + T.length + ' TIVA and TCI records, ' + tciChecked +
              ' abstract fragments verified, 0 target concentrations, ' +
              '0 models offered');
})();

/* ─── RESULT ─────────────────────────────────────────────────────────── */
console.log('\n' + '-'.repeat(68));
if (fail){
  console.log(fail + ' FAILED, ' + pass + ' passed\n');
  failures.forEach(f => console.log('  FAIL  ' + f));
  process.exit(1);
}
console.log(pass + ' passed, 0 failed  (' + R.RECORDS.length + ' records, ' +
            checked + ' excerpt fragments verified against source documents)');
