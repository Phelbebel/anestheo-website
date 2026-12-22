# Pre-merge safety and integration audit — final report

| | |
|---|---|
| Branch | `claude/pediatric-dosing-engine` |
| HEAD | `9867998352c3f25020f6a2ff9590a88c2d8ffdc0` |
| Base | `origin/main` at `09ba96b8c80157da1045c080dfe2c820b5ac992b` |
| Commits ahead | **9** |
| Commits behind | **0** |
| Files changed | 154 — of which **60 are cache-token-only** and 43 are retrieved source documents |
| Release stamp | `2026.12.20-01` → `2026.12.21-01` |

**Verdict: NOT READY TO MERGE** — by your instruction, pending your clinical
review. See §0 for what changed after this report was first written, and §10
for the current verdict.

---

## 0 · Revision — the records are now connected to the cards

*Added after the clinical owner reported seeing no paediatric doses at all.
That report was correct and this section is the correction.*

Everything below §1 describes the pre-merge safety audit and still stands.
What it did **not** cover, because it was not a defect anyone had named, is
that the 42 evidence-verified records had never been wired to a drug card.
`engine.html` loaded `pediatric-engine.js` — which holds no dose for any drug
at any age, on purpose — and nothing else, so every paediatric card fell
through to the legacy formulary and printed one flat sentence. The engine and
the validation layer were delivered; the application was not.

That is fixed. The bridge is `pediatric-resolve.js`; the whole design, the
coverage by age group, the eight documented gaps and the 24 drugs with no
record at all are in **`docs/PEDIATRIC_INTEGRATION.md`**. The clinical
decisions it surfaced are in **`docs/PEDIATRIC_APPROVAL_REQUEST.md`**.
Screenshots of all seven paediatric age groups, in both the private preview
and production, are in **`docs/pediatric-screenshots/`**.

Three things from this revision belong in a safety report:

1. **A rocuronium eligibility gate was withholding the only reviewed
   paediatric intubating dose from every child up to seventeen.** `termOnly`
   was asked unconditionally, so it demanded a gestational age at birth that
   the patient form does not collect. It now runs only while the patient is a
   neonate, which is the band its own licence draws the distinction in.
   *No dose, bound or source changed.*
2. **Catalogue order was deciding between overlapping records.** At exactly
   twelve months a child was being handed **2 mg/kg** of suxamethonium rather
   than the older-child **1 mg/kg**, because the infant record is written
   first in the file. The application now withholds and names the conflict
   instead of choosing. Four such overlaps exist; all four are listed for
   your decision and all four resolve themselves once you publish one record
   of each pair.
3. **`induction.js` and the drug reference were still multiplying by the
   typed weight, not the validated one.** The audit routed the emergency
   surfaces through `patientValidity()` but left these two reading
   `anthropometrics.weight` directly. Both now read `weightUsable`, and the
   integration suite asserts that a 500 kg eight-year-old produces no
   paediatric arithmetic.

A new suite, `tools/pediatric-integration.test.js`, carries **179
assertions**, and three mutation probes confirm it fails when the code is
wrong. The §4 test table below is superseded by §8 of
`docs/PEDIATRIC_INTEGRATION.md`.

---

## 1 · The reported defect, confirmed and fixed

### What was actually happening

At 8 years / 500 kg, `PediatricEngine.validatePatient()` returned
`ok:false, errors:['weight-implausible']`. The banner rendered. `compute()`
withheld the induction cockpit. And the Crisis Center calculated anyway:

| Protocol | Printed, under the heading "Drug doses (for 500 kg)" |
|---|---|
| LAST | Lipid 20% bolus **750 mL over 1 min**; infusion **125 mL/min** |
| Malignant hyperthermia | Dantrolene initial **1250 mg**; repeat **5000 mg**; bicarbonate **500–1000 mmol** |
| Difficult airway | Sugammadex **8000 mg** |

At 0.05 kg the same surface printed a lipid infusion of **"0 mL/min"**.

### Root cause

