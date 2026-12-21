# Paediatric dosing in Live Tools — how the records reach the cards

Branch `claude/pediatric-dosing-engine`. Written for the clinical owner's
independent verification. Nothing in this document is a clinical
recommendation; it describes the machinery and reports what it currently does.

---

## 1 · What was wrong

Phase 1 built the classifier, the validator and the infusion arithmetic.
Phase 2 built 42 evidence-verified paediatric records, the eligibility chain
and the approval ledger. **Neither was ever connected to a drug card.**

`engine.html` loaded `pediatric-engine.js` — which holds no dose for any drug
at any age, on purpose — and nothing else. `pediatric-catalog.js` was fetched
by exactly one file in the repository, the reviewer's worksheet under
`/docs/`. So every paediatric card fell through `clinical-index.js`, the
legacy formulary, which carries four paediatric records in total, and printed
`COVERAGE[WITHHELD.PAEDIATRIC]`:

> Pediatric dose not reviewed

That is the sentence you were seeing on card after card. The records were
real, the validation was real, and the application could see neither.

---

## 2 · What was added

One new file, `pediatric-resolve.js`, and four script tags in `engine.html`.

```
engine.html
  ├─ pediatric-engine.js        classification, validation, unit arithmetic (no doses)
  ├─ pediatric-records.js       the eligibility chain, the status model, the ledger
  ├─ pediatric-catalog.js       the 42 records
  ├─ pediatric-tci.js           the 12 TIVA/TCI records
  ├─ pediatric-approvals.js     YOUR signed decisions — currently empty
  ├─ clinical-index.js          the legacy formulary (byte-identical to main)
  └─ pediatric-resolve.js       the bridge
```

`pediatric-resolve.js` takes a drug id in `clinical-index.js`'s namespace
(`drug.propofol`), a validated weight and a patient, and returns **a row in
exactly the shape `clinical-index.js`'s own `rowFor()` returns**. That is why
nothing about the workstation's design changed: `tbCard()` in `induction.js`
and the drug reference table render a paediatric dose with the same markup,
the same classes and the same layout they already used for an adult one. A
card that was empty now carries a number; nothing moved.

The drug-id mapping is mechanical — `clinical-index.js` names a drug
`drug.<key>` and a paediatric record names the same drug `<key>` — and two
functions are the only places that know it.

`clinical-index.js` is **unchanged and stays unchanged**. Two stores that can
disagree about one drug is how a dose ends up rendered by the wrong one.

### Which question each record answers

The induction board does not ask "what is the paediatric propofol dose". It
asks "what am I giving in the hypnosis row, running an intravenous
induction", and `clinical-index.js` answers that with an ordered list of
*phases*. A paediatric record carries an indication in prose, and prose does
not match a phase list.

So `pediatric-resolve.js` holds an explicit routing table, one line per
record. It is a **presentation decision written down as one**, for three
reasons: the clinical records stay untouched, so every approval fingerprint
in the ledger stays valid; a reviewer can read the whole routing on one
screen; and a record nobody routed fails the suite rather than being silently
invisible. `tools/pediatric-integration.test.js` asserts that the table and
the catalogue hold exactly the same 42 ids.

Nothing is routed to `rsi`. Both labels write the paediatric suxamethonium
and rocuronium doses for tracheal intubation, the UK rocuronium SmPC says
rapid-sequence induction is not recommended in children, and no source in
this set states a paediatric RSI dose. The RSI row therefore stays withheld
and says so.

---

## 3 · Which store answers, when both have something to say

This file **fills gaps. It does not displace a dose that is already reviewed
and already showing.** `clinical-index.js` carries four paediatric records of
its own — propofol 3–16 y, rocuronium, fentanyl 2–12 y, glycopyrrolate — and
the adult records that 16- and 17-year-olds are served by today, which you
required be preserved through this transition.

| The legacy store | The paediatric record | What the card shows |
|---|---|---|
| withheld | published, eligible | **the paediatric dose** |
| withheld | evidence-verified, eligible | the specific reason in production; the drafted dose, marked, in the private preview |
| withheld | ineligible or absent | the specific reason |
| **has a dose** | published, eligible | **the paediatric dose** — you approved a band-specific record and it is the better answer |
| **has a dose** | anything unapproved | **the legacy dose, untouched** |

The last row is the important one. An unapproved number never replaces a
reviewed one, in production or in preview.

### When two reviewed records both claim the same patient

