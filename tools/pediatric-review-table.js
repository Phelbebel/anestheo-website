#!/usr/bin/env node
/* pediatric-review-table.js
 *
 * Generates the clinical review table the clinical owner approves, rejects or
 * corrects records from, and reports what the approval ledger did.
 *
 *     node tools/pediatric-review-table.js            print the table
 *     node tools/pediatric-review-table.js --md       write docs/PEDIATRIC_RECORD_REVIEW.md
 *     node tools/pediatric-review-table.js --json     machine-readable, for the review page
 *     node tools/pediatric-review-table.js --apply    what pediatric-approvals.js did
 *
 * Every field the brief named appears for every record, including the ones
 * that are empty, because an empty "Neonatal restrictions" row is itself a
 * clinical statement and hiding it would make a record look more complete
 * than it is. Where a record genuinely asserts nothing, the cell says so in
 * words rather than being blank.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
global.window = global;
require(path.join(ROOT, 'pediatric-engine.js'));
require(path.join(ROOT, 'pediatric-records.js'));
require(path.join(ROOT, 'pediatric-catalog.js'));
require(path.join(ROOT, 'pediatric-tci.js'));
require(path.join(ROOT, 'pediatric-approvals.js'));

const R = global.PediatricRecords;

/* ── RENDERING THE CLINICAL FIELDS ───────────────────────────────────────
   Each of these turns one record field into the sentence a reviewer reads.
   None of them invent a value: where a field is absent the text says the
   record asserts nothing, and where it is explicitly null the text says the
   source gives none, because those are different claims. */

function age(a){
  if (!a) return null;
  const u = { y:'years', mo:'months', w:'weeks', d:'days' }[a.unit] || a.unit;
  return a.value + ' ' + u;
}
function ageRange(el){
  if (!el) return 'not stated';
  const bits = [];
  if (el.minAgeUndocumented) bits.push('WITHHELD at every age: source states no lowest age');
  if (el.minAge) bits.push('from ' + age(el.minAge) +
    (el.minAge.inclusive === false ? ' exclusive' : ''));
  if (el.maxAge) bits.push('to ' + age(el.maxAge) +
    (el.maxAge.inclusive === false ? ' exclusive' : ' inclusive'));
  if (el.minWeightKg != null) bits.push('weighing at least ' + el.minWeightKg + ' kg');
  if (el.maxWeightKg != null) bits.push('weighing at most ' + el.maxWeightKg + ' kg');
  if (el.minGestationWeeks != null)
    bits.push('from ' + el.minGestationWeeks + ' weeks gestation');
  if (el.maxGestationWeeks != null)
    bits.push('below ' + el.maxGestationWeeks + ' weeks gestation');
  if (!bits.length) return 'no age bound: the record applies at any pediatric age';
  return bits.join(', ');
}
function amount(a){
  if (a === null) return null;
  if (!a) return undefined;
  let n;
  if (a.value != null) n = String(a.value);
  else if (a.min != null && a.max != null) n = a.min + ' to ' + a.max;
  else if (a.min != null) n = 'from ' + a.min;
  else if (a.max != null) n = 'up to ' + a.max;
  else return undefined;
  let s = n + ' ' + a.unit;
  if (a.derived && a.derived.length)
    s += ' (' + a.derived.join(' and ') + ' derived by arithmetic on the label)';
  return s;
}
function infusionText(inf){
  if (inf === null) return null;
  if (!inf) return undefined;
  const bits = [];
  if (inf.start != null) bits.push('start ' + inf.start + ' ' + inf.unit);
  if (inf.min != null || inf.max != null)
    bits.push('range ' + (inf.min != null ? inf.min : '?') + ' to ' +
              (inf.max != null ? inf.max : '?') + ' ' + inf.unit);
  if (inf.value != null) bits.push(inf.value + ' ' + inf.unit);
  return bits.join('; ') || undefined;
}
/* "The record says nothing" and "the source says there is none" are different
   and the table must not blur them. */
function cell(v, absent, none){
  if (v === null) return none;
  if (v === undefined || v === '') return absent;
  return v;
}

const REG_TEXT = {
  'approved':'Approved for this age group',
  'approved-with-restriction':'Approved, with a restriction on the indication',
  'off-label':'Off label: evidence supported, outside the licence',
  'not-established':'Safety and effectiveness not established in this age group',
  'not-recommended':'The label recommends against use in this age group'
};
function regulatory(reg){
  if (!reg) return 'not stated';
  const parts = [];
  ['us','uk'].forEach(function(j){
    if (reg[j] == null) return;
    parts.push(j.toUpperCase() + ': ' + (REG_TEXT[reg[j]] || reg[j]));
  });
  return parts.length ? parts.join('  ·  ') : 'not stated';
}

