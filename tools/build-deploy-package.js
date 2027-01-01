#!/usr/bin/env node
/* build-deploy-package.js
 *
 * Produces the tree that should be uploaded to public_html, and NOTHING else.
 *
 *     node tools/build-deploy-package.js            build into dist/
 *     node tools/build-deploy-package.js --check    list what would be excluded
 *     node tools/build-deploy-package.js --manifest print the included file list
 *
 * WHY THIS EXISTS. On 2026-12-26 the live site was probed path by path and it
 * serves the repository tree in full. Every one of these returned 200 to an
 * anonymous request:
 *
 *     /tools/live-tools-shell.test.js      a test suite
 *     /tools/stamp-assets.js               a build script
 *     /deploy/SMOKE_TEST.md                internal release notes
 *     /deploy/htaccess-root-cutover        a server config file, as plain text
 *     /WORKFLOW_REFERENCE.md               internal documentation
 *     /docs/PERMISSIONS_AUDIT_2026_08.md   a permissions audit
 *     /docs/CHECK_OUR_WORK_SPEC.md         an internal specification
 *
 * Nothing is being withheld from the public by accident of configuration;
 * nothing is being withheld at all. The only paths that 404 are the ones that
 * do not exist in the repository. After the pediatric branch merges, that set
 * would include docs/pediatric-review.html — a worksheet that RENDERS 54 draft
 * clinical records — and docs/pediatric-screenshots/, which shows draft doses
 * on the workstation.
 *
 * docs/.htaccess covers /docs/ if and only if the host honours nested
 * .htaccess. This script does not rely on that: it simply does not copy the
 * files. A file that is not on the server cannot be served by a
 * misconfiguration.
 *
 * WHAT IS EXCLUDED, AND WHY EACH ONE
 *   docs/            clinical review worksheets, draft dosing records in
 *                    readable form, permission audits, architecture notes
 *   tools/           test suites and build scripts; several read and print
 *                    the clinical catalogue
 *   deploy/          release procedure, and htaccess-root-cutover, which
 *                    discloses the server's rewrite and denial rules
 *   .git/ .github/   version control and any CI configuration
 *   node_modules/    never part of a static deploy
 *   dist/            this script's own output
 *   *.test.js        a test anywhere in the tree
 *   dot-files        .gitignore, .env and anything else beginning with a dot,
 *                    EXCEPT .htaccess, which has to be served to be read by
 *                    the server
 *   *.md, *.sql      planning notes, and the database schema and policies
 *   supabase/        server-function source
 *   v1-source/       archived originals
 *   VERSION          kept: the smoke test reads it to confirm what is live
 *
 * deploy/videos-v1/ IS copied, to videos-v1/, because the live site serves
 * /videos.html from it through an internal rewrite. Excluding it would take
 * the videos page down. That is the one directory under deploy/ that is part
 * of the application rather than part of the release procedure.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT  = path.join(ROOT, 'dist');

/* supabase/ is server-function source, deployed through Supabase and not from
   the web root. v1-source/ is the archive; the site serves videos-v1/. */
const EXCLUDE_DIRS = ['docs', 'tools', 'deploy', '.git', '.github', 'node_modules', 'dist', 'tests',
                      'supabase', 'v1-source'];
/* Unreferenced design screenshots of a clinical workspace. */
const EXCLUDE_FILES = ['home-journey.png', 'home-oplist.png'];
const KEEP_DOTFILES = ['.htaccess'];

/* deploy/videos-v1 -> videos-v1 : served by the rewrite in the root .htaccess. */
const REMAP = { 'deploy/videos-v1': 'videos-v1' };

/* True when `rel` is a directory we must still walk INTO because something
   under it is remapped — "deploy" itself is excluded, but deploy/videos-v1 is
   part of the application. Without this the walk skipped the parent and never
   reached the child. */
function mustDescend(rel){
  for (const k in REMAP) if (k === rel || k.indexOf(rel + '/') === 0) return true;
  return false;
}

function excluded(rel){
  const parts = rel.split('/');
  const top = parts[0];
  for (const k in REMAP) if (rel === k || rel.indexOf(k + '/') === 0) return false;
  if (EXCLUDE_DIRS.indexOf(top) >= 0) return true;
  const base = parts[parts.length - 1];
  if (base.indexOf('.') === 0 && KEEP_DOTFILES.indexOf(base) < 0) return true;
  if (/\.test\.js$/.test(base)) return true;
  /* Markdown anywhere. The repository root carries ARCHITECTURE.md,
     MIGRATION_PLAN.md, PHASE_0_VERIFICATION.md, PHASE_1_PLAN.md,
     PROJECT_CONTEXT.md, ROOT_CUTOVER.md, TODO.md and WORKFLOW_REFERENCE.md,
     every one of which is internal planning material and every one of which
     is being served from anestheo.com today. No page on the site links to or
     fetches a .md file, so excluding the extension outright costs nothing and
     closes the whole class rather than the files that happen to exist now. */
  if (/\.md$/i.test(base)) return true;
  /* The database schema, its policies and its diagnostics. No page loads one. */
  if (/\.sql$/i.test(base)) return true;
  if (EXCLUDE_FILES.indexOf(rel) >= 0) return true;
  return false;
}

