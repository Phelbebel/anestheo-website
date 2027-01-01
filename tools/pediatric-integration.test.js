#!/usr/bin/env node
/* pediatric-integration.test.js
 *
 * THE PEDIATRIC RECORDS, ON THE CARDS — asserted in a real browser against
 * the real engine.html, and in a sandbox against a simulated public host.
 *
 * ── WHAT THIS SUITE EXISTS FOR ────────────────────────────────────────────
 * Phase 1 built the engine. Phase 2 built 42 evidence-verified records and
 * the validation layer around them. Neither was ever wired to a drug card:
 * engine.html loaded pediatric-engine.js, which holds no dose for any drug
 * at any age by design, and every pediatric card read "Pediatric dose not
 * reviewed" while the records sat in a file nothing fetched. The clinical
 * owner reported seeing no pediatric doses at all, and they were right.
 *
 * ── WHAT IS ASSERTED ──────────────────────────────────────────────────────
 *   A  the store reaches the page at all, and the routing table and the
 *      catalogue agree about which records exist
 *   B  PRODUCTION IS UNCHANGED: with no approved record, not one draft
 *      number reaches a card, and the test banner stays down
 *   C  THE PREVIEW CANNOT BE REACHED FROM A PUBLIC HOST. Asserted against a
 *      simulated anestheo.com, with the flag set, which is the case a
 *      browser on localhost cannot test
 *   D  in the preview, every pediatric dose carries DRAFT in text, the
 *      banner is up, and the two are produced by one predicate
 *   E  the calculated amount for each age group is the record's own figure
 *      multiplied by the weight, to the digit
 *   F  NO ADULT DOSE IS EVER APPLIED TO A CHILD: every pediatric number on
 *      a card is traceable to a named pediatric record
 *   G  adult behaviour is untouched, and sixteen- and seventeen-year-olds
 *      keep the coverage they had
 *   H  an unusable weight produces no pediatric arithmetic
 *   I  overlapping reviewed bands withhold and say so rather than letting
 *      catalogue order pick the dose
 *   J  the documented gaps reach the card as their own reason
 *
 * Requires the site served locally; set NB_BASE to override the address and
 * PW_CHROME to override the browser.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.PW_CHROME ||
  '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const BASE = process.env.NB_BASE || 'http://127.0.0.1:8890';

let pass = 0, fail = 0; const fails = [];
function t(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else {
    fail++; fails.push(name + '  ' + JSON.stringify(detail));
    console.log('  FAIL ' + name + '  ' + JSON.stringify(detail));
  }
}

/* ── A SANDBOXED COPY OF THE STORE, ON ANY HOSTNAME WE LIKE ───────────────
   The browser half of this suite necessarily runs on 127.0.0.1, which is a
   host the preview is allowed on. The one case that matters most — a public
   host with the flag set — is therefore untestable there, so it is tested
   here instead, against the same files the page loads.                     */
function loadStore(hostname, protocol) {
  const g = { console };
  g.window = g; g.globalThis = g; g.self = g;
  g.location = { protocol: protocol || 'https:', hostname: hostname };
  g.document = undefined;
  vm.createContext(g);
  ['pediatric-engine.js', 'pediatric-records.js', 'pediatric-catalog.js',
   'pediatric-tci.js', 'pediatric-approvals.js', 'clinical-index.js',
   'pediatric-resolve.js'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), g, { filename: f });
  });
  return g;
}

async function open(opts = {}) {
  const b = await chromium.launch({ executablePath: CHROME });
  const ctx = await b.newContext({
    viewport: opts.viewport || { width: 1440, height: 1000 }
  });
  if (opts.preview) await ctx.addInitScript(() => { window.__PED_PREVIEW = true; });
  const pg = await ctx.newPage();
  /* THE BLOCKED-CDN NOISE IS NOT THIS SUITE'S BUSINESS. cdn.jsdelivr.net is
     unreachable from the test sandbox, so the Supabase SDK never loads and
     auth.js and navbar.js throw on it. The same four messages appear on an
     unmodified checkout of main; anything else is a real error and fails. */
  const CDN_NOISE = /jsdelivr|supabase|net::ERR|404|createClient|reading 'auth'|navbar init error/;
  const errors = [];
  pg.on('pageerror', e => { if (!CDN_NOISE.test(e.message)) errors.push('PAGEERROR: ' + e.message); });
  pg.on('console', m => {
    const s = m.text();
    if (m.type() === 'error' && !CDN_NOISE.test(s)) errors.push('CONSOLE: ' + s);
  });
  await pg.goto(BASE + '/engine.html', { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1800);
  return { b, ctx, pg, errors };
}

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
    set('i-weight', weight); set('i-height', height);
    if (sex !== undefined) set('i-sex', sex);
    if (asa !== undefined) set('i-asa', asa);
  }, [age, unit, weight, height, sex, asa]);
  await pg.waitForTimeout(650);
}