function clinicalStatus(r){
  if (r.rejected)   return 'REJECTED by ' + r.rejected.by + ' on ' + r.rejected.date;
  if (r.correction) return 'CORRECTION REQUESTED by ' + r.correction.by +
                           ' on ' + r.correction.date;
  if (r.approval)   return 'Clinician approved by ' + r.approval.by +
                           ' on ' + r.approval.date;
  return 'NOT APPROVED. No clinician has reviewed this record.';
}

/* The seventeen fields the brief named, in its order, plus the fingerprint a
   decision has to cite. */
function fields(r){
  const e = r.evidence || {};
  return [
    ['Medication',                r.drugLabel || r.drug],
    ['Clinical indication',       r.indication],
    ['Administration route',      r.route],
    ['Eligible age range',        ageRange(r.eligibility)],
    ['Weight-based dose range',   cell(amount(r.dose),
                                    'no bolus dose: this record is an infusion only',
                                    'the source gives no bolus dose')],
    ['Maximum single dose',       cell(amount(r.maxSingle),
                                    'not stated by the record',
                                    'no maximum single dose is given by the source')],
    ['Administration rate',       cell(r.rate, 'not stated by the record',
                                    'no rate is given by the source')],
    ['Continuous infusion range', cell(infusionText(r.infusion),
                                    'not stated by the record',
                                    'the source gives no infusion rate')],
    ['Supplemental dose',         cell(amount(r.supplemental),
                                    'not stated by the record',
                                    'the source gives no supplemental dose')],
    ['Cumulative maximum',        cell(amount(r.cumulative),
                                    'not stated by the record',
                                    'the source gives no cumulative maximum')],
    ['Dilution',                  cell(r.dilution, 'not stated by the record',
                                    'the source specifies no dilution')],
    ['Neonatal restrictions',     cell(r.neonatal, 'not stated by the record',
                                    'the source states no neonatal restriction')],
    ['Contraindications',         (r.contraindications || []).join('; ') ||
                                    'none recorded'],
    ['Clinical warnings',         (r.warnings || []).join('\n      · ') ||
                                    'none recorded'],
    ['Regulatory status',         regulatory(r.regulatory)],
    ['Exact clinical source',     e.source || 'none'],
    ['Direct source link',        e.url || 'none'],
    ['Supporting source excerpt', e.excerpt || 'none'],
    ['Corroborating source',      r.corroboration
                                    ? r.corroboration.source + ' — ' + r.corroboration.url
                                    : 'none'],
    ['Corroborating excerpt',     r.corroboration ? r.corroboration.excerpt : 'none'],
    ['Evidence verification',     R.STATUS_LABEL[r.status] || r.status],
    ['Clinical approval status',  clinicalStatus(r)],
    ['Record id',                 r.id],
    ['Fingerprint',               R.fingerprint(r)]
  ];
}

/* ── OUTPUTS ─────────────────────────────────────────────────────────────── */

