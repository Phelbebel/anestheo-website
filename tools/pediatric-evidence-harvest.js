#!/usr/bin/env node
/* pediatric-evidence-harvest.js
 *
 * Collects the PEDIATRIC DOSAGE text of FDA product labels, verbatim, for
 * the medications named in the pediatric dosing brief, and writes an
 * evidence dossier for clinical review.
 *
 * ── WHY A HARVESTER AND NOT A WRITTEN DATASET ─────────────────────────────
 * Someone has to decide what dose a three-kilogram infant gets. That person
 * is an anesthesiologist, not this script and not the model that wrote it.
 * What a script CAN do without judgement is fetch the label, find the
 * section, and copy the words out with a citation attached — so the reviewer
 * reads the source rather than a paraphrase of it, and so no number enters
 * the application that cannot be traced to a document and a date.
 *
 * Everything this writes is quoted text plus provenance. It proposes no
 * dose, reconciles no disagreement, and fills no gap. Where a label has no
 * pediatric section, that is recorded as an absence, which is itself the
 * finding a reviewer needs.
 *
 * ── WHAT THIS SOURCE CAN AND CANNOT SUPPORT ───────────────────────────────
 * An FDA label is authoritative about what the manufacturer may claim. It is
 * frequently SILENT on pediatric anesthesia practice, because much of that
 * practice is off-label: a label may say "safety and effectiveness in
 * pediatric patients have not been established" for a drug used in children
 * every day. That is not evidence the drug is wrong for a child; it is
 * evidence this source cannot answer the question, and the dossier says so
 * in those words rather than leaving a blank.
 *
 * The sources that DO answer it — BNF for Children, Lexicomp, the APA
 * guidelines, Smith's — are subscription or were unreachable from this
 * environment. Their rows are emitted as explicit gaps.
 *
 *     node tools/pediatric-evidence-harvest.js            # all drugs
 *     node tools/pediatric-evidence-harvest.js atropine   # one drug
 *     node tools/pediatric-evidence-harvest.js --out FILE
 */
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const OUT_DEFAULT = path.resolve(__dirname, '..', 'docs', 'pediatric-evidence-dossier.json');
const API = 'https://dailymed.nlm.nih.gov/dailymed/services/v2';

/* The medications named in the brief. `q` is the DailyMed search term and
   `form` narrows to the presentation an anesthetist actually uses, because
   the oral tablet label of a drug given intravenously in theatre answers a
   different question. */
