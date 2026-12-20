# Pediatric dosing — root cause, gap report, and what needs your ruling

Prepared for clinical review by the clinical owner. Nothing in this document
has been approved by a clinician, and no pediatric dose record has been added
to the application.

---

## 1 · Root cause

**The eligibility logic is working correctly. The dataset is nearly empty of
pediatric records.**

That was measured, not inferred. Running the application's own
`doseEligibility()` against a patient context built exactly as `engine.html`
builds it:

| Patient | Dose records they may see | Drugs with any dose |
|---|---|---|
| Preterm neonate 1.2 kg | 4 / 63 | 3 / 40 |
| Term neonate 3 kg | 4 / 63 | 3 / 40 |
| **2-month infant 3 kg** (your report) | **4 / 63** | **3 / 40** |
| 6-month infant 7 kg | 4 / 63 | 3 / 40 |
| 1-year 10 kg | 4 / 63 | 3 / 40 |
| 3-year 15 kg | 6 / 63 | 5 / 40 |
| 6-year 20 kg | 6 / 63 | 5 / 40 |
| 10-year 35 kg | 6 / 63 | 5 / 40 |
| 16-year 60 kg | 56 / 63 | 37 / 40 |
| 35-year 75 kg | 56 / 63 | 37 / 40 |
| 80-year 65 kg | 56 / 63 | 37 / 40 |

The dataset holds **63 publishable dose records across 40 drugs**. Of those,
**58 declare `population: 'adult'` and 5 declare `paediatric`**. By
`populationClass`: 35 are class A (adult), 3 class B (paediatric), 2 class C
(age-banded), 2 class D (both), and 21 carry no class at all and are admitted
through the legacy path on their declared population — which for all 21 is
adult.

So for a two-month-old the gate returns `paediatric-not-reviewed` 56 times,
`age-not-reviewed` twice and `profile-not-reviewed` once. Every one of those
is the correct answer to the question asked. The message "Pediatric dose not
reviewed" is true.

### The eight hypotheses in your brief, tested

| Hypothesis | Verdict |
|---|---|
| Missing pediatric clinical records | **CONFIRMED — this is the cause** |
| Incorrect age classification | Not a cause. Bands resolve correctly for all 11 test profiles |
| Incorrect age-unit conversion | Not a cause. 5,776 age/boundary pairs compared; the comparator is exact within calendar units and within elapsed units, and reports cross-family comparisons as undecidable rather than guessing |
| Drug eligibility filters | Not a cause. Correct, and conservative in the right direction |
| Dose-resolution logic | Not a cause |
| Clinical record review status | Contributing, but not the cause — see §2 |
| Database schema limitations | Not a cause. The schema already supports age bands, population classes, applicability and per-dose evidence |
| Incomplete dataset/UI integration | Not a cause for dosing. Two secondary defects found and fixed — see §4 |

### One finding that was an artefact, and is worth knowing

My first pass reported propofol as having **no** coverage for anyone, adults
included. That was wrong. All three propofol records carry
`applicability.asa`, so with no ASA entered they are withheld with reason
`asa-unknown` — a gap you close in one keystroke, not a missing record. The
gap report now supplies an ASA and counts `asa-unknown` separately, because
folding it into "no pediatric record" would send a reviewer hunting for
evidence that is already in the file.

---

## 2 · Audit of existing records

Drug-level provenance across the 40 drugs: **25 `existing-unchanged`,
12 `reviewed`, 3 `proposed-unverified`**.

The five drugs with any pediatric-capable record:

| Drug | Records | Eligible for a 6-year-old | Pediatric basis |
|---|---|---|---|
| Fentanyl | 4 | 1 | class C, age band 2–12 years |
| Glycopyrrolate | 3 | 2 | class B / D |
| Rocuronium | 3 | 1 | class C |
| Sevoflurane | 4 | 1 | class C |
| Propofol | 3 | 1 | class C, age band 3–16 years |