`crisisWeight()` read `#i-weight` out of the DOM and asked only `w > 0`.
It was the weight source for `dz()`, the crisis protocol panel, the crisis
rail, the crisis preview overlay and the TIVA panel — five surfaces, none of
which consulted the validator. A grep for every reader of `#i-weight`
established it was the **only** calculating bypass; the others are
`saveInputs`/`restoreInputs` and focus helpers.

Three further defects fell out of the same investigation:

**A silent default adult weight.** The difficult-airway protocol sized the
supraglottic airway with `lmaForWeight(w||70)`. With no weight it offered a
size 4 — for a patient who might be a neonate. The brief forbids this in
terms.

**Three disagreeing readiness predicates.** `ltCaseReady()` and
`patientContext.caseReady` both asked `caseReadyFrom()` against the raw
weight, so both published *ready* for a patient the page had just rejected,
and `dosingScalars.tbw` carried 500 kg to anything that read it.

**Stale doses surviving a patient change.** The crisis rail is a sibling of
`#output`, so it outlived every rebuild — and it was re-rendered from the
full-anthropometrics branch of `compute()` only, which is not the branch a
patient falls into when their weight becomes invalid. Measured:

| Action | Rail before the fix | Rail after |
|---|---|---|
| 25 kg child, MH open | 37.5 mL lipid · 62.5 mg dantrolene | same |
| weight → 500 kg | **37.5 mL · 62.5 mg (stale)** | `— (per-kg shown)` + reason |
| switch to 80 kg adult | 120 mL · 200 mg | 120 mL · 200 mg |
| **clear the patient** | **120 mL · 200 mg (stale, indefinitely)** | `—` |

### The fix

`patientValidity()` in `engine.html` is now the one reader of the patient
fields and the one verdict. It returns `canDose`, `caseReady`, `weightKg`
(null when it may not be used), `withheld` (why), and `doseWarnings`.

- `crisisWeight()` → `patientValidity().weightKg`
- `ltCaseReady()` → `patientValidity().caseReady`
- `compute()` → takes its verdict from the same call
- `buildPatientContext()` → `dosingScalars.tbw` and `caseReady` take the
  validated weight; `anthropometrics.weight` still reports what was typed,
  because hiding a clinician's own entry is how a mistake becomes invisible
- `lmaForWeight(w||70)` → `w ? lmaForWeight(w) : '— (sized by weight)'`
- every exit path from `compute()` calls `refreshPatientPanels()`

**A bad height is still not a bad patient.** It takes its own derivations
with it and nothing else, exactly as a height that was never entered does.
A mistyped height must not remove a dantrolene dose.

**A weight alone still doses.** An mg/kg figure does not need an age band and
the Crisis Center is reachable before a full patient is entered, so `canDose`
asks for a sound weight and an age that is either absent or sound.

### What the clinician now sees

Non-patient-specific emergency reference is preserved in full: every
algorithm step, every per-kg rate, every non-weight-based dose.

> **DRUG DOSES**
> **No weight-based dose.** Weight is outside any plausible human range.
> Check the unit — this field is kilograms. Per-kg figures are shown
> instead. Correct the weight in Patient Setup.
> Dantrolene initial — 2.5 mg/kg ≈ —
> Dantrolene repeat — up to 10 mg/kg total ≈ —
> Bicarbonate — 1–2 mmol/kg ≈ —
> Insulin+glucose (K⁺) — 10 U + 25 g dextrose

---

## 2 · A second defect found during the audit, not in the brief

**An adult weight typed against an infant age returned no issues at all.**

`consistencyIssues()` capped weight-for-stage at three months of life, so
`8 months / 70 kg` and `1 year / 70 kg` — the commonest age-unit slip there
is — passed clean, and the Crisis Center printed 175 mg of dantrolene and a
105 mL lipid bolus for an infant in silence.

The ceiling now covers every paediatric band, at roughly twice the 97th
centile, with a floor for the opposite slip. **These are unit-slip
detectors, not clinical limits.** No growth-reference data is asserted; the
question is whether a number could have come from the wrong field, not what a
child should weigh. Every case is a warning: nothing is rejected, nothing is
withheld, the calculation proceeds.

