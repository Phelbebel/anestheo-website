/* ─────────────────────────────────────────────────────────────────────────
   dose-limits.test.js — a maximum is enforced by arithmetic, or this fails.

   Adult and pediatric stores, the page's own calculators, and the rule that
   lets neither grow a new text-only maximum: every weight-based dose must
   either carry an enforced ceiling with its source, or be listed below with
   the reason it has none.

   Run:  node tools/dose-limits.test.js      (browser part needs NB_BASE)
   ───────────────────────────────────────────────────────────────────────── */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = process.env.NB_BASE || 'http://127.0.0.1:8890';
global.window = global;
['pediatric-engine.js','pediatric-records.js','pediatric-catalog.js','pediatric-resolve.js','clinical-index.js']
  .forEach(f => require(path.join(ROOT, f)));
const CC = global.ClinicalContent, PR = global.PediatricRecords,
      PV = global.PediatricResolve, PE = global.PediatricEngine;
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? pass++ : fail++;
  console.log('  ' + (ok ? 'ok  ' : 'FAIL') + ' ' + n + (ok || d === undefined ? '' : '   ' + JSON.stringify(d))); };
const nums = s => (String(s).match(/\d+(\.\d+)?/g) || []).map(Number);
const drug = id => CC.byId('drug.' + id);
const WEIGHTS = [0.5, 1, 3, 5, 10, 20, 24.9, 25, 25.1, 35, 50, 55, 70, 80, 100, 150, 250];

console.log('\n1 · Adult and legacy store: every weight-based dose is classified');
/* No absolute single-dose maximum is stated for these in the sources read
   (label text in docs/sources, or the label named in the record). */
const NO_MAX = {
  'propofol#0':1,'propofol#1':1,'propofol#2':1,'ketamine#0':1,'ketamine#1':1,
  'rocuronium#0':1,'rocuronium#1':1,'rocuronium#2':1,'suxamethonium#0':1,'suxamethonium#1':1,
  'fentanyl#0':1,'fentanyl#2':1,'fentanyl#3':1,'morphine#0':1,'morphine#1':1,'remifentanil#2':1,
  'dexmedetomidine#1':1,'dexmedetomidine#2':1,'sugammadex#0':1,'sugammadex-immediate#0':1,
  /* The UK 200 mg figure is for local and regional use, not this indication. */
  'lidocaine-iv#0':1,
  'thiopental#0':1,'alfentanil#0':1,'alfentanil#1':1,'atracurium#0':1,
  'mivacurium#0':1,'mivacurium#1':1,'mivacurium#2':1
};
const seen = {};
CC.DRUGS.forEach(d => (d.doses || []).forEach((x, i) => {
  const key = d.id.slice(5) + '#' + i;
  const text = [x.note, x.label, x.display].filter(Boolean).join(' ');
  if (x.basisWeight){
    seen[key] = 1;
    if (x.capAbsolute == null){
      t(key + ' has no ceiling, and that is a recorded finding', !!NO_MAX[key]);
      t('...and its text states no maximum', !/maximum (single|dose|of)|not (to )?exceed|\bmax\b/i.test(text), text);
    } else {
      t(key + ' names the source of its ceiling and prints it', (x.maxEvidence || '').length > 40 && !!x.max, x.maxEvidence);
      const over = WEIGHTS.filter(w => {
        const parts = String(CC.renderDose(x, w).val).split(' / ');
        const lim = [x.capAbsolute, x.alt ? x.alt.capAbsolute : null];
        return parts.some((p, k) => nums(p).some(n => n > lim[k] + 1e-9));
      });
      t('...and no weight from 0.5 to 250 kg prints above it', over.length === 0, over);
      const top = nums(CC.renderDose(x, 250).val.split(' / ')[0]).pop();
      t('...and the ceiling is actually reached', top === x.capAbsolute, top);
    }
  }
}));
t('the no-maximum list names no dose that has gone', Object.keys(NO_MAX).every(k => seen[k]),
  Object.keys(NO_MAX).filter(k => !seen[k]));

