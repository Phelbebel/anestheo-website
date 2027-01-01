# Paediatric dosing records — what needs your clinical decision

Branch `claude/pediatric-dosing-engine`. Generated as part of the pre-merge
safety audit. This is the **decision sheet**, not the evidence file: the full
per-record evidence, with every source excerpt quoted verbatim, is in
`docs/PEDIATRIC_RECORD_REVIEW.md` (157 KB) and the interactive version with
approve / reject / correct controls is `docs/pediatric-review.html`.

Nothing here is live. Verified against the loaded store on
2026-12-21:

| | |
|---|---|
| Records in the store | **54** (42 drug records + 12 TIVA/TCI records) |
| Status `evidence-verified` | 54 |
| Status `clinician-approved` | **0** |
| Status `published` | **0** |
| **Actionable in the application** | **0** |
| Decisions in the approval ledger | 0 |
| TCI models | 7, of which **0 verified** and **0 usable for any patient** |

### What changed since the last version of this sheet

**The records are now connected to Live Tools.** Until this revision,
`engine.html` loaded `pediatric-engine.js` and nothing else, so every
paediatric drug card read *"Pediatric dose not reviewed"* while these 42
records sat in a file the application never fetched. That was the substance
of your report that you saw no paediatric doses, and it was correct. The
bridge is `pediatric-resolve.js`; how it works is in
`docs/PEDIATRIC_INTEGRATION.md`.

So one of the three guards described here previously — *"no production page
loads the record store"* — is **deliberately gone**, because it was the thing
preventing the application from ever working. The remaining guards are
tighter than it was, and they are what now stand between a draft record and a
clinician:

1. `isActionable()` returns true only for `published`, and no record is even
   `clinician-approved`, let alone published. **Every dose on this branch is
   gated on your signature in `pediatric-approvals.js` and on nothing else.**
   On production today, zero records are actionable, so zero paediatric doses
   are rendered and the only visible change is that a withheld card now says
   *which* reason applies instead of one flat sentence.
2. The draft preview — the mode in which an evidence-verified record renders
   as a number — is gated on the **hostname**, not on a flag, a cookie or a
   query parameter: `localhost`, `127.0.0.1`, `::1`, `0.0.0.0` and `file:`
   only. There is no input that turns it on at anestheo.com, because the
   check never reads one. `tools/pediatric-integration.test.js` asserts this
   against five simulated public hostnames **with the flag set**, including
   two lookalikes (`evil-localhost.example.com`, `127.0.0.1.nip.io`).
3. Where the preview does run, every drafted number carries
   `DRAFT · NOT APPROVED` in text on the card, in the row's accessible name,
   and in a `data-ped-draft` attribute, and a non-dismissible banner sits
   across the top of the page. The banner is raised by the same predicate
   that releases the doses, so a page showing draft numbers cannot fail to be
   showing the banner.
4. `pediatric-engine.js` still **contains no dose for any drug at any age**,
   and `tools/pediatric-engine.test.js` still asserts it structurally.
5. A reviewed dose from the existing formulary is **never displaced by a
   draft**. Where `clinical-index.js` already answers with a number — which
   is what every adult patient and every 16- and 17-year-old gets, and what a
   3–16-year-old gets for propofol, rocuronium, fentanyl and glycopyrrolate —
   that answer stands untouched. A paediatric record overrides it only once
   you have published it.

---

## 1 · One deployment decision, before anything clinical

**`docs/pediatric-review.html` would be reachable at a public URL after merge.**

The site deploys from the repository root with no build step and no
`netlify.toml`, so `/docs/` is served as-is. It has always been served, but
until this branch it held only Markdown, which a browser offers as a download
rather than rendering. This is the first page under it that renders — and what
it renders is 54 draft paediatric dosing records.

It is unlinked from every page on the site, it carries
`<meta name="robots" content="noindex, nofollow">`, and this branch adds
`Disallow: /docs/` to `robots.txt`. **None of that is access control.** Anyone
with the URL can open it.