Sweeping every whole age from birth to eighteen found four places where two
paediatric records are simultaneously eligible and catalogue order was
deciding between them. At exactly twelve months that meant a child was handed
**twice** the older-child suxamethonium dose, because the infant record
happens to be written first in the file.

The application now refuses to choose. Where two same-route records cover a
patient with different doses, the card withholds and names the conflict, and
the drug reference lists each overlapping record with its own number so you
can settle it. An IV record and an IM record are not an overlap — the board's
rows are intravenous questions and the IV record answers them.

**These resolve themselves through your ledger.** Only records that may be
shown are candidates, and in production that means published records only, so
publishing one record of an overlapping pair makes the overlap stop existing.
The four cases are listed in `docs/PEDIATRIC_APPROVAL_REQUEST.md` §3d.

---

## 4 · Production and the private preview

**Production.** A record renders as a dose only when `isActionable()` is true,
which is true only for `published`, which is set only by your signed decision
in `pediatric-approvals.js`. **Today that is zero records.** So on
anestheo.com this work changes exactly one thing that is visible: a withheld
paediatric card now says *which* reason applies instead of one flat sentence.
When you approve and publish a record, the same card starts carrying its
number, with no code change.

**The private preview.** An evidence-verified record renders as a dose on a
private test host, so that you can see the system working before approving
anything. The gate is the **hostname** — `localhost`, `127.0.0.1`, `::1`,
`0.0.0.0` and `file:` only, matched against an exact list, never a suffix.
There is no query parameter, cookie or stored flag that turns it on at
anestheo.com, because the check never reads one. The opt-in flag
(`window.__PED_PREVIEW`) is powerless anywhere else; the suite asserts this
against five simulated public hostnames **with the flag set**, two of them
lookalikes (`evil-localhost.example.com`, `127.0.0.1.nip.io`).

Where the preview runs, every drafted number carries `DRAFT · NOT APPROVED`
in text on the card, in the card's accessible name, and in a `data-ped-draft`
attribute, and a non-dismissible banner sits across the top of the page. **The
banner is raised by the same predicate that releases the doses**, so a page
showing draft numbers cannot fail to be showing the banner.

### To see it yourself

```bash
git checkout claude/pediatric-dosing-engine
python3 -m http.server 8890            # from the repository root
```

Open `http://127.0.0.1:8890/engine.html`, then in the browser console:

```js
window.__PED_PREVIEW = true; location.reload();
```

Enter a synthetic patient — age, weight, height — and the induction board
fills in. Set `window.__PED_PREVIEW = false` and reload to see production
behaviour on the same patient.

Screenshots of all seven paediatric age groups, plus the production and adult
comparisons, are in `docs/pediatric-screenshots/`.

---

## 5 · Coverage today, by age group

Counted from the records themselves, for the synthetic patients used in the
screenshots. **"n records"** means n reviewed records cover that patient; what
the card prints is the first one for the question being asked. Every other
cell is the reason the records give for not covering them.

| Drug | Preterm 28 wk | Term neonate 5 d | Infant 8 mo | Toddler 2 y | Child 6 y | Child 10 y | Adolescent 15 y |
|---|---|---|---|---|---|---|---|
| Alfentanil | neonate-not-stated | neonate-not-stated | **2** | **2** | **2** | **2** | **2** |
| Atracurium | neonate-excluded | neonate-excluded | **1** | **2** | **2** | **2** | **2** |
| Atropine | below-min-weight | **3** | **3** | **3** | **3** | **3** | **3** |
| Dexmedetomidine | neonate-excluded | neonate-excluded | **1** | **1** | **1** | **1** | **1** |
| Etomidate | neonate-excluded | neonate-excluded | **1** | **1** | **1** | **2** | **2** |
| Fentanyl | neonate-excluded | neonate-excluded | below-min-age | **1** | **1** | **1** | **1** |
| Glycopyrrolate | **3** | **3** | **3** | **3** | **3** | **3** | **3** |
| Ketamine | neonate-not-stated | neonate-not-stated | **3** | **3** | **3** | **3** | **3** |
| Lidocaine (IV) | neonate-excluded | neonate-excluded | below-min-age | below-min-age | below-min-age | below-min-age | **1** |
| Midazolam | **1** | neonate-excluded · gestation-required | **3** | **3** | **3** | **3** | **3** |
| Mivacurium | neonate-excluded | neonate-excluded | **2** | **2** | **2** | **2** | above-max-age |
| **Morphine** | **no record** | **no record** | **no record** | **no record** | **no record** | **no record** | **no record** |
| Propofol | neonate-excluded | neonate-excluded | **3** | **3** | **3** | **3** | **3** |
| Remifentanil | neonate-excluded | neonate-excluded · gestation-required | below-min-age | **1** | **1** | **1** | above-max-age |
| Rocuronium | preterm-excluded | gestation-required | **3** | **3** | **3** | **3** | **3** |
| Suxamethonium | **2** | **2** | **2** | **2** | **2** | **2** | **2** |

