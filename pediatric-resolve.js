/* ==========================================================================
   PEDIATRIC-RESOLVE.JS — the bridge between the pediatric record store and
   the clinical surfaces that draw drug cards.

   WHAT WAS MISSING, STATED PLAINLY. pediatric-catalog.js has held 42
   evidence-verified pediatric records since Phase 2, and no surface in the
   application ever read them. engine.html loaded pediatric-engine.js — which
   contains no dose for any drug at any age, by design — and nothing else, so
   every pediatric card fell through clinical-index.js to the flat string
   "Pediatric dose not reviewed". The records were real, the validation was
   real, and the application could not see either. This file is what connects
   them.

   WHAT IT IS. A translator, in one direction only. It takes a drug id in
   clinical-index.js's namespace ("drug.propofol"), a weight, and a patient,
   and returns a ROW IN EXACTLY THE SHAPE clinical-index.js's rowFor()
   returns, so that tbCard() in induction.js and the drug reference table in
   engine.html render a pediatric dose with the markup, the classes and the
   layout they already use for an adult one. Nothing about the workstation's
   design changes; a card that was empty now carries a number.

   WHAT IT IS NOT.
     · It is not a dosing model. Every number it prints is multiplication of a
       weight by a figure a reviewed source states. There is no interpolation,
       no extrapolation, and no adult figure applied to a child anywhere in
       this file. If no record covers the patient, it returns the REASON, not
       a dose.
     · It is not an approval. A record becomes actionable in production only
       when the clinical owner's signed decision in pediatric-approvals.js
       publishes it. Until then production shows the coverage state and the
       preview path marks every number DRAFT — NOT APPROVED.
     · It does not touch clinical-index.js. That file is byte-identical to
       main and stays so: two stores that can disagree about one drug is how a
       dose ends up rendered by the wrong one.

   THE DRUG-ID MAPPING IS MECHANICAL. clinical-index.js names a drug
   "drug.<key>" and a pediatric record names the same drug "<key>". The map is
   the prefix, and pedId() / ccId() are the only two places that know it.
   ========================================================================= */