function walk(dir, rel, out){
  for (const name of fs.readdirSync(dir)){
    const abs = path.join(dir, name);
    const r = rel ? rel + '/' + name : name;
    const st = fs.lstatSync(abs);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()){
      if (excluded(r) && !mustDescend(r)) { out.skipped.push(r + '/'); continue; }
      walk(abs, r, out);
    } else if (st.isFile()){
      if (excluded(r)) { out.skipped.push(r); continue; }
      out.files.push(r);
    }
  }
  return out;
}

function served(rel){
  for (const k in REMAP) if (rel.indexOf(k + '/') === 0) return REMAP[k] + rel.slice(k.length);
  return rel;
}

const mode = process.argv[2] || '--build';
const res = walk(ROOT, '', { files: [], skipped: [] });
res.files.sort(); res.skipped.sort();

if (mode === '--check'){
  console.log('EXCLUDED FROM THE DEPLOY PACKAGE (' + res.skipped.length + ' paths)\n');
  res.skipped.forEach(p => console.log('  - ' + p));
  console.log('\nINCLUDED: ' + res.files.length + ' files');
  process.exit(0);
}
if (mode === '--manifest'){ res.files.forEach(f => console.log(served(f))); process.exit(0); }

fs.rmSync(OUT, { recursive: true, force: true });
let bytes = 0;
for (const f of res.files){
  const dst = path.join(OUT, served(f));
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(path.join(ROOT, f), dst);
  bytes += fs.statSync(dst).size;
}
/* ── THE DRAFT RECORDS THEMSELVES ──────────────────────────────
   Excluding docs/ and the screenshots was NOT enough, and saying the package
   excluded unpublished clinical data while pediatric-catalog.js sat in it at
   141 KB would have been false. That file IS the draft dataset: 44 records
   with doses, age bands, excerpts and source URLs. Copying it verbatim
   publishes every unapproved figure to anyone who opens the file directly,
   whatever the runtime gate does on the page.

   The runtime gate is still right and still there. isActionable() is false for
   an unpublished record, so nothing reaches a clinical surface. But a gate
   decides what the APPLICATION shows; it does not decide what the SERVER
   hands out. Those are different questions and the brief asked the second.

   So the catalogue is not copied. It is regenerated from the real one with
   the approval ledger applied, carrying only records the clinical owner has
   approved AND published. The same goes for the TCI model file. With zero
   approvals the arrays are empty, the pediatric cards fall through to the
   legacy "Pediatric dose not reviewed" line, and the deployed site behaves
   exactly as production does today - which is the correct behaviour for an
   unapproved dataset, not a regression.

   Gap entries are dropped too. A gap is review material: it quotes label
   text and names what the reviewer must supply. */
function publishedOnly(){
  const vm = require('vm');
  const g = { console: { log(){}, warn(){}, error(){} } };
  g.window = g;
  vm.createContext(g);
  for (const f of ['pediatric-engine.js', 'pediatric-records.js',
                   'pediatric-catalog.js', 'pediatric-tci.js',
                   'pediatric-approvals.js']){
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), g, { filename: f });
  }
  const R = g.PediatricRecords;
  const keep = (R.RECORDS || []).filter(r => R.isActionable && R.isActionable(r) === true);
  /* The TCI records are not a separate global: pediatric-tci.js publishes
     them onto the same store as R.TCI_RECORDS, so they share one lifecycle
     and one ledger with the drug records. They are filtered by the same
     isActionable() and not by a second rule of their own. */
  const models = R.TCI_RECORDS || [];
  const keptTci = models.filter(m => R.isActionable && R.isActionable(m) === true);
  /* The ledger is public once it ships. A rejection, a correction or an
     approval that was not published names an unpublished record and may quote
     the owner's reasoning, so only decisions on carried records go, without
     their notes. */
  const ids = {}; keep.concat(keptTci).forEach(r => { ids[r.id] = 1; if (r.approval) delete r.approval.note; });
  const ledger = ((g.PediatricApprovals || {}).DECISIONS || []).filter(d => ids[d.id])
    .map(d => { const o = Object.assign({}, d); delete o.note; return o; });
  return { records: keep, tci: keptTci, ledger: ledger,
           total: (R.RECORDS || []).length, tciTotal: models.length };
}

const gate = publishedOnly();
const banner = '/* GENERATED BY tools/build-deploy-package.js - DO NOT EDIT.\n' +
  '   The repository catalogue holds ' + gate.total + ' records. This deploy build\n' +
  '   carries the ' + gate.records.length + ' that the clinical owner has approved AND\n' +
  '   published. The rest are not merely inert here; they are absent. Approve\n' +
  '   records in pediatric-approvals.js and rebuild to publish them. */\n';

