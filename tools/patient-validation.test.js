#!/usr/bin/env node
/* patient-validation.test.js
 *
 * ONE PATIENT, ONE VERDICT — asserted in a real browser against the real
 * engine.html, because the defect this suite exists for was invisible to
 * every unit test in the repository.
 *
 * ── THE DEFECT ────────────────────────────────────────────────────────────
 * An 8-year-old weighing 500 kg was correctly rejected by
 * PediatricEngine.validatePatient(). The banner said so, compute() withheld
 * the induction cockpit, and the Crisis Center went on multiplying by 500:
 * 750 mL of lipid emulsion over one minute, 5000 mg of dantrolene, 8000 mg
 * of sugammadex, under a heading that read "Drug doses (for 500 kg)". The
 * emergency surfaces read #i-weight straight out of the DOM and asked
 * nothing further. The Crisis Center rail, which lives outside #output and
 * so survives every rebuild of it, also kept the PREVIOUS patient's doses
 * when the weight became invalid or was cleared.
 *
 * ── WHAT IS ASSERTED ──────────────────────────────────────────────────────
 *   A  missing, zero, negative and non-numeric values
 *   B  the absolute extremes of weight and age, on both sides of each bound
 *   C  decimal weights and premature neonates — which must NOT be rejected
 *   D  every life stage from a two-day-old to an 88-year-old
 *   E  age-unit slips, which must warn without rejecting, and must warn
 *      WHERE THE DOSE IS, not only in the patient form
 *   F  inconsistent height and weight: a bad height takes its own
 *      derivations with it and nothing else
 *   G  valid to invalid and back, and no previous patient's calculated
 *      value surviving a patient change — measured on the elements that
 *      actually carry patient-derived numbers, not on page text, because a
 *      drug concentration of "500 mcg/mL" is not a ghost of a 25 kg child
 *   H  paediatric to adult and back, repeatedly
 *
 * Requires the site served locally; set NB_BASE to override the address and
 * PW_CHROME to override the browser.
 */
const { chromium } = require('playwright');
const CHROME = process.env.PW_CHROME ||
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = process.env.NB_BASE || 'http://127.0.0.1:8890';

