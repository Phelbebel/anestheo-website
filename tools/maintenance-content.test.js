#!/usr/bin/env node
/* maintenance-content.test.js — PHASE 4A: THE MAINTENANCE CONTENT MODEL
 *
 * Phase 4A added no clinical value. It added the SHAPE a reviewed maintenance
 * record will have, the selector that reads it, and the guarantee that the
 * selector cannot answer with the wrong dose. This suite exists to hold that
 * guarantee while the records are still missing, and to keep holding it once
 * they arrive.
 *
 * THE ONE PROPERTY EVERYTHING HERE PROTECTS
 * -----------------------------------------
 *   Asking the model for a dose it does not have must return NOTHING.
 *
 * Not the first dose in the list. Not the induction bolus relabelled. Not a
 * value derived from one. A maintenance workspace built on a model that falls
 * back is a workspace that will one day print an induction dose of propofol
 * under the word "maintenance", and no amount of UI care prevents that if the
 * data layer permits it.
 *
 * The suite is deliberately node-only. Everything asserted is a property of
 * the content model, and a browser would only add a place for the answer to
 * change on the way to the screen.
 */
const fs = require('fs');
const REPO = '/home/user/anestheo-website';

let pass = 0, fail = 0;
const fmt = d => d === undefined ? '' : (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 180);
const t = (n, ok, d) => {
  if (ok) { pass++; console.log('  ok   ' + n.padEnd(66) + ' ' + fmt(d)); }
  else    { fail++; console.log('  FAIL ' + n.padEnd(66) + ' ' + fmt(d)); }
};
const read = p => fs.readFileSync(REPO + '/' + p, 'utf8');
const code = s => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ')
                   .replace(/<!--[\s\S]*?-->/g, ' ');

global.window = global;
require(REPO + '/clinical-index.js');
const CC = window.ClinicalContent;
const IDX = read('clinical-index.js'), IDXC = code(IDX);
const ENG = read('engine.html'), ENGC = code(ENG);

console.log('\n=== PHASE 4A · MAINTENANCE CONTENT MODEL ====================\n');

/* ── 1. THE PUBLISHING GATE IS UNCHANGED ─────────────────────────────────
   Provenance is the safety gate this whole file is built on. Phase 4A must
   not have widened it by a single record. */
console.log('1. THE PUBLISHING GATE');

/* ── SEVOFLURANE WENT THROUGH THE GATE, IT DID NOT GO ROUND IT ───────────
   WAS: sevoflurane is proposed-unverified, carries no dose, is not
   publishable, is returned by no group render and is absent from search. It
   was the file's worked example of an unpublished record, and every one of
   those assertions was true because nobody had reviewed it.

   The volatile package reviewed it, along with desflurane and isoflurane, so
   the example inverts. What must not change is the GATE, and the way to show
   that is to assert the same things in the same order about a record that now
   satisfies it: full provenance, every dose individually publishable, present
   in its group, findable by name and by trade name.

   The unpublished worked example does not disappear. Nitrous oxide takes it
   over below: it was deliberately NOT given a record in this pass, so the
   Maintenance page prints a coverage state where its concentration would be. */
const sevo = CC.byId('drug.sevoflurane');
t('sevoflurane is still in the dataset', !!sevo, sevo && sevo.id);
t('...reviewed, by the clinical owner', sevo.provenance.state === 'reviewed' &&
  sevo.provenance.reviewer === 'clinical_owner' && sevo.provenance.sourceAccessed === true,
  sevo.provenance.state);
t('...and every dose it carries is individually publishable',
  sevo.doses.length > 0 && sevo.doses.every(x => CC.isDosePublishable(sevo, x)),
  sevo.doses.map(x => x.label));
t('...and it is publishable', CC.isPublishable(sevo) === true);
/* THE GATE, EXERCISED RATHER THAN INSPECTED: the render path returns it now. */
t('...so its own group returns it',
  CC.visibleDrugsInGroup('volatile', 75).some(r => r.id === 'drug.sevoflurane'));
t('...and searching for it by name finds it',
  CC.search('sevoflurane', { limit: 50 }).some(h => h.item.id === 'drug.sevoflurane'));
t('...as does searching its trade name', CC.search('sevorane', { limit: 50 })
  .some(h => h.item.id === 'drug.sevoflurane'));
/* NITROUS OXIDE IS THE UNPUBLISHED CASE NOW, and it is unpublished by being
   absent rather than by being present and gated, which is the stronger form:
   there is no record for a renderer to reach for. */
/* WAS: nitrous oxide has no canonical record, so no number can be published
   for it. That was the correct guard while the agent was unreviewed, and it is
   intentionally superseded: the record exists now, so the guard becomes the
   positive one. A number may be published BECAUSE it is cited, which is a
   stronger statement than the absence it replaces. */
t('nitrous oxide has a canonical record, and it is reviewed',
  !!CC.byId('drug.nitrous-oxide') &&
  CC.byId('drug.nitrous-oxide').provenance.state === 'reviewed' &&
  CC.isPublishable(CC.byId('drug.nitrous-oxide')),
  (CC.byId('drug.nitrous-oxide') || {}).id);
t('...and every number it publishes is cited',
  CC.byId('drug.nitrous-oxide').doses.every(x =>
    x.evidence && x.evidence.state === 'reviewed' &&
    x.evidence.authority && x.evidence.documentId && x.evidence.section),
  CC.byId('drug.nitrous-oxide').doses.map(x => x.label + ' <- ' + x.evidence.authority));

const unpub = CC.DRUGS.filter(d => !CC.isPublishable(d));
t('every unpublishable record is invisible to every group render',
  unpub.length > 0 && CC.GROUPS.every(g =>
    CC.visibleDrugsInGroup(g.id, 75).every(r => !unpub.some(u => u.id === r.id))),
  { unpublishable: unpub.length, ids: unpub.map(d => d.id) });
t('...and the gate still admits exactly two provenance states',
  /st === 'existing-unchanged' \|\| st === 'reviewed'/.test(IDXC.replace(/\s+/g, ' ')) ||
  /existing-unchanged[\s\S]{0,40}reviewed/.test(IDXC),
  'isPublishable() accepts only existing-unchanged and reviewed');

/* ── 2. THE PHASE SELECTOR CANNOT FALL BACK ──────────────────────────────
   The reason Phase 4A exists. */
console.log('\n2. NO FALLBACK — THE POINT OF THE WHOLE PHASE');

t('the model declares a phase vocabulary', !!CC.PHASES && !!CC.PHASES.MAINTENANCE,
  CC.PHASES);
t('...and a selector that reads it',
  typeof CC.dosesForPhase === 'function' && typeof CC.visibleInGroupForPhase === 'function');

/* NOTHING declares a phase today. That is the honest state, and it is
   asserted rather than assumed — the moment a reviewed record arrives this
   number changes and the assertion below says so. */
/* TIER 1 CHANGED THIS. Eleven reviewed records declare a phase now, so the
   assertion is no longer "none does" — it is that every phase declared comes
   from the vocabulary, and that MAINTENANCE and REDOSE are still empty,
   which is the guarantee Phase 4A actually exists to hold. */
const phased = CC.DRUGS.filter(d => (d.doses || []).some(x => x.phase));
const PHASE_VALUES = Object.values(CC.PHASES);
t('every declared phase comes from the vocabulary, none invented',
  CC.DRUGS.every(d => (d.doses||[]).every(x => !x.phase || PHASE_VALUES.indexOf(x.phase) >= 0)),
  phased.map(d => d.id));
/* WAS: induction,intubation,rsi. 'premedication' joined the vocabulary with
   glycopyrrolate's preanesthetic record — 0.004 mg/kg IM, 30-60 minutes before
   induction — which is deliberately NOT the intraoperative antivagal record
   the board asks for. The phase exists precisely so the two cannot be
   confused. */
/* WAS: induction,intubation,premedication,rsi, and the guarantee underneath
   it was that MAINTENANCE was still empty. The volatile package fills it:
   sevoflurane, desflurane and isoflurane carry reviewed maintenance
   concentrations, which is the whole point of the Maintenance workspace
   having content at all. 'maintenance' joins the declared set. */
/* 'spontaneous-respiration' joins the set with the reviewed adult fentanyl
   dose. It is the narrowest phase in the model and exists so a controlled-
   airway plan cannot be answered with a spontaneously-breathing regimen. */
/* 'peri-induction' joins the set with morphine's studied-at-induction dose
   and dexmedetomidine's procedural-sedation loading infusion. It exists to
   keep an ADJUNCT given around induction distinct from a drug given TO
   induce: filing either under 'induction' would have the board state
   something neither source says. It is a vocabulary entry, not a drug rule —
   any record may declare it and any row may ask for it. */
t('...and induction-scope phases are all this migration declared',
  [...new Set(CC.DRUGS.flatMap(d => (d.doses||[]).map(x => x.phase).filter(Boolean)))].sort()
    .join(',') === 'induction,intubation,maintenance,peri-induction,premedication,rsi,spontaneous-respiration',
  [...new Set(CC.DRUGS.flatMap(d => (d.doses||[]).map(x => x.phase).filter(Boolean)))].sort());
/* WAS: every group returns nothing for maintenance. Exactly one group returns
   something now, and it is the volatile group, which is the only place a
   maintenance concentration belongs. Every other group is still empty for
   that phase, and that is asserted rather than left implied. */
t('...so only the volatile group answers the maintenance phase',
  CC.visibleInGroupForPhase('volatile', 75, CC.PHASES.MAINTENANCE).length > 0 &&
  CC.GROUPS.filter(g => g.id !== 'volatile')
    .every(g => CC.visibleInGroupForPhase(g.id, 75, CC.PHASES.MAINTENANCE).length === 0),
  CC.GROUPS.filter(g => CC.visibleInGroupForPhase(g.id, 75, CC.PHASES.MAINTENANCE).length)
    .map(g => g.id));
t('...and the maintenance records are volatile agents and nothing else',
  CC.DRUGS.filter(d => (d.doses||[]).some(x => x.phase === 'maintenance'))
    .map(d => d.id).sort().join(',') ===
  'drug.desflurane,drug.isoflurane,drug.nitrous-oxide,drug.sevoflurane',
  CC.DRUGS.filter(d => (d.doses||[]).some(x => x.phase === 'maintenance')).map(d => d.id));
/* WAS: zero everywhere. The volatile group is no longer zero; every other
   group still is, and the report still answers with a number rather than
   "unknown", which is what this assertion was protecting. */
t('...and the coverage report answers with a number for every group',
  Object.keys(CC.phaseCoverage(CC.PHASES.MAINTENANCE)).every(k =>
    typeof CC.phaseCoverage(CC.PHASES.MAINTENANCE)[k].withPhase === 'number') &&
  Object.keys(CC.phaseCoverage(CC.PHASES.MAINTENANCE))
    .filter(k => k !== 'volatile')
    .every(k => CC.phaseCoverage(CC.PHASES.MAINTENANCE)[k].withPhase === 0),
  CC.phaseCoverage(CC.PHASES.MAINTENANCE));

/* THE TWO SPECIFIC HAZARDS THE BRIEF NAMES. */
const propofol = CC.byId('drug.propofol');
/* WAS: exactly two. The elderly/debilitated/ASA III-IV record makes three,
   and the assertion that matters is unchanged — every one of them is an
   induction record in mg/kg, and none is a maintenance rate. */
t('propofol carries induction records and NOTHING for maintenance',
  propofol.doses.length === 3 &&
  propofol.doses.every(d => d.phase === 'induction' && d.unit === 'mg/kg'),
  propofol.doses.map(d => d.phase + ' ' + d.unit));
t('...so asking for its maintenance dose returns NOTHING, not the bolus',
  CC.dosesForPhase(propofol, CC.PHASES.MAINTENANCE).length === 0);
t('...and no group render can present that bolus as an infusion',
  CC.visibleInGroupForPhase('induction', 75, CC.PHASES.MAINTENANCE).length === 0);

const roc = CC.byId('drug.rocuronium');
t('rocuronium carries intubation and RSI records, and nothing beyond them',
  roc.doses.length === 3 &&
  roc.doses.every(d => d.phase === 'intubation' || d.phase === 'rsi'),
  roc.doses.map(d => d.phase));
t('...so asking for a re-dose returns NOTHING',
  CC.dosesForPhase(roc, CC.PHASES.REDOSE).length === 0 &&
  CC.dosesForPhase(roc, CC.PHASES.MAINTENANCE).length === 0);
t('...and no blocker in the model carries a maintenance or re-dose entry',
  CC.DRUGS.filter(d => d.pclass === 'nmb')
    .every(d => (d.doses || []).every(x =>
      x.phase !== CC.PHASES.MAINTENANCE && x.phase !== CC.PHASES.REDOSE)),
  CC.DRUGS.filter(d => d.pclass === 'nmb').map(d => d.id + ':' + d.doses.map(x => x.phase)));
/* NO INFERENCE ANYWHERE. An interval is a clinical fact; the field is a wire. */
/* The check is for an interval VALUE, so it looks for a NON-EMPTY string
   literal. `interval:''` is a field being explicitly emptied — rowFor passes
   one through and withheldRowFor blanks one out — and neither states a
   clinical fact. Written this way the guard needs no per-call-site exemption
   and still fails on the thing it exists to catch, `interval:'20-30 min'`. */