const DRUGS = [
  { id:'midazolam',       q:'midazolam',           form:'INJECTION' },
  { id:'lidocaine-iv',    q:'lidocaine hydrochloride', form:'INJECTION' },
  /* "atropine" alone surfaces nerve-agent autoinjectors; the vial is what
     theatre uses. */
  { id:'atropine',        q:'atropine sulfate injection', form:'SOLUTION' },
  { id:'glycopyrrolate',  q:'glycopyrrolate',      form:'INJECTION' },
  { id:'clonidine',       q:'clonidine',           form:'INJECTION' },
  { id:'fentanyl',        q:'fentanyl citrate',    form:'INJECTION' },
  { id:'remifentanil',    q:'remifentanil',        form:'INJECTION' },
  { id:'alfentanil',      q:'alfentanil',          form:'INJECTION' },
  { id:'morphine',        q:'morphine sulfate',    form:'INJECTION' },
  { id:'paracetamol',     q:'acetaminophen',       form:'INJECTION' },
  { id:'ibuprofen',       q:'ibuprofen',           form:'INJECTION' },
  { id:'ketorolac',       q:'ketorolac',           form:'INJECTION' },
  { id:'propofol',        q:'propofol',            form:'INJECTABLE' },
  { id:'ketamine',        q:'ketamine',            form:'INJECTION' },
  { id:'etomidate',       q:'etomidate',           form:'INJECTION' },
  { id:'dexmedetomidine', q:'dexmedetomidine',     form:'INJECTION' },
  { id:'sevoflurane',     q:'sevoflurane',         form:'' },
  { id:'rocuronium',      q:'rocuronium',          form:'INJECTION' },
  { id:'atracurium',      q:'atracurium',          form:'INJECTION' },
  { id:'cisatracurium',   q:'cisatracurium',       form:'INJECTION' },
  { id:'mivacurium',      q:'mivacurium',          form:'INJECTION' },
  { id:'suxamethonium',   q:'succinylcholine',     form:'INJECTION' },
  { id:'sugammadex',      q:'sugammadex',          form:'INJECTION' },
  { id:'neostigmine',     q:'neostigmine',         form:'INJECTION' },
  { id:'naloxone',        q:'naloxone',            form:'INJECTION' },
  { id:'flumazenil',      q:'flumazenil',          form:'INJECTION' },
  { id:'dexamethasone',   q:'dexamethasone sodium phosphate', form:'INJECTION' },
  { id:'ondansetron',     q:'ondansetron',         form:'INJECTION' },
  { id:'adrenaline',      q:'epinephrine',         form:'INJECTION' },
  { id:'noradrenaline',   q:'norepinephrine',      form:'INJECTION' },
  { id:'phenylephrine',   q:'phenylephrine',       form:'INJECTION' },
  { id:'ephedrine',       q:'ephedrine sulfate',   form:'INJECTION' },
  { id:'dopamine',        q:'dopamine',            form:'INJECTION' },
  { id:'dobutamine',      q:'dobutamine',          form:'INJECTION' },
  { id:'milrinone',       q:'milrinone',           form:'INJECTION' },
  { id:'vasopressin',     q:'vasopressin',         form:'INJECTION' },
  { id:'bupivacaine',     q:'bupivacaine',         form:'INJECTION' },
  { id:'levobupivacaine', q:'levobupivacaine',     form:'INJECTION' },
  { id:'ropivacaine',     q:'ropivacaine',         form:'INJECTION' },
  { id:'lidocaine',       q:'lidocaine hydrochloride', form:'INJECTION' }
];

/* FETCHED THROUGH curl, NOT node's https.
   This repository is developed inside a sandbox whose outbound HTTPS goes
   through an agent proxy. curl reads the proxy from the environment; node's
   https module does not, and fails DNS before it ever reaches the network,
   which looks exactly like "the site is down". Shelling out to curl keeps
   the script working both inside the sandbox and on a plain workstation,
   where the proxy variables are simply absent.

   -L follows redirects, --max-time bounds a hung request, and --fail turns
   an HTTP error into a non-zero exit instead of a body full of error page
   that would then be parsed as a label. */
