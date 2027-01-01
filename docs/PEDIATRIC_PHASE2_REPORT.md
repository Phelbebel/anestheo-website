# Pediatric dosing engine — Phase 2 report

Branch `claude/pediatric-dosing-engine`. **Not merged, not deployed, nothing
approved, nothing live.** The induction cockpit behaves today exactly as it did
before this branch existed.

---

## 1. What state the work is in

| | |
| --- | --- |
| Proposed pediatric dose records | **42**, across 15 of the 16 induction medications |
| TIVA and TCI records | **12** (7 models, 5 manual infusions) |
| Clinician approved | **0** |
| Published / actionable in production | **0** |
| Documented gaps | **8** dose gaps, **3** TIVA gaps |
| Retrieved source documents | **31** drug labels, **10** pharmacokinetic publications |
| Automated assertions passing | **931** catalogue + **160** engine |
| Target concentrations stated anywhere | **0** |

Every record is `evidence-verified`. That means a published source was
retrieved, read, every quoted fragment appears verbatim in the document it
cites, and every figure the record asserts appears in that record's own
excerpt. It does **not** mean the dose is right for this practice. Only you
decide that.

---

## 2. How to review (§3)

Open **`docs/pediatric-review.html`** in a browser from a checkout. It lists
every record with the seventeen review fields, the source excerpt each figure
rests on, and a direct link to the retrieved document. Filter by group, drug,
decision or free text; mark each record approve, reject or ask for a
correction; then copy the generated block into `pediatric-approvals.js`.

The same table is in **`docs/PEDIATRIC_RECORD_REVIEW.md`** for reading in git.

### Why a decision carries a fingerprint

A decision names the record, you, the date, and the fingerprint of the record
*as it read when you read it*. If the record is edited afterwards — by anyone
or anything — the fingerprint stops matching, the decision stops applying, and
the record falls back to unapproved with the mismatch reported. An edited
record must be reviewed again.

This is the mechanism that keeps an automatically written dose from inheriting
a human signature. Notes and declared arithmetic sit outside the fingerprint,
so correcting wording does not void an approval; changing a dose, an age bound,
a warning, a route or a source does.

Approval and publication are two separate signed acts, so you can approve a
batch and release it when you choose.

---

## 3. What I need from you

### 3.1 Source material I could not reach

| Medication | Indication | What is needed | Why |
| --- | --- | --- | --- |
| **Morphine** | Intravenous analgesia, any pediatric age | BNFc, or your institutional pediatric monograph | **Neither retrieved label gives a pediatric intravenous dose.** The UK 10 mg/ml ampoule says use in children is not recommended; the US label says safety and effectiveness are not established. `bnfc.nice.org.uk` returns 403 to automated requests. Morphine has **no record at all** rather than an adult dose scaled down. |
| **Fentanyl** | Neonate and infant under 2 years | A pediatric anaesthesia reference | Both labels stop at 2 years. |
| **Lidocaine IV** | Under 12 years | A pediatric reference, if you use it below 12 | The SmPC states lidocaine **must not** be given intravenously below 12 years. |

### 3.2 Decisions only you can make

| Question | Why it cannot be decided from the sources |
| --- | --- |
| **Etomidate: which jurisdiction?** | The UK licenses it from 6 months; the US says not recommended below 10 years. Both are current. |
| **Propofol procedural sedation: which jurisdiction?** | The UK gives a dose from 1 month; the US recommends against it at any pediatric age. This is the widest disagreement in the catalogue. |
| **Remifentanil below 1 year: which jurisdiction?** | The US label is approved from birth with a neonatal infusion; the UK says not recommended below 1 year. |
| **Suxamethonium: where is the infant / older-child boundary?** | Both labels say "neonates and infants" against "older children" and neither defines the line. 1 year is used provisionally. The dose **doubles** below it, so the boundary is not cosmetic. |
| **Ketamine: what is the lower age bound?** | The Ketalar SmPC gives one range for "adults, elderly and children" with no lower age; the US label prints the same numbers and declines to establish them below 16 years. |
| **Alfentanil: what are "older children"?** | Rapifen gives a dose for older children without saying older than what. |

### 3.3 Local facts the application must not invent