t('no record carries a dosing interval, and none is derived',
  CC.DRUGS.every(d => (d.doses || []).every(x => x.interval == null)) &&
  !/interval\s*[:=]\s*['"`][^'"`]/.test(IDXC),
  'interval is passed through or blanked, never authored');

/* ── 3. A RATE IS STILL A RATE ───────────────────────────────────────────
   renderDose() refuses to convert mcg/kg/min into an amount. Maintenance is
   where that refusal matters most, so it is asserted here too. */
console.log('\n3. A RATE IS A RATE');

const rateDrugs = CC.DRUGS.filter(CC.isPublishable)
  .filter(d => d.doses[0] && /\/(min|h|hr)$/.test(d.doses[0].unit || ''));
t('the model holds rate-dosed drugs', rateDrugs.length >= 7, rateDrugs.length);
rateDrugs.forEach(d => {
  const row = CC.visibleDrugsInGroup(d.group, 75).find(r => r.id === d.id);
  const rendered = CC.renderDose(d.doses[0], 75);
  t('  ' + d.name.padEnd(24) + ' stays per-kg at 75 kg',
    rendered.unit === d.doses[0].unit && row.unit === d.doses[0].unit &&
    row.doseNum === '' && row.doseRule === '',
    rendered.val + ' ' + rendered.unit);
});
t('...and the same at a paediatric weight, and with no weight at all',
  rateDrugs.every(d => CC.renderDose(d.doses[0], 16).unit === d.doses[0].unit &&
                       CC.renderDose(d.doses[0], null).unit === d.doses[0].unit));

/* ── 4. REMIFENTANIL IS UNTOUCHED ────────────────────────────────────────
   It is the one genuine maintenance infusion the model already holds, and
   Phase 4A was explicitly forbidden to change it. */
console.log('\n4. THE ONE RECORD THAT ALREADY QUALIFIES');

const remi = CC.byId('drug.remifentanil');
t('remifentanil is a publishable infusion', CC.isPublishable(remi));
/* TIER 1 ADDED TWO RECORDS BESIDE IT AND CHANGED NOT ONE FIGURE OF IT. The
   legacy infusion keeps its value, its unit and its label; it gained a
   populationClass, to keep it away from children, and an evidence block that
   says existing-unchanged, which is the opposite of certifying it. */
t('...at exactly 0.05-0.2 mcg/kg/min, unchanged',
  remi.doses[0].low === 0.05 && remi.doses[0].high === 0.2 &&
  remi.doses[0].unit === 'mcg/kg/min' && remi.doses[0].label === 'Infusion',
  remi.doses[0]);
/* NOT EVEN CLASSIFIED. An earlier cut gave this record populationClass 'A'
   and a dose-level evidence block reading existing-unchanged. Both were
   removed: the class is an evidence claim and nothing has reviewed this
   value, so it carries neither, and the legacy compatibility rule keeps it
   away from children without asserting anything about it. */
t('...still uncertified, unclassified, and declaring no phase',
  remi.doses[0].evidence === undefined &&
  remi.doses[0].populationClass === undefined &&
  remi.doses[0].phase === undefined);
t('...it is not duplicated anywhere in the dataset',
  CC.DRUGS.filter(d => /remifentanil/i.test(d.name)).length === 1);
t('...and it still renders as the same rate it always did',
  JSON.stringify(CC.visibleDrugsInGroup('analgesia', 75).find(r => r.id === 'drug.remifentanil'))
    .indexOf('"val":"0.05–0.2","unit":"mcg/kg/min"') > 0);

const dex = CC.byId('drug.dexmedetomidine');
t('dexmedetomidine keeps its own indication — sedation, not maintenance',
  dex.doses[0].label === 'Sedation' &&
  dex.indications.join(',') === 'sedation,procedural sedation,awake fibreoptic',
  { label: dex.doses[0].label, indications: dex.indications });

/* ── 5. VASOPRESSORS ARE NOT MAINTENANCE ─────────────────────────────────
   Five rate-dosed drugs sit in vaso-inf. Using them to make a Maintenance
   domain look fuller is the easiest available dishonesty, so the grouping is
   asserted rather than trusted. */
console.log('\n5. VASOPRESSORS STAY WHERE THEY ARE');

const VASO = ['drug.noradrenaline', 'drug.adrenaline', 'drug.phenylephrine-inf',
              'drug.dobutamine', 'drug.vasopressin'];
t('every vasopressor infusion is still in a vasopressor group',
  VASO.every(id => /^vaso-/.test(CC.byId(id).group)),
  VASO.map(id => id + ':' + CC.byId(id).group));
t('...and none of them declares a maintenance phase',
  VASO.every(id => CC.dosesForPhase(CC.byId(id), CC.PHASES.MAINTENANCE).length === 0));

/* ── 6. MAC IS AN AGE FACTOR, NOT AN AGENT MAC ───────────────────────────*/
console.log('\n6. MAC');

/* WAS: the model holds no agent MAC value. It holds three now, one per
   reviewed volatile agent, and each is the SOURCE'S OWN TABLE carried
   verbatim rather than a single number: MAC falls with age, and reducing the
   label's rows to one figure, or interpolating one for the patient on screen,
   would be this model inventing a value its sources do not contain.

   So the assertion is no longer "there is no MAC". It is that every MAC in
   the model is a reviewed, cited, non-computed string, and that none of them
   is expressed as a MAC MULTIPLE, which is the thing the age factor below
   is and these are not. */
const MACD = [];
CC.DRUGS.forEach(d => (d.doses||[]).forEach(x => {
  if (/\bMAC\b/.test(x.label || '')) MACD.push({ id:d.id, x:x });
}));
t('every agent MAC in the model is reviewed, cited and not computed',
  MACD.length === 4 &&
  MACD.every(m => m.x.evidence && m.x.evidence.state === 'reviewed' &&
                  m.x.evidence.authority && m.x.evidence.documentId && m.x.evidence.section) &&
  MACD.every(m => typeof m.x.display === 'string' && m.x.display.length > 0) &&
  MACD.every(m => m.x.low == null && m.x.high == null && m.x.value == null),
  MACD.map(m => m.id + ': ' + m.x.display));
/* WAS: every MAC must carry age context. That was right while all three MACs
   were halogenated agents whose labels print an age TABLE, and the risk being
   guarded was reducing a table to a single number. Nitrous oxide's source
   states one figure and no table, so demanding age context of it would force
   an age banding no source provides, which is the opposite of the intent.

   So the requirement is split rather than relaxed. Where the source gives a
   table the display must still carry its age context; where it gives a single
   figure the display must still be verbatim, uncomputed, and carry a note
   explaining what the single figure means. Neither agent can quietly become
   the other. */
const MAC_TABLE = ['drug.sevoflurane','drug.desflurane','drug.isoflurane'];
t('...and every tabulated MAC carries its source age context',
  MACD.filter(m => MAC_TABLE.indexOf(m.id) >= 0)
      .every(m => /age|y\b/i.test(m.x.display)),
  MACD.filter(m => MAC_TABLE.indexOf(m.id) >= 0).map(m => m.x.display));
t('...and the single-figure MAC says why it is a single figure',
  MACD.filter(m => MAC_TABLE.indexOf(m.id) < 0).length === 1 &&
  MACD.filter(m => MAC_TABLE.indexOf(m.id) < 0)
      .every(m => m.id === 'drug.nitrous-oxide' &&
                  /sole an(a)?esthetic|1 MAC/i.test(m.x.note || '') &&
                  /no age adjustment|not.*interpolat|no.*interpolation/i.test(m.x.note || '')),
  MACD.filter(m => MAC_TABLE.indexOf(m.id) < 0).map(m => m.id + ': ' + m.x.display));
t('...and no MAC anywhere is connected to the patient age factor',
  MACD.every(m => !/derived|patientContext|ageFactor/i.test(JSON.stringify(m.x))),
  'agent MAC is never multiplied by patientContext.derived.mac');
t('...and no dose expresses a MAC multiple',
  !CC.DRUGS.some(d => (d.doses||[]).some(x =>
    /\d\s*(x|times|multiple)\s*MAC/i.test(JSON.stringify(x)))),
  'MAC multiples belong to the age factor, not to an agent record');
t('...only a calculator descriptor, whose summary says what it is',
  (CC.ITEMS.find(i => i.id === 'calc.mac') || {}).summary === 'Relative to a 40-year-old',
  (CC.ITEMS.find(i => i.id === 'calc.mac') || {}).summary);
/* The age factor is computed in compute() and published as derived.mac. It
   must not be multiplied by anything, because there is nothing to multiply. */
t('the age factor is the standard age adjustment and nothing more',
  /macAge\s*=\s*Math\.pow\(10,\s*-0\.00269\s*\*\s*\(\(age\|\|40\)\s*-\s*40\)\)/.test(
    ENGC.replace(/\s+/g, ' ').replace(/ /g, '')) ||
  /Math\.pow\(10,-0\.00269/.test(ENGC.replace(/\s+/g, '')),
  'single age-adjustment expression');
t('...and nothing multiplies it by an agent MAC',
  !/mac(Age)?\s*\*\s*(1\.[0-9]|2|6|sevo|des|iso)/i.test(ENGC),
  'no agent MAC multiplication');

/* ── 7. TCI DOES NOT EXIST, AND MUST NOT APPEAR TO ───────────────────────*/
console.log('\n7. TCI IS NOT IMPLEMENTED');

t('the canonical model exposes no TCI API',
  !Object.keys(CC).some(k => /tci|schnider|marsh|minto|eleveld|effectsite/i.test(k)),
  Object.keys(CC).join(' '));
t('...and holds no TCI model, target or constant',
  !/\b(ke0|schnider|marsh|minto|eleveld|paedfusor|kataria|effect.site|plasma target)\b/i
    .test(JSON.stringify({ d: CC.DRUGS, i: CC.ITEMS })));
/* NO COMPUTATION ANYWHERE IN THE PRODUCT. Descriptive text is category B and
   is audited separately; an implemented model would be category C. */
t('no compartment model is implemented anywhere in engine.html',
  !/\b(ke0|k10|k12|k21|k13|k31)\b/.test(ENGC) &&
  !/function\s+\w*(schnider|marsh|minto|eleveld)\w*\s*\(/i.test(ENGC),
  'no pharmacokinetic computation');

/* ── 8. LEGACY INLINE CONTENT IS NOT CANONICAL ───────────────────────────
   SED[] and tivaRows ship today and carry real clinical claims. Phase 4A does
   not delete them and does not promote them. What it asserts is that nothing
   treats them as canonical: they are not in ClinicalContent, they are not
   searchable, and they carry no provenance. */
console.log('\n8. LEGACY INLINE CONTENT');

t('SED[] exists in engine.html and is inline, not canonical',
  /var\s+SED\s*=\s*\[/.test(ENGC) && !/var\s+SED\s*=/.test(IDXC),
  'declared in engine.html only');
t('tivaRows exists in engine.html and is inline, not canonical',
  /var\s+tivaRows\s*=/.test(ENGC) && !/tivaRows/.test(IDXC));
t('...neither is reachable through ClinicalContent',
  typeof CC.SED === 'undefined' && typeof CC.tivaRows === 'undefined' &&
  !Object.keys(CC).some(k => /^(SED|tiva)/i.test(k)));
t('...neither is returned by the canonical search',
  ['schnider', 'marsh', 'minto', 'target controlled', 'effect site']
    .every(q => CC.search(q, { limit: 30 }).length === 0),
  ['schnider', 'marsh', 'minto'].map(q => q + ':' + CC.search(q, { limit: 30 }).length));
t('...and no canonical record carries their values',
  !CC.DRUGS.some(d => /mcg\/mL|ng\/mL/.test(JSON.stringify(d.doses || []))),
  'no Ce target is in the dataset');
/* THE CONFLICT THAT MATTERS. tivaRows prints a propofol manual infusion rate
   the canonical model does not hold. It is legacy reference content and stays
   until reviewed — but nothing may read it as data. */
/* WAS: this asserted that tivaRows still printed a "Manual infusion"
   10 -> 8 -> 6 mg/kg/h and that no canonical propofol record matched it —
   documenting a dose on a clinician-facing screen that the model had never
   reviewed. The figure is gone, and so are the two effect-site targets
   beside it. The claim becomes its absence, plus the part that always
   mattered: no propofol infusion record exists to print, so nothing may
   print one. */
t('no uncited propofol infusion rate is left in the TIVA module',
  !/Manual infusion/.test(ENG) && !/10 \u2192 8 \u2192 6/.test(ENG) &&
  CC.byId('drug.propofol').doses.every(x => !/\/h$/.test(x.unit)),
  'no manual infusion rate, and no canonical record to render one');

/* ── 9. THE REFACTOR CHANGED NO RENDER INPUT ─────────────────────────────
   visibleDrugsInGroup() had its body extracted into rowFor(). Every field it
   produced before, it must still produce, at every weight. */
console.log('\n9. THE REFACTOR IS ADDITIVE');

/* THE BASELINE IS IN THE REPOSITORY, not in a scratch directory. It is the
   exact output of visibleDrugsInGroup() for every group at five weights —
   null, 3.4, 16, 75 and 120 kg — captured immediately BEFORE the Phase 4A
   refactor. A guarantee that lives in /tmp is not a guarantee. */
const SNAP = REPO + '/tools/render-input-baseline.json';
if (fs.existsSync(SNAP)) {
  const before = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
  const stats = before.__stats || {};
  let rows = 0;
  const changed = [], missing = [], appeared = [];
  Object.keys(before).forEach(k => {
    if (k === '__stats') return;
    const [gid, wtRaw] = k.split('@');
    const wt = wtRaw === 'null' ? null : parseFloat(wtRaw);
    const now = JSON.parse(JSON.stringify(CC.visibleDrugsInGroup(gid, wt)));
    /* ── KEYED BY ID, NOT BY POSITION ──────────────────────────────────
       This compared row[i] to row[i]. Adding one drug to a group shifts every
       row after it, so a single addition reported the whole group as changed
       and the guard bailed on the row count before comparing a field — 80 of
       125 rows were being checked and nobody could see which. A drug is
       compared to itself or to nothing. */
    const wasById = new Map(before[k].map(r => [r.id, r]));
    const nowById = new Map(now.map(r => [r.id, r]));
    wasById.forEach((ra, id) => {
      if (!nowById.has(id)) { missing.push(k + ': ' + id); return; }
      rows++;
      const rb = nowById.get(id);
      new Set([...Object.keys(ra), ...Object.keys(rb)]).forEach(f => {
        if (JSON.stringify(ra[f]) !== JSON.stringify(rb[f]))
          changed.push(k + ' ' + id + '.' + f);
      });
    });
    nowById.forEach((_, id) => { if (!wasById.has(id)) appeared.push(k + ': ' + id); });
  });
  /* ── REGENERATED ONCE, FOR THE REVIEWED COMPLETENESS PACKAGE ─────────
     The previous capture held 125 rows across 60 group/weight buckets; it now
     holds 165. The whole of that difference is eight drugs entering three
     groups at five weights each — 8 x 5 = 40 — and they are exactly the eight
     the approved evidence package created:

       induction   etomidate, thiopental, atropine, glycopyrrolate
       nmb         atracurium, mivacurium
       analgesia   lidocaine-iv, alfentanil

     NOTHING ELSE MOVED. Zero rows were removed, and all 125 that existed
     before are byte-identical — every field of midazolam, fentanyl, morphine,
     remifentanil, ketamine, rocuronium, propofol, suxamethonium and
     dexmedetomidine included.

     That last point is the one worth keeping. Propofol gained an elderly
     induction record and suxamethonium gained a rapid-sequence record, and
     neither group row changed by a character: the new records ANSWER
     QUESTIONS THE OLD ONES DID NOT rather than replacing what the board
     already printed. Had either overwritten its drug's default rendering,
     this guard would have said so here.

     ── AND REGENERATED A SECOND TIME, FOR THE PRECISION FIX ─────────────
     fmtNum() stopped rounding amounts below 10 to a whole number, and this
     guard is what mapped the blast radius. TWELVE FIELDS moved, out of 165
     rows across 60 buckets. NO row was added and none removed; every change
     is the same value printed more precisely, and not one canonical dose was
     edited to produce it.

       induction@3.4  propofol         "7–9"     -> "6.8–8.5"
       induction@3.4  ketamine         "3–15"    -> "3.4–15"
       induction@16   etomidate        "3–10"    -> "3.2–9.6"
       nmb@3.4        atracurium       "1–2"     -> "1.4–1.7"
       nmb@16         rocuronium       "10"      -> "9.6"
       nmb@16         atracurium       "6–8"     -> "6.4–8"
       nmb@16         mivacurium       "2"       -> "2.4"
       analgesia@3.4  fentanyl         "3–10"    -> "3.4–10"
       analgesia@3.4  lidocaine-iv     "5"       -> "5.1"
       reversal@3.4   sugammadex       "7–14"    -> "6.8–14"
       local@3.4      bupivacaine      "7 / 10"  -> "6.8 / 10"
       local@3.4      levobupivacaine  "7"       -> "6.8"

     ELEVEN OF THE TWELVE ARE NOT REACHABLE BY A PATIENT, and it matters that
     the reason is structural rather than lucky. This baseline calls
     visibleDrugsInGroup() with NO population, deliberately, because it is a
     RENDERER-input baseline — it exercises the formatter across inputs rather
     than asking who would be shown them. So it renders adult-only records at
     3.4 kg and 16 kg, which the eligibility gate never does. Propofol,
     ketamine, fentanyl, sugammadex, bupivacaine and levobupivacaine at 3.4 kg,
     and etomidate, atracurium and mivacurium at their weights, are all adult
     records at a child's weight: no patient is ever shown any of them.

     THE TWELFTH IS REAL AND IS THE POINT. rocuronium at 16 kg is the
     paediatric intubation record, and a three-year-old genuinely reaches it:
     0.6 x 16 = 9.6 mg, which was printed as "10 mg". That is the same defect
     glycopyrrolate exposed, one order of magnitude milder, in a record that
     shipped long before this branch — and it is corrected here rather than
     preserved, because preserving it would be preserving a rounding error
     instead of the calculation.

     ── AND A THIRD TIME, FOR THE VOLATILE PACKAGE ───────────────────────
     Three agents entered the volatile group, which had been empty: sevoflurane
     reviewed up from proposed-unverified, desflurane and isoflurane created.
     FIFTEEN ROWS APPEARED, three drugs at five weights, and that is the whole
     difference:

       165 rows -> 180,  37 drugs -> 39,  33 publishable -> 36

     Zero rows were removed and NOT ONE FIELD of an existing row changed by a
     character, which is the guarantee that matters: adding a volatile agent
     did not move a single figure the board or the reference already printed.

     The five weight buckets all hold the same three rows, because a volatile
     concentration is not weight scaled. If a future edit ever made one of
     them differ between 3.4 kg and 120 kg, this guard would say so.

     RE-FROZEN A SECOND TIME, for enforced maximums. Every changed field belongs
     to midazolam, etomidate, lidocaine, bupivacaine, levobupivacaine or
     ropivacaine: the ceiling is printed after the rule, and the amount stops
     at it at 75 or 120 kg. tools/dose-limits.test.js holds the figures.

     From here it is a frozen guard again, and an exact one. */
  t('every baselined row still renders identically, field for field',
    changed.length === 0, changed.slice(0, 6));
  t('...no baselined drug has disappeared from its group', missing.length === 0,
    missing.slice(0, 6));
  t('...and nothing has appeared that the baseline does not know about',
    appeared.length === 0, appeared.slice(0, 6));
  t('...over every row the baseline holds', rows === stats.totalRows,
    { compared: rows, baseline: stats.totalRows });

  /* ── THE INVARIANTS THE ROW COUNT USED TO STAND IN FOR ───────────────
     "125 rows" was a proxy for several separate facts. They are asserted as
     themselves now, so a change to one names itself instead of moving a
     number nobody can read. */
  t('the canonical drug count is what the baseline was captured against',
    CC.DRUGS.length === stats.drugCount, { now: CC.DRUGS.length, baseline: stats.drugCount });
  t('...and so is the publishable count',
    CC.DRUGS.filter(CC.isPublishable).length === stats.publishableDrugCount,
    { now: CC.DRUGS.filter(CC.isPublishable).length, baseline: stats.publishableDrugCount });
  const CAT = require(REPO + '/induction-catalog.js');
  t('the default board is five rows', CAT.rows.length === stats.catalogRows);
  t('...with the member counts the catalog declares',
    JSON.stringify(CAT.rows.map(r => r.members.length)) ===
    JSON.stringify(stats.catalogMembersPerRow), CAT.rows.map(r => r.members.length));
  t('...and every one of the nineteen resolves to a canonical record',
    CAT.rows.reduce((n, r) => n + r.members.filter(m => m.canonicalId).length, 0) === 19 &&
    CAT.rows.every(r => r.members.every(m => m.canonicalId && CC.byId(m.canonicalId))),
    CAT.rows.reduce((n, r) => n + r.members.filter(m => m.canonicalId).length, 0));
} else {
  t('render-input snapshot present for comparison', false,
    'missing ' + SNAP);
}

/* ── 10. NO BACKEND, AUTH OR SQL SURFACE ─────────────────────────────────*/
console.log('\n10. NO BACKEND SURFACE');

t('clinical-index.js touches no backend, auth or storage',
  !/supabase|createClient|\.rpc\(|\.from\(|localStorage|sessionStorage|fetch\(/i.test(IDXC),
  'pure data module');
t('...and declares no network or credential constant',
  !/https?:\/\/|service_role|anon_key|apikey/i.test(IDXC));

/* ── 11. POPULATION ELIGIBILITY ──────────────────────────────────────────
   THE MACHINERY IS BUILT BEFORE IT HOLDS ANYTHING, AND THIS PROVES IT INERT.
   No record carries populationClass, ageBand or evidence yet, so every
   assertion below either exercises the rules against synthetic doses or
   asserts that the live dataset is unaffected. When the reviewed records
   land, the same assertions start biting on real data without being rewritten.

   The property that matters: A PATIENT THE EVIDENCE DOES NOT COVER GETS NO
   NUMBER. Not a scaled one, not a caveated one, not the nearest band.      */
console.log('\n11. POPULATION ELIGIBILITY');

const yrs = v => ({ value:v, unit:'years' });
const mos = v => ({ value:v, unit:'months' });
const dys = v => ({ value:v, unit:'days' });
const P   = (peds, age, asa) => ({ pediatric:peds, adult:!peds, age:age, asa:asa||null });
const ADULT = P(false, yrs(40));
const CHILD = P(true,  yrs(4));
const BABY  = P(true,  mos(3));
const NOAGE = null;
const el = (dose, pop) => CC.doseEligibility(dose, pop).eligible;
const why = (dose, pop) => CC.doseEligibility(dose, pop).reason;

t('the five evidence classes are declared',
  Object.values(CC.POPCLASS).sort().join('') === 'ABCDE', CC.POPCLASS);

/* A — adult-specific */
const dA = { populationClass:'A' };
t('A: adult eligible',            el(dA, ADULT));
t('A: paediatric WITHHELD',      !el(dA, CHILD) && why(dA, CHILD) === CC.WITHHELD.PAEDIATRIC);
t('A: infant WITHHELD',          !el(dA, BABY));

/* B — paediatric-specific */
const dB = { populationClass:'B' };
t('B: paediatric eligible',       el(dB, CHILD));
t('B: adult WITHHELD',           !el(dB, ADULT) && why(dB, ADULT) === CC.WITHHELD.ADULT);

/* D — one reviewed rule, both populations, ONE record */
const dD = { populationClass:'D' };
t('D: adult eligible',            el(dD, ADULT));
t('D: paediatric eligible',       el(dD, CHILD));
t('D: neonate eligible',          el(dD, BABY));

/* E — never */
const dE = { populationClass:'E' };
t('E: never eligible for anyone', !el(dE, ADULT) && !el(dE, CHILD) && !el(dE, NOAGE));
t('E: never publishable either',
  CC.isDosePublishable(CC.byId('drug.propofol'), { populationClass:'E' }) === false);

t('an unrecognised class is WITHHELD, not admitted',
  !el({ populationClass:'Z' }, ADULT) && !el({ populationClass:'Z' }, CHILD) &&
  !el({ populationClass:'Z' }, NOAGE));
t('with no patient known, classed doses still render',
  el(dA, NOAGE) && el(dB, NOAGE));

/* ── THE STRUCTURED AGE BAND ────────────────────────────────────────────
   The band says what the label said. No conversion constant decides an edge. */
console.log('\n11b. AGE BOUNDARY SEMANTICS');

t('no approximate age constant is written into the model',
  !/365\.25|30\.4375|\*\s*365\b/.test(IDXC), 'no x365.25 anywhere in clinical-index.js');

/* "3 through 16 years" — both bounds inclusive */
const band3to16 = { populationClass:'C',
  ageBand:{ min:{ value:3, unit:'years', inclusive:true },
            max:{ value:16, unit:'years', inclusive:true } } };
t('3 through 16: on the 3rd birthday ELIGIBLE',   el(band3to16, P(true, yrs(3))));
t('3 through 16: the year before WITHHELD',      !el(band3to16, P(true, yrs(2))));
t('3 through 16: 35 months WITHHELD (one month short)',
  !el(band3to16, P(true, mos(35))));
t('3 through 16: 36 months ELIGIBLE (exactly 3 years)',
  el(band3to16, P(true, mos(36))));
t('3 through 16: 16 years ELIGIBLE (inclusive upper)', el(band3to16, P(true, yrs(16))));
t('3 through 16: the day before the 17th birthday ELIGIBLE',
  el(band3to16, P(true, mos(16*12+11))));
t('3 through 16: 17 years WITHHELD',             !el(band3to16, P(true, yrs(17))));
t('3 through 16: reports the age reason, not a population reason',
  why(band3to16, P(true, yrs(2))) === CC.WITHHELD.AGE);
t('3 through 16: NO NEAREST-BAND FALLBACK for an infant', !el(band3to16, P(true, mos(3))));
t('3 through 16: an adult is WITHHELD as adult, not as age',
  !el(band3to16, ADULT) && why(band3to16, ADULT) === CC.WITHHELD.ADULT);

/* "1 month to <2 years" — inclusive lower, EXCLUSIVE upper */
const band1mTo2y = { populationClass:'C',
  ageBand:{ min:{ value:1, unit:'months', inclusive:true },
            max:{ value:2, unit:'years',  inclusive:false } } };
t('<2y: 1 month exactly ELIGIBLE (inclusive lower)', el(band1mTo2y, P(true, mos(1))));
t('<2y: 23 months ELIGIBLE (the month before the 2nd birthday)',
  el(band1mTo2y, P(true, mos(23))));
t('<2y: 24 months WITHHELD (ON the 2nd birthday, exclusive)',
  !el(band1mTo2y, P(true, mos(24))));
t('<2y: 2 years WITHHELD',                       !el(band1mTo2y, P(true, yrs(2))));
t('<2y: a 10-day-old WITHHELD (below 1 month, decided across families)',
  !el(band1mTo2y, P(true, dys(10))));
t('<2y: a 60-day-old ELIGIBLE (unambiguously past 1 month)',
  el(band1mTo2y, P(true, dys(60))));
t('<2y: a 30-day-old is UNDECIDABLE and therefore WITHHELD',
  !el(band1mTo2y, P(true, dys(30))), 'a month is 28-31 days; we do not guess');

/* "2 years to <18 years" — exclusive upper */
const band2To18 = { populationClass:'C',
  ageBand:{ min:{ value:2, unit:'years', inclusive:true },
            max:{ value:18, unit:'years', inclusive:false } } };
t('<18y: 2 years ELIGIBLE',                       el(band2To18, P(true, yrs(2))));
t('<18y: 17 years ELIGIBLE',                      el(band2To18, P(true, yrs(17))));
t('<18y: the month before the 18th birthday ELIGIBLE',
  el(band2To18, P(true, mos(17*12+11))));
t('<18y: 18 years WITHHELD (ON the birthday, exclusive)',
  !el(band2To18, P(true, yrs(18))));

/* open bounds, and the raw comparator */
t('an open lower bound still excludes above',
  CC.inAgeBand({ max:{ value:100, unit:'days', inclusive:true } }, dys(50)) &&
  !CC.inAgeBand({ max:{ value:100, unit:'days', inclusive:true } }, dys(101)));
t('an open upper bound still excludes below',
  CC.inAgeBand({ min:{ value:100, unit:'days', inclusive:true } }, dys(5000)) &&
  !CC.inAgeBand({ min:{ value:100, unit:'days', inclusive:true } }, dys(99)));
t('years and months compare exactly',   CC.compareAge(yrs(2), mos(24)) === 0);
t('weeks and days compare exactly',     CC.compareAge({value:2,unit:'weeks'}, dys(14)) === 0);
t('an overlapping cross-family comparison is undecidable, not guessed',
  CC.compareAge(dys(30), mos(1)) === null);
t('unknown age is inside no band',
  !CC.inAgeBand(band3to16.ageBand, null) &&
  !CC.inAgeBand(band3to16.ageBand, { value:null, unit:'years' }));

/* ── THE EIGHT STATED AGE-UNIT CASES, VERBATIM ──────────────────────────
   Each is the entered age as the application would hold it — a value and a
   unit, never a date — against a band in the unit its label used.          */
console.log('\n11b-ii. THE STATED AGE-UNIT CASES');

const THROUGH16 = { min:{ value:3, unit:'years', inclusive:true },
                    max:{ value:16, unit:'years', inclusive:true } };
const UNDER2    = { max:{ value:2, unit:'years', inclusive:false } };
const MIN3Y     = { min:{ value:3, unit:'years', inclusive:true } };
const MIN24MO   = { min:{ value:24, unit:'months', inclusive:true } };
const MIN2Y     = { min:{ value:2, unit:'years', inclusive:true } };

t('1  16.9 years vs "through 16 years"  → ELIGIBLE',
  CC.inAgeBand(THROUGH16, yrs(16.9)) === true, 'completed years = 16');
t('2  17 years   vs "through 16 years"  → WITHHELD',
  CC.inAgeBand(THROUGH16, yrs(17)) === false);
t('3  23 months  vs "<2 years"          → ELIGIBLE',
  CC.inAgeBand(UNDER2, mos(23)) === true, 'completed years = 1');
t('4  24 months  vs "<2 years"          → WITHHELD',
  CC.inAgeBand(UNDER2, mos(24)) === false, 'completed years = 2, bound exclusive');
t('5  35 months  vs ">=3 years"         → WITHHELD',
  CC.inAgeBand(MIN3Y, mos(35)) === false, '2 years 11 months is not 3');
t('6  36 months  vs ">=3 years"         → ELIGIBLE',
  CC.inAgeBand(MIN3Y, mos(36)) === true);
t('7  2 years    vs ">=24 months"       → ELIGIBLE',
  CC.inAgeBand(MIN24MO, yrs(2)) === true, 'compared in the bound unit: 24 vs 24');
t('8  1.9 years  vs ">=2 years"         → WITHHELD',
  CC.inAgeBand(MIN2Y, yrs(1.9)) === false, 'completed years = 1');

/* The stated worked example, both directions. */
t('2 years 11 months entered as 35 months compares correctly against a years bound',
  CC.compareAge(mos(35), { value:3, unit:'years' }) === -1 &&
  CC.compareAge(mos(36), { value:3, unit:'years' }) === 0);
t('...and 16.9 years floors to 16 against a years bound, not to 17',
  CC.compareAge(yrs(16.9), { value:16, unit:'years' }) === 0 &&
  CC.compareAge(yrs(17),   { value:16, unit:'years' }) === 1);

/* ── ROUTE-AWARE ENUMERATION ────────────────────────────────────────────*/
console.log('\n11b-iii. ROUTE NARROWING');

t('an exact route filter is available on the selector',
  CC.visibleDosesInGroup('induction', 75, ADULT, null, 'IV').length > 0 &&
  CC.visibleDosesInGroup('induction', 75, ADULT, null, 'IM').length === 2,
  'ketamine IM and glycopyrrolate IM preanesthetic are the non-IV induction-group records');
t('...and it returns the IM record, not the IV one',
  CC.visibleDosesInGroup('induction', 75, ADULT, null, 'IM')[0].doseNum === '6.5–13');
t('...while narrowing to a route no drug has produces NO row, not a coverage row',
  CC.visibleDosesInGroup('induction', 75, ADULT, null, 'PO').length === 0);

/* ── APPLICABILITY ─────────────────────────────────────────────────────*/
console.log('\n11c. APPLICABILITY');

const asaOnly = { populationClass:'A', applicability:{ asa:['I','II'] } };
t('ASA I admitted',      el(asaOnly, P(false, yrs(40), 'I')));
t('ASA II admitted',     el(asaOnly, P(false, yrs(40), 'II')));
t('ASA III WITHHELD',   !el(asaOnly, P(false, yrs(40), 'III')));
t('ASA IV WITHHELD',    !el(asaOnly, P(false, yrs(40), 'IV')));
t('...and reports the profile reason',
  why(asaOnly, P(false, yrs(40), 'III')) === CC.WITHHELD.PROFILE);
t('AN UNEVALUATABLE CRITERION IS NOT SATISFIED — no ASA entered WITHHOLDS',
  !el(asaOnly, P(false, yrs(40), null)), 'unknown is not admitted');
/* MISSING IS NOT MISMATCHED, and the clinician can act on the difference. */
t('...and says so specifically: missing ASA gets its own reason',
  why(asaOnly, P(false, yrs(40), null)) === CC.WITHHELD.ASA);
t('...with wording that names the missing field',
  CC.COVERAGE[CC.WITHHELD.ASA] === 'ASA required to match reviewed dose');
t('...while an ASA that is present but not admitted stays generic',
  why(asaOnly, P(false, yrs(40), 'III')) === CC.WITHHELD.PROFILE);
t('...and no coverage state anywhere implies a clinical prohibition',
  Object.values(CC.COVERAGE).every(s =>
    !/contraindicat|not recommended|unavailable|unsafe|do not (use|give)/i.test(s)),
  Object.values(CC.COVERAGE));
/* ASA IS NOT MADE MANDATORY FOR EVERY CASE TO SATISFY ONE RECORD. */
t('a record that does not mention ASA is unaffected by ASA being unknown',
  el({ populationClass:'A' }, P(false, yrs(40), null)));
t('...and the patient form is not made to require ASA for this feature',
  /complete:\s*\(y != null && !!o\.sex && o\.height != null && wUse != null\)/
    .test(read('engine.html')),
  'complete() unchanged — applicability belongs to the dose selector');

const under65 = { populationClass:'A',
  applicability:{ ageBand:{ max:{ value:65, unit:'years', inclusive:false } },
                  asa:['I','II'] } };
t('under 65 + ASA II admitted',       el(under65, P(false, yrs(64), 'II')));
t('ON the 65th birthday WITHHELD',   !el(under65, P(false, yrs(65), 'II')));
t('over 65 WITHHELD even at ASA I',  !el(under65, P(false, yrs(80), 'I')));
t('under 65 but ASA IV WITHHELD',    !el(under65, P(false, yrs(40), 'IV')));
t('applicability is generic, not drug-specific',
  !/propofol|ketamine|rocuronium/i.test(
    /function meetsApplicability\(([\s\S]*?)\n}/.exec(IDX)[1]));
t('...and carries no comorbidity or recommendation logic',
  !/renal|hepatic|h[ae]modynamic|recommend/i.test(
    /function meetsApplicability\(([\s\S]*?)\n}/.exec(IDX)[1]));
t('population is evaluated before applicability',
  why({ populationClass:'A', applicability:{ asa:['I'] } }, CHILD) === CC.WITHHELD.PAEDIATRIC,
  'a child fails on population, never reaching ASA');

/* ── DOSE-LEVEL PUBLISHABILITY ──────────────────────────────────────────*/
console.log('\n12. DOSE-LEVEL PUBLISHABILITY');

const prop = CC.byId('drug.propofol');
t('a migrated dose with no evidence block still publishes',
  CC.isDosePublishable(prop, prop.doses[0]) === true);
/* WAS: sevoflurane, which was this file's unpublishable drug until it was
   reviewed. The first repair pointed the test at esmolol, and that was the
   wrong repair: it made a SAFETY RULE depend on whichever real drug happens
   to be unreviewed today. Review esmolol next month and the rule stops being
   tested, silently, with the suite still green.

   So the fixture is synthetic and local. It is never added to
   ClinicalContent.DRUGS, it models nothing clinical, and it exists only to be
   a parent that fails isPublishable(). Paired with it is a dose that is
   FULLY reviewed and FULLY cited — authority, documentId and section all
   present — because a dose that would fail on its own proves nothing about
   the parent gate. Both halves are needed for the assertion to mean what it
   says: the drug-level gate dominates a perfect dose-level citation. */
const UNPUBLISHABLE_PARENT = { id:'drug.__fixture_unpublishable',
  name:'Synthetic fixture, not a drug',
  provenance:{ state:'proposed-unverified' } };
const FULLY_CITED_DOSE = { label:'Fixture', populationClass:'A',
  evidence:{ state:'reviewed', authority:'DailyMed',
             documentId:'fixture-document-id', section:'DOSAGE AND ADMINISTRATION' } };
t('the fixture parent really is unpublishable, and the dose really is fully cited',
  CC.isPublishable(UNPUBLISHABLE_PARENT) === false &&
  CC.isDosePublishable(CC.byId('drug.propofol'), FULLY_CITED_DOSE) === true,
  { parent:CC.isPublishable(UNPUBLISHABLE_PARENT),
    doseUnderGoodParent:CC.isDosePublishable(CC.byId('drug.propofol'), FULLY_CITED_DOSE) });
t('a dose on an unpublishable drug never publishes',
  CC.isDosePublishable(UNPUBLISHABLE_PARENT, FULLY_CITED_DOSE) === false);
t('...and the synthetic fixture never entered the real dataset',
  !CC.DRUGS.some(d => d.id === UNPUBLISHABLE_PARENT.id) &&
  CC.byId(UNPUBLISHABLE_PARENT.id) == null,
  CC.DRUGS.filter(d => /__fixture/.test(d.id)).map(d => d.id));
t('...and the drugs that remain unpublishable are exactly the three untouched ones',
  CC.DRUGS.filter(d => !CC.isPublishable(d)).map(d => d.id).sort().join(',') ===
  'drug.esmolol,drug.labetalol,drug.ondansetron',
  CC.DRUGS.filter(d => !CC.isPublishable(d)).map(d => d.id));
t('proposed-unverified at dose level does not publish',
  CC.isDosePublishable(prop, { evidence:{ state:'proposed-unverified' } }) === false);
t('REVIEWED WITHOUT A CITATION DOES NOT PUBLISH',
  CC.isDosePublishable(prop, { evidence:{ state:'reviewed', authority:'DailyMed' } }) === false);
t('...missing section alone is enough to refuse it',
  CC.isDosePublishable(prop, { evidence:{ state:'reviewed', authority:'a', documentId:'b' } }) === false);
t('a fully cited reviewed dose publishes',
  CC.isDosePublishable(prop, { evidence:{ state:'reviewed', authority:'a',
    documentId:'b', section:'c' } }) === true);
/* WAS: 25. Seven new canonical records and lidocaine-iv leaving
   proposed-unverified make 33. The GATE is untouched — what changed is how
   many drugs satisfy it, and every one of the eight carries a full citation. */
/* THE VOLATILE PACKAGE MOVED THESE NUMBERS. Three agents, sevoflurane
   (reviewed up from proposed-unverified) plus desflurane and isoflurane
   (new), carrying seven reviewed doses between them: two, two and three.
   Every one is cited to a DailyMed label with an authority, a document id
   and a section, and none of them is weight scaled, because a volatile
   concentration is not a per-kilogram dose. */
t('the drug-level gate is untouched: exactly 37 publishable drugs',
  CC.DRUGS.filter(CC.isPublishable).length === 37,
  CC.DRUGS.filter(CC.isPublishable).length);

/* ── DOSE ENUMERATION AND THE WITHHELD ROW ──────────────────────────────*/
console.log('\n13. ENUMERATION AND WITHHOLDING');

/* ENUMERATION IS NO LONGER INERT, WHICH IS THE POINT. Three drugs now carry
   more than one dose, so the old parity with visibleDrugsInGroup is gone by
   design — and the difference is exactly the extra records, never a lost one. */
t('every drug visibleDrugsInGroup returns still appears in visibleDosesInGroup',
  CC.GROUPS.every(g => [null, 3.4, 16, 75, 120].every(w => {
    const enumerated = CC.visibleDosesInGroup(g.id, w, null).map(r => r.id);
    return CC.visibleDrugsInGroup(g.id, w).every(r => enumerated.indexOf(r.id) >= 0);
  })), 'enumeration adds rows, it never drops a drug');
t('...and the drugs carrying more than one are exactly the migrated ones',
  CC.DRUGS.filter(d => (d.doses||[]).length > 1).map(d => d.id).sort().join(',') ===
  /* morphine and dexmedetomidine join: each gained a peri-induction record
     beside the one it already had, and neither old row was touched. */
  'drug.alfentanil,drug.desflurane,drug.dexmedetomidine,drug.fentanyl,' +
  'drug.glycopyrrolate,drug.isoflurane,drug.ketamine,drug.mivacurium,' +
  'drug.morphine,drug.nitrous-oxide,drug.propofol,drug.remifentanil,' +
  'drug.rocuronium,drug.sevoflurane,drug.suxamethonium',
  CC.DRUGS.filter(d => (d.doses||[]).length > 1).map(d => d.id));
/* WAS: the six Tier-1 drugs. The eight the completeness package added carry a
   populationClass for the same reason — a reviewed record must say who it is
   for — so the list grows by exactly those eight and by nothing else. */
t('the classified records are exactly the ones the reviewed packages touched',
  CC.DRUGS.filter(d => (d.doses||[]).some(x => x.populationClass)).map(d => d.id).sort().join(',') ===
  'drug.alfentanil,drug.atracurium,drug.atropine,drug.desflurane,' +
  'drug.dexmedetomidine,drug.etomidate,drug.fentanyl,drug.glycopyrrolate,' +
  'drug.isoflurane,drug.ketamine,drug.lidocaine-iv,drug.mivacurium,drug.morphine,' +
  'drug.nitrous-oxide,drug.propofol,drug.remifentanil,drug.rocuronium,' +
  'drug.sevoflurane,drug.suxamethonium,drug.thiopental',
  CC.DRUGS.filter(d => (d.doses||[]).some(x => x.populationClass)).map(d => d.id).sort());
t('ageBand appears only on class-C records',
  CC.DRUGS.every(d => (d.doses||[]).every(x => !x.ageBand || x.populationClass === 'C')));
t('dose-level evidence appears only where a record was classified',
  CC.DRUGS.every(d => (d.doses||[]).every(x => !x.evidence || !!x.populationClass)));
/* The shared ADULT fixture carries no ASA, and propofol's reviewed adult
   record requires one — so it is withheld for that fixture, correctly and by
   design. The assertion uses an adult with an ASA, and the no-ASA case is
   asserted separately as the ASA coverage state rather than folded in here. */
const ADULT_ASA = P(false, yrs(44), 'II');
t('withheld rows now appear for a child, and never for a fully-specified adult',
  ['induction','analgesia','nmb'].some(g =>
    CC.visibleDosesInGroup(g, 15, CHILD).some(r => r.withheld)) &&
  ['induction','analgesia','nmb','reversal'].every(g =>
    CC.visibleDosesInGroup(g, 70, ADULT_ASA).every(r => !r.withheld)),
  ['induction','analgesia','nmb','reversal'].flatMap(g =>
    CC.visibleDosesInGroup(g, 70, ADULT_ASA).filter(r => r.withheld).map(r => g+':'+r.name)));
t('...and an adult with no ASA is told which field would answer it',
  CC.visibleDosesInGroup('induction', 70, ADULT)
    .filter(r => r.id === 'drug.propofol')
    .every(r => r.withheld && r.coverage === 'ASA required to match reviewed dose'));

/* The withheld row itself: a drug, and provably not a dose. */
const wr = CC.visibleDosesInGroup('induction', 16,
  CHILD, null).length && (function(){
    /* build one directly through the public rule, since no record triggers it */
    const fake = { id:'drug.propofol', name:'Propofol', klass:'k', aliases:['propofol','diprivan'],
                   prep:'<b>1% = 10 mg/mL</b> · note', warn:'w', severity:'caution', pclass:'induction' };
    return CC.doseEligibility({ populationClass:'A' }, CHILD);
  })();
t('an A-class dose against a child yields the paediatric coverage wording',
  CC.COVERAGE[CC.WITHHELD.PAEDIATRIC] === 'Pediatric dose not reviewed');
t('an age-band gap yields the age wording',
  CC.COVERAGE[CC.WITHHELD.AGE] === 'No reviewed dose for this age');
t('a B-class dose against an adult yields the adult wording',
  CC.COVERAGE[CC.WITHHELD.ADULT] === 'Adult dose not reviewed');
t('NO COVERAGE STATE MAKES A CLINICAL CLAIM',
  Object.values(CC.COVERAGE).every(s =>
    !/contraindicat|not recommended|unavailable|unsafe|do not (use|give)/i.test(s)),
  Object.values(CC.COVERAGE));

/* ── THE WITHHELD ROW, EXERCISED END TO END ─────────────────────────────
   No shipped record is classified yet, so this drives visibleDosesInGroup()
   over a synthetic dataset with the real functions. It is the only way to see
   the state the clinical migration will produce before it produces it.      */
console.log('\n13b. DRUG VISIBLE, DOSE WITHHELD');

const synth = (doses) => ({
  id:'drug.synthetic', name:'Synthetic', group:'induction', pclass:'induction',
  klass:'Test hypnotic', aliases:['synthetic','tradename','second'],
  indications:['induction'], doses:doses,
  prep:'<b>10 mg/mL</b> · 1.2 mg/kg for RSI', warn:'A drug-level caution.',
  severity:'caution', provenance:{ state:'existing-unchanged' }
});
const ADULT_ONLY = { label:'Induction', route:'IV', phase:'induction', low:2, high:2.5,
  unit:'mg/kg', basis:'TBW', basisWeight:true, type:'range', populationClass:'A' };
const PAED_ONLY  = { label:'Induction', route:'IV', phase:'induction', low:2.5, high:3.5,
  unit:'mg/kg', basis:'TBW', basisWeight:true, type:'range', populationClass:'B' };

/* Splice the synthetic drug in, run the real selector, take it out again.
   The dataset's own size is read here rather than written down, so adding a
   formulary member to the canonical model does not fail an assertion that is
   about the SPLICE leaving nothing behind. */
const DRUG_COUNT = CC.DRUGS.length;
function withSynth(doses, fn){
  const d = synth(doses);
  CC.DRUGS.push(d);
  try { return fn(d); } finally { CC.DRUGS.splice(CC.DRUGS.indexOf(d), 1); }
}

/* A — adult-only record, paediatric patient */
withSynth([ADULT_ONLY], () => {
  const rows = CC.visibleDosesInGroup('induction', 16, CHILD).filter(r => r.id === 'drug.synthetic');
  t('A: the drug is still in the group for a child', rows.length === 1);
  t('A: ...the tile keeps its name, class colour and badge',
    rows[0] && rows[0].name === 'Synthetic' && rows[0].pclass === 'induction' && !!rows[0].badge);
  t('A: ...and its aliases and vial concentration',
    rows[0] && rows[0].aliasLine === 'tradename, second' && rows[0].prepMain === '10 mg/mL');
  t('A: ...the row is marked withheld with the paediatric wording',
    rows[0] && rows[0].withheld === true && rows[0].coverage === 'Pediatric dose not reviewed');
  /* K — NOTHING NUMERIC SURVIVES */
  t('K: no low, high, value or computed amount anywhere on the row',
    rows[0] && ['val','unit','doseRule','doseNum','doseUnit','ind','use','duration']
      .every(f => rows[0][f] === '') &&
    rows[0].low === undefined && rows[0].high === undefined && rows[0].value === undefined,
    Object.keys(rows[0]).filter(k => /^(low|high|value)$/.test(k)));
  t('K: ...and no scaled adult number appears in any field',
    rows[0] && !JSON.stringify(rows[0]).match(/\b(32|40|2\.5|2-2\.5)\b/),
    '2-2.5 mg/kg x 16 kg = 32-40 mg must not exist');
  t('K: ...and the prose half of prep, which hides a dose, is dropped',
    rows[0] && rows[0].prepNote === '' && !/1\.2 mg\/kg/.test(JSON.stringify(rows[0])));
  /* An adult still gets the number. */
  const ad = CC.visibleDosesInGroup('induction', 75, ADULT).filter(r => r.id === 'drug.synthetic');
  t('A: the same record renders normally for an adult',
    ad[0] && !ad[0].withheld && ad[0].val === '150–188', ad[0] && ad[0].val);
});

/* B — paediatric-only record, adult patient */
withSynth([PAED_ONLY], () => {
  const rows = CC.visibleDosesInGroup('induction', 75, ADULT).filter(r => r.id === 'drug.synthetic');
  t('B: the drug is still visible for an adult', rows.length === 1 && rows[0].withheld === true);
  t('B: ...with the adult wording', rows[0].coverage === 'Adult dose not reviewed');
  t('B: ...and a child still gets the number',
    CC.visibleDosesInGroup('induction', 16, CHILD)
      .filter(r => r.id === 'drug.synthetic')[0].val === '40–56');
});

/* L — every dose withheld, drug still present exactly once */
withSynth([ADULT_ONLY, { ...ADULT_ONLY, label:'Second adult record', route:'IM' }], () => {
  const rows = CC.visibleDosesInGroup('induction', 16, CHILD).filter(r => r.id === 'drug.synthetic');
  t('L: two withheld doses collapse to ONE tile, not two, and not zero',
    rows.length === 1 && rows[0].withheld === true);
});

/* N — multiple routes enumerate independently when both are eligible */
withSynth([ADULT_ONLY, { ...ADULT_ONLY, label:'Induction', route:'IM', low:6.5, high:13 }], () => {
  const rows = CC.visibleDosesInGroup('induction', 75, ADULT).filter(r => r.id === 'drug.synthetic');
  t('N: two routes on one drug produce TWO rows', rows.length === 2, rows.map(r => r.use));
  t('N: ...each carrying its own route and its own dose',
    rows[0].use === 'IV · Induction' && rows[1].use === 'IM · Induction' &&
    rows[0].val !== rows[1].val, rows.map(r => r.use + ' = ' + r.val));
});

/* One eligible and one withheld: the eligible row wins, no coverage line. */
withSynth([ADULT_ONLY, PAED_ONLY], () => {
  const kid = CC.visibleDosesInGroup('induction', 16, CHILD).filter(r => r.id === 'drug.synthetic');
  t('a drug with both records shows the eligible one and no coverage line',
    kid.length === 1 && !kid[0].withheld && kid[0].val === '40–56', kid[0] && kid[0].val);
  t('...and the adult-only record is not rendered alongside it',
    kid.every(r => r.val !== '32–40'),
    'the transition hazard: reviewed paediatric + legacy adult must not co-render');
});

/* M — no phase fallback, through the enumerating selector */
withSynth([{ ...ADULT_ONLY, phase:'intubation' }], () => {
  t('M: asking for RSI on a drug with only an intubating dose returns NOTHING',
    CC.visibleDosesInGroup('induction', 75, ADULT, 'rsi')
      .filter(r => r.id === 'drug.synthetic').length === 0);
  t('M: ...while the intubation phase still finds it',
    CC.visibleDosesInGroup('induction', 75, ADULT, 'intubation')
      .filter(r => r.id === 'drug.synthetic').length === 1);
  t('M: ...and no withheld row is invented for a phase the drug has no dose in',
    CC.visibleDosesInGroup('induction', 75, ADULT, 'rsi').every(r => !r.withheld));
});

t('the synthetic drug left no trace in the dataset',
  CC.DRUGS.length === DRUG_COUNT && !CC.byId('drug.synthetic'));

/* ── THE RENDERERS CANNOT PRODUCE A NUMBER FOR A WITHHELD DOSE ──────────*/
console.log('\n14. NO NUMBER SURVIVES A WITHHELD DOSE');

/* withheldRowFor is reached through visibleDosesInGroup only, so this asserts
   the source: the function must not reference renderDose at all. */
const WRF = /function withheldRowFor\(([\s\S]*?)\n}/.exec(IDX);
t('withheldRowFor exists', !!WRF);
t('...and never calls renderDose', WRF && !/renderDose/.test(WRF[1]));
t('...and never multiplies by a weight', WRF && !/\*\s*wt|wt\s*\*/.test(WRF[1]));
t('...and takes no weight argument at all',
  /function withheldRowFor\(d, reason\)/.test(IDX));

/* The three UI entry points must hand the model a population, not just a kg. */
t('the drug reference passes a population',   /visibleDosesInGroup\(gid, wt, pop\)/.test(ENGC));
t('the workflow panels pass a population',    /visibleDosesInGroup\(g\.id, weight, pop\)/.test(ENGC));
t('the induction workstation passes a population',
  /visibleDosesInGroup\(groupId, weight\(\), population\(\)\)/.test(code(read('induction.js'))));
t('no render path still reads doses[0]',
  !/doses\s*&&\s*src\.doses\[0\]/.test(ENGC) && !/\.doses\[0\]/.test(code(read('induction.js'))));

/* ── THE LEVER IS DECLARED, AND ITS CURRENT VALUE IS STATED ─────────────*/
/* ── LEGACY COMPATIBILITY: ADMISSION WITHOUT A CLAIM ─────────────────────
   THREE THINGS, AND THEY MUST NOT COLLAPSE INTO ONE:
     population       metadata — "entered as adult"
     populationClass  EVIDENCE — "a reviewed source establishes this"
     eligibility      whether THIS patient may see THIS dose

   An earlier cut derived class A from population 'adult'. That made an
   unreviewed record report itself as source-backed, and every later question
   about what is reviewed would have got the wrong answer. Metadata may decide
   eligibility; it may never become evidence. */
console.log('\n14b. LEGACY COMPATIBILITY');

const legacyAdultDrug = { provenance:{ state:'existing-unchanged' } };
const legacyAdultDose = { population:'adult' };
const legacyPaedDose  = { population:'paediatric' };
const elg = (dose, pop, drug) => CC.doseEligibility(dose, pop, drug || legacyAdultDrug);

t('1  legacy existing-unchanged adult record, adult patient → ELIGIBLE',
  elg(legacyAdultDose, ADULT).eligible === true);
t('2  ...the same record, paediatric patient → WITHHELD',
  elg(legacyAdultDose, CHILD).eligible === false &&
  elg(legacyAdultDose, CHILD).reason === CC.WITHHELD.PAEDIATRIC);
t('3  legacy paediatric record, child → ELIGIBLE',
  elg(legacyPaedDose, CHILD).eligible === true);
t('4  ...the same record, adult → WITHHELD',
  elg(legacyPaedDose, ADULT).eligible === false &&
  elg(legacyPaedDose, ADULT).reason === CC.WITHHELD.ADULT);
t('5  unclassified record with NO explicit population → WITHHELD for everyone',
  elg({}, ADULT).eligible === false && elg({}, CHILD).eligible === false &&
  elg({ population:'unspecified' }, ADULT).eligible === false);
t('...and an unclassified record on a NON-legacy drug is withheld too',
  CC.doseEligibility(legacyAdultDose, ADULT,
    { provenance:{ state:'proposed-unverified' } }).eligible === false,
  'compatibility is for shipped records, not a general escape hatch');

/* 6–10: the reviewed classes are unaffected by any of the above. */
t('6  reviewed class A → adult only',
  elg({ populationClass:'A' }, ADULT).eligible && !elg({ populationClass:'A' }, CHILD).eligible);
t('7  reviewed class B → paediatric only',
  elg({ populationClass:'B' }, CHILD).eligible && !elg({ populationClass:'B' }, ADULT).eligible);
t('8  reviewed class C → the exact band, and nothing outside it', (() => {
  const d = { populationClass:'C',
    ageBand:{ min:{ value:3, unit:'years', inclusive:true },
              max:{ value:16, unit:'years', inclusive:true } } };
  return elg(d, P(true, yrs(3))).eligible && elg(d, P(true, yrs(16.9))).eligible &&
         !elg(d, P(true, yrs(2))).eligible && !elg(d, P(true, yrs(17))).eligible &&
         !elg(d, ADULT).eligible;
})());
t('9  reviewed class D → both populations, one record',
  elg({ populationClass:'D' }, ADULT).eligible && elg({ populationClass:'D' }, CHILD).eligible);
t('10 class E → never renders, for anyone',
  !elg({ populationClass:'E' }, ADULT).eligible &&
  !elg({ populationClass:'E' }, CHILD).eligible &&
  !elg({ populationClass:'E' }, null).eligible);

/* 11–13: the compatibility layer writes nothing back, ever. */
const beforeLegacy = JSON.stringify(CC.DRUGS.map(d =>
  (d.doses||[]).map(x => [x.populationClass, x.population, x.evidence && x.evidence.state])));
['induction','analgesia','nmb','reversal'].forEach(g =>
  [ADULT, CHILD, BABY, NOAGE].forEach(p => CC.visibleDosesInGroup(g, 70, p)));
t('11 legacy compatibility does NOT populate or mutate populationClass',
  JSON.stringify(CC.DRUGS.map(d =>
    (d.doses||[]).map(x => [x.populationClass, x.population, x.evidence && x.evidence.state])))
    === beforeLegacy,
  'the dataset is byte-identical after every eligibility call');
/* 42 -> 43: the glycopyrrolate IM preanesthetic record was split into an adult
   and a pediatric one, because the maximum differs (0.4 and 0.2 mg). Same
   0.004 mg/kg, same citation; no legacy record was upgraded.

   35 -> 38 -> 39 -> 42. The strategy-regimen pass added three reviewed rows,
   the fentanyl induction record a fourth, and this pass three more: morphine
   studied at induction, and dexmedetomidine's two label loading infusions,
   standard and over-65. The invariant is unchanged — a populationClass
   appears on reviewed rows and nowhere else. */
t('...and exactly 43 doses carry a populationClass, the reviewed ones',
  CC.DRUGS.reduce((a,d) => a + (d.doses||[]).filter(x => x.populationClass).length, 0) === 43,
  CC.DRUGS.reduce((a,d) => a + (d.doses||[]).filter(x => x.populationClass).length, 0));
/* WAS: every publishable drug is existing-unchanged. Eight now read
   'reviewed', and the safety question is not how many but WHICH — a legacy
   record quietly upgraded to reviewed is the thing this guards against.

   None was. Seven of the eight did not exist before this branch, and the
   eighth, lidocaine-iv, was proposed-unverified and therefore unpublishable.
   Every one of the 25 drugs that WAS existing-unchanged still is, which is
   asserted here directly rather than by counting. */
/* The volatile package adds three: sevoflurane was proposed-unverified and is
   reviewed now, desflurane and isoflurane did not exist before it. Still not
   one record that was existing-unchanged has become reviewed. */
var UPGRADED = ['drug.lidocaine-iv','drug.etomidate','drug.thiopental','drug.atropine',
                'drug.glycopyrrolate','drug.alfentanil','drug.atracurium','drug.mivacurium',
                'drug.sevoflurane','drug.desflurane','drug.isoflurane',
                /* nitrous oxide is created reviewed, like desflurane and
                   isoflurane were: it never held a legacy record to upgrade. */
                'drug.nitrous-oxide'];
t('12 legacy compatibility does NOT change provenance.state',
  CC.DRUGS.filter(CC.isPublishable)
    .filter(d => UPGRADED.indexOf(d.id) < 0)
    .every(d => d.provenance.state === 'existing-unchanged') &&
  CC.DRUGS.filter(CC.isPublishable)
    .filter(d => UPGRADED.indexOf(d.id) < 0).length === 25,   /* unchanged: N2O is new, not converted */
  CC.DRUGS.filter(CC.isPublishable)
    .filter(d => d.provenance.state !== 'existing-unchanged').map(d => d.id));
t('13 NO existing-unchanged record became reviewed',
  CC.DRUGS.every(d => (d.doses||[]).every(x =>
    !x.evidence || x.evidence.state !== 'reviewed' || !!x.populationClass)) &&
  CC.DRUGS.reduce((a,d) => a + (d.doses||[])
    .filter(x => x.evidence && x.evidence.state === 'reviewed').length, 0) === 43 &&
  /* the drugs whose provenance is 'reviewed' are only ever the eight, and no
     drug that carried a legacy record is among them */
  CC.DRUGS.filter(d => d.provenance.state === 'reviewed')
    .every(d => UPGRADED.indexOf(d.id) >= 0),
  CC.DRUGS.filter(d => d.provenance.state === 'reviewed').map(d => d.id));
t('...and dose-level evidence exists ONLY on the 43 reviewed records',
  CC.DRUGS.reduce((a,d) => a + (d.doses||[]).filter(x => x.evidence).length, 0) === 43 &&
  CC.DRUGS.reduce((a,d) => a + (d.doses||[])
    .filter(x => x.evidence && x.evidence.state === 'reviewed').length, 0) === 43);

/* THE NAMED HELD RECORDS, EXERCISED THROUGH THE REAL SELECTOR. */
[['drug.midazolam','induction'], ['drug.dexmedetomidine','induction'],
 ['drug.morphine','analgesia'], ['drug.remifentanil','analgesia']].forEach(([id, g]) => {
  const nm = CC.byId(id).name;
  t('  ' + nm.padEnd(18) + ' adult → renders under legacy compatibility',
    CC.visibleDosesInGroup(g, 70, ADULT).some(r => r.id === id && !r.withheld));
  t('  ' + nm.padEnd(18) + ' child → withheld, no number',
    CC.visibleDosesInGroup(g, 15, CHILD).filter(r => r.id === id)
      .every(r => r.withheld && r.val === ''));
  /* Remifentanil also holds two REVIEWED records, which carry a class
     legitimately. What must carry none is the legacy dose — the one with no
     evidence block behind it. */
  t('  ' + nm.padEnd(18) + ' ...and its legacy dose carries no fabricated class',
    (CC.byId(id).doses||[]).filter(x => !x.evidence)
      .every(x => x.populationClass === undefined));
});
t('the reversal group still renders in full for an adult',
  CC.visibleDosesInGroup('reversal', 70, ADULT).length === 3 &&
  CC.visibleDosesInGroup('reversal', 70, ADULT).every(r => !r.withheld));
t('...and is withheld in full from a child, with no class invented',
  CC.visibleDosesInGroup('reversal', 15, CHILD).every(r => r.withheld) &&
  ['drug.sugammadex','drug.sugammadex-immediate','drug.neostigmine'].every(id =>
    (CC.byId(id).doses||[]).every(x => x.populationClass === undefined)));

/* ── THE TIER 1 MIGRATION ────────────────────────────────────────────────*/
console.log('\n15. TIER 1 REVIEWED RECORDS');

const reviewed = [];
CC.DRUGS.forEach(d => (d.doses||[]).forEach(x => {
  if (x.evidence && x.evidence.state === 'reviewed') reviewed.push({ id:d.id, dose:x });
}));
t('EXACTLY 43 REVIEWED DOSE RECORDS', reviewed.length === 43, reviewed.length);
t('...every one carries a full citation',
  reviewed.every(r => r.dose.evidence.authority && r.dose.evidence.title &&
                      r.dose.evidence.documentId && r.dose.evidence.section));
t('...every one declares a population and a class',
  reviewed.every(r => r.dose.population && r.dose.populationClass));
t('...every one declares a phase and a route',
  reviewed.every(r => r.dose.phase && r.dose.route));
t('...and every class-C record carries a band, every non-C none',
  reviewed.every(r => (r.dose.populationClass === 'C') === !!r.dose.ageBand));

const dose = (id, pred) => (CC.byId(id).doses||[]).filter(pred)[0];
const byLabel = (id, label, route) => (CC.byId(id).doses||[])
  .filter(x => x.label === label && (!route || x.route === route))[0];

/* PROPOFOL */
const pA = byLabel('drug.propofol','Induction','IV');
t('propofol adult: 2–2.5 mg/kg, class A', pA.low === 2 && pA.high === 2.5 && pA.populationClass === 'A');
t('propofol adult: qualified <65 and ASA I–II',
  pA.applicability.ageBand.max.value === 65 &&
  pA.applicability.ageBand.max.inclusive === false &&
  pA.applicability.asa.join('') === 'III');
t('propofol adult: the shipped 1.5–2.5 is gone, not kept alongside',
  !(CC.byId('drug.propofol').doses||[]).some(x => x.low === 1.5));
const pP = (CC.byId('drug.propofol').doses||[])[1];
t('propofol paediatric: 2.5–3.5 mg/kg, class C, 3 through 16 years',
  pP.low === 2.5 && pP.high === 3.5 && pP.populationClass === 'C' &&
  pP.ageBand.min.value === 3 && pP.ageBand.min.inclusive === true &&
  pP.ageBand.max.value === 16 && pP.ageBand.max.inclusive === true);
t('propofol: adult and paediatric cite DIFFERENT documents',
  pA.evidence.documentId !== pP.evidence.documentId,
  [pA.evidence.documentId, pP.evidence.documentId]);

const elig = (id, i, pop) => CC.doseEligibility(CC.byId(id).doses[i], pop);
t('propofol adult 44y ASA II  → eligible',   elig('drug.propofol',0,P(false,yrs(44),'II')).eligible);
t('propofol adult 70y ASA II  → WITHHELD',  !elig('drug.propofol',0,P(false,yrs(70),'II')).eligible);
t('propofol adult ASA III     → WITHHELD',  !elig('drug.propofol',0,P(false,yrs(44),'III')).eligible);
t('propofol adult ASA unknown → WITHHELD, and says which field',
  elig('drug.propofol',0,P(false,yrs(44),null)).reason === CC.WITHHELD.ASA);
t('propofol child 2y  → WITHHELD (outside the band)',
  !elig('drug.propofol',1,P(true,yrs(2),'II')).eligible &&
  elig('drug.propofol',1,P(true,yrs(2),'II')).reason === CC.WITHHELD.AGE);
t('propofol child 3y     → eligible',    elig('drug.propofol',1,P(true,yrs(3),'II')).eligible);
t('propofol child 16.9y  → eligible',    elig('drug.propofol',1,P(true,yrs(16.9),'II')).eligible);
t('propofol child 17y    → WITHHELD',   !elig('drug.propofol',1,P(true,yrs(17),'II')).eligible);
t('propofol child ASA III → WITHHELD',  !elig('drug.propofol',1,P(true,yrs(5),'III')).eligible);

/* FENTANYL */
const fRows = (w,pop) => CC.visibleDosesInGroup('analgesia', w, pop).filter(r => r.id === 'drug.fentanyl');
t('fentanyl child 3y: exactly one row, the reviewed 2–3 mcg/kg',
  fRows(15,CHILD).length === 1 && fRows(15,CHILD)[0].doseNum === '2–3',
  fRows(15,CHILD).map(r => r.doseNum));
t('fentanyl: THE LEGACY ADULT 1–3 NEVER CO-RENDERS FOR A CHILD',
  !fRows(15,CHILD).some(r => r.doseNum === '1–3'));
t('fentanyl adult: still sees the legacy adult record',
  fRows(70,ADULT).some(r => r.doseNum === '1–3'));
/* NEITHER CLASSIFIED NOR CERTIFIED. The legacy adult record keeps exactly
   the shape it shipped with: a population, and nothing else. It is kept out
   of children by the compatibility rule, not by a class it did not earn. */
t('fentanyl adult record is neither classified nor certified',
  CC.byId('drug.fentanyl').doses[0].populationClass === undefined &&
  CC.byId('drug.fentanyl').doses[0].evidence === undefined &&
  CC.byId('drug.fentanyl').doses[0].population === 'adult' &&
  CC.byId('drug.fentanyl').doses[0].phase === undefined);
t('...and its value is untouched',
  CC.byId('drug.fentanyl').doses[0].low === 1 &&
  CC.byId('drug.fentanyl').doses[0].high === 3);

/* ROCURONIUM */
const rocR = CC.byId('drug.rocuronium');
t('rocuronium: three records — adult intubation, paed intubation, adult RSI',
  rocR.doses.length === 3 &&
  rocR.doses[0].phase === 'intubation' && rocR.doses[0].populationClass === 'A' &&
  rocR.doses[1].phase === 'intubation' && rocR.doses[1].populationClass === 'B' &&
  rocR.doses[2].phase === 'rsi'        && rocR.doses[2].populationClass === 'A');
t('rocuronium adult intubation is 0.6, not the old 0.6–1.2',
  rocR.doses[0].value === 0.6 && rocR.doses[0].low === undefined);
t('rocuronium RSI is 0.6–1.2', rocR.doses[2].low === 0.6 && rocR.doses[2].high === 1.2);
t('rocuronium adult, phase intubation → only the 0.6 record',
  CC.visibleDosesInGroup('nmb',70,ADULT,'intubation')
    .filter(r => r.id === 'drug.rocuronium').map(r => r.doseNum).join('|') === '0.6');
t('rocuronium adult, phase rsi → only the 0.6–1.2 record',
  CC.visibleDosesInGroup('nmb',70,ADULT,'rsi')
    .filter(r => r.id === 'drug.rocuronium').map(r => r.doseNum).join('|') === '0.6–1.2');
t('rocuronium child, phase intubation → only the paediatric record',
  CC.visibleDosesInGroup('nmb',15,CHILD,'intubation')
    .filter(r => r.id === 'drug.rocuronium' && !r.withheld).length === 1);
t('rocuronium child, phase rsi → NO number, no adult substitute',
  CC.visibleDosesInGroup('nmb',15,CHILD,'rsi')
    .filter(r => r.id === 'drug.rocuronium' && !r.withheld).length === 0);
t('DEFECT B CLOSED: prep carries no dose',
  rocR.prep === '<b>10 mg/mL</b>' && !/mg\/kg/.test(rocR.prep), rocR.prep);

/* SUXAMETHONIUM */
const sux = CC.byId('drug.suxamethonium');
/* WAS: one record only. There are two now, and they answer different
   questions: the routine intubating record, unchanged at 0.3-1.1 mg/kg from
   DailyMed, and a dedicated rapid-sequence record of 1 mg/kg from ESAIC. The
   point of the original assertion — that the routine record is what it says
   and nothing was relabelled — is asserted more tightly by naming both. */
t('suxamethonium adult: routine 0.3–1.1 intact, RSI is its own record',
  sux.doses.length === 2 &&
  sux.doses.filter(x => x.phase === 'intubation').length === 1 &&
  sux.doses.find(x => x.phase === 'intubation').low === 0.3 &&
  sux.doses.find(x => x.phase === 'intubation').high === 1.1 &&
  sux.doses.filter(x => x.phase === 'rsi').length === 1 &&
  sux.doses.find(x => x.phase === 'rsi').value === 1,
  sux.doses.map(x => x.phase + ' ' + (x.value != null ? x.value : x.low + '-' + x.high)));
t('...the shipped 1–1.5 "RSI" is gone',
  !sux.doses.some(x => x.low === 1 && x.high === 1.5) &&
  !sux.doses.some(x => x.label === 'RSI'));
t('...no paediatric record was invented',
  !sux.doses.some(x => x.population === 'paediatric'));
t('...and no IM route was added', !sux.doses.some(x => x.route === 'IM'));
t('suxamethonium child → withheld, no number',
  CC.visibleDosesInGroup('nmb',15,CHILD).filter(r => r.id === 'drug.suxamethonium')
    .every(r => r.withheld && r.val === ''));

/* REMIFENTANIL */
const remiR = CC.byId('drug.remifentanil');
t('remifentanil: legacy + infusion + bolus = three records', remiR.doses.length === 3);
t('remifentanil adult induction infusion is 0.5–1 mcg/kg/min',
  remiR.doses[1].low === 0.5 && remiR.doses[1].high === 1 && remiR.doses[1].unit === 'mcg/kg/min');
t('...and the bolus is a SEPARATE record, in mcg/kg not a rate',
  remiR.doses[2].value === 1 && remiR.doses[2].unit === 'mcg/kg' && remiR.doses[2].basisWeight === true);
t('THE LEGACY 0.05–0.2 DOES NOT ANSWER phase:induction',
  CC.dosesForPhase(remiR,'induction').every(x => !(x.low === 0.05 && x.high === 0.2)) &&
  CC.dosesForPhase(remiR,'induction').length === 2);
t('...because it declares no phase at all', remiR.doses[0].phase === undefined);
t('remifentanil child → withheld, no adult induction value',
  CC.visibleDosesInGroup('analgesia',15,CHILD).filter(r => r.id === 'drug.remifentanil')
    .every(r => r.withheld));

/* KETAMINE */
const ket = CC.byId('drug.ketamine');
t('ketamine: IV and IM enumerate as two records', ket.doses.length === 2 &&
  ket.doses[0].route === 'IV' && ket.doses[1].route === 'IM');
t('ketamine IV is 1–4.5', ket.doses[0].low === 1 && ket.doses[0].high === 4.5);
t('ketamine IM is 6.5–13', ket.doses[1].low === 6.5 && ket.doses[1].high === 13);
t('...the shipped 1–2 is gone', !ket.doses.some(x => x.low === 1 && x.high === 2));
t('ketamine adult: two separate rows, two different amounts',
  (() => { const r = CC.visibleDosesInGroup('induction',70,ADULT).filter(x => x.id === 'drug.ketamine');
           return r.length === 2 && r[0].val !== r[1].val; })());
t('ketamine child → withheld, no number (8.4: not established below 16)',
  CC.visibleDosesInGroup('induction',15,CHILD).filter(r => r.id === 'drug.ketamine')
    .every(r => r.withheld && r.val === ''));

/* HELD DRUGS UNTOUCHED */
console.log('\n16. HELD DRUGS UNTOUCHED');
const midazH = CC.byId('drug.midazolam'), dexH = CC.byId('drug.dexmedetomidine');
t('midazolam: one dose, unchanged, no class, no phase, no evidence block',
  midazH.doses.length === 1 && midazH.doses[0].low === 0.02 && midazH.doses[0].high === 0.04 &&
  midazH.doses[0].populationClass === undefined && midazH.doses[0].phase === undefined &&
  midazH.doses[0].evidence === undefined);
t('...and it is still withheld from a child by the derived class',
  CC.visibleDosesInGroup('induction',15,CHILD).filter(r => r.id === 'drug.midazolam')
    .every(r => r.withheld));
t('...while an adult still sees it',
  CC.visibleDosesInGroup('induction',70,ADULT).filter(r => r.id === 'drug.midazolam')
    .every(r => !r.withheld));
/* pclass moved from the induction gold to the alpha-2 lavender — display
   metadata, which is what this block of the model is for. The dose, the
   route, the population and the provenance are what "untouched" means here,
   and they are asserted field by field. */
/* WAS: doses.length === 1. Dexmedetomidine now carries three rows — the
   maintenance rate it always had, plus the label's two procedural-sedation
   loading infusions. The claim that matters is unchanged and is now made
   precisely: the ROW THIS ASSERTION IS ABOUT did not move. It is still
   doses[0], still the rate, still unclassified and still unphased, and the
   drug's provenance is still existing-unchanged. Adding rows beside a legacy
   record must never edit it, and that is what is checked. */
t('dexmedetomidine: the legacy infusion row and provenance unchanged, colour reclassified',
  dexH.doses[0].label === 'Sedation' &&
  dexH.doses[0].low === 0.2 && dexH.doses[0].high === 0.7 &&
  dexH.doses[0].unit === 'mcg/kg/h' && dexH.doses[0].population === 'adult' &&
  dexH.doses[0].phase === undefined && dexH.doses[0].evidence === undefined &&
  dexH.provenance.state === 'existing-unchanged' &&
  dexH.pclass === 'alpha2' && dexH.doses[0].populationClass === undefined);
/* WAS: sevoflurane still proposed-unverified with no dose. Reviewed now, and
   what this block is about is that the OTHER records were not disturbed by
   that, so the assertion becomes the positive form. */
/* WAS: "carries maintenance doses only". It carries an induction titration
   as well now, reviewed against the UK SmPC, and the invariant that matters
   moved with it: every dose it carries declares a PHASE, so no row of this
   record can answer a question it was not written for. A phaseless volatile
   dose would match the legacy tier and could surface anywhere. */
t('sevoflurane is reviewed and every dose it carries declares its phase',
  CC.byId('drug.sevoflurane').doses.length > 0 &&
  CC.byId('drug.sevoflurane').provenance.state === 'reviewed' &&
  CC.byId('drug.sevoflurane').doses.every(x =>
    x.phase === 'maintenance' || x.phase === 'induction'));
t('...and the two phases are both present and cannot be confused',
  CC.byId('drug.sevoflurane').doses.filter(x => x.phase === 'induction').length === 2 &&
  CC.byId('drug.sevoflurane').doses.filter(x => x.phase === 'maintenance').length === 2,
  CC.byId('drug.sevoflurane').doses.map(x => x.phase));
t('reversal drugs still render for an adult',
  CC.visibleDosesInGroup('reversal',70,ADULT).every(r => !r.withheld));

/* ── 17. THE PLAN IS PHASE-AWARE ─────────────────────────────────────────
   The reference answers "what is reviewed for this drug" with every eligible
   record. The plan answers "what am I giving, in the technique I am running"
   and that has one answer or none. Before this, the plan took the first row,
   so a clinician running Classic RSI with rocuronium selected was shown the
   routine 0.6 mg/kg — reviewed, real, and for the wrong context. */
console.log('\n17. TECHNIQUE CHOOSES A CONTEXT');

const ROUTINE_NMB = ['intubation'], RSI_NMB = ['rsi'];
const ROUTINE_HYP = ['induction'],  RSI_HYP = ['rsi','induction'];
const ctxRow = (id, wt, pop, contexts) =>
  CC.doseRowForContext(CC.byId(id), wt, pop, contexts);

/* 1–3 · rocuronium follows the technique, both ways */
t('1  adult + rocuronium + ROUTINE → 0.6 mg/kg intubation',
  (() => { const r = ctxRow('drug.rocuronium', 70, ADULT_ASA, ROUTINE_NMB);
    return !r.withheld && r.doseNum === '0.6' && r.use === 'IV · Intubation'; })(),
  ctxRow('drug.rocuronium', 70, ADULT_ASA, ROUTINE_NMB).use);
t('2  ...switch to RSI → 0.6–1.2 mg/kg, rapid sequence',
  (() => { const r = ctxRow('drug.rocuronium', 70, ADULT_ASA, RSI_NMB);
    return !r.withheld && r.doseNum === '0.6–1.2' &&
           r.use === 'IV · Rapid sequence intubation'; })(),
  ctxRow('drug.rocuronium', 70, ADULT_ASA, RSI_NMB).use);
t('3  ...and back again → 0.6 mg/kg intubation',
  ctxRow('drug.rocuronium', 70, ADULT_ASA, ROUTINE_NMB).doseNum === '0.6');
t('...the two contexts never return the same row',
  ctxRow('drug.rocuronium', 70, ADULT_ASA, ROUTINE_NMB).val !==
  ctxRow('drug.rocuronium', 70, ADULT_ASA, RSI_NMB).val);

/* 4 · the selection is untouched — the model is never asked to change it */
t('4  a context lookup mutates nothing: same drug, same doses, same order',
  (() => {
    const before = JSON.stringify(CC.byId('drug.rocuronium'));
    [ROUTINE_NMB, RSI_NMB, ROUTINE_NMB].forEach(c =>
      ctxRow('drug.rocuronium', 70, ADULT_ASA, c));
    return JSON.stringify(CC.byId('drug.rocuronium')) === before;
  })());

/* 5–6 · suxamethonium has no reviewed RSI record, and is not given one */
t('5  adult + suxamethonium + ROUTINE → reviewed 0.3–1.1 renders',
  (() => { const r = ctxRow('drug.suxamethonium', 70, ADULT_ASA, ROUTINE_NMB);
    return !r.withheld && r.doseNum === '0.3–1.1'; })());
/* WAS: withheld, because no rapid-sequence record existed and the row
   refused to answer with a routine number. A reviewed RSI record exists now,
   so the row answers with THAT — and the safety property is unchanged and
   asserted below: the number it gives is the RSI record's, never the
   intubating one's. */
t('6  adult + suxamethonium + RSI → the reviewed RSI record, not the routine one',
  (() => { const r = ctxRow('drug.suxamethonium', 70, ADULT_ASA, RSI_NMB);
    return !r.withheld && r.doseRule.indexOf('1 mg/kg') === 0; })(),
  ctxRow('drug.suxamethonium', 70, ADULT_ASA, RSI_NMB).doseRule);
t('...and its intubation dose appears NOWHERE on that row',
  !/0\.3|1\.1|21|77/.test(JSON.stringify(
    ctxRow('drug.suxamethonium', 70, ADULT_ASA, RSI_NMB))));

/* 7–9 · the child */
t('7  child + rocuronium + ROUTINE → reviewed paediatric 0.6 mg/kg',
  (() => { const r = ctxRow('drug.rocuronium', 15, CHILD, ROUTINE_NMB);
    return !r.withheld && r.doseNum === '0.6' && r.val === '9'; })());
t('8  child + rocuronium + RSI → NO number, "Pediatric RSI dose not reviewed"',
  (() => { const r = ctxRow('drug.rocuronium', 15, CHILD, RSI_NMB);
    return r.withheld && r.coverage === 'Pediatric RSI dose not reviewed' &&
           r.val === ''; })(),
  ctxRow('drug.rocuronium', 15, CHILD, RSI_NMB).coverage);
t('...and the ADULT RSI range does not appear on it',
  !/0\.6–1\.2|1\.2/.test(JSON.stringify(ctxRow('drug.rocuronium', 15, CHILD, RSI_NMB))));
t('9  child + suxamethonium → no number in either context',
  ctxRow('drug.suxamethonium', 15, CHILD, ROUTINE_NMB).val === '' &&
  ctxRow('drug.suxamethonium', 15, CHILD, RSI_NMB).val === '');

/* 10 · no RSI fallback, anywhere, for any blocker */
t('10 NO RSI→INTUBATION FALLBACK for any blocker, adult or child',
  CC.DRUGS.filter(d => d.pclass === 'nmb').every(d =>
    [[70, ADULT_ASA], [15, CHILD]].every(([w, p]) => {
      const rsi = ctxRow(d.id, w, p, RSI_NMB);
      const rou = ctxRow(d.id, w, p, ROUTINE_NMB);
      /* A BLOCKER WITH NO PUBLISHABLE DOSE AT ALL returns no row rather than
         an empty one — atracurium and mivacurium are on the board carrying
         no dose, no route and no evidence. No row is no number, which is the
         strongest form of what this assertion is about. */
      if (!rsi) return true;
      if (rsi.withheld) return true;                  /* withheld is always safe */
      if (!rou) return false;                         /* a number with no routine peer */
      return CC.dosesForPhase(d, 'rsi').length > 0 && rsi.val !== rou.val;
    })),
  'an RSI row is either a real RSI record or no number at all');
/* The chain of conditions became a table when TIVA and Inhalational needed
   their own questions. The claim is unchanged and is now checked against
   every strategy at once: a blocker's list is ONE entry, whichever approach
   is running, so an RSI question has nothing to fall back to and a routine
   question cannot reach an RSI record. */
t('...and the blocker list has exactly one entry under EVERY strategy',
  (() => { const IND = code(read('induction.js'));
    const nmb = IND.match(/nmb:\[[^\]]*\]/g) || [];
    return nmb.length >= 4 && nmb.every(x => (x.match(/'/g) || []).length === 2); })(),
  (code(read('induction.js')).match(/nmb:\[[^\]]*\]/g) || []).join(' '));

/* 11 · Classic and Modified RSI are the same context */
{
  const IND = code(read('induction.js'));
  /* RSI IS ONE TOP-LEVEL OPTION NOW and its variants live inside it, so the
     test is no longer "two technique ids both mean rsi" — it is that the
     variant is metadata no dose can read. isRSI() answers on the approach
     alone, and rsiVariant appears nowhere near a phase or a dose. */
  t('11 Classic and Modified are variants of ONE rsi approach',
    /function isRSI\(\)\{ return technique === 'rsi'; \}/.test(IND.replace(/\s+/g,' ')
      .replace('function isRSI(){ return', 'function isRSI(){ return')) ||
    /isRSI\(\)\{ return technique === 'rsi'/.test(IND.replace(/\s+/g,' ')));
  t('...and the variant is metadata: no dose or phase reads it',
    /var rsiVariant = null/.test(IND) &&
    !/rsiVariant[\s\S]{0,120}(phase|dose|contextFor)/.test(IND));
  t('...and neither is bound to a blocker',
    !/classic[\s\S]{0,120}suxamethonium/i.test(IND) &&
    !/modified[\s\S]{0,120}rocuronium/i.test(IND));
  /* 12 · technique never touches the selection */
  const setTech = /function setTechnique\(id\)\{([\s\S]*?)\n  \}/.exec(IND);
  t('12 no technique handler adds, removes or swaps a drug',
    !!setTech && !/picked|toggle|remove|drugs?\(/.test(setTech[1]),
    setTech ? setTech[1].replace(/\s+/g,' ').trim() : 'setTechnique not found');
  /* The plan names phases — that is what the strategy-context table is —
     but it must not SELECT doses by phase or compute anything from one.
     doseRowForContext is the only thing that walks the model's tiers. */
  t('...and the plan holds no phase logic of its own',
    !/dosesForPhase|\.phase ===/.test(IND) && !/\*\s*wt|wt\s*\*/.test(IND),
    'ClinicalContent remains the authority for every number');
}

/* 13 · the reference is not technique-dependent */
t('13 the drug reference still exposes every eligible context',
  CC.visibleDosesInGroup('nmb', 70, ADULT_ASA)
    .filter(r => r.id === 'drug.rocuronium').length === 2,
  CC.visibleDosesInGroup('nmb', 70, ADULT_ASA)
    .filter(r => r.id === 'drug.rocuronium').map(r => r.use));
t('...and the reference selector is never given a technique',
  !/visibleDosesInGroup\([^)]*technique/.test(code(read('engine.html'))));
t('...so both rocuronium rows remain reachable while the plan shows one',
  CC.visibleDosesInGroup('nmb', 70, ADULT_ASA)
    .filter(r => r.id === 'drug.rocuronium').map(r => r.doseNum).sort().join('|') ===
  '0.6|0.6–1.2');

/* ── THE UNPHASED TIER MATCHES SILENCE, NOT ANY CONTEXT ────────────────
   Every record predating the migration declares no phase, so a plan that
   filtered on phase alone printed a coverage line for midazolam, morphine
   and the legacy fentanyl row while the reference beside it printed their
   dose. The tier that fixes it must match ONLY records that say nothing —
   never one that declares a different context. */
const LEG = CC.LEGACY_CONTEXT;
t('the unphased tier returns a record that declares no phase',
  (() => { const r = ctxRow('drug.midazolam', 70, ADULT_ASA, ['induction', LEG]);
    return !r.withheld && r.doseNum === '0.02–0.04'; })());
t('...and returns NOTHING for a drug whose every record declares a phase',
  ctxRow('drug.rocuronium', 70, ADULT_ASA, [LEG]).withheld === true,
  'rocuronium has three phased records and no unphased one');
t('...so it can never answer an RSI question with an intubating dose',
  (() => { const r = ctxRow('drug.suxamethonium', 70, ADULT_ASA, ['rsi', LEG]);
    /* the routine 0.3–1.1 range must not appear on an RSI answer, whatever
       tier the blocker is wrongly given */
    return !/0\.3|1\.1/.test(JSON.stringify(r)); })(),
  'the intubating range stays out of reach of an RSI question');
/* The blocker's return statement itself, not the lines near it. */
t('THE BLOCKER LIST NEVER INCLUDES THE UNPHASED TIER', (() => {
  /* Read off the table rather than off one return statement. A legacy tier
     in any blocker cell would let an unphased record answer an intubating
     or a rapid sequence question. */
  const nmb = code(read('induction.js')).match(/nmb:\[[^\]]*\]/g) || [];
  return nmb.length >= 4 && nmb.every(x => !/L\b|legacy|LEGACY|unphased/.test(x));
})(), (code(read('induction.js')).match(/nmb:\[[^\]]*\]/g) || []).join(' '));
t('...and a legacy record reached through the tier is still population-gated',
  ctxRow('drug.midazolam', 15, CHILD, ['induction', LEG]).withheld === true &&
  ctxRow('drug.midazolam', 15, CHILD, ['induction', LEG]).val === '');
t('...and gains no class from being reached',
  (CC.byId('drug.midazolam').doses||[]).every(x => x.populationClass === undefined));

/* THE CONTEXT SELECTOR IS THE ONE THAT ALREADY EXISTS. */
/* WAS: a 70-year-old ASA II was withheld, there being no record past 65.
   The elderly record covers them now. The GATE is what this asserts and it is
   unchanged — the 44-year-old with no ASA still cannot reach the healthy-adult
   record, because that record requires one. */
t('doseRowForContext runs the same gates as every other surface',
  ctxRow('drug.propofol', 70, P(false, yrs(44), null), ROUTINE_HYP).coverage ===
    'ASA required to match reviewed dose' &&
  (() => { const r = ctxRow('drug.propofol', 70, P(false, yrs(70), 'II'), ROUTINE_HYP);
    return !r.withheld && r.doseRule.indexOf('1–1.5 mg/kg') === 0; })(),
  ctxRow('drug.propofol', 70, P(false, yrs(70), 'II')).doseRule);
t('a hypnotic under RSI resolves to its induction record, there being no other',
  (() => { const r = ctxRow('drug.propofol', 70, ADULT_ASA, RSI_HYP);
    return !r.withheld && r.doseNum === '2–2.5'; })());
/* CHILD carries no ASA and propofol's paediatric record requires one, so
   this uses a fully-specified child — the ASA path is asserted separately. */
t('...and a child gets the paediatric one, not the adult',
  ctxRow('drug.propofol', 15, P(true, yrs(3), 'II'), RSI_HYP).doseNum === '2.5–3.5' &&
  ctxRow('drug.propofol', 15, P(true, yrs(3), 'II'), RSI_HYP).val === '38–53');


/* ══════════════════════════════════════════════════════════════════════════
   COMPOSITION IS NOT MEDICINE
   ──────────────────────────────────────────────────────────────────────────
   The induction board named sixteen agents and seven of them had no clinical
   record, so seven records were written — name, colour, empty dose array,
   proposed-unverified — purely so a 4 x 4 layout could resolve its ids. That
   is a UI requirement creating clinical objects, and no gate downstream can
   undo it: the objects exist, they are in DRUGS, and the next reader has to
   work out why.

   The composition lives in induction-catalog.js now and the seven records are
   gone. What follows proves the separation holds in both directions: the
   catalog carries nothing clinical, and the canonical dataset carries nothing
   that exists only because the board names it.
   ══════════════════════════════════════════════════════════════════════════ */
console.log('\n15. COMPOSITION IS NOT MEDICINE');

/* ── THE SEVEN ARE CANONICAL NOW, AND THAT IS THE POINT ─────────────────
   This section asserted that Etomidate, Thiopental, Alfentanil, Atracurium,
   Mivacurium, Atropine and Glycopyrrolate existed ONLY as board names, with no
   canonical record — because the seven records that had existed were invented
   to satisfy a 4x4 layout and carried no dose and no evidence. Deleting them
   was right: a UI requirement must not create clinical objects.

   They are canonical again, and by the opposite route. Each was created by the
   evidence process, from a named authority, with a documentId and a section,
   and each publishes a dose. What must still be true — and is asserted below
   in both directions — is that the CATALOG did not create them and does not
   describe them: composition names an id, the clinical record answers for it,
   and neither is derived from the other.

   The direction that matters most is the second one. A record's own group does
   NOT decide which row it appears in: lidocaine-iv is filed under `analgesia`
   in ClinicalContent and sits in Premedication / adjuncts on the board,
   because induction-catalog.js says so and nothing else does. */
const PACKAGE_IDS = ['drug.etomidate','drug.thiopental','drug.alfentanil','drug.atracurium',
                     'drug.mivacurium','drug.atropine','drug.glycopyrrolate'];

t('the seven agents are canonical records now, created by the evidence process',
  PACKAGE_IDS.every(id => !!CC.byId(id)), PACKAGE_IDS.filter(id => !CC.byId(id)));
t('...and every one of them publishes a fully cited dose',
  PACKAGE_IDS.every(id => {
    const d = CC.byId(id);
    return d && (d.doses||[]).length > 0 && (d.doses||[]).every(x =>
      x.evidence && x.evidence.state === 'reviewed' && x.evidence.authority &&
      x.evidence.documentId && x.evidence.section);
  }),
  PACKAGE_IDS.filter(id => { const d = CC.byId(id);
    return !d || !(d.doses||[]).every(x => x.evidence && x.evidence.documentId); }));
t('...and none of them was invented to fill a slot — each carries a real dose',
  PACKAGE_IDS.every(id => (CC.byId(id).doses||[]).every(x =>
    x.value != null || x.low != null)),
  PACKAGE_IDS.filter(id => (CC.byId(id).doses||[]).some(x =>
    x.value == null && x.low == null)));

/* THE SELECTORS SERVE THEM NOW, which is what a published record means. */
{
  const POPS = [{adult:true,pediatric:false}, {adult:false,pediatric:true}, null];
  const seen = new Set();
  (CC.GROUPS||[]).map(g => g.id || g).forEach(g => POPS.forEach(pop => {
    try { (CC.visibleDrugsInGroup(g, 70, pop) || []).forEach(r => {
      if (PACKAGE_IDS.indexOf(r.id) >= 0) seen.add(r.id); });
    } catch (e) {}
  }));
  t('every one of the seven is reachable through a group selector',
    PACKAGE_IDS.every(id => seen.has(id)),
    PACKAGE_IDS.filter(id => !seen.has(id)));
}
t('...and canonical search finds them',
  PACKAGE_IDS.every(id => {
    const name = CC.byId(id).name;
    return CC.search(name).some(r => (r.item || r).id === id);
  }),
  PACKAGE_IDS.filter(id => !CC.search(CC.byId(id).name)
    .some(r => (r.item || r).id === id)));

/* ── COMPOSITION IS STILL NOT MEDICINE ──────────────────────────────────
   The catalog names ids. It does not carry a dose, a route, a population or
   an evidence claim, and a record's own group does not move it between rows. */
t('board membership comes from the catalog, not from a record group',
  (() => {
    const CAT0 = require(REPO + '/induction-catalog.js');
    const lido = CC.byId('drug.lidocaine-iv');
    const row  = CAT0.rows.find(r => r.members.some(m => m.canonicalId === 'drug.lidocaine-iv'));
    /* filed under analgesia, placed in the premedication row, and the row it
       is placed in is the one the catalog names */
    return lido.group === 'analgesia' && row && row.key === 'premedication';
  })(),
  { group: CC.byId('drug.lidocaine-iv').group });

/* THE CATALOG ITSELF */
const CAT = require(REPO + '/induction-catalog.js');
const CATSRC = read('induction-catalog.js');
/* FOUR ROWS OF FOUR BECAME FIVE ROWS, THE FIFTH OF THREE. The volatile
   induction row is the addition, and it is the only row carrying a
   `strategy` key: it is drawn under the inhalational approach and under no
   other. The order of the first sixteen slots is unchanged, which is what
   this assertion has always been protecting. */
t('the display catalog exists and declares five rows',
  !!CAT && (CAT.rows||[]).length === 5, (CAT.rows||[]).map(r => r.key));
/* THE APPROVED COCKPIT IS FOUR BY FOUR, AND THIS IS THE FROZEN ORDER.
   Two membership decisions have been reversed to get here, and both were
   composition: morphine left the analgesia row in e5e7c43 and is back;
   dexmedetomidine left the fourth hypnosis slot in 81a19d7 and is back,
   with thiopental leaving the cockpit in its place.

   NEITHER REVERSAL TOUCHED A CLINICAL RECORD, in either direction. Morphine
   and dexmedetomidine were never edited to justify removing them, and
   thiopental is not edited now to justify removing it: its reviewed
   4-6 mg/kg induction dose, its reference row and its search entry are all
   intact and asserted below. This file is the one place board membership is
   decided, which is exactly why a change here must never reach
   clinical-index.js.

   THE COCKPIT IS FOUR WIDE IN ALL FOUR CLINICAL ROWS and no agent was
   invented to make it so — every one of the nineteen slots names a record
   that already existed. */
t('...nineteen slots in the frozen order, the volatile row last',
  CAT.rows.map(r => r.members.length).join() === '4,4,4,4,3' &&
  CAT.rows.reduce((a,r) => a.concat(r.members.map(m => m.key)), []).join() ===
  ['midazolam','lidocaine-iv','atropine','glycopyrrolate',
   'fentanyl','remifentanil','alfentanil','morphine',
   'propofol','etomidate','ketamine','dexmedetomidine',
   'rocuronium','atracurium','mivacurium','suxamethonium',
   'sevoflurane','desflurane','isoflurane'].join(),
  CAT.rows.reduce((a,r) => a.concat(r.members.map(m => m.key)), []));
/* THE COCKPIT REGRESSION GUARD. The four clinical rows are four wide, by
   name, in order. This is the assertion that would have caught the board
   drifting to 4/3/4/4 without anyone deciding it should. */
t('...the four clinical rows are exactly four agents each',
  CAT.rows.filter(r => !r.strategy).map(r => r.members.length).join() === '4,4,4,4',
  CAT.rows.filter(r => !r.strategy).map(r => r.key + ':' + r.members.length));
t('...analgesia is fentanyl / remifentanil / alfentanil / morphine',
  CAT.rows.find(r => r.key === 'analgesia').members.map(m => m.key).join() ===
  'fentanyl,remifentanil,alfentanil,morphine',
  CAT.rows.find(r => r.key === 'analgesia').members.map(m => m.key));
t('...hypnosis is propofol / etomidate / ketamine / dexmedetomidine',
  CAT.rows.find(r => r.key === 'hypnosis').members.map(m => m.key).join() ===
  'propofol,etomidate,ketamine,dexmedetomidine',
  CAT.rows.find(r => r.key === 'hypnosis').members.map(m => m.key));
/* THIOPENTAL IS NOT A COCKPIT CARD. This says nothing about whether the
   application holds thiopental — it does, and the next assertions prove it.
   It says only that it is not one of the four hypnosis slots. */
t('...and thiopental is NOT in the cockpit hypnosis row',
  CAT.rows.find(r => r.key === 'hypnosis')
     .members.every(m => m.key !== 'thiopental' &&
                         m.canonicalId !== 'drug.thiopental'),
  CAT.rows.find(r => r.key === 'hypnosis').members.map(m => m.key));
t('...while thiopental keeps its record, its dose and its search entry',
  !!CC.byId('drug.thiopental') &&
  CC.isPublishable(CC.byId('drug.thiopental')) &&
  (CC.byId('drug.thiopental').doses || []).length >= 1 &&
  CC.search('Thiopental').some(r => ((r.item||r).id) === 'drug.thiopental'),
  { doses:(CC.byId('drug.thiopental').doses||[]).length });
t('...every canonicalId it names resolves to a real record',
  CAT.rows.every(r => r.members.every(m => !m.canonicalId || !!CC.byId(m.canonicalId))),
  CAT.rows.reduce((a,r) => a.concat(r.members.filter(m =>
    m.canonicalId && !CC.byId(m.canonicalId)).map(m => m.canonicalId)), []));
t('...and a member with no record carries a name and a colour, nothing more',
  CAT.rows.every(r => r.members.every(m => m.canonicalId ||
    (typeof m.name === 'string' && typeof m.visualClass === 'string'))) &&
  CAT.rows.every(r => r.members.every(m =>
    Object.keys(m).every(k =>
      ['key','canonicalId','name','visualClass'].indexOf(k) >= 0))),
  CAT.rows.reduce((a,r) => a.concat(r.members.map(m => Object.keys(m).join('+'))), []));
/* The colour a display member is given must be a real class colour, so the
   board cannot invent a hue that means nothing. */
t('...and that colour is one ClinicalContent already defines',
  CAT.rows.every(r => r.members.every(m => !m.visualClass || !!CC.PCLASS[m.visualClass])),
  CAT.rows.reduce((a,r) => a.concat(r.members.filter(m =>
    m.visualClass && !CC.PCLASS[m.visualClass]).map(m => m.visualClass)), []));

/* THE FILE MAY NOT ACQUIRE MEDICINE. Comments are stripped first — this file
   explains at length what it must not contain, and the prohibition is about
   the data, not the prose. */
{
  const data = code(CATSRC);
  const banned = ['mg/kg','mcg/kg','\\bmg\\b','\\bmcg\\b','\\bdose','\\broute',
                  'concentration','\\bprep','warning','contraindicat','age[Bb]and',
                  'population','\\brsi dose','recommend','\\bunit\\b','\\bmL\\b'];
  /* IV and IM are ROUTES in capitals; "lidocaine-iv" is an identifier the
     canonical model already uses, so the route check is case-sensitive. */
  const hits = banned.filter(w => new RegExp(w, 'i').test(data))
    .concat(['\\bIV\\b','\\bIM\\b','\\bPO\\b'].filter(w => new RegExp(w).test(data)));
  t('the display catalog contains no clinical vocabulary', hits.length === 0, hits);
  t('...and no numeric literal at all', !/[0-9]/.test(data.replace(/\s/g,'')),
    (data.match(/[0-9][^\s]*/g) || []).slice(0,6));
}

/* THE COMPOSER READS BOTH, AND ASKS EACH ONE THE RIGHT QUESTION. */
{
  const IND = code(read('induction.js'));
  t('induction.js takes its composition from the catalog',
    /InductionCatalog/.test(IND));
  t('...and still takes every dose from ClinicalContent',
    !/mg\/kg|mcg\/kg/.test(IND.replace(/'[^']*'/g, "''")) === true ||
    !/doses\s*:\s*\[/.test(IND));
  t('...and clinical-index.js declares no board composition',
    !/INDUCTION_PLAN/.test(code(read('clinical-index.js'))));
}

/* ── THE FOURTH HYPNOSIS SLOT ────────────────────────────────────────────
   It has changed hands three times and every swap was composition.
   Dexmedetomidine held it, 81a19d7 gave it to thiopental, and the approved
   cockpit gives it back to dexmedetomidine.

   THE CARD READS A COVERAGE STATE AND THAT IS THE ACCEPTED OUTCOME.
   Dexmedetomidine's reviewed authority is a procedural and ICU sedation
   infusion — a maintenance rate for a sedated patient — so an induction
   board can only report that it holds no induction dose for it. The board
   offers the agent; the model refuses to borrow the sedation rate to fill
   the cell. Both halves are asserted, here and below.

   THIOPENTAL IS REMOVED FROM A BOARD, NOT FROM THE APPLICATION: its
   reviewed record, its dose, its reference row and its search entry are all
   untouched, exactly as dexmedetomidine's were while it was the one off the
   board. That symmetry is the whole point of this file existing. */
t('the board names dexmedetomidine, not thiopental, in the fourth hypnosis slot',
  (() => { const hyp = CAT.rows.find(r => r.key === 'hypnosis');
    return hyp.members[3].key === 'dexmedetomidine' &&
           hyp.members[3].canonicalId === 'drug.dexmedetomidine' &&
           hyp.members.every(m => m.key !== 'thiopental'); })(),
  CAT.rows.find(r => r.key === 'hypnosis').members.map(m => m.key));
t('...and thiopental keeps everything except the board slot',
  !!CC.byId('drug.thiopental') &&
  (CC.byId('drug.thiopental').doses||[]).length >= 1 &&
  CC.isPublishable(CC.byId('drug.thiopental')) &&
  CC.search('Thiopental').some(r => ((r.item||r).id) === 'drug.thiopental'),
  { doses:(CC.byId('drug.thiopental').doses||[]).length });
/* WAS: doses.length === 1 — "the board slot gave it nothing". It still
   gives it nothing, and that is the claim: the two loading rows it has since
   gained came from the LABEL through the evidence process, not from being
   placed on a board. What proves it is that the row the board change found
   there is still untouched, which is asserted above. */
t('...and dexmedetomidine gained nothing from the board slot itself',
  !!CC.byId('drug.dexmedetomidine') &&
  CC.isPublishable(CC.byId('drug.dexmedetomidine')) &&
  (CC.byId('drug.dexmedetomidine').doses||[])
    .filter(x => !x.evidence).length === 1,
  { doses:(CC.byId('drug.dexmedetomidine').doses||[]).length,
    unsourced:(CC.byId('drug.dexmedetomidine').doses||[]).filter(x => !x.evidence).length });

/* ── THE HYPNOSIS ROW HAS NO UNPHASED TIER ──────────────────────────────
   The unphased tier matches any record that declares no context, and
   dexmedetomidine's is a sedation infusion — a maintenance rate for a sedated
   patient. In the hypnosis slot of an induction board that number reads as
   the dose that induces this patient. The row asks for an induction dose or
   nothing, at every weight and in both techniques. */
t('the hypnosis row asks for an induction dose and nothing else',
  (() => { const hyp = code(read('induction.js')).match(/hypnosis:\[[^\]]*\]/g) || [];
    return hyp.length >= 4 && hyp.every(x => !/L\b|legacy|LEGACY|unphased/.test(x)); })(),
  (code(read('induction.js')).match(/hypnosis:\[[^\]]*\]/g) || []).join(' '));
t('...so an adult gets no dexmedetomidine number from it',
  (() => { const r = ctxRow('drug.dexmedetomidine', 75, ADULT_ASA, ['induction']);
    return r && r.withheld === true && r.val === '' && r.doseNum === '' &&
      !/0\.2|0\.7|mcg\/kg\/h|Sedation/i.test(JSON.stringify(r)); })(),
  ctxRow('drug.dexmedetomidine', 75, ADULT_ASA, ['induction']).coverage);
t('...nor under a rapid sequence, which adds a phase but no tier',
  (() => { const r = ctxRow('drug.dexmedetomidine', 75, ADULT_ASA, ['rsi','induction']);
    return r && r.withheld === true &&
      !/0\.2|0\.7|mcg\/kg\/h/i.test(JSON.stringify(r)); })());
t('...nor a child',
  (() => { const r = ctxRow('drug.dexmedetomidine', 15, CHILD, ['induction']);
    return r && r.withheld === true && r.val === '' &&
      !/0\.2|0\.7|mcg\/kg\/h/i.test(JSON.stringify(r)); })());
/* NOT DELETED — the record answers its own question exactly as it always did,
   which is the difference between narrowing a board and editing a dataset. */
t('...while the sedation record still answers in its own context',
  (() => { const r = ctxRow('drug.dexmedetomidine', 75, ADULT_ASA, [LEG]);
    /* An eligible row carries no `withheld` key at all, so the test is the
       absence of withholding rather than a false stored on the row. */
    return r && !r.withheld && r.val === '0.2–0.7' &&
      r.unit === 'mcg/kg/h' && /Sedation/.test(r.use); })(),
  ctxRow('drug.dexmedetomidine', 75, ADULT_ASA, [LEG]).use + ' = ' +
  ctxRow('drug.dexmedetomidine', 75, ADULT_ASA, [LEG]).val);
/* AND THE THREE AGENTS BESIDE IT ARE UNAFFECTED: their records declare the
   induction phase, so narrowing the question changes none of their answers. */
/* WAS: ...and etomidate does not exist. It does now, with a reviewed
   induction record, so the assertion says what it always meant — the three
   hypnotics beside dexmedetomidine declare the induction phase, so narrowing
   the question to that phase changes none of their answers. */
t('...and propofol, ketamine and etomidate are unchanged by the narrowing',
  ctxRow('drug.propofol', 75, ADULT_ASA, ['induction']).doseNum === '2–2.5' &&
  ctxRow('drug.propofol', 15, P(true, yrs(3), 'II'), ['induction']).doseNum === '2.5–3.5' &&
  ctxRow('drug.ketamine', 75, ADULT_ASA, ['induction']).doseNum === '1–4.5' &&
  ctxRow('drug.etomidate', 75, ADULT_ASA, ['induction']).doseNum === '0.2–0.6',
  ctxRow('drug.etomidate', 75, ADULT_ASA, ['induction']).doseNum);
/* The premedication and analgesia rows keep the tier: without it midazolam,
   morphine and the legacy fentanyl row would print a coverage line while the
   reference beside them printed a dose. */
/* Read off the table now rather than off the fall-through return. What must
   remain true is that premedication and analgesia keep a legacy tier —
   without it the plan prints a coverage line for midazolam and morphine
   while the reference beside it prints their dose. */
/* WAS: premedication AND analgesia keep the unphased tier. Analgesia lost
   it: the tier was the last thing standing between an intubation plan and
   fentanyl's unreviewed 1-3 mcg/kg adult row, once the reviewed row was
   scoped away from controlled-airway questions. Premedication keeps it, and
   midazolam is why — without it the plan prints a coverage line while the
   reference beside it prints the dose. */
t('...and premedication keeps the unphased tier it needs',
  (() => { const IND = code(read('induction.js'));
    const pre = IND.match(/premedication:\[[^\]]*\]/g) || [];
    const ana = IND.match(/analgesia:\[[^\]]*\]/g) || [];
    return pre.length >= 4 && pre.every(x => /L\b/.test(x)) &&
           ana.length >= 4 && ana.every(x => !/L\b/.test(x)); })() &&
  !ctxRow('drug.midazolam', 75, ADULT_ASA, ['induction', LEG]).withheld,
  (code(read('induction.js')).match(/analgesia:\[[^\]]*\]/g) || []).join(' '));
/* And the row it was protecting against is still unreachable: fentanyl
   answers from its reviewed induction record, never from the unphased one. */
t('...while no strategy context reaches the unreviewed adult fentanyl row',
  ['induction', 'rsi,induction', 'tiva,infusion,induction'].every(spec =>
    !/1.{0,3}3\s*mcg\/kg/.test(
      ctxRow('drug.fentanyl', 75, ADULT_ASA, spec.split(',')).doseRule || '')),
  ['induction', 'rsi,induction', 'tiva,infusion,induction'].map(spec =>
    spec + ':' + ctxRow('drug.fentanyl', 75, ADULT_ASA, spec.split(',')).doseRule));

/* AN ALPHA-2 AGONIST IS NOT A CONVENTIONAL HYPNOTIC, and the colour says so
   without any dose moving. */
t('the alpha-2 class exists and dexmedetomidine carries it',
  !!CC.PCLASS.alpha2 && CC.PCLASS.alpha2.color === '#B39DDB' &&
  CC.byId('drug.dexmedetomidine').pclass === 'alpha2',
  { pclass:CC.byId('drug.dexmedetomidine').pclass, colour:CC.PCLASS.alpha2 &&
    CC.PCLASS.alpha2.color });
/* Lavender, not the vasopressor violet: far enough apart in CIELAB that no
   one has to tell them apart by memory. */
t('...and it is separable from every colour already in the palette',
  (() => {
    const hex = h => h.replace('#','').match(/../g).map(v => parseInt(v,16));
    const lin = c => { c /= 255; return c <= 0.04045 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4); };
    const lab = h => { const [r,g,b] = hex(h).map(lin);
      const X = (0.4124*r+0.3576*g+0.1805*b)/0.95047, Y = 0.2126*r+0.7152*g+0.0722*b,
            Z = (0.0193*r+0.1192*g+0.9505*b)/1.08883;
      const f = t2 => t2 > 0.008856 ? Math.cbrt(t2) : (7.787*t2 + 16/116);
      return [116*f(Y)-16, 500*(f(X)-f(Y)), 200*(f(Y)-f(Z))]; };
    const dE = (a,b) => { const A2 = lab(a), B2 = lab(b);
      return Math.sqrt(A2.reduce((s2,v,i) => s2 + (v-B2[i])*(v-B2[i]), 0)); };
    const mine = CC.PCLASS.alpha2.color;
    const others = Object.keys(CC.PCLASS).filter(k => k !== 'alpha2')
      .map(k => dE(mine, CC.PCLASS[k].color));
    return Math.min.apply(null, others) > 12; })(),
  'lavender #B39DDB against vasopressor #C79BFF');
/* THE RECORD ITSELF IS UNTOUCHED. Colour is display metadata; this is the
   sentence that proves the dose, the route and the population did not move
   when the colour did. */
t('...and the sedation-infusion record is exactly what it was',
  (() => { const d = CC.byId('drug.dexmedetomidine');
    const rate = (d.doses || []).filter(x => x.unit === 'mcg/kg/h');
    return d.group === 'induction' && rate.length === 1 &&
      rate[0] === d.doses[0] &&
      rate[0].label === 'Sedation' && rate[0].route === 'IV' &&
      rate[0].low === 0.2 && rate[0].high === 0.7 &&
      rate[0].population === 'adult' &&
      rate[0].phase === undefined && rate[0].evidence === undefined &&
      rate[0].populationClass === undefined &&
      d.provenance.state === 'existing-unchanged'; })(),
  JSON.stringify(CC.byId('drug.dexmedetomidine').doses[0]));
/* AND IT IS STILL REACHABLE. A class the reference has no chip for would have
   left it findable only through All and search. */
t('...and the reference still files it under Hypnotics',
  /DREF_MERGE = \{[^}]*alpha2:\s*'induction'/.test(code(read('engine.html'))),
  'the chip is the filter; the badge is the class');
/* A CHILD GETS NO NUMBER FOR IT, before and after the move alike. */
t('...and a child still gets no dexmedetomidine number',
  (() => { const r = ctxRow('drug.dexmedetomidine', 15, CHILD, ['induction', LEG]);
    return r && r.withheld === true && r.val === '' &&
      !/0\.2|0\.7/.test(JSON.stringify(r)); })(),
  ctxRow('drug.dexmedetomidine', 15, CHILD, ['induction', LEG]).coverage);

/* THE REVIEWED RECORDS ARE UNCHANGED BY ALL OF THIS. */
t('the reviewed agents still resolve exactly as before',
  ctxRow('drug.propofol', 70, ADULT_ASA, ROUTINE_HYP).doseNum === '2–2.5' &&
  ctxRow('drug.rocuronium', 70, ADULT_ASA, RSI_NMB).doseNum === '0.6–1.2' &&
  ctxRow('drug.rocuronium', 15, CHILD, ROUTINE_NMB).doseNum === '0.6' &&
  ctxRow('drug.suxamethonium', 70, ADULT_ASA, ROUTINE_NMB).doseNum === '0.3–1.1');

/* ═══════════════════════════════════════════════════════════════════════════
   16. A NON-ZERO DOSE NEVER PRINTS AS ZERO
   ───────────────────────────────────────────────────────────────────────────
   THE INVARIANT: if the arithmetic for this patient produces a positive
   amount, the number on the screen is not zero.

   It was not held. fmtNum() gave at most one decimal place below 1, which was
   sufficient only because every record in the file carried a per-kg value of
   at least 0.02 mg/kg. Glycopyrrolate's reviewed 0.004 mg/kg is five times
   smaller, and a 10 kg child's 0.04 mg was printed as the string "0" — while
   every paediatric weight from 15 to 30 kg printed the same "0.1" for a
   two-fold span of real doses.

   These assertions are deliberately NOT written about glycopyrrolate. They
   sweep every publishable weight-scaled record at every weight its own
   population and applicability rules admit, so the next record whose dose is
   smaller than anything here today cannot reintroduce the defect quietly.
   ═════════════════════════════════════════════════════════════════════════ */
console.log('\n16. A POSITIVE DOSE NEVER RENDERS AS ZERO');

/* Weight paired with an age a patient of that weight could actually have —
   a dose is only judged where the model would really serve it. The lightest
   entries are extreme-preterm: a clinical engine can be handed 500 g. */
const PRECISION_PATIENTS = [
  { wt:0.5, age:{value:1,unit:'days'} },   { wt:0.75, age:{value:1,unit:'days'} },
  { wt:1,   age:{value:2,unit:'days'} },   { wt:1.5,  age:{value:1,unit:'weeks'} },
  { wt:2,   age:{value:2,unit:'weeks'} },  { wt:3,    age:{value:1,unit:'days'} },
  { wt:4,   age:{value:1,unit:'months'} }, { wt:5,    age:{value:4,unit:'months'} },
  { wt:7,   age:{value:8,unit:'months'} }, { wt:10,   age:{value:1,unit:'years'} },
  { wt:12,  age:{value:2,unit:'years'} },  { wt:15,   age:{value:3,unit:'years'} },
  { wt:16,  age:{value:4,unit:'years'} },  { wt:20,   age:{value:6,unit:'years'} },
  { wt:25,  age:{value:8,unit:'years'} },  { wt:30,   age:{value:10,unit:'years'} },
  { wt:40,  age:{value:12,unit:'years'} }, { wt:50,   age:{value:14,unit:'years'} },
  { wt:60,  age:{value:25,unit:'years'} }, { wt:70,   age:{value:40,unit:'years'} },
  { wt:77,  age:{value:77,unit:'years'} }, { wt:90,   age:{value:55,unit:'years'} },
  { wt:110, age:{value:45,unit:'years'} }, { wt:150,  age:{value:35,unit:'years'} }
];
/* the same predicate the formatter uses for "an explicit instruction" */
const isPrecision = d => typeof d === 'number' && isFinite(d) &&
                         d >= 0 && d === Math.floor(d);
const precisionPop = p => {
  const yrs = p.age.unit === 'years'  ? p.age.value
            : p.age.unit === 'months' ? p.age.value / 12
            : p.age.unit === 'weeks'  ? p.age.value / 52
            :                           p.age.value / 365;
  const peds = yrs < 16;
  return { pediatric:peds, adult:!peds, age:p.age, asa:'II' };
};
{
  const zeros = [], collapsed = [];
  let evaluated = 0;
  CC.DRUGS.forEach(d => {
    if (!CC.isPublishable(d)) return;
    (d.doses||[]).forEach(x => {
      if (!CC.isDosePublishable(d, x)) return;
      if (!x.basisWeight) return;
      if (/\/kg\/(min|h|hr)$/.test(x.unit || '')) return;   /* a rate is set on a pump */
      PRECISION_PATIENTS.forEach(p => {
        const el = CC.doseEligibility(x, precisionPop(p), d);
        if (!el || !el.eligible) return;                    /* not served here */
        evaluated++;
        [x.low, x.high, x.value].forEach(v => {
          if (v == null) return;
          const raw = v * p.wt;
          if (raw <= 0) return;
          const shown = Number(CC.fmtNum(raw, x.decimals));
          const where = d.id + ' ' + (x.label || x.phase) + ' @' + p.wt + 'kg';
          if (shown === 0) { zeros.push(where + ' raw ' + raw); return; }
          /* AND IT IS NOT MERELY NON-ZERO. A number kept only to the point
             where it stops being zero would still be wrong; two significant
             digits keeps the printed value within 5% of the arithmetic.

             BELOW 10. The cliff used to be at 1, which meant a 2 kg neonate's
             1.2 mg of rocuronium printed "1 mg" — a sixth of the dose gone —
             and 5.25 mg of mivacurium printed "5 mg". Those are ordinary
             doses for small patients, not edge cases. At 10 and above the
             whole-number rendering is unchanged and cannot cost more than
             half a unit, so the band this asserts is (0, 10).

             A record carrying an EXPLICIT decimals is exempt: that is a
             reviewed instruction about how this dose should read, and
             overruling it here would be this test rewriting clinical
             presentation on its own authority. */
          if (raw < 10 && !isPrecision(x.decimals) &&
              Math.abs(shown - raw) / raw > 0.05)
            collapsed.push(where + ' raw ' + (+raw.toFixed(5)) + ' shown ' + shown);
        });
      });
    });
  });
  t('every publishable weight-scaled dose was judged where it is served',
    evaluated > 200, evaluated + ' patient-applicable dose renderings');
  t('THE INVARIANT: a positive calculated dose never renders as zero',
    zeros.length === 0, zeros.slice(0, 6));
  /* decimals:1 is an explicit instruction and is allowed to be coarse; the
     default policy is not. */
  t('...and below 10, without an explicit precision, it stays within 5%',
    collapsed.length === 0, collapsed.slice(0, 6));
}

/* THE FORMATTER ITSELF, not only through a rendered dose. */
{
  const F = CC.fmtNum;
  const eq = (n, dec, want) => String(F(n, dec)) === String(want);
  t('fmtNum keeps two significant digits below 1',
    eq(0.002, undefined, 0.002) && eq(0.012, undefined, 0.012) &&
    eq(0.04, undefined, 0.04)   && eq(0.06, undefined, 0.06) &&
    eq(0.12, undefined, 0.12)   && eq(0.24, undefined, 0.24),
    [0.002,0.012,0.04,0.06,0.12,0.24].map(n => n + '->' + F(n)));
  /* THE CLIFF IS AT 10. Between 1 and 10 the amounts are ordinary doses for
     small patients, and whole numbers cost up to a sixth of them. */
  t('...and keeps them all the way up to 10',
    eq(0.45, undefined, 0.45) && eq(0.95, undefined, 0.95) &&
    eq(1.2, undefined, 1.2)   && eq(1.25, undefined, 1.3) &&
    eq(4.8, undefined, 4.8)   && eq(9.6, undefined, 9.6),
    [0.45,0.95,1.2,1.25,4.8,9.6].map(n => n + '->' + F(n)));
  t('...and every one of those is within 5% of the arithmetic',
    [0.04,0.45,0.95,1.2,1.25,4.8,9.6]
      .every(n => Math.abs(Number(F(n)) - n) / n <= 0.05),
    [0.04,0.45,0.95,1.2,1.25,4.8,9.6]
      .map(n => n + ': ' + (Math.abs(Number(F(n))-n)/n*100).toFixed(1) + '%'));
  /* AT 10 AND ABOVE, NOTHING MOVED. */
  t('...while 10 and above keep the existing whole-number policy',
    eq(10.4, undefined, 10) && eq(15.4, undefined, 15) &&
    eq(30.8, undefined, 31) && eq(115.5, undefined, 116),
    [10.4,15.4,30.8,115.5].map(n => n + '->' + F(n)));
  t('...down to neonatal magnitudes',
    eq(0.003, undefined, 0.003) && eq(0.0001, undefined, 0.0001),
    [0.003, 0.0001].map(n => n + '->' + F(n)));
  t('...and exact zero is still zero',
    eq(0, undefined, 0) && eq(0, 1, 0) && eq(0, 3, 0));
  t('...and large amounts are unchanged whole numbers',
    eq(77, undefined, 77) && eq(115.5, undefined, 116) &&
    eq(338.25, undefined, 338), [77,115.5,338.25].map(n => n + '->' + F(n)));
  /* AN EXPLICIT PRECISION IS AN INSTRUCTION, AND IT WINS. The four records
     carrying decimals:1 print exactly what they printed before. */
  t('an explicit decimals is honored for any non-negative integer',
    eq(0.1234, 0, 0) && eq(1.6, 0, 2) && eq(0.06, 2, 0.06) &&
    eq(0.0123, 3, 0.012) && eq(2.34567, 2, 2.35));
  t('...and decimals:1 is byte-identical to what it always was',
    [[0.15,0.2],[0.25,0.3],[0.06,0.1],[0.12,0.1],[1.25,1.3],[7.5,7.5],[0.75,0.8]]
      .every(p => eq(p[0], 1, p[1])));
  t('...so no trailing zero ever reaches the string',
    !/0$/.test(String(F(0.040))) && String(F(2, 2)) === '2',
    [String(F(0.040)), String(F(2,2))]);
}

/* THE RECORD THAT EXPOSED IT, at the weights that were wrong. */
{
  const g = CC.byId('drug.glycopyrrolate');
  const peds = g.doses.find(x => x.population === 'paediatric' && x.basisWeight);
  const im   = g.doses.find(x => x.route === 'IM' && x.basisWeight);
  const at = (dose, wt) => CC.renderDose(dose, wt).val;
  const WANT = [[3,'0.012'], [10,'0.04'], [15,'0.06'], [24,'0.096']];   /* below the 0.1 mg ceiling */
  t('glycopyrrolate 0.004 mg/kg prints the dose, in BOTH weight-scaled records',
    !!peds && !!im && peds.value === 0.004 && im.value === 0.004 &&
    WANT.every(w => at(peds, w[0]) === w[1] && at(im, w[0]) === w[1]),
    WANT.map(w => w[0] + 'kg=' + at(peds, w[0])).join(' '));
}

/* ── THE ANALGESIA ROW HAS NO GENERIC FALLBACK ──────────────────────────
   Two agents used to be answered by the unphased tier under this row, and
   neither answer was about induction. Fentanyl's was an unreviewed 1-3
   mcg/kg adult range no source states; morphine's is a POSTOPERATIVE
   analgesia dose. The tier is gone, and the rule is a property of the
   CONTEXT — not of either drug. Nothing below names a drug to protect it;
   the two are named only to prove the rule reaches them.                  */
console.log('\n17d. NO GENERIC FALLBACK UNDER ANALGESIA');
{
  const CTX = { iv:['induction'], rsi:['rsi','induction'],
                inhalational:['induction'], tiva:['tiva','infusion','induction'] };
  /* 1 · FENTANYL ANSWERS NOW, AND FROM THE RIGHT ROW. It holds a reviewed
     induction record — 0.5-2 mcg/kg, a clinical reference rather than a
     label — so the question is no longer whether a figure appears but WHICH
     row produced it. Neither of the two rows this block was written to keep
     out may be the answer: not the unreviewed 1-3 mcg/kg, and not the
     spontaneous-respiration 50-200 mcg, which is scoped to a patient who is
     breathing while every one of these strategies selects a blocker. */
  t('  Fentanyl     answers every strategy analgesia context',
    Object.keys(CTX).every(k => ctxRow('drug.fentanyl', 75, ADULT_ASA, CTX[k]).withheld !== true),
    Object.keys(CTX).map(k => k + ':' + ctxRow('drug.fentanyl', 75, ADULT_ASA, CTX[k]).val));
  t('  ...from the reviewed induction record, 0.5-2 mcg/kg',
    Object.keys(CTX).every(k => {
      const r = ctxRow('drug.fentanyl', 75, ADULT_ASA, CTX[k]);
      return /0\.5.{0,3}2\s*mcg\/kg/.test(r.doseRule || ''); }),
    Object.keys(CTX).map(k => k + ':' + ctxRow('drug.fentanyl', 75, ADULT_ASA, CTX[k]).doseRule));
  t('  ...never the unreviewed 1-3 mcg/kg row',
    Object.keys(CTX).every(k => !/1.{0,3}3\s*mcg\/kg/
      .test(ctxRow('drug.fentanyl', 75, ADULT_ASA, CTX[k]).doseRule || '')),
    Object.keys(CTX).map(k => k + ':' + ctxRow('drug.fentanyl', 75, ADULT_ASA, CTX[k]).doseRule));
  t('  ...and never the spontaneous-respiration 50-200 mcg row',
    Object.keys(CTX).every(k => !/50.{0,3}200/
      .test(JSON.stringify(ctxRow('drug.fentanyl', 75, ADULT_ASA, CTX[k])))),
    Object.keys(CTX).map(k => k + ':' + ctxRow('drug.fentanyl', 75, ADULT_ASA, CTX[k]).val));
  t('  ...while that row is still reachable in its own context',
    /50.{0,3}200/.test(ctxRow('drug.fentanyl', 75, ADULT_ASA,
      ['spontaneous-respiration']).val || ''),
    ctxRow('drug.fentanyl', 75, ADULT_ASA, ['spontaneous-respiration']).val);

  /* 2 · MORPHINE STILL ANSWERS NOTHING HERE, and is no longer on the board
     to ask. Both facts matter: the context rule would withhold it even if it
     were, and the catalog no longer offers a card that could only report a
     gap. */
  t('  Morphine     is withheld under every strategy analgesia context',
    Object.keys(CTX).every(k => ctxRow('drug.morphine', 75, ADULT_ASA, CTX[k]).withheld === true),
    Object.keys(CTX).map(k => k + ':' +
      (ctxRow('drug.morphine', 75, ADULT_ASA, CTX[k]).withheld ? 'withheld'
        : ctxRow('drug.morphine', 75, ADULT_ASA, CTX[k]).val)));
  t('  ...and its postoperative figure appears in none of them',
    Object.keys(CTX).every(k => !/0\.05|0\.1/
      .test(JSON.stringify(ctxRow('drug.morphine', 75, ADULT_ASA, CTX[k])))),
    Object.keys(CTX).map(k => k + ':' + ctxRow('drug.morphine', 75, ADULT_ASA, CTX[k]).coverage));
  /* 5 · The records are untouched and still reachable where they belong. */
  t('  the postoperative morphine record still exists and is publishable',
    (() => { const d = CC.byId('drug.morphine');
      const x = (d.doses || [])[0];
      return !!x && /Postoperative/i.test(x.label) && CC.isDosePublishable(d, x); })(),
    (CC.byId('drug.morphine').doses || []).map(x => x.label));
  t('  ...and the FULL drug reference scope still admits it',
    (() => { const dref = /dref:\s*\{[^}]*groups:\s*(null)/.exec(ENGC);
      return !!dref; })(), 'groups:null — every canonical group');
  t('  ...as does the unreviewed adult fentanyl row, unchanged',
    (() => { const d = CC.byId('drug.fentanyl');
      const x = (d.doses || []).find(y => !y.phase);
      return !!x && x.low === 1 && x.high === 3 && !x.evidence &&
             CC.isDosePublishable(d, x); })(),
    (CC.byId('drug.fentanyl').doses || []).map(x => (x.phase || '(unphased)')));
  /* 3 · Both are board members on the approved cockpit. Fentanyl fills its
         card from the reviewed induction record; morphine reports that it
         holds none, which is the point of the assertions above — the row
         offers four opioids and the model answers honestly for each. */
  t('  fentanyl and morphine are both board members',
    (() => { const members = (CAT.rows || []).reduce((a, r) =>
        a.concat((r.members || []).map(m => m.canonicalId)), []);
      return members.indexOf('drug.fentanyl') >= 0 &&
             members.indexOf('drug.morphine') >= 0; })(),
    (CAT.rows || []).find(r => r.key === 'analgesia').members.map(m => m.key));
  /* WAS: every agent on the row answers an induction context — true only
     while the row held three agents that all had one. The approved row holds
     four, and the claim that matters is not that every card has a number but
     that no card has the WRONG number. So: the three with a reviewed
     induction dose answer, and morphine is withheld rather than borrowing
     its postoperative one. */
  t('  ...the three opioids with a reviewed induction dose answer',
    ['drug.fentanyl','drug.remifentanil','drug.alfentanil']
      .every(id => ctxRow(id, 75, ADULT_ASA, ['induction']).withheld !== true),
    ['drug.fentanyl','drug.remifentanil','drug.alfentanil']
      .map(id => id + ':' + (ctxRow(id, 75, ADULT_ASA, ['induction']).val || 'withheld')));
  t('  ...and morphine is withheld on that row, not answered from elsewhere',
    ctxRow('drug.morphine', 75, ADULT_ASA, ['induction']).withheld === true,
    (CAT.rows || []).find(r => r.key === 'analgesia').members
      .map(m => m.key + ':' + ctxRow(m.canonicalId, 75, ADULT_ASA, ['induction']).val));
  /* THE RULE IS IN THE CONTEXT TABLE, NOT IN A DRUG CHECK. */
  t('  and no analgesia context anywhere carries the legacy tier',
    (() => { const ana = code(read('induction.js')).match(/analgesia:\[[^\]]*\]/g) || [];
      return ana.length >= 4 && ana.every(x => !/L\b|legacy|LEGACY|unphased/.test(x)); })(),
    (code(read('induction.js')).match(/analgesia:\[[^\]]*\]/g) || []).join(' '));
  t('  ...and no drug id appears in the strategy-context table at all',
    !/drug\./.test((/function strategyContexts\(\)\{[\s\S]*?\n  \}/
      .exec(code(read('induction.js'))) || [''])[0]),
    'the rule is context-level, not per drug');
}

/* ── A STRATEGY PLAN IS IDS AND CONTEXT NAMES, NEVER A DOSE ──────────────
   The whole safety argument for letting a strategy build a regimen rests on
   this: the plan layer names agents and the phases to ask about, and every
   number still comes out of ClinicalContent through the same selector a
   manual selection uses. A milligram in STRATEGY_PLANS, or a phase table
   that had grown a concentration, would be a second source for a figure
   that already has an owner — and the two would drift.                    */
console.log('\n17b. THE PLAN LAYER CARRIES NO CLINICAL NUMBER');
{
  const IND = read('induction.js');
  const plans = /var STRATEGY_PLANS = \{[\s\S]*?\n  \};/.exec(code(IND));
  const ctxmap = /function strategyContexts\(\)\{[\s\S]*?\n  \}/.exec(code(IND));
  t('STRATEGY_PLANS exists and is drug ids only',
    !!plans && !/\d+(\.\d+)?\s*(mg|mcg|ng|%|mL|g)\b/.test(plans[0]),
    plans ? (plans[0].match(/\d+(\.\d+)?\s*(mg|mcg|ng|%|mL|g)\b/g) || []).join(',') || 'no dose token'
          : 'STRATEGY_PLANS not found');
  t('...and every entry it names is a drug id',
    !!plans && (plans[0].match(/'[^']+'/g) || [])
      .filter(x => !/^'(selected|alternatives|rows|variants|iv|rsi|classic|modified|inhalational|tiva|premedication|analgesia|hypnosis|nmb|volatile)'$/.test(x))
      .every(x => /^'drug\./.test(x)),
    (plans ? (plans[0].match(/'[^']+'/g) || []) : [])
      .filter(x => !/^'drug\./.test(x) && !/^'(selected|alternatives|rows|variants|iv|rsi|classic|modified|inhalational|tiva|premedication|analgesia|hypnosis|nmb|volatile)'$/.test(x)));
  t('...and the strategy-context table names phases, not numbers',
    !!ctxmap && !/\d+(\.\d+)?\s*(mg|mcg|ng|%|mL|g)\b/.test(ctxmap[0]),
    ctxmap ? (ctxmap[0].match(/\d+(\.\d+)?\s*(mg|mcg|ng|%|mL|g)\b/g) || []).join(',') || 'no dose token'
           : 'strategyContexts not found');
  /* TIVA ASKS FOR INFUSION CONTENT AND MUST NOT INVENT IT. The two tiers are
     declared so a reviewed infusion record is answered the day it is
     written; until then they resolve to nothing and the question falls
     through to induction. Neither name may become a number here. */
  t('...TIVA declares its own tiers ahead of induction',
    !!ctxmap && /tiva:\s*\{[\s\S]*?hypnosis:\['tiva', 'infusion', 'induction', P\]/.test(ctxmap[0]),
    'tiva/infusion tiers present, adjunct tier last');
  t('...and no record uses them yet, so nothing is being invented',
    CC.DRUGS.every(d => (d.doses || []).every(x =>
      x.phase !== 'tiva' && x.phase !== 'infusion')),
    CC.DRUGS.reduce((a, d) => a.concat((d.doses || [])
      .filter(x => x.phase === 'tiva' || x.phase === 'infusion')
      .map(x => d.id)), []));
  /* NO TCI MODEL OR TARGET IS NAMED IN THE PLAN LAYER EITHER. */
  t('...and no TCI model or target appears anywhere in the plan layer',
    !!plans && !/Marsh|Schnider|Eleveld|Minto|Paedfusor|Kataria|Ce\b|effect.site/i.test(plans[0]),
    'no model named');
}

/* ── NO UNCITED TCI TARGET IS CLINICIAN-FACING ───────────────────────────
   The TIVA module printed effect-site and plasma targets on three separate
   surfaces — the landing tiles, the reference panel and the inline card —
   with no canonical record behind any of them, and they disagreed with each
   other. They are gone. This fails if any returns, in any of the three.   */
console.log('\n17c. NO UNCITED TCI TARGET');
{
  /* The whole file, not one block: the three surfaces that carried these
     figures sit in different places in it, and a fourth appearing anywhere
     is what this is here to catch. The crisis protocols' adrenaline
     preparation is the one legitimate mcg/mL in the document and is named
     so this cannot be read as asserting the unit never appears. */
  const CeHits = (ENGC.match(/[\d.\u2013-]+\s*(mcg|ng)\/mL/g) || [])
    .filter(x => !/20\s*mcg\/mL/.test(x));   /* adrenaline 1 mg in 50 mL */
  t('no target concentration is left anywhere in the document',
    CeHits.length === 0, CeHits.join(' ; ') || 'none');
  t('...and no manual infusion rate either',
    !/Manual infusion/.test(ENGC) && !/10 → 8 → 6/.test(ENG),
    'no manual infusion row');
  t('...nor a percentage reduction of a target that is not published',
    !/reduce Ce/i.test(ENGC), (ENGC.match(/reduce Ce[^']*/gi) || []).join(' ; '));
  /* The models may still be NAMED — that is not a dose — and the gap has to
     be reported rather than left as an empty heading. */
  t('...while the gap is stated rather than left blank',
    /not reviewed/i.test(ENGC) && /Schnider/.test(ENGC),
    'coverage state present, models still named');
  /* And no canonical record exists that could have justified them. */
  t('...and no propofol infusion or target record exists to justify one',
    (CC.byId('drug.propofol').doses || []).every(x =>
      !/\/h$|\/min$/.test(x.unit || '') && !/mcg\/mL/.test(x.unit || '')),
    (CC.byId('drug.propofol').doses || []).map(x => x.unit).join(','));
}

/* ── THE INDUCTION SAFETY BOUNDARY ───────────────────────────────────────
   WHAT THIS USED TO SAY, AND WHY IT CHANGED. The old rule was a blanket: no
   volatile may be selectable in an induction surface at all, enforced by
   four gates — no induction-phase dose, no board membership, not in the
   reference scope, no plan role. That was the right rule while no volatile
   held an induction record, because the only thing a volatile card could
   have shown was a MAINTENANCE concentration standing where an induction
   dose belongs.

   Sevoflurane holds a reviewed induction record now, from the UK SmPC, and
   it is a titration protocol rather than a concentration: start, increment,
   maximum. So the blanket is replaced by the rule it was standing in for,
   which is narrower and stronger:

     A VOLATILE MAY ENTER THE INDUCTION BOARD ONLY THROUGH A PUBLISHABLE
     INDUCTION-PHASE RECORD, AND A MAINTENANCE-PHASE RECORD MAY NEVER ANSWER
     AN INDUCTION QUESTION.

   The gates below enforce that instead. Two of them are unchanged: the
   induction reference SCOPE still excludes the volatile group, so no
   maintenance concentration reached that surface either, and the board's
   membership is still decided by induction-catalog.js alone.              */
console.log('\n18. THE INDUCTION SAFETY BOUNDARY');

const VOLATILE_IDS = ['drug.sevoflurane','drug.desflurane','drug.isoflurane'];
const INDUCTION_PHASES = ['induction','intubation','rsi','premedication'];

/* A. No publishable induction-phase dose exists on any of the three. This is
      the gate that matters most: the induction selector selects by phase, so
      an empty result here means there is nothing for it to find. */
{
  /* A. THE ONLY INDUCTION-PHASE VOLATILE DOSE IS A REVIEWED ONE, and it is
        the one agent an evidence review was done for. Desflurane and
        isoflurane still hold maintenance records only, so an induction
        question finds nothing on either — which is what a clinician should
        see until someone reviews their induction concentrations too. */
  const inductionDoses = [];
  VOLATILE_IDS.forEach(id => {
    const d = CC.byId(id);
    (d.doses || []).forEach(x => {
      if (INDUCTION_PHASES.indexOf(x.phase) >= 0 && CC.isDosePublishable(d, x))
        inductionDoses.push({ id:id, label:x.label, phase:x.phase,
                              state:(x.evidence || {}).state });
    });
  });
  t('A. every publishable induction-phase volatile dose is REVIEWED',
    inductionDoses.length > 0 &&
    inductionDoses.every(x => x.state === 'reviewed'),
    inductionDoses.map(x => x.id + '/' + x.phase + '/' + x.state));
  t('...and sevoflurane is the only volatile that has one',
    inductionDoses.every(x => x.id === 'drug.sevoflurane'),
    [...new Set(inductionDoses.map(x => x.id))]);
  /* Stated positively as well, so a record that declared no phase at all
     could not slip through by being neither: an unphased volatile dose would
     match the legacy tier and could surface under any question. */
  t('...and every publishable volatile dose declares a phase',
    VOLATILE_IDS.every(id => { const d = CC.byId(id);
      return (d.doses || []).filter(x => CC.isDosePublishable(d, x))
                            .every(x => x.phase === 'maintenance' ||
                                        x.phase === 'induction'); }),
    VOLATILE_IDS.map(id => { const d = CC.byId(id);
      return id + '=[' + (d.doses||[]).map(x => x.phase).join(',') + ']'; }));
  /* THE CROSSING TEST, AT THE MODEL. Neither phase may answer the other's
     question, for any of the three, at any weight. */
  const A2 = CC.patientPopulation({ context:{ adult:true }, age:{ value:42, unit:'years' } });
  t('...and no maintenance row can answer an induction question',
    VOLATILE_IDS.every(id => {
      const d = CC.byId(id);
      const r = CC.doseRowForContext(d, 75, A2, ['induction']);
      if (r.withheld) return true;
      /* A titration carries its figure in the dose column, a range in the
         patient column; compare whichever the row actually printed. */
      const shown = r.doseRule || r.val;
      return (d.doses || []).some(x => x.phase === 'induction' &&
        CC.renderDose(x, 75).val === shown); }),
    VOLATILE_IDS.map(id => id + ':' +
      (CC.doseRowForContext(CC.byId(id), 75, A2, ['induction']).withheld
        ? 'withheld' : 'induction-row')));
  t('...and no induction row can answer a maintenance question',
    VOLATILE_IDS.every(id => {
      const d = CC.byId(id);
      const r = CC.doseRowForContext(d, 75, A2, ['maintenance']);
      if (r.withheld) return true;
      const shown = r.doseRule || r.val;
      return (d.doses || []).some(x => x.phase === 'maintenance' &&
        CC.renderDose(x, 75).val === shown); }),
    VOLATILE_IDS.map(id => id + ':' +
      CC.doseRowForContext(CC.byId(id), 75, A2, ['maintenance']).val));
}

/* B. WAS: "None is a member of the induction board." All three volatiles
      are members now, in a row of their own, and the heading survived the
      rewrite of the assertions underneath it — a comment that contradicts
      the code below it is worse than no comment, because the next reader
      believes it and goes looking for a membership gate that is gone.

      The contract this block actually holds:

        the volatile row exists on the induction board and carries the three
        volatiles;
        it is the only row scoped to a strategy, so it is drawn under the
        inhalational approach and nowhere else;
        at least one member can answer an induction question — sevoflurane,
        through its reviewed induction-phase record;
        desflurane and isoflurane are present as alternatives and their cards
        report coverage, because neither holds such a record;
        and a maintenance-phase row may never answer an induction query,
        which is asserted in both directions in gate A above.

      Membership is still decided by induction-catalog.js alone, separately
      from the phase gate, so both have to be wrong for a maintenance
      concentration to reach an induction surface. */
{
  const CAT = require(REPO + '/induction-catalog.js');
  const members = [];
  (CAT.rows || []).forEach(r => (r.members || []).forEach(m => {
    if (m.canonicalId) members.push(m.canonicalId); }));
  /* B. WAS: no volatile is a member of the induction board. All three are
        now, in a row of their own — and the rule that replaced the blanket
        is asserted here as membership's own precondition: a volatile on the
        board must hold a publishable induction-phase record, or the card it
        draws can only ever report that one is missing. Sevoflurane does;
        desflurane and isoflurane are alternatives in the same row and their
        cards say so. */
  const volMembers = VOLATILE_IDS.filter(id => members.indexOf(id) >= 0);
  t('B. the volatile row exists and holds exactly the three volatiles',
    volMembers.length === 3, volMembers);
  t('...and it is the only row scoped to a strategy',
    (CAT.rows || []).filter(r => r.strategy).length === 1 &&
    (CAT.rows || []).find(r => r.strategy).strategy === 'inhalational',
    (CAT.rows || []).map(r => r.key + ':' + (r.strategy || '-')));
  t('...and at least one of them can actually answer an induction question',
    volMembers.some(id => (CC.byId(id).doses || []).some(x =>
      x.phase === 'induction' && CC.isDosePublishable(CC.byId(id), x))),
    volMembers.map(id => id + ':' + ((CC.byId(id).doses || [])
      .filter(x => x.phase === 'induction').length)));
  t('...and the catalog holds nineteen members, the volatiles last',
    members.length === 19 &&
    members.slice(0, 16).indexOf('drug.sevoflurane') < 0, members.length);
}

/* C/D. The induction embedded reference's scope no longer lists the volatile
        group. drefRows() intersects the search rank WITH this scope rather
        than widening past it, so dropping the group removes the agents from
        the query path too, not only from the default listing — which is why
        the second assertion reads the intersection out of the source. */
{
  const iref = /iref:\s*\{[^}]*groups:\s*\[([^\]]*)\]/.exec(ENGC);
  const dref = /dref:\s*\{[^}]*groups:\s*(null)/.exec(ENGC);
  /* C. WAS: the volatile group is not in the induction reference scope at
        all. It is now — and admission is by PHASE, which is the rule that
        makes it safe. A group named in groupPhase admits only rows written
        for the listed phases, so sevoflurane's induction titration is
        reachable and nine maintenance rows are not. */
  const gp = /iref:\s*\{[\s\S]*?groupPhase:\s*\{([^}]*)\}/.exec(ENGC);
  t('C. the induction reference scope includes the volatile group',
    !!iref && /volatile/.test(iref[1]), iref ? iref[1].trim() : 'SCOPE NOT FOUND');
  t('...and admits it by INDUCTION phase only',
    !!gp && /volatile/.test(gp[1]) && /induction/.test(gp[1]) &&
    !/maintenance/.test(gp[1]), gp ? gp[1].trim() : 'NO groupPhase');
  t('...and the rest of the scope is unchanged',
    !!iref && iref[1].replace(/['"\s]/g, '') === 'induction,analgesia,nmb,reversal,volatile',
    iref ? iref[1].trim() : '');
  t('...and the filter admits nothing whose phase is not listed',
    /if \(allow && allow\.indexOf\(d\.phase\) < 0\) return;/.test(ENGC),
    'drefDrugs applies groupPhase per row');
  t('D. search narrows within that scope rather than widening past it',
    /rank\s*\?\s*Object\.prototype\.hasOwnProperty\.call\(rank,\s*d\.id\)\s*:\s*true/
      .test(ENGC.replace(/\s+/g, ' ')),
    'drefRows filters drefDrugs(inst) by rank, it does not union with it');
  /* F, the other half of the boundary: the FULL reference keeps every group,
     so the agents stay discoverable where a reviewed record belongs. */
  t('F. the full Drug reference scope is still every canonical group',
    !!dref, dref ? 'groups:null' : 'FULL SCOPE NOT FOUND OR NARROWED');
}

/* E. Even where a volatile row DOES render — the full Drug reference — it
      carries no USE control and cannot enter the selected drug plan, because
      drefRoleOf() has no mapping for the volatile group. This gate is
      independent of scope, which is the point of asserting it separately. */
{
  const m = /DREF_ROLE_GROUP\s*=\s*\{([^}]*)\}/.exec(ENGC);
  t('E. no plan role is mapped for the volatile group',
    !!m && !/volatile/.test(m[1]), m ? m[1].trim() : 'ROLE MAP NOT FOUND');
  t('...and the three roles that do map are unchanged',
    !!m && m[1].replace(/['"\s]/g, '') ===
      'induction:induction,analgesia:analgesia,nmb:nmb',
    m ? m[1].trim() : '');
  t('...and a drug with no role renders an empty cell, never a button',
    /function drefPlanCell\(d\)\s*\{\s*var role = drefRoleOf\(d\.id\);\s*if\(!role\) return '<td class="dtab-add"><\/td>';/
      .test(ENGC.replace(/\s+/g, ' ').replace(/\s*\(/g, '(')) ||
    /if\(!role\) return '<td class="dtab-add"><\/td>'/.test(ENGC),
    'drefPlanCell returns an empty cell when drefRoleOf is null');
}

/* ── A CAUTION IS CITED, OR IT IS NOT A CAUTION ──────────────────────────
   warn is drug-level prose and it renders under an amber CAUTIONS heading, so
   it is read as a safety statement. Unsourced prose under that heading is the
   defect this section exists to prevent: sevoflurane's warn used to say
   "Nonpungent, so it is tolerated for inhalational induction", which is a
   favourable property, and isoflurane had no warn at all so its card silently
   carried no caution row.

   Every volatile warn now carries warnEvidence with the SAME setid as that
   agent's dose citations, so a caution cannot be sourced to one label while
   the concentration beside it comes from another.                          */
console.log('\n19. VOLATILE CAUTIONS ARE CITED, AND ARE ACTUALLY CAUTIONS');
{
  const VOL = ['drug.sevoflurane','drug.desflurane','drug.isoflurane'];
  t('every volatile agent carries a caution',
    VOL.every(id => { const w = CC.byId(id).warn; return typeof w === 'string' && w.length > 40; }),
    VOL.map(id => id + '=' + String((CC.byId(id).warn || '').length)));
  t('...each one cited to DailyMed, with authority, document and section',
    VOL.every(id => { const e = CC.byId(id).warnEvidence;
      return !!(e && e.state === 'reviewed' && e.authority === 'DailyMed' &&
                e.documentId && e.section); }),
    VOL.map(id => id + '=' + ((CC.byId(id).warnEvidence || {}).section || 'NONE')));
  /* Same narrowing as the effect line above: the caution and the maintenance
     figures come from one label and still have to agree about which. */
  t('...to the SAME document as that agent’s own MAINTENANCE dose records',
    VOL.every(id => { const d = CC.byId(id);
      const setid = (d.warnEvidence || {}).documentId;
      return (d.doses || []).filter(x => x.phase === 'maintenance')
        .every(x => x.evidence.documentId === setid); }),
    VOL.map(id => { const d = CC.byId(id);
      return id + '=' + ((d.warnEvidence||{}).documentId||'').slice(-12); }));
  /* The specific sentence that was wrong, asserted by content. A caution row
     may not carry the nonpungency claim, whatever else it says. */
  t('...and no caution repeats the nonpungency claim',
    VOL.every(id => !/nonpungent/i.test(CC.byId(id).warn || '')),
    VOL.filter(id => /nonpungent/i.test(CC.byId(id).warn || '')));
  /* Nothing on a card may be printed twice. warn, the effects line and every
     dose note are compared as normalized sentences. */
  const ENGSK = /VOLATILE_SKIN\s*=\s*\{[\s\S]*?\n  \};/.exec(ENG);
  const sent = s => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')
                             .replace(/\s+/g, ' ').trim();
  /* WAS: this read the effects string out of VOLATILE_SKIN. That object no
     longer carries clinical prose, so the assertion had quietly become
     vacuous, passing for all three agents because it found nothing to
     compare against. A test that cannot fail is worse than no test: it looks
     like coverage. The effect-versus-caution comparison is made against the
     CANONICAL effect in the effects section below, where it now lives. */
  t('...and no caution restates one of that agent’s own dose notes',
    VOL.every(id => { const d = CC.byId(id);
      return (d.doses || []).every(x => !x.note || sent(d.warn).indexOf(sent(x.note)) < 0); }),
    []);
  /* The pearls are gone from the three AGENT cards. Nitrous oxide keeps its
     own hand-written card, and its pearls row is the sentence that says why
     no number is published there, which is the opposite of a duplicate. */
  t('...and no volatile agent skin still carries a pearl',
    !!ENGSK && !/pearl\s*:/.test(ENGSK[0]),
    (/pearl\s*:\s*'([^']*)'/.exec(ENGSK ? ENGSK[0] : '') || ['none'])[0]);
  t('...and mxCard no longer emits a pearls row at all',
    !/body \+= mxRow\('Practical pearls'/.test(ENGC),
    'mxCard emits no pearls row');
  /* WAS: the nitrous oxide card keeps its practical-pearls row, which held
     the sentence explaining why no number is published. That row is gone
     too: "Practical pearls" is a clinical heading, and the card is no longer
     allowed to carry clinical headings at all. The same statement survives
     as a Coverage row, which describes our data rather than the drug, and is
     asserted in section 20. */
  t('...and no card emits a pearls row any more, nitrous oxide included',
    !/mxRow\('Practical pearls'/.test(ENGC), 'no pearls row anywhere');
  t('...while the effects row renders only when there is something to say',
    /if\(effect\) fold \+= mxBlock\('eff', 'Key effects'/.test(ENGC),
    'effects panel is conditional');

  /* ── EVERY EFFECTS ROW IS CANONICAL AND CITED ────────────────────────
     THE ARCHITECTURAL INVARIANT: clinical prose comes from ClinicalContent,
     VOLATILE_SKIN controls presentation. Two of these three sentences used
     to live in engine.html as uncited strings printed under a KEY EFFECTS
     heading, where they read exactly as clinical as the cited rows above
     them. All three are records now, and the renderer has no fallback to
     the skin, so the invariant cannot quietly decay: a missing citation
     costs a visible row rather than silently printing unsourced prose. */
  const SETID = {
    'drug.sevoflurane':'DailyMed setid bdde7502-6218-401c-9a4f-dd3bc3a80f72',
    'drug.desflurane' :'DailyMed setid 561c51aa-76fd-2eb8-e063-6394a90a7021',
    'drug.isoflurane' :'DailyMed setid 525a2467-548d-4b10-b181-91b90e99ae1b' };
  t('every volatile agent carries a canonical effect statement',
    VOL.every(id => { const e = CC.byId(id).effect;
      return typeof e === 'string' && e.length > 40; }),
    VOL.map(id => id + '=' + String((CC.byId(id).effect || '').length)));
  t('...each one reviewed and cited to DailyMed',
    VOL.every(id => { const e = CC.byId(id).effectEvidence;
      return !!(e && e.state === 'reviewed' && e.authority === 'DailyMed'); }),
    VOL.map(id => id + '=' + ((CC.byId(id).effectEvidence || {}).authority || 'NONE')));
  t('...each naming an explicit source section',
    VOL.every(id => { const s = (CC.byId(id).effectEvidence || {}).section;
      return typeof s === 'string' && s.length > 8; }),
    VOL.map(id => ((CC.byId(id).effectEvidence || {}).section || 'NONE')));
  /* WAS: every dose on a volatile record cites the SAME document as its
     effect line. That held while every figure on the three came from one US
     label. Sevoflurane's induction titration does not: the US dosage section
     does not carry that numeric regimen, so it is cited to the UK SmPC and
     saying otherwise would point a reader at a document that does not
     contain the numbers.

     The invariant that survives is the one that was doing the work — every
     dose cites SOMETHING, in full — plus the narrower form of the original:
     every MAINTENANCE dose still cites the agent's own setid, so the
     maintenance figures and the effect line still agree about their source. */
  t('...to the SAME setid as that agent\u2019s own MAINTENANCE dose records',
    VOL.every(id => { const d = CC.byId(id), sid = (d.effectEvidence || {}).documentId;
      return sid === SETID[id] && d.doses.filter(x => x.phase === 'maintenance')
        .every(x => x.evidence.documentId === sid); }),
    VOL.map(id => id + '=' + ((CC.byId(id).effectEvidence || {}).documentId || '').slice(-12)));
  /* And an induction dose cited elsewhere says where, in full. */
  t('...while an induction dose names its own source completely',
    VOL.every(id => (CC.byId(id).doses || [])
      .filter(x => x.phase === 'induction')
      .every(x => x.evidence && x.evidence.authority && x.evidence.title &&
                  x.evidence.documentId && x.evidence.section)),
    VOL.map(id => id + ':' + (CC.byId(id).doses || [])
      .filter(x => x.phase === 'induction')
      .map(x => (x.evidence || {}).authority).join(',')).filter(x => !/:$/.test(x)));
  t('...and the same setid its caution is sourced to',
    VOL.every(id => { const d = CC.byId(id);
      return d.effectEvidence.documentId === d.warnEvidence.documentId; }));
  /* Effect is DESCRIPTIVE, caution is RISK. Neither may swallow the other,
     or one of the two questions a clinician asks stops being answered. */
  t('...and no effect restates that agent\u2019s caution, or the reverse',
    VOL.every(id => { const d = CC.byId(id);
      return sent(d.warn).indexOf(sent(d.effect)) < 0 &&
             sent(d.effect).indexOf(sent(d.warn)) < 0; }), []);
  t('...nor restates one of that agent\u2019s own dose notes',
    VOL.every(id => { const d = CC.byId(id);
      return (d.doses || []).every(x => !x.note ||
        sent(d.effect).indexOf(sent(x.note)) < 0); }), []);
  /* The three effects must distinguish the three agents. Identical or
     overlapping statements would make the comparison grid pointless. */
  t('...and the three of them are distinct statements',
    new Set(VOL.map(id => sent(CC.byId(id).effect))).size === 3,
    VOL.map(id => sent(CC.byId(id).effect).slice(0, 34)));
  /* Checked by load-bearing terms rather than exact string, so the prose can
     be tightened without the assertion becoming a spelling test. */
  t('...sevoflurane on pungency and mask induction',
    /nonpungent/i.test(CC.byId('drug.sevoflurane').effect) &&
    /mask induction/i.test(CC.byId('drug.sevoflurane').effect),
    CC.byId('drug.sevoflurane').effect);
  t('...desflurane on effect following inspired concentration',
    /inspired concentration/i.test(CC.byId('drug.desflurane').effect) &&
    /rapid/i.test(CC.byId('drug.desflurane').effect),
    CC.byId('drug.desflurane').effect);
  t('...isoflurane on rhythm and the rate-for-stroke-volume compensation',
    /rhythm/i.test(CC.byId('drug.isoflurane').effect) &&
    /heart rate/i.test(CC.byId('drug.isoflurane').effect) &&
    /stroke volume/i.test(CC.byId('drug.isoflurane').effect) &&
    /PaCO/i.test(CC.byId('drug.isoflurane').effect),
    CC.byId('drug.isoflurane').effect);

  /* ── VOLATILE_SKIN IS PRESENTATION METADATA AND NOTHING ELSE ──────────*/
  t('VOLATILE_SKIN carries no clinical effects prose for any agent',
    !!ENGSK && !/effects\s*:/.test(ENGSK[0]),
    (/effects\s*:\s*'([^']*)'/.exec(ENGSK ? ENGSK[0] : '') || ['none'])[0]);
  /* WAS: cls, ico and role. `role` was defended as describing an agent's
     place in a list rather than a property of the drug, and reading the three
     strings back settled it the other way: "Rapid control" is a claim about
     kinetics, "Familiar, stable agent" one about haemodynamics, and "Primary
     agent for maintenance" reads as a recommendation. None had a source, and
     all three sat where every other card in this application prints the
     drug's class. The subtitle is d.klass now.

     So the invariant is exact rather than a blocklist: the ONLY keys allowed
     in this object are cls and ico. A blocklist has to anticipate the next
     field somebody adds; this fails on anything that is not those two. */
  t('...only a visual class and an icon, nothing else',
    !!ENGSK && [...new Set((ENGSK[0].match(/\b(\w+)\s*:/g) || [])
      .map(k => k.replace(/\s*:$/, '')))]
      .filter(k => k !== 'VOLATILE_SKIN').sort().join(',') === 'cls,ico',
    [...new Set((ENGSK ? ENGSK[0] : '').match(/\b\w+\s*:/g) || [])].join(' '));
  t('...with no role key left anywhere in it',
    !!ENGSK && !/\brole\s*:/.test(ENGSK[0]),
    (/\brole\s*:\s*'([^']*)'/.exec(ENGSK ? ENGSK[0] : '') || ['none'])[0]);
  t('...and the renderer reads no role from it',
    !/sk\.role/.test(ENGC), 'sk.role appears nowhere');
  /* The subtitle a clinician reads under the agent's name is canonical. */
  t('the detailed card subtitle comes from the canonical class',
    /d\.klass \? '<div class="mx-card-s">' \+ d\.klass/.test(ENGC) ||
    /d\.klass \? '<div class="mx-card-s">'\+d\.klass/.test(ENGC),
    'mx-card-s renders d.klass');
  t('...and every volatile record actually carries that class',
    VOL.every(id => (CC.byId(id).klass || '') === 'Halogenated volatile anaesthetic'),
    VOL.map(id => CC.byId(id).klass));
  t('...while the quick card prints no subtitle at all',
    !/mx-q-s/.test((/function mxQuick\(id\)\{[\s\S]*?\n  \}/.exec(ENGC) || [''])[0]),
    'mxQuick emits no .mx-q-s');
  t('...and the renderer has NO fallback to it',
    /var effect = d\.effect \|\| '';/.test(ENGC) && !/sk\.effects/.test(ENGC),
    'd.effect only, no sk.effects anywhere');

  /* ── THE PHONE FOLD, AS A CONTRACT ON WHAT MAY BE HIDDEN ─────────────
     Asserted here against the source because it is a rule about WHICH rows
     are foldable. Whether the fold actually collapses, and at what width, is
     measured in live-tools-responsive.test.js. */
  t('only Context and Key effects go inside the fold',
    /if\(note\) fold \+= '<div class="mx-sc mx-sc-ctx" data-lab="Context">'/.test(ENGC) &&
    /if\(effect\) fold \+= mxBlock\('eff', 'Key effects'/.test(ENGC) &&
    !/fold \+= mxBlock\('warn'/.test(ENGC) &&
    !/fold \+= mxCell\(/.test(ENGC),
    'Context and Key effects only');
  t('...cautions are appended to the card body, outside it',
    /if\(d\.warn\) body \+= mxBlock\('warn', 'Cautions', mxList\(mxBits\(d\.warn\)\)\)/.test(ENGC),
    'cautions render unconditionally on the body');
  t('...and every dose row is on the body too, never in the fold',
    /var body =\s*\n?\s*mxCell\(prim \? prim\.label/.test(ENGC) &&
    /extra\.forEach\(function\(r\)\{[\s\S]{0,120}body \+= mxCell\(r\.label/.test(ENGC),
    'the primary, MAC and every further concentration go straight onto the body');
  t('...one disclosure per card, not one per row',
    (ENGC.match(/class="mx-fold-b"/g) || []).length === 1,
    (ENGC.match(/class="mx-fold-b"/g) || []).length + ' disclosure template');
  t('...its default state is decided by CSS, not by measuring the viewport',
    !/innerWidth|matchMedia/.test(
      (/window\.mxFoldToggle[\s\S]{0,320}?\};/.exec(ENGC) || [''])[0]),
    'mxFoldToggle only records the click');
  t('...and the nitrous oxide card is not folded at all',
    !/mxN2OCard[\s\S]{0,900}mx-fold/.test(ENGC), 'N2O card has no disclosure');
}

/* ── NITROUS OXIDE STAYS NUMBERLESS ──────────────────────────────────────
   No reviewed record exists, so no number may be published for it — not the
   mockup's 50 to 70%, not MAC 104%, and nothing derived. The Maintenance card
   is allowed to say that a numeric reference is under review; it is not
   allowed to say a number. */
/* ── THE ROCURONIUM AIRWAY WARNING ──────────────────────────────────────
   WAS: "Only after confirming you can ventilate - unless sugammadex is drawn
   up." Both halves were wrong and the second was wrong in the direction that
   costs an airway.

   "Confirm you can ventilate first" is not how a rapid sequence is done, and
   this drug's RSI record is exactly what the board serves under the RSI
   strategy, so the card contradicted the technique that surfaced it. DAS 2025
   recommends EARLIER neuromuscular block, not a ventilation check before it.

   "Unless sugammadex is drawn up" read as permission to paralyse without a
   plan because the antidote was on the trolley. Reversal is not rescue: it
   restores neuromuscular function, not airway patency, and not adequate
   ventilation inside the desaturation window.

   These assertions are content assertions on purpose. The old wording could
   return in a paraphrase and still be wrong, so the forbidden MEANINGS are
   checked, not just the old string. */
console.log('\n20. THE ROCURONIUM AIRWAY WARNING');
{
  const ROC = CC.byId('drug.rocuronium');
  const W = ROC.warn || '', E = ROC.warnEvidence || {};

  /* The four concepts the replacement must carry. */
  t('it requires an airway rescue plan around the drug',
    /airway rescue plan/i.test(W), W.slice(0, 48));
  t('...names sugammadex as a PLANNED strategy that must be dosed and to hand',
    /intended reversal or wake up strategy/i.test(W) &&
    /calculate the dose/i.test(W) && /immediately available/i.test(W));
  t('...states that reversal does not guarantee ventilation or oxygenation',
    /does not guarantee adequate ventilation or oxygenation/i.test(W));
  t('...and that it must not delay the difficult airway / CICO algorithm',
    /must never delay/i.test(W) && /CICO/i.test(W));

  /* The three meanings that must never come back, checked as meanings. */
  t('the "confirm you can ventilate first" instruction is gone',
    !/confirm\w*\s+(that\s+)?you\s+can\s+ventilate/i.test(W) &&
    !/only after[^.]{0,30}ventilat/i.test(W), 'no pre-paralysis ventilation check');
  t('...and nothing says the drug is safe because sugammadex is drawn up',
    !/drawn up/i.test(W) &&
    !/unless[^.]{0,40}sugammadex/i.test(W), 'no "unless sugammadex" permission');
  t('...and sugammadex is never described as rescuing CICO',
    !/sugammadex[^.]{0,40}(rescue|rescues|rescuing)/i.test(W) &&
    !/(rescue|rescues)[^.]{0,40}sugammadex/i.test(W), 'reversal is not rescue');
  /* The efficacy claim the product must not make. */
  t('...and the record claims no superiority over suxamethonium',
    !/superior|better than|more effective/i.test(W), 'no comparative efficacy claim');

  /* ── PROVENANCE: THREE CLAIMS, THREE SOURCES, MAPPED ONE TO ONE ──────*/
  t('the warning is cited and reviewed',
    E.state === 'reviewed' && !!E.authority && !!E.documentId && !!E.section,
    E.state);
  t('...to DAS 2025 for the rescue framework',
    /Difficult Airway Society/i.test(E.authority) &&
    /DAS 2025/i.test(E.title) && E.documentId.indexOf('41203471') >= 0 &&
    E.documentId.indexOf('10.1016/j.bja.2025.10.006') >= 0,
    'DAS 2025 cited');
  t('...to Naguib 2016 for the limitation of reversal',
    E.documentId.indexOf('27140684') >= 0 &&
    E.documentId.indexOf('10.1213/ANE.0000000000001347') >= 0 &&
    /Myth of Rescue Reversal/i.test(E.title),
    'PMID 27140684 cited');
  t('...and to SCCM 2023 for rocuronium standing as an RSI agent',
    /Society of Critical Care Medicine/i.test(E.authority) &&
    /Crit Care Med 2023;51\(10\):1411-1430/.test(E.documentId),
    'SCCM 2023 cited');
  /* A journal citation alone is not a resolvable identifier. All three
     sources now carry a PMID and a DOI, so each can be opened from the
     record rather than searched for. */
  t('...with the SCCM guideline resolvable by PMID and DOI',
    E.documentId.indexOf('37707379') >= 0 &&
    E.documentId.indexOf('10.1097/CCM.0000000000006000') >= 0,
    'PMID 37707379, DOI 10.1097/CCM.0000000000006000');
  t('...and every cited source carries both a PMID and a DOI',
    (E.documentId.match(/PMID \d+/g) || []).length === 3 &&
    (E.documentId.match(/DOI 10\.\d{4,}/g) || []).length === 3,
    { pmids:(E.documentId.match(/PMID \d+/g) || []),
      dois:(E.documentId.match(/DOI 10\.[^,;]+/g) || []).length });
  /* The approved wording is frozen. Asserted verbatim, so a later edit that
     "improves" it has to come back through review. */
  t('...and the approved warning text is unchanged, verbatim',
    W === 'Use it inside a defined airway rescue plan. If sugammadex is the ' +
          'intended reversal or wake up strategy, calculate the dose and have ' +
          'it immediately available. Reversing the block does not guarantee ' +
          'adequate ventilation or oxygenation, and must never delay ' +
          'progression through the difficult airway and CICO algorithm.',
    W.length + ' chars');
  /* Naguib 2016 is an analysis, not a trial; the comment that describes it
     must not promote it to one. */
  t('...and the source descriptions do not miscall the analysis a trial',
    !/the trial supplies/.test(IDX), 'Naguib 2016 is not described as a trial');
  /* Each source must be tied to the claim it actually supports. */
  t('...with each claim mapped to the source that supports it, not blurred',
    /DAS 2025/.test(E.section) && /Naguib 2016/.test(E.section) &&
    /SCCM 2023/.test(E.section) &&
    /neither agent claimed superior/i.test(E.section),
    E.section.slice(-70));

  /* ── EVERYTHING ELSE ON THIS RECORD IS FROZEN ────────────────────────*/
  t('the dose records are untouched: routine 0.6, paediatric 0.6, RSI 0.6 to 1.2',
    ROC.doses.length === 3 &&
    ROC.doses[0].value === 0.6 && ROC.doses[0].phase === 'intubation' &&
    ROC.doses[1].value === 0.6 && ROC.doses[1].populationClass === 'B' &&
    ROC.doses[2].low === 0.6 && ROC.doses[2].high === 1.2 &&
    ROC.doses[2].phase === 'rsi',
    ROC.doses.map(x => x.label + '/' + x.phase).join(', '));
  t('...and the drug-level provenance stays existing-unchanged',
    ROC.provenance.state === 'existing-unchanged', ROC.provenance.state);
  t('...with identity, class and preparation unchanged',
    ROC.name === 'Rocuronium' && ROC.group === 'nmb' && ROC.pclass === 'nmb' &&
    ROC.prep === '<b>10 mg/mL</b>' && ROC.severity === 'critical');
  /* Suxamethonium was explicitly out of scope for this change. */
  t('...and suxamethonium is untouched by this pass',
    /Contraindicated in hyperkalaemia/i.test(CC.byId('drug.suxamethonium').warn || ''),
    (CC.byId('drug.suxamethonium').warn || '').slice(0, 50));
}

console.log('\n20. NITROUS OXIDE IS A REVIEWED RECORD, AND THE PAGE READS IT');
{
  /* ── THE INVARIANT DID NOT CHANGE. WHAT SATISFIES IT DID. ──────────────
     The rule has always been: if clinical content is displayed, it comes from
     reviewed canonical data. While nitrous oxide had no record the only way to
     satisfy that was identity plus a coverage state and nothing else, and this
     section asserted exactly that.

     The record exists now, so the same rule is satisfied from the other side:
     the card may describe the agent BECAUSE every sentence on it is cited. The
     absence assertions are superseded, and what replaces them is stricter,
     because it checks provenance field by field rather than checking that
     nothing is said.

     The one thing that must not come back is page-authored prose, and that is
     asserted harder than before. */
  const N2O = CC.byId('drug.nitrous-oxide');

  t('the record carries an identity the page can render',
    N2O.name === 'Nitrous oxide' && N2O.group === 'volatile' &&
    N2O.pclass === 'inhalational' && N2O.klass === 'Inhaled anaesthetic gas',
    [N2O.name, N2O.group, N2O.pclass, N2O.klass].join(' | '));
  t('...findable by name, abbreviation and common name',
    ['nitrous oxide','n2o','laughing gas'].every(q =>
      CC.search(q, { limit:50 }).some(h => h.item.id === 'drug.nitrous-oxide')),
    N2O.aliases.join(', '));

  /* ── EVERY PUBLISHED FIELD IS CITED ───────────────────────────────────*/
  t('the concentration is cited to the Cochrane review',
    N2O.doses[0].evidence.documentId.indexOf('27508523') >= 0 &&
    N2O.doses[0].evidence.state === 'reviewed',
    N2O.doses[0].evidence.documentId);
  t('...and its label says adjunct, NOT maintenance',
    /adjunct/i.test(N2O.doses[0].label) && !/^maintenance$/i.test(N2O.doses[0].label),
    N2O.doses[0].label);
  t('...because the figure is a reported range, not a recommended dose',
    /not a recommended or universal dose/i.test(N2O.doses[0].note || '') &&
    /depends on the indication/i.test(N2O.doses[0].note || ''),
    (N2O.doses[0].note || '').slice(0, 76));
  t('...and the MAC is the human determination, not a textbook restatement',
    (N2O.doses.find(x => /^MAC/i.test(x.label)) || {}).evidence.documentId === 'PMID 7201254',
    (N2O.doses.find(x => /^MAC/i.test(x.label)) || {}).evidence.documentId);
  t('...whose note states the atmospheric-pressure consequence',
    /1\.04 atm|atm absolute/i.test((N2O.doses.find(x => /^MAC/i.test(x.label))||{}).note || '') &&
    /sole an(a)?esthetic/i.test((N2O.doses.find(x => /^MAC/i.test(x.label))||{}).note || ''));
  /* MAC above 100% means this agent cannot stand alone, so the record must
     not describe it as a maintenance agent even in a field nobody renders. */
  t('...and the indications call it an adjunct, never sole maintenance',
    N2O.indications.some(i => /adjunct/i.test(i)) &&
    !N2O.indications.some(i => /^maintenance of an(a)?esthesia$/i.test(i)),
    N2O.indications.join(' | '));
  t('the MAC is cited, display-only, and carries no computable field',
    (() => { const m = N2O.doses.find(x => /^MAC/i.test(x.label));
      return !!m && m.evidence.state === 'reviewed' && !!m.evidence.documentId &&
             typeof m.display === 'string' &&
             m.low == null && m.high == null && m.value == null; })(),
    (N2O.doses.find(x => /^MAC/i.test(x.label)) || {}).display);
  t('the effect is cited',
    N2O.effectEvidence.state === 'reviewed' && !!N2O.effectEvidence.authority &&
    !!N2O.effectEvidence.documentId && !!N2O.effectEvidence.section,
    N2O.effectEvidence.authority);
  t('the warning is cited',
    N2O.warnEvidence.state === 'reviewed' && !!N2O.warnEvidence.authority &&
    !!N2O.warnEvidence.documentId && !!N2O.warnEvidence.section,
    N2O.warnEvidence.documentId);
  /* WAS: sourceAccessed is false and the note says no source was read
     in-build. True while only this build had looked at them; the clinical
     owner has since opened the primary sources externally, so it would now be
     a false statement in the other direction. What the record must NOT claim
     is final sign-off, and that is what the reviewer field is held to. */
  t('...and provenance records that the sources were externally reviewed',
    N2O.provenance.sourceAccessed === true &&
    /directly reviewed outside the build environment/i.test(N2O.provenance.note || ''),
    'sourceAccessed=' + N2O.provenance.sourceAccessed);
  /* WAS: stops short of claiming final clinical-owner sign-off, asserting
     reviewer !== 'clinical_owner' and that the note still said pending. That
     was the correct hold while the content was in review, and it is
     intentionally released: the clinical owner has approved the final
     content. The two provenance facts stay SEPARATE, which is what this now
     checks, because a record can have verified citations without approved
     wording and this one did for a cycle. */
  t('...and the clinical owner has approved the final content',
    N2O.provenance.reviewer === 'clinical_owner' &&
    /approved by the clinical owner/i.test(N2O.provenance.note || '') &&
    !/pending/i.test(N2O.provenance.note || '') &&
    /* the two facts stay separate: sourceAccessed is asserted above */
    N2O.provenance.sourceAccessed === true,
    'reviewer=' + N2O.provenance.reviewer +
    ', sourceAccessed=' + N2O.provenance.sourceAccessed);

  /* ── THE CLINICAL SUBSTANCE THE CARD MUST CARRY ───────────────────────*/
  const SPACES = ['pneumothorax','bowel obstruction','pneumocephalus','intraocular',
                  'middle ear','air embolism'];
  t('the caution names the closed gas spaces',
    SPACES.every(k => new RegExp(k, 'i').test(N2O.warn)),
    SPACES.filter(k => !new RegExp(k, 'i').test(N2O.warn)));
  t('...and explains why, rather than only listing them',
    /faster than nitrogen leaves/i.test(N2O.warn), 'diffusion mechanism stated');
  t('...and covers vitamin B12 and methionine synthase',
    /B12/i.test(N2O.warn) && /methionine synthase/i.test(N2O.warn));
  /* ── THE FIRE BLOCK NAMES A CONDITION, NOT A DEVICE ──────────────────
     WAS: "...and combustion in a laser or diathermy field", satisfied by the
     bare word "diathermy". That word was doing too much work in the warning
     it checked: electrosurgery is in use somewhere in a very large share of
     operations, and a clinician reading "avoid it in airway laser, diathermy
     or other high fire risk fields" could reasonably conclude nitrous oxide
     was off the table for most of them.

     The hazard is not the device. It is an ignition source meeting an
     oxidiser enriched atmosphere. So the assertion now requires all three
     concepts the warning must carry, and separately forbids the unqualified
     device prohibition it used to permit. */
  t('...and combustion, stated as a condition rather than a device',
    /supports combustion/i.test(N2O.warn) &&
    /oxidiser enriched|oxidizer enriched/i.test(N2O.warn) &&
    /ignition source/i.test(N2O.warn) &&
    /airway laser/i.test(N2O.warn),
    (/<b>FIRE:<\/b>[^<]*/i.exec(N2O.warn) || [''])[0].slice(0, 96));
  /* The specific over-broad readings that must not come back. */
  t('...and never an unqualified prohibition on electrosurgery',
    !/avoid[^.]{0,40}\bdiathermy\b/i.test(N2O.warn) &&
    !/contraindicated[^.]{0,40}\b(diathermy|electrocautery|electrosurgery)\b/i.test(N2O.warn) &&
    !/\bdiathermy\b/i.test(N2O.warn),
    'no bare device prohibition');
  t('...and the example is the AIRWAY field, where the two actually meet',
    /airway laser or airway electrosurgery/i.test(N2O.warn),
    'airway laser / airway electrosurgery');
  t('...with APSF cited for the procedural condition, DailyMed for the hazard',
    /APSF/i.test(N2O.warnEvidence.authority) &&
    /APSF surgical fire guidance/i.test(N2O.warnEvidence.section) &&
    N2O.warnEvidence.documentId.indexOf('b7e230d1-e201-4984-ba8b-5b88ec5a1bbf') >= 0,
    'DailyMed setid + APSF procedural context');
  /* REMOVED ON REVIEW, AND KEPT OUT. Decompression sickness is
     physiologically adjacent to the closed-space mechanism and reads as
     plausible, which is precisely why it was in the first draft and why it
     had to go: no source was supplied for how it belongs on a perioperative
     card. Plausibility is not provenance. */
  t('...and decompression sickness is NOT bundled into the closed-space list',
    !/decompression/i.test(N2O.warn), 'no unsourced decompression claim');
  /* The ophthalmic warning is narrow on purpose: the danger is residual
     intraocular GAS, not ophthalmic surgery in general. */
  t('...and the ophthalmic warning names residual intraocular gas specifically',
    /residual intraocular gas/i.test(N2O.warn) &&
    !/ophthalmic surgery/i.test(N2O.warn), 'intraocular gas, not all eye surgery');
  t('...and the B12 wording separates known deficiency from risk',
    /avoid in known/i.test(N2O.warn) && /assess patients at substantial risk/i.test(N2O.warn),
    'avoid-if-known vs assess-if-at-risk');
  /* The caution is four labelled blocks so it can be scanned, not read. */
  t('...and the caution is written in scannable blocks, not one paragraph',
    N2O.warn.split('<br>').length === 4 &&
    ['<b>AVOID, CLOSED GAS SPACES:</b>','<b>B12:</b>','<b>FIRE:</b>','<b>LAPAROSCOPY:</b>']
      .every(h => N2O.warn.indexOf(h) >= 0),
    N2O.warn.split('<br>').map(b => b.slice(0, 22)));
  t('...with the combustion label pinned to an exact DailyMed setid',
    N2O.warnEvidence.documentId.indexOf('b7e230d1-e201-4984-ba8b-5b88ec5a1bbf') >= 0 &&
    /Principal Display Panel/i.test(N2O.warnEvidence.section),
    'DailyMed setid b7e230d1-e201-4984-ba8b-5b88ec5a1bbf');
  t('...and the intraocular alert to the Royal College of Ophthalmologists',
    /Royal College of Ophthalmologists/i.test(N2O.warnEvidence.authority) &&
    /Ophthalmic Safety Alert/i.test(N2O.warnEvidence.section) &&
    /18 December 2018/.test(N2O.warnEvidence.section),
    'RCOphth alert cited');
  t('...and the B12 warning to the MHRA',
    /MHRA/i.test(N2O.warnEvidence.authority) && /MHRA/i.test(N2O.warnEvidence.section),
    'MHRA drug safety update cited');

  /* ── THE LAPAROSCOPY WORDING, WHICH IS THE POINT OF THIS RECORD ───────
     Two randomised trials answer this differently: PMID 1550279 found no
     significant difference in operating conditions or bowel distension in
     laparoscopic cholecystectomy; PMID 17512015 found distension in about
     half of laparoscopic donor nephrectomies, interfering with surgery in
     about a quarter. Writing "contraindicated" would state as settled a
     question the primary evidence does not settle. */
  t('LAPAROSCOPY IS A CAUTION, NEVER AN ABSOLUTE CONTRAINDICATION',
    /laparoscopy:<\/b>\s*not an absolute contraindication/i.test(N2O.warn) &&
    !/contraindicated in laparoscop/i.test(N2O.warn),
    (/LAPAROSCOPY[^<]*/i.exec(N2O.warn) || [''])[0].slice(0, 86));
  t('...and says the evidence is mixed rather than asserting a direction',
    /mixed/i.test(N2O.warn) && /consider avoiding/i.test(N2O.warn));
  t('...with both trials named in the evidence mapping',
    N2O.warnEvidence.section.indexOf('1550279') >= 0 &&
    N2O.warnEvidence.section.indexOf('17512015') >= 0,
    N2O.warnEvidence.section.slice(-86));

  /* ── NOTHING CLINICAL ABOUT N2O IS AUTHORED IN THE PAGE ───────────────*/
  t('the hand-written nitrous oxide builders are gone',
    !/var mxN2OQuick\s*=/.test(ENGC) && !/var mxN2OCard\s*=/.test(ENGC),
    'mxN2OQuick and mxN2OCard removed');
  t('...and nitrous oxide is drawn by the same renderer as the other three',
    /VOLATILE_IDS = \[[^\]]*'drug\.nitrous-oxide'/.test(ENGC.replace(/\s+/g, ' ')),
    'nitrous oxide is an id in VOLATILE_IDS');
  /* Scoped to the MAINTENANCE volatile section, for the same reason the
     combustion assertion is: two long-standing lines elsewhere in the file
     legitimately mention nitrous oxide, and a whole-file check would demand
     their deletion as collateral. The Analgesia domain lead says "analgesic
     adjuncts" about opioids and has nothing to do with this agent, and the
     airway-tubes cuff note says nitrous oxide diffuses into a tracheal tube
     cuff. Both are other modules with their own provenance, and both are
     reported rather than quietly removed. */
  const MXSEC = (/var VOLATILE_SKIN[\s\S]*?var volatileBody =[\s\S]*?';\n/.exec(ENGC) || [''])[0];
  t('...so the maintenance section authors no N2O pharmacology or contraindication prose',
    MXSEC.length > 400 &&
    !/analgesic adjunct/i.test(MXSEC) && !/pneumothorax/i.test(MXSEC) &&
    !/methionine/i.test(MXSEC) && !/diffuses into/i.test(MXSEC) &&
    !/laparoscop/i.test(MXSEC) && !/combustion/i.test(MXSEC),
    [/analgesic adjunct/i, /pneumothorax/i, /methionine/i, /diffuses into/i,
     /laparoscop/i, /combustion/i].map(r => r.test(MXSEC)));
  /* The figures are published now, but they must arrive from the record and
     from nowhere else, so neither may be written in the page. */
  t('...and no N2O concentration or MAC figure is written in the page',
    !/\b50\s*(to|-|–)\s*70\s*%/.test(ENGC) && !/104\s*%/.test(ENGC),
    [/\b50\s*(to|-|–)\s*70\s*%/.test(ENGC), /104\s*%/.test(ENGC)]);
  t('...and the coverage-only special case is gone from the renderer',
    !/mxRow\('Coverage'/.test(ENGC), 'no hard-coded coverage row');
}
/* ── ANTIBIOTIC PROPHYLAXIS: OFF THE WORKSPACE, NOT OUT OF THE APP ───────
   The panel was removed from the Maintenance composition. That is a
   composition decision and nothing more, so the module, its body builder, its
   domain mapping and its icon all stay — and this asserts BOTH halves,
   because a test that only checked the panel was gone would be satisfied by
   somebody deleting the module outright. */
console.log('\n21. ANTIBIOTIC PROPHYLAXIS IS OFF MAINTENANCE, NOT DELETED');
{
  t('the Maintenance composition no longer assembles the Antibiotic panel',
    !/panel\([^)]*Antibiotic prophylaxis[^)]*\)/.test(ENGC),
    (/panel\([^)]*Antibiotic prophylaxis[^)]*\)/.exec(ENGC) || ['not assembled'])[0]);
  t('...and the Maintenance lead no longer promises it',
    !/maintenance:\s*\[[^\]]*antibiotic/i.test(ENGC),
    (/maintenance:\s*\[[^\]]*\]/.exec(ENGC) || [''])[0].slice(0, 110));
  t('...but abxBody is still defined', /var abxBody\s*=/.test(ENGC), 'abxBody present');
  t('...and the PANEL_DOMAIN mapping is still there',
    /'antibiotic-prophylaxis'\s*:\s*'maintenance'/.test(ENG),
    'antibiotic-prophylaxis -> maintenance');
  t('...and so is its icon, so the module stays renderable elsewhere',
    (ENG.match(/'antibiotic-prophylaxis'\s*:/g) || []).length >= 2,
    (ENG.match(/'antibiotic-prophylaxis'\s*:/g) || []).length + ' references');
}

/* ══ THE WARNING CORPUS IS TRUSTED STATIC CONTENT, AND NOW SAYS SO ═══════
   The drug reference's warning disclosure interpolates d.warn straight into
   innerHTML — deliberately, because the corpus is literal strings in
   clinical-index.js and nothing writes to it at runtime. That is a real
   trust assumption and it was only ever implicit: nothing stopped a future
   record arriving with a <script>, an <img onerror> or an attribute on a
   tag, and nothing would have failed if one did.

   This turns the assumption into an invariant. It is a DATA test, not a
   sanitizer: the corpus is checked, the renderer is unchanged. If a record
   ever needs markup outside the approved set, this fails and the choice —
   widen the list, or sanitize at render — gets made deliberately instead of
   by accident.

   APPROVED MARKUP, EXACTLY: <b> </b> <br> <br/> <br />, with NO attributes.
   HTML entities are allowed and must keep decoding: suxamethonium's &gt;
   and neostigmine's &ge; are the two in the corpus today. */
{
  const OK_TAG = /^<(?:b|\/b|br|br\/|br \/)>$/;
  const fields = [];
  const push = (id, where, v) => {
    if (typeof v === 'string' && v) fields.push({ id, where, v }); };
  CC.DRUGS.forEach(d => {
    push(d.id, 'warn', d.warn); push(d.id, 'note', d.note);
    (d.doses || []).forEach((x, i) => {
      push(d.id, 'doses[' + i + '].warn', x.warn);
      push(d.id, 'doses[' + i + '].note', x.note); }); });
  (CC.ITEMS || []).forEach(d => {
    push(d.id, 'warn', d.warn); push(d.id, 'note', d.note); });

  /* Every tag-looking token in the corpus, with where it came from. */
  const tags = [];
  fields.forEach(f => { let m; const re = /<[^>]*>/g;
    while ((m = re.exec(f.v))) tags.push({ id:f.id, where:f.where, tag:m[0] }); });
  const bad = tags.filter(x => !OK_TAG.test(x.tag));

  t('the warning corpus is non-trivial, so this invariant is not vacuous',
    fields.length >= 40 && tags.length >= 8,
    { fields:fields.length, tags:tags.length });
  t('every tag in every warn/note field is exactly <b> </b> <br>, no attributes',
    bad.length === 0, bad.slice(0, 6));
  /* The ONE record that carries markup, named so a silent change is visible. */
  t('...and the only record carrying markup is nitrous oxide',
    [...new Set(tags.map(x => x.id))].join() === 'drug.nitrous-oxide',
    [...new Set(tags.map(x => x.id))]);
  t('...no on* handler, no script, no img, no style anywhere in the corpus',
    !fields.some(f => /<\s*(script|img|style|iframe|svg|object|embed)\b/i.test(f.v) ||
                      /\son[a-z]+\s*=/i.test(f.v) ||
                      /javascript:/i.test(f.v)),
    fields.filter(f => /<\s*(script|img|style)\b/i.test(f.v)).map(f => f.id));

  /* THE GUARD MUST REJECT, NOT MERELY PASS. A safety invariant nobody has
     watched fail is a safety invariant nobody can trust, so the same
     predicate is run against the shapes it exists to stop. */
  const REJECT = ['<script>', '<img src=x onerror=alert(1)>', '<span>',
                  '<b onclick="x()">', '<br class="y">', '<strong>',
                  '<B >', '<br  />', '<iframe>', '<a href="#">'];
  t('...and the predicate REJECTS every disallowed shape',
    REJECT.every(x => !OK_TAG.test(x)), REJECT.filter(x => OK_TAG.test(x)));
  t('...while ACCEPTING exactly the approved ones',
    ['<b>', '</b>', '<br>', '<br/>', '<br />'].every(x => OK_TAG.test(x)),
    ['<b>', '</b>', '<br>', '<br/>', '<br />'].filter(x => !OK_TAG.test(x)));

  /* ENTITIES ARE CONTENT, NOT MARKUP, and must survive. */
  const ents = fields.filter(f => /&[a-z]+;|&#[0-9]+;/i.test(f.v));
  t('the two entity-bearing warnings are still in the corpus',
    ents.map(f => f.id).sort().join() === 'drug.neostigmine,drug.suxamethonium',
    ents.map(f => f.id + ':' + (f.v.match(/&[a-z]+;/gi) || []).join()));
}

/* ══ THE WARNING TRIGGER CARRIES NO CLINICAL TEXT ════════════════════════
   drefWarnBtn() used to put the whole warning into a native title
   attribute, which is plain text by specification — so nitrous oxide's
   headings reached the clinician as literal <b> and <br>. The fix was to
   delete the title, because the disclosure the button opens already renders
   the same string correctly. This is the source-level guard against it
   coming back; the rendered proof is in live-tools-shell. */
{
  const fn = (/function drefWarnBtn\(inst, d, i\)\{[\s\S]*?\n\}/.exec(ENGC) || [''])[0];
  t('drefWarnBtn exists and is found by this test', fn.length > 0, fn.length + ' chars');
  t('...and builds NO title attribute at all',
    fn.indexOf('title') < 0, (fn.match(/title[^,]*/) || ['none'])[0]);
  t('...and never interpolates d.warn into the trigger',
    fn.indexOf('d.warn') < 0 || /if\(!d\.warn\) return/.test(fn) &&
      (fn.match(/d\.warn/g) || []).length === 1,
    (fn.match(/d\.warn/g) || []).length + ' reference(s) — the guard only');
  t('...while keeping aria-label, aria-expanded and aria-controls',
    /aria-label=/.test(fn) && /aria-expanded="false"/.test(fn) &&
    /aria-controls=/.test(fn), 'all three present');
  /* The readable measure, on the disclosure rather than on a native popup
     which cannot be styled at all. */
  t('the disclosure constrains its line length to a readable measure',
    /\.dtab-warn\s*>\s*span:last-child\{[^}]*max-width:\s*68ch/.test(ENG),
    (/\.dtab-warn\s*>\s*span:last-child\{[^}]*\}/.exec(ENG) || ['absent'])[0]);
}

/* ══ PERI-INDUCTION: TWO ADJUNCTS THAT NOW ANSWER ════════════════════════
   Morphine and dexmedetomidine each sat on the cockpit printing "Dose not
   reviewed for this context", because each held only a record for a
   DIFFERENT question — postoperative analgesia, and a maintenance infusion
   rate. Neither could be borrowed without the board stating something its
   source does not say.

   Each gained a record written for the question the row actually asks. The
   old rows are untouched, and that is asserted field by field: adding beside
   a legacy record must never edit it. */
{
  const M = CC.byId('drug.morphine'), D = CC.byId('drug.dexmedetomidine');
  const mPost = (M.doses||[]).filter(x => !x.phase);
  const mPeri = (M.doses||[]).filter(x => x.phase === 'peri-induction');
  const dRate = (D.doses||[]).filter(x => x.unit === 'mcg/kg/h');
  const dLoad = (D.doses||[]).filter(x => x.phase === 'peri-induction');

  /* ── MORPHINE ──────────────────────────────────────────────────────── */
  t('morphine keeps exactly one unphased postoperative row, unedited',
    mPost.length === 1 && mPost[0].label === 'Postoperative analgesia' &&
    mPost[0].low === 0.05 && mPost[0].high === 0.1 && mPost[0].unit === 'mg/kg' &&
    mPost[0].basis === 'TBW' && mPost[0].population === 'adult' &&
    mPost[0].evidence === undefined && mPost[0].populationClass === undefined,
    JSON.stringify(mPost[0]));
  t('...and gains one peri-induction row at 0.1-0.15 mg/kg',
    mPeri.length === 1 && mPeri[0].low === 0.1 && mPeri[0].high === 0.15 &&
    mPeri[0].unit === 'mg/kg' && mPeri[0].route === 'IV' &&
    mPeri[0].population === 'adult' && mPeri[0].populationClass === 'A',
    JSON.stringify({ low:mPeri[0].low, high:mPeri[0].high, unit:mPeri[0].unit }));
  t('...cited to the trial that administered it, by PMID and DOI',
    /PMID 7888292/.test(mPeri[0].evidence.documentId) &&
    /10\.1111\/j\.1365-2125\.1994\.tb04395\.x/.test(mPeri[0].evidence.documentId) &&
    mPeri[0].evidence.state === 'reviewed' && !!mPeri[0].evidence.authority &&
    !!mPeri[0].evidence.section, mPeri[0].evidence.documentId);
  /* THE SOURCE IS A TRIAL ARM, NOT A RECOMMENDATION. The paper found
     morphine prolonged extubation, sedated and analgesed poorly and was
     highly emetic, and its authors preferred other agents. The record must
     say "studied" and must carry that finding, or the card would cite a
     study as endorsing what it argued against. */
  t('...and says it is a STUDIED dose, not a recommended one',
    /studied/i.test(mPeri[0].label) &&
    /not a recommended regimen/i.test(mPeri[0].note || '') &&
    /extubation/i.test(mPeri[0].note || '') &&
    /emetic/i.test(mPeri[0].note || ''), mPeri[0].label);
  t('...and never calls morphine an induction agent',
    mPeri[0].phase === 'peri-induction' &&
    !/^Induction|primary induction/i.test(mPeri[0].label), mPeri[0].phase);
  t('...the evidence names the clinical owner and external verification',
    mPeri[0].evidence.reviewer === 'clinical_owner' &&
    mPeri[0].evidence.sourceAccessed === true &&
    /outside the build environment/i.test(mPeri[0].evidence.note || ''),
    mPeri[0].evidence.reviewer);

  /* ── DEXMEDETOMIDINE ───────────────────────────────────────────────── */
  t('dexmedetomidine keeps exactly one mcg/kg/h infusion row, unedited',
    dRate.length === 1 && dRate[0].label === 'Sedation' &&
    dRate[0].low === 0.2 && dRate[0].high === 0.7 &&
    dRate[0].population === 'adult' && dRate[0].phase === undefined &&
    dRate[0].evidence === undefined && dRate[0].populationClass === undefined,
    JSON.stringify(dRate[0]));
  /* ── DURATION IS STRUCTURED DATA AT BOTH LAYERS ──────────────────────
     The model holds duration:'over 10 min' as its own field, and rowFor()
     passes it through whole. It is ALSO folded into doseRule, because the
     time is part of one administration instruction. Whether the reference
     draws a separate Dur. column is the renderer's decision and is made in
     drefHasDuration(); it is not made by blanking the field here, which is
     what this briefly did. */
  t('rowFor preserves the structured duration, it does not consume it',
    (() => { const rows = CC.visibleDosesInGroup('induction', 71, null)
        .filter(r => r.id === 'drug.dexmedetomidine' && r.duration);
      return rows.length >= 1 && rows.every(r => r.duration === 'over 10 min'); })(),
    CC.visibleDosesInGroup('induction', 71, null)
      .filter(r => r.id === 'drug.dexmedetomidine').map(r => r.duration || '(none)'));
  t('...and the same string is also inside the dose rule it qualifies',
    CC.visibleDosesInGroup('induction', 71, null)
      .filter(r => r.duration)
      .every(r => String(r.doseRule || '').indexOf(r.duration) >= 0),
    CC.visibleDosesInGroup('induction', 71, null)
      .filter(r => r.duration).map(r => r.doseRule));
  /* NO ROW GAINS ONE BY ACCIDENT. Two records declare a duration; every
     other row in the model must still have none, or rowFor would be
     manufacturing one. */
  t('...and no other record anywhere has acquired a duration',
    CC.DRUGS.reduce((a2, d) => a2 + (d.doses || []).filter(x => x.duration).length, 0) === 2,
    CC.DRUGS.reduce((a2, d) => a2.concat((d.doses || [])
      .filter(x => x.duration).map(x => d.id + ':' + x.duration)), []));
  t('...and gains exactly two loading rows, both over 10 minutes',
    dLoad.length === 2 && dLoad.every(x => x.duration === 'over 10 min' &&
      x.unit === 'mcg/kg' && x.route === 'IV' && x.basisWeight === true),
    dLoad.map(x => x.value + ' ' + x.unit + ' ' + x.duration));
  /* THE TWO FIGURES ARE BOTH THE LABEL'S. 0.5 is not half of 1 computed
     here; it is a separate numeric instruction for a separate population,
     and if it were derived this suite could not tell the difference. So the
     values are pinned literally and the age bands are pinned to the
     label's own boundary. */
  const dStd = dLoad.filter(x => x.value === 1)[0];
  const dOld = dLoad.filter(x => x.value === 0.5)[0];
  t('...the standard loading dose is 1 mcg/kg, banded to 65 and under',
    !!dStd && dStd.applicability.ageBand.max.value === 65 &&
    dStd.applicability.ageBand.max.inclusive === true &&
    !dStd.applicability.ageBand.min,
    dStd && JSON.stringify(dStd.applicability.ageBand));
  t('...the over-65 loading dose is 0.5 mcg/kg, banded above 65 exclusively',
    !!dOld && dOld.applicability.ageBand.min.value === 65 &&
    dOld.applicability.ageBand.min.inclusive === false &&
    !dOld.applicability.ageBand.max,
    dOld && JSON.stringify(dOld.applicability.ageBand));
  /* NO GAP AND NO OVERLAP AT THE BOUNDARY. Inclusive at 65 on one side and
     exclusive on the other is what "greater than 65" means; a patient of
     exactly 65 takes the standard dose. */
  t('...so 65 exactly is covered once, by the standard record',
    dStd.applicability.ageBand.max.value === dOld.applicability.ageBand.min.value &&
    dStd.applicability.ageBand.max.inclusive !== dOld.applicability.ageBand.min.inclusive,
    'inclusive at 65 below, exclusive at 65 above');
  t('...both cite the same DailyMed label with distinct sections',
    dLoad.every(x => x.evidence.state === 'reviewed' &&
      x.evidence.authority === 'DailyMed' &&
      x.evidence.documentId === 'ebdfe2e8-30ca-4f18-935a-41bcbbce4937' &&
      x.evidence.reviewer === 'clinical_owner' &&
      x.evidence.sourceAccessed === true) &&
    dLoad[0].evidence.section !== dLoad[1].evidence.section,
    dLoad.map(x => x.evidence.section.slice(0, 46)));
  t('...and neither is labelled as induction',
    dLoad.every(x => /Loading/i.test(x.label) && !/^Induction/i.test(x.label)),
    dLoad.map(x => x.label));
  t('...the over-65 row records the bradycardia and hypotension finding',
    /bradycardia and hypotension/i.test(dOld.note || ''), dOld.note);

  /* ── THE MODEL RESOLVES THEM, AND NEVER THE WRONG ROW ──────────────── */
  const A40 = { adult:true, pediatric:false, age:{ value:40, unit:'years' } };
  const A65 = { adult:true, pediatric:false, age:{ value:65, unit:'years' } };
  const A66 = { adult:true, pediatric:false, age:{ value:66, unit:'years' } };
  const A77 = { adult:true, pediatric:false, age:{ value:77, unit:'years' } };
  const ask = (id, pop, ctx) => CC.doseRowForContext(CC.byId(id), 71, pop, ctx);
  const PERI = ['induction', 'peri-induction'];

  t('morphine resolves its peri-induction row for the board\'s question',
    ask('drug.morphine', A40, PERI).doseNum === '0.1\u20130.15',
    ask('drug.morphine', A40, PERI).doseNum);
  t('...and resolves NOTHING when only induction is asked',
    ask('drug.morphine', A40, ['induction']).withheld === true,
    ask('drug.morphine', A40, ['induction']).coverage);
  t('...and the postoperative row is reachable only from its own tier',
    ask('drug.morphine', A40, [CC.LEGACY_CONTEXT]).doseNum === '0.05\u20130.1' &&
    ask('drug.morphine', A40, PERI).doseNum !== '0.05\u20130.1',
    'legacy tier only');
  t('dexmedetomidine at 40 resolves 1 mcg/kg over 10 min',
    ask('drug.dexmedetomidine', A40, PERI).doseNum === '1' &&
    /over 10 min/.test(ask('drug.dexmedetomidine', A40, PERI).doseUnit),
    ask('drug.dexmedetomidine', A40, PERI).doseUnit);
  t('...at exactly 65 still resolves 1 mcg/kg',
    ask('drug.dexmedetomidine', A65, PERI).doseNum === '1',
    ask('drug.dexmedetomidine', A65, PERI).doseNum);
  t('...at 66 resolves 0.5 mcg/kg',
    ask('drug.dexmedetomidine', A66, PERI).doseNum === '0.5',
    ask('drug.dexmedetomidine', A66, PERI).doseNum);
  t('...at 77 resolves 0.5 mcg/kg over 10 min',
    ask('drug.dexmedetomidine', A77, PERI).doseNum === '0.5' &&
    /over 10 min/.test(ask('drug.dexmedetomidine', A77, PERI).doseUnit),
    ask('drug.dexmedetomidine', A77, PERI).doseUnit);
  t('...and the maintenance rate never answers the loading question',
    [A40, A65, A66, A77].every(p => {
      const r = ask('drug.dexmedetomidine', p, PERI);
      return !/mcg\/kg\/h/.test((r.doseUnit || '') + ' ' + (r.unit || '')) &&
             r.val !== '0.2\u20130.7'; }),
    'no rate on the peri-induction tier');
  /* The rate carries no basisWeight, so its figure is the row's `val` with
     the unit beside it rather than a per-kg rule \u2014 which is itself the
     difference between a rate and a weight-scaled dose. */
  t('...while the rate is still reachable from its own tier',
    ask('drug.dexmedetomidine', A40, [CC.LEGACY_CONTEXT]).val === '0.2\u20130.7' &&
    ask('drug.dexmedetomidine', A40, [CC.LEGACY_CONTEXT]).unit === 'mcg/kg/h',
    ask('drug.dexmedetomidine', A40, [CC.LEGACY_CONTEXT]).val);

  /* ── THE ADJUNCT TIER ADMITS NOTHING ELSE ──────────────────────────── */
  t('the peri-induction tier is appended, so a primary record still wins',
    ask('drug.fentanyl', A40, PERI).phase === 'induction' &&
    ask('drug.propofol', A40, ['induction', 'peri-induction']).phase !== 'peri-induction',
    { fentanyl:ask('drug.fentanyl', A40, PERI).phase });
  t('...and exactly two drugs declare a peri-induction record',
    CC.DRUGS.filter(d => (d.doses||[]).some(x => x.phase === 'peri-induction'))
      .map(d => d.id).sort().join() === 'drug.dexmedetomidine,drug.morphine',
    CC.DRUGS.filter(d => (d.doses||[]).some(x => x.phase === 'peri-induction'))
      .map(d => d.id));
  /* IT IS NOT THE UNPHASED TIER UNDER A NEW NAME. That tier matches any
     record declaring no context at all; this matches one declared phase.
     No analgesia or hypnosis row carries the unphased tier, and none gains
     it — which is why morphine's postoperative row and dexmedetomidine's
     rate cannot reach the board however the strategy changes. */
  t('no analgesia or hypnosis row carries the unphased tier',
    (() => { const m = /function strategyContexts\(\)\{[\s\S]*?\n  \}/.exec(code(read('induction.js')));
      if (!m) return false;
      return !/analgesia:\[[^\]]*\bL\b/.test(m[0]) &&
             !/hypnosis:\[[^\]]*\bL\b/.test(m[0]); })(),
    'analgesia and hypnosis ask declared phases only');
}

console.log('\n  ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
