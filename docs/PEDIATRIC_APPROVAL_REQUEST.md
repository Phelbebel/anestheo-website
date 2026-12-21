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

Three independent things keep this content out of production, and all three
are in force:

1. `isActionable()` returns true only for `published`, and no record is even
   `clinician-approved`, let alone published.
2. **No production page loads the record store.** `pediatric-records.js`,
   `pediatric-catalog.js`, `pediatric-tci.js` and `pediatric-approvals.js`
   are loaded by exactly one file in the repository — `docs/pediatric-review.html`,
   your reviewer's worksheet. `engine.html` loads only `pediatric-engine.js`.
3. `pediatric-engine.js`, the one file production does load, **contains no
   dose for any drug at any age.** It holds classification, validation and
   unit arithmetic. `tools/pediatric-engine.test.js` asserts this
   structurally, so a dose cannot be added to it without failing the suite.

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

I have not changed the deployment, because excluding a directory from your
deploy is your call and not a thing to do quietly inside a clinical audit.
Your options, roughly in order of strength:

- exclude `docs/` from the Netlify publish directory;
- move the reviewer page out of the deployed tree entirely and open it from a
  local checkout;
- accept it as is, on the grounds that every record on the page is labelled
  *evidence-verified · not clinician approved* in the page's own chrome.

**My recommendation: do not merge until this is settled**, because it is the
only item in this audit where unapproved clinical content could become
publicly readable.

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

## 4 · Clinical assertions I changed, and why

Two, both documented here because the standing instruction is not to change an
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
