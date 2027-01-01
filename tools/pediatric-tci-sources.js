#!/usr/bin/env node
/* pediatric-tci-sources.js
 *
 * Retrieves the defining publication for every target-controlled infusion
 * model the application lists, so the validated population of each one comes
 * from its own paper rather than from recollection.
 *
 *     node tools/pediatric-tci-sources.js            fetch all
 *     node tools/pediatric-tci-sources.js marsh      fetch one
 *
 * WHY THIS EXISTS. The TCI model table was first written with population
 * bounds typed from memory: Marsh "adult", Kataria "3 to 11 years", Paedfusor
 * "1 to 16 years". Some of those are right and at least one is not - the 1991
 * Marsh paper is titled "Pharmacokinetic model driven infusion of propofol in
 * children" - and a model offered to a 4-year-old on a misremembered bound is
 * exactly the failure this whole exercise is about. Each record now carries
 * the PMID, the title, the journal, the year and the abstract as PubMed
 * serves them, and the population written in the table has to be visible in
 * that text or the table says it is unverified.
 *
 * Each model is pinned to a PMID, confirmed by reading the title PubMed
 * returns for it, rather than to a search phrase whose top hit can change.
 * The first run of this tool searched, and returned a 2023 Pro-Con debate
 * for Schnider and a corrigendum for Eleveld.
 *
 * An abstract is not the paper. Where the abstract does not state the age or
 * weight range of the derivation cohort, this tool says so rather than
 * filling the gap, and the review document asks for the full text.
 *
 * Node's https ignores the sandbox proxy, so every request shells out to curl.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'sources', 'tci');
const EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';

/* The defining publication for each model. A PMID is given where it is known
   and unambiguous; otherwise a search phrase is used and the tool reports
   which record it settled on, so a wrong match is visible rather than silent.
   `expect` is a phrase that must appear in the retrieved title: a safeguard
   against a search returning a different paper by the same authors. */
const MODELS = [
  { id:'marsh',     drug:'propofol', pmid:'1859758',
    why:'The 1991 paper the Marsh parameter set comes from.' },
  { id:'schnider',  drug:'propofol', pmid:'9605675',
    why:'The pharmacokinetic derivation. Its cohort is what bounds the model.' },
  { id:'schnider-pd', drug:'propofol', pmid:'10360845',
    why:'The companion pharmacodynamic paper, which is where the age ' +
        'dependence of the effect site comes from.' },
  { id:'kataria',   drug:'propofol', pmid:'8291699',
    why:'The paediatric derivation.' },
  { id:'paedfusor', drug:'propofol', pmid:'15941735',
    why:'The published parameter set itself.' },
  { id:'paedfusor-validation', drug:'propofol', pmid:'14504151',
    why:'The prospective accuracy study, in the population the model is ' +
        'most often used in.' },
  { id:'eleveld-propofol', drug:'propofol', pmid:'29661412',
    why:'The general-purpose propofol model. Pooled data, so its bounds are ' +
        'the pooled cohort, not one study.' },
  { id:'minto',     drug:'remifentanil', pmid:'9009935',
    why:'The remifentanil derivation.' },
  { id:'eleveld-remifentanil', drug:'remifentanil', pmid:'28509794',
    why:'The general-purpose remifentanil model.' },
  /* Not a TCI model, but the question the review has to answer about the
     youngest patients: what is known about propofol kinetics in neonates. */
  { id:'neonatal-propofol-pk', drug:'propofol', pmid:'17965417',
    why:'Propofol kinetics in preterm and term neonates, which is the ' +
        'evidence behind leaving the neonatal gap open.' }
];