What the reasons mean:

| Reason | On the card | Meaning |
|---|---|---|
| `neonate-excluded` | *Not for neonates (source excludes)* | the record's source explicitly excludes neonates |
| `neonate-not-stated` | *No neonatal dose stated* | the source names "children" with no floor; it is **not** read downwards |
| `below-min-age` / `above-max-age` | *Below / above the reviewed age range* | outside the record's own stated band |
| `below-min-weight` | *Below the reviewed weight* | atropine's pre-filled syringe cannot deliver below 3 kg |
| `preterm-excluded` | *Not for neonates (source excludes)* | the licence says **term** neonates |
| `gestation-required` | *Needs gestational age at birth* | the record is defined by gestational age and the patient form does not collect one — see §7 |
| no record | *Pediatric dose not established* | a documented gap, with its own entry naming what is needed |

---

## 6 · Which drugs are missing paediatric dosing, and why

Eight documented gaps. Each names the drug, the band, what is missing and
what would close it. None is a dose withheld for convenience.

1. **Morphine — any weight-based paediatric intravenous dose.** Neither
   source gives one: the UK SmPC says *"Use in children is not recommended"*
   and the US label says safety and effectiveness in paediatric patients have
   not been established. **No record was created**, because the alternative
   was to extrapolate from the adult dose. *Needs:* a paediatric IV morphine
   dose by age band including neonates, with a maximum single dose and a
   statement on cumulative dosing. BNF for Children is the obvious UK source
   and is subscription-gated — `bnfc.nice.org.uk` returned 403 to this
   session. **Supply the monograph and the record can be built from it.**

2. **Fentanyl — any dose below 2 years, neonates included.** *Needs:* a
   neonatal and infant IV dose, with preterm and term distinguished if the
   source does, and infusion guidance.

3. **Propofol — any dose below 1 month.** *Nothing is requested*: the UK SmPC
   states that clearance is considerably reduced with very high variability
   in newborns and that relative overdose could occur on doses recommended
   for older children. This gap is the correct answer, not a shortfall.

4. **Lidocaine IV — any intravenous dose below 12 years.** *Nothing is
   requested* for the injection-pain indication; the UK label is explicit
   that it must not be given intravenously under 12 years.

5. **Atropine — a presentation that can deliver the dose below 3 kg**, not a
   dose. The SmPC says the 0.5 mg/5 ml pre-filled syringe cannot deliver less
   than 0.5 ml and must not be used in neonates below 3 kg. *Needs:* the
   concentration and presentation of the atropine stocked for neonates in
   your practice, and the dilution protocol if one is used.

6. **Etomidate between 6 months and 10 years — agreement, not a number.**
   The UK licence starts at 6 months and the US at 10 years. *Needs:* a
   decision on which jurisdiction this application follows, or approval of
   both records with the bands as they stand.

7. **Suxamethonium — the age or weight at which 2 mg/kg becomes 1 mg/kg.**
   Neither label gives a boundary. *Needs:* your decision, by age or by
   weight, or a source that states one. Until then the overlap at exactly
   twelve months withholds rather than guessing (§3).

8. **Dexmedetomidine — the infusion concentration.** The 100 mcg/ml
   concentrate requires dilution and the retrieved label does not state the
   final concentration. *Needs:* the standard dilution used in your practice,
   in micrograms/ml. **No dilution is assumed anywhere in this application.**

### And 24 drugs that have no paediatric record and no documented gap either

The 42 records cover the 16 drugs of the induction cockpit. The drug
reference holds 40 drugs in all, and for these 24 the paediatric store has
nothing to say at all — so the card falls through to the legacy formulary and
reads *"Pediatric dose not reviewed"*, exactly as it did before this branch.
**That is an absence of work, not an absence of evidence**, and it is listed
here rather than dressed up as a gap entry, because a gap entry has to state
what the sources say and these have not been read.

| Group | Drugs |
|---|---|
| Reversal | Sugammadex, Sugammadex — immediate reversal, Neostigmine |
| Vasopressors (bolus) | Phenylephrine, Ephedrine, Metaraminol |
| Vasopressors (infusion) | Noradrenaline, Adrenaline, Phenylephrine, Dobutamine, Vasopressin |
| Local anaesthetics | Lidocaine, Bupivacaine, Levobupivacaine, Ropivacaine |
| Volatiles | Sevoflurane, Desflurane, Isoflurane, Nitrous oxide |
| Cardiovascular | Esmolol, Labetalol |
| Other | Thiopental, Ondansetron, Tranexamic acid |