function markdown(){
  const cov = R.coverage();
  const out = [];
  out.push('# Pediatric clinical record review');
  out.push('');
  out.push('Generated by `tools/pediatric-review-table.js`. Do not edit by hand:');
  out.push('write decisions in `pediatric-approvals.js` and regenerate.');
  out.push('');
  out.push('**' + cov.total + ' records. ' + (cov['clinician-approved'] || 0) +
           ' clinician approved. ' + cov.actionable +
           ' actionable in production.**');
  out.push('');
  out.push('Every record below is `evidence-verified`, which means a published');
  out.push('source was retrieved, read, and every figure in the record appears in');
  out.push('the excerpt quoted beneath it. That is not clinical approval and does');
  out.push('not make the record visible to anyone using the application. Nothing');
  out.push('here reaches the induction cockpit until it is approved and then');
  out.push('published.');
  out.push('');
  out.push('## How to decide');
  out.push('');
  out.push('Open `docs/pediatric-review.html` in a browser for a form, or write');
  out.push('decisions straight into `pediatric-approvals.js`:');
  out.push('');
  out.push('```js');
  out.push("{ id:'<record id>', decision:'approve', by:'Dr <name>',");
  out.push("  date:'YYYY-MM-DD', fingerprint:'<the fingerprint below>' }");
  out.push('```');
  out.push('');
  out.push('`decision` is `approve`, `reject`, `correct` or `publish`. A rejection');
  out.push('or a correction request needs a `note` saying what is wrong. The');
  out.push('fingerprint ties the decision to the record as it reads now: if the');
  out.push('record is edited afterwards the decision stops applying and the record');
  out.push('returns to unapproved, so an edit cannot inherit an approval.');
  out.push('');

  /* Gaps first: what is NOT here matters more than what is. */
  out.push('## Documented gaps (' + R.GAPS.length + ')');
  out.push('');
  out.push('These are indications with no record, because no retrieved source');
  out.push('states a dose for them. They are listed so the absence is visible');
  out.push('rather than looking like an oversight, and each one names the source');
  out.push('material that would close it.');
  out.push('');
  R.GAPS.forEach(function(g){
    out.push('### ' + g.drug + ' — ' + g.indication);
    out.push('');
    out.push('- **Missing:** ' + g.whatIsMissing);
    out.push('- **What the sources say:** ' + g.whatTheSourcesSay);
    out.push('- **Why it matters:** ' + g.whyThisMatters);
    out.push('- **Needed to close it:** ' + g.needed);
    out.push('- **Checked:** ' + g.sources.join('; '));
    out.push('');
  });

  /* Records, grouped by cockpit group so review follows the cockpit order. */
  const GROUPS = [['premedication','Premedication and adjuncts'],
                  ['analgesia','Analgesia'],
                  ['hypnosis','Hypnosis'],
                  ['nmb','Neuromuscular blockade']];
  GROUPS.forEach(function(g){
    const rows = R.RECORDS.filter(function(r){ return r.group === g[0]; });
    if (!rows.length) return;
    out.push('## ' + g[1] + ' (' + rows.length + ' records)');
    out.push('');
    rows.forEach(function(r){
      out.push('### `' + r.id + '`');
      out.push('');
      out.push('| Field | Value |');
      out.push('| --- | --- |');
      fields(r).forEach(function(f){
        out.push('| **' + f[0] + '** | ' +
                 String(f[1]).replace(/\|/g, '\\|').replace(/\n\s*·\s*/g, '<br>· ') +
                 ' |');
      });
      out.push('');
      out.push('- [ ] approve  - [ ] reject  - [ ] correct');
      out.push('');
    });
  });

  /* ── THE SEPARATE TIVA AND TCI REVIEW ─────────────────────────────────
     Kept apart from the dose records because the question is a different
     one. A dose record asks "is this number right for this child"; a model
     record asks "was this model ever built on a child at all". */
  out.push('## Pediatric TIVA and TCI review');
  out.push('');
  out.push('**No target concentration appears anywhere in this application,');
  out.push('for any model, at any age.** A target is the number that decides how');
  out.push('much drug a child receives under TCI, and no retrieved source states a');
  out.push('pediatric target this application has verified. An unverified target');
  out.push('would read on screen as a recommendation, so there is none. The tests');
  out.push('assert the file contains no such number.');
  out.push('');
  out.push('Every model below is offered to nobody today. The table is the');
  out.push('evidence for deciding which, if any, should be.');
  out.push('');
  out.push('| Model | Drug | Validated population | Pediatric use | Offered today |');
  out.push('| --- | --- | --- | --- | --- |');
  (R.TCI_RECORDS || []).filter(function(r){ return r.kind === 'tci-model'; })
    .forEach(function(r){
      out.push('| **' + r.label + '** | ' + r.drug + ' | ' +
               r.validatedPopulation.replace(/\|/g, '\\|') + ' | ' +
               r.pediatricUse + ' | no |');
    });
  out.push('');
  (R.TCI_RECORDS || []).forEach(function(r){
    out.push('### `' + r.id + '` — ' + r.label);
    out.push('');
    out.push('| Field | Value |');
    out.push('| --- | --- |');
    const rows = [
      ['Kind', r.kind === 'tci-model' ? 'Pharmacokinetic model'
                                      : 'Manual (non-TCI) infusion'],
      ['Drug', r.drug],
      ['Validated population', r.validatedPopulation],
      ['Pediatric use', r.pediatricUse],
      ['Verdict', r.verdict],
      ['Targeting methods', (r.targeting || []).join(', ') || 'not applicable'],
      ['Required covariates', (r.requires || []).join(', ') || 'not applicable'],
      ['Dose records used', (r.usesRecords || []).map(function(x){
        return '`' + x + '`'; }).join(', ') || 'not applicable'],
      ['Pump implementation limits', r.pumpLimitations],
      ['Clinical warnings', (r.warnings || []).join('<br>· ')],
      ['What would settle it', r.needed],
      ['Target concentration', 'NONE. Not stated for any age.'],
      ['Evidence', r.evidence ? r.evidence.source : (r.evidenceNote || 'none')],
      ['Source link', r.evidence ? r.evidence.url : 'see the dose records'],
      ['Supporting excerpt', r.evidence ? r.evidence.excerpt : 'see the dose records'],
      ['Corroborating source', r.corroboration
          ? r.corroboration.source + ' — ' + r.corroboration.url : 'none'],
      ['Corroborating excerpt', r.corroboration ? r.corroboration.excerpt : 'none'],
      ['Evidence verification', R.STATUS_LABEL[r.status] || r.status],
      ['Clinical approval status', clinicalStatus(r)],
      ['Record id', r.id],
      ['Fingerprint', R.fingerprint(r)]
    ];
    rows.forEach(function(f){
      out.push('| **' + f[0] + '** | ' + String(f[1]).replace(/\|/g, '\\|') + ' |');
    });
    out.push('');
    out.push('- [ ] approve  - [ ] reject  - [ ] correct');
    out.push('');
  });

  out.push('### What is deliberately absent from the TIVA review');
  out.push('');
  (R.TCI_GAPS || []).forEach(function(g){
    out.push('#### ' + g.topic);
    out.push('');
    out.push('- **Missing:** ' + g.whatIsMissing);
    out.push('- **What the sources say:** ' + g.whatTheSourcesSay);
    out.push('- **Why it matters:** ' + g.whyThisMatters);
    out.push('- **Needed to close it:** ' + g.needed);
    out.push('');
  });

  return out.join('\n') + '\n';
}