console.log('\n2 · Glycopyrrolate, by indication and population');
{
  const g = drug('glycopyrrolate').doses;
  const iv = g.find(x => x.route === 'IV' && x.population === 'paediatric');
  const at = (d, w) => CC.renderDose(d, w).val;
  [[5,'0.02'],[10,'0.04'],[20,'0.08'],[24,'0.096'],[25,'0.1'],[26,'0.1'],[35,'0.1'],[55,'0.1'],[90,'0.1']]
    .forEach(([w, v]) => t('intraoperative IV, child ' + w + ' kg = ' + v + ' mg', at(iv, w) === v, at(iv, w)));
  const im = p => g.find(x => x.route === 'IM' && x.population === p);
  t('premedication IM, child: 0.2 mg from 50 kg', at(im('paediatric'), 49) === '0.2' && at(im('paediatric'), 80) === '0.2');
  t('premedication IM, adult: 0.4 mg from 100 kg', at(im('adult'), 80) === '0.32' && at(im('adult'), 130) === '0.4');
  t('without a weight the rule is still per kg', CC.renderDose(iv, null).val === '0.004');
}

console.log('\n3 · A stated maximum is never rounded up');
['lidocaine','bupivacaine','levobupivacaine','ropivacaine'].forEach(id => {
  const d = drug(id).doses[0], bad = [];
  for (let w = 1; w <= 200; w += 0.5){
    const p = CC.renderDose(d, w).val.split(' / ').map(Number);
    if (p[0] > Math.min(d.value * w, d.capAbsolute) + 1e-6) bad.push(w);
    if (d.alt && p[1] > Math.min(d.alt.value * w, d.alt.capAbsolute) + 1e-6) bad.push(w + 'alt');
  }
  t(id + ' at every half kilogram to 200 kg', bad.length === 0, bad.slice(0, 5));
});

console.log('\n4 · Pediatric records');
{
  let bad = [], text = [], rates = [];
  PR.RECORDS.forEach(r => {
    WEIGHTS.forEach(w => {
      const q = PV.quantityAmount(r.dose, w, r.maxSingle);
      if (r.maxSingle && nums(q.val).some(n => n > r.maxSingle.value + 1e-9)) bad.push(r.id + '@' + w);
      const inf = PV.rateWithin(r.infusion, w);
      if (inf && r.infusion.maxRate && inf.max * w > r.infusion.maxRate.value + 1e-9) rates.push(r.id + '@' + w);
    });
    const quoted = [r.dose && r.dose.note, r.infusion && r.infusion.note, r.evidence && r.evidence.excerpt]
      .concat(r.warnings || []).filter(Boolean).join(' ')
      .replace(/no maximum|neither label gives a maximum[^.]*|maximum (block|neuromuscular)/gi, '');
    if (/maximum|not exceed/i.test(quoted) && !r.maxSingle && !(r.infusion && r.infusion.maxRate)) text.push(r.id);
  });
  t('no record computes above its maximum at any weight', bad.length === 0, bad);
  t('no record states a maximum it does not enforce', text.length === 0, text);
  t('both etomidate records stop at 60 mg, as the adult one does',
    PR.RECORDS.filter(r => r.drug === 'etomidate').every(r => r.maxSingle && r.maxSingle.value === 60));
  t('no infusion passes its hourly maximum', rates.length === 0, rates);
  const m = PR.RECORDS.find(r => r.id === 'morphine.infusion.iv.from-1y');
  t('morphine infusion is untouched at 79 kg', PV.rateWithin(m.infusion, 79).max === 0.05);
  t('...meets 4 mg/h at 80 kg', PV.rateWithin(m.infusion, 80).max === 0.05);
  t('...and narrows to 0.04 mg/kg/h at 100 kg', PV.rateWithin(m.infusion, 100).max === 0.04);
  t('...without altering the stored record', m.infusion.max === 0.05);
  t('...and the row prints the hourly maximum', /maximum 4 mg\/h/.test(PV.rowForRecord(m, 100, 'infusion').ind));
  const clone = o => JSON.parse(JSON.stringify(o));
  const wrong = clone(m); wrong.infusion.maxRate.unit = 'mcg/h';
  t('a mismatched hourly unit is refused by the schema',
    (PR.validateRecord || PR.validate)(wrong).some(e => /maxRate/.test(typeof e === 'string' ? e : JSON.stringify(e))));
}

