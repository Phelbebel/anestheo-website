#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════════
   deploy-filter.test.js — does the deployment package actually filter?

   WHY THIS EXISTS. tools/build-deploy-package.js reports "0 of 45 records
   carried". With an empty approval ledger that is also what a build which
   filtered NOTHING CORRECTLY but simply emitted an empty array would report,
   and what a build with a typo in the predicate would report. Zero out of
   zero proves nothing. The filter is only demonstrated by a case where some
   records must pass and others must not.

   So this suite injects SYNTHETIC decisions — approvals and publications for
   records chosen here, nothing else — runs the real build, and reads the
   catalogue the build actually produced. It asserts that the approved and
   published records are present, that every other record is absent, and that
   approved-but-NOT-published does not ship, because publication is a
   separate act from approval and the distinction is the whole gate.

   NOTHING IS APPROVED BY THIS FILE. The decisions live in a temporary copy of
   the tree under the scratch directory, are deleted when the run ends, and
   never touch pediatric-approvals.js in the repository. The ledger in the
   repository still holds zero decisions after this suite passes.

       node tools/deploy-filter.test.js
   ═══════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs   = require('fs');
const path = require('path');
const os   = require('os');
const { execFileSync } = require('child_process');
const vm   = require('vm');

const ROOT = path.resolve(__dirname, '..');
let pass = 0, fail = 0;
const fmt = d => d === undefined ? '' : (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 150);
const t = (n, ok, d) => { if (ok) { pass++; console.log('  ok   ' + n.padEnd(62) + ' ' + fmt(d)); }
                          else    { fail++; console.log('  FAIL ' + n.padEnd(62) + ' ' + fmt(d)); } };

/* ── a throwaway copy of the tree, so the repository is never written ──── */
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'deployfilter-'));
function copyInto(dst){
  for (const n of fs.readdirSync(ROOT)){
    if (n === '.git' || n === 'node_modules' || n === 'dist' || n === 'docs') continue;
    const a = path.join(ROOT, n), b = path.join(dst, n);
    const st = fs.lstatSync(a);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()){ fs.mkdirSync(b, { recursive:true }); copyTree(a, b); }
    else fs.copyFileSync(a, b);
  }
}
function copyTree(a, b){
  for (const n of fs.readdirSync(a)){
    const x = path.join(a, n), y = path.join(b, n);
    const st = fs.lstatSync(x);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()){ fs.mkdirSync(y, { recursive:true }); copyTree(x, y); }
    else fs.copyFileSync(x, y);
  }
}
copyInto(WORK);

/* ── read the real catalogue so the synthetic decisions name real ids and
      carry real fingerprints; a decision whose fingerprint does not match
      the record is refused by the ledger, which is the point of it ─────── */
function loadStore(dir, withCatalog){
  const g = { console: { log(){}, warn(){}, error(){} } }; g.window = g;
  vm.createContext(g);
  const files = ['pediatric-engine.js', 'pediatric-records.js'];
  if (withCatalog) files.push('pediatric-catalog.js', 'pediatric-tci.js');
  files.push('pediatric-approvals.js');
  for (const f of files){
    const p = path.join(dir, f);
    if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), g, { filename:f });
  }
  return g;
}

const real = loadStore(ROOT, true).PediatricRecords;
const ids  = real.RECORDS.map(r => r.id);

/* Three records that must SHIP, one that must NOT despite being approved,
   and everything else must be absent. Chosen from different drugs and
   different age bands so a filter that keyed on one field would be caught. */
const PUBLISH = ['midazolam.sedation.iv.6mo-5y',
                 'propofol.induction.over-3y',
                 'suxamethonium.intubation.iv.child'];
const APPROVE_ONLY = 'midazolam.sedation.iv.12-16y';

for (const id of PUBLISH.concat([APPROVE_ONLY]))
  if (ids.indexOf(id) < 0) { console.error('FATAL: no such record: ' + id); process.exit(1); }

const byId = {}; real.RECORDS.forEach(r => { byId[r.id] = r; });
const TODAY = new Date().toISOString().slice(0, 10);
function decisions(){
  const out = [];
  for (const id of PUBLISH){
    out.push({ id, decision:'approve', by:'SYNTHETIC TEST, NOT A CLINICIAN',
               date:TODAY, fingerprint:real.fingerprint(byId[id]),
               note:'injected by tools/deploy-filter.test.js' });
    out.push({ id, decision:'publish', by:'SYNTHETIC TEST, NOT A CLINICIAN',
               date:TODAY, fingerprint:real.fingerprint(byId[id]) });
  }
  out.push({ id:APPROVE_ONLY, decision:'approve', by:'SYNTHETIC TEST, NOT A CLINICIAN',
             date:TODAY, fingerprint:real.fingerprint(byId[APPROVE_ONLY]),
             note:'approved but deliberately NOT published' });
  return out;
}

