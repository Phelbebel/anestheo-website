# Maximum dose audit, 2026-12-29

Every weight-based calculation in the adult and legacy store, the pediatric
catalogue and engine.html was checked for a maximum that exists only as text.
No clinical record was approved.

## 1. Corrected calculations

| Calculation | Enforced maximum | Source | Before | After |
|---|---|---|---|---|
| Glycopyrrolate IV, intraoperative, child | 0.1 mg | US label 83d70378-011b-4ce3-e053-2991aa0a22be, 2.3 | 0.22 mg at 55 kg | 0.1 mg |
| Glycopyrrolate IM, premedication | adult 0.4 mg, child 0.2 mg | UK SmPC, 4.2; the US label states none | 0.32 mg, child of 80 kg | 0.2 mg |
| Lidocaine, infiltration or block | 300 mg; 500 mg with adrenaline | US label 27c2e78d-d037-470d-b4fa-44c33d78f788 | 540 / 840 mg at 120 kg | 300 / 500 mg |
| Bupivacaine | 150 mg | UK SmPC, emc 5763. Other labels reach 175 mg | 240 / 360 mg at 120 kg | 150 / 150 mg |
| Levobupivacaine | 150 mg | UK SmPC, emc 101731 | 240 mg at 120 kg | 150 mg |
| Ropivacaine | 300 mg | US label cb6583ff-cde4-4280-aa5b-0bea2b844792. Infiltration row stops at 200 mg | 360 mg at 120 kg | 300 mg |
| Midazolam IV, adult premedication | 2.5 mg | US label | 4.8 mg at 120 kg | 2.5 mg |
| Etomidate | 60 mg | UK SmPC; the US label states none | 72 mg at 120 kg | 60 mg |
| Local anesthetic volumes | as above | as above | lidocaine 1% 67.5 mL at 150 kg | 30 mL |
| Calcium chloride | 1 g | US label, adults | 1500 mg at 150 kg | 1000 mg |
| Pediatric adrenaline, arrest | 1 mg | Resuscitation Council UK, January 2026 | 1100 mcg at 110 kg | 1000 mcg |
| Pediatric atropine | 0.5 mg to 11 years, 0.6 mg from 12 | Resuscitation Council UK, January 2026 | 700 mcg at 35 kg | 500 mcg |
| Pediatric defibrillation | 360 J | Resuscitation Council UK, January 2026 | 440 J at 110 kg | 360 J |
| Lipid 20% bolus | 100 mL | ASRA LAST checklist 2020 | 225 mL over 1 min at 150 kg | 100 mL over 2-3 min |
| Lipid 20% infusion above 70 kg | 250 mL over 15-20 min | ASRA LAST checklist 2020 | 37.5 mL/min at 150 kg | fixed volume |
| Morphine infusion, pediatric draft | 4 mg/h | New Zealand data sheet | 5 mg/h at 100 kg | range narrows to 0.04 mg/kg/h |

Neostigmine (5 mg) was already enforced. Local anesthetic maximums are now
rounded down; 55 kg of lidocaine used to print 248 mg against 247.5.

## 2. No absolute maximum in the sources read

Propofol, ketamine, rocuronium, suxamethonium IV, fentanyl, morphine bolus,
remifentanil, dexmedetomidine, sugammadex, thiopental, alfentanil, atracurium,
mivacurium, IV lidocaine for airway reflexes. Their text states none either.
These doses therefore keep scaling with weight.

## 3. Not covered by an enforced maximum

- Repeat-dose and 24-hour totals. The page does not track what has been given.
- Midazolam above 60 years. The label asks for less than 2.5 mg and gives no
  per-kilogram figure.
- Fluid boluses, 10-20 mL/kg. Resuscitation Council UK uses 10 mL/kg and at
  most 500 mL in children.

## 4. The 18 assertions

| Count | Cause | Resolution |
|---|---|---|
| 14 | Release stamps | 13 compare page content with stamps removed. 1 was a real defect: two founder photos carried an old stamp, now corrected |
| 1 | Documents contain "doctor-home" | Search limited to shipped files |
| 1 | Readiness moved to patientValidity() | Now also fails if any caller passes an unvalidated weight |
| 1 | `complete:` uses the validated weight | Expected text updated; ASA is still not required |
| 1 | Warning width 78ch to 68ch | Expected value updated; live-tools-shell measures the rendered width |