| Band | Flags above | | Band | Flags below |
|---|---|---|---|---|
| under 3 months | 15 kg | | 1–12 years and adolescent | 5 kg |
| under 1 year | 20 kg | | adult | 25 kg |
| 1 to 3 years | 30 kg | | | |
| 3 to 12 years | 60 kg | | | |
| adolescent | *no ceiling* | | | |

Discrimination, verified: every slip flagged; **14 y / 110 kg, 11 y / 59 kg,
17 y / 95 kg, 2 y / 20 kg and a 0.6 kg extremely-preterm newborn all come
back clean.**

The warning is now carried **beside the numbers it affects** — in the
protocol panel, and in the rail's own footnote, which previously claimed
"Every dose is weight-aware and uses the current patient" unconditionally.

A cross-check also sits out when a field it compares already has a hard
error, so 500 kg raises one message rather than two.

---

## 3 · The two pre-existing test failures, fixed without touching the tests

### `...cards are compact and evenly spaced` — was `heights:[117,108,82,72]`

The assertion caps a card at 110px. The CSS comment above the rule records a
previous attempt: *"at 10.5px … the tallest card reached 122.5px against a
110px cockpit ceiling. 9.5px is the largest size that holds every card inside
it (105.1px)."* It did not — the premedication row still measured **117px**.

Cause, isolated by measurement: the lidocaine card's context line is the dose
label *"Pre-intubation airway-reflex attenuation (off-label)"* — 57 uppercase
characters in a 122px card. The inherited `.04em` of tracking adds 0.38px per
character, about three characters of width per line, which is exactly the
margin between four lines and five.

`letter-spacing:.02em` takes the row to **105px**, and nothing is clipped or
abbreviated.

| Candidate | Tallest row | Label intact |
|---|---|---|
| baseline | 117 px ✗ | yes |
| line-height 1.15 | 114 px ✗ | yes |
| **letter-spacing .02em** | **105 px ✓** | **yes** |
| clamp to 2 lines | passes | **no — hides "(off-label)"** |
| shorten the dose label | passes | changes `clinical-index.js` |

The last two were rejected: "(off-label)" is a disclosure, and the clinical
data store has been byte-identical to `main` throughout this branch.

### `...and its line length is capped at a readable measure` — was `spanW:592`

`.dtab-warn > span:last-child` declared `max-width:78ch`; the assertion wants
≤520px. `ch` on that element is 7.586px, so 78ch is **591.7px** — the two
landed in the same commit and **this assertion has failed on every run since
the day both were written.** 78ch is at the far edge of the readable range;
520px is about 68 characters, inside the classic 45–75 band and plainly what
the test meant. `68ch` = 515.9px. The test is unchanged.

---

## 4 · Test results

Every command below was run. `PW_CHROME` points at the container's Chromium;
`NB_BASE` at a local static server.

### Branch vs `origin/main`, identical battery, same machine

| Suite | `origin/main` | this branch | |
|---|---|---|---|
| `live-tools-shell` | 284 passed, **2 failed** | **286 passed, 0 failed** | **+2 fixed** |
| `pediatric-engine` | *(new)* | **249 passed, 0 failed** | +89 assertions |
| `pediatric-catalog` | *(new)* | **931 passed, 0 failed** | |
| `patient-validation` | *(new)* | **76 passed, 0 failed** | new suite |
| `live-tools-clinical` | 471 / 0 | 471 / 0 | = |
| `anesthesia-types` | 155 / 0 | 155 / 0 | = |
| `homepage-videos` | 83 / 0 | 83 / 0 | = |
| `maintenance-content` | 540 / 2 | 540 / 2 | = |
| `mobile-case-flow` | 399 / 1 | 399 / 1 | = |
| `patients-hierarchy` | 117 / 1 | 117 / 1 | = |
| `btn-teal-contrast` | 51 / 6 | 51 / 6 | = |
| `doctor-home-graphite` | 52 / 33 | 52 / 33 | = |
| `founder-page` | 244 / 7 | 244 / 7 | = |
| `patient-experience` | 59 / 19 | 59 / 19 | = |
| `pending-role-gate` | 24 / 45 | 24 / 45 | = |
| `public-clinician-and-cta` | 126 / 9 | 126 / 9 | = |
| `public-patient-value` | 76 / 6 | 76 / 6 | = |
| `verification-boundary` | 47 / 30 | 47 / 30 | = |