**Nothing below three years of age has a reviewed record other than
glycopyrrolate and sevoflurane.** That is the whole of the pediatric dataset.

### Named in your brief and absent from the dataset entirely

clonidine · paracetamol · ibuprofen · ketorolac · cisatracurium · naloxone ·
flumazenil · dexamethasone · dopamine · milrinone

### Named in your brief, present, but with no dose a child may see

midazolam · lidocaine (IV and local) · atropine · remifentanil · alfentanil ·
morphine · ketamine · etomidate · dexmedetomidine · atracurium · mivacurium ·
suxamethonium · sugammadex · neostigmine · ondansetron · adrenaline ·
noradrenaline · phenylephrine · ephedrine · dobutamine · vasopressin ·
bupivacaine · levobupivacaine · ropivacaine

Regenerate this at any time:

```
node tools/pediatric-gap-report.js          # readable
node tools/pediatric-gap-report.js --json   # machine-readable
node tools/pediatric-gap-report.js --md     # markdown table
```

---

## 3 · What I could not do, and why

**I could not author the pediatric dose records.**

Every authoritative source your brief names is either subscription-only or
was refused by this environment's network policy. After the policy was
widened, the position is:

| Source | Status |
|---|---|
| DailyMed (FDA SPL) | **Reachable** |
| PubMed Central full text | **Reachable** |
| eMC (UK SmPC) | **Reachable** |
| BNF for Children | Refused by the site (403) |
| AHA / `cpr.heart.org` | Refused by the site (403) |
| Resuscitation Council UK | Not reachable |
| APA guidelines | Not reachable |
| Lexicomp, Pediatric & Neonatal Dosage Handbook, Smith's, Coté, Miller's | Subscription; not reachable and not expected to be |

I did not write records from memory. A dose recalled by a language model and
presented with a citation it did not read is indistinguishable, on screen,
from a reviewed record — and this codebase already rejects exactly that
pattern. The gate that says "Pediatric dose not reviewed" exists because
somebody decided absence is safer than a confident guess, and I did not
overrule that.

### What I did instead: an evidence dossier

`tools/pediatric-evidence-harvest.js` fetches the FDA label for each of the
40 drugs in your brief and extracts the pediatric section **verbatim**, with
the SPL set id, the publication date and a direct URL. Result:
**36 of 40 have a pediatric section; 6 say safety and effectiveness have not
been established; 2 found no label; 2 have no pediatric section.**

Output: `docs/pediatric-evidence-dossier.json`

**Read the reliability block in that file before using it.** Two things
about it matter:

- **Document selection is reliable.** It confirms the chosen label is a
  *human* prescription label by its SPL document code. This was added after
  the harvester picked a **veterinary** propofol label whose "pediatric"
  passage was about induction in sighthounds. Three animal labels are now
  rejected for propofol alone.
- **Excerpt selection is not reliable.** The excerpt is the longest passage
  under a heading matching *Pediatric (Dosage|Patients|Use)*. For rocuronium
  that lands on a pharmacodynamics table; for atropine it ran into the
  adjacent Geriatric Use section. It is a pointer into the label, never the
  dose. I stopped tuning the extractor deliberately: regex-tuning until the
  output *looks* plausible is how an unsafe dataset gets built.

A worked example of what the dossier does give you, from the propofol label:

> **8.4 Pediatric Use.** The safety and effectiveness of propofol injectable
> emulsion have been established for induction of anesthesia in pediatric
> patients aged 3 years and older and for the maintenance of anesthesia aged
> 2 months and older.

That single sentence is a sourceable basis for an age-banded record, and it
bears directly on your 2-month-old.

### Caveat you already know but the dataset must encode

An FDA label is authoritative about what a manufacturer may claim. It is
routinely silent on off-label pediatric anesthesia practice. **Absence of a
pediatric section is not evidence against use**, and a "safety and
effectiveness have not been established" statement is a regulatory fact, not
a clinical prohibition. Six drugs in the dossier carry that statement:
morphine, ibuprofen, ketorolac, ketamine, ephedrine, milrinone.

