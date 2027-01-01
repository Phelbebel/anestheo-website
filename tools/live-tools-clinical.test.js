#!/usr/bin/env node
/* live-tools-clinical.test.js
 *
 * TWO CLINICAL SAFETY LAYERS IN LIVE TOOLS.
 *
 * ── ONE: OBSTETRIC CONTEXT IS NEVER INFERRED ──────────────────────────────
 * The page used to decide obstetric content with a regex whose match list
 * included `hysterect` and `gyn`. A woman having a hysterectomy was therefore
 * shown Caesarean spinal dosing, labour epidural mixes and uterotonics,
 * because a gynaecological field had been read as a delivering patient. It is
 * not one, and the two are not the same specialty even.
 *
 * A later revision required female sex plus a recognised obstetric procedure,
 * which fixed the hysterectomy and left a different hole: a one-year-old girl
 * booked for Caesarean section came out VALID, and the obstetric modules
 * loaded. Sex is not enough on its own either.
 *
 * The rule now is: recognised obstetric procedure, sex recorded as female,
 * and — where the recorded age is paediatric — an explicit confirmation from
 * the clinician. No age threshold is invented anywhere; `pediatric` is the
 * band this application already used to choose paediatric airway and fluid
 * behaviour, handed to the catalogue rather than re-derived inside it.
 *
 * Requires-context, not incompatible, is the deliberate choice for the
 * paediatric female: an adolescent obstetric case is real, and the answer is
 * to let it be confirmed rather than to silently accept or silently reject.
 *
 * ── TWO: NO FABRICATED PAEDIATRIC VALUES ──────────────────────────────────
 * The estimate assistant is built and switched off. There is no verified
 * growth dataset in this repository, so growth-reference.js exports null and
 * the component renders nothing at all — not a disabled panel, not a teaser.
 * A control describing a feature the product cannot perform is a promise it
 * does not keep, and on a page whose output is drug doses that is worse than
 * absence. These tests hold that line and, using a stub, also hold the rules
 * that will apply the day real data arrives: never auto-fill, mark what was
 * estimated, and let a measured value win.
 */
const { chromium } = require('/home/user/anestheo-website/node_modules/playwright');
const fs = require('fs');

const REPO = '/home/user/anestheo-website';
const BASE = process.env.NB_BASE || 'http://127.0.0.1:8890';
const MOCK = fs.readFileSync(process.env.NB_MOCK || require('path').join(__dirname, 'fixtures', 'supabase-mock.js'), 'utf8');

let pass = 0, fail = 0;
const fmt = d => d === undefined ? '' : (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 180);
const t = (n, ok, d) => {
  if (ok) { pass++; console.log('  ok   ' + n.padEnd(64) + ' ' + fmt(d)); }
  else    { fail++; console.log('  FAIL ' + n.padEnd(64) + ' ' + fmt(d)); }
};

const read = p => fs.readFileSync(REPO + '/' + p, 'utf8');
const code = s => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ').replace(/<!--[\s\S]*?-->/g, ' ');

const PROC  = read('procedures.js');
const PROCC = code(PROC);
const ENG   = read('engine.html');
const ENGC  = code(ENG);
const GROW  = read('growth-reference.js');
const GROWC = code(GROW);
const IDX   = read('clinical-index.js');
const IND   = read('induction.js');
const INDC  = code(IND);

/* The SED[] literal on its own — the legacy TIVA/TCI/sedation reference.
   Several assertions below are made against the source rather than the DOM
   because only the selected tab renders, so a sweep of the default view
   would never reach the other panels. SEDCOUNT pins the panel count so
   removing a duplicated dose row cannot quietly remove a whole screen. */
const SEDSRC = (/var SED = \[[\s\S]*?\n\];/.exec(ENG) || [''])[0];
const SEDCOUNT = (SEDSRC.match(/function\(w\)\{ return \{ blocks:/g) || []).length;


/* Drive one case and report everything that matters about it. */
const CASE = c => `(() => {
  newCase();
  const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
  set('i-age', ${JSON.stringify(c.age)});
  set('i-age-unit', 'y');
  set('i-sex', ${JSON.stringify(c.sex)});
  set('i-height', ${JSON.stringify(c.h || '120')});
  set('i-weight', ${JSON.stringify(c.w || '40')});
  set('i-proc', ${JSON.stringify(c.proc)});
  compute();
  const dom = document.getElementById('output').textContent;
  const p = window.patientContext.procedure;
  return {
    state: p.compatibility,
    recognized: p.recognized,
    specialty: p.specialty,
    obstetric: window.patientContext.context.obstetric,
    /* the three things that must never appear without obstetric context */
    caesarean: /Caesarean section/.test(dom),
    labour:    /Labour mix/.test(dom),
    uterotonic: /Uterotonic|xytocin|rgometrine|arboprost/.test(dom),
    panel: !!document.querySelector('.panel[data-pk="obstetric"]'),
    confirmOffered: !!document.querySelector('.proc-confirm'),
    notice: (document.getElementById('proc-notice').innerText || '').replace(/\\s+/g,' ').trim()
  };
})()`;

async function openEngine(b, viewport) {
  /* 1440 IS A TABLET FOR THIS APP NOW. The centre carries the drug board
     and the airway side by side only while the board can still hold four
     cards at the approved 112px, and the arithmetic puts that at 1536:
     main = viewport - 920 in the three-column shell. Below it the airway
     stacks under the plan by design, so a suite asserting the DESKTOP
     composition has to ask at a desktop width. */
  const ctx = await b.newContext({ viewport: viewport || { width:1536, height:1150 } });
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (/cdn\.jsdelivr|unpkg/.test(u)) return r.fulfill({status:200,contentType:'text/javascript',body:MOCK});
    if (/googleapis|gstatic/.test(u))  return r.fulfill({status:200,contentType:'text/css',body:''});
    if (/youtube|ytimg|supabase\.co/.test(u)) return r.fulfill({status:200,contentType:'application/json',body:'[]'});
    return r.continue();
  });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '/engine.html', { waitUntil:'domcontentloaded' }).catch(() => {});
  await pg.waitForTimeout(1300);
  return { ctx, pg, errs };
}