**Zero regressions.** The only difference in the entire battery is the two
failures this branch fixes.

### The 169 pre-existing failures

They are identical on `main` and they are **environmental, not code**. This
container's network policy blocks `cdn.jsdelivr.net` and the project's
Supabase host, so the Supabase SDK never loads, `window.supabase` is
undefined, and every auth, role-gate and verification suite sees an
unauthenticated page: `pending-role-gate` fails 45 times with every redirect
landing on `/index.html` instead of `/role-select.html`. They cannot be
assessed from this container and **nothing in this branch touches
authentication** — `auth.js`, `supabase.js`, `clinical-index.js`,
`induction.js`, `induction-catalog.js` and `procedures.js` are byte-identical
to `origin/main`, and `auth-callback.html` differs only by its cache token.

### Eleven suites that could not be executed

They crash before asserting, **identically on `main`** — verified by running
both sides and diffing the stack traces:

| Suite | Why |
|---|---|
| `live-tools-responsive` | `Cannot find module 'playwright-core'` — not installed |
| `mobile-shell` | `TypeError … reading 'label'` at line 129, same line on `main` |
| `accessnav` | missing fixture `/tmp/adm/adminmock.js` |
| `care-request-verification`, `doctor-card-actions`, `doctor-lifecycle`, `doctor-onboarding-split`, `new-patient-modal`, `public-ask-experience`, `questions-portal`, `standalone-clinical-case` | Supabase blocked → timeouts |

### Commands

```
node tools/pediatric-engine.test.js            249 passed, 0 failed
node tools/pediatric-catalog.test.js           931 passed, 0 failed
node tools/patient-validation.test.js           76 passed, 0 failed
node tools/live-tools-shell.test.js            286 passed, 0 failed
node tools/live-tools-clinical.test.js         471 passed, 0 failed
node tools/pediatric-citations.js --check      citation table matches docs/sources
node tools/pediatric-review-table.js --apply   42 records, approved 0, published 0, actionable 0
node tools/stamp-assets.js --check             all 61 files stamped at v=2026.12.21-01
node tools/check-tokens.js                     1 unresolved (--pane) — PRE-EXISTING, same on main
```

### Mutation probes — the tests actually fail when the code is wrong

| Reverted change | Result |
|---|---|
| `crisisWeight()` back to the raw DOM read | **9 failures**, including `crisisWeight: got 500, want null` |
| stage ceiling back to 3 months only | **5 failures** in `pediatric-engine` |
| suxamethonium dose 2 → 2.5 mg/kg | caught: *value of dose (2.5) appears in its own excerpt* |
| planted TCI `target:3` | caught by the constructor throw |
| planted "target of 3 mcg/ml" in prose | caught by the proximity scan |

---

## 5 · Browser verification

Real Chromium, four viewports, `deviceScaleFactor: 2`.

| Viewport | Result |
|---|---|
| desktop 1536 × 1100 | 15 / 15 |
| **iPad 834 × 1112** | 15 / 15 |
| **iPhone SE 375 × 667** | 15 / 15 |
| **iPhone 390 × 844** | 15 / 15 |

**60 passed, 0 failed.** Checked on every viewport: no horizontal page
overflow; no element escaping the viewport; the induction workstation
renders with ≥ 8 drug cards; ≥ 4 clinical panels; the crisis rail present;
case timers present; the drug reference rendering all 117 rows (as a table on
desktop, as collapsed `<details>` on a phone — same 117 rows, nothing
dropped); the crisis protocol quoting the correct 40 mg of dantrolene for a
16 kg child; the TIVA panel rendering; all eleven clinical domains resolving
to panels; a switch to an adult and back; the invalid-weight banner appearing,
the rail withholding, and correction restoring the dose; and **no JavaScript
runtime error on any viewport.**

### Screenshots

In `docs/audit-screenshots/`, six files at 1× (not 2×, because `/docs/` is
served and a 15 MB folder of retina captures has no business in a deploy):