fs.writeFileSync(path.join(OUT, 'pediatric-catalog.js'),
  banner +
  '(function (global) {\n\'use strict\';\n' +
  'var R = global.PediatricRecords;\n' +
  'if (!R) throw new Error("pediatric-catalog: the record store is not loaded");\n' +
  'Array.prototype.push.apply(R.RECORDS, ' + JSON.stringify(gate.records, null, 1) + ');\n' +
  'R.GAPS = [];\n' +
  '})(typeof window !== \'undefined\' ? window : this);\n', 'utf8');

fs.writeFileSync(path.join(OUT, 'pediatric-approvals.js'),
  banner +
  '(function (global) {\n\'use strict\';\n' +
  'var DECISIONS = ' + JSON.stringify(gate.ledger, null, 1) + ';\n' +
  'global.PediatricApprovals = { DECISIONS:DECISIONS };\n' +
  'if (global.PediatricRecords && global.PediatricRecords.applyDecisions)\n' +
  '  global.PediatricApprovals.report = global.PediatricRecords.applyDecisions(DECISIONS);\n' +
  '})(typeof window !== \'undefined\' ? window : this);\n', 'utf8');

if (fs.existsSync(path.join(OUT, 'pediatric-tci.js'))){
  fs.writeFileSync(path.join(OUT, 'pediatric-tci.js'),
    banner +
    '(function (global) {\n\'use strict\';\n' +
    'var R = global.PediatricRecords;\n' +
    'if (!R) throw new Error("pediatric-tci: the record store is not loaded");\n' +
    'R.TCI_RECORDS = ' + JSON.stringify(gate.tci, null, 1) + ';\n' +
    'R.TCI_GAPS = [];\n' +
    'R.TCI_LABELS = {};\n' +
    '})(typeof window !== \'undefined\' ? window : this);\n', 'utf8');
}

bytes = 0;
(function size(d){ for (const n of fs.readdirSync(d)){ const a = path.join(d, n);
  if (fs.statSync(a).isDirectory()) size(a); else bytes += fs.statSync(a).size; } })(OUT);

console.log('dist/ built: ' + res.files.length + ' files, ' +
            (bytes / 1048576).toFixed(2) + ' MB');
console.log('excluded:    ' + res.skipped.length + ' paths (run --check to list them)');
console.log('catalogue:   ' + gate.records.length + ' of ' + gate.total +
            ' records carried (' + gate.tci.length + ' of ' + gate.tciTotal +
            ' TCI models); the rest are ABSENT, not merely inert');

/* A package that still contains a clinical draft is a failed package, so the
   script checks its own output rather than trusting the filter above. */
const bad = [];
(function scan(d, rel){
  if (!fs.existsSync(d)) return;
  for (const n of fs.readdirSync(d)){
    const a = path.join(d, n), r = rel ? rel + '/' + n : n;
    if (fs.statSync(a).isDirectory()) scan(a, r);
    else if (/^docs\//.test(r) || /\.test\.js$/.test(r) ||
             /pediatric-review\.html$/.test(r) || /^tools\//.test(r) ||
             /pediatric-screenshots/.test(r) ||
             /\.(md|sql|ts)$/i.test(r)) bad.push(r);
  }
})(OUT, '');

/* And the dataset itself. The filter above can only remove whole FILES; this
   loads the catalogue the package actually carries and tests every record in
   it against the ledger. If an unapproved record is in there, the package is
   refused, whichever file smuggled it in. A build that merely claims to be
   clean is not a control. */
{
  const vm = require('vm');
  const g2 = { console: { log(){}, warn(){}, error(){} } }; g2.window = g2;
  vm.createContext(g2);
  try {
    for (const f of ['pediatric-engine.js', 'pediatric-records.js',
                     'pediatric-approvals.js']){
      vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), g2, { filename: f });
    }
    for (const f of ['pediatric-catalog.js', 'pediatric-tci.js']){
      const a = path.join(OUT, f);
      if (fs.existsSync(a)) vm.runInContext(fs.readFileSync(a, 'utf8'), g2, { filename: 'dist/' + f });
    }
    const R2 = g2.PediatricRecords;
    const all = (R2.RECORDS || []).concat(R2.TCI_RECORDS || []);
    const leaked = all.filter(r => R2.isActionable(r) !== true);
    if (leaked.length){
      console.error('\nREFUSED: the packaged dataset carries ' + leaked.length +
                    ' unapproved record(s):');
      leaked.slice(0, 10).forEach(r => console.error('  ' + r.id));
      process.exit(1);
    }
    console.log('dataset:     ' + all.length + ' records in the packaged dataset, ' +
                'every one approved and published');
  } catch (e){
    console.error('\nREFUSED: could not verify the packaged dataset: ' + e.message);
    process.exit(1);
  }
}

if (bad.length){
  console.error('\nREFUSED: the package contains files that must not be deployed:');
  bad.forEach(b => console.error('  ' + b));
  process.exit(1);
}
console.log('verified:    no docs/, no tools/, no test file, no review worksheet, ' +
            'no screenshots, no SQL, no Markdown, no server source');