(async () => {
  console.log('\n=== LIVE TOOLS CLINICAL LAYERS =============================\n');

  /* ── 1. THE CATALOGUE IS SEPARATE AND CONTAINS NO INVENTED RULE ───────── */
  console.log('1. THE PROCEDURE CATALOGUE');
  t('procedures live in their own file', /root\.ProcedureIndex\s*=/.test(PROCC));
  t('...loaded by Live Tools', /procedures\.js/.test(ENG));
  t('...and not mixed into the drug index',
    !/ProcedureIndex|obstetricOnly|contextTags/.test(IDX));
  t('clinical-index still owns drugs', /var DRUGS\s*=/.test(IDX) && /var PCLASS\s*=/.test(IDX));
  /* No age threshold is asserted by the catalogue. ageApplicability is
     honoured if an entry ever carries one; none does. */
  t('no entry declares an age cutoff', !/ageApplicability\s*:\s*\{/.test(PROCC));
  t('...and the file holds no bare age number at all',
    !/(minYears|maxYears)\s*:\s*\d/.test(PROCC));
  t('pediatric is supplied by the caller, not derived in the catalogue',
    /ctx\.pediatric/.test(PROCC) && !/<\s*16|>=\s*16/.test(PROCC));
  t('Live Tools hands it the band it already used',
    /pediatric\s*:\s*pedsFlag/.test(ENGC));

  const b = await chromium.launch({ executablePath: process.env.PW_CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  try {
    const s = await openEngine(b);

    /* ── 2. THE REQUIRED MATRIX ────────────────────────────────────────── */
    console.log('\n2. OBSTETRIC COMPATIBILITY');
    const M = {};
    for (const c of [
      { k:'1y-M-caes',   age:'1',  sex:'M', proc:'Caesarean section', h:'76', w:'10' },
      { k:'1y-F-caes',   age:'1',  sex:'F', proc:'Caesarean section', h:'76', w:'10' },
      { k:'15y-F-caes',  age:'15', sex:'F', proc:'Caesarean section', h:'160', w:'55' },
      { k:'32y-F-caes',  age:'32', sex:'F', proc:'Caesarean section', h:'165', w:'72' },
      { k:'32y-M-caes',  age:'32', sex:'M', proc:'Caesarean section', h:'178', w:'82' },
      { k:'32y-F-hyst',  age:'32', sex:'F', proc:'Hysterectomy',      h:'165', w:'72' },
      { k:'32y-F-gyn',   age:'32', sex:'F', proc:'Gynaecological laparoscopy', h:'165', w:'72' },
      { k:'32y-F-lab',   age:'32', sex:'F', proc:'Labour epidural',   h:'165', w:'72' },
      { k:'no-sex-caes', age:'32', sex:'',  proc:'Caesarean section', h:'165', w:'72' },
      { k:'free-text',   age:'45', sex:'M', proc:'Whipple procedure', h:'178', w:'82' }
    ]) M[c.k] = await s.pg.evaluate(CASE(c));

    const clean = r => !r.caesarean && !r.labour && !r.uterotonic && !r.panel;

    t('1y male + Caesarean is INCOMPATIBLE', M['1y-M-caes'].state === 'incompatible', M['1y-M-caes'].state);
    t('...with zero obstetric clinical content', clean(M['1y-M-caes']), M['1y-M-caes']);
    t('...and the notice names the conflict', /Procedure conflict/.test(M['1y-M-caes'].notice));

    t('1y female + Caesarean is REQUIRES-CONTEXT',
      M['1y-F-caes'].state === 'requires-context', M['1y-F-caes'].state);
    t('...with zero obstetric clinical content until confirmed', clean(M['1y-F-caes']), M['1y-F-caes']);
    t('...and it is confirmable rather than rejected', M['1y-F-caes'].confirmOffered === true);

    t('15y female + Caesarean is REQUIRES-CONTEXT',
      M['15y-F-caes'].state === 'requires-context', M['15y-F-caes'].state);
    t('...with zero obstetric clinical content', clean(M['15y-F-caes']));

    t('32y female + Caesarean is VALID', M['32y-F-caes'].state === 'valid', M['32y-F-caes'].state);
    t('...obstetric context activates from the procedure alone',
      M['32y-F-caes'].obstetric === true);
    t('...and the obstetric content is present',
      M['32y-F-caes'].caesarean && M['32y-F-caes'].labour && M['32y-F-caes'].uterotonic,
      M['32y-F-caes']);
    t('...with no confirmation demanded', M['32y-F-caes'].confirmOffered === false);

    t('32y male + Caesarean is INCOMPATIBLE', M['32y-M-caes'].state === 'incompatible');
    t('...with zero obstetric clinical content', clean(M['32y-M-caes']));

    t('32y female + hysterectomy is VALID and NON-obstetric',
      M['32y-F-hyst'].state === 'valid' && M['32y-F-hyst'].obstetric === false,
      M['32y-F-hyst'].state + '/' + M['32y-F-hyst'].obstetric);
    t('...zero Caesarean, labour or uterotonic content', clean(M['32y-F-hyst']), M['32y-F-hyst']);
    t('...and it is filed as gynaecology, not obstetrics',
      M['32y-F-hyst'].specialty === 'gynaecology', M['32y-F-hyst'].specialty);
    t('gynaecological laparoscopy is likewise non-obstetric',
      M['32y-F-gyn'].obstetric === false && clean(M['32y-F-gyn']));

    t('labour epidural does activate for an adult female',
      M['32y-F-lab'].state === 'valid' && M['32y-F-lab'].obstetric === true);
    t('Caesarean with no sex recorded is REQUIRES-CONTEXT',
      M['no-sex-caes'].state === 'requires-context', M['no-sex-caes'].state);
    t('...with zero obstetric clinical content', clean(M['no-sex-caes']));
    t('an unrecognised procedure is FREE TEXT and claims nothing',
      M['free-text'].state === 'free-text' && M['free-text'].recognized === false &&
      clean(M['free-text']), M['free-text'].state);

    /* ── 3. THE CONFIRMATION IS EXPLICIT, SCOPED AND REVOCABLE ──────────── */
    console.log('\n3. EXPLICIT CONFIRMATION');
    const conf = await s.pg.evaluate(`(() => {
      newCase();
      const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
      set('i-age','15'); set('i-sex','F'); set('i-height','160'); set('i-weight','55');
      set('i-proc','Caesarean section'); compute();
      const before = { state:window.patientContext.procedure.compatibility,
                       ob:window.patientContext.context.obstetric,
                       caes:/Caesarean section/.test(document.getElementById('output').textContent) };
      document.querySelector('.proc-confirm').click();
      const after = { state:window.patientContext.procedure.compatibility,
                      ob:window.patientContext.context.obstetric,
                      caes:/Caesarean section/.test(document.getElementById('output').textContent) };
      /* a confirmation belongs to the procedure it was given for */
      set('i-proc','Vaginal delivery'); compute();
      const moved = { state:window.patientContext.procedure.compatibility,
                      ob:window.patientContext.context.obstetric };
      /* and never survives a new case */
      set('i-proc','Caesarean section'); compute();
      document.querySelector('.proc-confirm').click();
      newCase();
      set('i-age','15'); set('i-sex','F'); set('i-height','160'); set('i-weight','55');
      set('i-proc','Caesarean section'); compute();
      const fresh = { state:window.patientContext.procedure.compatibility,
                      ob:window.patientContext.context.obstetric };
      return { before, after, moved, fresh };
    })()`);
    t('before confirming: requires-context, nothing loaded',
      conf.before.state === 'requires-context' && !conf.before.ob && !conf.before.caes, conf.before);
    t('confirming makes it valid and loads the references',
      conf.after.state === 'valid' && conf.after.ob && conf.after.caes, conf.after);
    t('the confirmation does not carry to a different procedure',
      conf.moved.state === 'requires-context' && !conf.moved.ob, conf.moved);
    t('...nor survive a new case',
      conf.fresh.state === 'requires-context' && !conf.fresh.ob, conf.fresh);

    /* ── 4. NO FABRICATED PAEDIATRIC VALUES ────────────────────────────── */
    console.log('\n4. PAEDIATRIC ESTIMATE: DEFERRED, NOT FAKED');
    t('the growth reference is its own file', /growth-reference\.js/.test(ENG));
    t('...and exports null', /root\.PEDS_GROWTH_REFERENCE\s*=\s*null/.test(GROWC));
    t('...carrying no numeric table of any kind',
      !/\[\s*[\d.]+\s*,\s*[\d.]+\s*,/.test(GROWC), 'no numeric rows');
    t('the file records which WHO datasets are needed',
      /WHO Child Growth Standards/.test(GROW) && /WHO Growth Reference/.test(GROW));
    t('...their coverage', /birth to 60 months/.test(GROW) && /5 to 19 years/.test(GROW));
    t('...that weight-for-age stops at 10 years',
      /ONLY TO 10 YEARS/.test(GROW));
    t('...that weight and height are separate indicators',
      /weight-for-age/.test(GROW) && /height-for-age/.test(GROW));
    t('...and the recommended representation', /LMS/.test(GROW) && /ageDays/.test(GROW));

    const off = await s.pg.evaluate(`(() => {
      newCase();
      const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
      set('i-age','3'); set('i-sex','M'); compute();
      const host = document.getElementById('peds-est');
      return { html:host.innerHTML.trim().length, text:host.innerText.trim(),
               tilde:/~/.test(host.innerText), ref:window.PEDS_GROWTH_REFERENCE };
    })()`);
    t('with no dataset the assistant renders nothing at all', off.html === 0, off.html);
    t('...shows no "~x.x" anywhere', off.tilde === false);
    t('...and the reference really is null', off.ref === null, off.ref);

    /* The rules that will apply the day data arrives, held now with a stub so
       they cannot be lost in the gap. The stub is injected at runtime; no
       value from it is ever committed to the repository. */
    console.log('\n5. THE RULES THAT WILL APPLY WHEN DATA ARRIVES');
    const on = await s.pg.evaluate(`(() => {
      window.PEDS_GROWTH_REFERENCE = { source:'TEST STUB — not clinical data',
        lookup:function(){ return { weightKg:14.3, heightCm:96.1, basis:'50th centile' }; } };
      newCase();
      const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
      set('i-age','3'); set('i-sex','M'); compute();
      const host = document.getElementById('peds-est');
      const shown = { text:host.innerText.replace(/\\s+/g,' ').trim(),
                      weightField:document.getElementById('i-weight').value,
                      source:window.patientContext.anthropometrics.weightSource };
      host.querySelector('.pest-b').click();
      const accepted = { weightField:document.getElementById('i-weight').value,
                         source:window.patientContext.anthropometrics.weightSource };
      /* a measured value typed afterwards must win, and lose the mark */
      set('i-weight','16.2');
      document.getElementById('i-weight').dispatchEvent(new Event('input', { bubbles:true }));
      compute();
      const manual = { weightField:document.getElementById('i-weight').value,
                       source:window.patientContext.anthropometrics.weightSource };
      window.PEDS_GROWTH_REFERENCE = null;
      return { shown, accepted, manual };
    })()`);
    t('the offer is labelled as an estimate', /ESTIMATED/i.test(on.shown.text), on.shown.text.slice(0, 90));
    t('...and names its source', /TEST STUB/.test(on.shown.text));
    t('NOTHING is auto-filled', on.shown.weightField === '' && on.shown.source === null, on.shown);
    t('pressing Use accepts the value', on.accepted.weightField === '14.3', on.accepted.weightField);
    t('...and marks it estimated', on.accepted.source === 'estimated', on.accepted.source);
    t('a value typed afterwards wins', on.manual.weightField === '16.2', on.manual.weightField);
    t('...and is recorded as measured, not estimated',
      on.manual.source === 'measured', on.manual.source);

    t('no page errors across every case', s.errs.length === 0, s.errs.slice(0, 3));
    /* ── EVERY PANEL HAS A HOME ─────────────────────────────────────────
       The navigation was re-keyed from equipment categories to the order of a
       case. That is a re-filing, and the thing a re-filing can silently do is
       orphan a module: a panel whose data-domain matches no tab renders for
       nobody and nobody notices, because the page still looks full.

       So this walks every panel actually in the DOM, checks its domain is one
       the strip can reach, and then visits each domain and requires it to
       render something. An empty tab is a regression, not a layout. */
    console.log('\nWORKFLOW NAVIGATION');
    const DOMAINS = ['induction','maintenance','tiva','analgesia','reversal','fluids',
                     'vasopressors','local','drugs','scores','emergency'];
    const nav = await s.pg.evaluate(`(() => {
      const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
      newCase();
      /* an obstetric-capable adult, so every conditional panel exists */
      set('i-age','32'); set('i-sex','F'); set('i-height','165'); set('i-weight','72');
      set('i-proc','Caesarean section'); compute();
      const panels = [...document.querySelectorAll('#output .panel')]
        .map(p => ({ pk:p.getAttribute('data-pk'), dom:p.getAttribute('data-domain') }));
      const tabs = [...document.querySelectorAll('#cmd-strip .cmd-b[data-domain]')]
        .map(a => a.getAttribute('data-domain'));
      return { panels, tabs, dflt: document.getElementById('output').getAttribute('data-domain') };
    })()`);
    t('Induction is the default workspace', nav.dflt === 'induction', nav.dflt);
    t('no panel is orphaned by the re-keying',
      nav.panels.every(p => DOMAINS.indexOf(p.dom) >= 0),
      nav.panels.filter(p => DOMAINS.indexOf(p.dom) < 0));
    t('every workflow domain has a tab',
      DOMAINS.filter(d => d !== 'emergency').every(d => nav.tabs.indexOf(d) >= 0),
      nav.tabs);
    for (const d of DOMAINS) {
      const r = await s.pg.evaluate(`(() => {
        setDomain('${d}');
        const shown = [...document.querySelectorAll('#output .panel')]
          .filter(p => p.offsetParent !== null).map(p => p.getAttribute('data-pk'));
        return { shown, chars: document.getElementById('output').innerText.trim().length };
      })()`);
      t(d + ': renders at least one panel', r.shown.length > 0, r.shown);
    }
    await s.pg.evaluate("setDomain('induction')");

    /* ── LMA AND i-GEL ARE DIFFERENT DEVICES ────────────────────────────
       lmaForWeight() and igelForWeight() are separate helpers with different
       weight bands, and patientContext published `igel: d.lma` — the LMA size
       under the i-gel name — while the derived strip showed one cell labelled
       "LMA / i-gel" carrying only the LMA value. It was right wherever the two
       happen to agree and wrong everywhere else, including at 10 kg, which is
       the paediatric case every screenshot of this page has used.

       A supraglottic airway that is one size too large is not a cosmetic
       defect, so the weights below are the divergence boundaries themselves,
       not a convenient sample. */
    console.log('\nLMA / i-GEL INDEPENDENCE');
    const AIRWAY = [
      { w:7,  lma:'1.5', igel:'1.5' },   /* agree */
      { w:10, lma:'2',   igel:'1.5' },   /* diverge */
      { w:15, lma:'2',   igel:'2'   },   /* agree */
      { w:22, lma:'2.5', igel:'2'   },   /* diverge */
      { w:55, lma:'4',   igel:'3'   },   /* diverge */
      { w:75, lma:'5',   igel:'4'   }    /* diverge */
    ];
    for (const a of AIRWAY) {
      const r = await s.pg.evaluate(`(() => {
        newCase();
        const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
        set('i-age','10'); set('i-age-unit','y'); set('i-sex','M');
        set('i-height','120'); set('i-weight','${a.w}');
        compute();
        const P = window.patientContext.pediatric;
        const cells = [...document.querySelectorAll('#cw-derived .cw-d')].map(d => ({
          l: d.querySelector('.cw-d-l').textContent.trim().toLowerCase(),
          v: d.querySelector('.cw-d-val').textContent.trim() }));
        const get = n => { const c = cells.find(c => c.l === n); return c ? c.v : null; };
        const flat = document.getElementById('output').textContent.replace(/\\s+/g, ' ');
        /* The panel emits "LMA size2.5i-gel size2 (small ped)" — label and
           value are adjacent nodes with no separating text, so the space this
           regex first demanded never existed and both captures came back null
           while the values on screen were correct. */
        const pm = /LMA size\\s*([0-9.]+)/.exec(flat), pi = /i-gel size\\s*([0-9.]+)/.exec(flat);
        return { ctxLma:P.lma, ctxIgel:P.igel, stripLma:get('lma'), stripIgel:get('i-gel'),
                 panelLma: pm ? pm[1] : null, panelIgel: pi ? pi[1] : null,
                 combined: cells.some(c => /lma \\/ i-gel/.test(c.l)) };
      })()`);
      const tag = a.w + 'kg';
      t(tag + ': patientContext carries both, independently',
        r.ctxLma === a.lma && r.ctxIgel === a.igel, { lma:r.ctxLma, igel:r.ctxIgel });
      t(tag + ': the strip shows LMA ' + a.lma + ' and i-gel ' + a.igel,
        r.stripLma === a.lma && r.stripIgel === a.igel, { lma:r.stripLma, igel:r.stripIgel });
      t(tag + ': the airway panel agrees with the strip',
        r.panelLma === a.lma && r.panelIgel === a.igel, { lma:r.panelLma, igel:r.panelIgel });
      t(tag + ': no combined "LMA / i-gel" cell remains', r.combined === false);
    }
    /* The defect could only exist because one value fed two names. */
    t('patientContext never assigns igel from lma', !/igel\s*:\s*d\.lma/.test(ENGC));
    /* The two sizes must each come from their OWN helper — the defect this
       protects against was one value published under both names. The check is
       on the assignment, not on the variable that once held it: the paediatric
       working values now come from a single shared helper used by both the
       full and the case-ready paths, and the names moved with them. */
    t('...and each comes from its own helper',
      /lma\s*:\s*lmaForWeight\(/.test(ENGC) && /igel\s*:\s*\(igelForWeight\(/.test(ENGC) &&
      !/igel\s*:\s*.{0,12}lmaForWeight/.test(ENGC));

    /* ── EVERY WORKSPACE NAMES ITSELF ───────────────────────────────────
       A tab that only filters is a filter. Each workspace now states what it
       is and what it holds, and the eight phases of a case are numbered in
       the order they happen — the same numbering the Induction sections use,
       because this is one workstation with a sequence rather than eleven
       unrelated pages.

       The lead is CHROME. It describes what is on the tab. If one of these
       lines ever starts naming a drug or quoting a dose it has become
       unreviewed clinical content in a string literal, which is asserted
       against below. */
    console.log('\nWORKSPACE LEADS');
    const leads = await s.pg.evaluate(`(() => {
      const out = {};
      Object.keys(DOMAIN_LEAD).forEach(d => {
        if (!setDomain(d)) { out[d] = null; return; }
        const n = document.querySelector('#wf-lead .wfl-n');
        out[d] = { num:n ? n.textContent : null,
                   title:(document.querySelector('#wf-lead .wfl-t')||{}).textContent||'',
                   sub:(document.querySelector('#wf-lead .wfl-s')||{}).textContent||'',
                   tag:(document.querySelector('#wf-lead .wfl-tag')||{}).textContent||'',
                   /* Both heroes live in #output at once and the hidden one
                      still has text, so each is read by its own selector
                      rather than by whichever matches first. */
                   heroSub:(document.querySelector('.tiva-hero-s')||{}).textContent||'',
                   mxHeroSub:(document.querySelector('.mx-hero-s')||{}).textContent||'',
                   heroTitle:(document.querySelector('.tiva-hero-t')||{}).textContent||'',
                   folded:document.querySelectorAll('.panel.head-folded').length,
                   panels:[...document.querySelectorAll('.panel[data-domain="'+d+'"]')].length };
      });
      setDomain('induction');
      return out;
    })()`);
    const doms = Object.keys(leads);
    /* EVERY DOMAIN STILL SAYS WHAT IT IS. WAS: every domain's lead carries a
       title AND a subtitle. TIVA is the one workspace with a header of its
       own now, and the strip was printing the same sentence directly above
       it. The strip keeps the ordinal and the name there; the sentence moved
       rather than vanished, and the assertion checks it at its new address
       instead of dropping the requirement. */
    /* Maintenance joins TIVA: it has a header of its own now, so the strip
       stops repeating the sentence directly above it. The other nine domains
       have no hero and the strip is still their only header. */
    var HERO_DOMS = ['tiva','maintenance'];
    t('every workflow domain has a lead',
      doms.every(d => leads[d] && leads[d].title) &&
      doms.filter(d => HERO_DOMS.indexOf(d) < 0).every(d => leads[d].sub),
      doms.filter(d => !leads[d] || !leads[d].title ||
                       (HERO_DOMS.indexOf(d) < 0 && !leads[d].sub)));
    t('...and the domains without a strip subtitle carry it in their own header',
      leads.tiva.sub === '' && /Target-controlled infusion models/.test(leads.tiva.heroSub||'') &&
      leads.maintenance.sub === '' && /Volatile anaesthetics/.test(leads.maintenance.mxHeroSub||''),
      { tiva:(leads.tiva.heroSub||'').slice(0,40),
        maintenance:(leads.maintenance.mxHeroSub||'').slice(0,40) });
    /* "Phase 3", not a bare 3 in a circle — the circle is what the Induction
       sections use for their steps, and on a phone the two sat touching. */
    /* WAS: "Phase 1..8". "Phase" was development vocabulary that reached the
       product — a clinician does not think in phases of a rebuild. The
       ordinal survives because it still orders the eight workspaces of a
       case; only the word is gone, and its absence is asserted separately. */
    t('the eight workspaces of a case are numbered in order',
      ['induction','maintenance','tiva','analgesia','reversal','fluids','vasopressors','local']
        .map(d => leads[d].num).join(',') ===
      '1 of 8,2 of 8,3 of 8,4 of 8,5 of 8,6 of 8,7 of 8,8 of 8',
      ['induction','maintenance','tiva','analgesia','reversal','fluids','vasopressors','local']
        .map(d => d + ':' + leads[d].num));
    /* Reachable at ANY point in the case, so they are not a step in it. The
       brief is explicit that the drug reference must not live inside
       Induction, and an unnumbered top-level tab is what that means. */
    t('drug reference, scores and emergency carry no phase number',
      ['drugs','scores','emergency'].every(d => leads[d].num === null),
      ['drugs','scores','emergency'].map(d => d + ':' + leads[d].num));
    t('the drug reference is a workspace of its own, not a section of Induction',
      leads.drugs.panels > 0 &&
      /data-domain="drugs"/.test(ENGC) && !/drug-reference'\s*:\s*'induction'/.test(ENGC));

    /* NO CLINICAL CONTENT IN THE CHROME. A lead may say the tab holds
       opioids; it may not say how much of one. */
    const leadText = doms.map(d => leads[d].title + ' ' + leads[d].sub).join(' ');
    t('no lead quotes a dose', !/\d+\s*(mg|mcg|microgram|ng|mL|units?)\b/i.test(leadText),
      leadText);
    t('no lead names a drug',
      !/propofol|ketamine|rocuronium|suxamethonium|fentanyl|morphine|adrenaline|sugammadex/i
        .test(leadText));

    /* THE FOLDED HEAD. Where the only panel repeated the workspace title, the
       head is folded and its tag moves into the lead. Where the head carries
       a control it is never folded — the drug reference's Table/Cards switch
       lives in that slot and folding would take a working control off the
       page. */
    /* WAS: the folded head's tag moves into the lead, so TIVA's lead read
       "Reference". The tag was the third place this page said what it is,
       after the strip's own name and the hero's title, so it is suppressed
       there. The head still folds, which is what this assertion is actually
       about, and the identity it was carrying is asserted on the hero. */
    t('a single panel repeating the workspace title folds its head',
      leads.tiva.folded === 1 && leads.tiva.tag === '' &&
      /TIVA/.test(leads.tiva.heroTitle||''),
      { folded:leads.tiva.folded, tag:leads.tiva.tag, hero:leads.tiva.heroTitle });
    t('...and a workspace of several panels folds none',
      leads.maintenance.folded === 0 && leads.local.folded === 0);
    const dref = await s.pg.evaluate(`(() => {
      setDomain('drugs');
      const p = document.querySelector('.panel[data-domain="drugs"]');
      const h = p.querySelector('.panel-head');
      const c = document.getElementById('dref-ctl');
      const r = { folded:p.classList.contains('head-folded'),
                  headShown:getComputedStyle(h).display !== 'none',
                  control:!!c && !!c.offsetParent,
                  search:!!(c && c.querySelector('input[type=search]')),
                  buttons:c ? c.querySelectorAll('button').length : 0 };
      setDomain('induction');
      return r;
    })()`);
    t('the drug reference head is never folded away',
      dref.folded === false && dref.headShown === true, dref);
    /* WAS: "...so its Table / Cards control is still on the page". Phase 3
       removed that control on purpose: the table is what a desktop wants, a
       phone cannot set one, and the presentation is decided by the width
       available rather than by a preference. What must still be there is the
       SEARCH, which is the control that slot exists for. */
    t('...so its search control is still on the page',
      dref.control === true && dref.search === true && dref.buttons === 0, dref);

    /* ── DRUG CLASS COLOURS ─────────────────────────────────────────────
       Three drugs carried no class at all, so they rendered a blank badge
       beside drugs that had one. They have one now.

       The bigger correction is what this palette CLAIMS to be. Five comments
       across two files said the hues follow ISO 26825 "so the colour on
       screen matches the colour on the syringe". They never did — the values
       were chosen for legibility on a dark screen — and a clinician who
       believes that sentence has been invited to confirm an ampoule by its
       colour on a phone. The claim is withdrawn everywhere and asserted gone
       here, because a false safety claim reintroduced by a well-meaning
       comment would look exactly like a comment. */
    console.log('\nDRUG CLASS COLOURS');
    /* The withdrawal note quotes the sentence it is withdrawing, so it is
       excluded before searching. Removing the quote would leave a future
       reader no record of what was corrected or why. */
    const ALLSRC = (ENG + IDX + read('live-tools.css') + IND)
      .replace(/An earlier version of this comment[\s\S]*?nothing more\./, '');
    t('no file claims ISO 26825 syringe-label colours', !/26825/.test(ALLSRC),
      'an ISO 26825 claim is present');
    t('...and none says the screen colour matches the syringe',
      !/matche?s? the colour on the syringe|what is on the syringe/i.test(ALLSRC));
    t('...and the withdrawal itself is still recorded in clinical-index.js',
      /THEY ARE NOT SYRINGE-LABEL COLOURS/.test(IDX) && /26825/.test(IDX));

    const pal = await s.pg.evaluate(`(() => {
      const P = window.ClinicalContent.PCLASS || null;
      const D = window.ClinicalContent.DRUGS;
      const find = n => D.find(d => d.name === n);
      return { classes: P ? Object.keys(P) : null,
               meta: P ? { inhalational:P.inhalational, antiemetic:P.antiemetic,
                           haemostatic:P.haemostatic } : null,
               sevo:(find('Sevoflurane')||{}).pclass,
               onda:(find('Ondansetron')||{}).pclass,
               txa: (find('Tranexamic acid')||{}).pclass,
               /* every previously shipped colour, unchanged */
               kept: P ? [P.induction.color, P.benzo.color, P.opioid.color, P.nmb.color,
                          P.vasopressor.color, P.anticholinergic.color, P.local.color,
                          P.uterotonic.color, P.reversal.color].join(',') : null };
    })()`);
    t('Sevoflurane is an inhalational anaesthetic', pal.sevo === 'inhalational', pal.sevo);
    t('Ondansetron is an antiemetic', pal.onda === 'antiemetic', pal.onda);
    t('Tranexamic acid is a haemostatic / antifibrinolytic',
      pal.txa === 'haemostatic', pal.txa);
    t('the three classes carry the labels that were asked for',
      pal.meta.inhalational.label === 'Inhalational anaesthetic' &&
      pal.meta.antiemetic.label === 'Antiemetic' &&
      pal.meta.haemostatic.label === 'Haemostatic / Antifibrinolytic',
      pal.meta);
    /* THE POINT OF THE WHOLE DECISION: adding classes must not restyle the
       established ones. This is the exact shipped string. */
    t('no established class colour moved',
      pal.kept === '#FFD84D,#FFA23E,#6BB6FF,#FF7A6B,#C79BFF,#4FE39B,#C3D2CD,#FFFFFF,#5FE0A4',
      pal.kept);

    /* Contrast, computed rather than asserted from memory. Same rule the
       comment states: AA against the ground the badge is actually drawn on. */
    const contrast = await s.pg.evaluate(`(() => {
      const lin = c => { c /= 255; return c <= 0.03928 ? c/12.92 : Math.pow((c+0.055)/1.055, 2.4); };
      const lum = ([r,g,b]) => 0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b);
      const hex = h => [1,3,5].map(i => parseInt(h.substr(i,2),16));
      const page = [10,20,28];
      const over = (f,a,b) => f.map((v,i) => v*a + b[i]*(1-a));
      const ground = over([255,255,255], 0.024, page);
      const P = window.ClinicalContent.PCLASS;
      const out = {};
      Object.keys(P).forEach(k => {
        const c = hex(P[k].color);
        const l1 = lum(c), l2 = lum(over(c, 0.15, ground));
        out[k] = +(((Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05)).toFixed(2));
      });
      return out;
    })()`);
    const belowAA = Object.keys(contrast).filter(k => contrast[k] < 4.5);
    t('every class colour clears WCAG AA on the badge ground',
      belowAA.length === 0, belowAA.map(k => k + ' ' + contrast[k]));

    /* Colour is never the only cue — the badge carries the class in text. */
    t('the badge renderer always emits the class name, not colour alone',
      /m\.short/.test(code(IDX)));

    /* ── THE INDUCTION WORKSTATION ──────────────────────────────────────
       REWRITTEN FOR THE PLAN COCKPIT, NOT WEAKENED. The assertions this
       replaces encoded a PRESENTATION that no longer exists — nine numbered
       sections, a separate "Available agents" catalogue, one selectable card
       class — and could not pass against a UI where the plan is one block
       with a row per clinical role. Every CLAIM they made is re-made below
       against the new markup, and the two that mattered most are stronger
       here than they were:

         nothing is ever selected on the clinician's behalf
         the plan contains exactly what was selected and nothing else

       Nothing protected was dropped. The section-count and empty-state-wording
       assertions are gone because they described the old layout; the
       behaviours they were guarding are asserted directly. */
    console.log('\nINDUCTION WORKSTATION');

    const ind = sel => `[...document.querySelectorAll('#induction-host ${sel}')]`;
    /* Every dose visible anywhere in the workstation, for drift comparison. */
    const doseSnapshot = `(() => {
      const m = {};
      ${ind('.pl-role')}.forEach(r => {
        const n = (r.querySelector('.tb-c-n') || {}).textContent;
        if (!n) return;
        m[r.dataset.role + ':' + n] =
          ((r.querySelector('.pl-rule')||{}).textContent||'') + '|' +
          ((r.querySelector('.pl-amt')||{}).textContent||'');
      });
      /* The reference is the shared table now, not a card list of its own.
         Same drugs, same canonical rows — read from the row the clinician
         actually sees, which is the point of comparing them at all. */
      ${ind('#iref-body tr.dtab-r')}.forEach(c => {
        m['ref:' + (c.querySelector('.dtab-n')||{}).textContent] =
          (c.querySelector('.dtab-dose')||{}).textContent.replace(/\\s+/g,' ').trim();
      });
      return m;
    })()`;

    const adult = await s.pg.evaluate(`(() => {
      newCase();
      const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
      set('i-age','42'); set('i-age-unit','y'); set('i-sex','M');
      set('i-height','175'); set('i-weight','75'); set('i-asa','II');
      compute();
      const host = document.getElementById('induction-host');
      return { titles: ${ind('.wf-sec .wf-t')}.map(n => n.textContent),
               nums: ${ind('.wf-sec .wf-n')}.map(n => n.textContent),
               roles: ${ind('.tb-c.on')}.map(r => r.dataset.drug),
               addControls: ${ind('.pl-add')}.length,
               pedsNodes: ${ind('.pdx, .pdx-grid')}.length,
               pedsWords: /EBV|Paediatric context/.test(host.textContent),
               selected: ${ind('.tb-c.on')}.length,
               segOn: ${ind('.st-cell.on')}.length,
               refScrolls: (() => { const r = host.querySelector('.idref');
                 return !!r && getComputedStyle(r).overflowY === 'auto'; })(),
               openLists: ${ind('.pl-alts')}.length,
               /* A ROUTE CONTROL WOULD BE A SEGMENTED IV-versus-INHALATIONAL
                  PAIR that derives a route from nothing. The strategy tiles
                  are four APPROACHES, each captioned with what it is, and
                  they select no drug — which is a different thing wearing
                  similar words. What must not exist is a two-option route
                  switch. */
               noRouteControl: ${ind('.st-t')}.length === 4 &&
                 !document.querySelector('#induction-host .pl-seg, #induction-host .pl-route'),
               noDevWords: !/phase\s*\d/i.test(document.querySelector('.eng-wrap').innerText),
               geo: (() => {
                 const b = s => { const e = document.querySelector(s);
                   return e ? e.getBoundingClientRect() : null; };
                 const m = b('.wf-col-main'), sd = b('.wf-col-side'), f = b('.wf-full');
                 return m && sd && f ? {
                   mainX:Math.round(m.x), sideX:Math.round(sd.x),
                   mainY:Math.round(m.y), sideY:Math.round(sd.y),
                   refY:Math.round(f.y), refW:Math.round(f.width),
                   refX:Math.round(f.x), mainW:Math.round(m.width),
                   /* THE REFERENCE SPANS THE PAIR. What matters now is that
                      it starts below the TALLER of the two columns and is as
                      wide as both together, not that it hugs the plan. */
                   colsBottom:Math.round(Math.max(m.y + m.height, sd.y + sd.height)),
                   /* The backup airway strip spans the centre between the
                      column pair and the reference, so each block is measured
                      against the one directly above it. */
                   gapUnderCols:(() => {
                     const s2 = document.querySelector('.wf-bkp');
                     const top = s2 ? s2.getBoundingClientRect().y : f.y;
                     return Math.round(top -
                       Math.max(m.y + m.height, sd.y + sd.height)); })(),
                   gapUnderStrip:(() => {
                     const s2 = document.querySelector('.wf-bkp');
                     return s2 ? Math.round(f.y - (s2.getBoundingClientRect().y +
                       s2.getBoundingClientRect().height)) : 0; })(),
                   centreW:Math.round(m.width + sd.width + 12),
                   split:Math.round(100*m.width/(m.width+sd.width)) } : null; })() };
    })()`);
    /* THE PAGE IS THE PLAN. Four sections for an adult, and the first one is
       the thing the screen exists to answer. */
    /* Derived from the geometry above rather than asserted separately. */
    adult.airwayBeside = !!adult.geo && adult.geo.sideX > adult.geo.mainX &&
                         Math.abs(adult.geo.sideY - adult.geo.mainY) < 40;
    /* THE REFERENCE SPANS THE CENTRAL WORKSPACE, UNDER BOTH COLUMNS. It was a
       child of .wf-col-main and inherited the plan column's 488px, which is
       what forced the indication under the drug name, the preparation under
       the dose, and a 78px average row. It is a sibling of the pair now:
       same left edge as the plan, the full width of plan + airway, and
       starting below whichever column is taller. */
    adult.refSpansCentre = !!adult.geo &&
                         adult.geo.refX === adult.geo.mainX &&
                         adult.geo.refW >= adult.geo.centreW - 4 &&
                         adult.geo.refW > adult.geo.mainW * 1.4 &&
                         adult.geo.refY >= adult.geo.colsBottom;
    /* THE WORKSTATION GEOMETRY: the plan and the airway are two halves of one
       decision and sit side by side; the reference spans beneath both. */
    /* DOM order is now column-major: the left column carries the plan and
       the reference beneath it, the right column the airway and its backup. */
    /* DOM ORDER FOLLOWS THE GEOMETRY. The reference was a child of the plan
       column and read between the plan and the airway; it spans the central
       workspace beneath both now, so it comes after both — which is also the
       order it is read in. */
    /* THE ORDINALS ARE DERIVED FROM WHAT IS ON THE SCREEN. Every section used
       to declare its own number — plan 1, airway 2, paediatric 3, reference 4
       — and two of those are conditional, so the numbering described a
       workstation that is not always the one rendered. Once the reference
       moved to the end an adult read 1, 2, then 4 and went looking for a
       section 3 that does not exist for them.

       Asserted as a PROPERTY, not as a string: whatever set of sections a
       patient produces, the numbers on them are 1..N in order with nothing
       missing and nothing repeated. A section that opts out of numbering —
       the backup airway belongs to the airway plan above it — is stepped over
       without consuming one. */
    const contiguous = nums => {
      const seen = nums.filter(x => /^\d+$/.test(x)).map(Number);
      return seen.length > 0 &&
             seen.every((v, i) => v === i + 1);
    };
    /* FOUR NUMBERED SECTIONS FOR AN ADULT NOW — strategy, drugs, airway,
       reference. The backup is part of the airway plan above it and still
       takes no ordinal; the paediatric section still exists only for a
       child. The property asserted is unchanged: whatever is visible is
       numbered 1..N with nothing skipped. */
    t('adult: the visible section ordinals run 1..N with nothing skipped',
      contiguous(adult.nums) && adult.nums.filter(x => /^\d+$/.test(x)).length === 4,
      adult.nums);
    /* The section is the induction TOOLBOX now — every eligible drug on the
       board rather than a container holding only what was selected. */
    /* THE APPROVED COMPOSITION. Strategy then the drug board down the left,
       airway and the backup it falls back from down the right, reference
       beneath both. */
    t('adult: strategy and the drug plan beside airway, reference beneath both',
      adult.titles.join(' / ') ===
      'Induction strategy / Selected drug plan / Airway plan / ' +
      'Backup difficult airway / Drug reference',
      adult.titles);
    t('...the airway column sits BESIDE the plan, not under it',
      adult.airwayBeside === true, adult.geo);
    t('...and the reference spans the whole centre beneath both of them',
      adult.refSpansCentre === true, adult.geo);
    /* NO ANONYMOUS BAND anywhere down the centre: columns, then the backup
       airway strip, then the reference, each directly under the last. */
    t('...with no reserved gap anywhere down the centre stack',
      !!adult.geo && adult.geo.gapUnderCols <= 16 && adult.geo.gapUnderStrip <= 16,
      adult.geo && { underColumns:adult.geo.gapUnderCols,
                     underStrip:adult.geo.gapUnderStrip });
    /* WAS: "one row per canonical clinical role". Three role containers each
       reserving an empty cell for an agent nobody selected was three
       headings and three blank rectangles of monitor for no information. The
       display is flat now and the state is still grouped — which is what the
       chooser groups by and what removal is keyed on, asserted below. */
    /* THERE IS NO ADD CONTROL LEFT TO COUNT. The chooser it opened existed
       because the board was hidden; the board is the section now, so the
       control, the chooser and the empty-plan container are all gone and
       selection happens in the row the drug already occupies. */
    t('...and NO add control, no chooser, no empty-plan container',
      adult.addControls === 0 && adult.roles.length === 0, adult.roles);
    t('adult: the paediatric section does not exist — not hidden, absent',
      adult.pedsNodes === 0 && adult.pedsWords === false,
      { nodes:adult.pedsNodes, words:adult.pedsWords });
    /* THE CLAIM THAT MATTERS MOST, and it is now checkable in one number. */
    /* THE APPROVED SPLIT. The board is the working surface and takes the
       width; the airway is a fixed equipment grid at 346px. About 65/35 at
       1536, which is the proportion of the approved cockpit. */
    t('adult: the centre splits about 65/35 between the board and the airway',
      !!adult.geo && adult.geo.split >= 58 && adult.geo.split <= 70,
      adult.geo && adult.geo.split);
    /* Development vocabulary must not reach a clinician. */
    t('adult: no "Phase n" anywhere in the product UI', adult.noDevWords === true);
    /* The route control duplicated what the agents already say and
       contradicted itself the moment a plan held both a volatile and an IV
       agent. It is gone, not hidden. */
    /* WAS: no Route selector, asserted partly by the absence of the string
       'inhalational'. Inhalational is one of the four APPROACH tiles now —
       an approach the clinician records, which selects no drug and changes
       no dose, and which the strategy section says so on screen. What must
       still not exist is a control that derives a route from the selection,
       which is what noRouteControl measures. */
    t('adult: there is no primary Route selector',
      adult.noRouteControl === true && !/var\s+chosen\s*=|route\s*=\s*['"]/.test(INDC));
    t('adult: nothing is selected, and no control is pre-set',
      adult.selected === 0 && adult.segOn === 0, adult);
    t('adult: no catalogue is open until one is asked for', adult.openLists === 0);
    t('adult: the induction reference scrolls in its own box',
      adult.refScrolls === true);

    /* ── BUILD A PLAN: ADD, ADD AGAIN, REMOVE ONE ──────────────────────
       A ROLE MAY HOLD MORE THAN ONE AGENT. An earlier revision made selection
       a replace, so choosing a second opioid silently removed the first —
       which is wrong about anaesthesia, not merely opinionated about UI. A
       plan carrying midazolam and propofol, or fentanyl and remifentanil, is
       ordinary. These assert that adding adds, and that removal takes exactly
       one agent out. */
    const built = await s.pg.evaluate(`(() => {
      /* NOTHING OPENS ANY MORE. Every drug is on the board, so add() presses
         USE on the drug's own row. The role argument is kept because the
         STATE is still per role and that is what these assertions check. */
      const add = (role, id) => {
        const b = document.querySelector('#induction-host [data-plan-for="'+id+'"]');
        if (b) b.click();
      };
      /* Read the lit rows back, grouped by the canonical role each drug
         belongs to — the display is one board, the state is still per role. */
      const ROLE_OF = { 'drug.propofol':'induction', 'drug.ketamine':'induction',
        'drug.midazolam':'induction', 'drug.dexmedetomidine':'induction',
        'drug.fentanyl':'analgesia', 'drug.morphine':'analgesia',
        'drug.remifentanil':'analgesia',
        'drug.rocuronium':'nmb', 'drug.suxamethonium':'nmb' };
      const read = () => ['induction','analgesia','nmb'].map(k => {
        const rows = ${ind('.tb-c.on')}.filter(c => ROLE_OF[c.dataset.drug] === k);
        return { role:k,
          drugs:rows.map(c => (c.querySelector('.tb-c-n')||{}).textContent),
          rules:rows.map(c => (c.querySelector('.tb-c-r')||{}).textContent),
          amts:rows.map(c => (c.querySelector('.tb-c-a')||{}).textContent),
          warns:rows.length, preps:rows.length };
      });
      add('induction','drug.propofol');
      add('analgesia','drug.fentanyl');
      add('nmb','drug.rocuronium');
      const three = read();
      /* a SECOND agent in a role the clinician has already filled */
      add('induction','drug.midazolam');
      const two = read();
      /* removing one must not disturb the other — pressing ✓ USING again */
      add('induction','drug.propofol');
      const afterRemove = read();
      /* pressing an already-selected agent in the list takes it out too */
      add('analgesia','drug.fentanyl');       /* pressing it again removes it */
      const afterToggleOff = read();
      return { three, two, afterRemove, afterToggleOff,
               sub:(document.querySelector('#induction-host .wf-sub')||{}).textContent };
    })()`);
    const R = (a, r) => a.filter(x => x.role === r)[0];
    t('a selected agent enters its role, and only its role',
      R(built.three,'induction').drugs.join() === 'Propofol' &&
      R(built.three,'analgesia').drugs.join() === 'Fentanyl' &&
      R(built.three,'nmb').drugs.join() === 'Rocuronium',
      built.three.map(x => x.drugs));
    /* CANONICAL DOSE, VISIBLE IMMEDIATELY. 75 kg: 2–2.5 mg/kg = 150–188.
       The reviewed adult record replaced the shipped 1.5–2.5 in the Tier 1
       migration, so the figure this asserts changed with it. It is still the
       canonical number and still arrives without a click — that is what the
       assertion is for, and it is deliberately written as the value rather
       than as "whatever the model says", so a silent drift fails here. */
    t('...showing the per-kg rule and the amount for this patient',
      /2–2\.5\s*mg\/kg TBW/.test(R(built.three,'induction').rules[0]) &&
      /150–188/.test(R(built.three,'induction').amts[0]),
      R(built.three,'induction'));
    t('...with its preparation and its warning',
      R(built.three,'induction').preps === 1 && R(built.three,'induction').warns === 1 &&
      R(built.three,'nmb').warns === 1, built.three);
    /* THE CORRECTION. */
    t('a second agent in the same role JOINS the first',
      R(built.two,'induction').drugs.length === 2 &&
      R(built.two,'induction').drugs.indexOf('Propofol') >= 0 &&
      R(built.two,'induction').drugs.indexOf('Midazolam') >= 0,
      R(built.two,'induction').drugs);
    t('...each with its own canonical dose',
      R(built.two,'induction').amts.length === 2 &&
      R(built.two,'induction').amts.every(a => a.length > 0),
      R(built.two,'induction').amts);
    t('...and the other roles are untouched',
      R(built.two,'analgesia').drugs.join() === 'Fentanyl' &&
      R(built.two,'nmb').drugs.join() === 'Rocuronium', built.two.map(x => x.drugs));
    t('removing one agent leaves the other in that role',
      R(built.afterRemove,'induction').drugs.join() === 'Midazolam',
      R(built.afterRemove,'induction').drugs);
    t('...and leaves every other role alone',
      R(built.afterRemove,'analgesia').drugs.join() === 'Fentanyl' &&
      R(built.afterRemove,'nmb').drugs.join() === 'Rocuronium',
      built.afterRemove.map(x => x.drugs));
    t('pressing a selected agent in the list removes it too',
      R(built.afterToggleOff,'analgesia').drugs.length === 0,
      R(built.afterToggleOff,'analgesia').drugs);

    /* WAS THE CHOOSER, THEN WAS EVERY VISIBLE AGENT, THEN WAS A LIST OF DRUGS
       IDS. The board is the approved induction composition: four rows of
       exactly four named agents, the row's fifth element a control. WHERE
       that composition lives is the point of this block — InductionCatalog,
       not ClinicalContent. A board member is not required to be a clinical
       record, which is what stopped seven zero-dose records being written
       into the canonical dataset to fill cells. An agent that is not on the
       board is still published in the reference below. */
    const alts = await s.pg.evaluate(`(() => {
      const board = document.querySelector('#induction-host .tb');
      const names = [...board.querySelectorAll('.tb-c .tb-c-n')].map(e => e.textContent);
      const ids   = [...board.querySelectorAll('.tb-c')].map(e => e.dataset.drug);
      const groups = [...board.querySelectorAll('.tb-g')]
        .map(e => (e.firstChild ? e.firstChild.textContent : e.textContent).trim());
      /* A CARD CARRIES ITS FIGURE IN ONE OF THREE PLACES. The per-kg rule,
         the amount for this patient where the dose is stated in absolute
         units, or the coverage line where there is no dose. Reading only the
         rule reported fentanyl's reviewed 50-200 mcg as an empty card. */
      const doses = [...board.querySelectorAll('.tb-c')].map(r => {
        const d = r.querySelector('.tb-c-r'), a = r.querySelector('.tb-c-a'),
              c = r.querySelector('.tb-c-cov');
        return (((d || {}).textContent || '') + ' ' + ((a || {}).textContent || '') +
                ' ' + ((c || {}).textContent || '')).trim(); });
      const CC = window.ClinicalContent, wt = window.patientContext.anthropometrics.weight;
      const pop = CC.patientPopulation(window.patientContext);
      const cat = (window.InductionCatalog || {}).rows || [];
      const shape = [...board.querySelectorAll('.tb-grp')].map(g => ({
        cards: g.querySelectorAll('.tb-c').length,
        plus:  g.querySelectorAll('.tb-s').length }));
      const catShape = ((window.InductionCatalog || {}).rows || [])
        .filter(r => !r.strategy || r.strategy === (window.Induction || {}).technique)
        .map(r => r.members.length);
      const canonical = ['induction','analgesia','nmb']
        .reduce((a,g) => { const seen = {};
          CC.visibleDosesInGroup(g, wt, pop).forEach(d => {
            if (!seen[d.id]) { seen[d.id] = 1; a.push(d.id); } });
          return a; }, []);
      const offBoard = canonical.filter(id => ids.indexOf(id) < 0);
      /* A card is either a canonical record (data-drug) or a display member
         (data-member). The catalog's order must be the board's order. */
      const slots = [...board.querySelectorAll('.tb-c')]
        .map(e => e.dataset.drug || ('catalog:' + e.dataset.member));
      /* A ROW SCOPED TO A STRATEGY IS ONLY DRAWN UNDER IT. The volatile row
         declares strategy:'inhalational' and this probe runs with no
         technique chosen, so the composition the board must match is the
         catalog minus the rows that are not part of the current approach. */
      const catSlots = cat.filter(r => !r.strategy ||
          r.strategy === (window.Induction || {}).technique)
        .reduce((a,r) => a.concat(r.members.map(m =>
          m.canonicalId || ('catalog:' + m.key))), []);
      return { names, ids, canonical, offBoard, doses, groups, shape, catShape,
               slots, catSlots,
               catalogInClinicalIndex: !!CC.INDUCTION_PLAN,
               offBoardPublished: offBoard.every(id => {
                 const d = CC.byId(id); return !!d && CC.isPublishable(d); }),
               reveal: !!document.querySelector('#induction-host .pl-add') };
    })()`);
    t('the board is exactly the composition the display catalog declares',
      alts.slots.join() === alts.catSlots.join(),
      { shown:alts.slots, catalog:alts.catSlots });
    /* THE CLINICAL MODEL HOLDS NO COMPOSITION. If it did, the pressure that
       wrote seven fake records to satisfy a 4 x 4 layout would still exist. */
    t('...and the clinical model carries no board composition at all',
      alts.catalogInClinicalIndex === false);
    /* EVERY ROW IS EXACTLY ITS CATALOG ROW, AND NOTHING ELSE.
       WAS: "four rows of exactly four cards", a literal 4 x 4. That number
       stopped being a fact about the design the moment the analgesia row
       went to three, and holding it would have meant inventing a fourth
       opioid to fill the cell — precisely the pressure induction-catalog.js
       exists to remove. So the shape is asserted against the catalog rather
       than against a remembered figure, and the part that is actually a rule
       is kept literal: no add control of any kind, so a reserved slot cannot
       come back as an empty one. */
    t('...every row holds exactly its catalog members, and no add control',
      alts.shape.length === alts.catShape.length &&
      alts.shape.every((r,i) => r.cards === alts.catShape[i] && r.plus === 0),
      { shown:alts.shape.map(r => r.cards), catalog:alts.catShape });
    /* An agent the composition leaves off is not hidden — it is published. */
    t('...and an agent it leaves off is still published in the reference',
      alts.offBoardPublished, alts.offBoard);
    /* THE ROWS ARE THE STEPS OF AN INDUCTION, in the order it is given. */
    t('...grouped, in the clinical order the workspace reads in',
      alts.groups.join(' / ') ===
      'Premedication / adjuncts / Analgesia / Hypnosis / Neuromuscular blockade',
      alts.groups);
    t('...each carrying its own dose or its own coverage line',
      alts.doses.every(d => d.length > 0), alts.doses);
    t('...and none of it costs a click: there is no reveal control',
      alts.reveal === false);

    /* ── A BOARD MEMBER WITH NO RECORD, ON THE SCREEN ───────────────────
       Etomidate, Thiopental, Alfentanil, Atracurium, Mivacurium, Atropine and
       Glycopyrrolate hold the composition's cells and hold nothing else. The
       card carries a name and a class colour and says the dose has not been
       reviewed. What must not appear is anything a clinician could act on:
       no figure, no unit, no route, no preparation, no patient amount. */
    const ui = await s.pg.evaluate(`(() => {
      const NAMES = ['Etomidate','Alfentanil','Atracurium',
                     'Mivacurium','Atropine','Glycopyrrolate'];
      const board = document.querySelector('#induction-host .tb');
      const out = {};
      NAMES.forEach(n => {
        const card = [...board.querySelectorAll('.tb-c')]
          .find(c => (c.querySelector('.tb-c-n')||{}).textContent === n);
        if (!card) { out[n] = null; return; }
        out[n] = {
          tag: card.tagName,
          colour: getComputedStyle(card).getPropertyValue('--pc').trim(),
          nameColour: getComputedStyle(card.querySelector('.tb-c-n')).color,
          coverage: (card.querySelector('.tb-c-cov')||{textContent:''}).textContent.trim(),
          rule:   !!card.querySelector('.tb-c-r'),
          amount: !!card.querySelector('.tb-c-a'),
          route:  (card.querySelector('.tb-c-u')||{textContent:''}).textContent.trim(),
          /* Any digit anywhere inside the card is a number that came from
             somewhere it should not have. */
          digits: /[0-9]/.test(card.textContent),
          canonicalRef: card.dataset.drug || null,
          w: Math.round(card.getBoundingClientRect().width),
          h: Math.round(card.getBoundingClientRect().height) };
      });
      /* And none of the seven is in the reference below, or in search. */
      const CC = window.ClinicalContent;
      out._ref = [...document.querySelectorAll('.wf-full #iref-body .dtab-r')]
        .map(r => (r.querySelector('.dtab-n')||r).textContent.trim())
        .filter(n => NAMES.some(x => n.indexOf(x) >= 0));
      out._search = NAMES.filter(n => CC.search(n)
        .some(r => { const it = r.item || r; return it.name === n; }));
      out._model = NAMES.filter(n => CC.DRUGS.some(d => d.name === n));
      /* Row by row: within a row, every card is one box — the display
         members included. That is the geometry the visual freeze is about. */
      out._rows = [...board.querySelectorAll('.tb-row')].map(rw =>
        [...rw.querySelectorAll('.tb-c')].map(c => {
          const b = c.getBoundingClientRect();
          return Math.round(b.width) + 'x' + Math.round(b.height); }));
      return out;
    })()`);
    const PC = { Etomidate:'#FFD84D',
                 Alfentanil:'#6BB6FF',
                 Atracurium:'#FF7A6B', Mivacurium:'#FF7A6B',
                 Atropine:'#4FE39B', Glycopyrrolate:'#4FE39B' };
    /* ── WAS: SIX DISPLAY MEMBERS WITH NO RECORD ────────────────────────
       These six were board names with no canonical record: the card printed
       "Dose not reviewed", carried no route and no number, and appeared in no
       canonical surface. That was correct while the evidence process had not
       reached them — a name with no dose is honest, and inventing a record to
       fill the cell is what this suite exists to prevent.

       The evidence process has now reached all six. Each has a reviewed,
       fully cited record, so the assertions invert: the class colour is
       unchanged, and where the card said nothing it now says a dose. What is
       NOT allowed to change is where the colour comes from — the record's own
       pclass — which is asserted as before. */
    Object.keys(PC).forEach(n => {
      const c = ui[n];
      t('  ' + n + ': on the board, in its class colour, with a reviewed dose',
        !!c && c.colour.toUpperCase() === PC[n] && c.coverage === '',
        c && { colour:c.colour, coverage:c.coverage });
      t('  ' + n + ': ...and now carries a dose, a unit and a route',
        !!c && c.rule === true && c.route !== '',
        c && { rule:c.rule, amount:c.amount, route:c.route });
      t('  ' + n + ': ...and is a canonical record',
        !!c && c.canonicalRef !== null, c && c.canonicalRef);
    });
    /* the reference lists a row per DOSE, so glycopyrrolate and mivacurium
       appear more than once — distinct names is what six means here */
    t('every former display member is in the drug reference',
      new Set(ui._ref).size === 6, [...new Set(ui._ref)]);
    t('...and in canonical search', ui._search.length === 6, ui._search);
    t('...and in DRUGS', ui._model.length === 6, ui._model);
    /* THE CELLS ARE THE SAME CELLS. A display member's card is the same box
       as the record-backed card beside it — this is the geometry the visual
       freeze is about. */
    /* Not one size across the whole board — a row is as tall as its own
       content — but within a row, a card with no record is the same box as
       the card beside it that has one. */
    /* WAS: four rows of four. The row count and the card count are the
       catalog's business and they moved when morphine left the analgesia
       row; what this assertion is actually about is that a card with no
       record is not a smaller or taller box than the one beside it. So it
       asks that, and asks it of whatever rows the catalog draws. */
    t('...and within every row a display card is the same box as a real one',
      ui._rows.length > 0 &&
      ui._rows.every(r => r.length > 0 && new Set(r).size === 1), ui._rows);

    /* ── THE FOURTH HYPNOSIS SLOT ───────────────────────────────────────
       THIS SLOT HAS CHANGED HANDS THREE TIMES AND THE HISTORY IS THE POINT,
       because every swap was composition and not one of them was clinical.

       Thiopental first held it as a display member with no record at all.
       Dexmedetomidine then held it with a record that can only answer a
       sedation-infusion question. 81a19d7 swapped them, on the reasoning
       that thiopental had by then gained a reviewed adult induction dose
       and dexmedetomidine's card was a permanent coverage state in the row
       a clinician reads first.

       NOW DEXMEDETOMIDINE HOLDS IT AGAIN, by the clinical owner's decision:
       the approved cockpit is propofol / etomidate / ketamine /
       dexmedetomidine, and the coverage state its card carries is the
       accepted outcome rather than a defect to design around. The board
       offers the agent; the model says plainly that it holds no induction
       dose for it, and never borrows the sedation rate to fill the gap.

       Two separate facts have to hold for that to be a composition edit and
       not a clinical one, and they are asserted in both directions below.
       Thiopental left the BOARD and nothing else — its reviewed 4-6 mg/kg
       induction record, its search entry and its reference row are all still
       there. Dexmedetomidine returned to the board and gained nothing by it:
       its record is byte-for-byte what it was. */
    const hyp = await s.pg.evaluate(`(() => {
      const CC = window.ClinicalContent;
      const rows = [...document.querySelectorAll('#induction-host .tb-grp')];
      const row = rows[2];
      const cards = [...row.querySelectorAll('.tb-c')];
      const card = n => cards.find(c => (c.querySelector('.tb-c-n')||{}).textContent === n);
      const four = card('Dexmedetomidine');
      const cell = c => c && { colour:getComputedStyle(c).getPropertyValue('--pc').trim(),
        drug:c.dataset.drug || null, member:c.dataset.member || null,
        planKey:c.dataset.planFor, tag:c.tagName,
        pressed:c.getAttribute('aria-pressed'),
        coverage:(c.querySelector('.tb-c-cov')||{textContent:''}).textContent.trim(),
        rule:((c.querySelector('.tb-c-r')||{textContent:''}).textContent||'')
              .replace(/[ \\t\\n\\r]+/g,' ').trim(),
        amount:((c.querySelector('.tb-c-a')||{textContent:''}).textContent||'')
              .replace(/[ \\t\\n\\r]+/g,' ').trim(),
        digits:/[0-9]/.test(c.textContent),
        w:Math.round(c.getBoundingClientRect().width),
        h:Math.round(c.getBoundingClientRect().height) };
      const out = { label:row.querySelector('.tb-g b').textContent.trim(),
        names:cards.map(c => (c.querySelector('.tb-c-n')||{}).textContent),
        colours:cards.map(c => getComputedStyle(c).getPropertyValue('--pc').trim()),
        sizes:cards.map(c => { const b = c.getBoundingClientRect();
          return Math.round(b.width) + 'x' + Math.round(b.height); }),
        plus:row.querySelectorAll('.tb-s').length,
        four:cell(four),
        /* Thiopental left the board and nothing else. */
        thioOnBoard: [...document.querySelectorAll('#induction-host .tb-c-n')]
          .map(e => e.textContent).indexOf('Thiopental') >= 0,
        dexInModel: CC.DRUGS.some(d => d.name === 'Dexmedetomidine'),
        dexInSearch: CC.search('Dexmedetomidine')
          .some(r => ((r.item||r).name) === 'Dexmedetomidine'),
        /* And dexmedetomidine sits on it with a record of its own, rather
           than being conjured into the slot as a name and a colour. */
        thioInModel: CC.DRUGS.some(d => d.name === 'Thiopental'),
        thioInSearch: CC.search('Thiopental')
          .some(r => ((r.item||r).name) === 'Thiopental'),
        thioInRef: [...document.querySelectorAll('#iref-body .dtab-r')]
          .filter(r => r.textContent.indexOf('Thiopental') >= 0).length,
        /* Dexmedetomidine did not become anything it was not. */
        dexRecord: (() => { const d = CC.byId('drug.dexmedetomidine');
          return { doses:d.doses.length, low:d.doses[0].low, high:d.doses[0].high,
                   unit:d.doses[0].unit, pop:d.doses[0].population,
                   pclass:d.pclass, state:d.provenance.state }; })(),
        dexInRef: [...document.querySelectorAll('#iref-body .dtab-r')]
          .filter(r => r.textContent.indexOf('Dexmedetomidine') >= 0).length,
        chips: [...document.querySelectorAll('#iref-cats .dref-cat')]
          .map(c => c.textContent.replace(/[ \\t\\n\\r]+/g,'')),
        /* THE ROW ASKS FOR AN INDUCTION DOSE AND NOTHING ELSE, and the card
           in the slot must print the answer to THAT question — no phase
           fallback, no unphased tier borrowed to fill a gap. The model is
           asked the same question the row asks and the two are compared. */
        canonical: (() => {
          const wt = window.patientContext.anthropometrics.weight;
          const pop = CC.patientPopulation(window.patientContext);
          /* THE PROBE ASKS WHAT THE ROW ASKS. The hypnosis row's tiers are
             ['induction', 'peri-induction'] — a primary induction record
             first, an adjunct record only if there is none. Asking
             ['induction'] alone compared the card against a question the
             board does not put, which is how this assertion came to expect
             a coverage line from a card that now answers. */
          const r = CC.doseRowForContext(CC.byId('drug.dexmedetomidine'), wt, pop,
                     ['induction', 'peri-induction']);
          return r ? { withheld:!!r.withheld, coverage:r.coverage || '',
                       doseNum:r.doseNum || '', doseUnit:r.doseUnit || '',
                       val:r.val || '', unit:r.unit || '' } : null; })(),
        /* And the legacy tier still answers, in its own context, so the
           record itself is demonstrably intact rather than quietly gone. */
        legacyStillThere: (() => {
          const r = CC.doseRowForContext(CC.byId('drug.dexmedetomidine'), 75,
                     { adult:true, pediatric:false }, [CC.LEGACY_CONTEXT]);
          return r ? { withheld:!!r.withheld, use:r.use, val:r.val,
                       unit:r.unit } : null; })(),
        /* Thiopental's reviewed induction record still answers, off-board. */
        thioStillAnswers: (() => {
          const r = CC.doseRowForContext(CC.byId('drug.thiopental'), 75,
                     { adult:true, pediatric:false }, ['induction']);
          return r ? { withheld:!!r.withheld, num:r.doseNum || '',
                       unit:r.doseUnit || '' } : null; })(),
        /* Nothing from the sedation record may appear in the card, at any
           weight — not the figures, not the rate unit, not the word. */
        /* WAS: the word "sedation" was forbidden outright, from when any
           mention of it could only have come from the maintenance record.
           The label's own name for this dose is "loading — sedation
           adjunct", so the word is now legitimate and the FIGURES are what
           must never appear: the rate, its bounds, and the rate row's use
           string. Those are forbidden, and the word is not. */
        forbidden: ['0.2','0.7','mcg/kg/h','IV \u00b7 Sedation']
          .filter(w => (four ? four.textContent : '').indexOf(w) >= 0) };
      /* Selectable exactly like the rest. */
      if (four) { four.click();
        out.selected = cell(card2('Dexmedetomidine'));
      }
      function card2(n){ return [...document.querySelectorAll('#induction-host .tb-grp')][2]
        .querySelectorAll('.tb-c').length
        ? [...[...document.querySelectorAll('#induction-host .tb-grp')][2]
            .querySelectorAll('.tb-c')]
            .find(c => (c.querySelector('.tb-c-n')||{}).textContent === n) : null; }
      const again = card2('Dexmedetomidine'); if (again) again.click();
      out.deselected = cell(card2('Dexmedetomidine'));
      return out;
    })()`);
    t('the Hypnosis row is Propofol / Etomidate / Ketamine / Dexmedetomidine',
      hyp.label === 'Hypnosis' &&
      hyp.names.join(' / ') === 'Propofol / Etomidate / Ketamine / Dexmedetomidine',
      hyp.names);
    /* One box for the four; the absolute size is the viewport's business and
       the pixel proof's, not this assertion's. */
    /* WAS: four cards and one control. The control is gone; the four cards
       are still one box as each other, which is what this ever asserted. */
    t('...four cards and no control, all one box',
      hyp.names.length === 4 && hyp.plus === 0 &&
      new Set(hyp.sizes).size === 1, hyp.sizes);
    /* THREE GOLD AND ONE LAVENDER, and the lavender is the honest part.
       The colour comes from each record's own pclass, never from the row it
       sits in, so an alpha-2 agonist in a hypnosis slot is coloured as an
       alpha-2 agonist. The card does not borrow the row's meaning, which is
       the same rule that stops it borrowing the row's dose. */
    t('...three gold hypnotics and one alpha-2, each coloured by its own record',
      hyp.colours.slice(0,3).every(c => c.toUpperCase() === '#FFD84D') &&
      hyp.colours[3].toUpperCase() !== '#FFD84D', hyp.colours);
    t('...and the fourth card is a canonical record, not a display member',
      hyp.four.drug === 'drug.dexmedetomidine' && hyp.four.member === null &&
      hyp.four.planKey === 'drug.dexmedetomidine', hyp.four);
    /* NO PHASE FALLBACK IN THE ONE PLACE IT WOULD READ AS AN INDUCTION DOSE.
       The card prints the answer to the induction question and never the
       answer to a question the row did not ask. For thiopental that answer
       is now a reviewed dose; the assertion is written to hold either way,
       because what is under test is the correspondence, not the number.

       WAS: the answering branch also required amount === '', which was only
       ever true because the fourth card could not answer. A card that CAN
       prints the patient-scaled amount too, and it must be the model's own,
       digit for digit — so the branch now pins both halves to the model
       rather than accepting an empty one. */
    t('...and it prints the induction question\'s answer, or nothing',
      hyp.canonical === null
        ? (hyp.four.rule === '' && hyp.four.amount === '' && hyp.four.digits === false &&
           hyp.four.coverage.length > 0)
        : (hyp.canonical.withheld
            ? (hyp.four.coverage === hyp.canonical.coverage &&
               hyp.four.rule === '' && hyp.four.amount === '' && hyp.four.digits === false)
            : (hyp.four.coverage === '' &&
               hyp.four.rule.indexOf(hyp.canonical.doseNum || hyp.canonical.val) === 0 &&
               hyp.four.rule === hyp.canonical.doseNum + ' ' + hyp.canonical.doseUnit &&
               hyp.four.amount === hyp.canonical.val + hyp.canonical.unit)),
      { card:hyp.four, model:hyp.canonical });
    /* THE SEDATION INFUSION IS THE SPECIFIC THING THAT MUST NOT BE THERE. */
    t('...carrying nothing at all from the sedation record',
      hyp.forbidden.length === 0, hyp.forbidden);
    /* AND IT IS NOT GONE — it answers in its own context, and it is a row of
       the reference below. Withholding it from the board is a narrowing of
       what the board asks, not a deletion. */
    t('...while the sedation record itself is intact in its own context',
      !!hyp.legacyStillThere && hyp.legacyStillThere.withheld !== true &&
      hyp.legacyStillThere.val === '0.2–0.7' &&
      hyp.legacyStillThere.unit === 'mcg/kg/h' &&
      hyp.dexInRef === 2, hyp.legacyStillThere);
    t('...and it selects and deselects like every other card',
      hyp.four.pressed === 'false' && hyp.selected.pressed === 'true' &&
      hyp.deselected.pressed === 'false',
      [hyp.four.pressed, hyp.selected.pressed, hyp.deselected.pressed]);
    /* THIOPENTAL LEFT THE BOARD AND NOTHING ELSE HAPPENED TO IT.
       This assertion has now been written in both directions — it read
       "dexmedetomidine is off the board" until the cockpit was restored —
       and the claim is the one that must hold whichever way the slot goes:
       leaving the board costs an agent none of its canonical surfaces.
       Off a board is not deleted from a formulary. */
    t('thiopental is off the board, and keeps every canonical surface',
      hyp.thioOnBoard === false && hyp.thioInModel === true &&
      hyp.thioInSearch === true && hyp.thioInRef === 1,
      { onBoard:hyp.thioOnBoard, model:hyp.thioInModel,
        search:hyp.thioInSearch, ref:hyp.thioInRef });
    /* ...INCLUDING ITS REVIEWED INDUCTION DOSE. The strongest proof that
       this was composition is that the record still answers the induction
       question for a clinician who reaches it from the reference. */
    t('...and its reviewed 4-6 mg/kg induction record still answers',
      !!hyp.thioStillAnswers && hyp.thioStillAnswers.withheld === false &&
      hyp.thioStillAnswers.num === '4\u20136' &&
      /^mg\/kg/.test(hyp.thioStillAnswers.unit), hyp.thioStillAnswers);
    /* AND DEXMEDETOMIDINE DID NOT ARRIVE THROUGH THE BOARD. A display member
       had a name and a colour and no canonical surface at all; the agent in
       this slot has all three, which is the difference between a record and
       a cell that needed filling. */
    /* TWO REFERENCE ROWS FOR THIS PATIENT, out of three records. The
       maintenance rate it always had, plus the loading infusion this
       44-year-old is eligible for; the over-65 loading row fails its age
       band and the reference withholds it, exactly as it withholds a
       paediatric row from an adult. Which two depends on the patient, and
       that is asserted directly in the age block further down. */
    t('...and dexmedetomidine sits there with a record, not a slot to fill',
      hyp.dexInModel === true && hyp.dexInSearch === true &&
      hyp.dexInRef === 2,
      { model:hyp.dexInModel, search:hyp.dexInSearch, ref:hyp.dexInRef });
    /* AND DEXMEDETOMIDINE GAINED NOTHING BY BEING PUT ON A BOARD. */
    /* WAS: doses === 1. The claim was never the count — it was that the
       row the board found there did not move when the board changed. It
       still has not: doses[0] is the same rate, unphased and unclassified. */
    t('dexmedetomidine\'s legacy infusion row is untouched by the board change',
      hyp.dexRecord.low === 0.2 &&
      hyp.dexRecord.high === 0.7 && hyp.dexRecord.unit === 'mcg/kg/h' &&
      hyp.dexRecord.pop === 'adult' && hyp.dexRecord.state === 'existing-unchanged' &&
      hyp.dexRecord.pclass === 'alpha2', hyp.dexRecord);
    /* WAS: Hypnotics5. The category is two larger because etomidate and
       thiopental were written as reviewed records in this pass — a change to
       what the model holds, not to where dexmedetomidine sits in it. It is
       still one row, still filed under Hypnotics, unmoved by the board. */
    t('...and it is still filed under Hypnotics, now as more than one row',
      hyp.dexInRef === 2 &&
      hyp.chips.some(c => c.indexOf('Hypnotics8') === 0), hyp.chips);

    /* ── SELECTION IS INTENT, AND INTENT NEEDS NO EVIDENCE ──────────────
       Clicking a drug declares that the clinician is using it. Whether the
       model holds a reviewed dose for it is a different fact, and making the
       first depend on the second is the same category error that put seven
       invented records in the dataset. All sixteen cards are controls; the
       seven without a record light exactly as their neighbours do and print
       exactly as much medicine as before, which is none. */
    const sel = await s.pg.evaluate(`(() => {
      const NAMES = ['Etomidate','Alfentanil','Atracurium',
                     'Mivacurium','Atropine','Glycopyrrolate'];
      const CC = window.ClinicalContent;
      const find = n => [...document.querySelectorAll('#induction-host .tb-c')]
        .find(c => (c.querySelector('.tb-c-n')||{}).textContent === n);
      const read = c => { if (!c) return null; const cs = getComputedStyle(c); return {
        tag:c.tagName, pressed:c.getAttribute('aria-pressed'),
        on:c.classList.contains('on'), check:!!c.querySelector('.tb-c-ck'),
        bg:cs.backgroundColor, border:cs.borderTopColor,
        planKey:c.dataset.planFor, drug:c.dataset.drug || null,
        coverage:(c.querySelector('.tb-c-cov')||{textContent:''}).textContent.trim(),
        rule:!!c.querySelector('.tb-c-r'), amount:!!c.querySelector('.tb-c-a'),
        route:(c.querySelector('.tb-c-u')||{textContent:''}).textContent.trim(),
        digits:/[0-9]/.test(c.textContent) }; };
      const out = { each:{} };
      if (window.Induction) window.Induction.clearPlan();
      NAMES.forEach(n => {
        const c = find(n); if (!c) { out.each[n] = null; return; }
        const before = read(c);
        c.click();
        const on = read(find(n));
        /* Nothing the selection did may have reached a clinical surface. */
        const leak = {
          search: CC.search(n).filter(r => ((r.item||r).name) === n).length,
          drugs:  CC.DRUGS.filter(d => d.name === n).length,
          ref:    [...document.querySelectorAll('#iref-body .dtab-r')]
                    .filter(r => r.textContent.indexOf(n) >= 0).length,
          groups: ['induction','analgesia','nmb'].reduce((a,g) => a.concat(
                    CC.visibleDrugsInGroup(g, 15, {adult:false,pediatric:true}).map(x=>x.name),
                    CC.visibleDosesInGroup(g, 15, {adult:false,pediatric:true}).map(x=>x.name)
                  ), []).filter(x => x === n).length,
          canonicalPlan: window.Induction.plan.filter(x => /^catalog:/.test(x)).length };
        const c2 = find(n); if (c2) c2.click();
        const off = read(find(n));
        out.each[n] = { before, on, off, leak };
      });
      if (window.Induction) window.Induction.clearPlan();
      return out;
    })()`);
    /* ── WAS: SIX DISPLAY MEMBERS, SELECTABLE BUT EVIDENCE-FREE ─────────
       These six had no canonical record, so the point of this block was that
       clicking one declared INTENT without creating a clinical claim: the
       plan key was 'catalog:<key>', the card printed no dose, and nothing
       reached search, DRUGS, the reference or the canonical plan.

       All six are canonical now, so the second half inverts — selecting them
       does reach the clinical surfaces, because they have records. What is
       unchanged, and still the point, is the FIRST half: a card is a control
       that starts unpressed, clicking declares intent, clicking again undoes
       it. Selection is still the clinician's act and nothing else's. */
    Object.keys(sel.each).forEach(n => {
      const c = sel.each[n];
      t('  ' + n + ': is an actionable control that starts unpressed',
        !!c && c.before.tag === 'BUTTON' && c.before.pressed === 'false' &&
        c.before.on === false && /^drug\./.test(c.before.planKey) &&
        c.before.drug !== null,
        c && { tag:c.before.tag, pressed:c.before.pressed, key:c.before.planKey });
      t('  ' + n + ': ...clicking it declares intent and lights the card',
        !!c && c.on.pressed === 'true' && c.on.on === true && c.on.check === true &&
        c.on.bg !== c.before.bg && c.on.border !== c.before.border,
        c && { bg:[c.before.bg, c.on.bg], check:c.on.check });
      t('  ' + n + ': ...and selected it carries its reviewed medicine',
        !!c && c.on.coverage === '' && c.on.rule === true && c.on.route !== '',
        c && { coverage:c.on.coverage, rule:c.on.rule, route:c.on.route });
      /* canonicalPlan counts plan entries shaped 'catalog:<key>'. It must be
         zero: these are canonical members now, so the plan holds their drug
         ids and nothing enters it as a display key. */
      t('  ' + n + ': ...and it is a canonical record on every surface',
        !!c && c.leak.search > 0 && c.leak.drugs > 0 && c.leak.ref > 0 &&
        c.leak.canonicalPlan === 0, c && c.leak);
      t('  ' + n + ': ...and a second click deselects it',
        !!c && c.off.pressed === 'false' && c.off.on === false &&
        c.off.check === false, c && c.off.pressed);
    });

    /* THE OTHER NINE, THE REFERENCE, NEW CASE AND A TECHNIQUE CHANGE. */
    const both = await s.pg.evaluate(`(() => {
      const find = n => [...document.querySelectorAll('#induction-host .tb-c')]
        .find(c => (c.querySelector('.tb-c-n')||{}).textContent === n);
      const st = n => { const c = find(n); return c && {
        pressed:c.getAttribute('aria-pressed'),
        rule:!!c.querySelector('.tb-c-r'), amount:!!c.querySelector('.tb-c-a'),
        coverage:(c.querySelector('.tb-c-cov')||{textContent:''}).textContent.trim(),
        digits:/[0-9]/.test(c.textContent) }; };
      const I = window.Induction;
      I.clearPlan();
      /* newCase() is under test below and it empties the workspace, so the
         patient on screen is recorded here and put back afterwards — the
         probes that follow read a board that needs one. */
      const FIELDS = ['i-age','i-age-unit','i-sex','i-height','i-weight','i-asa','i-proc'];
      const saved = FIELDS.map(i => { const e = document.getElementById(i);
        return e ? e.value : null; });
      const step = [];
      const press = n => { step.push(n); const c = find(n); if (c) c.click(); return !!c; };
      press('Propofol');
      const canonical = st('Propofol');
      /* The reference's own button, and the card it must not overwrite. */
      const refBtn = () =>
        document.querySelector('#iref-body [data-plan-for="drug.rocuronium"]');
      const rb = refBtn(); if (rb) rb.click();
      /* RE-QUERY. Selecting re-renders both surfaces, so the node clicked is
         detached by the time its state is read; the stale node still says
         "false" while the live one says "true". */
      const rb2 = refBtn(), rocCard = find('Rocuronium');
      const sync = { refPressed: rb2 && rb2.getAttribute('aria-pressed'),
                     cardPressed: rocCard && rocCard.getAttribute('aria-pressed'),
                     cardIntact: !!(rocCard && rocCard.querySelector('.tb-c-n') &&
                                    rocCard.querySelector('.tb-c-r') &&
                                    rocCard.querySelector('.tb-c-a')) };
      const found = { eto: press('Etomidate') };
      const before = { plan:I.plan.slice(), display:I.displayPlanKeys.slice() };
      /* A technique change must not fabricate content for a display member. */
      I.setTechnique('rsi');
      const underRsi = st('Atracurium');
      found.atr = press('Atracurium');
      const atracuriumSelectedUnderRsi = st('Atracurium');
      I.setTechnique('rsi');            /* back off */
      newCase();
      const after = { plan:I.plan.slice(), display:I.displayPlanKeys.slice() };
      FIELDS.forEach((i, k) => { const e = document.getElementById(i);
        if (e && saved[k] != null) e.value = saved[k]; });
      compute(); setDomain('induction');
      return { canonical, sync, before, after, underRsi,
               atracuriumSelectedUnderRsi, found, step,
               restored: document.querySelectorAll('#induction-host .tb-c').length,
               catalogCards: ((window.InductionCatalog || {}).rows || [])
                 .filter(r => !r.strategy ||
                              r.strategy === (window.Induction || {}).technique)
                 .reduce((n,r) => n + r.members.length, 0) };
    })()`);
    t('a record-backed card still selects and still prints its dose',
      both.canonical.pressed === 'true' && both.canonical.rule === true &&
      both.canonical.amount === true, both.canonical);
    /* THE REGRESSION THAT DELETED THREE DOSES FROM THE SCREEN. */
    t('the drug reference still syncs the plan without eating the card',
      both.sync.refPressed === 'true' && both.sync.cardPressed === 'true' &&
      both.sync.cardIntact === true, both.sync);
    /* WAS: New Case clears canonical selections and display ones alike, with
       before.display.length > 0 — there were display members to select. There
       are none: every board member carries a canonicalId now, so the display
       plan is empty at both ends, and the assertion says so explicitly rather
       than passing on an emptiness it never checked. Both lists are read
       either side of newCase() so a silently-dead display plan cannot be
       mistaken for one that was cleared. */
    t('New Case clears the plan, and the display plan is empty throughout',
      both.before.plan.length > 0 && both.after.plan.length === 0 &&
      both.before.display.length === 0 && both.after.display.length === 0, both);
    /* WAS: 'a technique change creates no dose for a member with no record',
       expecting the display member's 'Dose not reviewed'. Atracurium has a
       reviewed record now, so the claim gets sharper rather than weaker: the
       record it has is an INTUBATION dose, RSI is a different question, and
       narrowing the board to RSI must yield a coverage state naming the phase
       — not the intubation number wearing an RSI label. Selecting it under
       RSI is still intent without evidence, and still prints no digits. */
    t('a technique change narrows the question and fabricates no answer',
      both.underRsi.coverage === 'RSI dose not reviewed' &&
      both.underRsi.digits === false && both.underRsi.rule === false &&
      both.atracuriumSelectedUnderRsi.pressed === 'true' &&
      both.atracuriumSelectedUnderRsi.coverage === 'RSI dose not reviewed' &&
      both.atracuriumSelectedUnderRsi.digits === false,
      { underRsi:both.underRsi, selected:both.atracuriumSelectedUnderRsi });
    t('...and the board is whole again for the probes that follow',
      both.restored === both.catalogCards && both.restored > 0,
      { shown:both.restored, catalog:both.catalogCards });

    /* ── TECHNIQUE RECORDS; IT DOES NOT PRESCRIBE ───────────────────────
       There is no route control any more, so only technique is exercised —
       and what must not change is that it touches no dose. */
    const ctl = await s.pg.evaluate(`(() => {
      const before = ${doseSnapshot};
      const plan = () => ${ind('.tb-c.on .tb-c-n')}.map(e => e.textContent);
      const planBefore = plan();
      /* The technique control is a tile with a caption now, so match on its
         NAME rather than the whole tile's text. */
      const seg = txt => ${ind('.st-t')}.find(x =>
        ((x.querySelector('.st-n')||{}).textContent||'').trim() === txt);
      /* THE TILES ARE THE FOUR APPROACHES NOW. RSI is one of them and its
         variants are inside it; this exercises the approaches, which is what
         must leave every dose alone. */
      seg('Inhalational').click();
      const afterRoute = { doses: ${doseSnapshot}, plan: plan(),
        pressed: ${ind('.st-cell.on')}.map(x => ((x.querySelector('.st-n')||{}).textContent||'').trim()) };
      seg('RSI').click();
      const afterTech = { doses: ${doseSnapshot}, plan: plan(),
        pressed: ${ind('.st-cell.on')}.map(x => ((x.querySelector('.st-n')||{}).textContent||'').trim()) };
      return { before, planBefore, afterRoute, afterTech,
               labelled: [...${ind('.st-t')}, ...${ind('.wf-t')},
                          ...${ind('.tb-c.on .tb-c-n')}]
                 .some(e => /recommend|preferred|suggested|first.line|drug of choice/i
                   .test(e.textContent)),
               techniqueOnDrug: ${ind('.tb-c')}
                 .some(e => /classic|modified/i.test(e.textContent)) };
    })()`);
    t('technique: switching between techniques changes no dose',
      JSON.stringify(ctl.before) === JSON.stringify(ctl.afterRoute.doses),
      Object.keys(ctl.before).filter(k => ctl.before[k] !== ctl.afterRoute.doses[k]));
    /* WAS: "and no drug enters or leaves the plan". A strategy builds the
       plan now, so pressing one is SUPPOSED to change it — that is the
       feature. What still must not change is the DOSE any drug is showing,
       which the assertion above this one owns, and what must not appear is a
       drug the strategy did not name. */
    t('technique: the plan it builds contains only agents that strategy names',
      ctl.afterRoute.plan.every(n => /sevoflurane/i.test(n)), ctl.afterRoute.plan);
    t('technique: not one dose changes',
      JSON.stringify(ctl.before) === JSON.stringify(ctl.afterTech.doses),
      Object.keys(ctl.before).filter(k => ctl.before[k] !== ctl.afterTech.doses[k]));
    t('technique: and no drug enters or leaves the plan',
      JSON.stringify(ctl.planBefore) === JSON.stringify(ctl.afterTech.plan), ctl.afterTech.plan);
    t('it records the choice it was given, and only one at a time',
      ctl.afterTech.pressed.join() === 'RSI', ctl.afterTech.pressed);
    t('nothing is labelled recommended or preferred', ctl.labelled === false);
    /* A TECHNIQUE IS NOT A BLOCKER. Classic RSI was once bound to
       suxamethonium and Modified RSI to rocuronium; neither name may appear
       on a drug again. */
    t('no agent carries a technique name', ctl.techniqueOnDrug === false);
    /* The group heading on the board carries the role, and it is named for
       the drug class — never for the technique. */
    t('...and the blocker group is named for the drug class, not the technique',
      /Neuromuscular blockade/i.test(await s.pg.evaluate(
        `(() => {
           /* The preceding block may have left the page without a patient,
              and the board only renders for one — so establish a case first
              rather than reading an empty host. */
           newCase();
           const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
           set('i-age','42'); set('i-sex','M'); set('i-height','175');
           set('i-weight','75'); set('i-asa','II'); compute();
           return [...document.querySelectorAll('#induction-host .tb-g')]
                    .map(e => e.textContent.trim()).join(' | ');
         })()`)));
    /* WAS: "no RSI dose is invented for rocuronium — the RSI context stays in
       the prep note". The Tier 1 migration turned that prep note into a real
       reviewed record, which is the opposite failure being guarded against:
       what must not happen is induction.js holding a dose of its own. */
    t('induction.js still invents no dose, RSI or otherwise',
      !/\d+(\.\d+)?\s*(–|-)\s*\d+(\.\d+)?\s*(mg|mcg)\/kg/.test(INDC) &&
      !/1\.2 mg\/kg for RSI/.test(code(IDX)),
      'the RSI dose is a canonical record now, and the prep note is gone');

    /* New Case ends the plan with the case it belonged to. */
    const cleared = await s.pg.evaluate(`(() => {
      newCase();
      const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
      set('i-age','30'); set('i-sex','F'); set('i-height','165'); set('i-weight','60');
      compute();
      return { selected: ${ind('.tb-c.on')}.length,
               segOn: ${ind('.st-cell.on')}.length,
               chooser: ${ind('.pl-chooser')}.length,
               add: ${ind('.pl-add')}.length };
    })()`);
    t('New Case ends the plan and the technique with it',
      cleared.selected === 0 && cleared.segOn === 0 && cleared.chooser === 0 &&
      cleared.add === 0, cleared);

    /* A child. The paediatric section appears, and its values are the ones
       compute() published — the same ones the derived strip is showing. */
    const child = await s.pg.evaluate(`(() => {
      newCase();
      const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
      set('i-age','4'); set('i-age-unit','y'); set('i-sex','F');
      set('i-height','103'); set('i-weight','22');
      compute();
      const P = window.patientContext.pediatric;
      const pdx = {};
      ${ind('.pdx')}.forEach(d => {
        pdx[d.querySelector('.pdx-l').textContent.trim()] =
          d.querySelector('.pdx-v').firstChild.textContent.trim(); });
      return { titles: ${ind('.wf-sec .wf-t')}.map(n => n.textContent), pdx,
               nums: ${ind('.wf-sec .wf-n')}.map(n => n.textContent),
               ctxLma:P.lma, ctxIgel:P.igel, airway: window.airwayPlan };
    })()`);
    /* READING ORDER FOLLOWS THE GEOMETRY. The backup airway left the side
       column to become a strip across the centre, so it now reads after the
       whole column pair rather than in the middle of it — which for a child
       puts the paediatric context, still beside the plan in that column,
       ahead of it. Both remain between the airway plan and the reference. */
    /* PAEDIATRIC CONTEXT MOVED OUT OF THE AIRWAY COLUMN. It sat there while
       the airway was the tall column and the induction side was a stub; with
       the board filling the left column, hanging it off the right one would
       unbalance the pair again for exactly the patients who need the left
       one most. It runs the centre width now, under the backup strip and
       above the reference — still between the airway plan and the
       reference, which is the reading order that was approved. */
    t('child: the paediatric section runs the centre, under the backup strip',
      child.titles.join(' / ') ===
      'Induction strategy / Selected drug plan / Airway plan / ' +
      'Backup difficult airway / Paediatric context / Drug reference', child.titles);
    /* THE SAME PROPERTY WITH ONE MORE SECTION IN PLAY. This is what a
       hard-coded number cannot satisfy for both patients at once, and it is
       satisfied WITHOUT rendering a hidden paediatric section for the adult:
       the assertion above counts four numbered sections, this one counts
       five, and both are contiguous. */
    t('child: ...and so do theirs, with the paediatric section among them',
      contiguous(child.nums) && child.nums.filter(x => /^\d+$/.test(x)).length === 5,
      child.nums);
    /* 22 kg is a divergence weight: LMA 2.5, i-gel 2. If the workstation ever
       recomputed instead of reading compute(), this is where it would show. */
    t('child: paediatric LMA and i-gel match patientContext at 22 kg',
      child.pdx['LMA'] === child.ctxLma && child.pdx['i-gel'] === child.ctxIgel &&
      child.pdx['LMA'] === '2.5' && child.pdx['i-gel'] === '2',
      { shown:{ lma:child.pdx['LMA'], igel:child.pdx['i-gel'] },
        ctx:{ lma:child.ctxLma, igel:child.ctxIgel } });
    t('child: the airway plan is published and carries both devices',
      !!child.airway && child.airway.lma === '2.5' &&
      /^2\b/.test(String(child.airway.igel)),
      child.airway);

    /* THE SOURCE RULE, unchanged from Phase 1. The workstation may read the
       clinical data; it may not become clinical data. */
    t('induction.js declares no dose of its own',
      !/\b(mg|mcg|microgram|units?)\s*\/\s*kg\b/i.test(INDC) &&
      !/\bdoses\s*:/.test(INDC), 'a dose literal appeared in induction.js');
    /* The selector it reads through is now visibleDosesInGroup — one row per
       reviewed dose rather than one per drug, and population-aware. The rule
       being asserted is unchanged: the workstation reads the canonical
       selector and holds no drug list of its own. */
    t('...and reads every drug through the canonical group selector',
      /visibleDosesInGroup/.test(INDC) && !/DRUGS\s*[.[]/.test(INDC));
    t('...and every airway value through window.airwayPlan',
      /root\.airwayPlan/.test(INDC) &&
      !/lmaForWeight|igelForWeight|neoETT/.test(INDC));
    /* The board names an "Adjuncts / special use" GROUP, which is a heading
       over drugs the canonical records already call Premedication and
       Sedation — not a fourth role and not a fourth canonical group. The
       state is still keyed on the three canonical groups, which is what this
       asserts: the roles, not the headings. */
    t('...and its roles are the canonical groups, with no invented one',
      /group:'induction'/.test(INDC) && /group:'analgesia'/.test(INDC) &&
      /group:'nmb'/.test(INDC) &&
      !/group:'adjunct/i.test(INDC) && !/key:'adjunct/i.test(INDC));
    /* WAS: also asserted `var chosen = null` for the route. The route control
       is gone, and its state went with it rather than being left dangling —
       so the assertion is that no route state EXISTS, which is stronger than
       checking it defaults to null. */
    t('...and nothing is chosen by default — not a technique, not a drug',
      /var technique = null/.test(INDC) && /var picked = \{\}/.test(INDC));
    t('...and no route is stored or derived at all',
      !/var chosen/.test(INDC) && !/STRATEGIES/.test(INDC));
    t('engine.html fills the workstation after it builds the host',
      ENGC.indexOf('id="induction-host"') < ENGC.indexOf('window.Induction.render()'));
    t('...and New Case ends the plan before it recomputes',
      ENGC.indexOf('window.Induction.clear()') < ENGC.indexOf('window.compute()'));

    /* ── THE CASE HEADER AND THE READING ORDER ──────────────────────────
       Six inputs, two accordions and a seven-cell derived band stood between
       the top of the page and the first clinical answer — 560px of a 1440
       screen spent on values the clinician had just finished typing. The
       phone already folded the form behind one line; the desktop kept it
       open permanently.

       Nothing is deleted. The header states the same values and IS the
       control that brings the form back, and the derived band never folds,
       because those numbers are how a clinician checks the dose on screen
       belongs to the patient in front of them. */
    console.log('\nTHE CASE HEADER');
    const hdr = await s.pg.evaluate(`(() => {
      newCase();
      const app = document.getElementById('app');
      const form = () => !!document.getElementById('acc-patient').offsetParent;
      /* THE DERIVED BAND LEFT THE TOP OF THE PAGE. Its numbers are the
         Paediatric context section in the centre now, where they belong to
         the patient they describe rather than sitting above every case
         including the adults it says nothing about. */
      const derived = () => !!document.querySelector('#induction-host .wf-peds .pdx, ' +
                                                     '#induction-host .wf-peds .cw-d');
      const out = { emptyForm:form() };
      const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
      set('i-age','42'); set('i-age-unit','y'); set('i-sex','M');
      set('i-height','175'); set('i-weight','75'); set('i-asa','II');
      set('i-proc','Laparoscopic cholecystectomy');
      compute(); ptSummary();
      out.liveForm = form(); out.liveDerived = derived();
      out.live = app.classList.contains('case-live');
      out.workstationY = Math.round(
        document.querySelector('.ws-grid').getBoundingClientRect().top + window.pageYOffset);
      const nEl = document.querySelector('.eng-notice');
      out.noticeH = nEl ? Math.round(nEl.getBoundingClientRect().height) : 0;
      out.noticeText = nEl ? nEl.textContent.trim().length : 0;
      out.caseText = document.querySelector('.case-state').textContent;
      document.getElementById('case-state').click();
      out.openedForm = form(); out.ageKept = document.getElementById('i-age').value;
      document.getElementById('case-state').click();
      out.closedAgain = form();
      /* a value edited through the reopened form still drives everything */
      document.getElementById('case-state').click();
      const w = document.getElementById('i-weight'); w.value = '40'; compute(); ptSummary();
      /* The reference's first row is propofol, and its second dose line is the
         amount for THIS patient. Reading it here proves the edit reached the
         canonical renderer, not just the header. */
      out.reweighed = (document.querySelector('#induction-host #iref-body .dtab-d2')||{}).textContent||'';
      out.headerFollowed = /40 kg/.test(document.querySelector('.case-state').textContent);
      document.getElementById('case-state').click();
      return out;
    })()`);
    t('an empty page shows the form — there would be no way in otherwise',
      hdr.emptyForm === true);
    t('a live case folds it, at 1440 as well as on a phone',
      hdr.live === true && hdr.liveForm === false, hdr);
    /* WAS: "...but never the derived band" — a seven-cell band above every
       case, including the adults whose paediatric numbers it could not
       compute. It is the Paediatric context SECTION now, in the centre, for
       the patients it applies to; an adult correctly has none. */
    t('...and the derived band is a section for the patients it applies to',
      hdr.liveDerived === false, 'adult case: no paediatric band');
    /* EVERY VALUE, AND NOW EVERY VALUE'S NAME. The bar reads as labelled
       cells rather than a sentence of pipes, so the age is "42 years" over
       the caption AGE instead of "42y" between two dividers. */
    t('...and the header still states every value',
      /42 years/.test(hdr.caseText) && /75 kg/.test(hdr.caseText) &&
      /175 cm/.test(hdr.caseText) && /ASA II/.test(hdr.caseText) &&
      /Laparoscopic cholecystectomy/.test(hdr.caseText), hdr.caseText);
    t('...each under its own caption',
      /age/i.test(hdr.caseText) && /sex/i.test(hdr.caseText) &&
      /weight/i.test(hdr.caseText) && /height/i.test(hdr.caseText), hdr.caseText);
    t('the header is the control: pressing it brings the form back',
      hdr.openedForm === true && hdr.ageKept === '42' && hdr.closedAgain === false, hdr);
    /* 40 kg against the reviewed adult record: 2–2.5 mg/kg = 80–100 mg.
       Was 60–100 under the shipped 1.5–2.5. */
    t('...and a value edited there still drives every dose',
      /80/.test(hdr.reweighed) && hdr.headerFollowed === true,
      { propofolAt40kg:hdr.reweighed, header:hdr.headerFollowed });
    /* The whole point of the exercise. Measured at 1440x1250 before this
       pass: 560. */
    t('the workstation begins in the first screenful',
      hdr.workstationY < 400, hdr.workstationY);
    /* THE NOTICE IS KEPT WHOLE AND MOVED to the foot of the drug reference,
       with the doses it qualifies. Every word is still in the document. */
    t('the professional notice is kept whole, and no longer a band at the top',
      hdr.noticeH === 0 && hdr.noticeText > 120,
      { renderedHeight:hdr.noticeH, charactersKept:hdr.noticeText });

    /* ── THE READING ORDER WITHIN A SECTION ─────────────────────────────
       Rank is asserted as a RELATIONSHIP, not as a pixel count, so a later
       type change has to preserve the hierarchy rather than match a number.
       A section heading was 19px and a drug name inside it 16px — near enough
       the same rank that the page read as one flat list. */
    console.log('\nTYPE HIERARCHY');
    const rank = await s.pg.evaluate(`(() => {
      const px = (sel, prop) => { const e = document.querySelector(sel);
        return e ? parseFloat(getComputedStyle(e)[prop || 'fontSize']) : null; };
      /* The reference's card list became the shared table, so the same four
         ranks are read from the row: the drug name, the amount for this
         patient, the per-kg rule it came from, and the indication label
         under the name. The RELATIONSHIP asserted below is unchanged. */
      return { lead:px('.wfl-t'), heading:px('#output .wf-t'),
               drug:px('#iref-body .dtab-n'), amount:px('#iref-body .dtab-d2'),
               rule:px('#iref-body .dtab-d1'), label:px('#iref-body .dtab-use'),
               airwayValue:px('.awp-v'), airwayLabel:px('.awp-l'),
               timer:px('.ws-rail .lt-time'), timerLabel:px('.ws-rail .lt-head') };
    })()`);
    /* WAS: "the workspace lead outranks a section heading". That encoded the
       lead as a page title. It is a one-line breadcrumb now — the tab strip
       already names the workspace and the first section names itself — so it
       is deliberately QUIETER than the content it introduces. The ranking
       that matters, heading over drug over label, is asserted below. */
    t('the workspace lead is quieter than the content it introduces',
      rank.lead < rank.heading, rank);
    t('a section heading outranks a drug name inside it', rank.heading > rank.drug, rank);
    t('a drug name outranks its own labels', rank.drug > rank.label, rank);
    /* The amount for THIS patient is what gets drawn up, so it is the largest
       thing on the card — larger than the per-kg rule it came from. */
    t('the patient amount is the largest thing on a drug card',
      rank.amount > rank.drug && rank.amount > rank.rule, rank);
    t('an airway size outranks its device label', rank.airwayValue > rank.airwayLabel, rank);
    t('a running time is the largest thing in the timer rail',
      rank.timer > rank.timerLabel * 2, rank);

    /* ── COLOUR ANSWERS ONE QUESTION ────────────────────────────────────
       "What kind of drug is this." The class colour was a 3px rule on the
       left edge, which is three pixels of answer. It now runs the card's
       header band and its badge — and NOTHING ELSE on the page is coloured
       by it, because a workstation where everything is coloured says
       nothing. */
    console.log('\nSEMANTIC COLOUR');
    /* THE CARD LIST IS A TABLE NOW, and the class column carries what the
       card's header band carried: the colour as a rule down the row's leading
       edge, the badge filled in the same hue, the class named in text. The
       three properties asserted are the same three; only where they are read
       from has moved. */
    /* PHASE 3 MOVED THE CLASS OUT OF ITS OWN COLUMN. The colour is the rule
       down the row's leading edge and the badge sits beside the drug name;
       the three properties asserted are the same three, read from where they
       now live. */
    const col = await s.pg.evaluate(`(() => {
      const rows = [...document.querySelectorAll('#induction-host #iref-body tr.dtab-r')];
      const seen = {};
      rows.forEach(r => { seen[getComputedStyle(r).getPropertyValue('--pc').trim()] = 1; });
      const first = rows[0];
      const firstCell = first ? first.querySelector('td') : null;
      const rule = firstCell ? getComputedStyle(firstCell, '::before') : null;
      return { cards:rows.length, distinctColours:Object.keys(seen).filter(Boolean).length,
               bandTinted:rule ? rule.backgroundColor : '',
               ruleWidth:rule ? parseFloat(rule.width) : 0,
               badgeFilled:getComputedStyle(first.querySelector('.dtab-name .pc')).backgroundColor,
               everyCardNamesItsClass:rows.every(r => {
                 const b = r.querySelector('.dtab-name .pc');
                 return !!b && b.textContent.trim().length > 0; }) };
    })()`);
    t('drug rows carry several distinct class colours',
      col.distinctColours >= 4, col.distinctColours);
    t('...the class rule is painted in the row colour, not left transparent',
      !/rgba\(0, 0, 0, 0\)/.test(col.bandTinted) && col.ruleWidth >= 2,
      { colour:col.bandTinted, width:col.ruleWidth });
    t('...the badge is filled with it', !/rgba\(0, 0, 0, 0\)/.test(col.badgeFilled),
      col.badgeFilled);
    /* COLOUR IS NEVER THE ONLY CUE — the same rule clinical-index.js states. */
    t('...and every row still names its class in text',
      col.everyCardNamesItsClass === true);

    /* ── THE AIRWAY PLAN IS READ BY SHAPE ───────────────────────────────
       These were emoji: a microscope for the laryngoscope, a spool of thread
       for the ETT, a droplet for the LMA. They rendered differently on every
       platform and none was the object it stood for. */
    const awp = await s.pg.evaluate(`(() => {
      const tiles = [...document.querySelectorAll('#induction-host .awp')];
      return { tiles:tiles.length,
               drawn:tiles.filter(x => x.querySelector('.awp-i svg')).length,
               namedInText:tiles.every(x => (x.querySelector('.awp-l')||{}).textContent.trim()),
               iconsHidden:tiles.every(x => x.querySelector('.awp-i')
                 .getAttribute('aria-hidden') === 'true'),
               /* A SENTENCE MUST NOT BE SET AS THOUGH IT WERE A SIZE.
                  Measured on the VALUE, not on value-plus-unit: appending
                  "mm ID" to "8.0 (7.5–8.5)" makes an 18-character string out
                  of a perfectly good number, and that number belongs at
                  number size. The test that got this wrong first asserted
                  the opposite of what the rule says. */
               phrases:(() => {
                 const vals = [...document.querySelectorAll('#induction-host .awp-v')]
                   .map(v => ({ txt:v.childNodes[0].textContent.trim(),
                                long:v.classList.contains('awp-long') }));
                 /* A LOWERCASE WORD, not any four letters. "Size 4 (90 mm)"
                    is a size that happens to contain the word Size, and it
                    belongs at number size; "Yankauer" and "Appropriate size"
                    are prose. Capital-initial words are how a size names
                    itself, so the run has to be lowercase to count. */
                 const prose = t => /[a-z]{4}/.test(t);
                 return { wordy:vals.filter(v => prose(v.txt)),
                          numeric:vals.filter(v => !prose(v.txt)) };
               })() };
    })()`);
    t('every airway tile carries a drawn device icon',
      awp.tiles > 0 && awp.drawn === awp.tiles, awp);
    t('...and still names its device in text', awp.namedInText === true);
    t('...with the drawings hidden from a screen reader', awp.iconsHidden === true);
    t('a phrase is not set as though it were a size',
      awp.phrases.wordy.length > 0 && awp.phrases.wordy.every(v => v.long),
      awp.phrases.wordy.filter(v => !v.long));
    t('...and a size still is, however long it prints',
      awp.phrases.numeric.length > 0 && awp.phrases.numeric.every(v => !v.long),
      awp.phrases.numeric.filter(v => v.long));

    /* ── THE INLINE CRISIS PREVIEW ──────────────────────────────────────
       Pressing a protocol used to call setDomain('emergency') and scroll the
       page. The workstation was replaced, the induction plan being read was
       gone, and the scroll position with it — at the one moment there are no
       spare presses. Reading a protocol is now not navigation.

       The tests below are the four ways that could quietly come back: a
       domain change, a scroll, a rebuilt workstation, or a second simplified
       copy of the crisis data drifting away from the real one. */
    console.log('\nINLINE CRISIS PREVIEW');

    /* An adult, scrolled well down the page, so a scroll reset would show. */
    const opened = await s.pg.evaluate(`(() => {
      newCase();
      const set = (i,v) => { const e = document.getElementById(i); if (e) e.value = v; };
      set('i-age','42'); set('i-age-unit','y'); set('i-sex','M');
      set('i-height','175'); set('i-weight','75');
      compute();
      window.scrollTo(0, 800);
      const before = { y:window.pageYOffset,
                       domain:document.getElementById('output').dataset.domain,
                       secs:document.querySelectorAll('#induction-host .wf-sec').length };
      document.querySelectorAll('#ws-crisis .wsc-b')[7].click();   /* Anaphylaxis */
      const h = document.getElementById('crisis-preview');
      return { before,
        after:{ y:window.pageYOffset,
                domain:document.getElementById('output').dataset.domain,
                secs:document.querySelectorAll('#induction-host .wf-sec').length },
        open:!h.hidden,
        title:(h.querySelector('.crisis-emg-t')||{}).textContent||'',
        steps:h.querySelectorAll('.crisis-step').length,
        doses:h.querySelectorAll('.crisis-dose').length,
        switcher:h.querySelectorAll('.cpv-sw').length,
        hasClose:!!h.querySelector('.cpv-x'),
        hasFull:!!h.querySelector('.cpv-full'),
        railMarked:document.querySelectorAll('#ws-crisis .wsc-b.on').length };
    })()`);
    t('one press opens the protocol', opened.open === true &&
      /Anaphylaxis/.test(opened.title), opened.title);
    t('...without changing the workflow domain',
      opened.after.domain === opened.before.domain &&
      opened.after.domain === 'induction', opened.after.domain);
    t('...without moving the page', opened.after.y === opened.before.y,
      { was:opened.before.y, now:opened.after.y });
    t('...and the induction workstation is still on screen behind it',
      opened.after.secs === opened.before.secs && opened.after.secs > 0,
      opened.after.secs);
    t('the protocol carries its steps and its weight-aware doses',
      opened.steps > 0 && opened.doses > 0, opened);
    t('...a close control, and the switcher for every protocol',
      opened.hasClose && opened.switcher === 8, opened.switcher);
    t('...and the index marks which protocol is open', opened.railMarked === 1);

    /* THE SAME DATA, NOT A SIMPLIFIED SECOND COPY. The preview and the full
       panel are rendered from one function over one CRISIS entry, so this
       compares them protocol by protocol rather than trusting that. */
    const same = await s.pg.evaluate(`(() => {
      const bad = [];
      for (let i = 0; i < CRISIS.length; i++){
        const m = crisisMarkup(i);
        crisisPreview(i);
        const h = document.getElementById('crisis-preview');
        const pv = [...h.querySelectorAll('.crisis-step, .crisis-dose')]
          .map(e => e.textContent).join('|');
        crisisInline(i);
        const full = [...document.querySelectorAll('#crisis-inline-body .crisis-step, ' +
          '#crisis-inline-body .crisis-dose')].map(e => e.textContent).join('|');
        if (pv !== full) bad.push(CRISIS[i][1]);
      }
      crisisPreviewClose();
      return { bad, n:CRISIS.length, names:CRISIS.map(c => c[1]), keys:CRISIS.map(c => c[0]) };
    })()`);
    t('the preview and the full panel render identical protocols',
      same.bad.length === 0, same.bad);
    t('there is one crisis renderer, not two',
      /function crisisMarkup/.test(ENGC) &&
      (ENGC.match(/CRISIS\[i\]\[3\]\(w\)/g) || []).length === 1);

    /* OUR PROTOCOLS, NOT THE MOCKUP'S. The design reference showed
       laryngospasm, bronchospasm and massive haemorrhage. This application
       does not carry them, and inventing three protocols to match a picture
       would be the worst possible reason to write a clinical algorithm. */
    t('the eight protocols are unchanged', same.n === 8 &&
      same.keys.join(',') === 'last,mh,brady,tachy,arrest,da,cico,anaph', same.keys);
    t('no protocol was invented to match the design reference',
      !/laryngospasm|bronchospasm|massive h(a)?emorrhage/i.test(same.names.join(' ')),
      same.names);

    /* Replacement, Escape, close — and the ONE control allowed to navigate. */
    const flow = await s.pg.evaluate(`(() => {
      const h = document.getElementById('crisis-preview');
      const out = {};
      crisisPreview(7);
      document.querySelectorAll('.cpv-sw')[0].click();      /* switch to LAST */
      out.replaced = (h.querySelector('.crisis-emg-t')||{}).textContent || '';
      out.copies = document.querySelectorAll('.crisis-preview').length;
      out.domainAfterSwitch = document.getElementById('output').dataset.domain;
      document.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true }));
      out.escClosed = h.hidden;
      out.railCleared = document.querySelectorAll('#ws-crisis .wsc-b.on').length === 0;
      crisisPreview(2);
      h.querySelector('.cpv-x').click();
      out.xClosed = h.hidden;
      /* by key, the way the induction backup buttons open one */
      out.byKey = crisisPreviewByKey('cico') &&
                  /CICO/.test((h.querySelector('.crisis-emg-t')||{}).textContent||'');
      out.domainAfterKey = document.getElementById('output').dataset.domain;
      /* the explicit secondary action, and only it, leaves for the library */
      h.querySelector('.cpv-full').click();
      out.domainAfterFull = document.getElementById('output').dataset.domain;
      out.fullClosedPreview = h.hidden;
      return out;
    })()`);
    t('choosing another protocol replaces this one', /LAST/.test(flow.replaced) &&
      flow.copies === 1, flow);
    t('...still without navigating', flow.domainAfterSwitch === 'induction');
    t('Escape closes it and clears the index', flow.escClosed && flow.railCleared);
    t('the close button closes it', flow.xClosed === true);
    t('a protocol can be opened by name from the workstation',
      flow.byKey === true && flow.domainAfterKey === 'induction');
    t('"View full protocol" is the one control that goes to the library',
      flow.domainAfterFull === 'emergency' && flow.fullClosedPreview === true, flow);

    /* THE SOURCE RULE. Opening a protocol must not be wired to a domain
       change again. The rail's own buttons are checked directly. */
    const railBtn = /class="wsc-b[\s\S]{0,200}?onclick="([^"]+)"/.exec(ENGC);
    t('the rail buttons preview in place and nothing else',
      !!railBtn && /crisisPreview\(/.test(railBtn[1]) &&
      !/setDomain|crisisJump/.test(railBtn[1]), railBtn && railBtn[1]);
    t('crisisPreview itself never changes domain and never scrolls',
      !/setDomain|scrollTo|scrollIntoView/.test(
        /function crisisPreview\(([\s\S]*?)\n}/.exec(ENGC)[1]));

    await s.ctx.close();

    /* ── 6. THE FIRST SCREEN ───────────────────────────────────────────── */
    console.log('\n6. HIERARCHY AND TERMINOLOGY');
    for (const w of [1440, 390]) {
      const v = await openEngine(b, { width:w, height:w === 1440 ? 1200 : 844 });
      const g = await v.pg.evaluate(`(() => {
        const set = (i,x) => { const e = document.getElementById(i); if (e) e.value = x; };
        set('i-age','1'); set('i-sex','M'); set('i-height','76'); set('i-weight','10');
        set('i-asa','I'); set('i-proc','Inguinal hernia'); compute();
        const y = e => e ? Math.round(e.getBoundingClientRect().top + scrollY) : null;
        const cs = document.getElementById('case-state');
        /* \\s, not \s. This line lives inside a template literal, where
           JavaScript resolves \s to a bare "s" before the browser ever sees
           it — so /\s+/ became /s+/ and the assertion quietly deleted every
           lowercase s from the text it was checking ("Current ca e"). */
        return { caseText:cs.textContent.replace(/\\s+/g,' ').trim(),
                 caseClipped: cs.scrollWidth > cs.clientWidth + 1,
                 caseScroll: cs.scrollWidth, caseClient: cs.clientWidth,
                 grid:y(document.querySelector('.ws-grid')),
                 timers:y(document.getElementById('live-timers')),
                 pacu:y(document.querySelector('.pacu-mod')),
                 newPatient:(function(){ var e=document.querySelector('.case-np');
                   return !!e && getComputedStyle(e).display !== 'none'; })(),
                 newPatientPresent:!!document.querySelector('.case-np'),
                 newPatientHidden:(function(){ var e=document.querySelector('.case-np');
                   return !!e && e.hidden === true; })(),
                 domains:document.querySelectorAll('#cmd-strip .cmd-b').length,
                 /* A table above 900px, cards below it — counting only rows
                    reported an empty drug reference on a phone, where it is
                    simply a different shape. Count whichever it rendered. */
                 drugRows:(document.querySelectorAll('.dtab tbody tr.dtab-r').length ||
                           (document.getElementById('dref-body')||{children:[]}).children.length),
                 chips:[...document.querySelectorAll('.dref-cat')].map(c => c.innerText.split('\\n')[0].trim()),
                 overflow:document.documentElement.scrollWidth - document.documentElement.clientWidth };
      })()`);
      t(w + ': the workstation precedes the timers', g.grid < g.timers, [g.grid, g.timers]);
      /* RECOVERY SCORING NEVER COMES FIRST. On a phone in the induction
         domain it is not in the stream at all — pain, nausea and sedation
         scoring sat between the patient form and the induction workstation,
         which is the wrong order for someone about to induce. Absent
         satisfies this rule; present-and-after satisfies it; present-and-
         before is the failure. */
      t(w + ': ...and recovery scoring never precedes it',
        g.pacu === 0 || g.grid < g.pacu, [g.grid, g.pacu]);
      /* NO SESSION IN THIS SUITE, so the correct answer here is HIDDEN. New
         Patient is patient management and it is gated on the same rule the
         dashboard uses; an anonymous visitor gets the whole workstation and
         not that one action. The authorized case — button present, and the
         created row owned by the authenticated uid — is driven in
         new-patient-modal.test.js, which signs in. */
      t(w + ': New Patient is NOT offered without a session', g.newPatient === false);
      t(w + ': ...but the button exists and is gated, not deleted',
        g.newPatientPresent === true && g.newPatientHidden === true,
        { present:g.newPatientPresent, hidden:g.newPatientHidden });
      t(w + ': ...and the rest of Live Tools is fully available',
        g.domains > 0 && g.drugRows > 0, { domains:g.domains, drugRows:g.drugRows });
      /* ADDING THAT BUTTON BROKE THE CASE LINE ON A PHONE. Three controls
         beside an ellipsised summary left it about six characters, so 390px
         read "CURREN" and nothing else. The bar wraps below 900px now, and
         this asserts the summary is fully rendered rather than clipped —
         which is the property the ellipsis was silently destroying. */
      t(w + ': the case summary is not clipped', g.caseClipped === false,
        { text:g.caseText, scroll:g.caseScroll, client:g.caseClient });
      t(w + ': ...and still names the patient and procedure',
        /1 year/.test(g.caseText) && /Inguinal hernia/i.test(g.caseText), g.caseText);
      t(w + ': Opioids, never Narcotics',
        g.chips.some(c => /OPIOIDS/i.test(c)) && !g.chips.some(c => /NARCOTIC/i.test(c)), g.chips);
      t(w + ': Neuromuscular blockers, never Relaxants',
        g.chips.some(c => /NEUROMUSCULAR|NMB/i.test(c)) && !g.chips.some(c => /RELAXANT/i.test(c)));
      t(w + ': nothing overflows', g.overflow <= 0, g.overflow);
      await v.ctx.close();
    }

    /* ── 7. THE PHONE ───────────────────────────────────────────────────
       Three things were true on a 390px screen and on no other width, which
       is exactly how they survived: the layout was correct everywhere it was
       being looked at.

         the timer rail was ordered AFTER the workspace, and the workspace on
         a phone is over seven thousand pixels tall, so reaching a stopwatch
         mid-case meant scrolling the entire page

         the Crisis rail withdraws below 1180px and the command strip scrolls
         away with the page, so there was no fixed route to a protocol at all

         the case line was set in uppercase at .12em tracking and took four
         lines and 159px — more of the screen than the first clinical answer

       Each is asserted at the width it breaks at AND at the width it does
       not, because "the timers come first" is only correct on a phone. */
    console.log('\n7. THE PHONE');
    for (const w of [390, 1440]) {
      const v = await openEngine(b, { width:w, height:w === 1440 ? 1200 : 844 });
      const m = await v.pg.evaluate(`(() => {
        const set = (i,x) => { const e = document.getElementById(i); if (e) e.value = x; };
        set('i-age','42'); set('i-sex','M'); set('i-height','175'); set('i-weight','75');
        set('i-asa','II'); set('i-proc','Laparoscopic cholecystectomy'); compute();
        const y = e => e ? Math.round(e.getBoundingClientRect().top + window.pageYOffset) : null;
        const rail = document.querySelector('.ws-rail');
        const out  = document.getElementById('output');
        const sos  = document.getElementById('ws-sos');
        const ss   = sos ? getComputedStyle(sos) : null;
        const cs   = document.querySelector('.case-state');
        const csS  = getComputedStyle(cs);
        const before = { y:window.pageYOffset,
                         domain:out.dataset.domain };
        let opened = null;
        if (ss && ss.display !== 'none'){
          window.scrollTo(0, 2000);
          const y0 = window.pageYOffset;
          const r0 = sos.getBoundingClientRect();
          sos.click();
          const h = document.getElementById('crisis-preview');
          opened = { picks:h.querySelectorAll('.cpv-p').length, open:!h.hidden,
                     scrolled:window.pageYOffset - y0,
                     domain:out.dataset.domain,
                     bottomGap:Math.round(window.innerHeight - r0.bottom),
                     inView:r0.bottom <= window.innerHeight && r0.top >= 0 };
          crisisPreviewClose();
          window.scrollTo(0, 0);
        }
        const lt = document.getElementById('live-timers');
        return {
          sosShown:!!ss && ss.display !== 'none',
          sosFixed:ss ? ss.position : null,
          opened,
          railY:y(rail), outY:y(out),
          timersFolded:lt ? !lt.open : null,
          timersH:rail ? Math.round(rail.getBoundingClientRect().height) : null,
          caseH:Math.round(document.querySelector('.case-bar').getBoundingClientRect().height),
          noticeH:(() => { const n = document.querySelector('.eng-notice');
            return n ? Math.round(n.getBoundingClientRect().height) : 0; })(),
          /* THE TWO RANKS, READ OFF A LABELLED CELL. The bar was a label line
             over a value line; it is a row of facts now, each a value over
             its own caption, so the same two ranks are the fact and its
             caption rather than the block heading and its contents. */
          kSize:(() => { const e = document.querySelector('.case-f i');
            return e ? parseFloat(getComputedStyle(e).fontSize) : null; })(),
          vSize:(() => { const e = document.querySelector('.case-f b');
            return e ? parseFloat(getComputedStyle(e).fontSize) : null; })(),
          formShown:!!document.getElementById('acc-patient').offsetParent,
          workstationY:y(document.querySelector('.ws-grid')),
          /* \\s, not \s. This is inside a TEMPLATE LITERAL, where \s is just
             "s" — the first version of this line silently deleted every
             letter s from the case summary and then reported it as clipped. */
          caseText:cs.textContent.replace(/\\s+/g,' ').trim(),
          caseClipped:cs.scrollWidth > cs.clientWidth + 1,
          caseUpper:csS.textTransform,
          /* the phase eyebrow must not look like a section's step number */
          phaseIsCircle:!!document.querySelector('#wf-lead .wf-n'),
          phaseText:(document.querySelector('.wfl-n')||{}).textContent||'',
          overflow:document.documentElement.scrollWidth - document.documentElement.clientWidth
        };
      })()`);

      if (w === 390) {
        t('390: the timers come BEFORE the workspace, not after it',
          m.railY < m.outY, { rail:m.railY, output:m.outY });
        t('390: ...and cost one folded bar until they are wanted',
          m.timersFolded === true && m.timersH < 120, m.timersH);
        /* WAS: "SOS is a fixed control". That encoded the floating action
           button, which was replaced because a permanent red circle sat over
           whatever clinical control scrolled under it. The protected claim is
           that an emergency control is reachable WITHOUT SCROLLING, and it is
           asserted directly below by scrolling 2000px and checking the button
           is still on screen — a stronger test than naming its CSS position. */
        t('390: the emergency control is on screen', m.sosShown === true, m.sosFixed);
        t('390: ...on screen after scrolling 2000px', m.opened.inView === true, m.opened);
        t('390: ...clear of the tab bar', m.opened.bottomGap >= 57, m.opened.bottomGap);
        t('390: ...and it opens the eight protocols',
          m.opened.open && m.opened.picks === 8, m.opened);
        t('390: ...without scrolling or changing workspace',
          m.opened.scrolled === 0 && m.opened.domain === 'induction', m.opened);
        /* It was one uppercase run at 10.5px/.12em over four lines and 159px.
           It is now a label and a value at two different sizes — which is the
           whole claim — and smaller than it was despite the value being
           larger, because the tracking is what was costing the height. */
        t('390: the case header is a label and a value, at two ranks',
          m.vSize > m.kSize * 1.4 && m.caseUpper === 'none',
          { label:m.kSize, value:m.vSize, transform:m.caseUpper });
        t('390: ...and costs less than the headline it replaced',
          m.caseH < 150, m.caseH);
        t('390: ...and still says everything, unclipped',
          m.caseClipped === false && /42 years/.test(m.caseText) &&
          /Laparoscopic cholecystectomy/i.test(m.caseText) && /ASA II/.test(m.caseText),
          m.caseText);
      } else {
        /* The rail column exists here, so SOS would be a second answer to a
           question already answered on screen. */
        t('1440: SOS stays out of the way where the Crisis rail is',
          m.sosShown === false);
        t('1440: the timers keep their own column beside the workspace',
          m.railY === m.outY, { rail:m.railY, output:m.outY });
      }
      /* THE PHASE IS NOT A STEP. Both were numbered circles, and on a phone
         the workspace lead sits directly above section 1 — two "1" badges
         meaning different things, touching. */
      /* WAS: /^Phase 1$/. "Phase" was development vocabulary that reached the
         product; the ordinal stays because it orders the eight workspaces of
         a case, the word does not. */
      t(w + ': the workspace ordinal reads as an ordinal, not as step one',
        m.phaseIsCircle === false && /^1 of 8$/.test(m.phaseText), m.phaseText);
      t(w + ': ...and no development vocabulary reaches the product',
        !/phase\s*\d/i.test(m.phaseText), m.phaseText);
      t(w + ': nothing overflows sideways', m.overflow <= 0, m.overflow);
      await v.ctx.close();
    }

    /* ══ ONE DOSE, WHEREVER IT IS SHOWN ═════════════════════════════════
       PHASE 3 put the reference in two places: the Drug reference workspace
       over every published drug, and the induction column over the groups an
       induction reaches for. They are the same engine over the same rows, and
       this is the assertion that keeps them so.

       A dose that reads 1.5–2.5 mg/kg TBW in one and 113–188 mg in the other
       is not a presentation difference, it is two answers to one question. So
       every drug that appears in BOTH is compared cell for cell — the per-kg
       rule, the weight basis, the amount for this patient and the preparation
       — at an adult weight and again at a paediatric one, because a scaling
       bug hides at exactly one weight.                                     */
    console.log('\nONE DOSE, TWO MOUNTS');
    {
      const v = await openEngine(b, { width:1536, height:1250 });
      const cmp = await v.pg.evaluate(`(() => {
        const set = (i,val) => { const e = document.getElementById(i);
          if (e) { e.value = val; e.dispatchEvent(new Event('change',{bubbles:true})); } };
        /* THE FIGURE AND ITS UNIT ARE SEPARATE ELEMENTS in the table — the
           unit sits back visually — so both halves are read, or the
           comparison would pass while one mount printed mg and the other
           printed nothing at all. */
        const txt = (r, sel) => [...r.querySelectorAll(sel)]
          .map(e => e.textContent).join(' ');
        /* ONE DRUG CAN NOW BE SEVERAL ROWS. This used to key by drug id,
           which silently kept the LAST row — so once rocuronium carried an
           intubating dose and an RSI dose, the map held the RSI one and the
           plan, which shows the first, looked like it disagreed. It collects
           every row per drug now, and the comparisons below match row for
           row instead of assuming there is only one. */
        const readMount = id => {
          const out = {};
          [...document.querySelectorAll('#'+id+'-body tr.dtab-r')].forEach(r => {
            (out[r.dataset.drug] = out[r.dataset.drug] || []).push({
              rule:txt(r, '.dtab-d1, .dtab-du'),
              amount:txt(r, '.dtab-d2, .dtab-au'),
              prep:txt(r, '.dtab-p1')
            });
          });
          return out;
        };
        const both = () => {
          setDomain('drugs'); const wide = readMount('dref');
          setDomain('induction'); const narrow = readMount('iref');
          /* and what the PLAN itself prints for the same drug */
          Induction.clearPlan();
          ['drug.propofol','drug.fentanyl','drug.rocuronium'].forEach(id => {
            const b = document.querySelector('#iref-body [data-plan-for="'+id+'"]');
            if (b) b.click();
          });
          /* THE PLAN IS THE LIT ROWS. Selection is in place now, so what the
             plan "prints" is what the board prints on the rows marked USING.
             The board carries no preparation column, so prep is compared as
             absent on both sides rather than pretended. */
          const plan = {};
          [...document.querySelectorAll('#induction-host .tb-c.on')].forEach(c => {
            plan[c.dataset.drug] = {
              rule:(c.querySelector('.tb-c-r')||{}).textContent || '',
              amount:(c.querySelector('.tb-c-a')||{}).textContent || '',
              prep:'' };
          });
          return { wide, narrow, plan };
        };
        newCase();
        set('i-age','42'); set('i-age-unit','y'); set('i-sex','M');
        set('i-height','175'); set('i-weight','75'); set('i-asa','II');
        compute();
        const adult = both();
        set('i-age','4'); set('i-sex','F'); set('i-height','103'); set('i-weight','16');
        compute();
        const child = both();
        return { adult, child };
      })()`);

      /* WHITESPACE IS NOT A CLINICAL DIFFERENCE. The plan card puts a space
         between the figure and its unit and the table lets CSS do it, so the
         strings differ by one character while the values are the same. Every
         digit, unit and weight basis still has to match exactly — that is
         what this compares. */
      const flat = s => s.replace(/\s+/g, '');
      const sig = r => flat(r.rule) + '|' + flat(r.amount) + '|' + flat(r.prep);
      const agree = (o, label) => {
        const shared = Object.keys(o.narrow).filter(k => o.wide[k]);
        /* Row for row, in order: the two mounts run the same selector, so a
           drug with three reviewed doses must produce the same three rows in
           the same order in both. */
        /* A PHASE-FILTERED GROUP IS COMPARED BY WHAT IT ADMITS, NOT BY COUNT.
         The induction mount admits the volatile group by phase, so
         sevoflurane is three rows in the full reference and one here. What
         must still hold is that the row it does show is one the full
         reference also shows, unchanged — a filter may remove rows and may
         not alter them. */
      const filtered = k => /sevoflurane|desflurane|isoflurane/.test(k);
      const bad = shared.filter(k => filtered(k)
        ? !o.narrow[k].every(r => o.wide[k].some(w => sig(w) === sig(r)))
        : (o.wide[k].length !== o.narrow[k].length ||
           o.wide[k].some((r, i) => sig(r) !== sig(o.narrow[k][i]))));
        t(label + ': the two reference mounts print the identical dose',
          shared.length >= 10 && bad.length === 0,
          { compared:shared.length, disagreed:bad.map(k =>
            k + ' | ' + o.wide[k].map(sig).join(' ; ') +
            ' vs ' + o.narrow[k].map(sig).join(' ; ')) });
        /* THE PLAN SHOWS ONE DOSE PER DRUG, AND IT MUST BE ONE THE REFERENCE
           ACTUALLY PRINTS. Not "the same as the only row" — the same as one
           of the rows, which is the guarantee that survives enumeration. */
        /* The board prints no preparation, so compare rule and amount and
           say so rather than comparing a column that is not there. */
        const sig2 = r => flat(r.rule) + '|' + flat(r.amount);
        /* A PLAN CARD MAY SHOW NO DOSE AT ALL. Fentanyl is in the IV and
           RSI regimens and its reviewed adult row answers a spontaneously
           breathing question, so under a controlled-airway strategy the card
           reports that and prints no figure. A card with no figure has
           nothing to disagree with the reference about; what would be a
           defect is a figure the reference does not print, and that is what
           this still checks. */
        const planned = Object.keys(o.plan).filter(k => sig2(o.plan[k]) !== '|');
        const badPlan = planned.filter(k => !o.narrow[k] ||
          !o.narrow[k].some(r => sig2(r) === sig2(o.plan[k])));
        t(label + ': ...and the induction plan prints the identical dose too',
          planned.length >= 2 && badPlan.length === 0,
          { planned:planned.length, disagreed:badPlan.map(k =>
            k + ' | plan ' + sig2(o.plan[k]) + ' not among ' +
            ((o.narrow[k]||[]).map(sig2).join(' ; '))) });
      };
      agree(cmp.adult, 'adult 75 kg');
      agree(cmp.child, 'child 16 kg');
      /* And the scaling is real — the same drug reads differently at the two
         weights, so "identical" above is agreement and not two frozen
         strings. */
      /* The adult and the child now see DIFFERENT propofol records — 2–2.5
         for the adult, 2.5–3.5 for the four-year-old — so this compares the
         amounts of whichever record each of them is eligible for, which is
         the thing that must not be identical. */
      t('a weight-based dose actually rescales between the two patients',
        cmp.adult.narrow['drug.propofol'][0].amount !==
        cmp.child.narrow['drug.propofol'][0].amount,
        { adult:cmp.adult.narrow['drug.propofol'][0].amount,
          child:cmp.child.narrow['drug.propofol'][0].amount });
      /* A RATE IS NOT AN AMOUNT. renderDose refuses to convert mcg/kg/min,
         and the table must not print a number of milligrams beside one.
         Remifentanil now carries three records — two rates and a bolus in
         mcg/kg — so this asserts the property over every rate row rather
         than over "the" remifentanil row, and checks the bolus DOES compute,
         which is what makes the rate rule meaningful rather than blanket. */
      const rateRows = m => Object.keys(m).flatMap(k => m[k])
        .filter(r => /\/(min|h|hr)\b/.test(r.rule));
      t('...and a rate is never converted into an amount in either mount',
        rateRows(cmp.adult.narrow).length >= 3 &&
        rateRows(cmp.adult.narrow).every(r => r.amount === '') &&
        rateRows(cmp.adult.wide).every(r => r.amount === ''),
        { rates:rateRows(cmp.adult.narrow).length,
          leaked:rateRows(cmp.adult.narrow).filter(r => r.amount !== '') });
      t('...while the remifentanil bolus, which is mcg/kg, DOES compute',
        cmp.adult.narrow['drug.remifentanil'].some(r => /mcg\/kg\b/.test(r.rule) &&
          !/\/min/.test(r.rule) && r.amount !== ''),
        cmp.adult.narrow['drug.remifentanil'].map(r => r.rule + ' -> ' + r.amount));
      /* AND IT IS NOT SILENTLY ABSENT EITHER. An earlier revision put the
         rate in the patient column in the accent reserved for the computed
         dose, which reads as "give 0.2-0.7 of something". The rate belongs
         where the rule goes, and the patient column has to say why there is
         no number in it rather than printing an em dash that looks like
         missing data. */
      const rate = await v.pg.evaluate(`(() => {
        /* AN ADULT, EXPLICITLY. The block above finishes on a four-year-old,
           and dexmedetomidine is withheld for a child now — the row has a
           coverage cell where its dose cells were, so picking .dtab-rule
           returned nothing and this threw. Rates are an adult question here;
           the paediatric withholding is asserted in its own block. */
        newCase();
        const set = (i,x) => { const e = document.getElementById(i); if (e) e.value = x; };
        set('i-age','42'); set('i-age-unit','y'); set('i-sex','M');
        set('i-height','175'); set('i-weight','75'); set('i-asa','II');
        compute();
        const txt1 = (r, sel) => { const e = r.querySelector(sel);
          return e ? e.textContent.replace(/\\s+/g,' ').trim() : ''; };
        const pick = id => {
          const r = document.querySelector('#iref-body tr[data-drug="'+id+'"]');
          if (!r) return null;
          return { dose:txt1(r, '.dtab-rule'),
                   patient:txt1(r, '.dtab-dose'),
                   coverage:txt1(r, '.dtab-cov'),
                   accent:!!r.querySelector('.dtab-dose .dtab-d2') };
        };
        setDomain('induction');
        return { remi:pick('drug.remifentanil'), dex:pick('drug.dexmedetomidine'),
                 prop:pick('drug.propofol') };
      })()`);
      t('a rate is printed in the Dose column, with its per-kg unit intact',
        /0\.05.0\.2\s*mcg\/kg\/min/.test(rate.remi.dose) &&
        /0\.2.0\.7\s*mcg\/kg\/h/.test(rate.dex.dose),
        { remifentanil:rate.remi.dose, dexmedetomidine:rate.dex.dose });
      t('...and the patient column says infusion, not a bolus and not a dash',
        rate.remi.patient === 'infusion' && rate.dex.patient === 'infusion' &&
        rate.remi.accent === false && rate.dex.accent === false, rate);
      /* The patient here is whichever one the block left set — the point is
         that a weight-based drug HAS a computed amount in the accent, not
         which weight it was computed for; the two-mount comparison above
         already pins the values at both weights. */
      t('...while a weight-based drug still carries its computed amount there',
        rate.prop.accent === true && /\d/.test(rate.prop.patient), rate.prop);
      t('no runtime errors while comparing', v.errs.length === 0, v.errs.slice(0,2));
      await v.ctx.close();
    }

    /* ── AN ADULT-ONLY DOSE REACHES NO PART OF A CHILD'S PAGE ────────────
       Against the real migrated records now, with nothing injected at
       runtime. A three-year-old is eligible for propofol's reviewed
       paediatric record and for nothing else in this group: ketamine is
       class A because the label states safety below 16 is not established,
       and suxamethonium has no paediatric record because its label draws no
       boundary we could encode. Both keep their tile and lose their number.

       The sweep is over the WHOLE document, attributes and collapsed panels
       included, nothing excluded — a value withheld from a cell and still
       sitting in a title attribute is hidden, not withheld. */
    {
      const v = await openEngine(b, { width:1536, height:1150 });
      const r = await v.pg.evaluate(`(() => {
        newCase();
        const set = (i,x) => { const e = document.getElementById(i); if (e) e.value = x; };
        set('i-age','3'); set('i-age-unit','y'); set('i-sex','M');
        set('i-height','96'); set('i-weight','15'); set('i-asa','II');
        compute();
        const out = document.getElementById('output');
        const txt1 = (r, sel) => { const e = r.querySelector(sel);
          return e ? e.textContent.replace(/\\s+/g,' ').trim() : ''; };
        const row = id => {
          const x = [...out.querySelectorAll('tr.dtab-r')].find(e => e.dataset.drug === id);
          if (!x) return null;
          return { name:txt1(x,'.dtab-n'), rule:txt1(x,'.dtab-rule'),
                   amount:txt1(x,'.dtab-dose'), coverage:txt1(x,'.dtab-cov'),
                   colour:getComputedStyle(x).getPropertyValue('--pc').trim(),
                   badge:!!x.querySelector('.pc'),
                   add:!!x.querySelector('.dtab-add button'),
                   h:Math.round(x.getBoundingClientRect().height) };
        };
        /* Only rows that are actually rendered. #output holds both reference
           mounts and the inactive one is display:none, so its rows measure 0
           and would make any spread assertion meaningless. */
        const heights = [...out.querySelectorAll('tr.dtab-r')]
          .map(x => Math.round(x.getBoundingClientRect().height))
          .filter(h => h > 0);
        const legacy = out.querySelector('#sed-inline-body');
        return { prop:row('drug.propofol'), ket:row('drug.ketamine'),
                 sux:row('drug.suxamethonium'), remi:row('drug.remifentanil'),
                 heights:heights, html:out.innerHTML, text:out.innerText,
                 legacyText:(legacy ? legacy.innerText : ''),
                 legacyHtml:(legacy ? legacy.innerHTML : '') };
      })()`);

      t('paediatric: propofol shows its REVIEWED PAEDIATRIC record',
        r.prop && !r.prop.coverage && /2\.5–3\.5\s*mg\/kg TBW/.test(r.prop.rule) &&
        /38–53/.test(r.prop.amount), r.prop);
      /* ── THE COVERAGE STRING IS NO LONGER ONE STRING ──────────────────
         These two assertions used to require the exact words "Pediatric
         dose not reviewed", which was the single sentence clinical-index.js
         had for every pediatric withholding. The pediatric record store now
         answers instead and says WHICH reason applies — the source excludes
         neonates, the patient is below the reviewed age range, the record is
         evidence-verified and awaiting approval, two reviewed bands overlap.
         Pinning the literal text would now assert that the application must
         keep saying less than it knows.

         WHAT THE ASSERTION PROTECTS IS UNCHANGED AND IS NOW STRICTER: the
         tile keeps its place, its class colour and its badge; the dose and
         the amount are gone; the row cannot be added to a plan; and the
         coverage line carries NO DIGITS, so no figure can leak through the
         withheld path in any wording. */
      const noNumber = c => !!c && !!c.coverage.trim() && !/\d/.test(c.coverage);
      t('paediatric: ketamine keeps its tile and loses its number',
        r.ket && r.ket.name === 'Ketamine' && noNumber(r.ket) &&
        r.ket.rule === '' && r.ket.amount === '' && r.ket.add === false, r.ket);
      t('...and the coverage line says WHICH reason, not a generic one',
        r.ket && r.ket.coverage !== 'Pediatric dose not reviewed' &&
        r.ket.coverage.length > 12, r.ket && r.ket.coverage);
      t('...with its class colour and badge intact', !!r.ket.colour && r.ket.badge, r.ket.colour);
      t('paediatric: suxamethonium likewise — no boundary in the label, so no number',
        noNumber(r.sux) && r.sux.rule === '' && r.sux.amount === '' && r.sux.add === false,
        r.sux);
      t('paediatric: remifentanil likewise', r.remi && !!r.remi.coverage);
      t('...and no withheld row collapses or stretches the table',
        Math.min(...r.heights) >= 30 && Math.max(...r.heights) <= 90,
        { min:Math.min(...r.heights), max:Math.max(...r.heights) });

      /* Every adult-only figure in this group, and its 15 kg scaling. */
      const NUMS = ['2–2.5 mg/kg','30–38',        /* propofol adult   */
                    '1–4.5 mg/kg','15–68',        /* ketamine IV      */
                    '6.5–13 mg/kg','98–195',      /* ketamine IM      */
                    '0.3–1.1 mg/kg','4.5–16.5',   /* suxamethonium    */
                    '0.5–1 mcg/kg/min',           /* remifentanil     */
                    '1.5–2.5 mg/kg','23–38'];     /* the retired value */
      const leaked = NUMS.filter(x => r.html.includes(x));
      t('NO ADULT-ONLY VALUE APPEARS ANYWHERE IN A CHILD DOM — whole document, '+
        'attributes and collapsed panels included', leaked.length === 0, leaked);
      t('...and no coverage state implies a clinical prohibition',
        !/contraindicat|not recommended|unsafe|do not use/i.test(r.text));

      /* ── DEFECTS I AND I-b, STILL CLOSED ──────────────────────────────*/
      t('DEFECT I: the legacy non-TCI induction bolus row is gone from the DOM',
        !/Induction bolus/i.test(r.legacyText));
      t('...and from the SED[] source itself', !/Induction bolus \(non-TCI\)/.test(ENG));
      t('...and it was NOT replaced by the canonical number',
        !/2–2\.5 mg\/kg/.test(r.legacyHtml),
        'SED[] must not become a second canonical renderer');
      t('DEFECT I-b: no weight-scaled propofol induction row in the paediatric '+
        'sedation panel', !/'2\.5.3\.5 mg\/kg'\s*\+\s*\(w\?/.test(ENG));
      t('...and no weight-scaled ketamine dose row either',
        !/'0\.5.1 mg\/kg'\s*\+\s*\(w\?/.test(ENG));
      t('...neither replaced by a different hard-coded number',
        !/\{h:'Ketamine adjunct'/.test(ENG) && !/\['Induction','[\d.]/.test(SEDSRC));
      t('SED[] performs NO weight-scaled dose arithmetic at all',
        (SEDSRC.match(/dz\(/g) || []).length === 0,
        (SEDSRC.match(/dz\(/g) || []).length + ' dz() call(s) left in SED[]');
      t('...including the dexmedetomidine loading dose',
        !/Loading \(optional\)/.test(SEDSRC));
      t('...while dz() still serves the crisis protocols, a different domain',
        (ENG.match(/dz\(/g) || []).length > 0 && /Dantrolene initial/.test(ENG));

      /* ── AND THE TIVA/TCI DOMAIN IS INTACT ────────────────────────────*/
      t('the TIVA/TCI panel still renders', r.legacyText.length > 100,
        r.legacyText.length + ' chars');
      t('...its TCI models are still NAMED, which is not a dose',
        /Schnider/.test(r.legacyText) && /Marsh/.test(r.legacyText) &&
        /Paedfusor/.test(r.legacyText));
      /* WAS: "the target ranges either side of the removed row are
         unchanged", pinning 0.5-1.5, 2.5-4, 3-6 and 4-6 mcg/mL in place.
         Those four were effect-site and plasma targets with no canonical
         record behind them, they disagreed with the figures the TIVA landing
         tiles printed, and they contradicted the induction workstation's own
         note that this application holds no reviewed target. They are gone,
         and this asserts their absence instead of their presence. */
      t('...and NO uncited target concentration is left in the panel',
        !/mcg\/mL/.test(r.legacyText) && !/ng\/mL/.test(r.legacyText),
        (r.legacyText.match(/[^ ]+ (mcg|ng)\/mL/g) || []).join(' ; ') || 'none');
      t('...the gap is reported rather than left blank',
        /not reviewed/i.test(r.legacyText), 'coverage state present');
      t('...its cautions and paediatric adjustment survive',
        /infusion syndrome/i.test(r.legacyText) && /PRIS/.test(r.legacyText));
      t('...and every SED[] panel still exists',
        (SEDSRC.match(/function\(w\)\{ return \{ blocks:/g) || []).length === SEDCOUNT,
        SEDCOUNT + ' panels');
      t('no runtime errors while withholding', v.errs.length === 0, v.errs.slice(0,2));
      await v.ctx.close();
    }

    /* ── ASA UNKNOWN: ASKABLE, AND SAID SO ───────────────────────────────
       Propofol's reviewed adult record is qualified for ASA I–II under 65.
       An adult with no ASA entered cannot satisfy that, so the dose is
       withheld — but the clinician is told which field would answer it
       rather than handed a dead end. Real record, nothing injected. */
    {
      const v = await openEngine(b, { width:1536, height:1150 });
      const r = await v.pg.evaluate(`(() => {
        newCase();
        const set = (i,x) => { const e = document.getElementById(i); if (e) e.value = x; };
        const read = () => {
          const out = document.getElementById('output');
          const x = [...out.querySelectorAll('tr.dtab-r')]
            .find(e => e.dataset.drug === 'drug.propofol');
          const g = (sel) => { const e = x && x.querySelector(sel);
            return e ? e.textContent.replace(/\\s+/g,' ').trim() : ''; };
          return { present:!!x, name:g('.dtab-n'), coverage:g('.dtab-cov'),
                   amount:g('.dtab-dose'),
                   add:!!(x && x.querySelector('.dtab-add button')),
                   html:out.innerHTML };
        };
        set('i-age','44'); set('i-age-unit','y'); set('i-sex','F');
        set('i-height','168'); set('i-weight','70'); set('i-asa','');
        compute();
        const noAsa = read();
        set('i-asa','II'); compute();
        const withAsa = read();
        set('i-asa','III'); compute();
        const asa3 = read();
        set('i-asa','II'); set('i-age','70'); compute();
        const old = read();
        return { noAsa, withAsa, asa3, old };
      })()`);

      t('ASA unknown: the drug remains visible',
        r.noAsa.present && r.noAsa.name === 'Propofol');
      t('...the qualified dose is withheld, and the line names the missing field',
        r.noAsa.coverage === 'ASA required to match reviewed dose', r.noAsa.coverage);
      t('...with no Add control', r.noAsa.add === false);
      t('...and no numerical dose leaks anywhere in the DOM',
        !/2–2\.5 mg\/kg/.test(r.noAsa.html) && !/140–175/.test(r.noAsa.html));
      t('...while entering ASA II admits the reviewed dose',
        /140–175/.test(r.withAsa.amount), r.withAsa.amount);
      t('ASA III: withheld, with the generic profile wording',
        r.asa3.coverage === 'Reviewed dose not available for this patient profile',
        r.asa3.coverage);
      /* WAS: age 70 with ASA II is withheld, because the only adult propofol
         record was qualified ASA I–II AND under 65, and a 70-year-old fell
         off the end of it. A reduced-dose record for 65 and over was written
         in this pass, so the elderly patient is now answered instead of
         refused. What must NOT have happened is the under-65 dose stretching
         to cover them: the reduced figures appear and 2–2.5 mg/kg does not,
         anywhere in the DOM. That is the whole point of the second record. */
      t('age 70 with ASA II: the 65-and-over record answers, at its own dose',
        r.old.present && r.old.coverage === '' &&
        /70–105/.test(r.old.amount) && r.old.add === true, r.old.amount);
      t('...and the under-65 dose is nowhere in the document',
        !/140–175/.test(r.old.html) && !/2–2\.5 mg\/kg/.test(r.old.html));
      t('no runtime errors on the ASA path', v.errs.length === 0, v.errs.slice(0,2));
      await v.ctx.close();
    }
    /* ── STRATEGY PRESETS: THE STATE ENGINE, WITH NO CLINICAL CONTENT ───
       The shipped presets are empty on purpose, so most of what matters here
       is that NOTHING happens: a strategy click must not select a drug, and
       a customized plan must survive every strategy change byte for byte.
       The rules that need real content to be provable — eligibility,
       preferred-only, no substitution — are proved against a SYNTHETIC
       preset installed through the test seam. A synthetic preset is ids; it
       carries no dose and cannot introduce clinical content. */
    {
      const v = await openEngine(b, { width:1536, height:1150 });
      await v.pg.evaluate(`(() => {
        newCase();
        const set = (i,x) => { const e = document.getElementById(i); if (e) e.value = x; };
        set('i-age','42'); set('i-sex','M'); set('i-height','175'); set('i-weight','75');
        set('i-asa','II'); compute();
      })()`);
      await v.pg.waitForTimeout(500);
      const R = async expr => v.pg.evaluate(`(() => { const I = window.Induction; ${expr} })()`);
      /* The induction workstation only activates with a patient, so any probe
         that calls newCase() has to put one back before the next probe reads
         the DOM. Without this the board, the strategy panel and the Apply
         control are all simply absent, and a probe would be asserting against
         a deactivated workspace rather than against the engine. */
      const refill = () => v.pg.evaluate(`(() => {
        const set = (i,x) => { const e = document.getElementById(i); if (e) e.value = x; };
        set('i-age','42'); set('i-sex','M'); set('i-height','175'); set('i-weight','75');
        set('i-asa','II'); compute();
      })()`);

      await R(`I.clear(); return 1;`);
      const shipped = await R(`return JSON.parse(JSON.stringify(I.__presetsForTest()));`);

      /* M. The inhalational preset names no agent at all, volatile or not. */
      const flat = JSON.stringify(shipped);
      /* WAS: "no volatile agent appears in any shipped preset", and beside it
         "the inhalational preset defines no rows". Both were barriers against
         MAINTENANCE concentrations reaching an induction board at a time when
         no volatile held an induction record. Sevoflurane holds one now, and
         the barrier is replaced by the rule it was standing in for:

           a volatile may enter the induction board only through a publishable
           induction-phase record, and a maintenance-phase record may never
           answer an induction question.

         That is asserted directly, against the model, below — and again
         against the rendered card in the behaviour block. */
      /* The model questions run IN THE PAGE: ClinicalContent lives there. */
      const VOL = await R(`
        const A = CC0.patientPopulation({ context:{ adult:true },
                                          age:{ value:42, unit:'years' } });
        const sevo = CC0.byId('drug.sevoflurane');
        const ind = CC0.doseRowForContext(sevo, 75, A, ['induction']);
        const mnt = CC0.doseRowForContext(sevo, 75, A, ['maintenance']);
        return {
          indVal:(ind.doseRule || ind.val) + ' ' + (ind.unit || ''),
          mntVal:(mnt.doseRule || mnt.val) + ' ' + (mnt.unit || ''),
          hasInductionRecord:['drug.sevoflurane'].every(id => {
            const d = CC0.byId(id);
            return (d.doses || []).some(x => x.phase === 'induction' &&
                                             CC0.isDosePublishable(d, x)); }),
          crossCheck:['drug.sevoflurane','drug.desflurane','drug.isoflurane'].map(id => {
            const d = CC0.byId(id);
            const r = CC0.doseRowForContext(d, 75, A, ['induction']);
            if (r.withheld) return id + ':withheld';
            const shown = r.doseRule || r.val;
            const fromInduction = (d.doses || []).some(x => x.phase === 'induction' &&
              CC0.renderDose(x, 75).val === shown);
            return id + ':' + (fromInduction ? 'induction-row' : 'WRONG-PHASE'); }) };`
        .replace(/CC0/g, 'window.ClinicalContent'));

      t('M. the volatile the inhalational plan names holds an induction record',
        VOL.hasInductionRecord === true, VOL.hasInductionRecord);
      t('...and the inhalational plan names it, which is the point of it',
        Object.keys(shipped.inhalational.rows || {}).length > 0 &&
        (shipped.inhalational.rows.volatile.selected || []).indexOf('drug.sevoflurane') >= 0,
        shipped.inhalational.rows.volatile);
      /* THE SEPARATION, AT THE MODEL. Neither record can answer the other's
         question, whatever any caller asks for. */
      t('...induction resolves the titration protocol and NOT 0.5-3%',
        /Start/.test(VOL.indVal) && /max\s*8/.test(VOL.indVal) &&
        !/0\.5–3/.test(VOL.indVal), VOL.indVal);
      t('...maintenance still resolves 0.5-3% and NOT the protocol',
        /0\.5/.test(VOL.mntVal) && /3/.test(VOL.mntVal) &&
        !/Start/.test(VOL.mntVal), VOL.mntVal);
      t('...and no volatile answers an induction question from a maintenance row',
        VOL.crossCheck.every(x => !/WRONG-PHASE/.test(x)), VOL.crossCheck);

      /* A + B. A strategy click reaches the preset path and initializes an
         untouched plan from the shipped preferred agent. */
      const a = await R(`I.clear();
        const before = I.planKeys.slice();
        I.setTechnique('iv');
        return { before, after:I.planKeys.slice(), tech:I.technique,
                 customized:I.planCustomized, applied:I.appliedPresetKey };`);
      t('A. a technique click on an untouched plan reaches the preset path',
        a.tech === 'iv' && a.customized === false, a);
      /* WAS: "selects the IV preset's preferred agent, nothing else" — one
         agent, from the pass where a strategy proposed a single drug. A
         strategy proposes a whole regimen now, so the claim is that the
         machinery ran and the plan is the strategy's; WHICH agents is
         asserted in the behaviour block below. */
      t('B. ...and the machinery fills an untouched plan from the strategy',
        a.before.length === 0 && a.after.length > 1 && a.applied === 'iv', a);

      /* C. A manual board toggle takes ownership. */
      const c = await R(`I.clear(); I.setTechnique('iv');
        const card = document.querySelector('#induction-host .tb-c[data-drug]');
        card.click();
        return { customized:I.planCustomized, plan:I.planKeys.slice() };`);
      t('C. a manual board toggle sets planCustomized', c.customized === true, c);

      /* D. The drug reference USE path reaches the same manual mutation. */
      const d = await R(`I.clear();
        const b = document.querySelector('#induction-host [data-plan-for]');
        if (!b) return { skipped:true };
        window.drefAddToPlan('induction', 'drug.propofol');
        return { customized:I.planCustomized, plan:I.planKeys.slice() };`);
      t('D. the drug reference USE path also sets planCustomized',
        d.customized === true && d.plan.indexOf('induction/drug.propofol') >= 0, d);

      /* E + F. WHO OWNS THE PLAN, AND WHEN.
         These two used to assert the opposite: that a customized plan was
         frozen against every strategy change. That rule was too strong and
         it produced the state a clinician actually photographed — TIVA lit,
         the board empty, and "Apply suggested plan" still on offer. A
         strategy tile is not an ambient re-render; it is an explicit request
         to load that strategy, so it force-applies and takes ownership back.

         What the old rule was protecting is still protected, and it is
         asserted separately below: a re-render, a weight change, a patient
         edit must never restore an agent the clinician removed. */
      const e = await R(`I.clear();
        window.drefAddToPlan('induction', 'drug.propofol');
        window.drefAddToPlan('nmb', 'drug.rocuronium');
        const base = JSON.stringify(I.planKeys.slice().sort());
        const seen = [];
        ['iv','inhalational','tiva'].forEach(x => {
          I.setTechnique(x);
          seen.push({ tech:x, keys:JSON.stringify(I.planKeys.slice().sort()),
                      customized:I.planCustomized, applied:I.appliedPresetKey }); });
        return { base, seen };`);
      t('E. an explicit strategy change REPLACES a customized plan',
        e.seen.every(s => s.keys !== e.base), { base:e.base, seen:e.seen });
      t('...loading each strategy\'s own regimen, not the one before it',
        new Set(e.seen.map(s => s.keys)).size === e.seen.length, e.seen);
      t('...and ownership returns to the strategy: customized false, preset applied',
        e.seen.every(s => s.customized === false && s.applied === s.tech), e.seen);

      const f = await R(`I.clear();
        window.drefAddToPlan('induction', 'drug.propofol');
        I.setTechnique('rsi');
        const base = JSON.stringify(I.planKeys.slice().sort());
        I.setRsiVariant('classic');  const c1 = JSON.stringify(I.planKeys.slice().sort());
        const cCust = I.planCustomized;
        document.querySelector('#induction-host .tb-c[data-drug="drug.fentanyl"]').click();
        const edited = JSON.stringify(I.planKeys.slice().sort());
        const eCust = I.planCustomized;
        I.setRsiVariant('modified'); const m1 = JSON.stringify(I.planKeys.slice().sort());
        return { base, c1, cCust, edited, eCust, m1, mCust:I.planCustomized };`);
      t('F. pressing Classic force-loads its regimen over a manual selection',
        f.c1 !== f.base && f.cCust === false, f);
      t('...a manual edit inside RSI Classic takes ownership and sticks',
        f.edited !== f.c1 && f.eCust === true, f);
      t('...and switching to Modified force-loads its own regimen over that',
        f.m1 === f.c1 && f.mCust === false, f);

      /* THE OTHER HALF OF THE RULE, AND THE ONE THAT MATTERS CLINICALLY.
         Nothing that is not an explicit strategy press may put an agent back
         on the board. A weight change re-renders every card and re-resolves
         every dose; it must not re-resolve the PLAN. */
      const gStick = await R(`I.clear(); I.setTechnique('tiva');
        const loaded = JSON.stringify(I.planKeys.slice().sort());
        document.querySelector(
          '#induction-host .tb-c[data-drug="drug.remifentanil"]').click();
        const after = JSON.stringify(I.planKeys.slice().sort());
        const w = document.getElementById('i-weight');
        if (w) { w.value = '95'; compute(); }
        I.render(); I.render();
        return { loaded, after, rerendered:JSON.stringify(I.planKeys.slice().sort()),
                 customized:I.planCustomized, tech:I.technique };`);
      t('G. a re-render and a weight change do NOT restore a removed agent',
        gStick.rerendered === gStick.after && gStick.after !== gStick.loaded, gStick);
      t('...and the plan stays customized and the strategy stays lit',
        gStick.customized === true && gStick.tech === 'tiva', gStick);

      /* H. New Case clears every piece of the state, rsiVariant included. */
      const h = await R(`I.clear();
        I.setTechnique('rsi'); I.setRsiVariant('modified');
        window.drefAddToPlan('induction', 'drug.propofol');
        window.newCase();
        return { plan:I.planKeys.slice(), tech:I.technique,
                 customized:I.planCustomized, applied:I.appliedPresetKey,
                 variantShown:!!document.querySelector('#induction-host .st-vb.on') };`);
      t('H. New Case clears plan, technique, customized and appliedPresetKey',
        h.plan.length === 0 && h.tech === null &&
        h.customized === false && h.applied === null, h);
      t('...and the RSI variant with them, which clear() used to leave behind',
        h.variantShown === false, h.variantShown);
      /* newCase() emptied the patient with the case. Put one back, or every
         DOM probe below reads a deactivated workstation. */
      await refill(); await v.pg.waitForTimeout(400);
      t('...and the workstation is active again for the probes that follow',
        await R(`return !!document.querySelector('#induction-host .tb-c[data-drug]');`));

      /* ══ THE SHIPPED PLANS, AS BEHAVIOUR ═════════════════════════════
         Everything below drives the REAL plans through the real controls.
         The synthetic block that follows proves the engine; this proves what
         the engine was given. Both are needed: an engine that works on a
         fixture and ships the wrong regimen is still wrong. */
      await R(`I.clear(); return 1;`);
      const KEYS = p => p.slice().sort().join(',');

      const sIV = await R(`I.clear(); I.setTechnique('iv');
        const dose = id => { const c = document.querySelector(
          '#induction-host .tb-c[data-drug="' + id + '"]');
          return c ? { rule:((c.querySelector('.tb-c-r')||{}).textContent||'').trim(),
                       amount:((c.querySelector('.tb-c-a')||{}).textContent||'').trim(),
                       cov:((c.querySelector('.tb-c-cov')||{}).textContent||'').trim(),
                       use:((c.querySelector('.tb-c-u')||{}).textContent||'').trim() } : null; };
        return { plan:I.planKeys.slice().sort(), applied:I.appliedPresetKey,
                 roc:dose('drug.rocuronium'), fent:dose('drug.fentanyl'),
                 prop:dose('drug.propofol') };`);
      t('IV BUILDS A WHOLE REGIMEN: propofol, fentanyl and rocuronium',
        KEYS(sIV.plan) === 'analgesia/drug.fentanyl,induction/drug.propofol,nmb/drug.rocuronium' &&
        sIV.applied === 'iv', sIV.plan);
      /* The blocker asks the ROUTINE question here, and the card proves it. */
      t('...with the blocker on its routine intubating record, not the RSI one',
        /0\.6/.test(sIV.roc.rule) && !/1\.2/.test(sIV.roc.rule) &&
        /Intubation/.test(sIV.roc.use) && !/Rapid/.test(sIV.roc.use), sIV.roc);
      /* ── FENTANYL NOW ANSWERS ITS OWN INDUCTION QUESTION ────────────
         THE HISTORY HERE IS THE POINT, SO IT STAYS WRITTEN DOWN.

         First the card printed the reviewed adult 50-200 mcg. That row is
         the SmPC's SPONTANEOUS-RESPIRATION regimen and this strategy selects
         a blocker, so a controlled-airway plan was being answered with a
         spontaneously breathing dose — the wrong context wearing a real
         number. The fix at the time was to print nothing: the agent stayed
         in the regimen and the card reported that no reviewed row answered
         the question. That was honest and it was also the commonest opioid
         at induction going to theatre with a blank dose.

         A reviewed induction-phase record now exists — 0.5-2 mcg/kg TBW,
         StatPearls NBK459275 — so the honest answer and the useful one are
         the same answer. The assertions invert accordingly, and the two
         barriers the old pair was really holding are kept: the
         spontaneous-respiration row must still never answer here, and the
         unreviewed 1-3 mcg/kg row must still never answer anywhere. */
      t('...and fentanyl answers from its reviewed 0.5-2 mcg/kg induction row',
        /0\.5.{0,3}2\s*mcg\/kg/.test(sIV.fent.rule) && sIV.fent.amount !== '' &&
        sIV.fent.cov === '' && /Induction/.test(sIV.fent.use), sIV.fent);
      t('...and NOT from the spontaneous-respiration row or the unreviewed one',
        !/50.{0,3}200/.test(sIV.fent.rule + sIV.fent.amount + sIV.fent.cov) &&
        !/1.{0,3}3\s*mcg\/kg/.test(sIV.fent.rule) &&
        !/[Ss]pontaneous/.test(sIV.fent.use), sIV.fent);
      t('...and propofol on its reviewed induction record',
        /2.{0,3}2\.5/.test(sIV.prop.rule) && /Induction/.test(sIV.prop.use), sIV.prop);

      const sRSI = await R(`I.clear(); I.setTechnique('rsi'); I.setRsiVariant('classic');
        const roc = document.querySelector('#induction-host .tb-c[data-drug="drug.rocuronium"]');
        const c = { plan:I.planKeys.slice().sort(), applied:I.appliedPresetKey,
                    rocRule:((roc.querySelector('.tb-c-r')||{}).textContent||'').trim(),
                    rocUse:((roc.querySelector('.tb-c-u')||{}).textContent||'').trim() };
        I.setRsiVariant('modified');
        const roc2 = document.querySelector('#induction-host .tb-c[data-drug="drug.rocuronium"]');
        const m = { plan:I.planKeys.slice().sort(), applied:I.appliedPresetKey,
                    rocRule:((roc2.querySelector('.tb-c-r')||{}).textContent||'').trim() };
        return { c, m };`);
      t('RSI CLASSIC BUILDS A WHOLE REGIMEN: propofol, fentanyl and rocuronium',
        KEYS(sRSI.c.plan) === 'analgesia/drug.fentanyl,induction/drug.propofol,nmb/drug.rocuronium' &&
        sRSI.c.applied === 'rsi/classic', sRSI.c.plan);
      t('...with the blocker on its RSI record', /1\.2/.test(sRSI.c.rocRule) &&
        /Rapid sequence/.test(sRSI.c.rocUse), sRSI.c);
      t('RSI MODIFIED builds the same regimen in v1, from its own plan object',
        KEYS(sRSI.m.plan) === KEYS(sRSI.c.plan) && sRSI.m.applied === 'rsi/modified', sRSI.m);
      t('...and asks the identical dose question',
        sRSI.m.rocRule === sRSI.c.rocRule, { classic:sRSI.c.rocRule, modified:sRSI.m.rocRule });

      const sTIVA = await R(`I.clear(); I.setTechnique('tiva');
        const remi = document.querySelector('#induction-host .tb-c[data-drug="drug.remifentanil"]');
        return { plan:I.planKeys.slice().sort(), applied:I.appliedPresetKey,
                 remiUse:((remi.querySelector('.tb-c-u')||{}).textContent||'').trim(),
                 remiRule:((remi.querySelector('.tb-c-r')||{}).textContent||'').trim() };`);
      t('TIVA SELECTS BOTH AGENTS: propofol AND remifentanil',
        KEYS(sTIVA.plan) === 'analgesia/drug.remifentanil,induction/drug.propofol' &&
        sTIVA.applied === 'tiva', sTIVA.plan);
      t('...with remifentanil on its reviewed infusion record',
        /infusion/i.test(sTIVA.remiUse) && /mcg\/kg\/min/.test(sTIVA.remiRule), sTIVA);

      const sINH = await R(`I.clear(); I.setTechnique('inhalational');
        const sevo = document.querySelector('#induction-host .tb-c[data-drug="drug.sevoflurane"]');
        const rows = [...document.querySelectorAll('#induction-host .tb-g b')]
          .map(e => e.textContent.trim());
        return { plan:I.planKeys.slice().sort(), applied:I.appliedPresetKey, rows,
                 sevoRule:sevo ? ((sevo.querySelector('.tb-c-r')||{}).textContent||'').trim() : null,
                 sevoUse:sevo ? ((sevo.querySelector('.tb-c-u')||{}).textContent||'').trim() : null };`);
      t('INHALATIONAL SELECTS SEVOFLURANE',
        KEYS(sINH.plan) === 'volatile/drug.sevoflurane' &&
        sINH.applied === 'inhalational', sINH.plan);
      t('...in a volatile induction row of its own, not the IV hypnosis row',
        sINH.rows.indexOf('Volatile induction') >= 0, sINH.rows);
      /* THE WHOLE POINT OF THE NEW RECORD. The card shows the induction
         titration and never the 0.5-3% maintenance concentration. */
      t('...showing the INDUCTION titration protocol',
        /Start/.test(sINH.sevoRule) && /0\.5/.test(sINH.sevoRule) &&
        /max\s*8/.test(sINH.sevoRule) && /Induction/.test(sINH.sevoUse), sINH);
      t('...and NEVER the maintenance concentration',
        !/0\.5.{0,3}3\s*%/.test(sINH.sevoRule), sINH.sevoRule);
      t('...with no opioid and no blocker forced on a mask induction',
        !sINH.plan.some(k => /^analgesia\/|^nmb\//.test(k)), sINH.plan);

      /* The volatile row is scoped to the strategy that asks for it. */
      const sScope = await R(`I.clear();
        const rows = () => [...document.querySelectorAll('#induction-host .tb-g b')]
          .map(e => e.textContent.trim());
        const out = {};
        ['iv','rsi','tiva','inhalational'].forEach(k => {
          I.setTechnique(k); out[k] = rows().indexOf('Volatile induction') >= 0; });
        return out;`);
      t('the volatile row is drawn under Inhalational and nowhere else',
        sScope.inhalational === true && sScope.iv === false &&
        sScope.rsi === false && sScope.tiva === false, sScope);

      /* ── SELECTING A DRUG AND SHOWING A DOSE ARE TWO DECISIONS ──────
         WAS: "an unreviewed row cannot become a strategy default", enforced
         by refusing to activate an agent whose context had no reviewed row.
         That coupled two things that are not the same, and it read as a
         clinical statement it was not — an agent silently missing from a
         regimen says "this drug is not part of this technique", when the
         truth is that we hold no reviewed row for that question yet.

         The strategy declares the PLAN; the model answers the DOSE. An agent
         is activated when it is a real member resolving to a publishable
         canonical record. Whether a figure appears is decided by the context
         alone, and a card with no answer says so where the numbers would be.

         Midazolam and atracurium make the point. Midazolam is a legacy-only
         record and premedication still carries the legacy tier, so it prints.
         Atracurium holds an intubating dose and no RSI one, so under an RSI
         plan it is named, it keeps its card, and where its numbers would be
         it says "RSI dose not reviewed".

         THIS BLOCK USED TO MAKE THE POINT WITH MORPHINE, and that is worth
         writing down rather than losing in a diff. Morphine's only canonical
         dose is postoperative; on the analgesia row, which no longer carries
         the legacy tier, its card was permanently a coverage line in the row
         a clinician reads first when choosing an opioid at induction. That
         is a composition decision and it was taken in induction-catalog.js:
         morphine left the BOARD. The record is untouched and still renders
         in the drug reference, so nothing clinical changed and the rule this
         block exists to prove is unchanged — only the agent that
         demonstrates it, because a drug that is not a board member cannot
         demonstrate what a board member's card does. */
      const sGate = await R(`I.clear();
        I.__presetsForTest({
          iv:{ rows:{} },
          rsi:{ variants:{
            classic:{ rows:{
              premedication:{ selected:['drug.midazolam'], alternatives:[] },
              nmb:{ selected:['drug.atracurium'], alternatives:[] },
              hypnosis:{ selected:['drug.propofol'], alternatives:[] } } },
            modified:{ rows:{} } } },
          inhalational:{ rows:{} }, tiva:{ rows:{} } });
        I.setTechnique('rsi'); I.setRsiVariant('classic');
        const r = I.__resolvePresetForTest('rsi', 'classic');
        const cell = id => { const c = document.querySelector(
            '#induction-host .tb-c[data-drug="' + id + '"]');
          return c ? { on:c.classList.contains('on'),
                       rule:((c.querySelector('.tb-c-r')||{}).textContent||'').trim(),
                       amount:((c.querySelector('.tb-c-a')||{}).textContent||'').trim(),
                       cov:((c.querySelector('.tb-c-cov')||{}).textContent||'').trim() } : null; };
        return { plan:I.planKeys.slice().sort(),
                 withheld:(r.withheld || []).map(w => w.id),
                 unresolved:(r.unresolved || []).map(u => u.id),
                 atracurium:cell('drug.atracurium'), midazolam:cell('drug.midazolam'),
                 propofol:cell('drug.propofol') };`);
      t('a plan may name an agent whose dose for this context is not reviewed',
        sGate.plan.indexOf('nmb/drug.atracurium') >= 0 &&
        sGate.atracurium.on === true, sGate.plan);
      t('...and the card reports that rather than printing another row',
        sGate.atracurium.rule === '' && sGate.atracurium.amount === '' &&
        /not reviewed/i.test(sGate.atracurium.cov), sGate.atracurium);
      t('...the resolution reports it too, as withheld and not as missing',
        sGate.withheld.indexOf('drug.atracurium') >= 0 &&
        sGate.unresolved.length === 0, { withheld:sGate.withheld, unresolved:sGate.unresolved });
      t('...while an agent whose context IS answered prints its dose',
        sGate.propofol.on === true && /2.{0,3}2\.5/.test(sGate.propofol.rule),
        sGate.propofol);
      /* Premedication keeps its legacy tier, so midazolam still prints. */
      t('...and premedication still answers from the legacy tier',
        sGate.midazolam.on === true && sGate.midazolam.rule !== '',
        sGate.midazolam);

      /* Put the shipped plans back before the synthetic block below installs
         its own; restoring whatever is currently loaded would restore the
         fixture. */
      await R(`I.__presetsForTest(${JSON.stringify(shipped)}); I.clear(); return 1;`);

      /* ── THE PAEDIATRIC PATIENT GETS THE PAEDIATRIC RECORD ──────────
         Fentanyl now holds an adult induction record AND a paediatric one,
         both per-kg and both different numbers. This proves the population
         band decides which answers, so a child never receives the adult
         range and an adult never receives the child's — and that the
         unreviewed 1-3 mcg/kg row and the absolute-microgram
         spontaneous-respiration row reach neither. */
      const sPaed = await R(`
        const CCx = window.ClinicalContent;
        const kid = CCx.patientPopulation({ context:{ pediatric:true },
                                            age:{ value:5, unit:'years' } });
        const adult = CCx.patientPopulation({ context:{ adult:true },
                                              age:{ value:42, unit:'years' } });
        const f = CCx.byId('drug.fentanyl');
        /* The contexts the IV and RSI strategies actually ask. Neither
           carries the legacy tier any more, which is what keeps the
           unreviewed adult row out of both. */
        const k = CCx.doseRowForContext(f, 20, kid, ['induction']);
        const a = CCx.doseRowForContext(f, 75, adult, ['induction']);
        return { kid:{ rule:k.doseRule, val:k.val + ' ' + k.unit, withheld:!!k.withheld },
                 adult:{ rule:a.doseRule, val:a.val + ' ' + a.unit, withheld:!!a.withheld,
                         cov:a.coverage || '' } };`);
      t('a child still receives its own reviewed per-kg fentanyl record',
        /2.{0,3}3\s*mcg\/kg/.test(sPaed.kid.rule) &&
        !/50.{0,3}200/.test(sPaed.kid.val), sPaed.kid);
      t('...while the adult receives the adult induction record, a different range',
        sPaed.adult.withheld !== true &&
        /0\.5.{0,3}2\s*mcg\/kg/.test(sPaed.adult.rule || '') &&
        sPaed.adult.rule !== sPaed.kid.rule, sPaed);
      t('...neither the spontaneous-respiration row nor the unreviewed one',
        !/50.{0,3}200/.test(sPaed.adult.val || '') &&
        !/1.{0,3}3\s*mcg\/kg/.test(sPaed.adult.rule || ''),
        { adult:sPaed.adult, kid:sPaed.kid.rule });

      /* ── OWNERSHIP, AGAINST PLANS THAT ACTUALLY SELECT ───────────────
         THIS BLOCK USED TO ASSERT THE OPPOSITE AND IT WAS WRONG, so the
         reasoning is left here rather than replaced silently.

         The rule was: once a clinician touches the board, NO strategy press
         may change the plan; the tile only offers to replace it. It was
         written to stop a silent overwrite costing a whole regimen, which is
         a real thing to prevent. But it treated a deliberate press of a
         different strategy tile as if it were an accident, and that produced
         a state a clinician photographed: TIVA lit, the board empty, and
         "Apply suggested plan" sitting underneath. The strategy said one
         thing, the plan said another, and the interface said neither.

         The corrected rule separates the two events the old one had fused:

           AN EXPLICIT STRATEGY PRESS is a request to load that strategy.
           It force-applies the whole regimen and ownership returns to the
           strategy layer. There is nothing left to "offer" because the
           press already did it.

           EVERYTHING ELSE — a re-render, a weight change, a patient edit —
           may never touch the plan. That is where the protection lives now,
           and it is asserted as G above.

         The offer survives with a smaller and truer job: after a manual edit
         INSIDE a strategy, it puts that strategy's default regimen back. */
      const sOwn = await R(`I.clear(); I.setTechnique('iv');
        const card = id => document.querySelector(
          '#induction-host .tb-c[data-drug="' + id + '"]');
        card('drug.propofol').click();                 /* remove, manually */
        card('drug.ketamine').click();                 /* choose another  */
        const mine = I.planKeys.slice().sort(), owned = I.planCustomized;
        const offeredWhileEdited = !!document.querySelector('#induction-host .stx-apply');
        I.setTechnique('rsi');                         const afterParent = I.planKeys.slice().sort();
        const parentCust = I.planCustomized;
        I.setRsiVariant('classic');                    const afterVariant = I.planKeys.slice().sort();
        I.setTechnique('tiva');                        const afterSwitch = I.planKeys.slice().sort();
        const offered = !!document.querySelector('#induction-host .stx-apply');
        card('drug.propofol').click();                 /* edit inside TIVA */
        const edited = I.planKeys.slice().sort();
        const offeredAfter = !!document.querySelector('#induction-host .stx-apply');
        I.applySuggestedPlan();
        return { mine, owned, offeredWhileEdited, afterParent, parentCust,
                 afterVariant, afterSwitch, offered, edited, offeredAfter,
                 afterApply:I.planKeys.slice().sort(),
                 applied:I.appliedPresetKey, customized:I.planCustomized };`);
      t('a manual edit takes the whole regimen off the strategy layer',
        sOwn.owned === true && sOwn.offeredWhileEdited === true &&
        sOwn.mine.indexOf('induction/drug.ketamine') >= 0 &&
        sOwn.mine.indexOf('induction/drug.propofol') < 0, sOwn.mine);
      /* The RSI parent still holds no regimen of its own in v1, so pressing
         it retires the plan the previous strategy owned and waits for a
         variant. What is new is that a customized plan no longer blocks it. */
      t('the RSI parent retires a customized plan rather than being blocked by it',
        sOwn.afterParent.length === 0 && sOwn.parentCust === false, sOwn);
      t('...and the variant press then loads the RSI regimen in full',
        sOwn.afterVariant.join() ===
          'analgesia/drug.fentanyl,induction/drug.propofol,nmb/drug.rocuronium',
        sOwn.afterVariant);
      t('AN EXPLICIT STRATEGY PRESS REPLACES THE PLAN, ketamine included',
        sOwn.afterSwitch.join() === 'analgesia/drug.remifentanil,induction/drug.propofol' &&
        sOwn.afterSwitch.indexOf('induction/drug.ketamine') < 0, sOwn.afterSwitch);
      t('...so there is nothing left to offer: the press already applied it',
        sOwn.offered === false, sOwn.offered);
      t('...and the offer returns only for an edit made inside that strategy',
        sOwn.offeredAfter === true &&
        sOwn.edited.join() !== sOwn.afterSwitch.join(), sOwn);
      t('...where pressing it restores that strategy in full',
        sOwn.afterApply.join() === 'analgesia/drug.remifentanil,induction/drug.propofol' &&
        sOwn.applied === 'tiva' && sOwn.customized === false, sOwn);

      /* ── NO STALE AGENT SURVIVES A STRATEGY SWITCH ───────────────────
         Each step starts from the previous one's result, as a clinician
         changing their mind would. A preset-owned plan always shows the
         CURRENT strategy and never the sum of the ones pressed. */
      const sTrans = await R(`I.clear();
        const step = [];
        const note = k => step.push({ k, plan:I.planKeys.slice().sort() });
        I.setTechnique('iv');                              note('iv');
        I.setTechnique('rsi'); I.setRsiVariant('classic'); note('rsi');
        I.setTechnique('tiva');                            note('tiva');
        I.setTechnique('inhalational');                    note('inhalational');
        I.setTechnique('iv');                              note('back to iv');
        return { step, customized:I.planCustomized };`);
      const at = k => (sTrans.step.find(x => x.k === k) || { plan:[] }).plan;
      t('IV to RSI keeps the regimen and moves the blocker to its RSI record',
        at('rsi').join() === 'analgesia/drug.fentanyl,induction/drug.propofol,nmb/drug.rocuronium',
        at('rsi'));
      t('...RSI to TIVA drops the blocker and swaps the opioid, with nothing stale',
        at('tiva').join() === 'analgesia/drug.remifentanil,induction/drug.propofol', at('tiva'));
      t('...TIVA to Inhalational leaves the vapour alone, with nothing stale',
        at('inhalational').join() === 'volatile/drug.sevoflurane', at('inhalational'));
      t('...and back to IV rebuilds the IV regimen, with no volatile left behind',
        at('back to iv').join() === 'analgesia/drug.fentanyl,induction/drug.propofol,nmb/drug.rocuronium',
        at('back to iv'));
      t('...none of which took ownership from the strategy layer',
        sTrans.customized === false, sTrans.customized);

      /* THE TILES ARE A RADIO, NOT A ROW OF TOGGLES.
         WAS: pressing the lit tile deselected it and kept the plan, on the
         reasoning that the strategy records the approach and the plan
         records what is being given. In practice that produced a board full
         of a strategy's agents with NO strategy lit — the same "the two
         panels disagree" failure as the photographed one, arrived at from
         the other side, and it is reachable by a mis-click. An anaesthetic
         always has an approach, so pressing the approach that is already
         chosen is a no-op: nothing changes and nothing is lost. */
      const sOff = await R(`I.clear(); I.setTechnique('iv');
        const before = I.planKeys.slice().sort();
        const beforeApplied = I.appliedPresetKey;
        I.setTechnique('iv');
        return { before, beforeApplied, after:I.planKeys.slice().sort(),
                 tech:I.technique, applied:I.appliedPresetKey,
                 customized:I.planCustomized };`);
      t('pressing the active strategy again is a no-op, not a deselect',
        sOff.tech === 'iv' && sOff.applied === sOff.beforeApplied, sOff);
      t('...and it leaves the regimen exactly as it was',
        sOff.after.join() === sOff.before.join() &&
        sOff.after.length === 3 && sOff.customized === false, sOff);

      /* The RSI parent retires a strategy-owned regimen before the variant
         chooses one, so the board never shows IV's agents under RSI. */
      const sPar = await R(`I.clear(); I.setTechnique('iv');
        const fromIV = I.planKeys.slice().sort();
        I.setTechnique('rsi');
        return { fromIV, plan:I.planKeys.slice(), tech:I.technique,
                 applied:I.appliedPresetKey, customized:I.planCustomized,
                 variantsShown:document.querySelectorAll('#induction-host .st-vb').length };`);
      t('the RSI parent retires a strategy-owned regimen and applies none',
        sPar.fromIV.length === 3 && sPar.plan.length === 0 &&
        sPar.tech === 'rsi' && sPar.applied === null &&
        sPar.customized === false && sPar.variantsShown === 2, sPar);

      /* ══ THE WORKFLOW CONTRACT, A TO N ════════════════════════════════
         The named contract for the ownership correction, asserted in one
         place and in its own order so it can be read as a list rather than
         reassembled from the blocks above. Several of these are re-proved
         here deliberately: a contract that is only true as a side effect of
         another test's setup is one nobody can check. */
      const IVR   = 'analgesia/drug.fentanyl,induction/drug.propofol,nmb/drug.rocuronium';
      const TIVAR = 'analgesia/drug.remifentanil,induction/drug.propofol';
      const CX = await R(`
        const K = () => I.planKeys.slice().sort().join();
        const card = id => document.querySelector(
          '#induction-host .tb-c[data-drug="' + id + '"]');
        const out = {};

        /* A. fresh -> TIVA */
        I.clear(); I.setTechnique('tiva');
        out.A = { keys:K(), cust:I.planCustomized, applied:I.appliedPresetKey };

        /* B. a plan customized EMPTY under one strategy, then another
              strategy pressed. This is the photographed state exactly. */
        I.clear(); I.setTechnique('iv');
        I.planKeys.slice().forEach(k => {
          const c = card(k.split('/')[1]); if (c) c.click(); });
        out.Bmid = { keys:K(), cust:I.planCustomized,
                     offer:!!document.querySelector('#induction-host .stx-apply') };
        I.setTechnique('tiva');
        out.B = { keys:K(), cust:I.planCustomized, applied:I.appliedPresetKey,
                  offer:!!document.querySelector('#induction-host .stx-apply') };

        /* C. customized IV -> TIVA */
        I.clear(); I.setTechnique('iv');
        card('drug.ketamine').click();
        out.Cmid = { keys:K(), cust:I.planCustomized };
        I.setTechnique('tiva');
        out.C = { keys:K(), cust:I.planCustomized, applied:I.appliedPresetKey };

        /* D. customized TIVA -> IV */
        I.clear(); I.setTechnique('tiva');
        card('drug.remifentanil').click();
        out.Dmid = { keys:K(), cust:I.planCustomized };
        I.setTechnique('iv');
        out.D = { keys:K(), cust:I.planCustomized, applied:I.appliedPresetKey };

        /* E. customized IV -> RSI parent */
        I.clear(); I.setTechnique('iv');
        card('drug.ketamine').click();
        I.setTechnique('rsi');
        out.E = { keys:K(), cust:I.planCustomized, applied:I.appliedPresetKey,
                  tech:I.technique, variant:!!document.querySelector('#induction-host .st-vb.on') };

        /* F. RSI parent -> Classic */
        I.setRsiVariant('classic');
        out.F = { keys:K(), cust:I.planCustomized, applied:I.appliedPresetKey };

        /* G. Classic -> Modified, over a manual edit made inside Classic */
        card('drug.fentanyl').click();
        out.Gmid = { keys:K(), cust:I.planCustomized };
        I.setRsiVariant('modified');
        out.G = { keys:K(), cust:I.planCustomized, applied:I.appliedPresetKey };

        /* H. pressing the lit tile */
        I.clear(); I.setTechnique('iv');
        const hKeys = K();
        I.setTechnique('iv');
        out.H = { before:hKeys, keys:K(), tech:I.technique,
                  applied:I.appliedPresetKey };

        /* I. Apply suggested plan, after a manual edit inside a strategy */
        I.clear(); I.setTechnique('tiva');
        card('drug.propofol').click();
        out.Imid = { keys:K(), cust:I.planCustomized,
                     offer:!!document.querySelector('#induction-host .stx-apply') };
        I.applySuggestedPlan();
        out.I = { keys:K(), cust:I.planCustomized, applied:I.appliedPresetKey,
                  offer:!!document.querySelector('#induction-host .stx-apply') };

        /* O. A PLAN BUILT BEFORE ANY STRATEGY WAS CHOSEN.
              This is the state a clinician actually starts from and it is
              the one the sequence sweep below never reached, because every
              sequence it walked pressed a strategy FIRST. With no preset
              ever applied, appliedPresetKey is null while planCustomized is
              true, and a forced retirement that derived its rows from that
              key cleared nothing and reset nothing — leaving the RSI parent
              lit over a hand-built plan still flagged as the clinician's. */
        I.clear();
        out.Ofresh = { tech:I.technique, n:I.planKeys.length,
                       cust:I.planCustomized, applied:I.appliedPresetKey };
        card('drug.propofol').click();
        card('drug.fentanyl').click();
        out.Omanual = { tech:I.technique, keys:K(), n:I.planKeys.length,
                        cust:I.planCustomized, applied:I.appliedPresetKey };
        I.setTechnique('rsi');
        out.Oparent = { tech:I.technique, keys:K(), n:I.planKeys.length,
                        cust:I.planCustomized, applied:I.appliedPresetKey,
                        variantOn:!!document.querySelector('#induction-host .st-vb.on') };
        I.setRsiVariant('classic');
        out.Ovariant = { keys:K(), applied:I.appliedPresetKey,
                         cust:I.planCustomized,
                         onCards:document.querySelectorAll(
                           '#induction-host .tb-c.on').length };

        /* P. THE BROADEST HAND-BUILT PLAN, one member of every row the
              board draws, none of it owned by any preset. A forced
              retirement must take all of it, not the rows some earlier
              preset happened to name. */
        I.clear();
        const every = [...document.querySelectorAll('#induction-host .tb-row')]
          .map(r => r.querySelector('.tb-c[data-drug]'))
          .filter(Boolean);
        every.forEach(c => c.click());
        out.Pmanual = { keys:K(), n:I.planKeys.length, rows:every.length,
                        cust:I.planCustomized, applied:I.appliedPresetKey };
        I.setTechnique('rsi');
        out.Pparent = { keys:K(), n:I.planKeys.length, tech:I.technique,
                        cust:I.planCustomized, applied:I.appliedPresetKey };

        /* N. every analgesia agent the adult board draws answers the
              induction question with a figure, not a coverage line */
        I.clear(); I.setTechnique('iv');
        const row = [...document.querySelectorAll('#induction-host .tb-row')]
          .find(r => r.querySelector('.tb-c[data-drug="drug.fentanyl"]'));
        out.N = [...row.querySelectorAll('.tb-c')].map(c => ({
          id:c.getAttribute('data-drug'),
          rule:((c.querySelector('.tb-c-r')||{}).textContent||'').trim(),
          amount:((c.querySelector('.tb-c-a')||{}).textContent||'').trim(),
          cov:((c.querySelector('.tb-c-cov')||{}).textContent||'').trim() }));
        out.Nmorphine = !!card('drug.morphine');
        I.clear();
        return out;`);

      t('A. fresh -> TIVA loads propofol and remifentanil',
        CX.A.keys === TIVAR && CX.A.cust === false && CX.A.applied === 'tiva', CX.A);
      t('B. the photographed state is reachable: a strategy with an empty plan',
        CX.Bmid.keys === '' && CX.Bmid.cust === true && CX.Bmid.offer === true, CX.Bmid);
      t('B. ...and pressing another strategy loads it in full, offer gone',
        CX.B.keys === TIVAR && CX.B.cust === false &&
        CX.B.applied === 'tiva' && CX.B.offer === false, CX.B);
      t('C. customized IV -> TIVA loads propofol and remifentanil',
        CX.Cmid.cust === true && CX.C.keys === TIVAR &&
        CX.C.keys.indexOf('ketamine') < 0 && CX.C.cust === false, CX);
      t('D. customized TIVA -> IV loads propofol, fentanyl and rocuronium',
        CX.Dmid.cust === true && CX.D.keys === IVR && CX.D.cust === false, CX);
      t('E. customized IV -> RSI parent retires the plan and applies none',
        CX.E.keys === '' && CX.E.applied === null && CX.E.tech === 'rsi' &&
        CX.E.variant === false, CX.E);
      t('F. RSI parent -> Classic loads propofol, fentanyl and rocuronium',
        CX.F.keys === IVR && CX.F.cust === false &&
        CX.F.applied === 'rsi/classic', CX.F);
      t('G. Classic -> Modified loads the complete Modified regimen',
        CX.Gmid.cust === true && CX.Gmid.keys !== IVR &&
        CX.G.keys === IVR && CX.G.cust === false &&
        CX.G.applied === 'rsi/modified', CX);
      t('H. clicking the active strategy does NOT toggle it off',
        CX.H.tech === 'iv' && CX.H.keys === CX.H.before &&
        CX.H.applied === 'iv', CX.H);
      t('I. Apply suggested plan restores the current strategy after an edit',
        CX.Imid.cust === true && CX.Imid.offer === true &&
        CX.I.keys === TIVAR && CX.I.cust === false &&
        CX.I.applied === 'tiva' && CX.I.offer === false, CX);

      /* J, K and L are the dose half of the contract. The board assertions
         above prove what the CARD shows; these prove what the MODEL will
         hand to any caller asking the induction question, so a future
         surface cannot reach the withdrawn rows by a different route. */
      const CD = await R(`
        const CCx = window.ClinicalContent;
        const adult = CCx.patientPopulation({ context:{ adult:true },
                                              age:{ value:42, unit:'years' } });
        const f = CCx.byId('drug.fentanyl');
        const ind = CCx.doseRowForContext(f, 75, adult, ['induction']);
        const rows = (f.doses || []).map(d => ({
          phase:d.phase || '(unphased)', low:d.low, high:d.high, unit:d.unit,
          pop:d.population, state:(d.evidence || {}).state || '(none)',
          authority:(d.evidence || {}).authority || '',
          section:(d.evidence || {}).section || '',
          documentId:(d.evidence || {}).documentId || '' }));
        /* The record the resolved row came from, found the way the resolver
           finds it rather than by index, so the evidence asserted below is
           the evidence behind the figure on the card. */
        const src = (f.doses || []).filter(d =>
          d.phase === ind.phase && d.population === 'adult' &&
          (d.low + '-' + d.high + ' ' + d.unit) ===
            (ind.doseNum.replace('–','-') + ' ' + ind.doseUnit.split(' ')[0]))[0] || null;
        const m = CCx.byId('drug.morphine');
        return { ind:{ rule:ind.doseRule, num:ind.doseNum, unit:ind.doseUnit,
                       use:ind.use, phase:ind.phase, amount:ind.val + ' ' + ind.unit,
                       withheld:!!ind.withheld },
                 src:src && { low:src.low, high:src.high, unit:src.unit,
                              label:src.label, evidence:src.evidence || null },
                 rows,
                 morphine:{ exists:!!m, publishable:!!m && CCx.isPublishable(m),
                            doses:(m.doses || []).map(d => d.label) },
                 catalogIds:((window.InductionCatalog || {}).rows || [])
                   .reduce((a,r) => a.concat(r.members.map(x => x.canonicalId)), []) };`);
      t('J. the adult induction question resolves 0.5-2 mcg/kg',
        CD.ind.num === '0.5–2' && /^mcg\/kg/.test(CD.ind.unit) &&
        CD.ind.phase === 'induction' && CD.ind.withheld === false, CD.ind);
      t('J. ...from a reviewed record that names its authority and document',
        !!CD.src && CD.src.low === 0.5 && CD.src.high === 2 &&
        (CD.src.evidence || {}).state === 'reviewed' &&
        /StatPearls/.test((CD.src.evidence || {}).authority || '') &&
        /NBK459275/.test((CD.src.evidence || {}).documentId || '') &&
        ((CD.src.evidence || {}).section || '') !== '', CD.src);
      t('K. the legacy 1-3 mcg/kg row still exists and never answers induction',
        CD.rows.some(r => r.phase === '(unphased)' && r.low === 1 &&
                          r.high === 3 && r.state === '(none)') &&
        CD.ind.num !== '1–3', { ind:CD.ind, rows:CD.rows });
      t('L. the 50-200 mcg row is spontaneous-respiration and stays there',
        CD.rows.some(r => r.phase === 'spontaneous-respiration' &&
                          r.low === 50 && r.high === 200) &&
        CD.ind.num !== '50–200' && /^mcg\/kg/.test(CD.ind.unit) &&
        !/[Ss]pontaneous/.test(CD.ind.use), { ind:CD.ind, rows:CD.rows });
      /* M. WRITTEN IN BOTH DIRECTIONS NOW, AND THAT IS THE POINT.
         This asserted "morphine is absent from the induction catalog" while
         it was off the board. The clinical owner has restored the approved
         four-agent cockpit, so it asserts presence instead — and the half
         that never moved is the half that matters: whichever way the board
         goes, the RECORD is untouched. Composition changed twice;
         clinical-index.js changed neither time. */
      t('M. morphine keeps its record, publishable, with its doses intact',
        CD.morphine.exists === true && CD.morphine.publishable === true &&
        CD.morphine.doses.length > 0, CD.morphine);
      t('M. ...and it is on the approved board, where the cockpit says',
        CD.catalogIds.indexOf('drug.morphine') >= 0, CD.catalogIds);
      /* O + P. THE HOLE THIS SECOND PASS CLOSED.
         A forced retirement used to read appliedPresetKey for its rows, so
         a plan built before any strategy was pressed — no preset key, but
         customized — fell through an early return that cleared nothing and
         left planCustomized true. The RSI parent lit over the clinician's
         own agents, which is the disagreement the whole pass removes. */
      t('O. a fresh case starts empty, with no strategy and no owner',
        CX.Ofresh.tech === null && CX.Ofresh.n === 0 &&
        CX.Ofresh.cust === false && CX.Ofresh.applied === null, CX.Ofresh);
      t('O. ...selecting by hand takes ownership with NO preset key at all',
        CX.Omanual.tech === null && CX.Omanual.cust === true &&
        CX.Omanual.applied === null && CX.Omanual.n === 2 &&
        CX.Omanual.keys === 'analgesia/drug.fentanyl,induction/drug.propofol',
        CX.Omanual);
      t('O. ...and the RSI parent clears it: empty, unowned, no variant',
        CX.Oparent.tech === 'rsi' && CX.Oparent.n === 0 &&
        CX.Oparent.cust === false && CX.Oparent.applied === null &&
        CX.Oparent.variantOn === false, CX.Oparent);
      t('O. ...then Classic loads propofol, fentanyl and rocuronium, 3 in use',
        CX.Ovariant.keys === IVR && CX.Ovariant.applied === 'rsi/classic' &&
        CX.Ovariant.cust === false && CX.Ovariant.onCards === 3, CX.Ovariant);
      t('P. the broadest hand-built plan touches every row the board draws',
        CX.Pmanual.n === CX.Pmanual.rows && CX.Pmanual.n >= 4 &&
        CX.Pmanual.cust === true && CX.Pmanual.applied === null, CX.Pmanual);
      t('P. ...and the RSI parent removes every agent in it',
        CX.Pparent.n === 0 && CX.Pparent.tech === 'rsi' &&
        CX.Pparent.cust === false && CX.Pparent.applied === null, CX.Pparent);

      /* N. EVERY CARD SAYS SOMETHING TRUE, which is the claim that survives
         the cockpit change. It used to read "every analgesia agent answers
         with a figure", true only while the row held three agents that all
         had a reviewed induction dose. The approved board holds four, and
         morphine's only canonical dose is postoperative — so the honest
         answer for it is a coverage line, not a figure.

         The rule is therefore: a card prints EITHER a dose for the question
         the row asks OR a plain statement that none is reviewed. What it may
         never do is both, or neither, or borrow a dose from another context.
         That last one is the real risk here and it is asserted separately
         below: the postoperative 0.05-0.1 mg/kg must not appear. */
      t('N. every analgesia card either answers, or says it cannot',
        CX.N.length === 4 &&
        CX.N.every(c => { const has = (c.rule !== '' || c.amount !== '');
          return has ? c.cov === '' : c.cov !== ''; }), CX.N);
      t('N. ...the three with a reviewed induction dose print it',
        ['drug.fentanyl','drug.remifentanil','drug.alfentanil'].every(id => {
          const c = CX.N.find(x => x.id === id);
          return c && (c.rule !== '' || c.amount !== '') && c.cov === ''; }), CX.N);
      /* WAS: morphine states its gap. It had only a POSTOPERATIVE record, so
         a coverage line was the honest answer to a peri-induction question.
         It now holds a reviewed peri-induction row — 0.1-0.15 mg/kg, the
         dose studied when given with induction — and answers from that. The
         guard that mattered is kept and sharpened: the postoperative figures
         and the word itself must still never appear on this card. */
      t('N. ...and morphine answers from its peri-induction record',
        CX.Nmorphine === true && (() => {
          const m = CX.N.find(x => x.id === 'drug.morphine');
          return !!m && /0\.1.{0,3}0\.15\s*mg\/kg/.test(m.rule) &&
                 m.amount !== '' && m.cov === ''; })(),
        CX.N.find(x => x.id === 'drug.morphine'));
      t('N. ...and never from the postoperative one',
        (() => { const m = CX.N.find(x => x.id === 'drug.morphine');
          return !!m && !/0\.05/.test(m.rule + m.amount) &&
                 !/Postoperative/i.test(m.rule + m.amount + m.cov); })(),
        CX.N.find(x => x.id === 'drug.morphine'));

      /* ══ THE TWO INVARIANTS, OVER EVERY SEQUENCE ═════════════════════
         The named cases above say what each transition does. These two say
         what NO transition may do, and they are checked against every
         ordered pair of strategy states with every kind of edit in between,
         because the photographed bug was not any single transition being
         wrong — it was a combination nobody had walked.

           1. A press that CHANGES the strategy always leaves a regimen.
              The one exception is the RSI parent, which has no regimen
              until a variant is chosen and says so on its own strip.

           2. An empty board under a lit strategy is either that RSI parent
              or one the clinician emptied by hand — and in that case the
              plan is theirs and the control to put the regimen back is on
              screen. A lit strategy over an empty board with the plan
              owned by nobody is the bug, and it is unreachable.

         THE SWEEP STARTS FROM NO STRATEGY AS WELL AS FROM EACH ONE, and it
         did not before. Every sequence it walked used to press a strategy
         first, so appliedPresetKey was never null at the moment of the
         manual edit — and the one state it therefore never reached is the
         one a clinician begins in: a fresh case, agents chosen by hand,
         then a strategy pressed. That is exactly where the forced
         retirement's early return hid. A sweep that cannot start from the
         product's own starting state is not exhaustive, whatever its
         sequence count says. */
      const INV = await R(`
        const card = id => document.querySelector(
          '#induction-host .tb-c[data-drug="' + id + '"]');
        /* null = no strategy chosen yet, the state a case opens in */
        const TECH = [null,'iv','rsi','inhalational','tiva'];
        const VAR  = [null,'classic','modified'];
        const EDITS = [
          ['none',    () => {}],
          ['add',     () => { const c = card('drug.ketamine'); if (c) c.click(); }],
          ['hand-built', () => { [...document.querySelectorAll(
                                   '#induction-host .tb-row')]
                                 .map(r => r.querySelector('.tb-c[data-drug]'))
                                 .filter(Boolean).forEach(c => c.click()); }],
          ['emptied', () => { I.planKeys.slice().forEach(k => {
                                const c = card(k.split('/')[1]); if (c) c.click(); }); }]];
        const variantOn = () => !!document.querySelector('#induction-host .st-vb.on');
        const v1 = [], v2 = [], v3 = [], v4 = []; let walked = 0, fromFresh = 0;
        TECH.forEach(a => VAR.forEach(av => {
          if (av && a !== 'rsi') return;
          TECH.forEach(z => VAR.forEach(zv => {
            if (zv && z !== 'rsi') return;
            if (z === null) return;            /* there is no "unpress" */
            EDITS.forEach(function (e){
              I.clear();
              if (a) { I.setTechnique(a); if (av) I.setRsiVariant(av); }
              const from = I.technique + '/' + variantOn();
              e[1]();
              I.setTechnique(z); if (zv) I.setRsiVariant(zv);
              const to = I.technique + '/' + variantOn();
              walked++; if (a === null) fromFresh++;
              const tag = (a || 'fresh') + (av ? '/' + av : '') +
                          ' -[' + e[0] + ']-> ' + z + (zv ? '/' + zv : '');
              const s = { tag, tech:I.technique, n:I.planKeys.length,
                          cust:I.planCustomized, applied:I.appliedPresetKey,
                          offer:!!document.querySelector('#induction-host .stx-apply') };
              const rsiParent = I.technique === 'rsi' && !variantOn();
              if (to !== from && s.n === 0 && !rsiParent) v1.push(s);
              if (s.tech && s.n === 0 && !rsiParent && !(s.cust && s.offer)) v2.push(s);
              /* INVARIANT 4, and the one the first pass was missing.
                 ENTERING the RSI parent leaves the board empty, because the
                 parent declares no regimen and the press is a request to
                 load it. The first two invariants both only examine EMPTY
                 boards, so a plan that wrongly SURVIVED into the parent
                 satisfied both — which is exactly how a hand-built plan
                 outliving a forced retirement went unnoticed.

                 It is a claim about the TRANSITION, not the state. Once at
                 the parent the clinician may select agents by hand, and
                 that is a plan they built and own; the board does not go
                 read-only because no variant is chosen. The to !== from
                 test is what separates entering the parent from standing
                 in it. */
              if (to !== from && rsiParent && s.n > 0) v4.push(s);
              /* and nothing that is not a press may move it */
              const held = I.planKeys.slice().sort().join();
              I.render(); I.render();
              if (I.planKeys.slice().sort().join() !== held)
                v3.push({ tag, held, after:I.planKeys.slice().sort().join() });
            });
          }));
        }));
        I.clear();
        return { walked, fromFresh, v1, v2, v3, v4 };`);
      t('EVERY strategy change leaves a regimen, except the RSI parent',
        INV.walked >= 160 && INV.fromFresh >= 20 && INV.v1.length === 0,
        { walked:INV.walked, fromFresh:INV.fromFresh, bad:INV.v1 });
      t('...and no lit strategy sits over a board nobody owns',
        INV.v2.length === 0, INV.v2);
      t('...and a re-render never moves the plan, from any of those states',
        INV.v3.length === 0, INV.v3);
      t('...and the RSI parent NEVER sits over a plan, whoever built it',
        INV.v4.length === 0, INV.v4);

      const sNew = await R(`I.clear(); I.setTechnique('rsi'); I.setRsiVariant('classic');
        window.newCase();
        return { plan:I.planKeys.slice(), tech:I.technique,
                 applied:I.appliedPresetKey, customized:I.planCustomized };`);
      t('New Case clears the regimen, the strategy and the plan state',
        sNew.plan.length === 0 && sNew.tech === null &&
        sNew.applied === null && sNew.customized === false, sNew);
      await refill(); await v.pg.waitForTimeout(400);

      /* ── THE SYNTHETIC PRESET ───────────────────────────────────────── */
      const SYNTH = `I.__presetsForTest({
        iv:{ rows:{ hypnosis:{ selected:['drug.propofol'],
                               alternatives:['drug.etomidate'] } } },
        rsi:{ variants:{
          classic:{ rows:{ nmb:{ selected:['drug.atracurium'],
                                 alternatives:['drug.rocuronium'] } } },
          modified:{ rows:{ hypnosis:{ selected:['drug.propofol'], alternatives:[] } } } } },
        inhalational:{ rows:{} }, tiva:{ rows:{} } });`;

      /* G + J. Applying selects exactly the preferred agent and claims the plan. */
      const g = await R(`I.clear(); ${SYNTH}
        I.setTechnique('iv');
        return { plan:I.planKeys.slice(), customized:I.planCustomized,
                 applied:I.appliedPresetKey };`);
      t('G. applying a preset leaves planCustomized false and records its key',
        g.customized === false && g.applied === 'iv', g);
      t('J. ...selecting ONLY the preferred agent, never the alternative',
        g.plan.length === 1 && g.plan[0] === 'induction/drug.propofol', g.plan);

      /* I + K. An ineligible preferred agent selects nothing, and its
         alternative is NOT substituted. Atracurium has no reviewed RSI
         record; rocuronium does, which is what makes this a real test of
         non-substitution rather than of availability. */
      const k = await R(`I.clear(); ${SYNTH}
        I.setTechnique('rsi'); I.setRsiVariant('classic');
        const r = I.__resolvePresetForTest('rsi','classic');
        return { plan:I.planKeys.slice(), select:r.select,
                 unresolved:r.unresolved, withheld:r.withheld };`);
      /* WAS: "an ineligible RSI blocker is not selected". Atracurium holds
         no reviewed rapid sequence record, and the plan used to drop it for
         that reason — which said "atracurium is not part of this technique"
         when the truth is that we hold no RSI row for it.

         It is selected now and its card reports the gap. The claim that
         mattered is untouched and is the next one: the eligible alternative
         beside it is NOT quietly put in its place. */
      t('I. an RSI blocker with no reviewed RSI record is still selected',
        k.plan.indexOf('nmb/drug.atracurium') >= 0 && k.select.length === 1, k);
      t('...and its card carries no number, only the coverage state',
        /RSI dose not reviewed/i.test((k.withheld && k.withheld[0]
          ? k.withheld[0].reason : '') || ''), k.withheld);
      t('K. ...and its eligible alternative is NOT silently substituted',
        k.plan.indexOf('nmb/drug.rocuronium') < 0 && k.plan.length === 1, k.plan);
      t('...nothing is reported unresolved, because nothing was missing',
        k.unresolved.length === 0, k.unresolved);

      /* The offer appears only when there is something to offer. */
      const offer = await R(`I.clear(); ${SYNTH}
        I.setTechnique('iv');
        const none = !!document.querySelector('#induction-host .stx-apply');
        window.drefAddToPlan('nmb','drug.rocuronium');
        const after = !!document.querySelector('#induction-host .stx-apply');
        return { none, after, customized:I.planCustomized };`);
      t('the Apply control is absent while the plan is not customized',
        offer.none === false, offer);
      t('...and offered once it is, since this preset resolves to an agent',
        offer.after === true && offer.customized === true, offer);
      const forced = await R(`
        document.querySelector('#induction-host .stx-apply').click();
        return { plan:I.planKeys.slice(), customized:I.planCustomized,
                 applied:I.appliedPresetKey };`);
      t('...and pressing it reapplies the preset and returns ownership',
        forced.customized === false && forced.applied === 'iv' &&
        forced.plan.indexOf('induction/drug.propofol') >= 0, forced);

      /* L. Variants suggest differently; they never ask a different dose. */
      const l = await R(`I.clear(); ${SYNTH}
        const ctx = [];
        I.setTechnique('rsi');
        ['classic','modified'].forEach(x => { I.setRsiVariant(x);
          const roc = document.querySelector('#induction-host .tb-c[data-drug="drug.rocuronium"]');
          ctx.push((roc.querySelector('.tb-c-r')||roc.querySelector('.tb-c-cov')||{}).textContent.trim());
          I.setRsiVariant(x); });
        return ctx;`);
      t('L. Classic and Modified ask the identical NMB dose question',
        l[0] === l[1] && /1\.2|0\.6/.test(l[0] || ''), l);

      /* ── TWO ROWS, ONE ROLE: THE ISOLATION THAT KEYING BY ROW BUYS ─────
         premedication and hypnosis are different catalog ROWS that share the
         role 'induction', so both land in the same picked.induction[] array.
         A preset that manages one of them must replace only that row's
         members and leave the other row's selection exactly where it is.

         This is the failure the row-keyed schema exists to prevent: a preset
         keyed by role would have emptied the whole induction bucket and
         taken the clinician's premedication with it. Nothing below touches
         picked{} directly; every selection and every application goes
         through the shipped toggle / applyPreset path.

         THE VEHICLE CHANGED TWICE, AND THE CLAIM DID NOT. Worth writing
         down, because it is the reason this block does not simply assert
         "clearing one row leaves the other alone" any more.

         These probes first drove the row-scoped clear through "Apply
         suggested plan", then through retiring a preset at the RSI parent.
         Both of those force now — an explicit press loads the strategy's
         whole regimen, and a forced retirement empties the whole board —
         so NEITHER can observe a partial clear. The unforced branches of
         applyPreset and retireAppliedPresetPlan still hold the row-scoped
         logic, and both currently have no caller.

         So the claim is asserted where it is still live: not in what a
         clear leaves behind, but in the fact that two ROWS sharing one
         ROLE are addressed independently at all. premedication and
         hypnosis both write into picked.induction[]; a preset must be able
         to select into both at once, the board must show both, and a
         single manual toggle must remove one member without disturbing the
         other. A role-keyed schema fails every one of those. */
      const iso = await R(`
        I.__presetsForTest({
          iv:{ rows:{ premedication:{ selected:['drug.atropine'], alternatives:[] },
                      hypnosis:{ selected:['drug.etomidate'], alternatives:[] } } },
          rsi:{ variants:{ classic:{ rows:{} }, modified:{ rows:{} } } },
          inhalational:{ rows:{} }, tiva:{ rows:{} } });
        I.clear(); I.setTechnique('iv');
        const card = id => document.querySelector(
          '#induction-host .tb-c[data-drug="' + id + '"]');
        const both = I.planKeys.slice().sort();
        const lit = [...document.querySelectorAll('#induction-host .tb-c.on')]
          .map(c => c.getAttribute('data-drug')).sort();
        /* Manual, through the board's own control: remove ONE member of the
           shared bucket and prove the other is untouched. */
        card('drug.etomidate').click();
        const afterOne = I.planKeys.slice().sort();
        /* And add a third into the same bucket, from the third row. */
        card('drug.midazolam').click();
        const afterAdd = I.planKeys.slice().sort();
        return { both, lit, afterOne, afterAdd };`);
      t('two rows sharing one role both hold a selection at the same time',
        iso.both.length === 2 &&
        iso.both.indexOf('induction/drug.atropine') >= 0 &&
        iso.both.indexOf('induction/drug.etomidate') >= 0, iso.both);
      t('...and the board lights both, which a role-keyed bucket could not',
        iso.lit.join() === 'drug.atropine,drug.etomidate', iso.lit);
      t('...removing one member of the bucket leaves the other standing',
        iso.afterOne.join() === 'induction/drug.atropine', iso.afterOne);
      t('...and a third row writes into the same bucket without collision',
        iso.afterAdd.length === 2 &&
        iso.afterAdd.indexOf('induction/drug.atropine') >= 0 &&
        iso.afterAdd.indexOf('induction/drug.midazolam') >= 0, iso.afterAdd);

      /* The row-scoped branches are unreachable from the UI, so they are
         proved at the function instead — otherwise the logic that makes a
         preset "manage" a row rots silently until something calls it. */
      const iso2 = await R(`
        I.__presetsForTest({
          iv:{ rows:{ hypnosis:{ selected:['drug.etomidate'], alternatives:[] } } },
          rsi:{ variants:{ classic:{ rows:{} }, modified:{ rows:{} } } },
          inhalational:{ rows:{} }, tiva:{ rows:{} } });
        I.clear(); I.setTechnique('iv');
        const r = I.__resolvePresetForTest('iv', null);
        return { rows:r.rows, key:r.key,
                 select:(r.select || []).map(s => s.roleKey + '/' + s.id) };`);
      t('a preset resolves the ROWS it manages, not the roles they share',
        iso2.rows.join() === 'hypnosis' && iso2.key === 'iv', iso2);
      t('...while its selections land in the shared role bucket',
        iso2.select.join() === 'induction/drug.etomidate', iso2.select);

      /* AND THE OTHER HALF: A FORCED APPLY REPLACES THE WHOLE BOARD.
         Not the union of the incoming and outgoing presets' rows — every
         row. A clinician who hand-picked a volatile and then pressed an
         intravenous strategy would otherwise carry that volatile into a
         board that does not even draw the row it sits in: selected, and
         invisible. */
      const iso3 = await R(`
        I.__presetsForTest({
          iv:{ rows:{ hypnosis:{ selected:['drug.etomidate'], alternatives:[] } } },
          rsi:{ variants:{ classic:{ rows:{} }, modified:{ rows:{} } } },
          inhalational:{ rows:{} }, tiva:{ rows:{} } });
        I.clear();
        window.drefAddToPlan('analgesia','drug.fentanyl');
        window.drefAddToPlan('nmb','drug.rocuronium');
        window.drefAddToPlan('volatile','drug.sevoflurane');
        const before = I.planKeys.slice().sort();
        I.setTechnique('iv');
        return { before, after:I.planKeys.slice().sort(),
                 customized:I.planCustomized, applied:I.appliedPresetKey };`);
      t('an explicit strategy press clears rows the preset never mentions too',
        iso3.before.length === 3 &&
        iso3.after.join() === 'induction/drug.etomidate', iso3);
      t('...including a volatile the incoming board does not draw',
        iso3.after.indexOf('volatile/drug.sevoflurane') < 0 &&
        iso3.customized === false && iso3.applied === 'iv', iso3);

      /* Restore the shipped presets so nothing downstream sees the synthetic
         one, and leave the workspace as it was found. */
      await R(`I.__presetsForTest(${JSON.stringify(shipped)}); I.clear(); return 1;`);
      const restored = await R(`return { presets:JSON.stringify(I.__presetsForTest()),
                                         plan:I.planKeys.slice() };`);
      /* WAS: asserted the restored presets contained no drug id, which was
         only ever a proxy for "these are the shipped ones". It is compared
         against the snapshot taken before the synthetic presets now, which
         is the thing it was trying to say and survives the presets being
         populated. */
      t('the shipped presets are restored after the synthetic ones',
        restored.presets === JSON.stringify(shipped) && restored.plan.length === 0,
        restored.plan);
      t('no runtime errors through the preset engine', v.errs.length === 0, v.errs.slice(0,2));
      await v.ctx.close();
    }
  } finally {
    await b.close();
  }

  console.log('\n  ' + pass + ' passed, ' + fail + ' failed\n');
  process.exit(fail ? 1 : 0);
})();