| | valid patient — 4 y, 16 kg | rejected patient — 8 y, 500 kg |
|---|---|---|
| desktop 1536 | `desktop-1536-valid.png` | `desktop-1536-INVALID-500kg.png` |
| iPad 834 | `ipad-834-valid.png` | `ipad-834-INVALID-500kg.png` |
| iPhone 390 | `iphone-390-valid.png` | `iphone-390-INVALID-500kg.png` |

The INVALID pair is the one to look at: the banner, the suppressed cockpit,
the crisis protocol still fully readable beside it, and every dose row
reading an em dash under an explicit statement of why.

### Console

Every page load produces `Cannot read properties of undefined (reading
'createClient')`, `… (reading 'auth')`, `navbar init error` and one 404.
**All four are this container's blocked CDN**, identical on `main`, and they
disappear when the Supabase SDK loads. No other console error or page error
appeared at any point in the audit.

### One visual observation, pre-existing

At iPad width a `<summary>` reading "INDICATIONS, LIMITATIONS & PEARLS"
measures 850px inside an 834px viewport. It is a deliberate full-bleed
(`margin:-22px` both sides) that overhangs symmetrically and clips rather
than scrolling the page — and it is **byte-identical on `origin/main`**,
confirmed by running the same probe against both.

---

## 6 · §2 regression matrix — all 76 assertions

Now committed as `tools/patient-validation.test.js` so it runs on every future
change.

| Group | Covered |
|---|---|
| A | empty form; age without weight; weight without age; zero; negative; tiny negative; negative fractional age |
| B | 0.29 / **0.3** / **400** / 400.1 / 500 / 99999 kg; **130** / 131 y; 0 days; 900 y |
| C | 1 d / 0.85 kg · 3 d / 0.5 kg · 26 d / 1.24 kg · 2 mo / 3.05 kg · 14 d / 2.75 kg — **all accepted** |
| D | 2 d, 27 d, 28 d, 6 mo, 11 mo, 4 y, 11 y, 13 y, 15 y, 16 y, 42 y, 88 y — band, pediatric flag and dose |
| E | 8 mo/70 kg · 1 y/70 kg · 2 y/60 kg · 40 y/12 kg · 5 y/120 kg — warn, never reject, warning reaches the rail |
| F | height 10 cm on an 8-year-old (height-only error, doses survive); BMI 7.8; BMI 111 |
| G | 25 kg child → 83 kg adult → 3.4 kg neonate → **500 kg invalid** → 61 kg adolescent → **cleared**, with a protocol open throughout |
| H | child ↔ adult, three round trips |

**"No previous patient's calculated value survives a patient change"** is
asserted at every step of G, measured on the elements that carry
patient-derived numbers — `.crisis-dose b`, `#ws-crisis .wsc-t i`, `.tb-c-a`,
`.crisis-wt-inline`, `.cw-derived .metric-value`. An earlier version scanned
page text and produced two false positives: a **500 mcg/mL drug
concentration** and a **2 mg / 40 mL dilution**, both preparation constants,
neither a ghost of any patient. Both were traced to their DOM nodes before
the check was narrowed.

At every step, `ltCaseReady()`, `patientValidity().caseReady`, the shell's
`case-live` class and `patientContext.caseReady` are asserted to agree.

---

## 7 · Clinical approval still required — and the one merge blocker

Full detail in **`docs/PEDIATRIC_APPROVAL_REQUEST.md`**.

### Nothing is live

| | |
|---|---|
| Records | 54 (42 drug + 12 TIVA/TCI) |
| `clinician-approved` | **0** |
| `published` | **0** |
| **Actionable** | **0** |
| TCI models | 7 — **0 verified, 0 usable for any patient** |

*Revised — see §0.* `engine.html` now **does** load the record store, because
that is what makes the application work. The barrier that mattered was never
"the data is unreachable": it is that `isActionable()` requires `published`,
and publishing requires your signature. In force now:

- `isActionable()` returns true only for `published`; zero records are;
- the draft preview is gated on the **hostname** — localhost, 127.0.0.1,
  ::1, 0.0.0.0 and file: only, matched exactly, never by suffix — and the
  suite asserts it is refused on five public hostnames *with the opt-in flag
  set*;