| | |
| --- | --- |
| **Neonatal atropine** | Atropine is licensed from birth but excluded below 3 kg — a syringe minimum-volume limit, not a pharmacological one. Your neonatal concentration and dilution protocol would close it. |
| **Dexmedetomidine infusion concentration** | The record carries the dose but not the strength of the bag, so no volume can be computed or checked. |
| **Propofol and remifentanil concentrations for small children** | The UK remifentanil SmPC dilutes to 20–25 micrograms/ml for children against 50 for adults. Hanging an adult bag is a 2.5× error a pump will not catch. |
| **Minimum reliable pump rate** | 9 mg/kg/h of propofol in a 3 kg infant is 2.7 ml/h. Below about 1 ml/h many pumps deliver in pulses. The volume warning needs a real threshold, not an invented one. |
| **Pump inventory** | Make, model and software version. A model offered that the pump cannot run is a dead end; a model the pump runs under the same name with different constants is worse. |
| **Pediatric TCI target concentrations** | None are stated anywhere in this application. Without yours, TCI stays unavailable — which is the current behaviour. |

---

## 4. Coverage, before and after (§9)

Full tables in **`docs/PEDIATRIC_COVERAGE.md`**. "After" is conditional: it is
what coverage *would* become if every record were approved and published.

| Patient | Today | Proposed |
| --- | --- | --- |
| Preterm neonate, 28 weeks, 2 days | 4 doses / 3 drugs | 6 records / 3 drugs |
| Term neonate, day 10 | 4 doses / 3 drugs | 13 records / 6 drugs |
| **Infant, 2 months, 3 kg (the reported case)** | **4 doses / 3 drugs** | **20 records / 9 drugs** |
| Infant, 1 year | 4 doses / 3 drugs | 26 records / 12 drugs |
| Child, 6 years | 6 doses / 5 drugs | 27 records / 13 drugs |
| Adolescent, 16 and 17 years | 56 doses / 37 drugs | unchanged, plus 26 and 23 |
| Adult, 35 and 80 years | 56 doses / 37 drugs | **unchanged** |

### The neonatal report, separately (§9)

Three things in this catalogue run opposite to intuition and all three are
neonatal:

- **Suxamethonium is given at twice the dose** in a neonate or infant, 2 mg/kg
  against 1 mg/kg in an older child. Rounding it down by analogy would
  under-dose exactly the patient least able to tolerate a failed intubation.
- **The midazolam infusion halves below 32 weeks gestation** and carries no
  loading dose at all below 6 months. The eligibility gate now reads
  gestational age and refuses when it is absent, rather than guessing.
- **Atropine is excluded below 3 kg** by a syringe-volume limit, not by
  pharmacology. The smallest patients are excluded by the equipment.

A finding from writing this report: with no explicit rule, a 28-week preterm
neonate matched three ketamine records and two alfentanil records, because
their labels say "children" and "older children" without a lower bound. Neither
label was talking about a 1 kg preterm infant. Every record now declares
whether its source covers a neonate — covered, excluded, or not-stated — and a
neonate gets only the records that say so. Of 42 records: 23 excluded, 14
covered, 5 silent.

---

## 5. TIVA and TCI (§5)

Each model was evaluated against its own publication, retrieved by PMID.

| Model | Validated population, from its own paper | Offered |
| --- | --- | --- |
| Marsh | 30 **children**; the abstract gives no age range, and the set shipped in pumps is the adult Diprifusor set | no — ambiguous |
| Schnider | 24 healthy volunteers aged 26–81 (PD paper 25–81). No child. | no — adults only |
| Kataria | 53 healthy children aged 3–11 | no — unapproved |
| Paedfusor | validated prospectively in 29 children aged 1–15, MDPE 4.1%, MDAPE 9.7% | no — unapproved |
| Eleveld (propofol) | 1033 individuals, 27 weeks PMA to 88 years, 0.68–160 kg | no — unapproved |
| Minto | 65 healthy adults aged 20–85. No child. | no — adults only |
| Eleveld (remifentanil) | 131 individuals, 5 days to 85 years, but PD data from adults only | no — unapproved |

The table previously said Marsh was an "adult model from 16 years". The paper
it is named after is titled *Pharmacokinetic model driven infusion of propofol
in children*. That is two different claims under one name, and a reviewer has
to be shown the question rather than one answer to it.

**For the 2-month-old of 3 kg, no TCI model here is validated.** The honest
interface for that child is a manual infusion at the dose on the label, which
is what the five manual-infusion records cover.

---

## 6. The repository diff (§8)

124 files differ from `origin/main`.