function writeLedger(list){
  const p = path.join(WORK, 'pediatric-approvals.js');
  const src = fs.readFileSync(p, 'utf8');
  const marker = 'var DECISIONS = [';
  const i = src.indexOf(marker);
  if (i < 0) { console.error('FATAL: cannot find DECISIONS in pediatric-approvals.js'); process.exit(1); }
  const j = src.indexOf('];', i);
  fs.writeFileSync(p, src.slice(0, i + marker.length) + '\n' +
    list.map(d => '  ' + JSON.stringify(d) + ',').join('\n') + '\n' + src.slice(j), 'utf8');
}

function build(){
  return execFileSync(process.execPath,
    [path.join(WORK, 'tools', 'build-deploy-package.js')],
    { cwd: WORK, encoding: 'utf8' });
}
function packaged(){
  const g = { console: { log(){}, warn(){}, error(){} } }; g.window = g;
  vm.createContext(g);
  for (const f of ['pediatric-engine.js', 'pediatric-records.js', 'pediatric-approvals.js'])
    vm.runInContext(fs.readFileSync(path.join(WORK, f), 'utf8'), g, { filename:f });
  for (const f of ['pediatric-catalog.js', 'pediatric-tci.js']){
    const p = path.join(WORK, 'dist', f);
    if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, 'utf8'), g, { filename:'dist/' + f });
  }
  return g.PediatricRecords;
}

console.log('\n=== DEPLOY FILTER ========================================');
console.log('working copy: ' + WORK);
console.log('repository catalogue: ' + ids.length + ' records\n');