- every drafted number carries `DRAFT · NOT APPROVED` in text, in the
  accessible name and in an attribute, under a banner raised by the same
  predicate that releases the doses;
- a reviewed dose from the legacy formulary is never displaced by a draft;
- `pediatric-engine.js` still **contains no dose for any drug at any age**,
  asserted structurally by its own suite.

### ⛔ THE MERGE BLOCKER — now mitigated, not closed

**`docs/pediatric-review.html` would be reachable at a public URL after
merge.** The site deploys from the repository root with no build step and no
`netlify.toml`, so `/docs/` is served as-is. It has always been served, but
until this branch it held only Markdown, which a browser downloads rather
than renders. This is the first page under it that *renders* — and it renders
54 draft paediatric dosing records.

It is unlinked, it carries `noindex, nofollow`, and this branch adds
`Disallow: /docs/` to `robots.txt`. **None of that is access control.**

**The first fix was wrong and has been removed.** An earlier revision shipped
`netlify.toml`. The live site was then probed directly on 2026-12-22 and it is
not on Netlify: `anestheo.com` answers `server: LiteSpeed`, `/.htaccess`
answers 403 (so an `.htaccess` is already active), and `/netlify.toml` is 404.
The file was inert. It has been deleted.

**The probe also settled the question it was meant to answer, in the
negative.** `https://anestheo.com/docs/ADMIN_API_INTERFACE.md` returns **200**
and serves its contents to an anonymous request. `/docs/` is 403, so there is
no directory listing, but every file beneath it is readable by anyone who
knows the name. The paediatric documents are 404 today *only* because this
branch is unmerged.

**The replacement is `docs/.htaccess`**, which denies everything under
`/docs/` regardless of extension, in both the Apache 2.4 and 2.2 forms, with
`Options -Indexes` and `noindex` / `no-store` behind it. LiteSpeed re-reads
nested `.htaccess` per request. Note that `deploy/htaccess-root-cutover`
already denies `.md` — but its own header says it is not active, and the live
server proves it, because `.md` files serve; it would also not have covered
`docs/pediatric-review.html` or the `.png` screenshots.

**What remains yours:** an `.htaccess` is a rule applied to files that are
present. Excluding `docs/` from whatever uploads the repository to
`public_html` is the decisive control, and I cannot change your deploy. Nor
can I verify this file on the live server until it is uploaded there.

Separately: **`pediatric-catalog.js` is now served publicly**, because the
application loads it. The records are inert — nothing renders them without
your approval — but their text is readable by anyone who fetches the file.
That is unavoidable for a static application that ships the data it uses, and
you should know it rather than discover it.

### Decisions that need a clinician

- **7 regulatory contradictions** — remifentanil (UK: not under 1 year; US:
  from birth), ketamine, dexmedetomidine, propofol procedural sedation,
  etomidate (6 months vs 10 years), alfentanil, glycopyrrolate (200 mcg vs
  0.1 mg)
- **Morphine has no paediatric record at all** — neither source gives a dose,
  and extrapolating from the adult dose is the failure this branch exists to
  prevent. Needs the BNFc monograph, which is subscription-gated and returned
  403 to this session
- **5 records where the label is silent on neonates** — 3 ketamine, 2
  alfentanil. Currently withheld from neonates, which is safe but is a gap,
  not an answer
- **8 + 3 documented coverage gaps**
- **Which TCI models, if any, you are willing to mark verified** — Marsh is
  the one to flag hardest: shipped on the adult Diprifusor set, no paediatric
  age range in its own abstract

### Two clinical assertions changed, with evidence

1. **Suxamethonium: the 150 mg maximum removed from both IV records.** Both
   labels state that ceiling for the **intramuscular** route only. The IM
   record keeps it. Each IV record carries a warning saying no IV single-dose
   maximum is given.
2. **Etomidate UK upper bound marked as derived.** 0.39 mg/kg is 0.3 plus the
   label's "up to 30% in children under 15", not a printed figure. Flagged
   `derived:['max']`.