**This is now measured, not inferred, and the first attempt at a fix was
wrong.** An earlier revision of this branch shipped a `netlify.toml` that
forced a 404 for `/docs/*`. On 2026-12-22 the live site was probed directly
and it is not on Netlify:

| Request to `https://anestheo.com` | Response |
|---|---|
| `/` response header | `server: LiteSpeed` |
| `/.htaccess` | **403** — an `.htaccess` is already active there |
| `/docs/` | 403 — directory listing is off |
| `/docs/ADMIN_API_INTERFACE.md` | **200 — served in full to an anonymous request** |
| `/netlify.toml` | 404 |
| `/docs/PEDIATRIC_APPROVAL_REQUEST.md` | 404 — only because this branch is unmerged |

So `netlify.toml` protected nothing. It has been **deleted**, because an inert
file that looks like a control is worse than no file at all.

**What is true today:** every Markdown document under `/docs/` on the live
site is readable by anyone who knows or guesses its filename. The paediatric
review documents are not readable yet *only* because this branch has not
merged. On the day it merges they become readable, along with
`docs/pediatric-screenshots/`.

**The replacement is `docs/.htaccess`**, which denies every request for
anything under `/docs/` regardless of extension, in both the Apache 2.4 and
2.2 forms, with `Options -Indexes` and `noindex` / `no-store` headers behind
it. LiteSpeed reads nested `.htaccess` per request, so it applies on upload
with no restart. Note that `deploy/htaccess-root-cutover` already denies
`.md`, `.sql` and dotfiles — but its own header says it is **not active**, and
the live server proves that, because `.md` files serve. It would also not have
covered `docs/pediatric-review.html` or the `.png` screenshots.

**One thing still only you can do.** An `.htaccess` is a rule applied to files
that are present. The decisive control is for the draft clinical records and
review documents not to be in the uploaded tree at all — exclude `docs/` from
whatever copies the repository to `public_html`. I cannot change your deploy,
and I cannot verify this `.htaccess` on the live server until it is uploaded.

**Separately, and worth stating plainly:** `pediatric-catalog.js` itself is now
served publicly, because the application loads it. Anyone can fetch that file
and read the 42 records. They are inert — nothing renders them without your
approval, and every one carries `status: 'evidence-verified'` in its own data
— but the *text* of the draft records is readable by anyone who looks for it.
That is unavoidable for a static application that has to ship the data it
uses, and you should know it rather than discover it.

---

## 2 · Where the two regulators disagree with each other

These are not gaps in the evidence. They are cases where the UK SmPC and the
US prescribing information, both read in full, say materially different
things about the same drug in children. A record cannot resolve this; a
clinician has to choose which position this application takes, or whether it
presents both.

Each record below currently carries **both** figures with the disagreement
stated in its own note. None of them is approved.

