#!/usr/bin/env node
/* pediatric-source-fetch.js
 *
 * Fetches the full dosage and pediatric sections of the product labels for
 * the 16 induction-cockpit medications, from DailyMed (FDA) and the UK
 * electronic Medicines Compendium, and writes one plain-text file per drug
 * per source.
 *
 * WHY TWO SOURCES. An FDA label and a UK SmPC are written by different
 * manufacturers for different regulators and routinely differ on pediatric
 * content: the SmPC for several anesthetic agents carries pediatric dosing
 * the US label omits entirely. Fetching both and keeping them separate lets
 * a reviewer see the disagreement rather than a reconciliation nobody
 * sanctioned.
 *
 * WHY FILES AND NOT A PARSED DATASET. The previous harvester tried to pick
 * THE pediatric paragraph with a regex and picked a pharmacodynamics table,
 * a trial narrative and, once, a passage about induction in sighthounds.
 * Section extraction from SPL is not reliable enough to feed a dosing
 * dataset. So this writes the sections out whole, with their headings, and a
 * human reads them. The file is the evidence; nothing downstream parses it.
 *
 *     node tools/pediatric-source-fetch.js              # all 16
 *     node tools/pediatric-source-fetch.js propofol     # one
 *     node tools/pediatric-source-fetch.js --list       # show the manifest
 *
 * Output: docs/sources/<drug>.<source>.txt
 */
'use strict';
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const OUT = path.resolve(__dirname, '..', 'docs', 'sources');
const DM  = 'https://dailymed.nlm.nih.gov/dailymed/services/v2';

/* The 16 medications of the 4/4/4/4 induction cockpit, in cockpit order.
 *
 * `dm` is the DailyMed search term (DailyMed matches the ingredient name, so
 * appending a dosage form returns nothing). `emc` is the eMC search term.
 *
 * `want` and `avoid` are the important fields. The first run of this script
 * accepted whatever the search ranked first and silently produced four wrong
 * products: Buccolam oromucosal solution for midazolam, Depo-Medrone with
 * Lidocaine for intravenous lidocaine, Xylocaine WITH EPINEPHRINE for plain
 * lidocaine, and an extended-release oral tablet for injectable morphine.
 * Each would have supplied a dose for a route the cockpit does not use. A
 * drug name alone does not identify a product, so every entry now states
 * which product its evidence may come from, and a candidate that does not
 * match is rejected by name in the file header rather than quietly dropped.
 */