| Category | Files | Note |
| --- | --- | --- |
| Site pages and `styles.css` | 60 | **Cache-token only.** Verified by diffing each file with `?v=` tokens stripped: all 60 are byte-identical to `origin/main`. `tools/stamp-assets.js` enforces one site-wide version by design. |
| Retrieved source documents | 43 | `docs/sources/` — the evidence itself, kept in the repository so a citation can be checked without network access. |
| New application code | 5 | `pediatric-engine.js`, `pediatric-records.js`, `pediatric-catalog.js`, `pediatric-tci.js`, `pediatric-approvals.js` |
| New tools | 9 | fetchers, generators, checkers and two test suites |
| New documentation | 5 | this report, the review table, the coverage report, the Phase 1 review, the evidence dossier |
| `engine.html` | 1 | 229 added / 17 removed, all from Phase 1: the input-validation banner and the TCI model panel |
| `VERSION` | 1 | |

**`clinical-index.js` is unchanged from `origin/main`.** `engine.html` is
unchanged since the Phase 1 commit and references none of the new record
files. Adult dosing is therefore untouched by construction, not only by
measurement.

No temporary files, debugging artifacts or generated scratch work is in the
diff. All working files are outside the repository.

### The two pre-existing `live-tools-shell` failures

Both reproduce **identically on `origin/main`**, with the same measurements, so
neither was caused or affected by this work. Neither assertion has been
weakened.

**Failure 1 — `...cards are compact and evenly spaced`**
`{"heights":[117,108,82,72],"maxGap":-72}`

The assertion requires every induction card to be 60–110 px tall. The
premedication row is 117 px. The cause is the lidocaine card: its context line
is the dose label *"Pre-intubation airway-reflex attenuation (off-label)"*, 51
characters, which wraps to six lines in a 122 px card. The row equalises to its
tallest card by design, so all four premedication cards are 117 px. The content
is real and the equal-height rule is intended; the 110 px cap is a hand-picked
number that the longest label in the catalogue now exceeds by 7 px.

Two honest fixes, neither applied: shorten that dose label, which is clinical
text and yours to change; or accept 117 px and move the cap, which is weakening
the assertion. Flagged for your decision.

**Failure 2 — `...and its line length is capped at a readable measure`**
`{"spanW":592,"maxWidth":"591.722px"}`

The CSS declares `.dtab-warn > span:last-child { max-width: 78ch }`. The test
asserts the rendered span is ≤ 520 px. At the warning's font, 78 ch resolves to
about 592 px. **Both the rule and the assertion were added in the same commit,
`da0217f`, and have never agreed**: 78 ch has never been ≤ 520 px at this font
size, so this assertion has never passed. 520 px corresponds to about 68 ch.

The fix is to decide which number is intended — a 78-character measure or a
520-pixel one — and make the other follow. That is a design decision, not a
test repair, so it is flagged rather than made.

### A separate harness problem

26 test files hard-code `/opt/pw-browsers/chromium-1194/chrome-linux/chrome`.
That path does not exist in a current container, so the entire browser test
suite fails to launch before running a single assertion. It is unrelated to
this work and not fixed here, but it means these suites are silently
un-runnable on a fresh checkout. A one-line shared resolver would fix all 26.

---

## 7. Remaining clinical limitations (§9)

1. **Morphine has no pediatric record.** Not an oversight; neither label gives
   one.
2. **Nothing below 1 month for propofol**, and the evidence argues for keeping
   that gap open: clearance matures very fast across the neonatal weeks, so a
   preterm and a two-week-old term neonate are not the same patient.
3. **Five records rest on sources that are silent about neonates** (ketamine
   ×3, alfentanil ×2). They are withheld from neonates rather than extended
   downwards.
4. **Six age boundaries are provisional** and marked as such in the records
   (§3.2).
5. **No dilution or concentration is assumed anywhere.** Records carry the
   label's dilution text where there is one; where there is not, the
   application computes no volume.
6. **No TCI target concentration exists**, so TCI is unavailable at every age.
7. **The global pediatric boundary in `engine.html` is still 16 years**, by
   your instruction: it does not move to 18 until per-medication eligibility
   has been tested, and 16- and 17-year-olds keep all 56 doses they have today.
   Verified at 56 / 56 / 56 for 16, 17 and 35 years.
8. **Volume warnings are not yet configurable.** They need your pump's minimum
   reliable rate and your standard concentrations (§3.3).
9. **Abstracts are not full texts.** Four TCI records ask for the full paper to
   settle a bound the abstract does not state; each says so in its own
   "what would settle it" field.
10. **Nothing has been clinically reviewed.** This is the whole point of the
    review table, and it is the largest remaining limitation by far.

---

## 8. What happens on approval

Nothing automatic. A record you approve becomes `clinician-approved` and is
still invisible. A separate, separately signed `publish` decision makes it
`published`, which is the only state any clinical surface renders. Wiring the
published records into the induction cockpit is the next piece of work and has
deliberately not been started, so that the first thing to reach the cockpit is
something you have signed.