| Drug | UK (emc / SmPC) | US (DailyMed) | What has to be decided |
|---|---|---|---|
| **Remifentanil** | **Not recommended below 1 year.** TCI not recommended in children at any age. | **Approved from birth.** 1–12 y: 0.25 mcg/kg/min start, 0.05–1.3 range, 1 mcg/kg bolus. Birth–2 months with 70% N₂O: 0.4 start, 0.4–1.0 range. | The sharpest conflict in the set. The US neonatal data comes from a single studied population — ASA 1–2 full-term infants ≥ 2500 g having pyloromyotomy, with atropine pretreatment. Does the application offer a neonatal remifentanil dose at all? |
| **Ketamine** | Ketalar prints **one** range for "adults, elderly and children": IV 1–4.5 mg/kg over 60 s, IM 6.5–13 mg/kg, infusion 10–45 mcg/kg/min. | **Safety and effectiveness below 16 years not established** — while printing the identical numbers. Plus a neurotoxicity warning for exposure over 3 hours in children ≤ 3 years. | Is a dose that a label prints but declines to establish an approvable paediatric dose? Three ketamine records are affected. |
| **Dexmedetomidine** | Dexdor: **"no recommendation on a posology can be made"** for 0–18 years. | **Procedural sedation licensed 1 month to < 18 years**, with explicit loading and maintenance doses. Paediatric ICU sedation *not* established. | The US licence is the broader one here, which is the reverse of the usual direction. Both paediatric records rest entirely on the US label. |
| **Propofol (procedural sedation)** | Permitted over 1 month: 1–2 mg/kg then 1.5–9 mg/kg/h. | **Not recommended at any age** for procedural sedation. | One record, `propofol.procedural-sedation`, exists only because the UK label allows it. |
| **Etomidate** | **From 6 months.** 0.3 mg/kg, plus up to 30% more under 15 years. | **From 10 years.** 0.2–0.6 mg/kg, usual 0.3. | Two records, deliberately kept separate rather than merged, because merging them would invent a consensus that does not exist. The 6-month floor and the 10-year floor cannot both be the application's answer. |
| **Alfentanil** | "Older children": bolus 10–20 mcg/kg, supplemental 5–10, infusion 0.5–2 mcg/kg/min. **"Older children" is never defined in the label.** | **Not established below 12 years.** | Both alfentanil records have no lower age bound, because the label gives none. An undefined band is not a safe band. |
| **Glycopyrrolate** | Single intraoperative dose capped at **200 mcg**. | Single dose **not to exceed 0.1 mg** — half the UK figure. | Three records affected. The per-kg figures agree (4–8 mcg/kg); only the ceiling differs, by a factor of two. |
| **Suxamethonium** | IV: **neonates and infants 2 mg/kg, older children 1 mg/kg.** IM infants 4–5 mg/kg, total IM ≤ 150 mg. | IM 3–4 mg/kg. Paediatric use reserved for emergency intubation. | The dose is *higher* in the youngest patients, which inverts the usual intuition and is worth your explicit sign-off for that reason alone. See also §4. |

---

## 3 · Where the evidence is insufficient rather than contradictory

### 3a · Morphine has no paediatric record at all

Neither source gives a paediatric dose. **No record was created.** This is
deliberate and it is the single most important thing in this document: the
alternative was to extrapolate from the adult dose, which is the specific
failure mode this whole branch exists to prevent.

Morphine is therefore the one drug of the sixteen with zero paediatric
coverage before and after. If you want paediatric morphine in the
application, it needs a source neither the emc nor DailyMed provides —
most likely the BNF for Children, which is subscription-gated and which I
could not retrieve (`bnfc.nice.org.uk` returns 403 to this session even with
the host allowed). **If you can supply the BNFc monograph for intravenous
morphine in children, I can build the record from it.**

### 3b · Five records where the label is silent on neonates

Every record now has to declare its neonatal coverage explicitly —
`covered`, `excluded` or `not-stated` — and a record whose state is
`not-stated` is **withheld from neonates and premature infants** rather than
being silently applied to them. Twenty-three records are `excluded`, fourteen
are `covered`, and these five are `not-stated`:

| Record | Why |
|---|---|
| `ketamine.induction.iv` | Ketalar's single range names "children" without a floor |
| `ketamine.induction.im` | same |
| `ketamine.maintenance.infusion` | same |
| `alfentanil.induction.bolus` | "older children", undefined |
| `alfentanil.maintenance.infusion` | same |

**Updated 2027-01-01: all five are now withheld at every age, even if approved,**
because their sources also state no lowest age. They stay withheld until the
clinical owner sets one.

These five need either a source that states the neonatal position, or your
decision to mark them `excluded` for neonates on clinical grounds. Leaving
them `not-stated` is safe — nothing is offered — but it is a gap, not an
answer.

### 3c · Eight documented coverage gaps

`PediatricRecords.GAPS` carries eight entries and `TCI_GAPS` three more, each
naming the drug, the band and the reason no record exists. They are listed in
full in `docs/PEDIATRIC_RECORD_REVIEW.md`. None of them is a dose I withheld
for convenience; each is a band the sources do not cover.

---

## 3d · Four band boundaries that only became visible once the records were on the cards