console.log('\n5 · Unit conversion and boluses');
{
  const q = { min:4, max:8, unit:'mcg/kg', basis:'per-kg' };
  t('a mg ceiling binds a mcg dose', PV.quantityAmount(q, 50, { value:0.2, unit:'mg' }).val === '200');
  t('a mcg ceiling binds a mg dose',
    PV.quantityAmount({ value:0.02, unit:'mg/kg' }, 60, { value:600, unit:'mcg' }).val === '0.6');
  t('a ceiling in an unconvertible unit withholds the amount',
    PV.quantityAmount(q, 50, { value:1, unit:'units' }).val === '');
  t('a loading bolus with no ceiling still scales',
    PV.quantityAmount({ value:0.6, unit:'mg/kg' }, 20, null).val === '12');
  const f = (rate, unit, w) => PE.infusion({ rate, rateUnit:unit, weightKg:w, concentration:1, concentrationUnit:'mg', perMl:1 });
  t('0.05 mg/kg/h at 20 kg is 1 mg/h and 1 mL/h of 1 mg/mL',
    Math.abs(f(0.05,'mg/kg/h',20).mgPerHour - 1) < 1e-9 && Math.abs(f(0.05,'mg/kg/h',20).mlPerHour - 1) < 1e-9);
  t('0.25 mcg/kg/min at 20 kg is 0.3 mg/h', Math.abs(f(0.25,'mcg/kg/min',20).mgPerHour - 0.3) < 1e-9);
}

console.log('\n6 · Age and weight boundaries');
{
  const on = (id, age, w) => {
    const r = PR.RECORDS.find(x => x.id === id);
    return PR.recordEligibility(r, { age, weightKg:w }).eligible;
  };
  const y = v => ({ value:v, unit:'years' }), mo = v => ({ value:v, unit:'months' }), dy = v => ({ value:v, unit:'days' });
  [['morphine.intraop.iv.from-1y', mo(11), 9, false], ['morphine.intraop.iv.from-1y', y(1), 10, true],
   ['morphine.recovery.iv.3-12mo', mo(2), 5, false], ['morphine.recovery.iv.3-12mo', mo(3), 6, true],
   ['morphine.recovery.iv.3-12mo', mo(11), 9, true], ['morphine.recovery.iv.3-12mo', mo(12), 10, false],
   ['morphine.recovery.iv.from-12mo', mo(12), 10, true],
   ['propofol.induction.1mo-3y', y(3), 14, false], ['propofol.induction.over-3y', y(3), 14, true],
   ['propofol.induction.over-3y', y(16), 60, true], ['propofol.induction.over-3y', y(17), 60, false],
   ['atropine.premed.iv', dy(5), 2.9, false], ['atropine.premed.iv', dy(5), 3, true],
   ['suxamethonium.intubation.iv.infant', mo(6), 7, false], ['suxamethonium.intubation.iv.6mo-2y', mo(6), 7, true],
   ['suxamethonium.intubation.iv.6mo-2y', y(2), 12, false], ['suxamethonium.intubation.iv.child', y(2), 12, true]
  ].forEach(([id, a, w, want]) => t(id + ' at ' + a.value + ' ' + a.unit + ', ' + w + ' kg: ' + (want ? 'in' : 'out'),
    on(id, a, w) === want));
}

console.log('\n7 · Morphine records answer only their own indication');
{
  const R = id => PV.ROUTE[id].phases.join();
  t('intraoperative dose answers induction only', R('morphine.intraop.iv.from-1y') === 'induction,peri-induction', R('morphine.intraop.iv.from-1y'));
  ['morphine.recovery.iv.3-12mo','morphine.recovery.iv.from-12mo'].forEach(id =>
    t(id + ' answers recovery only', R(id) === 'recovery', R(id)));
  t('the infusion never answers induction', !/induction/.test(R('morphine.infusion.iv.from-1y')), R('morphine.infusion.iv.from-1y'));
  const ms = PR.RECORDS.filter(r => r.drug === 'morphine'), was = ms.map(r => r.status);
  ms.forEach(r => { r.status = PR.STATUS.PUBLISHED; });
  const ask = (a, w) => PV.row('drug.morphine', { age:a, weightKg:w }, ['induction','peri-induction','(unphased)'], false);
  const infant = ask({ value:6, unit:'months' }, 7), child = ask({ value:6, unit:'years' }, 20);
  t('with everything published, a 6-month-old gets no recovery bolus at induction', !infant || infant.withheld || !infant.val, infant && infant.pedRecord);
  t('...and a 6-year-old gets the intraoperative record', child && child.pedRecord === 'morphine.intraop.iv.from-1y', child && child.pedRecord);
  ms.forEach((r, i) => { r.status = was[i]; });
  t('no record was left published', PR.RECORDS.every(r => !PR.isActionable(r)));
}