const DRUGS = [
  { id:'midazolam',       group:'premedication', dm:'midazolam hydrochloride',  emc:'midazolam injection',
    want:/midazolam/i, avoid:/oromucosal|buccal|buccolam|nasal|nasolam|syrup|oral/i },
  { id:'lidocaine-iv',    group:'premedication', dm:'lidocaine hydrochloride',  emc:'lidocaine hydrochloride injection',
    want:/lidocaine|lignocaine/i,
    avoid:/epinephrine|adrenaline|depo-?medrone|methylprednisolone|prilocaine|dental|gel|spray|ointment|cream|patch|plaster|dextrose|hyperbaric|topical/i },
  { id:'atropine',        group:'premedication', dm:'atropine sulfate',         emc:'atropine sulfate injection',
    want:/atropine/i,
    /* 0.7 mL fill volumes are the military nerve-agent-antidote presentations
       (1 mg and 2 mg in 0.7 mL), not the 0.5 mg/5 mL or 1 mg/10 mL ampoules
       an anaesthetic room stocks. DailyMed ranks the Rafa label first. */
    avoid:/auto-?inject|pralidoxime|duodote|atnaa|nerve agent|ophthalmic|eye|diphenoxylate|edrophonium|neostigmine|0?\.7\s*ML|rafa/i },
  { id:'glycopyrrolate',  group:'premedication', dm:'glycopyrrolate',           emc:'glycopyrronium bromide injection',
    want:/glycopyrrolate|glycopyrronium/i,
    avoid:/neostigmine|aerosphere|formoterol|indacaterol|inhalation|tablet|oral|seebri|tudorza|cloth|topical|sialanar/i },

  { id:'fentanyl',        group:'analgesia',     dm:'fentanyl citrate',         emc:'fentanyl injection',
    want:/fentanyl/i, avoid:/transdermal|patch|buccal|sublingual|lozenge|nasal|citrate.*(tablet|film)|actiq|abstral|instanyl/i },
  { id:'remifentanil',    group:'analgesia',     dm:'remifentanil',             emc:'remifentanil',
    want:/remifentanil/i, avoid:/$^/ },
  /* Alfentanil comes in two UK presentations and only one of them is for
     anaesthesia. The 5 mg/ml concentrate is for ICU infusion and says no
     pediatric posology can be made; Rapifen 500 micrograms/ml states the
     drug can be given to adults and children and gives bolus and infusion
     doses by age band. Same molecule, opposite answer, so the presentation
     is named rather than left to search ranking. "Rapifen IC" is the ICU
     product and is excluded by name. */
  { id:'alfentanil',      group:'analgesia',     dm:'alfentanil',               emc:'Rapifen',
    want:/alfentanil|alfenta|rapifen/i,
    avoid:/rapifen\s+IC\b|\bIC\b|5\s*mg\s*\/\s*ml|intensive/i },
  /* The 1 mg/ml presentation is a patient-controlled-analgesia bag, whose
     pediatric statement is about PCA rather than about morphine. The
     10 mg/ml ampoule is what an anaesthetic room draws up. */
  { id:'morphine',        group:'analgesia',     dm:'morphine sulfate',         emc:'morphine sulfate 10 mg/ml solution for injection',
    want:/morphine/i,
    avoid:/tablet|capsule|extended[- ]release|oral|suppositor|sevredol|zomorph|mst|oramorph|epidural|intrathecal|preservative[- ]free.*extended/i },

  { id:'propofol',        group:'hypnosis',      dm:'propofol',                 emc:'propofol',
    want:/propofol/i, avoid:/vet|animal|canine|feline|covetrus|parnell|mwi/i },
  { id:'etomidate',       group:'hypnosis',      dm:'etomidate',                emc:'etomidate',
    want:/etomidate|amidate|hypnomidate/i, avoid:/$^/ },
  { id:'ketamine',        group:'hypnosis',      dm:'ketamine hydrochloride',   emc:'ketamine',
    want:/ketamine|ketalar/i, avoid:/vet|animal|esketamine|spravato|nasal|lozenge|troche/i },
  { id:'dexmedetomidine', group:'hypnosis',      dm:'dexmedetomidine',          emc:'dexmedetomidine',
    want:/dexmedetomidine|dexdor|precedex/i, avoid:/vet|animal|dexdomitor|sublingual|film|igalmi/i },

  { id:'rocuronium',      group:'nmb',           dm:'rocuronium bromide',       emc:'rocuronium',
    want:/rocuronium|esmeron|zemuron/i, avoid:/$^/ },
  { id:'atracurium',      group:'nmb',           dm:'atracurium besylate',      emc:'atracurium',
    want:/atracurium/i, avoid:/cisatracurium|nimbex/i },
  /* DailyMed holds no SPL for mivacurium under any name searched (mivacurium,
     mivacurium chloride, Mivacron). Recorded as a source that does not exist,
     which is not the same as a source that says nothing. */
  { id:'mivacurium',      group:'nmb',           dm:null,                       emc:'mivacurium',
    want:/mivacurium|mivacron/i, avoid:/$^/ },
  { id:'suxamethonium',   group:'nmb',           dm:'succinylcholine chloride', emc:'suxamethonium',
    want:/succinylcholine|suxamethonium|anectine|quelicin/i, avoid:/$^/ }
];

/* Through curl: this sandbox routes HTTPS via an agent proxy that node's
   https module does not read. Works unchanged on a plain workstation. */