function plain(){
  const out = [];
  R.RECORDS.forEach(function(r){
    out.push('\n' + '='.repeat(74));
    out.push(r.id + '   [' + (R.STATUS_LABEL[r.status] || r.status) + ']');
    out.push('='.repeat(74));
    fields(r).forEach(function(f){
      out.push('  ' + (f[0] + ':').padEnd(28) + String(f[1]));
    });
  });
  return out.join('\n');
}

function json(){
  return JSON.stringify({
    generated: new Date().toISOString().slice(0, 10),
    coverage: R.coverage(),
    records: R.RECORDS.map(function(r){
      const o = { id:r.id, drug:r.drug, group:r.group,
                  fingerprint:R.fingerprint(r), status:r.status,
                  approved:!!r.approval, rejected:!!r.rejected,
                  correction:!!r.correction, fields:{} };
      fields(r).forEach(function(f){ o.fields[f[0]] = f[1]; });
      return o;
    }),
    gaps: R.GAPS
  }, null, 2);
}

function applyReport(){
  const rep = (global.PediatricApprovals || {}).report ||
              { applied:0, refused:[], results:[] };
  const lines = [];
  lines.push('Approval ledger: ' + (global.PediatricApprovals.DECISIONS || []).length +
             ' decisions, ' + rep.applied + ' applied, ' +
             rep.refused.length + ' refused.');
  rep.refused.forEach(function(x){
    lines.push('  REFUSED  ' + (x.id || '(no id)') + ': ' + x.why);
  });
  const tci = (R.TCI_RECORDS || []);
  lines.push('');
  lines.push('TIVA and TCI: ' + tci.length + ' records, ' +
             tci.filter(function(r){ return !!r.approval; }).length +
             ' approved, 0 target concentrations.');
  const cov = R.coverage();
  lines.push('Records: ' + cov.total +
             ', clinician approved: ' + (cov['clinician-approved'] || 0) +
             ', published: ' + (cov.published || 0) +
             ', actionable: ' + cov.actionable +
             ', rejected: ' + cov.rejected +
             ', corrections requested: ' + cov.corrections);
  return lines.join('\n');
}

const arg = process.argv[2] || '';
if (arg === '--md'){
  const p = path.join(ROOT, 'docs', 'PEDIATRIC_RECORD_REVIEW.md');
  fs.writeFileSync(p, markdown());
  console.log('wrote ' + path.relative(ROOT, p) + '  (' + R.RECORDS.length +
              ' records, ' + R.GAPS.length + ' gaps)');
} else if (arg === '--json'){
  console.log(json());
} else if (arg === '--apply'){
  console.log(applyReport());
} else {
  console.log(plain());
  console.log('\n' + applyReport());
}