---

## 4 · What was built and is working

### `pediatric-engine.js` — classification, validation, arithmetic

Contains **no dose for any drug at any age**, by design. That is what lets it
be exhaustively unit-tested without a reviewer, and what stops a "pediatric
engine" becoming a second ungoverned formulary. A structural test asserts the
file declares no target concentration.

- **Eight life stages** per your specification, including premature neonate.
  Prematurity is derived from gestational age and reported *alongside* the
  postnatal stage, not instead of it — an ex-preterm infant at six months is
  both an older infant and ex-preterm, and a record may key on either.
  Postmenstrual age is computed where gestational age is supplied.
- **Ambiguity is reported, not guessed.** "1 month" spans 28–31 days and the
  neonate boundary is 28 days, so the stage is genuinely undecidable. The
  engine names both candidate stages and still answers the questions both
  candidates agree on (that patient is paediatric either way).
- **The comparator cannot drift from `clinical-index.js`.** A sweep compares
  both across 5,776 age/boundary pairs. Two comparators that disagree would
  put a patient in one band and their dose in another.
- **Infusion arithmetic** reduces every rate through a single canonical
  mcg/kg/min and expands it again, so a factor of 60 cannot be applied twice.
  mcg/kg/min, mcg/kg/h, mg/kg/h, mg/kg/min, ng/kg/min and units/kg/{min,h}.
  Units are never converted to a mass.
- **Nothing is assumed.** With no concentration supplied the mass rates are
  returned and `mlPerHour` is `null` with reason `concentration-required`. No
  standard bag, no usual dilution.
- **Impractical volumes are flagged, not rounded away.** A rate below
  0.5 mL/h names dilution; a bolus below 0.1 mL says it cannot be measured
  accurately. Both thresholds are pump/syringe limits, labelled as such, in
  one place for you to change.

### Patient input validation — your 15 cm infant

Two severities, and the difference is whether arithmetic may run:

- **error** — the value cannot be true of any patient. Calculation stops.
- **warning** — unusual but possible. Nothing stops.

A bad age or weight blocks everything (every dose is a rate times the weight).
A bad height is treated as a height that is not there: it takes BSA, BMI, IBW,
LBW and ABW with it and leaves dose arithmetic running on age and weight —
which is exactly what the page already did when no height was entered.

**15 cm is now rejected as an error and no longer reaches body-surface-area.**

The windows are deliberately wide. They catch unit confusion and typos, not
clinicians looking at real children.

One defect found during this work and fixed: I first rendered the banner
inside Patient Setup, which `#app.case-live:not(.pt-open)` folds away the
moment age and weight are present — so the message existed in a
`display:none` container and the clinician saw nothing. It now sits outside
that region.

### TCI model gating

A per-patient panel replacing the hardcoded prose *"Schnider / Marsh not
validated <16 y"*, which was a clinical claim inside a UI string shown
identically to every patient. Each model now reports one of four states:
`in-population`, `parameters-missing` (you can fix this — enter the height),
`outside-population` (nothing can fix this for this patient), or
`unverified-bounds` (we have not finished; it is not about the patient).

**Every model is currently `unverified-bounds` and none is offered.** I have
recorded which paper each population bound should come from and have verified
none against its source. Absence of a verified bound is not evidence the
patient is inside it. The gating branch itself is tested by temporarily
verifying one model, so the logic is proven before any real model is switched
on.

The panel also had a stale-state bug I introduced and fixed: it read
`window.patientContext`, which `compute()` does not assign until *after* the
panel markup is built, so it rendered against the previous case and printed
"No patient loaded" under a loaded patient. The patient is now passed in.

---

## 5 · Decisions I need from you