const readCards = pg => pg.evaluate(() => {
  const bar = document.getElementById('ped-preview-bar');
  return {
    banner: bar ? !bar.hidden : null,
    bannerText: bar && !bar.hidden ? bar.innerText : '',
    cards: Array.from(document.querySelectorAll('.tb-c')).map(c => ({
      name: (c.querySelector('.tb-c-n') || {}).textContent || '',
      use: (c.querySelector('.tb-c-u') || {}).textContent || '',
      rule: (c.querySelector('.tb-c-r') || {}).textContent || '',
      amount: (c.querySelector('.tb-c-a') || {}).textContent || '',
      cov: (c.querySelector('.tb-c-cov') || {}).textContent || '',
      draftText: (c.querySelector('.tb-c-draft') || {}).textContent || '',
      ped: c.getAttribute('data-ped'),
      draft: c.getAttribute('data-ped-draft'),
      record: c.getAttribute('data-ped-record'),
      label: c.getAttribute('aria-label') || ''
    }))
  };
});
const cardFor = (snap, name) =>
  snap.cards.filter(c => c.name.trim().toLowerCase() === name.toLowerCase())[0] || null;

/* The five age groups the clinical owner asked to see, plus the two the
   boundary arguments turn on. Synthetic patients, all of them. */
const GROUPS = [
  { key:'neonate',    label:'Term neonate, 5 days',   age:5,  unit:'d',  weight:3.4,  height:50 },
  { key:'infant',     label:'Infant, 8 months',       age:8,  unit:'mo', weight:8.5,  height:70 },
  { key:'toddler',    label:'Toddler, 2 years',       age:2,  unit:'y',  weight:12,   height:87 },
  { key:'child',      label:'Child, 6 years',         age:6,  unit:'y',  weight:20,   height:115 },
  { key:'schoolage',  label:'Child, 10 years',        age:10, unit:'y',  weight:32,   height:140 },
  { key:'adolescent', label:'Adolescent, 15 years',   age:15, unit:'y',  weight:55,   height:165 }
];