async function open(opts = {}) {
  const b = await chromium.launch({ executablePath: CHROME });
  const ctx = await b.newContext({
    viewport: opts.viewport || { width: 1440, height: 1000 },
    isMobile: !!opts.isMobile, hasTouch: !!opts.isMobile
  });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  pg.on('console', m => {
    const t = m.text();
    if (m.type() === 'error' && !/jsdelivr|supabase|net::ERR/.test(t))
      errors.push('CONSOLE: ' + t);
  });
  await pg.goto(BASE + (opts.path || '/engine.html'), { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(opts.wait || 1800);
  return { b, ctx, pg, errors };
}

/* Fill the patient form the way a clinician does, then let the page settle.
   `input` AND `change` are both dispatched because the form listens to
   oninput on the number fields and onchange on the selects. */
async function setPatient(pg, { age, unit, weight, height, sex, asa } = {}) {
  await pg.evaluate(([age, unit, weight, height, sex, asa]) => {
    const set = (id, v) => {
      const el = document.getElementById(id);
      if (!el || v === undefined) return;
      el.value = v === null ? '' : String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    set('i-age', age);
    if (unit !== undefined) {
      const u = document.getElementById('i-age-unit');
      if (u) { u.value = unit; u.dispatchEvent(new Event('change', { bubbles: true })); }
    }
    set('i-weight', weight);
    set('i-height', height);
    if (sex !== undefined) set('i-sex', sex);
    if (asa !== undefined) set('i-asa', asa);
  }, [age, unit, weight, height, sex, asa]);
  await pg.waitForTimeout(600);
}

console.log('\n=== PATIENT VALIDATION · ONE VERDICT, EVERY SURFACE =========');

let pass = 0, fail = 0; const fails = [];
function t(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; fails.push(name + '  ' + JSON.stringify(detail)); console.log('  FAIL ' + name + '  ' + JSON.stringify(detail)); }
}
const snap = pg => pg.evaluate(() => {
  const pv = window.patientValidity ? window.patientValidity() : null;
  const pc = window.patientContext || {};
  const rail = document.getElementById('ws-crisis');
  const out = document.getElementById('output');
  return {
    withheld: pv && pv.withheld, canDose: pv && pv.canDose, caseReady: pv && pv.caseReady,
    weightKg: pv && pv.weightKg,
    errors: pv ? pv.errors.map(e => e.code) : [], warnings: pv ? pv.warnings.map(w => w.code) : [],
    crisisWeight: window.crisisWeight ? window.crisisWeight() : 'n/a',
    ltCaseReady: window.ltCaseReady ? window.ltCaseReady() : null,
    caseLive: document.getElementById('app').classList.contains('case-live'),
    ctxCaseReady: pc.caseReady, tbw: pc.dosingScalars && pc.dosingScalars.tbw,
    enteredW: pc.anthropometrics && pc.anthropometrics.weight,
    band: pc.age && pc.age.band, pediatric: pc.context && pc.context.pediatric,
    bannerText: (document.getElementById('pt-validation') || {}).innerText || '',
    railText: rail ? rail.innerText : '',
    outText: out ? out.innerText : '',
    allText: document.body.innerText
  };
});
/* Every number that could only have come from this weight. The multipliers
   are the crisis protocols' own per-kg figures: 1.5 mL/kg lipid bolus,
   0.25 mL/kg/min lipid infusion, 2.5 mg/kg dantrolene, 10 mcg/kg paediatric
   adrenaline, 16 mg/kg sugammadex, 20 mL/kg fluid bolus. Products below 10
   are dropped because small integers collide with everything. */
function fingerprint(w) {
  return [1.5 * w, 0.25 * w, 2.5 * w, 10 * w, 16 * w, 20 * w]
    .map(v => Math.round(v * 10) / 10).filter(v => v >= 10)
    .map(v => String(v));
}

(async () => {
  const { b, pg, errors } = await open();
  await pg.evaluate(() => { if (window.wscSet) wscSet('doses'); });

  console.log('\n── A · MISSING, ZERO, NEGATIVE AND NON-NUMERIC ──────────────');
  await setPatient(pg, { age: null, unit: 'y', weight: null, height: null, sex: '', asa: '' });
  let s = await snap(pg);
  t('empty form: nothing is calculable', s.canDose === false && s.caseReady === false && s.crisisWeight === null, s);
  t('empty form: raises no error', s.errors.length === 0, s.errors);
  t('empty form: withheld reason is "no weight"', s.withheld === 'no-weight', s.withheld);

  await setPatient(pg, { age: 8, weight: null });
  s = await snap(pg);
  t('age without weight: no dose, no error', s.canDose === false && s.errors.length === 0, s);

  await setPatient(pg, { age: null, weight: 70 });
  s = await snap(pg);
  t('weight without age: crisis doses ARE available', s.canDose === true && s.crisisWeight === 70, s);
  t('weight without age: induction cockpit is NOT', s.caseReady === false && s.ltCaseReady === false, s);

  for (const [w, label] of [[0, 'zero'], [-5, 'negative'], [-0.001, 'tiny negative']]) {
    await setPatient(pg, { age: 8, weight: w });
    s = await snap(pg);
    t(label + ' weight is refused everywhere',
      s.canDose === false && s.crisisWeight === null && s.tbw == null && s.ctxCaseReady === false, s);
  }
  for (const [a, label] of [[-1, 'negative age'], [-0.5, 'negative fractional age']]) {
    await setPatient(pg, { age: a, weight: 25 });
    s = await snap(pg);
    t(label + ' is refused everywhere', s.canDose === false && s.crisisWeight === null, s);
  }

  console.log('\n── B · EXTREMES ────────────────────────────────────────────');
  for (const [w, ok, label] of [[0.29, false, '0.29 kg'], [0.3, true, '0.3 kg (floor)'],
                                [400, true, '400 kg (ceiling)'], [400.1, false, '400.1 kg'],
                                [500, false, '500 kg'], [99999, false, '99999 kg']]) {
    await setPatient(pg, { age: 8, unit: 'y', weight: w, height: null });
    s = await snap(pg);
    t('weight ' + label + ' → ' + (ok ? 'accepted' : 'refused'),
      (s.crisisWeight !== null) === ok, { crisisWeight: s.crisisWeight, errors: s.errors });
  }
  for (const [a, u, ok, label] of [[130, 'y', true, '130 y (ceiling)'], [131, 'y', false, '131 y'],
                                   [0, 'd', true, '0 days (born today)'], [900, 'y', false, '900 y']]) {
    await setPatient(pg, { age: a, unit: u, weight: 25 });
    s = await snap(pg);
    t('age ' + label + ' → ' + (ok ? 'accepted' : 'refused'),
      (s.crisisWeight !== null) === ok, { crisisWeight: s.crisisWeight, errors: s.errors });
  }

  console.log('\n── C · DECIMAL WEIGHTS AND PREMATURE NEONATES ──────────────');
  for (const [a, u, w, label] of [[1, 'd', 0.85, '1 day, 0.85 kg'], [3, 'd', 0.5, '3 days, 0.5 kg'],
                                  [26, 'd', 1.24, '26 days, 1.24 kg'], [2, 'mo', 3.05, '2 months, 3.05 kg'],
                                  [14, 'd', 2.75, '14 days, 2.75 kg']]) {
    await setPatient(pg, { age: a, unit: u, weight: w, height: null, sex: 'F' });
    s = await snap(pg);
    t('preterm/neonate accepted: ' + label,
      s.canDose === true && s.crisisWeight === w && s.errors.length === 0,
      { crisisWeight: s.crisisWeight, errors: s.errors, warnings: s.warnings, band: s.band });
  }

  console.log('\n── D · EVERY LIFE STAGE ────────────────────────────────────');
  for (const [a, u, w, band, peds, label] of [
    [2, 'd', 3.3, 'neonate', true, 'term neonate'],
    [27, 'd', 3.8, 'neonate', true, '27-day-old'],
    [28, 'd', 3.9, 'infant', true, '28-day-old'],
    [6, 'mo', 7.5, 'infant', true, '6-month infant'],
    [11, 'mo', 9.5, 'infant', true, '11-month infant'],
    [4, 'y', 16, 'child', true, '4-year child'],
    [11, 'y', 36, 'child', true, '11-year child'],
    [13, 'y', 48, 'adolescent', true, '13-year adolescent'],
    [15, 'y', 60, 'adolescent', true, '15-year adolescent'],
    [16, 'y', 65, 'adult', false, '16-year (legacy adult boundary)'],
    [42, 'y', 75, 'adult', false, 'adult'],
    [88, 'y', 52, 'adult', false, 'elderly']]) {
    await setPatient(pg, { age: a, unit: u, weight: w, height: null, sex: 'M', asa: 'II' });
    s = await snap(pg);
    t(label + ' classifies and calculates',
      s.band === band && s.pediatric === peds && s.crisisWeight === w && s.errors.length === 0,
      { band: s.band, peds: s.pediatric, cw: s.crisisWeight, err: s.errors });
  }

  console.log('\n── E · INCORRECT AGE UNITS ─────────────────────────────────');
  for (const [a, u, w, label] of [[8, 'mo', 70, '8 months at 70 kg'], [1, 'y', 70, '1 year at 70 kg'],
                                  [2, 'y', 60, '2 years at 60 kg'], [40, 'y', 12, '40 years at 12 kg'],
                                  [5, 'y', 120, '5 years at 120 kg']]) {
    await setPatient(pg, { age: a, unit: u, weight: w, height: null });
    s = await snap(pg);
    t('unit slip warns but does not reject: ' + label,
      s.canDose === true && s.warnings.some(c => /for-stage/.test(c)),
      { warnings: s.warnings, errors: s.errors });
    t('  ...and the warning reaches the crisis rail',
      /Check the weight\./i.test(s.railText), { rail: s.railText.slice(-170) });
  }

  console.log('\n── F · INCONSISTENT HEIGHT AND WEIGHT ──────────────────────');
  await setPatient(pg, { age: 8, unit: 'y', weight: 25, height: 10, sex: 'M' });
  s = await snap(pg);
  t('impossible height errors on the HEIGHT field only',
    s.errors.length > 0 && s.errors.every(c => /height/.test(c)), s.errors);
  t('  ...and the weight-based doses survive it', s.crisisWeight === 25 && s.caseReady === true, s);
  t('  ...while the height-derived values are withheld',
    !/BMI\s*\d/.test(s.outText), s.outText.slice(0, 80));
  await setPatient(pg, { age: 30, unit: 'y', weight: 28, height: 190, sex: 'M' });
  s = await snap(pg);
  t('BMI 7.8 raises an inconsistency warning',
    s.warnings.some(c => /bmi-implausible-low/.test(c)), s.warnings);
  await setPatient(pg, { age: 30, unit: 'y', weight: 250, height: 150, sex: 'M' });
  s = await snap(pg);
  t('BMI 111 raises an inconsistency warning',
    s.warnings.some(c => /bmi-implausible-high/.test(c)), s.warnings);

  console.log('\n── G · NO PREVIOUS PATIENT SURVIVES A CHANGE ───────────────');
  const seq = [
    /* 26, not 25: ten times 25 is 250, and the lipid card now prints a fixed
       250 mL for any adult over 70 kg, which is not a surviving value. */
    { label: 'A 26 kg child', f: { age: 8, unit: 'y', weight: 26, height: 128, sex: 'M', asa: 'II' }, w: 26 },
    { label: 'B 83 kg adult', f: { age: 54, unit: 'y', weight: 83, height: 178, sex: 'M', asa: 'III' }, w: 83 },
    { label: 'C 3.4 kg neonate', f: { age: 3, unit: 'd', weight: 3.4, height: 50, sex: 'F', asa: 'II' }, w: 3.4 },
    { label: 'D 500 kg INVALID', f: { weight: 500 }, w: null },
    { label: 'E 61 kg adolescent', f: { age: 15, unit: 'y', weight: 61, height: 168, sex: 'F', asa: 'I' }, w: 61 },
    { label: 'F cleared', f: { age: null, weight: null, height: null, sex: '', asa: '' }, w: null }
  ];
  let prev = null;
  for (const step of seq) {
    await setPatient(pg, step.f);
    await pg.evaluate(() => { if (window.crisisPreview) crisisPreview(1); });
    await pg.waitForTimeout(400);
    s = await snap(pg);
    if (prev && prev.w) {
      const derived = await pg.evaluate(() => [
        ...document.querySelectorAll('.crisis-dose b, #ws-crisis .wsc-t i, .tb-c-a, .crisis-wt-inline, .cw-derived .metric-value, .cpv-b .crisis-dose b')
      ].map(e => e.textContent).join(' | '));
      const ghosts = fingerprint(prev.w).filter(n => {
        const re = new RegExp('(^|[^0-9.])' + n.replace('.', '\\.') + '([^0-9]|$)');
        return re.test(derived);
      }).filter(n => !(step.w && fingerprint(step.w).includes(n)));
      t('after ' + step.label + ': no value from ' + prev.label + ' survives',
        ghosts.length === 0, { ghosts, from: prev.w, to: step.w });
    }
    t(step.label + ': crisisWeight matches the form', s.crisisWeight === step.w,
      { got: s.crisisWeight, want: step.w });
    t(step.label + ': every readiness flag agrees',
      s.ltCaseReady === s.caseReady && s.caseLive === s.caseReady &&
      (s.ctxCaseReady === s.caseReady),
      { lt: s.ltCaseReady, pv: s.caseReady, live: s.caseLive, ctx: s.ctxCaseReady });
    prev = step;
  }

  console.log('\n── H · PAEDIATRIC ↔ ADULT, REPEATEDLY ──────────────────────');
  for (let i = 0; i < 3; i++) {
    await setPatient(pg, { age: 4, unit: 'y', weight: 16, height: 103, sex: 'F', asa: 'I' });
    const c = await snap(pg);
    await setPatient(pg, { age: 42, unit: 'y', weight: 75, height: 175, sex: 'M', asa: 'II' });
    const a = await snap(pg);
    t('pass ' + i + ': child → adult switches band and weight',
      c.pediatric === true && a.pediatric === false && c.crisisWeight === 16 && a.crisisWeight === 75,
      { c: [c.pediatric, c.crisisWeight], a: [a.pediatric, a.crisisWeight] });
    const derivedA = await pg.evaluate(() => [
      ...document.querySelectorAll('.crisis-dose b, #ws-crisis .wsc-t i, .tb-c-a, .crisis-wt-inline')
    ].map(e => e.textContent).join(' | '));
    t('pass ' + i + ': no child-derived dose survives into the adult board',
      !fingerprint(16).some(n => new RegExp('(^|[^0-9.])' + n.replace('.','\\.') + '([^0-9]|$)').test(derivedA)),
      derivedA.slice(0, 160));
  }

  const real = errors.filter(e => !/createClient|reading 'auth'|navbar init|404|Failed to load/.test(e));
  console.log('\n── CONSOLE ─────────────────────────────────────────────────');
  console.log(real.length ? real.join('\n') : '  no page errors beyond the blocked-CDN noise');
  t('no JavaScript runtime error during the entire matrix', real.length === 0, real.slice(0, 3));

  console.log('\n============================================================');
  console.log('patient-validation: ' + pass + ' passed, ' + fail + ' failed');
  if (fails.length) console.log('\nFAILURES:\n' + fails.join('\n'));
  await b.close();
  process.exit(fail ? 1 : 0);
})();
