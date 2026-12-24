# Paediatric dosing — the integration working, by age group

Captured on branch `claude/pediatric-dosing-engine` against the real
`engine.html`, served from a local checkout at `http://127.0.0.1:8890`.

**Every patient in these images is synthetic test data.** Ages, weights and
heights were typed into the patient form by the capture script; no real
patient data was used, entered or stored. Nothing was fetched from Supabase —
the sandbox blocks it — so no account, case or record exists behind any of
these screens.

**Every dose in the `preview-*` images is a DRAFT.** They were captured with
the private draft preview on, which only runs on `localhost`, `127.0.0.1`,
`::1`, `0.0.0.0` and `file:` URLs. Each drafted card carries
`DRAFT · NOT APPROVED` and the page carries the amber banner across the top.
None of these doses is approved, and none of them renders on anestheo.com.

| File | Patient | What it shows |
|---|---|---|
| `preview-01-preterm-neonate-28wk.png` | 14 days, 1.1 kg, born at 28 weeks | Almost every card withheld, each with its own reason. Rocuronium reads *preterm-excluded* — the licence says **term** neonates. Suxamethonium is the one drafted dose: 2 mg/kg. |
| `preview-02-term-neonate-5d.png` | 5 days, 3.4 kg | Atropine 0.034–0.068 mg and suxamethonium 6.8 mg drafted; everything else states why not. Rocuronium asks for the gestational age the patient form does not collect. |
| `preview-03-infant-8mo.png` | 8 months, 8.5 kg | Ten drafted doses. Fentanyl and remifentanil correctly refused — *below the reviewed age range*. |
| `preview-04-toddler-2y.png` | 2 years, 12 kg | Eleven drafted doses. Dexmedetomidine takes the 2-to-under-18 record (2 mcg/kg), which is the boundary corrected on this branch. |
| `preview-05-child-6y.png` | 6 years, 20 kg | The full cockpit filled. Fentanyl, glycopyrrolate, propofol and rocuronium stay teal — those are the existing reviewed records, untouched. |
| `preview-06-schoolage-10y.png` | 10 years, 32 kg | As above at a larger weight; every number scales from the record's own figure. |
| `preview-07-adolescent-15y.png` | 15 years, 55 kg | Absolute-dose records appear (midazolam 1–2.5 mg, fentanyl 50–200 mcg, lidocaine 10–40 mg): no per-kg rule, because the label gives none. Mivacurium and remifentanil read *above the reviewed age range*. |
| `preview-08-adult-40y-unchanged.png` | 40 years, 80 kg | **No paediatric card at all.** The adult board is served entirely by the existing formulary. |
| `preview-09-phone-390-child-6y.png` | 6 years, 20 kg, 390 px | The same at phone width, banner and draft marks intact. |
| `production-02-term-neonate-5d.png` | 5 days, 3.4 kg | The same patient **as production renders them**: no banner, no draft number, and each withheld card carrying its specific reason. |
| `production-05-child-6y.png` | 6 years, 20 kg | Production. Only the four existing reviewed records carry numbers; everything else says why not. |
| `production-08-adult-40y-unchanged.png` | 40 years, 80 kg | Production, adult. Identical to the behaviour before this branch. |

Compare `production-05-child-6y.png` against `preview-05-child-6y.png` to see
exactly what approving the records would release, and compare either against
`production-08-adult-40y-unchanged.png` to see that the adult board is
untouched.