Sugammadex, neostigmine and the local anaesthetics are the ones I would put
first in a next phase: reversal is part of every paediatric general
anaesthetic, and paediatric local-anaesthetic maximum doses are a dosing
question where getting it wrong is a toxicity event. Your standing
instruction was not to introduce new medications until the core records were
addressed, so none of this was started.

---

## 7 · Known limitations, stated rather than discovered

- **The patient form does not collect gestational age at birth.** Three
  records are defined by it — rocuronium for neonates, and the two midazolam
  neonatal sedation infusions — so for a neonate those cards report
  *"Needs gestational age at birth"* rather than a dose. The engine supports
  the field; the form has no input for it. Adding one is a small change and
  it is not in this branch, because a new patient-form field is a decision
  about your workflow.
- **`pediatric-catalog.js` is now served publicly**, because the application
  loads it. The records are inert — nothing renders them without your
  approval — but their text is readable by anyone who fetches the file. This
  is unavoidable for a static application that has to ship the data it uses.
- **A rate is never multiplied out.** mg/kg/h and mcg/kg/min are set on a
  pump and stay per-kg, so an infusion record shows its rate and no "amount
  for this patient". This matches what `clinical-index.js` does with adult
  infusion records.
- **A maximum is a ceiling on the computed amount.** Where a record states
  one, the arithmetic is capped and the supporting line says *"at the stated
  maximum"*. Where both ends of a range clamp to the same figure, the row
  prints the single figure rather than a range of one value to itself.
- **Three records' notes and bounds disagree** about whether an upper age is
  inclusive. Correcting them would widen coverage, which is a clinical act;
  they are listed in `docs/PEDIATRIC_APPROVAL_REQUEST.md` §3d for your
  decision and left as they are.

---

## 8 · How this is tested

`tools/pediatric-integration.test.js` — **179 assertions, 0 failing**. It runs
the real `engine.html` in a real browser and, for the hostname gate, loads the
same files in a sandbox against simulated public hosts.

| Group | What it asserts |
|---|---|
| A | the store reaches the page; the routing table and the catalogue hold the same 42 ids; every record maps onto a real drug; nothing is actionable |
| C | the preview is refused on five public hostnames **with the flag set**, and no dose is produced from any of them |
| I | overlapping bands withhold and name the conflict; neither of the two suxamethonium figures is printed at twelve months; IV answers where IM also matches |
| E/F | for every age group, the amount equals the record's own figure times the weight, capped where the record states a maximum — read out of the catalogue, so editing a record makes this fail rather than quietly re-render; no paediatric dose is ever printed without naming its record |
| B | in production, no draft number reaches any card at any age, the banner stays down, and no card falls back to the flat legacy string |
| D | in preview, every drafted dose carries DRAFT in text, in the attribute and in the accessible name, and names its record |
| G | the adult board carries no paediatric row at all; 16- and 17-year-olds keep their dosing coverage; no draft displaces an adult dose |
| H | a 500 kg eight-year-old produces no paediatric arithmetic, and clearing the weight clears every paediatric amount |
| J | morphine reports its documented gap at every paediatric age and prints no dose |

Three mutation probes confirmed the suite fails when the code is wrong:

| Reverted change | Failures |
|---|---|
| `previewAllowed()` made to return true everywhere | 10 |
| the `DRAFT · NOT APPROVED` marker removed from the card | 6 |
| suxamethonium's infant dose changed from 2 to 3 mg/kg | 1 (plus the catalogue suite's excerpt check) |

The rest of the battery is unchanged: `pediatric-engine` 249/0,
`pediatric-catalog` 931/0, `patient-validation` 76/0, `live-tools-shell`
286/0, `live-tools-clinical` 472/0.

Two assertions in `live-tools-clinical.test.js` were rewritten, and the
reasoning is in the file: they pinned the literal string *"Pediatric dose not
reviewed"*, which was the one sentence the legacy store had for every
paediatric withholding. Keeping them would have asserted that the application
must go on saying less than it knows. What they protect is unchanged and now
stricter — the tile keeps its place, its colour and its badge, the dose and
amount are gone, the row cannot be added to a plan, and the coverage line
**carries no digits**, so no figure can leak through the withheld path in any
wording.