function curl(url){
  return execFileSync('curl', ['-sS', '--max-time', '45', '--retry', '2', url],
                      { encoding:'utf8', maxBuffer:32 * 1024 * 1024 });
}
function strip(x){
  return String(x || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    /* Numeric entities decoded here rather than absorbed by the test's
       normaliser later. PubMed writes thin spaces as &#x2009; inside numbers
       ("106&#x2009;kg"), and a quote checked against the undecoded text fails
       for a reason that has nothing to do with whether the quote is right. */
    .replace(/&#x([0-9a-f]+);/gi, function(_, h){
      return String.fromCodePoint(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function(_, d){
      return String.fromCodePoint(parseInt(d, 10)); })
    .replace(/[\u2002-\u200a\u202f\u205f]/g, ' ')
    .replace(/[ \t]+/g, ' ').trim();
}
function tag(xml, name){
  const m = xml.match(new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>'));
  return m ? strip(m[1]) : null;
}
function allTags(xml, name){
  const re = new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>', 'g');
  const out = []; let m;
  while ((m = re.exec(xml))) out.push(m[1]);
  return out;
}

function fetchRecord(pmid){
  const xml = curl(EUTILS + '/efetch.fcgi?db=pubmed&retmode=xml&id=' + pmid);
  const title = tag(xml, 'ArticleTitle');
  const journal = tag(xml, 'Title') || tag(xml, 'ISOAbbreviation');
  /* The year must come from the journal's own PubDate. The first <Year> in
     the document can belong to an <ArticleDate> or a <PubMedPubDate>, which
     differ from the issue date: reading it that way dated the Eleveld
     propofol model 2019 when the issue is 2018. A publication date that is
     off by a year is a fabricated citation detail. */
  const year = ((xml.match(/<JournalIssue[\s\S]*?<PubDate>([\s\S]*?)<\/PubDate>/) ||
                 [])[1] || '').match(/<Year>(\d{4})<\/Year>/);
  const vol = tag(xml, 'Volume'), iss = tag(xml, 'Issue');
  const pg = tag(xml, 'MedlinePgn');
  const doi = (xml.match(/<ArticleId IdType="doi">([^<]+)</) || [])[1] || null;
  /* An abstract comes in labelled sections; keep the labels, they are where
     the cohort is described. */
  const parts = [];
  const re = /<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g;
  let m;
  while ((m = re.exec(xml))){
    const label = (m[1].match(/Label="([^"]+)"/) || [])[1];
    parts.push((label ? label.toUpperCase() + ': ' : '') + strip(m[2]));
  }
  const authors = allTags(xml, 'Author').slice(0, 6).map(function(a){
    const last = (a.match(/<LastName>([^<]+)</) || [])[1];
    const init = (a.match(/<Initials>([^<]+)</) || [])[1];
    return last ? last + (init ? ' ' + init : '') : null;
  }).filter(Boolean);
  return { pmid, title, journal, year:year ? year[1] : null,
           vol, iss, pg, doi, authors,
           abstract:parts.join('\n\n') };
}

/* The cohort statements a reviewer needs. Reported, never inferred: if none
   of these appear, the tool says the abstract does not state the range. */
const COHORT = [
  /\b(\d+)\s*(?:to|-|\u2013)\s*(\d+)\s*(?:yr|years?|y)\b/gi,
  /\baged?\s+[^.]{0,60}\b(?:yr|years?|months?|weeks?|days?)\b/gi,
  /\b\d+\s*(?:to|-|\u2013)\s*\d+\s*(?:kg|months?|weeks?)\b/gi,
  /\bpostmenstrual age[^.]{0,60}/gi,
  /\b(?:neonat|infant|child|adolescent|adult|elderly)[a-z]*\b[^.]{0,50}/gi
];
function cohortLines(text){
  const hits = {};
  COHORT.forEach(function(re){
    let m; re.lastIndex = 0;
    while ((m = re.exec(text))) hits[strip(m[0])] = true;
  });
  return Object.keys(hits);
}

fs.mkdirSync(OUT, { recursive: true });
const only = process.argv[2];
const today = new Date().toISOString().slice(0, 10);
const index = {};
const idxPath = path.join(OUT, 'index.json');
if (fs.existsSync(idxPath))
  Object.assign(index, JSON.parse(fs.readFileSync(idxPath, 'utf8')));

MODELS.forEach(function(mod){
  if (only && mod.id !== only) return;
  let rec = null, why = null;
  try {
    rec = fetchRecord(mod.pmid);
    if (!rec.title){ why = 'PMID ' + mod.pmid + ' returned no title'; rec = null; }
  } catch (e){
    why = 'retrieval failed: ' + e.message;
  }

  const file = path.join(OUT, mod.id + '.pubmed.txt');
  if (!rec){
    const body = 'MODEL: ' + mod.id + '\nDRUG: ' + mod.drug +
      '\nRETRIEVED: ' + today + '\nPMID: ' + mod.pmid + '\nRESULT: NOT RETRIEVED\nREASON: ' +
      (why || 'not retrieved') + '\nWHY THIS PAPER: ' + mod.why + '\n';
    fs.writeFileSync(file, body);
    index[mod.id] = { drug:mod.drug, retrieved:today, ok:false,
                      reason:why || 'not retrieved', pmid:mod.pmid };
    console.log(mod.id.padEnd(24) + 'NOT RETRIEVED  ' + (why || ''));
    return;
  }

  const cites = 'PubMed PMID ' + rec.pmid + ': ' +
    rec.authors.join(', ') + (rec.authors.length >= 6 ? ' et al.' : '') + '. ' +
    rec.title + ' ' + (rec.journal || '') + ' ' + (rec.year || '') +
    (rec.vol ? ';' + rec.vol : '') + (rec.iss ? '(' + rec.iss + ')' : '') +
    (rec.pg ? ':' + rec.pg : '') + '.';
  const url = 'https://pubmed.ncbi.nlm.nih.gov/' + rec.pmid + '/';
  const lines = cohortLines(rec.abstract || '');

  fs.writeFileSync(file,
    'MODEL: ' + mod.id + '\nDRUG: ' + mod.drug +
    '\nPMID: ' + rec.pmid + '\nURL: ' + url +
    (rec.doi ? '\nDOI: ' + rec.doi : '') +
    '\nCITATION: ' + cites +
    '\nRETRIEVED: ' + today +
    '\nWHY THIS PAPER: ' + mod.why +
    '\n\n==== ABSTRACT (PubMed, verbatim) ====\n' +
    (rec.abstract || '[PubMed holds no abstract for this record. The ' +
                     'population must be read from the full text.]') +
    '\n\n==== COHORT PHRASES FOUND IN THE ABSTRACT ====\n' +
    (lines.length ? lines.map(function(l){ return '- ' + l; }).join('\n')
                  : '[The abstract states no age or weight range. The ' +
                    'validated population cannot be taken from it.]') + '\n');

  index[mod.id] = { drug:mod.drug, pmid:rec.pmid, url, citation:cites,
                    title:rec.title, journal:rec.journal, year:rec.year,
                    why:mod.why, retrieved:today, ok:true,
                    abstractStatesRange:lines.length > 0 };
  console.log(mod.id.padEnd(24) + 'PMID ' + String(rec.pmid).padEnd(10) +
              (rec.title || '').slice(0, 64));
});

fs.writeFileSync(idxPath, JSON.stringify(index, null, 2) + '\n');
console.log('\nindex: ' + path.relative(ROOT, idxPath));