function get(url, binary){
  return new Promise((resolve, reject) => {
    execFile('curl', ['-sSL','--fail','--max-time','45',
                      '-H','User-Agent: anestheo-source-fetch', url],
      { maxBuffer: 96*1024*1024, encoding: binary ? 'buffer' : 'utf8' },
      (err, stdout, stderr) => err
        ? reject(new Error((String(stderr).trim() || err.message).slice(0,140)))
        : resolve(stdout));
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* SPL markup to prose, preserving paragraph breaks so headings stay on their
   own lines and a reader can see the structure. */
function flatten(xml){
  return xml
    .replace(/<\?[^>]*\?>/g,' ')
    /* An SPL may carry a dosage table as a JPEG. Henry Schein's atropine
       label holds "Table 2: Recommended Dosage in Pediatric Patients" as
       Image2.jpg, so the numbers are simply not in the document. Silence
       there would read as "the label gives no pediatric dose", which is
       false, so the gap is marked where it occurs. */
    .replace(/<renderMultiMedia[^>]*\/?>/gi,
             '\n[FIGURE OR TABLE SUPPLIED AS AN IMAGE - ITS CONTENT IS NOT IN THE TEXT OF THIS LABEL]\n')
    /* SPL block tags and HTML block tags both end a line. The eMC serves
       HTML, so without the second group a whole SmPC section arrives as one
       unreadable line and every downstream excerpt is unusable. */
    .replace(/<\/(paragraph|title|td|tr|item|section)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|table|ul|ol|dt|dd)>/gi, '\n')
    .replace(/<[^>]+>/g,' ')
    .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')
    .replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n))
    .replace(/&[a-z]+;/gi,' ')
    .replace(/[ \t]+/g,' ')
    .replace(/\n\s*\n\s*\n+/g,'\n\n')
    .replace(/^[ \t]+/gm,'')
    .trim();
}

/* Keep whole sections, by heading, from the first match to the next heading
   of the same rank. Generous on purpose — over-inclusion costs a reviewer
   nothing, and under-inclusion is how the last harvester lost the dose. */
const KEEP = [
  /DOSAGE\s+AND\s+ADMINISTRATION/i,
  /\bPEDIATRIC\b/i, /\bPAEDIATRIC\b/i,
  /\bNEONAT/i,
  /CONTRAINDICATION/i,
  /DOSAGE\s+FORMS\s+AND\s+STRENGTHS/i,
  /4\.2\s+Posology/i, /Posology and method of administration/i,
  /4\.3\s+Contraindications/i
];
function sections(text){
  const lines = text.split('\n');
  const out = [];
  let keeping = false, buf = [], since = 0;
  for (const ln of lines){
    const isHeading = ln.length < 120 && /[A-Za-z]/.test(ln) &&
                      (ln === ln.toUpperCase() || /^\d+(\.\d+)?\s+[A-Z]/.test(ln));
    const hit = KEEP.some(re => re.test(ln));
    if (hit){ if (buf.length && keeping) out.push(buf.join('\n')); keeping = true; buf = [ln]; since = 0; continue; }
    if (keeping){
      buf.push(ln); since++;
      /* Stop at the next major heading, or after a generous run. */
      if ((isHeading && since > 3) || since > 400){
        out.push(buf.join('\n')); keeping = false; buf = [];
      }
    }
  }
  if (keeping && buf.length) out.push(buf.join('\n'));
  return out.join('\n\n' + '-'.repeat(60) + '\n\n');
}

const HUMAN = /HUMAN (PRESCRIPTION|OTC) DRUG LABEL/i;
/* Forms the induction cockpit never administers. Applied on top of each
   drug's own `avoid`, so a form missed here is still caught per drug. */
const EXCLUDE = /AUTO-?INJECTOR|\bPEN\b|NERVE AGENT|PRALIDOXIME|INHALATION|TOPICAL|OPHTHALMIC|\bDROPS?\b|CREAM|\bPATCH\b|LOZENGE|SUPPOSITORY|TRANSDERMAL|\bTABLET\b|\bCAPSULE\b|EXTENDED[- ]RELEASE|ORAL\s+(SOLUTION|TABLET|FILM)|SYRUP|AEROSOL|NASAL|SUBLINGUAL|BUCCAL|OROMUCOSAL|VISCOUS|JELLY|OINTMENT|\bGEL\b|\bSPRAY\b|\bFOAM\b/i;

/* Every one of these 16 agents is given intravenously, or intramuscularly
   from the same ampoule. A product whose title does not say injection or
   infusion is a different formulation of the same molecule: DailyMed ranks
   Lannett's oral lidocaine solution and Sagent's atropine eye drops above
   the injections, and both would otherwise have supplied a dose for a route
   the cockpit cannot give. */
const PARENTERAL = /inject|infusion|\bIV\b|intravenous|emulsion|ampoule|ampul|pre-?filled syringe|vial/i;
/* Brands that exist only as an injection, whose eMC page title is the bare
   brand name with no dosage form in it. Listed rather than inferred, so a
   brand that later gains an oral form does not slip through. */
const PARENTERAL_BRANDS = /^\s*(rapifen|esmeron|ketalar|dexdor|amidate|anectine|quelicin|precedex|hypnomidate|mivacron)\b/i;