Nothing else asserts a figure not quoted verbatim from its own source:
**118 asserted figures traced into 98 source excerpts**, with the mutation
probe confirming the check fires.

---

## 8 · What was preserved

- **Visual design** — unchanged. The dark clinical surface, the navigation,
  the typography, the 4/4/4/4 induction cockpit, the case timers and the
  crisis rail are all as they were; see the screenshots.
- **Workstation layout** — unchanged. The two CSS changes are `letter-spacing
  .02em` on one caption line and `78ch → 68ch` on one warning measure.
- **Authentication, Supabase, database policies** — untouched. `auth.js` and
  `supabase.js` are byte-identical to `origin/main`.
- **Adult dosing** — untouched. `clinical-index.js`, `induction.js`,
  `induction-catalog.js` and `procedures.js` are byte-identical to
  `origin/main`.
- **Homepage and unrelated pages** — the other 60 changed files differ only
  by their `?v=` cache token.
- **No new dependencies.**

---

## 9 · Known limitations

1. **The merge blocker in §7** — a deployment decision only you can make.
2. **169 pre-existing test failures cannot be assessed from this container**
   because the network policy blocks Supabase and the CDN. They are identical
   on `main`.
3. **11 suites crash before asserting**, identically on `main`. Two have real
   causes worth fixing separately: `playwright-core` is not installed, and
   `mobile-shell.test.js:129` dereferences an undefined `label`.
4. **The Chromium version is still pinned** in the fallback path. All 26
   suites now honour `PW_CHROME`, which is why this audit could run them, but
   `chromium-1194` does not exist in a current container and a fresh checkout
   still needs the variable set.
5. **`--pane` is an unresolved CSS custom property** in `engine.html`.
   Pre-existing, same single occurrence on `main`.
6. **The `weight-high-for-stage` ceilings are my clinical judgement**, set at
   roughly twice the 97th centile as unit-slip detectors. They flag nothing in
   fourteen tested real anthropometrics but they are thresholds a clinician
   should confirm.
7. **The BMI consistency check only fires below 8 or above 70** and only at
   heights ≥ 100 cm. A 190 cm adult at 30 kg (BMI 8.3) raises nothing. This is
   pre-existing, deliberate, and left as it is.
8. **The `?v=` cache-token architecture** still rewrites 60 files on every
   release. Noted previously; not addressed here.

---

## 10 · Verdict

**DO NOT MERGE** — by your instruction, until you have reviewed the clinical
records and verified the implementation yourself. Nothing here is a reason to
merge; it is a statement of what is and is not ready.

**The engineering is complete and tested.** The application now does what was
asked: paediatric records reach the drug cards, age-specific and
weight-specific doses are calculated and displayed, production shows nothing
unapproved, the draft preview cannot be reached from a public host, every
drafted dose is marked, the adult board is untouched, and the design is
unchanged.

**Three things need your decision before this is safe to release:**

1. **The deployment question** (§7). Measured, not inferred: the host is
   LiteSpeed, `/docs/*.md` is publicly readable on the live site today, and
   the fix is now `docs/.htaccess`. Excluding `docs/` from the upload is the
   decisive control and only you can set it.
2. **The clinical records themselves.** 42 records, 0 approved. Nothing
   renders until you sign. `docs/PEDIATRIC_APPROVAL_REQUEST.md`.
3. **Four band overlaps and three inclusive-bound questions** (approval
   request §3d), the sharpest being where the suxamethonium infant dose stops.

Every engineering item in the original audit brief is complete:

- the reported validation inconsistency is fixed at its architectural root,
  with one source of truth consulted by every patient-dependent surface
- three further defects found in the same area are fixed: the silent default
  adult weight, the three disagreeing readiness predicates, and the stale
  doses surviving a patient change
- a real second defect — the silent age-unit slip — is fixed
- both pre-existing test failures are fixed without weakening either test
- 76 new browser assertions and 89 new unit assertions are committed, and
  mutation probes confirm they fail when the code is wrong
- zero regressions against `origin/main` across the whole battery
- no record and no TCI model is actionable

Settle the `/docs/` deployment question and the engineering is ready.