1. **The pediatric/adult boundary is 16 years, not 18.** `engine.html` sets
   `pediatric = age < 16` and classifies 16–17 as `adult`. Your specification
   says adolescent is 12–17 and adult is 18+. I did **not** change it: moving
   the boundary to 18 would withhold every adult record from 16- and
   17-year-olds, who currently get 56 of 63, and would make the reported
   problem worse rather than better. The new engine carries your 8-band
   classification for description and warnings; eligibility still uses the
   existing 16-year boundary. **Which boundary do you want for eligibility,
   and if 18, what should a 17-year-old be shown in the interim?**

2. **The hardcoded TIVA prose is still there.** The reference panel still
   reads "Schnider / Marsh not validated <16 y, use Paedfusor / Kataria" and
   "Minto not validated <12 y". Those are accurate as general guidance, but
   they are stated with more confidence than the model registry, which says
   the bounds are unverified. I did not delete them — removing a clinical
   warning is your call, not mine. **Delete them in favour of the registry,
   or verify the registry against the papers and keep both in agreement?**

3. **Practical delivery thresholds.** 0.5 mL/h minimum infusion rate and
   0.1 mL minimum measurable bolus. Engineering limits, not clinical
   recommendations. **Confirm or replace.**

4. **Plausibility windows.** Weight 0.3–400 kg hard, 2–200 kg soft; height
   25–260 cm hard, 45–220 cm soft; gestation 20–45 weeks hard. **Confirm.**

5. **Which source do you want pediatric records built from?** DailyMed, PMC
   and the eMC are reachable now. BNFc, Lexicomp, APA and the textbooks are
   not and will need either a subscription route or your transcription. **If
   you supply the rulings as clinical owner — as you did for morphine and
   dexmedetomidine — I can encode them with your attestation as the
   authority, which is faster and more honest than scraping.**

6. **Record status vocabulary.** You asked for five states (draft, evidence
   verified, clinician review pending, clinician approved, published). The
   dataset currently has three (`existing-unchanged`, `proposed-unverified`,
   `reviewed`). Extending this touches the gate that every adult dose passes
   through, so I did not do it without your sign-off. **Confirm the mapping
   and I will implement it.**

---

## 6 · Not yet done

Stated plainly, because the brief asked for all of it:

- **Pediatric dose records** — blocked on §3 and decision 5.
- **TCI population bounds** — registry built, no bound verified.
- **Pediatric airway and physiology audit** — `neoETT`, `maint421`,
  `pedsEbvPerKg`, the unified `age/2+12` depth rule and the LMA/i-gel split
  were read and are internally consistent, but I have **not** verified any of
  them against a source, so I am not reporting them as correct.
- **Crisis centre and emergency protocol audit** — not started.
- **Cisatracurium, clonidine, paracetamol, ibuprofen, ketorolac, naloxone,
  flumazenil, dexamethasone, dopamine, milrinone** — not added. Whether each
  belongs in Anestheo is a product decision.
- **Separate records per indication** — the schema supports it via `phase`
  and `applicability`; no new indication-specific records were written.

---

## 7 · Verification performed

| Check | Result |
|---|---|
| `tools/pediatric-engine.test.js` | **160 passed, 0 failed** |
| Mutation testing of that suite | 3 injected defects, all caught |
| Adult rendering vs `origin/main` | **6 adult profiles byte-identical** |
| `clinical-index.js` | **Untouched** — the dose dataset is unchanged |
| `tools/live-tools-clinical.test.js` | 471 passed, 0 failed |
| `tools/maintenance-content.test.js` | 542 passed, 0 failed |
| `tools/live-tools-shell.test.js` | 284 passed, 2 failed — **identical on `origin/main`**, sub-pixel layout measurements against a newer Chromium |

The mutation test matters more than the pass count. Three defects were
injected into the engine and each was caught: changing `Math.floor` to
`Math.round` in the comparator broke 5 assertions including the agreement
sweep; removing the factor of 60 from mcg/kg/h broke the cross-unit identity;
and removing the height bounds — the shipped defect — broke the 15 cm test.
A suite that passes against a broken build is not evidence.