/* A title must name the drug (`want`), must say it is a parenteral product,
   and must not name a form, a co-formulated drug or a species the cockpit
   does not use (`avoid` and EXCLUDE). Returns the reason a candidate is
   unusable, or null if it passes. */
function titleRejection(d, title){
  const t = String(title || '');
  if (d.want  && !d.want.test(t))  return 'title does not name ' + d.id;
  if (d.avoid && d.avoid.test(t))  return 'excluded product or form';
  if (EXCLUDE.test(t))             return 'form not used in induction';
  if (!PARENTERAL.test(t) && !PARENTERAL_BRANDS.test(t))
                                   return 'not identified as a parenteral product';
  /* An SPL titled "N/A (...)" has no proprietary name and bundles several
     distinct strengths in one document, so no dose in it can be attributed to
     a single product. Unusable as a citation even when the molecule is right. */
  if (/^\s*N\/A\b/i.test(t))        return 'placeholder product name, multiple products in one label';
  return null;
}

async function dailymed(d){
  const list = JSON.parse(await get(
    `${DM}/spls.json?drug_name=${encodeURIComponent(d.dm)}&pagesize=50`));
  const all = list.data || [];
  const rejectedByTitle = [];
  const items = all.filter(x => {
    const why = titleRejection(d, x.title);
    if (why) { rejectedByTitle.push(x.title + '  [' + why + ']'); return false; }
    return true;
  });
  if (!items.length) throw new Error('no candidate labels (' + all.length +
    ' searched, all rejected by product/form)');
  const rejected = rejectedByTitle.slice(0, 6);

  /* Several repackagers publish the same drug, and they differ in whether the
     pediatric dose is text or a JPEG. Score each candidate and keep the best
     rather than the first: a label whose pediatric numbers are in an image is
     worse evidence than the identical label from another holder that spells
     them out. Three atropine holders state the US pediatric dose in text
     while the top-ranked one does not. */
  function score(sec){
    let s = 0;
    if (/p(a)?ediatric/i.test(sec)) s += 1;
    if (/\d\s*(mcg|microgram|mg)\s*\/\s*kg/i.test(sec)) s += 2;
    if (/SUPPLIED AS AN IMAGE/.test(sec)) s -= 2;
    return s;
  }
  let best = null;
  for (const c of items.slice(0, 8)){
    await sleep(220);
    let xml; try { xml = await get(`${DM}/spls/${c.setid}.xml`); } catch(e){ continue; }
    const dt = (/<code[^>]*displayName="([^"]*DRUG LABEL[^"]*)"/i.exec(xml) || [,''])[1];
    if (!HUMAN.test(dt)){ rejected.push(c.title + '  [' + (dt||'?') + ']'); continue; }
    const sec = sections(flatten(xml));
    if (!sec || sec.length < 200){ rejected.push(c.title + '  [no dosage sections]'); continue; }
    const sc = score(sec);
    if (!best || sc > best.sc) best = { c, dt, sec, sc };
    if (sc >= 3) break;                         // text pediatric dose found
  }
  if (best){
    const { c, dt, sec } = best;
    return {
      header:[
        'DRUG       : ' + d.id,
        'SOURCE     : DailyMed (FDA Structured Product Label)',
        'LABEL      : ' + c.title,
        'SET ID     : ' + c.setid,
        'PUBLISHED  : ' + (c.published_date || '?'),
        'DOCUMENT   : ' + dt,
        'URL        : https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=' + c.setid,
        'RETRIEVED  : ' + new Date().toISOString().slice(0,10),
        rejected.length ? 'REJECTED   : ' + rejected.join(' | ') : null
      ].filter(Boolean).join('\n'),
      body:sec
    };
  }
  throw new Error('no human label with dosage sections' +
                  (rejected.length ? ' (rejected: ' + rejected.length + ')' : ''));
}

/* The eMC serves SmPCs as HTML. There is no documented public JSON API, so
   this uses its own search page. It walks the results in order and takes the
   first whose own <title> passes the drug's product test: the search ranks
   Buccolam first for "midazolam" and Depo-Medrone with Lidocaine first for
   "lidocaine injection", so taking result one is not safe. If the site
   changes shape this fails loudly rather than returning something that is
   not the product asked for. */