(async () => {
  console.log('\n=== PEDIATRIC INTEGRATION · RECORDS ON THE CARDS ===========');

  /* ══ A · THE STORE, AND THE ROUTING TABLE ══════════════════════════════ */
  console.log('\n── A · the store reaches the page ──────────────────────────');
  {
    const g = loadStore('localhost', 'http:');
    const PRv = g.PediatricResolve, PR = g.PediatricRecords;
    t('the resolver loads', !!PRv && PRv.ready(), { ready: PRv && PRv.ready() });
    t('the catalogue holds 49 records', PR.RECORDS.length === 49, { n: PR.RECORDS.length });
    /* EVERY RECORD MUST PRINT ITS OWN FIGURE. "Up to 4 mg/kg" has a maximum
       and no minimum, and used to render as nothing at all. */
    const blank = PR.RECORDS.filter(r => !PRv.quantityRule(
      (PRv.ROUTE[r.id] || {}).primary === 'infusion' ? (r.infusion || r.dose) : (r.dose || r.infusion)));
    t('no record renders as a blank dose', blank.length === 0, { blank: blank.map(r => r.id) });
    t('a maximum-only dose computes its ceiling',
      PRv.quantityAmount({ max:4, unit:'mg/kg' }, 20, { value:150, unit:'mg' }).val === 'up to 80' &&
      PRv.quantityAmount({ max:4, unit:'mg/kg' }, 50, { value:150, unit:'mg' }).val === 'up to 150');
    const ids = PR.RECORDS.map(r => r.id);
    const routed = Object.keys(PRv.ROUTE);
    const unrouted = ids.filter(i => !PRv.ROUTE[i]);
    const orphan = routed.filter(i => ids.indexOf(i) < 0);
    t('every record is routed to a phase', unrouted.length === 0, { unrouted });
    t('every route names a real record', orphan.length === 0, { orphan });
    {
      const im = PR.RECORDS.find(r => r.id === 'midazolam.premed.im');
      const was = im.status; im.status = PR.STATUS.PUBLISHED;
      const seventeen = { age:{ value:17, unit:'years' }, weightKg:60 };
      const ctx = ['induction','peri-induction','(unphased)'];
      t('a published IM record does not displace an existing IV dose at 17 years',
        PRv.row('drug.midazolam', seventeen, ctx, true) === null);
      im.status = was;
    }
    t('no record is actionable yet', PR.RECORDS.filter(PR.isActionable).length === 0,
      { actionable: PR.RECORDS.filter(PR.isActionable).map(r => r.id) });
    /* The drug-id mapping is the whole bridge; if it breaks, every card
       silently falls back to the legacy store and nothing fails loudly. */
    const unmapped = [...new Set(PR.RECORDS.map(r => r.drug))]
      .filter(k => !g.ClinicalContent.byId('drug.' + k));
    t('every record maps onto a clinical-index drug', unmapped.length === 0, { unmapped });
  }

  /* ══ C · THE PREVIEW CANNOT BE REACHED FROM A PUBLIC HOST ══════════════ */
  console.log('\n── C · the public site cannot show a draft dose ────────────');
  for (const host of ['anestheo.com', 'www.anestheo.com', 'evil-localhost.example.com',
                      'localhost.attacker.net', '127.0.0.1.nip.io']) {
    const g = loadStore(host, 'https:');
    g.__PED_PREVIEW = true;                      /* the flag, set and useless */
    const PRv = g.PediatricResolve;
    t('preview refused on ' + host, PRv.previewAllowed() === false && PRv.previewOn() === false,
      { allowed: PRv.previewAllowed(), on: PRv.previewOn() });
    const row = PRv.row('drug.propofol', { age:{ value:6, unit:'y' }, weightKg:20 },
                        ['induction'], false);
    t('no dose from ' + host, !!row && row.withheld === true,
      { withheld: row && row.withheld, val: row && row.val });
  }
  {
    const g = loadStore('localhost', 'http:');
    t('preview allowed on localhost', g.PediatricResolve.previewAllowed() === true);
    t('and still off until the flag is set', g.PediatricResolve.previewOn() === false);
    t('mode reads production by default', g.PediatricResolve.mode() === 'production');
  }

  /* ══ I · OVERLAPPING BANDS ARE NOT RESOLVED BY FILE ORDER ══════════════ */
  console.log('\n── I · overlapping reviewed bands withhold ─────────────────');
  {
    const g = loadStore('localhost', 'http:');
    g.__PED_PREVIEW = true;
    const PRv = g.PediatricResolve;
    const ask = (id, age, ph) => PRv.row(id, { age, weightKg: 12 }, ph, false);
    /* The 12-month overlap that this gate was written for NO LONGER EXISTS:
       the 2026-12-26 correction replaced the invented 1-year boundary with the
       US label's own 6-month and 2-year bands, so a 12-month-old now falls in
       exactly one record. The assertions below are therefore stronger, not
       weaker — they pin the corrected bands AND keep a real overlap under test
       (midazolam at exactly 12 years, which both labels genuinely print in two
       bands) so the conflict machinery itself is still exercised. */
    const sux12 = ask('drug.suxamethonium', { value:12, unit:'mo' }, ['intubation']);
    t('suxamethonium at 12 months answers from the 6-months-to-2-years record alone',
      !!sux12 && !sux12.withheld && sux12.pedRecord === 'suxamethonium.intubation.iv.6mo-2y',
      { rec: sux12 && sux12.pedRecord, rule: sux12 && sux12.doseRule });
    t('...and it is the label band 1-2 mg/kg, not the 2 mg/kg infant dose',
      !!sux12 && String(sux12.doseRule).indexOf('1') === 0,
      { rule: sux12 && sux12.doseRule });
    const sux5d = ask('drug.suxamethonium', { value:5, unit:'d' }, ['intubation']);
    t('a 5-day-old still takes the 2 mg/kg neonatal record',
      !!sux5d && sux5d.pedRecord === 'suxamethonium.intubation.iv.infant',
      { rec: sux5d && sux5d.pedRecord, rule: sux5d && sux5d.doseRule });
    const sux2 = ask('drug.suxamethonium', { value:2, unit:'y' }, ['intubation']);
    t('at 2 years the older-child record answers alone',
      !!sux2 && !sux2.withheld && sux2.pedRecord === 'suxamethonium.intubation.iv.child',
      { rec: sux2 && sux2.pedRecord, rule: sux2 && sux2.doseRule });
    /* A real, source-borne overlap: both labels print "6 to 12 years" and
       "12 to 16 years", so twelve falls in both and the card must refuse. */
    const mdz = PRv.row('drug.midazolam', { age:{ value:12, unit:'y' }, weightKg:40 },
                        ['peri-induction'], false);
    t('midazolam at exactly 12 years withholds on the overlap',
      !!mdz && mdz.withheld === true, { cov: mdz && mdz.coverage });
    t('...and names both records',
      !!mdz && (mdz.pedConflict || []).length === 2, { conflict: mdz && mdz.pedConflict });
    t('...and prints no figure', !!mdz && !mdz.val && !mdz.doseRule,
      { val: mdz && mdz.val, rule: mdz && mdz.doseRule });
    const dex = ask('drug.dexmedetomidine', { value:2, unit:'y' }, ['peri-induction']);
    t('dexmedetomidine at exactly 2 years takes the 2-to-18 record',
      !!dex && dex.pedRecord === 'dexmedetomidine.procedural.2-18y',
      { rec: dex && dex.pedRecord, rule: dex && dex.doseRule });
    /* Ketamine and alfentanil quote sources with no lowest age, so they are
       withheld at every age, and the card says why. */
    [['drug.ketamine', ['induction']], ['drug.alfentanil', ['induction', 'peri-induction']]]
      .forEach(([id, ph]) => [[1,'mo'],[2,'y'],[8,'y'],[15,'y']].forEach(([v,u]) => {
        const r = ask(id, { value:v, unit:u }, ph);
        t(id + ' at ' + v + u + ' is withheld for want of a lowest age',
          !!r && r.withheld === true && !r.val && /lowest age not set/i.test(r.coverage || ''),
          { cov: r && r.coverage, val: r && r.val });
      }));
    /* The IV/IM rule is still tested, on this sandbox's own copies given the
       lowest age the clinical owner has yet to choose. */
    g.PediatricRecords.RECORDS.filter(r => r.drug === 'ketamine').forEach(r => {
      delete r.eligibility.minAgeUndocumented;
      r.eligibility.minAge = { value:1, unit:'months' };
    });
    const ket = ask('drug.ketamine', { value:1, unit:'mo' }, ['induction']);
    t('an IV and an IM record is not an overlap: IV answers',
      !!ket && !ket.withheld && ket.pedRecord === 'ketamine.induction.iv',
      { rec: ket && ket.pedRecord });
  }

  /* ══ E/F · THE ARITHMETIC, AGE GROUP BY AGE GROUP ══════════════════════ */
  console.log('\n── E · the amount is the record\'s figure times the weight ──');
  {
    const g = loadStore('localhost', 'http:');
    g.__PED_PREVIEW = true;
    const PRv = g.PediatricResolve, PR = g.PediatricRecords;
    /* Every expectation below is read out of the record, not written here,
       so the assertion cannot drift away from the catalogue — and a record
       whose dose is edited makes this fail rather than quietly re-render. */
    const check = (drugId, grp, phases) => {
      const p = { age: { value: grp.age, unit: grp.unit }, weightKg: grp.weight };
      const row = PRv.row(drugId, p, phases, false);
      if (!row || row.withheld) return null;
      const rec = PR.RECORDS.filter(r => r.id === row.pedRecord)[0];
      return { row, rec };
    };
    /* THE SHARED FORMATTER, NOT A SECOND COPY OF IT. A reimplementation
       here rounded 0.3 x 8.5 to 2.5 where clinical-index.js rounds it to
       2.6, which would have failed a correct product. What this suite is
       entitled to assert is that the AMOUNT IS THE RECORD'S FIGURE TIMES
       THE WEIGHT, capped where the record states a maximum — not how many
       significant figures the application chooses to print. */
    const num = g.ClinicalContent.fmtNum;
    const mul = v => String(num(v));
    GROUPS.forEach(grp => {
      ['drug.propofol', 'drug.suxamethonium', 'drug.atropine', 'drug.ketamine',
       'drug.midazolam', 'drug.rocuronium', 'drug.atracurium'].forEach(id => {
        const hit = check(id, grp, id === 'drug.suxamethonium' || id === 'drug.rocuronium' ||
                                   id === 'drug.atracurium'
          ? ['intubation'] : ['induction', 'peri-induction', '(unphased)']);
        if (!hit) return;
        const { row, rec } = hit;
        t(grp.key + ' · ' + id + ' cites a record', !!rec, { rec: row.pedRecord });
        if (!rec) return;
        const q = rec.dose && /\/kg$/.test(rec.dose.unit) ? rec.dose : null;
        if (!q) return;
        const cap = rec.maxSingle && rec.maxSingle.unit === rec.dose.unit.replace(/\/kg$/, '')
          ? rec.maxSingle.value : null;
        const clamp = v => (cap != null ? Math.min(v, cap) : v);
        const expect = (q.min != null && q.max != null)
          ? (() => {
              const lo = mul(clamp(q.min * grp.weight)), hi = mul(clamp(q.max * grp.weight));
              return lo === hi ? lo : lo + '\u2013' + hi;
            })()
          : mul(clamp(q.value * grp.weight));
        t(grp.key + ' · ' + id + ' amount = record x weight', row.val === expect,
          { got: row.val, want: expect, weight: grp.weight, rec: rec.id });
      });
    });
    /* No pediatric row may ever appear without naming the record behind it:
       that attribution is the only thing separating a reviewed figure from
       an adult number scaled down. */
    let unattributed = [];
    GROUPS.forEach(grp => {
      g.ClinicalContent.DRUGS.forEach(d => {
        const row = PRv.row(d.id, { age:{ value:grp.age, unit:grp.unit }, weightKg:grp.weight },
                            ['induction', 'peri-induction', 'intubation', '(unphased)'], false);
        if (row && !row.withheld && !row.pedRecord)
          unattributed.push(grp.key + ':' + d.id);
      });
    });
    t('no pediatric dose is printed without a named record',
      unattributed.length === 0, { unattributed });
  }

  /* ══ B · PRODUCTION, IN THE REAL PAGE ══════════════════════════════════ */
  console.log('\n── B · production shows no unapproved dose ─────────────────');
  {
    const { b, pg, errors } = await open({ preview: false });
    const state = await pg.evaluate(() => {
      const P = window.PediatricResolve;
      return P ? { ready: P.ready(), mode: P.mode(),
                   records: (window.PediatricRecords || {}).RECORDS.length } : null;
    });
    t('the page loads the record store', !!state && state.ready && state.records === 49, state);
    t('the page is in production mode', !!state && state.mode === 'production', state);
    for (const grp of GROUPS) {
      await setPatient(pg, { age:grp.age, unit:grp.unit, weight:grp.weight,
                             height:grp.height, sex:'M', asa:'I' });
      const snap = await readCards(pg);
      const drafts = snap.cards.filter(c => c.draft === '1');
      t(grp.key + ' · no draft dose on any card', drafts.length === 0,
        { drafts: drafts.map(d => d.name) });
      t(grp.key + ' · the test banner stays down', snap.banner === false, { banner: snap.banner });
      /* The point of the work: a withheld card must now say WHY, and the
         flat legacy string must be gone wherever the store has an answer. */
      const flat = snap.cards.filter(c => /^Pediatric dose not reviewed$/i.test(c.cov.trim()));
      t(grp.key + ' · no card falls back to the flat legacy string',
        flat.length === 0, { flat: flat.map(f => f.name) });
      const reasoned = snap.cards.filter(c => c.cov && c.ped === '1');
      t(grp.key + ' · withheld cards carry a pediatric reason', reasoned.length > 0,
        { n: reasoned.length, sample: reasoned.slice(0, 3).map(r => r.name + ': ' + r.cov.trim()) });
    }
    t('no JavaScript error in production mode', errors.length === 0, errors);
    await b.close();
  }

  /* ══ D/G/H/J · THE PREVIEW, IN THE REAL PAGE ═══════════════════════════ */
  console.log('\n── D · the preview marks every draft dose ──────────────────');
  {
    const { b, pg, errors } = await open({ preview: true });
    const mode = await pg.evaluate(() => window.PediatricResolve.mode());
    t('the page is in preview mode', mode === 'preview', { mode });

    const seen = {};
    for (const grp of GROUPS) {
      await setPatient(pg, { age:grp.age, unit:grp.unit, weight:grp.weight,
                             height:grp.height, sex:'M', asa:'I' });
      const snap = await readCards(pg);
      seen[grp.key] = snap;
      t(grp.key + ' · the test banner is up', snap.banner === true, { banner: snap.banner });
      t(grp.key + ' · the banner says not for clinical use',
        /not for clinical use/i.test(snap.bannerText), { text: snap.bannerText.slice(0, 80) });

      const dosed = snap.cards.filter(c => c.ped === '1' && !c.cov && c.amount.trim());
      t(grp.key + ' · pediatric doses are shown', dosed.length > 0,
        { n: dosed.length, sample: dosed.slice(0, 4).map(d => d.name + ' ' + d.amount) });
      /* Every one of them is marked, in text, in the attribute, and in the
         accessible name. A tint is not a warning. */
      const unmarked = dosed.filter(c => c.draft !== '1' || !/DRAFT/i.test(c.draftText) ||
                                         !/not approved/i.test(c.label));
      t(grp.key + ' · every draft dose is marked DRAFT', unmarked.length === 0,
        { unmarked: unmarked.map(u => u.name) });
      const untraced = dosed.filter(c => !c.record);
      t(grp.key + ' · every draft dose names its record', untraced.length === 0,
        { untraced: untraced.map(u => u.name) });
    }

    /* The record the preview chose, per group, spot-checked against the
       catalogue's own bands. These are the clinical facts the owner is
       being asked to approve, so they are named explicitly. */
    const expect = [
      ['neonate',    'Suxamethonium', 'suxamethonium.intubation.iv.infant', '6.8'],
      ['neonate',    'Atropine',      'atropine.premed.iv',                 '0.034\u20130.068'],
      ['infant',     'Propofol',      'propofol.induction.1mo-3y',          '21\u201334'],
      ['infant',     'Midazolam',     'midazolam.sedation.iv.6mo-5y',       '0.43\u20130.85'],
      ['child',      'Atracurium',    'atracurium.intubation',              '6\u201312'],
      ['child',      'Dexmedetomidine','dexmedetomidine.procedural.2-18y',  '40'],
      ['schoolage',  'Mivacurium',    'mivacurium.intubation.7mo-12y',      '6.4'],
      ['adolescent', 'Suxamethonium', 'suxamethonium.intubation.iv.child',  '55']
    ];
    expect.forEach(([grp, drug, rec, amount]) => {
      const c = cardFor(seen[grp], drug);
      t(grp + ' · ' + drug + ' = ' + amount + ' from ' + rec,
        !!c && c.record === rec && c.amount.replace(/[a-zA-Z\u00b7\s]/g, '') === amount,
        { record: c && c.record, amount: c && c.amount });
    });

    ['infant', 'toddler', 'child', 'schoolage', 'adolescent'].forEach(k => {
      const c = cardFor(seen[k], 'Ketamine');
      t(k + ' \u00b7 Ketamine prints no amount and says the lowest age is not set',
        !!c && !c.amount.trim() && /lowest age not set/i.test(c.cov),
        { amount: c && c.amount, cov: c && c.cov });
    });

    /* ── J · a documented gap arrives as its own reason ─────────────── */
    /* UPDATED 2026-12-28 when intravenous morphine records were added. The
       board asks an intravenous question, so from 1 year it takes the IV
       titration (0.05-0.1 mg/kg) and never the SC/IM 5-10 mg record, whose
       figure is five times larger at 20 kg. */
    [['toddler', '0.6\u20131.2'], ['child', '1\u20132'], ['schoolage', '1.6\u20133.2'],
     ['adolescent', '2.8\u20135.5']].forEach(([g, want]) => {
      const m = cardFor(seen[g], 'Morphine');
      t('morphine \u00b7 ' + g + ' = ' + want + ' mg from the IV titration record, draft',
        !!m && !!m.draft && m.record === 'morphine.intraop.iv.from-1y' &&
        m.amount.replace(/[a-zA-Z\u00b7\s]/g, '') === want,
        { record: m && m.record, amount: m && m.amount });
    });
    t('morphine prints nothing on the board under 1 year',
      ['neonate','infant'].every(k => {
        const m = cardFor(seen[k], 'Morphine'); return m && !m.amount.trim(); }), {});
    t('...and the neonate is given a specific reason',
      (() => { const m = cardFor(seen.neonate, 'Morphine');
               return !!m && /source excludes|reviewed age/i.test(m.cov); })(),
      { cov: (cardFor(seen.neonate, 'Morphine') || {}).cov });
    const lido = cardFor(seen.child, 'Lidocaine IV');
    t('lidocaine IV is refused below 12 years with the band reason',
      !!lido && /reviewed age range/i.test(lido.cov), { cov: lido && lido.cov });

    /* ── H · an unusable weight produces no pediatric arithmetic ────── */
    await setPatient(pg, { age:8, unit:'y', weight:500, height:130, sex:'M', asa:'I' });
    const bad = await readCards(pg);
    const computed = bad.cards.filter(c => c.ped === '1' && c.amount.trim());
    t('a 500 kg eight-year-old gets no pediatric amount', computed.length === 0,
      { computed: computed.map(c => c.name + ' ' + c.amount) });
    await setPatient(pg, { age:8, unit:'y', weight:null, height:130, sex:'M', asa:'I' });
    const now = await readCards(pg);
    const stale = now.cards.filter(c => c.ped === '1' && c.amount.trim());
    t('clearing the weight clears every pediatric amount', stale.length === 0,
      { stale: stale.map(c => c.name + ' ' + c.amount) });

    /* ── G · the adult board is untouched ──────────────────────────── */
    await setPatient(pg, { age:40, unit:'y', weight:80, height:175, sex:'M', asa:'II' });
    const adult = await readCards(pg);
    t('no card on an adult board comes from the pediatric store',
      adult.cards.every(c => c.ped !== '1'),
      { ped: adult.cards.filter(c => c.ped === '1').map(c => c.name) });
    t('the test banner does not claim an adult page is draft-dosed',
      adult.cards.every(c => c.draft !== '1'), {});
    const adultDosed = adult.cards.filter(c => c.amount.trim()).length;
    t('the adult board still carries its doses', adultDosed >= 14, { adultDosed });

    /* Sixteen and seventeen are the ages the clinical owner required keep
       the coverage they have while per-medication eligibility lands. */
    for (const age of [16, 17]) {
      await setPatient(pg, { age, unit:'y', weight:65, height:172, sex:'F', asa:'I' });
      const s = await readCards(pg);
      const dosed = s.cards.filter(c => c.amount.trim()).length;
      t(age + '-year-old keeps the dosing coverage they had', dosed >= 14, { dosed });
      const displaced = s.cards.filter(c => c.ped === '1' && c.draft === '1');
      t(age + '-year-old: no draft number displaces an adult dose',
        displaced.every(c => !c.amount.trim()), { displaced: displaced.map(c => c.name) });
    }

    t('no JavaScript error in preview mode', errors.length === 0, errors);
    await b.close();
  }

  console.log('\n============================================================');
  console.log('pediatric-integration: ' + pass + ' passed, ' + fail + ' failed');
  console.log('============================================================');
  if (fail) { fails.forEach(f => console.log('  · ' + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