Connecting the records to a drug card asks a question a review table never
asks: **for this exact patient, which single record is the answer?** Sweeping
every whole age from birth to eighteen through the resolver found four places
where two records both claim the same patient, and file order was deciding
between them. None of these is a dose error in a record; each is a boundary
the sources leave open.

**The application now refuses to choose.** Where two records of the same route
both cover a patient with different doses, the card withholds and says
*"Overlapping pediatric records — your decision needed"*, and the drug
reference lists every overlapping record with its own number so you can
settle it. **Publishing one record of a pair makes the overlap disappear by
itself**, because only published records are candidates in production — so
these resolve through the ledger, not through code.

| Where | The two records | What each gives | Your decision |
|---|---|---|---|
| **Suxamethonium at exactly 12 months** | `…iv.infant` (birth–1 y inclusive) and `…iv.child` (from 1 y) | **2 mg/kg** vs **1 mg/kg** | The most consequential of the four: catalogue order was handing a one-year-old *twice* the older-child dose. Neither label gives a boundary — the infant record's own note says so. Where does the infant dose stop? |
| **Midazolam at exactly 12 years** | `…iv.6-12y` and `…iv.12-16y` | 0.025–0.05 mg/kg vs 1–2.5 mg total | Both labels name 12 in both bands. For a 40 kg twelve-year-old the two come out within 0.5 mg of each other, so the clinical cost is small, but the ambiguity is real. |
| **Etomidate from 10 years up** | `…induction.uk` and `…induction.us` | 0.3–0.39 mg/kg vs 0.2–0.6 mg/kg | This is §2's UK/US conflict reaching a card. From 10 years both records apply. Approving exactly one of them resolves it; approving both leaves every patient ≥ 10 y withheld. |
| **Dexmedetomidine at exactly 2 years** | `…procedural.1mo-2y` and `…procedural.2-18y` | 1.5 mcg/kg vs 2 mcg/kg | **Already corrected** — see §4, change 4. The younger record's note said "to under 2 years" while its bound was written inclusive. |

### Three more bounds whose note and whose code disagree

These are the same class of defect as the dexmedetomidine one, but correcting
them would **widen** who gets a dose, which is a clinical act and not mine to
take. They are listed for your decision and left as they are:

| Record | Note says | Bound says | Consequence today |
|---|---|---|---|
| `midazolam.sedation.iv.6mo-5y` | "to under 6 years" | max 5 years, inclusive | A 5½-year-old matches neither this record nor the 6–12 y one |
| `fentanyl.intraop.2-11y` | "to under 12 years" | max 11 years, inclusive | An 11½-year-old matches neither this nor the 12–17 y record |
| `remifentanil.maintenance.birth-2mo` | "to under 2 months" | max 2 months, inclusive | Minor: the next record starts at 1 year, so there is a deliberate gap there anyway |

Whole-year and whole-month ages are unaffected; only the fractional ages in
between fall through. Say the word and each is a one-line bound change.

---

## 4 · Clinical assertions I changed, and why

Four. All documented here because the standing instruction is not to change an
established clinical assertion without stating the reason and the evidence.

**1. Suxamethonium: the 150 mg maximum single dose was removed from both
intravenous records.** Both labels state the 150 mg ceiling for the
**intramuscular** route only. The draft records had asserted it for IV as
well, which is a limit no source gives. It is now `null` on both IV records,
each carries a warning saying that the labels give no IV single-dose maximum,
and the **intramuscular** record keeps `maxSingle: 150 mg`, which is correct.
*Evidence: the route-specific wording in both the emc SmPC and the DailyMed
label, quoted in the record's own evidence block.*

**2. Etomidate UK upper bound is marked as derived arithmetic, not a printed
figure.** `etomidate.induction.uk` gives 0.3–0.39 mg/kg. The SmPC prints 0.3
mg/kg and separately says that under 15 years a supplement of up to 30% of
the normal dose is sometimes needed. 0.39 is that arithmetic. The record
carries `derived: ['max']` so the table shows it as a calculation rather than
as a quotation, and the note states it in those words.

