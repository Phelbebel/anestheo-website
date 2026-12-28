#!/usr/bin/env node
/* pediatric-citations.js
 *
 * Reads the headers of every file in docs/sources and prints the LABELS table
 * that pediatric-catalog.js embeds. Run it after pediatric-source-fetch.js,
 * paste the output over the existing table, and run
 * tools/pediatric-catalog.test.js, which fails if the two disagree.
 *
 * WHY THIS EXISTS. The first draft of the catalogue had its set IDs typed in
 * by hand and several were placeholder values that looked like real
 * identifiers. A citation a reviewer cannot follow is worse than no citation,
 * because it carries the appearance of verification. The only identifiers
 * that may appear in the catalogue are the ones a retrieval actually
 * returned, so they are generated from the retrieved files and nowhere else.
 *
 *     node tools/pediatric-citations.js            # print the table
 *     node tools/pediatric-citations.js --check    # compare with the catalog
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIR  = path.join(ROOT, 'docs', 'sources');

function headers(){
  const out = {};
  for (const f of fs.readdirSync(DIR).filter(x => x.endsWith('.txt'))){
    const m = /^(.*)\.(dailymed|emc|medsafe|rch|espa)\.txt$/.exec(f);
    if (!m) continue;
    const head = fs.readFileSync(path.join(DIR, f), 'utf8').split('\n====')[0];
    const get  = k => {
      const r = new RegExp('^' + k + '\\s*:\\s*(.*)$', 'm').exec(head);
      return r ? r[1].trim() : null;
    };
    out[m[1] + '.' + m[2]] = {
      label:get('LABEL'), url:get('URL'),
      retrieved:get('RETRIEVED'),
      setid:get('SET ID') || undefined,
      published:get('PUBLISHED') || undefined
    };
  }
  return out;
}

function render(h){
  let s = '';
  for (const k of Object.keys(h).sort()){
    const e = h[k];
    s += '  ' + JSON.stringify(k) + ': { label:' + JSON.stringify(e.label) + ',\n';
    s += '    url:' + JSON.stringify(e.url) + ', retrieved:' + JSON.stringify(e.retrieved);
    if (e.setid)     s += ',\n    setid:' + JSON.stringify(e.setid);
    if (e.published) s += ', published:' + JSON.stringify(e.published);
    s += ' },\n';
  }
  return s.replace(/,\n$/, '\n');
}

const h = headers();
if (process.argv.includes('--check')){
  /* Load the catalogue the way a browser would and compare its table against
     the files. Reported as a diff, not as a boolean, so a mismatch says which
     citation is stale. */
  const g = { window:undefined };
  g.window = g;
  g.PediatricRecords = { STATUS:{ DRAFT:'draft', VERIFIED:'evidence-verified',
    PENDING:'clinician-review-pending', APPROVED:'clinician-approved',
    PUBLISHED:'published' }, RECORDS:[] };
  const src = fs.readFileSync(path.join(ROOT, 'pediatric-catalog.js'), 'utf8');
  const m = /var LABELS = \{([\s\S]*?)\n\};/.exec(src);
  if (!m){ console.error('could not find the LABELS table in pediatric-catalog.js'); process.exit(1); }
  let table;
  try { table = (new Function('return {' + m[1] + '};'))(); }
  catch (e){ console.error('LABELS table does not parse: ' + e.message); process.exit(1); }

  const problems = [];
  for (const k of Object.keys(h)){
    if (!table[k]){ problems.push('missing from catalog: ' + k); continue; }
    for (const f of ['label','url','retrieved','setid','published']){
      const a = h[k][f] == null ? null : h[k][f];
      const b = table[k][f] == null ? null : table[k][f];
      if (a !== b) problems.push(k + '.' + f + ':\n      file:    ' + a +
                                               '\n      catalog: ' + b);
    }
  }
  for (const k of Object.keys(table))
    if (!h[k]) problems.push('cited but not retrieved: ' + k);

  /* The TCI model citations are generated from docs/sources/tci/index.json by
     tools/pediatric-tci-sources.js, and checked the same way: a paper cited
     in the catalogue that nobody retrieved, or a retrieved paper whose PMID,
     url or year has drifted from the table, is a stale citation. */
  const tciIdx = path.join(ROOT, 'docs', 'sources', 'tci', 'index.json');
  let tciSources = 0;
  if (fs.existsSync(tciIdx)){
    const idx = JSON.parse(fs.readFileSync(tciIdx, 'utf8'));
    const tsrc = fs.readFileSync(path.join(ROOT, 'pediatric-tci.js'), 'utf8');
    const tm = /var LABELS = \{([\s\S]*?)\n\};/.exec(tsrc);
    if (!tm) problems.push('could not find the LABELS table in pediatric-tci.js');
    else {
      let ttable;
      try { ttable = (new Function('return {' + tm[1] + '};'))(); }
      catch (e){ problems.push('pediatric-tci.js LABELS does not parse: ' + e.message); }
      if (ttable){
        tciSources = Object.keys(idx).length;
        for (const k of Object.keys(idx)){
          if (!idx[k].ok) continue;
          if (!ttable[k]){ problems.push('tci: retrieved but not cited: ' + k); continue; }
          const want = { label:idx[k].citation, url:idx[k].url,
                         pmid:String(idx[k].pmid), year:String(idx[k].year),
                         retrieved:idx[k].retrieved,
                         file:'docs/sources/tci/' + k + '.pubmed.txt' };
          for (const f of Object.keys(want))
            if (want[f] !== ttable[k][f])
              problems.push('tci ' + k + '.' + f + ':\n      file:    ' + want[f] +
                                                  '\n      catalog: ' + ttable[k][f]);
        }
        for (const k of Object.keys(ttable))
          if (!idx[k] || !idx[k].ok) problems.push('tci: cited but not retrieved: ' + k);
      }
    }
  }

  if (problems.length){
    console.error('CITATION TABLE IS STALE (' + problems.length + ')\n');
    problems.forEach(p => console.error('  - ' + p));
    process.exit(1);
  }
  console.log('citation table matches docs/sources (' + Object.keys(h).length +
              ' drug labels, ' + tciSources + ' TCI publications)');
} else {
  process.stdout.write(render(h));
}