(async () => {
  console.log('\n8 · The page: emergency, crisis and local anesthetic calculators');
  const { chromium } = require('playwright');
  const mock = fs.readFileSync(process.env.NB_MOCK || path.join(__dirname, 'fixtures/supabase-mock.js'), 'utf8');
  const b = await chromium.launch({ executablePath: process.env.PW_CHROME || undefined });
  const pg = await b.newPage();
  await pg.route('**/*', r => { const u = r.request().url();
    if (u.startsWith(BASE)) return r.continue();
    if (/jsdelivr.*supabase/.test(u)) return r.fulfill({ contentType:'application/javascript', body:mock });
    return r.abort(); });
  await pg.goto(BASE + '/engine.html', { waitUntil:'domcontentloaded' });
  await pg.waitForFunction(() => window.ClinicalContent && typeof compute === 'function');
  const read = (age, w) => pg.evaluate(([age, w]) => {
    [['i-age-unit','years'],['i-age',age],['i-weight',w],['i-height',age < 16 ? 150 : 175],['i-sex','M']].forEach(([i, v]) => {
      const e = document.getElementById(i); if (!e) return; e.value = String(v);
      e.dispatchEvent(new Event('input', { bubbles:true })); e.dispatchEvent(new Event('change', { bubbles:true })); });
    compute();
    const flat = document.body.textContent.replace(/\s+/g, ' ');
    const after = (label, unit) => { const m = flat.match(new RegExp(label + '\\s*([\\d.]+)\\s*' + unit)); return m ? +m[1] : null; };
    const cr = id => CRISIS.find(c => c[0] === id)[3](crisisWeight()).doses;
    const row = (id, n) => (cr(id).find(d => d[0] === n) || [])[1];
    const card = [...document.querySelectorAll('.tb-c')].find(c => /glycopyrr/i.test(c.textContent));
    return { w:crisisWeight(), adr:after('Emergency drugsAdrenaline','mcg'), atr:after('maximum 1 mgAtropine','mcg'),
      defib:after('2 mg/kgDefibrillation','J'), ca:after('Calcium','mg'),
      l1:after('Lidocaine 1% \\(10 mg/mL\\)','mL'), l2:after('Lidocaine 2% \\(20 mg/mL\\)','mL'),
      bu:after('Bupivacaine 0.5% \\(5 mg/mL\\)','mL'), ro:after('Ropivacaine 0.75% \\(7.5 mg/mL\\)','mL'),
      lipid:row('last','Lipid 20% bolus'), lipidInf:row('last','Lipid 20% infusion'), arrest:row('arrest','Pediatric adrenaline'),
      glyco:card ? card.innerText.replace(/\s+/g, ' ') : null };
  }, [age, w]);
  const c6 = await read(6, 20), c10 = await read(10, 35), c14 = await read(14, 110), a70 = await read(40, 70), a150 = await read(40, 150);
  t('6 y 20 kg: ordinary doses unchanged', c6.adr === 200 && c6.atr === 400 && c6.defib === 80, c6);
  t('10 y 35 kg: atropine stops at 500 mcg', c10.atr === 500, c10.atr);
  t('10 y 35 kg: glycopyrrolate card prints 0.1 mg and its maximum', /0\.1\s?mg$/.test(c10.glyco || '') && /max 0\.1 mg/.test(c10.glyco || ''), c10.glyco);
  t('14 y 110 kg: adrenaline 1000, atropine 600, defibrillation 360', c14.adr === 1000 && c14.atr === 600 && c14.defib === 360, c14);
  t('14 y 110 kg: arrest adrenaline 1000 mcg', /≈ 1000 mcg$/.test(c14.arrest), c14.arrest);
  t('70 kg: local anesthetic volumes 30, 15, 28, 28 mL', a70.l1 === 30 && a70.l2 === 15 && a70.bu === 28 && a70.ro === 28, a70);
  t('150 kg: volumes stop at 30, 15, 30, 40 mL', a150.l1 === 30 && a150.l2 === 15 && a150.bu === 30 && a150.ro === 40, a150);
  t('150 kg: calcium chloride stops at 1000 mg', a150.ca === 1000, a150.ca);
  t('150 kg: lipid bolus 100 mL, infusion as a fixed volume', /≈ 100 mL/.test(a150.lipid) && /250 mL over/.test(a150.lipidInf), [a150.lipid, a150.lipidInf]);
  t('20 kg: lipid stays weight-based', /≈ 30 mL/.test(c6.lipid) && /≈ 5 mL\/min/.test(c6.lipidInf), [c6.lipid, c6.lipidInf]);
  await b.close();
  console.log('\ndose-limits: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
