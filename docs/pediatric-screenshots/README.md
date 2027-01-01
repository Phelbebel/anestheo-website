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
| `preview-01-preterm-neonate-28wk.png` | 14 days, 1.1 kg, born at 28 weeks | One drafted dose: suxamethonium 2.2 mg. Thirteen cards empty, each with its own reason. Atropine reads *Below the reviewed weight* - a presentation limit, not a clinical one. |
| `preview-02-term-neonate-5d.png` | 5 days, 3 kg | Two drafted doses: atropine 0.03-0.06 mg and suxamethonium 6 mg. Twelve empty. Morphine reads *Pediatric dose not established*, which is the licensed position in both jurisdictions. |
| `preview-03-infant-6mo.png` | 6 months, 7 kg | Ten drafted doses. Suxamethonium shows 7-14 mg from the 6-months-to-2-years band added on 2026-12-26. Fentanyl, remifentanil and lidocaine refused as below the reviewed age. |
| `preview-04-toddler-2y.png` | 2 years, 12 kg | Ten drafted. Dexmedetomidine takes the 2-to-under-18 record at 2 mcg/kg; suxamethonium crosses to the 1 mg/kg older-child band at exactly 2 years, which is the US label's own boundary. |
| `preview-05-child-6y.png` | 6 years, 20 kg | Nine drafted, four teal. The teal cards - glycopyrrolate, fentanyl, propofol, rocuronium - are the pre-existing reviewed records and are untouched by this branch. |
| `preview-06-child-10y.png` | 10 years, 35 kg | Eight drafted. **Etomidate is empty**: the UK record (from 6 months) and the US record (from 10 years) are both eligible at exactly 10 years and the engine refuses rather than pick one. |
| `preview-07-adolescent-15y.png` | 15 years, 55 kg | Absolute-dose records appear (midazolam 1-2.5 mg, fentanyl 50-200 mcg, lidocaine 10-40 mg): no per-kg rule, because the label gives none. Remifentanil and mivacurium read *above the reviewed age range*. |
| `preview-08-adult-40y-unchanged.png` | 40 years, 80 kg | **No draft card at all.** The adult board is served entirely by the existing formulary. |
| `preview-09-phone-390-child-6y.png` | 6 years, 20 kg, 390 px | The same at phone width, banner and draft marks intact. |
| `production-02-term-neonate-5d.png` | 5 days, 3 kg | The same patient **as production renders them**: no banner, no draft number, each withheld card carrying its specific reason. |
| `production-05-child-6y.png` | 6 years, 20 kg | Production. Only the pre-existing reviewed records carry numbers. |
| `production-08-adult-40y-unchanged.png` | 40 years, 80 kg | Production, adult. Identical to the preview image, which is the point. |

## How these were captured

Viewport screenshots, not element screenshots. The preview banner is
`position: fixed`, so an element capture composites it over whatever happens to
be under it and makes it look as though it overlaps the navigation. It does
not: measured in the live page the banner occupies 0-31 px and the navbar
begins below it, with `--ped-bar-h` set to 31 px. An earlier set of images in
this directory had that artefact and was replaced.

The PNGs are quantised to a 256-colour palette. These are flat dark-UI
screenshots whose palette is small to begin with, so the text stays sharp; the
set went from 20 MB to 2.5 MB, which is why it can live in the repository at
all. The previous set was deleted for size.

Re-create them with the capture script against a local server on port 8890.
`docs/` is excluded from the deployment package, so none of this ships.