async function emc(d){
  const q = encodeURIComponent(d.emc);
  const html = await get('https://www.medicines.org.uk/emc/search?q=' + q);
  const hrefs = [];
  const re = /href="(\/emc\/product\/\d+\/smpc[^"]*)"/ig;
  let m;
  while ((m = re.exec(html)) && hrefs.length < 40){
    const h = m[1].replace(/&amp;/g,'&');
    if (!hrefs.includes(h)) hrefs.push(h);
  }
  if (!hrefs.length) throw new Error('no SmPC in search results');

  const rejected = [];
  let url = null, page = null, title = null;
  for (const h of hrefs.slice(0, 10)){
    await sleep(300);
    const candUrl = 'https://www.medicines.org.uk' + h;
    let cand; try { cand = await get(candUrl); } catch(e){ continue; }
    const t = (/<title>([^<]*)<\/title>/i.exec(cand) || [,''])[1]
                .replace(/\s*-\s*Summary of Product Characteristics.*$/i,'').trim();
    const why = titleRejection(d, t);
    if (why){ rejected.push(t + '  [' + why + ']'); continue; }
    url = candUrl; page = cand; title = t; break;
  }
  if (!page) throw new Error('no matching SmPC among ' + hrefs.length +
    ' results' + (rejected.length ? ' (rejected: ' + rejected.join(' | ') + ')' : ''));
  const text = flatten(page);
  const sec = sections(text);
  if (!sec || sec.length < 200) throw new Error('no dosage sections found in SmPC');
  return {
    header:[
      'DRUG       : ' + d.id,
      'SOURCE     : electronic Medicines Compendium (UK SmPC)',
      'LABEL      : ' + title,
      'URL        : ' + url,
      'RETRIEVED  : ' + new Date().toISOString().slice(0,10),
      rejected.length ? 'REJECTED   : ' + rejected.join(' | ') : null
    ].filter(Boolean).join('\n'),
    body:sec
  };
}

(async () => {
  const args = process.argv.slice(2);
  if (args.includes('--list')){
    DRUGS.forEach(d => console.log(d.group.padEnd(14) + d.id));
    return;
  }
  const only = args.filter(a => !a.startsWith('--'));
  const list = only.length ? DRUGS.filter(d => only.includes(d.id)) : DRUGS;
  fs.mkdirSync(OUT, { recursive:true });

  const index = [];
  for (const d of list){
    for (const [name, fn] of [['dailymed', dailymed], ['emc', emc]]){
      if (name === 'dailymed' && !d.dm){
        index.push({ drug:d.id, group:d.group, source:name, ok:false,
                     error:'no SPL exists on DailyMed under any searched name' });
        process.stderr.write('  ' + (d.id + '.' + name).padEnd(30) + 'n/a (no such label)\n');
        continue;
      }
      process.stderr.write('  ' + (d.id + '.' + name).padEnd(30));
      try {
        const r = await fn(d);
        const file = path.join(OUT, d.id + '.' + name + '.txt');
        fs.writeFileSync(file, r.header + '\n\n' + '='.repeat(64) + '\n\n' + r.body + '\n');
        index.push({ drug:d.id, group:d.group, source:name, file:path.relative(path.resolve(__dirname,'..'), file),
                     bytes:r.body.length, ok:true });
        process.stderr.write('ok  ' + r.body.length + ' bytes\n');
      } catch (e){
        index.push({ drug:d.id, group:d.group, source:name, ok:false, error:String(e.message||e) });
        process.stderr.write('FAIL ' + String(e.message||e).slice(0,70) + '\n');
      }
      await sleep(350);
    }
  }
  /* A partial run must not erase the record of the drugs it did not touch,
     or a reviewer reading index.json would see missing evidence where there
     is evidence on disk. Merge over the previous index by drug+source. */
  const idxFile = path.join(OUT, 'index.json');
  let merged = [];
  try { merged = JSON.parse(fs.readFileSync(idxFile, 'utf8')); } catch(e){ merged = []; }
  for (const row of index){
    const at = merged.findIndex(x => x.drug === row.drug && x.source === row.source);
    if (at >= 0) merged[at] = row; else merged.push(row);
  }
  const order = DRUGS.map(d => d.id);
  merged.sort((a,b) => (order.indexOf(a.drug) - order.indexOf(b.drug)) ||
                       a.source.localeCompare(b.source));
  fs.writeFileSync(idxFile, JSON.stringify(merged, null, 2));
  const ok = index.filter(x => x.ok).length;
  console.error('\n' + ok + '/' + index.length + ' source documents retrieved');
})();