function get(url){
  return new Promise((resolve, reject) => {
    execFile('curl',
      ['-sSL', '--fail', '--max-time', '40',
       '-H', 'User-Agent: anestheo-evidence-harvest', url],
      { maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => err
        ? reject(new Error((String(stderr).trim() || String(err.message)).slice(0, 120)))
        : resolve(stdout));
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* Strip SPL markup to readable prose. The label's own words survive; only
   the tags go. */
function flatten(xml){
  return xml
    .replace(/<\?[^>]*\?>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')
    .replace(/&#(\d+);/g, (_,n) => String.fromCharCode(+n))
    .replace(/\s+/g, ' ')
    .trim();
}

/* The sections a reviewer needs, found by heading rather than by LOINC code,
   because repackager labels are inconsistent about codes and consistent
   about headings. Each returns the heading plus the text that follows it, up
   to the next numbered heading. */
const WANTED = [
  { key:'pediatricDosage',  re:/\b\d*\.?\d*\s*Pediatric\s+(?:Dosage|Patients|Use)\b/i },
  { key:'pediatricUse',     re:/\b8\.4\s*Pediatric\s+Use\b/i },
  { key:'dosageGeneral',    re:/\bDOSAGE\s+AND\s+ADMINISTRATION\b/i }
];
/* EVERY MATCH IS TRIED AND THE LONGEST WINS.
   An SPL says most things twice: once in the one-line Highlights summary at
   the top, and once in full in the body. Taking the FIRST match therefore
   took the summary, and dexmedetomidine's whole pediatric entry came out as
   "...aged 1 month to less than 18 years prior to and during non-invasive
   procedures. ( 1.2 )" — a fragment of an indication, with no dose in it,
   presented to a reviewer as the drug's pediatric dosing.

   The body section is invariably the longer of the two, so all matches are
   extracted and the longest is kept. */
function extract(text){
  const out = {};
  for (const w of WANTED){
    const re = new RegExp(w.re.source, w.re.flags.includes('g') ? w.re.flags : w.re.flags + 'g');
    let m, best = null;
    while ((m = re.exec(text)) !== null){
      const start = m.index;
      const rest = text.slice(start + m[0].length);
      const nxt = /\s\d{1,2}(\.\d{1,2})?\s+[A-Z][A-Za-z]/.exec(rest.slice(40));
      const end = nxt ? start + m[0].length + 40 + nxt.index : start + 2200;
      const seg = text.slice(start, Math.min(end, start + 2600)).trim();
      if (!best || seg.length > best.length) best = seg;
      if (re.lastIndex <= start) re.lastIndex = start + 1;   /* no zero-width loop */
    }
    if (best) out[w.key] = best;
  }
  return out;
}

/* Phrases that mean "this source does not answer the question". Recorded as
   a finding, never silently dropped. */
const NOT_ESTABLISHED =
  /safety and (effectiveness|efficacy) .{0,60}pediatric .{0,40}(have |has )?not been established|not been well studied|not recommended (for use )?in (pediatric|children|neonates)/i;

async function harvest(d){
  const row = { id:d.id, query:d.q, source:'DailyMed (FDA SPL)',
                setid:null, title:null, publishedDate:null,
                pediatricText:null, hasPediatricSection:false,
                notEstablished:false, error:null };
  try {
    const list = JSON.parse(await get(
      `${API}/spls.json?drug_name=${encodeURIComponent(d.q)}&pagesize=50`));
    const items = (list.data || []);
    if (!items.length){ row.error = 'no label found'; return row; }
    /* PRESENTATION MATTERS, AND THE FIRST MATCH IS OFTEN THE WRONG ONE.
       Searching atropine for an "INJECTION" title matched an autoinjector
       labelled for organophosphorus nerve-agent poisoning in patients over
       41 kg — a real FDA label, for a different product, answering a
       different question, and it would have reached a reviewer as "the
       atropine pediatric dose". Specialty delivery devices are excluded and
       a plain vial or ampoule is preferred. */
    const EXCLUDE = /AUTO-?INJECTOR|\bPEN\b|NERVE AGENT|PRALIDOXIME|KIT\b|INHALATION|TOPICAL|OPHTHALMIC|CREAM|PATCH|LOZENGE|SUPPOSITORY/i;
    const usable = items.filter(x => !EXCLUDE.test(x.title || ''));
    const pool = usable.length ? usable : items;
    const byForm = d.form
      ? pool.filter(x => (x.title || '').toUpperCase().includes(d.form))
      : [];
    const formPool = byForm.length ? byForm : pool;
    const pick = formPool.find(x => /SOLUTION|INJECTION, USP|\bUSP\b/i.test(x.title || ''))
              || formPool[0];
    /* ── THE LABEL MUST BE A HUMAN LABEL, AND ONLY THE DOCUMENT SAYS SO ──
       Searching DailyMed for "propofol" returned a veterinary label, and it
       won the title heuristics: "PROPOVAN 28 (PROPOFOL INJECTABLE EMULSION)
       INJECTION, EMULSION". The harvested "pediatric" text was a passage
       about induction in sighthounds. No amount of title matching catches
       that reliably, because an animal label is spelled like a human one.

       The SPL document type does catch it, exactly: human prescription
       labels carry LOINC 34391-3, animal ones 50578-4. So candidates are
       fetched in order and the first HUMAN label wins. This costs a request
       or two on the drugs where a vet label sorts first, and it is the only
       check here that cannot be fooled by wording. */
    const HUMAN = /HUMAN (PRESCRIPTION|OTC) DRUG LABEL/i;
    const candidates = [pick].concat(formPool.filter(x => x !== pick)).slice(0, 6);
    let xml = null, chosen = null, docType = null, rejected = [];
    for (const c of candidates){
      await sleep(250);
      let x;
      try { x = await get(`${API}/spls/${c.setid}.xml`); } catch(e){ continue; }
      const dt = (/<code[^>]*displayName="([^"]*DRUG LABEL[^"]*)"/i.exec(x) || [,''])[1];
      if (HUMAN.test(dt)){ xml = x; chosen = c; docType = dt; break; }
      rejected.push({ setid:c.setid, title:c.title, documentType:dt || '(unknown)' });
    }
    if (!xml){ row.error = 'no human-labelled SPL among candidates'; row.rejected = rejected; return row; }
    if (rejected.length) row.rejected = rejected;

    row.setid = chosen.setid;
    row.title = chosen.title;
    row.publishedDate = chosen.published_date || null;
    row.documentType = docType;
    row.url = 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=' + chosen.setid;

    const text = flatten(xml);
    const sec  = extract(text);
    row.pediatricText = sec.pediatricDosage || sec.pediatricUse || null;
    row.hasPediatricSection = !!row.pediatricText;
    const probe = row.pediatricText || sec.dosageGeneral || '';
    row.notEstablished = NOT_ESTABLISHED.test(probe);
    if (!row.pediatricText && sec.dosageGeneral)
      row.dosageExcerpt = sec.dosageGeneral.slice(0, 900);
  } catch (e){ row.error = String(e.message || e); }
  return row;
}

(async () => {
  const args = process.argv.slice(2);
  const outIx = args.indexOf('--out');
  const outFile = outIx >= 0 ? args[outIx + 1] : OUT_DEFAULT;
  const only = args.filter(a => !a.startsWith('--') && a !== outFile);
  const list = only.length ? DRUGS.filter(d => only.includes(d.id)) : DRUGS;

  const rows = [];
  for (const d of list){
    process.stderr.write('  ' + d.id.padEnd(18));
    const r = await harvest(d);
    rows.push(r);
    process.stderr.write(
      (r.error ? 'ERROR ' + r.error
       : r.hasPediatricSection ? 'pediatric section found' + (r.notEstablished ? ' (not established)' : '')
       : 'NO pediatric section') + '\n');
    await sleep(300);
  }

  const summary = {
    harvested: rows.length,
    withPediatricSection: rows.filter(r => r.hasPediatricSection).length,
    sayingNotEstablished: rows.filter(r => r.notEstablished).length,
    errors: rows.filter(r => r.error).length
  };
  const payload = {
    generated: new Date().toISOString().slice(0,10),
    source:'DailyMed FDA Structured Product Labels',
    caveat:
      'THIS IS A RESEARCH AID, NOT A DATASET. Nothing here may be loaded into ' +
      'the application without a clinician reading the source document.',
    reliability: {
      documentSelection:
        'RELIABLE. The chosen label is confirmed to be a HUMAN prescription ' +
        'label by its SPL document code, after veterinary labels were found ' +
        'winning the search for propofol. `url` opens the exact document.',
      excerptSelection:
        'NOT RELIABLE. The excerpt is the longest passage under a heading ' +
        'matching /Pediatric (Dosage|Patients|Use)/, which lands on the ' +
        'dosing section for some drugs and on a pharmacodynamics table, a ' +
        'trial narrative or the adjacent Geriatric Use section for others. ' +
        'Read it as a pointer into the label, never as the dose.',
      coverage:
        'FDA labelling is authoritative for what a manufacturer may claim and ' +
        'is frequently silent on off-label pediatric anesthesia practice. ' +
        'Absence of a pediatric section is NOT evidence against use, and a ' +
        '"safety and effectiveness have not been established" statement is a ' +
        'regulatory fact, not a clinical prohibition.'
    },
    summary, rows
  };
  fs.mkdirSync(path.dirname(outFile), { recursive:true });
  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2));
  console.error('\n' + JSON.stringify(summary, null, 2));
  console.error('written: ' + outFile);
})();