**3. Rocuronium's `termOnly` gate now applies only while the patient is a
neonate.** The gate was asked unconditionally, so it demanded a gestational
age at birth for *every* patient up to seventeen — and since the patient form
does not collect one, the answer was always *"Enter the gestational age at
birth"*. The only reviewed paediatric intubating dose in the set for a
school-age child was unreachable, for a question nobody was being asked. The
record's own licence reads *"term neonates (0 to 27 days), infants (28 days
to 2 months), toddlers, children and adolescents"*: the word **term**
qualifies the neonatal band and the bands above it carry no such qualifier.
A 28-week preterm neonate is still excluded by name, and a neonate with no
gestational age stated is still refused rather than assumed to be term.
*No dose, age bound or source changed. This is an eligibility gate
correction, in `pediatric-records.js`.*

**4. Dexmedetomidine `…procedural.1mo-2y` upper bound made exclusive.** Its
own note read *"From 1 month to under 2 years, per the US label"* while the
bound was written inclusive, so a patient aged exactly 2 matched both this
record and `…procedural.2-18y`, and the younger band won on file order. A
two-year-old was being offered **1.5 mcg/kg** where the US label gives
**2 mcg/kg** from 2 years. The bound is now what the note and the label
already said. *This change only ever narrows the record.*

Nothing else in the 42 records asserts a figure that is not quoted verbatim
from its own source. `tools/pediatric-catalog.test.js` traces **118 asserted
figures** back into **98 source excerpts** and fails if any figure appears
that its own excerpt does not contain; a mutation probe (changing
suxamethonium's dose from 2 to 2.5 mg/kg) confirmed the check fires.

---

## 5 · The seven TCI models

None is verified, none is usable, and none carries a target concentration.
`tci()` throws at load if a record is given a `target` or `targetRange`, and
`tools/pediatric-catalog.test.js` additionally scans the prose for a
concentration within 80 characters of a target-ish word. Both were probed with
a planted target and both caught it.

What each model's own publication actually validated:

| Model | Population in its own abstract | Verdict stored |
|---|---|---|
| Marsh (propofol) | 20 then 10 **children**, no age range given in the abstract | `unverified` |
| Schnider PK (propofol) | 24 healthy volunteers **26–81 y** | `outside-validation` |
| Schnider PD (propofol) | healthy volunteers **25–81 y** | `outside-validation` |
| Kataria (propofol) | 53 healthy **children 3–11 y** | `validated` |
| Paedfusor (propofol) | 29 children **1–15 y**; MDPE 4.1%, MDAPE 9.7% | `validated` |
| Eleveld (propofol) | 1033 individuals, **27 weeks PMA to 88 y, 0.68–160 kg** | `validated` |
| Minto (remifentanil) | 65 healthy adults **20–85 y** | `outside-validation` |
| Eleveld (remifentanil) | 131 individuals, **5 days to 85 y, 2.5–106 kg**; PD data from **adults only** | `validated` |

"Validated" here means the model's own publication studied the population —
it is **not** clinical approval and it does not make the model usable.
`tciEligibility()` returns `usable: false` for all seven regardless, because
`verified` is false on every one of them and only you can set it.

**Decision needed:** which, if any, of Kataria, Paedfusor and Eleveld you are
willing to mark `verified` for paediatric use, and in which age and weight
bands. Marsh is the one I would flag hardest: the pump set that ships it is
the adult Diprifusor set, and its abstract gives no paediatric age range at
all.

---

## 6 · How to record a decision

Either open `docs/pediatric-review.html` in a browser and use the per-record
controls, or append entries to `DECISIONS` in `pediatric-approvals.js` by
hand. A decision is refused unless it is signed, dated, and carries the
record's content fingerprint — so a record that has been edited since you
reviewed it cannot be approved by a stale decision. `approve` must precede
`publish`; `publish` alone is refused.

Run `node tools/pediatric-review-table.js --apply` to see what the ledger
would do before committing it.

**Evidence verification is not clinical approval.** Every record in this set
has had its figures traced to a source document and quoted verbatim. Not one
of them has been read by a clinician.