/* ── 1 · the empty ledger, which is the state the repository is in ────── */
console.log('── 1 · nothing approved ─────────────────────────────────');
{
  build();
  const R = packaged();
  t('the packaged catalogue is empty', R.RECORDS.length === 0, { n: R.RECORDS.length });
  t('the packaged TCI set is empty', (R.TCI_RECORDS || []).length === 0,
    { n: (R.TCI_RECORDS || []).length });
  const src = fs.readFileSync(path.join(WORK, 'dist', 'pediatric-catalog.js'), 'utf8');
  t('...and no dose figure survives in the file', !/\d\s*(mg|mcg|micrograms)\/kg/.test(src),
    { bytes: src.length });
  t('...and no label excerpt survives', !/Summary of Product|DailyMed/.test(src));
  t('...and no gap text survives', !/whatTheSourcesSay|whatIsMissing/.test(src));

  /* THE WHOLE PACKAGE, not only the catalogue file. */
  const files = [];
  (function walk(d){ for (const n of fs.readdirSync(d)){ const a = path.join(d, n);
    fs.statSync(a).isDirectory() ? walk(a) : files.push(a); } })(path.join(WORK, 'dist'));
  const rel = files.map(f => path.relative(path.join(WORK, 'dist'), f));
  const priv = rel.filter(f => /^(docs|tools|deploy|supabase|v1-source|tests)\//.test(f) ||
    /\.(md|sql|ts)$|\.test\.js$|^home-.*\.png$/i.test(f));
  t('no private document, schema, server source or test is in the package', priv.length === 0, priv.slice(0, 5));
  const strings = new Set();
  (function pick(o){ if (typeof o === 'string'){ if (o.length >= 45 && !/^https?:/.test(o)) strings.add(o); }
    else if (o && typeof o === 'object') Object.values(o).forEach(pick); })
    ([real.RECORDS, real.TCI_RECORDS, real.GAPS, real.TCI_GAPS]);
  const hits = [];
  files.filter(f => !/\.(png|jpe?g)$/.test(f)).forEach(f => { const x = fs.readFileSync(f, 'utf8');
    strings.forEach(s => { if (x.includes(s) || x.includes(JSON.stringify(s).slice(1, -1))) hits.push(path.basename(f) + ': ' + s.slice(0, 60)); }); });
  t('no text from any of the ' + ids.length + ' unpublished records is in any packaged file',
    strings.size > 400 && hits.length === 0, { searched:strings.size, hits:hits.slice(0, 3) });

  /* Every local file a packaged page asks for is still there. */
  const missing = new Set();
  files.filter(f => /\.html$/.test(f)).forEach(f => {
    const x = fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/<script(?![^>]*\bsrc=)[\s\S]*?<\/script>/g, '');
    for (const m of x.matchAll(/<(?:script|link|img|a)\b[^>]*?\b(?:src|href)="\/([^"?#\s]+\.(?:js|css|html|png|jpe?g|svg|webp))/g))
      if (!fs.existsSync(path.join(WORK, 'dist', m[1])) && fs.existsSync(path.join(ROOT, m[1]))) missing.add(m[1]); });
  t('no page asks for a file the package leaves out', missing.size === 0, [...missing]);
}

/* ── 2 · three published, one approved-only, the rest untouched ───────── */
console.log('\n── 2 · three published, one approved but not published ──');
{
  writeLedger(decisions());
  const out = build();
  const R = packaged();
  const got = R.RECORDS.map(r => r.id).sort();

  t('the build reports the right count',
    /catalogue:\s+3 of \d+ records carried/.test(out),
    (out.match(/catalogue:.*/) || [''])[0]);
  t('exactly the three published records ship',
    JSON.stringify(got) === JSON.stringify(PUBLISH.slice().sort()), got);
  t('APPROVED BUT NOT PUBLISHED does not ship', got.indexOf(APPROVE_ONLY) < 0,
    { lookingFor: APPROVE_ONLY });
  t('every other record is absent',
    ids.filter(i => PUBLISH.indexOf(i) < 0).every(i => got.indexOf(i) < 0),
    { absent: ids.length - got.length });

  /* The records that DO ship must arrive whole, not hollowed out. */
  const mid = R.RECORDS.filter(r => r.id === 'midazolam.sedation.iv.6mo-5y')[0];
  t('a shipped record keeps its dose', !!mid && !!mid.dose && mid.dose.min === 0.05,
    mid && mid.dose);
  t('a shipped record keeps its eligibility', !!mid && !!mid.eligibility, mid && mid.eligibility);
  t('a shipped record keeps its warnings',
    !!mid && Array.isArray(mid.warnings) && mid.warnings.length > 0,
    { n: mid && mid.warnings && mid.warnings.length });
  t('a shipped record is actionable in the packaged build',
    !!mid && R.isActionable(mid) === true);

  const src = fs.readFileSync(path.join(WORK, 'dist', 'pediatric-catalog.js'), 'utf8');
  t('an unpublished drug leaves no trace in the file text',
    !/etomidate|mivacurium|dexmedetomidine/i.test(src));
  t('...while a published one is present', /midazolam/i.test(src));
  const led = fs.readFileSync(path.join(WORK, 'dist', 'pediatric-approvals.js'), 'utf8');
  t('the packaged ledger names only published records and carries no note',
    PUBLISH.every(i => led.includes(i)) && !led.includes(APPROVE_ONLY) && !/"note"/.test(led) && !/injected by/.test(src));
}

/* ── 3 · a tampered fingerprint must not let a record through ─────────── */
console.log('\n── 3 · an approval that no longer matches its record ────');
{
  const bad = decisions().map(d =>
    d.id === 'propofol.induction.over-3y'
      ? Object.assign({}, d, { fingerprint: 'deadbeef' + '0'.repeat(56) })
      : d);
  writeLedger(bad);
  build();
  const got = packaged().RECORDS.map(r => r.id);
  t('a record whose approval fingerprint is wrong does NOT ship',
    got.indexOf('propofol.induction.over-3y') < 0, got);
  t('...and the records with valid approvals still do',
    got.indexOf('midazolam.sedation.iv.6mo-5y') >= 0 &&
    got.indexOf('suxamethonium.intubation.iv.child') >= 0, got);
}

/* ── 4 · the build refuses a package it cannot vouch for ──────────────── */
console.log('\n── 4 · the self-check refuses a leak ────────────────────');
{
  const bp = path.join(WORK, 'tools', 'build-deploy-package.js');
  const good = fs.readFileSync(bp, 'utf8');
  const broken = good.replace(
    'const keep = (R.RECORDS || []).filter(r => R.isActionable && R.isActionable(r) === true);',
    'const keep = (R.RECORDS || []);');
  t('the sabotage patch applied (otherwise this case proves nothing)',
    broken !== good);
  fs.writeFileSync(bp, broken, 'utf8');
  let refused = false, said = '';
  try { build(); }
  catch (e){ refused = true; said = String((e.stdout || '') + (e.stderr || '')).slice(-400); }
  t('a build that stops filtering is REFUSED, not shipped', refused === true,
    said.split('\n').filter(l => /REFUSED|unapproved/.test(l))[0] || said.slice(0, 120));
  fs.writeFileSync(bp, good, 'utf8');
}

/* ── 5 · the repository itself is untouched ───────────────────────────── */
console.log('\n── 5 · the real ledger never moved ──────────────────────');
{
  const live = loadStore(ROOT, true);
  const R = live.PediatricRecords;
  const approved = R.RECORDS.filter(r => r.approval);
  const actionable = R.RECORDS.filter(r => R.isActionable(r) === true);
  t('the repository ledger still holds zero decisions',
    approved.length === 0, { approved: approved.length });
  t('no record in the repository is actionable',
    actionable.length === 0, { actionable: actionable.length });
  t('pediatric-approvals.js on disk is unchanged',
    !/SYNTHETIC TEST/.test(fs.readFileSync(path.join(ROOT, 'pediatric-approvals.js'), 'utf8')));
}

fs.rmSync(WORK, { recursive:true, force:true });
console.log('\n  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