(function (global) {
  'use strict';

  function PR(){ return global.PediatricRecords; }
  function PE(){ return global.PediatricEngine; }
  function CC(){ return global.ClinicalContent; }
  function ready(){ return !!(PR() && PE() && PR().RECORDS); }

  function ccId(drugKey){ return 'drug.' + drugKey; }
  function pedKey(ccDrugId){ return String(ccDrugId || '').replace(/^drug\./, ''); }

  /* The sentinel for clinical-index's unphased tier. Spelled once, resolved
     at match time, so this file never hard-codes '(unphased)'. */
  var LEGACY = '\u0000legacy';

  /* ── 1 · WHICH QUESTION EACH RECORD ANSWERS ─────────────────────────────
     A PRESENTATION DECISION, NOT A CLINICAL ONE, AND WRITTEN DOWN AS ONE.

     The induction cockpit does not ask "what is the pediatric propofol dose".
     It asks "what am I giving in the hypnosis row, running an intravenous
     induction", and clinical-index.js answers that with an ORDERED list of
     phases. A pediatric record carries an indication in prose — "Induction of
     general anaesthesia" — and prose does not match a phase list.

     So the routing lives here, as an explicit table, for three reasons:
       · the clinical records stay untouched, which keeps every approval
         fingerprint in the ledger valid;
       · a reviewer can read the whole routing in one screen and see that
         suxamethonium's intubating dose is NOT offered to the RSI row;
       · a new record that nobody routed is caught by the suite rather than
         silently invisible (pediatric-resolve.test.js asserts the table and
         the catalogue hold exactly the same ids).

     `primary` says which quantity the row's dose column carries when the
     record holds both a bolus and an infusion. The other quantity is not
     discarded — it goes into the supporting line, which is where the adult
     rows already put a second fact about the same dose.                    */
  var ROUTE = {
    /* ── hypnotics ───────────────────────────────────────────────────── */
    'propofol.induction.1mo-3y':        { phases:['induction'], primary:'dose' },
    'propofol.induction.over-3y':       { phases:['induction'], primary:'dose' },
    'propofol.maintenance.infusion':    { phases:['maintenance','tiva','infusion'], primary:'infusion' },
    'propofol.procedural-sedation':     { phases:['sedation'], primary:'dose' },
    'etomidate.induction.uk':           { phases:['induction'], primary:'dose' },
    'etomidate.induction.us':           { phases:['induction'], primary:'dose' },
    'ketamine.induction.iv':            { phases:['induction'], primary:'dose' },
    'ketamine.induction.im':            { phases:['induction'], primary:'dose' },
    'ketamine.maintenance.infusion':    { phases:['maintenance','tiva','infusion'], primary:'infusion' },

    /* ── benzodiazepine ──────────────────────────────────────────────────
       The adult midazolam record is unphased and labelled Premedication, and
       the cockpit's premedication row asks ['induction','peri-induction',
       legacy]. These records join that tier rather than inventing a new one. */
    'midazolam.sedation.iv.6mo-5y':     { phases:['peri-induction','premedication',LEGACY], primary:'dose' },
    'midazolam.sedation.iv.6-12y':      { phases:['peri-induction','premedication',LEGACY], primary:'dose' },
    'midazolam.sedation.iv.12-16y':     { phases:['peri-induction','premedication',LEGACY], primary:'dose' },
    'midazolam.premed.im':              { phases:['premedication',LEGACY], primary:'dose' },
    'midazolam.sedation.infusion.preterm':     { phases:['sedation','infusion'], primary:'infusion' },
    'midazolam.sedation.infusion.term-to-6mo': { phases:['sedation','infusion'], primary:'infusion' },
    'midazolam.sedation.infusion.over-6mo':    { phases:['sedation','infusion'], primary:'infusion' },

    /* ── opioids ─────────────────────────────────────────────────────── */
    'fentanyl.intraop.2-11y':           { phases:['induction','peri-induction'], primary:'dose' },
    'fentanyl.intraop.12-17y':          { phases:['induction','peri-induction'], primary:'dose' },
    'remifentanil.maintenance.1-12y':   { phases:['maintenance','tiva','infusion','induction'], primary:'infusion' },
    'remifentanil.maintenance.birth-2mo': { phases:['maintenance','tiva','infusion'], primary:'infusion' },
    'alfentanil.induction.bolus':       { phases:['induction','peri-induction'], primary:'dose' },
    'alfentanil.maintenance.infusion':  { phases:['maintenance','tiva','infusion'], primary:'infusion' },
    /* Morphine, added 2026-12-26. Routed to peri-induction and NOT to
       'induction': the licensed indication is severe pain and pre-operative
       use by the subcutaneous or intramuscular route, which is not the
       intravenous induction question the cockpit's induction row asks. */
    'morphine.severe-pain.6-12y.uk':    { phases:['peri-induction','premedication'], primary:'dose' },

    /* The intravenous records, added 2026-12-28. Only the intraoperative
       titration answers the induction board. The recovery boluses are routed
       to 'recovery', so the drug reference shows them and the board does not
       print a ward bolus as an intraoperative dose. */
    'morphine.intraop.iv.from-1y':      { phases:['induction','peri-induction'], primary:'dose' },
    'morphine.recovery.iv.3-12mo':      { phases:['recovery'], primary:'dose' },
    'morphine.recovery.iv.from-12mo':   { phases:['recovery'], primary:'dose' },
    'morphine.infusion.iv.from-1y':     { phases:['recovery','infusion'], primary:'infusion' },

    /* ── alpha-2 ─────────────────────────────────────────────────────── */
    'dexmedetomidine.procedural.1mo-2y': { phases:['peri-induction','sedation'], primary:'dose' },
    'dexmedetomidine.procedural.2-18y':  { phases:['peri-induction','sedation'], primary:'dose' },

    /* ── neuromuscular blockers ──────────────────────────────────────────
       NOTHING HERE IS ROUTED TO 'rsi'. Both labels write the pediatric
       suxamethonium and rocuronium doses for tracheal intubation; the UK
       rocuronium SmPC says RSI is not recommended in children, and no source
       in this set states a pediatric rapid-sequence dose. The RSI row
       therefore stays withheld and says so, which is the honest answer. */
    'rocuronium.intubation.routine':    { phases:['intubation'], primary:'dose' },
    'rocuronium.maintenance.bolus':     { phases:['redose','maintenance'], primary:'dose' },
    'rocuronium.maintenance.infusion':  { phases:['maintenance','infusion'], primary:'infusion' },
    'atracurium.intubation':            { phases:['intubation'], primary:'dose' },
    'atracurium.maintenance.infusion':  { phases:['maintenance','infusion'], primary:'infusion' },
    'mivacurium.intubation.2-6mo':      { phases:['intubation'], primary:'dose' },
    'mivacurium.intubation.7mo-12y':    { phases:['intubation'], primary:'dose' },
    'mivacurium.maintenance':           { phases:['redose','maintenance','infusion'], primary:'dose' },
    /* Three intravenous bands and two intramuscular records, after the
       2026-12-26 correction: the invented 1-year boundary became the US
       label's own 6-month and 2-year bands, and the single intramuscular
       record — which carried a dose range existing in neither label — became
       one record per jurisdiction. */
    'suxamethonium.intubation.iv.infant': { phases:['intubation'], primary:'dose' },
    'suxamethonium.intubation.iv.6mo-2y': { phases:['intubation'], primary:'dose' },
    'suxamethonium.intubation.iv.child':  { phases:['intubation'], primary:'dose' },
    'suxamethonium.intubation.im.uk':     { phases:['intubation'], primary:'dose' },
    'suxamethonium.intubation.im.us':     { phases:['intubation'], primary:'dose' },

    /* ── anticholinergics ────────────────────────────────────────────── */
    'atropine.premed.iv':               { phases:['premedication','peri-induction','induction',LEGACY], primary:'dose' },
    'atropine.reversal.iv':             { phases:['reversal'], primary:'dose' },
    'atropine.bradycardia.iv':          { phases:['rescue'], primary:'dose' },
    'glycopyrrolate.premed':            { phases:['premedication','peri-induction'], primary:'dose' },
    'glycopyrrolate.intraop':           { phases:['induction'], primary:'dose' },
    'glycopyrrolate.reversal':          { phases:['reversal'], primary:'dose' },

    /* ── local anaesthetic, intravenous ──────────────────────────────── */
    'lidocaine.injection-pain.iv':      { phases:['induction','peri-induction'], primary:'dose' }
  };

  /* ── 2 · WHAT MAY BE SHOWN, AND WHERE ───────────────────────────────────
     TWO PATHS, AND THE PUBLIC SITE CANNOT REACH THE SECOND ONE.

     production  — only a record the clinical owner has approved AND published
                   renders as a dose. Today that is zero records, so on
                   anestheo.com this file changes nothing that is displayed:
                   it changes WHY a card is empty from a flat string to the
                   specific reason. When a decision is written into
                   pediatric-approvals.js the same card starts carrying the
                   number, with no code change and no redeploy of logic.

     preview     — an evidence-verified record renders as a dose, and every
                   such dose is marked DRAFT — NOT APPROVED on the card
                   itself. This path is gated on the HOSTNAME, not on a flag:
                   localhost, 127.0.0.1, ::1 and file: only. There is no query
                   parameter, cookie or localStorage key that turns it on at
                   anestheo.com, because the check never looks at one.

     The hostname test is deliberately a whitelist of exact strings. A
     suffix test ("ends with .local") is how a host called
     evil-localhost.example.com gets a draft dose.                          */
  var LOCAL_HOSTS = { 'localhost':1, '127.0.0.1':1, '::1':1, '[::1]':1, '0.0.0.0':1 };

  function previewAllowed(){
    try {
      var loc = global.location;
      if (!loc) return false;
      if (loc.protocol === 'file:') return true;
      return !!LOCAL_HOSTS[String(loc.hostname || '').toLowerCase()];
    } catch (e){ return false; }
  }

  /* An override exists for the test suite, and it is powerless off a local
     host: previewAllowed() is consulted first and nothing can bypass it.

     THE BANNER IS RAISED BY THE SAME PREDICATE THAT RELEASES THE DOSES, and
     that is deliberate. A page-level warning that is wired up separately can
     be missed — set the flag a moment after the banner's own check ran and
     you get draft numbers under no banner at all. Raising it here makes
     "draft doses are showing" and "the test banner is up" the same event,
     so the one cannot happen without the other. */
  function previewOn(){
    if (!previewAllowed()) return false;
    if (global.__PED_PREVIEW !== true) return false;
    raiseBanner();
    return true;
  }
  function raiseBanner(){
    try {
      if (typeof document === 'undefined') return;
      var bar = document.getElementById('ped-preview-bar');
      if (bar && bar.hidden){
        bar.hidden = false;
        var root = document.documentElement;
        root.setAttribute('data-ped-preview', '1');
        /* THE BAR IS FIXED, SO EVERYTHING BELOW IT HAS TO KNOW HOW TALL IT
           IS. The workstation header and the navigation are sticky at top:0
           and would slide under it on the first scroll. The height is
           measured rather than guessed because the sentence wraps to two
           lines on a narrow screen. */
        var set = function (){
          root.style.setProperty('--ped-bar-h', bar.offsetHeight + 'px');
        };
        set();
        if (global.addEventListener) global.addEventListener('resize', set);
      }
    } catch (e){}
  }
  function modeName(){ return previewOn() ? 'preview' : 'production'; }

  /* ── 3 · THE PATIENT, FROM THE CONTEXT THE PAGE ALREADY PUBLISHES ───────
     #patientContext carries age as {value, unit, years, months, days, band}
     and the weight twice: `weight` as typed and `weightUsable` as validated.
     A DOSE IS ONLY EVER COMPUTED FROM weightUsable. At 500 kg the entered
     weight is shown back to the clinician and no number is derived from it.  */
  function patientFrom(pc){
    if (!pc) return null;
    var a = pc.age || {}, an = pc.anthropometrics || {};
    var wUse = Object.prototype.hasOwnProperty.call(an, 'weightUsable')
      ? an.weightUsable : an.weight;
    var age = null;
    if (a.value != null && a.unit) age = { value:a.value, unit:a.unit };
    else if (a.years != null)     age = { value:a.years, unit:'years' };
    return {
      age: age,
      weightKg: (wUse == null ? null : Number(wUse)),
      heightCm: (an.height == null ? null : Number(an.height)),
      /* Gestational age at birth is not collected by the patient form. It is
         passed as undefined rather than guessed, so the two records defined
         by it (the midazolam neonatal sedation infusions) report
         "gestation-required" instead of being handed a default. */
      gestationWeeks: (pc.gestationWeeks == null ? undefined : pc.gestationWeeks)
    };
  }

  /* ── 4 · THE ARITHMETIC, AND ITS ONE RULE ───────────────────────────────
     A RATE STAYS A RATE. mg/kg/h and mcg/kg/min are set on a pump and are
     never multiplied out into an absolute number, which is the same rule
     renderDose() in clinical-index.js applies to the adult records. A single
     dose in mg/kg or mcg/kg becomes the amount for this patient.

     A MAXIMUM IS A CEILING ON THE COMPUTED AMOUNT, not on the rule. A 60 kg
     child on 0.1 mg/kg of midazolam computes 6 mg, which is the label's own
     stated maximum; the row says so rather than printing 6 mg as if the
     arithmetic happened to land there.                                      */
  function isRate(unit){ return /\/kg\/(min|h|hr)$/.test(String(unit || '')); }
  function perKg(unit){ return /\/kg(\/|$)/.test(String(unit || '')); }
  function baseUnit(unit){ return String(unit || '').replace(/\/kg$/, ''); }

  /* ALWAYS A STRING. fmtNum returns a number for a single value and the
     range branch concatenates, so `val` arrived at the card as a number for
     "6.8 mg" and a string for "2.6-5.1 mg". Every consumer then had to cope
     with both, and a strict comparison against one of them silently failed.
     The formatter itself is clinical-index.js's, so the two stores round
     identically; only the type is pinned here. */
  function fmt(n){
    var f = CC() && CC().fmtNum;
    if (f) return String(f(n));
    return (Math.abs(n) >= 10) ? String(Math.round(n))
                               : String(Math.round(n * 100) / 100);
  }

  /* The figure a record states, as the dose column prints it. */
  function quantityRule(q){
    if (!q) return '';
    if (q.min != null && q.max != null) return q.min + '\u2013' + q.max;
    if (q.value != null) return String(q.value);
    if (q.start != null) return String(q.start);
    /* "Up to 4 mg/kg" has a ceiling and no floor. It used to print nothing,
       so an approved record of that shape would have shown a blank dose. */
    if (q.max != null) return 'up to ' + q.max;
    return '';
  }

  /* THE RATE THIS PATIENT MAY REACH. A record can state a per-kilogram range
     and an hourly maximum; above the weight where they meet, the hourly figure
     wins, so the printed range is narrowed. Rounded DOWN, never past it. */
  function rateWithin(inf, wt){
    if (!inf || !inf.maxRate || !(wt > 0)) return inf;
    var top = Math.floor(inf.maxRate.value / wt * 10000 + 1e-6) / 10000;
    if (inf.max == null || inf.max <= top) return inf;
    var out = {}; for (var k in inf) out[k] = inf[k];
    out.max = top;
    if (out.min != null && out.min > top) out.min = top;
    if (out.start != null && out.start > top) out.start = top;
    out.limited = true;
    return out;
  }

  /* The amount for this patient, or '' when there is not one to compute. */
  function quantityAmount(q, wt, cap){
    if (!q || wt == null || !(wt > 0)) return { val:'', unit:'', capped:false };
    if (isRate(q.unit) || !perKg(q.unit)) return { val:'', unit:'', capped:false };
    var u = baseUnit(q.unit), capped = false;
    /* A ceiling in another mass unit is converted. It used to be skipped
       without a word, which is a maximum that exists only on paper. */
    var lim = null;
    if (cap && cap.value != null){
      var MCG = { mcg:1, mg:1000, g:1000000 };
      if (cap.unit === u) lim = Number(cap.value);
      else if (MCG[cap.unit] && MCG[u]) lim = Number(cap.value) * MCG[cap.unit] / MCG[u];
      else return { val:'', unit:'', capped:false };
    }
    var clamp = function (v){
      if (lim != null && v > lim){ capped = true; return lim; }
      return v;
    };
    if (q.min != null && q.max != null){
      /* WHEN THE CEILING SWALLOWS THE RANGE, THE RANGE IS GONE. Atropine at
         0.01-0.02 mg/kg with a 0.6 mg maximum computes 0.6-0.6 mg for a
         sixty-kilogram adolescent, and "0.6-0.6" is a range that is not one.
         The row prints the single figure and the supporting line says it is
         the stated maximum, so the clinician sees why it stopped. */
      var lo = fmt(clamp(q.min * wt)), hi = fmt(clamp(q.max * wt));
      return { val: (lo === hi ? lo : lo + '\u2013' + hi), unit: u, capped: capped };
    }
    if (q.value != null)
      return { val: fmt(clamp(q.value * wt)), unit: u, capped: capped };
    if (q.max != null)
      return { val: 'up to ' + fmt(clamp(q.max * wt)), unit: u, capped: capped };
    return { val:'', unit:'', capped:false };
  }

  /* ── 5 · ONE RECORD AS ONE ROW ──────────────────────────────────────────
     The shape is clinical-index.js's rowFor() shape, field for field, so no
     renderer needs a branch for where the row came from. The pediatric
     additions are namespaced (`ped`, `pedRecord`, `draft`, `pedReason`) and
     every existing consumer ignores them.                                    */
  function rowForRecord(rec, wt, primaryOverride, drug){
    var d = drug || (CC() ? CC().byId(ccId(rec.drug)) : null);
    var route = ROUTE[rec.id] || { phases:[], primary:'dose' };
    var which = primaryOverride || route.primary;
    var inf = rateWithin(rec.infusion, wt);
    var q = (which === 'infusion') ? (inf || rec.dose) : (rec.dose || inf);
    var other = (q === rec.dose) ? inf : rec.dose;

    var rule = quantityRule(q);
    var unit = q ? q.unit : '';
    var amt = quantityAmount(q, wt, rec.maxSingle);
    /* ── A DOSE STATED IN ABSOLUTE UNITS IS AN AMOUNT, NOT A RULE ───────
       "50 to 200 micrograms" is already the figure for this patient and no
       weight makes it anything else, so it goes in the amount slot and the
       rule slot stays empty. Writing it into both printed the same number
       twice on one card, in two columns that mean different things. This is
       the same split clinical-index.js makes for its absolute records. */
    var absolute = !!(q && q.basis === 'total');

    /* The supporting line: route, the figure with its basis, then every
       stated ceiling and the other quantity the record carries. Nothing is
       computed here that is not printed. */
    var bits = [];
    if (rec.route) bits.push('<b class="rt">' + rec.route + '</b>');
    if (rule) bits.push(rule + ' ' + unit);
    if (q && q.start != null && q.start !== q.value)
      bits.push('start ' + q.start + ' ' + q.unit);
    if (rec.maxSingle && rec.maxSingle.value != null)
      bits.push('maximum ' + rec.maxSingle.value + ' ' + rec.maxSingle.unit);
    if (rec.cumulative && rec.cumulative.max != null)
      bits.push('cumulative ' + rec.cumulative.max + ' ' + rec.cumulative.unit);
    if (other && quantityRule(other))
      bits.push((other === inf ? 'then ' : 'bolus ') +
                quantityRule(other) + ' ' + other.unit);
    if (inf && inf.maxRate)
      bits.push('maximum ' + inf.maxRate.value + ' ' + inf.maxRate.unit);
    if (amt.capped || (inf && inf.limited)) bits.push('at the stated maximum');

    var draft = !PR().isActionable(rec);

    return {
      id: d ? d.id : ccId(rec.drug),
      name: d ? d.name : (rec.drugLabel || rec.drug),
      val: absolute ? rule : amt.val,
      unit: absolute ? unit : amt.unit,
      klass: d ? (d.klass || '') : '',
      ind: bits.filter(Boolean).join(' \u00b7 '),
      prep: d ? d.prep : '',
      use: [rec.route, shortLabel(rec)].filter(Boolean).join(' \u00b7 '),
      duration: '',
      doseRule: (absolute || !rule) ? '' : (rule + ' ' + unit),
      aliasLine: (d && d.aliases) ? d.aliases.slice(1, 3).join(', ') : '',
      prepMain: d ? prepConcOf(d) : '', prepNote: '',
      doseNum: absolute ? '' : rule, doseUnit: absolute ? '' : unit,
      warn: d ? d.warn : '', severity: d ? d.severity : '', hi: d ? d.hi : false,
      interval: '',
      phase: route.phases.length ? phaseName(route.phases[0]) : '',
      pclass: d && CC() ? CC().classOf(d) : '',
      badge: d && CC() ? CC().classBadge(CC().classOf(d)) : '',
      withheld: false,

      /* ── the pediatric additions ──────────────────────────────────── */
      ped: true,
      pedRecord: rec.id,
      pedIndication: rec.indication,
      pedStatus: rec.status,
      pedEvidence: (rec.evidence && rec.evidence.label) || '',
      pedDilution: rec.dilution || '',
      pedNeonatal: rec.neonatal || '',
      pedWarnings: (rec.warnings || []).slice(),
      pedRegulatory: rec.regulatory || null,
      pedDerived: (q && q.derived) ? q.derived.slice() : [],
      draft: draft
    };
  }

  /* The record's indication is a sentence. A card has one line. The first
     clause is the record's own words, truncated at a clause boundary rather
     than mid-word, and the whole sentence stays on the row as pedIndication
     for any surface with room for it. */
  function shortLabel(rec){
    var s = String(rec.indication || '');
    var cut = s.indexOf(',');
    if (cut > 12 && cut < 60) s = s.slice(0, cut);
    return s;
  }
  function prepConcOf(d){
    var p = String(d.prep || '');
    var m = p.match(/^([^\u00b7]+)/);
    return m ? m[1].trim() : p;
  }
  function phaseName(p){
    if (p !== LEGACY) return p;
    return (CC() && CC().LEGACY_CONTEXT) ? CC().LEGACY_CONTEXT : '(unphased)';
  }

  /* ── 6 · WHY THERE IS NO DOSE ───────────────────────────────────────────
     The flat "Pediatric dose not reviewed" was true and said nothing. These
     are the answers this file can give instead, and each one is a fact about
     a record or about the catalogue, never a guess.                         */
  var REASON = {
    'no-records':   'No pediatric record for this drug',
    'gap':          'Pediatric dose not established',
    'unpublished':  'Pediatric dose awaiting clinical approval',
    'no-weight':    'Pediatric dose needs a usable weight',
    'no-age':       'Pediatric dose needs the age',
    'context':      'No pediatric record for this part of the case',
    'conflict':     'Overlapping pediatric records \u2014 your decision needed'
  };

  /* A record's own eligibility verdict, turned into the one line a card has
     room for. The full sentence travels on the row as pedReason. */
  function shortReason(code, rec){
    switch (code){
      case 'neonate-excluded':      return 'Not for neonates (source excludes)';
      case 'neonate-not-stated':    return 'No neonatal dose stated';
      case 'below-min-age':         return 'Below the reviewed age range';
      case 'above-max-age':         return 'Above the reviewed age range';
      case 'below-min-weight':      return 'Below the reviewed weight';
      case 'above-max-weight':      return 'Above the reviewed weight';
      case 'gestation-required':    return 'Needs gestational age at birth';
      case 'below-min-gestation':   return 'Below the reviewed gestation';
      case 'above-max-gestation':   return 'Above the reviewed gestation';
      case 'below-min-postmenstrual': return 'Below the reviewed maturity';
      case 'above-pediatric-ceiling': return 'Adult record applies';
      case 'age-required':          return REASON['no-age'];
      case 'engine-missing':        return 'Pediatric engine unavailable';
      default:
        return rec && !PR().isActionable(rec) ? REASON['unpublished']
                                              : REASON['gap'];
    }
  }

  function withheldRow(drugId, coverage, extra){
    var d = CC() ? CC().byId(drugId) : null;
    var row = {
      id: drugId, name: d ? d.name : pedKey(drugId),
      klass: d ? (d.klass || '') : '',
      aliasLine: (d && d.aliases) ? d.aliases.slice(1, 3).join(', ') : '',
      prepMain: d ? prepConcOf(d) : '', prepNote: '',
      warn: d ? d.warn : '', severity: d ? d.severity : '', hi: d ? d.hi : false,
      pclass: d && CC() ? CC().classOf(d) : '',
      badge: d && CC() ? CC().classBadge(CC().classOf(d)) : '',
      val:'', unit:'', ind:'', use:'', prep:'', duration:'',
      doseRule:'', doseNum:'', doseUnit:'', interval:'', phase:'',
      withheld: true, coverage: coverage, ped: true, draft: false
    };
    if (extra) for (var k in extra) if (extra.hasOwnProperty(k)) row[k] = extra[k];
    return row;
  }

  /* ── 7 · THE LOOKUP ─────────────────────────────────────────────────────  */
  function recordsFor(drugId){
    if (!ready()) return [];
    var key = pedKey(drugId);
    return PR().RECORDS.filter(function (r){ return r.drug === key; });
  }
  function gapsFor(drugId){
    if (!ready() || !PR().GAPS) return [];
    var key = pedKey(drugId);
    return PR().GAPS.filter(function (g){ return g.drug === key; });
  }

  /* Does this record answer any of the phases the caller asked for? An empty
     ask means "any", which is what the reference table wants. */
  function matchesPhase(rec, contexts){
    if (!contexts || !contexts.length) return true;
    var r = ROUTE[rec.id];
    if (!r) return false;                       /* unrouted: never offered */
    var legacy = (CC() && CC().LEGACY_CONTEXT) || '(unphased)';
    for (var i = 0; i < r.phases.length; i++){
      var p = r.phases[i] === LEGACY ? legacy : r.phases[i];
      if (contexts.indexOf(p) >= 0) return true;
    }
    return false;
  }
  function primaryForContexts(rec, contexts){
    var r = ROUTE[rec.id];
    if (!r || !contexts || !contexts.length) return null;
    /* Asked for maintenance or a TIVA tier, a record that holds an infusion
       answers with the infusion even when its own primary is the bolus. */
    for (var i = 0; i < contexts.length; i++){
      var c = contexts[i];
      if ((c === 'maintenance' || c === 'tiva' || c === 'infusion') && rec.infusion)
        return 'infusion';
    }
    return null;
  }

  /* Every record for this drug that this patient is eligible for, in the
     catalogue's own order. Used by the reference table, which asks "what has
     been reviewed for this patient" and wants all of it. */
  function evaluate(drugId, patient, contexts){
    var recs = recordsFor(drugId);
    var eligible = [], refused = [], offContext = 0;
    for (var i = 0; i < recs.length; i++){
      var rec = recs[i];
      if (!matchesPhase(rec, contexts)){ offContext++; continue; }
      var e = PR().recordEligibility(rec, patient);
      if (e.eligible) eligible.push({ rec:rec, elig:e });
      else refused.push({ rec:rec, elig:e });
    }
    /* ── THE INTRAVENOUS RECORD ANSWERS AN INTRAVENOUS QUESTION ─────────
       Ketamine, midazolam and suxamethonium each hold an IV record and an IM
       one, and the IM record sometimes sorts first in the catalogue. Every
       row on the induction board is an intravenous question unless it says
       otherwise, and a card that quietly offered the intramuscular figure
       would be a route error wearing the right drug's name. IV sorts first;
       the IM record still answers when no IV record covers the patient, and
       the row's own `use` field names the route either way. Stable within
       each group, so the catalogue's order is otherwise preserved. */
    var ivFirst = function (list){
      var iv = [], other = [];
      list.forEach(function (x){
        (/^IV\b/i.test(String(x.rec.route || '')) ? iv : other).push(x);
      });
      return iv.concat(other);
    };
    return { records:recs, eligible:ivFirst(eligible), refused:refused,
             offContext:offContext };
  }

  /* May this eligible record be drawn as a number right now? */
  function mayShow(rec){
    return PR().isActionable(rec) || previewOn();
  }

  /* ── WHEN TWO REVIEWED BANDS CLAIM THE SAME PATIENT ─────────────────────
     CATALOGUE ORDER IS NOT A CLINICAL DECISION, AND IT WAS MAKING ONE.

     At exactly twelve months, suxamethonium's infant record (2 mg/kg) and
     its older-child record (1 mg/kg) are BOTH eligible, because the sources
     give no boundary and the catalogue's own note says the boundary needs a
     clinical decision rather than a default. Whichever record happened to be
     written first in the file would have been handed to the card, and the
     first one is the one that gives twice the dose. The same thing happens
     at exactly twelve years for midazolam, and from ten years for etomidate,
     where the UK and US labels state different ranges for one indication.

     So an unresolved overlap is reported, not resolved. The card withholds
     and names the conflict; the reference table shows every overlapping
     record side by side with its own number, which is what a reviewer needs
     in order to settle it.

     IT SETTLES ITSELF THROUGH THE LEDGER. Only records that may be shown are
     candidates, and in production that means PUBLISHED records only — so the
     moment the clinical owner publishes one record of an overlapping pair,
     the overlap stops existing and the card carries that record's dose. The
     conflict is visible in the draft preview precisely because that is where
     the owner is making the decision.

     A ROUTE IS NOT AN OVERLAP. An IV record and an IM record for the same
     patient are two different acts, the board's rows are intravenous
     questions, and the IV record answers them — that rule is applied in
     evaluate() and is not second-guessed here.                             */
  function routeFamily(rec){
    return /^IV\b/i.test(String(rec.route || '')) ? 'IV' : String(rec.route || '');
  }
  function doseSignature(rec, contexts){
    var which = primaryForContexts(rec, contexts) ||
                ((ROUTE[rec.id] || {}).primary) || 'dose';
    var q = (which === 'infusion') ? (rec.infusion || rec.dose)
                                   : (rec.dose || rec.infusion);
    return quantityRule(q) + ' ' + (q ? q.unit : '');
  }
  function conflictsWith(lead, list, contexts){
    var fam = routeFamily(lead), sig = doseSignature(lead, contexts), out = [];
    for (var i = 0; i < list.length; i++){
      var rec = list[i];
      if (rec === lead) continue;
      if (routeFamily(rec) !== fam) continue;
      if (doseSignature(rec, contexts) === sig) continue;
      out.push(rec.id);
    }
    return out;
  }

  /* How far outside a record's stated band this patient falls, in days. A
     record with no bound in the direction that refused them sorts last. */
  var DAYS = { days:1, weeks:7, months:30.44, years:365.25 };
  /* normAge() is the engine's own unit normaliser and it accepts both the
     short forms the patient form emits ("y", "mo") and the long forms the
     records are written in ("years", "months"). Reading a.unit directly
     here silently returned null for every patient age, which made every
     band equidistant and left the ordering to file order again. */
  function ageDays(a){
    var n = a ? PE().normAge(a) : null;
    if (!n) return null;
    var f = DAYS[n.unit];
    return f ? n.value * f : null;
  }
  function bandDistance(entry, patient){
    var el = (entry.rec && entry.rec.eligibility) || {};
    var p = ageDays(patient && patient.age);
    if (p == null) return 1e9;
    var lo = ageDays(el.minAge), hi = ageDays(el.maxAge);
    if (lo != null && p < lo) return lo - p;
    if (hi != null && p > hi) return p - hi;
    return 1e8;                      /* refused for some non-age reason */
  }

  function coverageFor(drugId, patient, ev){
    /* No record at all, and the catalogue may say why. */
    if (!ev.records.length){
      var gaps = gapsFor(drugId);
      if (gaps.length)
        return { coverage:REASON['gap'], pedGap:gaps[0],
                 pedReason:gaps[0].whatIsMissing };
      return { coverage:REASON['no-records'] };
    }
    if (!patient || !patient.age)
      return { coverage:REASON['no-age'] };
    if (patient.weightKg == null || !(patient.weightKg > 0))
      return { coverage:REASON['no-weight'] };
    /* Records exist and some are eligible, but none may be shown yet. */
    if (ev.eligible.length)
      return { coverage:REASON['unpublished'],
               pedReason:ev.eligible[0].elig.reason,
               pedPending:ev.eligible.map(function (x){ return x.rec.id; }) };
    /* ── EVERY RECORD REFUSED THIS PATIENT: SAY WHICH REFUSAL IS NEAREST ──
       Mivacurium holds a 2-to-6-month band and a 7-month-to-12-year band.
       For a fifteen-year-old both say "above the reviewed age range", and
       reporting the first one in the file named the 2-to-6-month record —
       true, and the least useful of the two things that could have been
       said. The refusal that is reported is the one from the record whose
       band comes CLOSEST to this patient, so "above the reviewed age range"
       points at the band that nearly covered them. Nothing is computed from
       the loser and no record is hidden; the full list travels on the row. */
    if (ev.refused.length){
      var nearest = ev.refused.slice().sort(function (a, b){
        return bandDistance(a, patient) - bandDistance(b, patient);
      });
      var first = nearest[0];
      return { coverage:shortReason(first.elig.code, first.rec),
               pedReason:first.elig.reason,
               pedRecord:first.rec.id,
               pedCode:first.elig.code };
    }
    if (ev.offContext) return { coverage:REASON['context'] };
    return { coverage:REASON['gap'] };
  }

  /* ── WHICH STORE ANSWERS WHEN BOTH HAVE SOMETHING TO SAY ────────────────
     THIS FILE FILLS GAPS. IT DOES NOT DISPLACE A DOSE THAT IS ALREADY
     REVIEWED AND ALREADY SHOWING.

     clinical-index.js carries four pediatric records of its own — propofol
     3-16y, rocuronium, fentanyl 2-12y, glycopyrrolate — and it carries the
     adult records that a sixteen- and seventeen-year-old are served by
     today, which the clinical owner required be preserved through this
     transition. If the pediatric store overwrote every one of those with
     either a draft number or an empty coverage line, this work would have
     taken dosing coverage AWAY from the patients who had it.

     So the precedence is explicit and it has three cases:

       · the legacy store is WITHHELD here — the pediatric store answers,
         with a dose if it has one it may show, otherwise with the specific
         reason. This is the overwhelming majority of pediatric cards and it
         is what the whole exercise is for.

       · the legacy store HAS a dose and the pediatric record is PUBLISHED —
         the pediatric record wins. The owner approved a band-specific,
         source-cited record for this patient and that is the better answer.

       · the legacy store HAS a dose and the pediatric record is a draft —
         the legacy dose stands, untouched. An unapproved number never
         replaces a reviewed one, in production or in preview.

     `legacyHasDose` is the caller's own answer from clinical-index.js. This
     file never computes it, so there is no second opinion about what the
     legacy store said.                                                      */
  function row(drugId, patient, contexts, legacyHasDose){
    if (!ready() || !CC()) return null;
    if (!patient || !patient.age) return null;
    var cls = PE().classify(patient);
    if (!cls || !cls.pediatric) return null;

    var ev = evaluate(drugId, patient, contexts);
    if (!ev.records.length && !gapsFor(drugId).length) return null;

    var showable = ev.eligible.filter(function (x){ return mayShow(x.rec); })
                              .map(function (x){ return x.rec; });
    if (showable.length && patient.weightKg != null && patient.weightKg > 0){
      var lead = showable[0];
      var clash = conflictsWith(lead, showable, contexts);
      if (clash.length){
        if (legacyHasDose) return null;
        return withheldRow(drugId, REASON['conflict'], {
          pedConflict: [lead.id].concat(clash),
          pedReason: 'Two reviewed pediatric records cover this patient with ' +
                     'different doses (' + [lead.id].concat(clash).join(', ') +
                     '). The boundary between them is a clinical decision and ' +
                     'nothing here picks one.'
        });
      }
      if (legacyHasDose && !PR().isActionable(lead)) return null;
      /* AN INTRAMUSCULAR RECORD NEVER REPLACES AN EXISTING DOSE ON THIS BOARD.
         Without this, publishing the IM midazolam premedication record turned
         a 17-year-old's intravenous 1.2-2.4 mg into an intramuscular 6-9 mg
         in the same place on the same card. */
      if (legacyHasDose && routeFamily(lead).indexOf('IV') !== 0) return null;
      return rowForRecord(lead, patient.weightKg,
                          primaryForContexts(lead, contexts), CC().byId(drugId));
    }
    if (legacyHasDose) return null;
    var c = coverageFor(drugId, patient, ev);
    return withheldRow(drugId, c.coverage, c);
  }

  /* THE REFERENCE'S QUESTION: every reviewed pediatric record for this
     patient, or a single row saying why there is none. */
  function rows(drugId, patient){
    if (!ready() || !CC()) return null;
    if (!patient || !patient.age) return null;
    var cls = PE().classify(patient);
    if (!cls || !cls.pediatric) return null;

    var ev = evaluate(drugId, patient, null);
    if (!ev.records.length && !gapsFor(drugId).length) return null;

    var out = [];
    if (patient.weightKg != null && patient.weightKg > 0){
      var showable = ev.eligible.filter(function (x){ return mayShow(x.rec); })
                                .map(function (x){ return x.rec; });
      for (var i = 0; i < showable.length; i++){
        var rec = showable[i];
        var r = rowForRecord(rec, patient.weightKg, null, CC().byId(drugId));
        /* The reference shows every overlapping record WITH its number, and
           says which others claim the same patient. That is the view a
           reviewer settles the boundary from; the board withholds instead. */
        var clash = conflictsWith(rec, showable, null);
        if (clash.length) r.pedConflict = clash;
        out.push(r);
      }
    }
    if (out.length) return out;
    var c = coverageFor(drugId, patient, ev);
    return [withheldRow(drugId, c.coverage, c)];
  }

  /* WHAT IS MISSING, ACROSS THE WHOLE CATALOGUE, for a given patient. This is
     the answer to "which drugs have no pediatric dose and why", and it is
     built from the records and the documented gaps, never from an absence. */
  function missingFor(patient){
    if (!ready() || !CC()) return [];
    var out = [];
    CC().DRUGS.forEach(function (d){
      var ev = evaluate(d.id, patient, null);
      var gaps = gapsFor(d.id);
      if (!ev.records.length && !gaps.length){
        out.push({ drug:d.id, name:d.name, state:'no-record',
                   detail:'No pediatric record has been written for this drug ' +
                          'and no gap has been documented for it.' });
        return;
      }
      if (!ev.records.length){
        out.push({ drug:d.id, name:d.name, state:'documented-gap',
                   detail:gaps[0].whatIsMissing, gap:gaps[0] });
        return;
      }
      var showable = ev.eligible.filter(function (x){ return mayShow(x.rec); });
      if (showable.length){
        out.push({ drug:d.id, name:d.name, state:'covered',
                   records:showable.map(function (x){ return x.rec.id; }) });
        return;
      }
      if (ev.eligible.length){
        out.push({ drug:d.id, name:d.name, state:'awaiting-approval',
                   detail:'Records cover this patient but none is published.',
                   records:ev.eligible.map(function (x){ return x.rec.id; }) });
        return;
      }
      out.push({ drug:d.id, name:d.name, state:'out-of-band',
                 detail:(ev.refused[0] && ev.refused[0].elig.reason) || '',
                 records:ev.refused.map(function (x){ return x.rec.id; }) });
    });
    return out;
  }

  global.PediatricResolve = {
    ROUTE: ROUTE,
    REASON: REASON,
    LEGACY_MARK: LEGACY,
    ready: ready,
    ccId: ccId, pedKey: pedKey,
    previewAllowed: previewAllowed, previewOn: previewOn, mode: modeName,
    patientFrom: patientFrom,
    recordsFor: recordsFor, gapsFor: gapsFor,
    evaluate: evaluate, mayShow: mayShow,
    rowForRecord: rowForRecord, withheldRow: withheldRow,
    row: row, rows: rows, missingFor: missingFor,
    quantityAmount: quantityAmount, quantityRule: quantityRule,
    rateWithin: rateWithin
  };
})(typeof window !== 'undefined' ? window : this);
