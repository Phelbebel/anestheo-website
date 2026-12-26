# PEDIATRIC CLINICAL APPROVAL TABLE, BY DRUG

Generated 2026-12-26 from pediatric-catalog.js. Do not edit by hand; regenerate.


45 records. Every one is DRAFT: none is clinician approved, none is published,
none is actionable, and none appears to a clinician in production. The ledger
in pediatric-approvals.js holds zero decisions.

TIER is computed from the record fields, not asserted:
  GREEN  two independent regulators state the figure, both license the age
         band, no derived number, no overlap, no missing concentration.
  AMBER  usable with a stated reservation.
  RED    a number no source prints. There are none.

Current: 5 GREEN, 40 AMBER, 0 RED.

Per record: APPROVE, REJECT, or CORRECT with the figure and the source.
Approving a drug wholesale is not possible by design: indications are separate
records because they carry different doses.


## Alfentanil

**1. Bolus analgesia for induction of anaesthesia, supplementing propofol or an inhalational agent** — `AMBER`  
- Age: all pediatric ages
- Dose: 10-20 mcg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC + US label   Regulatory: UK approved / US not-established-under-12-years
- Unresolved: US regulator: not-established-under-12-years; no lower age bound asserted by the source
- Record id: `alfentanil.induction.bolus`
- Decision: ______________________________

**2. Infusion to maintain analgesia during surgery in children** — `AMBER`  
- Age: all pediatric ages
- Dose: -   Maximum: none stated   Route: IV infusion
- Sources: UK SmPC (single source)   Regulatory: UK approved / US not-established-under-12-years
- Unresolved: single source (UK only); US regulator: not-established-under-12-years; no lower age bound asserted by the source
- Record id: `alfentanil.maintenance.infusion`
- Decision: ______________________________


## Atracurium

**3. Tracheal intubation and skeletal muscle relaxation during surgery** — `AMBER`  
- Age: from 1 months; neonates excluded
- Dose: 0.3-0.6 mg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC + US label   Regulatory: UK approved-from-1-month / US approved-from-1-month
- Unresolved: numeric divergence: US gives 0.3-0.4 mg/kg for 1 month-2 years under halothane; record carries 0.3-0.6
- Record id: `atracurium.intubation`
- Decision: ______________________________

**4. Maintenance of neuromuscular block by continuous infusion during long surgery** — `AMBER`  
- Age: from 2 years; neonates excluded
- Dose: 0.3-0.6 mg/kg   Maximum: none stated   Route: IV infusion
- Sources: UK SmPC + US label   Regulatory: UK approved-from-1-month / US approved-from-2-years
- Unresolved: final concentration not stated by the source
- Record id: `atracurium.maintenance.infusion`
- Decision: ______________________________


## Atropine

**5. Premedication to prevent vagal reactions at intubation and during surgical manipulation** — `AMBER`  
- Age: neonate onwards; all pediatric ages
- Dose: 0.01-0.02 mg/kg   Maximum: 0.6 mg single; up to 0.6 mg cumulative   Route: IV
- Sources: UK SmPC + US label   Regulatory: UK approved / US approved
- Unresolved: numeric divergence: UK 0.01-0.02 mg/kg max 0.6 mg vs US 0.01-0.03 mg/kg, total limit 0.03-0.04 mg/kg
- Record id: `atropine.premed.iv`
- Decision: ______________________________

**6. Limiting the muscarinic effects of neostigmine when reversing non-depolarising neuromuscular blockade** — `AMBER`  
- Age: neonate onwards; all pediatric ages
- Dose: 0.02 mg/kg   Maximum: 0.6 mg single   Route: IV
- Sources: UK SmPC (single source)   Regulatory: UK approved / US approved
- Unresolved: single source (UK only)
- Record id: `atropine.reversal.iv`
- Decision: ______________________________

**7. Haemodynamically compromising bradycardia, atrioventricular block, or cardiopulmonary resuscitation** — `AMBER`  
- Age: neonate onwards; all pediatric ages
- Dose: 0.02 mg/kg   Maximum: 0.6 mg single   Route: IV
- Sources: UK SmPC (single source)   Regulatory: UK approved / US approved
- Unresolved: single source (UK only)
- Record id: `atropine.bradycardia.iv`
- Decision: ______________________________


## Dexmedetomidine

**8. Sedation of a non-intubated patient before and during a non-invasive procedure** — `AMBER`  
- Age: 1 months to 2 years (exclusive); neonates excluded
- Dose: 1.5 mcg/kg   Maximum: none stated   Route: IV infusion
- Sources: US label + UK SmPC   Regulatory: UK no-posology-can-be-made / US approved
- Unresolved: UK regulator: no-posology-can-be-made
- Record id: `dexmedetomidine.procedural.1mo-2y`
- Decision: ______________________________

**9. Sedation of a non-intubated patient before and during a non-invasive procedure** — `AMBER`  
- Age: 2 years to 18 years (exclusive); neonates excluded
- Dose: 2 mcg/kg   Maximum: none stated   Route: IV infusion
- Sources: US label + UK SmPC   Regulatory: UK no-posology-can-be-made / US approved
- Unresolved: UK regulator: no-posology-can-be-made
- Record id: `dexmedetomidine.procedural.2-18y`
- Decision: ______________________________


## Etomidate

**10. Induction of general anaesthesia** — `AMBER`  
- Age: from 6 months; neonates excluded
- Dose: 0.3 mg/kg   Maximum: 60 mg single   Route: IV
- Sources: UK SmPC (single source)   Regulatory: UK approved-from-6-months / US not-recommended-under-10-years
- Unresolved: single source (UK only); US regulator: not-recommended-under-10-years
- Record id: `etomidate.induction.uk`
- Decision: ______________________________

**11. Induction of general anaesthesia** — `AMBER`  
- Age: from 10 years; neonates excluded
- Dose: 0.2-0.6 mg/kg   Maximum: none stated   Route: IV
- Sources: US label (single source)   Regulatory: UK approved-from-6-months / US approved-from-10-years
- Unresolved: single source (US only)
- Record id: `etomidate.induction.us`
- Decision: ______________________________


## Fentanyl

**12. Analgesia during anaesthesia, with spontaneous respiration or assisted ventilation** — `AMBER`  
- Age: 2 years to 11 years; neonates excluded
- Dose: 1-3 mcg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC + US label   Regulatory: UK approved-from-2-years / US approved-from-2-years
- Unresolved: numeric divergence: UK 1-3 mcg/kg vs US "as low as 2 to 3 mcg/kg"
- Record id: `fentanyl.intraop.2-11y`
- Decision: ______________________________

**13. Analgesia during anaesthesia** — `AMBER`  
- Age: 12 years to 17 years; neonates excluded
- Dose: 50-200 mcg   Maximum: none stated   Route: IV
- Sources: UK SmPC + UK SmPC   Regulatory: UK approved / US approved
- Unresolved: corroboration is the SAME document/jurisdiction, not independent
- Record id: `fentanyl.intraop.12-17y`
- Decision: ______________________________


## Glycopyrrolate

**14. Premedication to reduce secretions and block vagal reflexes before induction** — `AMBER`  
- Age: neonate onwards; all pediatric ages
- Dose: 4-8 mcg/kg   Maximum: 200 mcg single   Route: IV or IM
- Sources: UK SmPC + US label   Regulatory: UK approved / US approved
- Unresolved: numeric divergence: US allows up to 9 mcg/kg under 2 years; record range is 4-8
- Record id: `glycopyrrolate.premed`
- Decision: ______________________________

**15. Intraoperative treatment of a vagal reaction or excessive secretions** — `AMBER`  
- Age: neonate onwards; all pediatric ages
- Dose: 4-8 mcg/kg   Maximum: 200 mcg single   Route: IV
- Sources: UK SmPC + US label   Regulatory: UK approved / US approved
- Unresolved: numeric divergence: UK max 200 mcg vs US max 0.1 mg per single dose
- Record id: `glycopyrrolate.intraop`
- Decision: ______________________________

**16. Reversal of non-depolarising neuromuscular blockade, given with neostigmine** — `AMBER`  
- Age: neonate onwards; all pediatric ages
- Dose: 10 mcg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC (single source)   Regulatory: UK approved / US approved
- Unresolved: single source (UK only)
- Record id: `glycopyrrolate.reversal`
- Decision: ______________________________


## Ketamine

**17. Induction of anaesthesia by intermittent intravenous injection** — `AMBER`  
- Age: all pediatric ages
- Dose: 1-4.5 mg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC + US label   Regulatory: UK approved-in-children / US not-established-under-16-years
- Unresolved: US regulator: not-established-under-16-years; no lower age bound asserted by the source
- Record id: `ketamine.induction.iv`
- Decision: ______________________________

**18. Induction of anaesthesia by intramuscular injection** — `AMBER`  
- Age: all pediatric ages
- Dose: 6.5-13 mg/kg   Maximum: none stated   Route: IM
- Sources: UK SmPC + US label   Regulatory: UK approved-in-children / US not-established-under-16-years
- Unresolved: US regulator: not-established-under-16-years; final concentration not stated by the source; no lower age bound asserted by the source
- Record id: `ketamine.induction.im`
- Decision: ______________________________

**19. Maintenance of anaesthesia by continuous infusion** — `AMBER`  
- Age: all pediatric ages
- Dose: 0.5-2 mg/kg   Maximum: none stated   Route: IV infusion
- Sources: UK SmPC (single source)   Regulatory: UK approved-in-children / US not-established-under-16-years
- Unresolved: single source (UK only); US regulator: not-established-under-16-years; no lower age bound asserted by the source
- Record id: `ketamine.maintenance.infusion`
- Decision: ______________________________


## Lidocaine (intravenous)

**20. Prevention of pain on injection of another medicine** — `AMBER`  
- Age: from 12 years; neonates excluded
- Dose: 10-40 mg   Maximum: 40 mg single   Route: IV
- Sources: UK SmPC (single source)   Regulatory: UK approved-from-12-years / US no-iv-indication-on-label
- Unresolved: single source (UK only); US regulator: no-iv-indication-on-label
- Record id: `lidocaine.injection-pain.iv`
- Decision: ______________________________


## Midazolam

**21. Sedation, anxiolysis and amnesia before or during a procedure** — `GREEN`  
- Age: 6 months to 5 years; neonates excluded
- Dose: 0.05-0.1 mg/kg   Maximum: 6 mg single; up to 0.6 mg/kg cumulative   Route: IV
- Sources: US label + UK SmPC   Regulatory: UK approved / US approved
- Record id: `midazolam.sedation.iv.6mo-5y`
- Decision: ______________________________

**22. Sedation, anxiolysis and amnesia before or during a procedure** — `AMBER`  
- Age: 6 years to 12 years; neonates excluded
- Dose: 0.025-0.05 mg/kg   Maximum: 10 mg single; up to 0.4 mg/kg cumulative   Route: IV
- Sources: US label + UK SmPC   Regulatory: UK approved / US approved
- Unresolved: band overlap reproduced from the labels
- Record id: `midazolam.sedation.iv.6-12y`
- Decision: ______________________________

**23. Sedation, anxiolysis and amnesia before or during a procedure** — `GREEN`  
- Age: 12 years to 16 years; neonates excluded
- Dose: 1-2.5 mg   Maximum: 10 mg single   Route: IV
- Sources: US label + UK SmPC   Regulatory: UK approved / US approved
- Record id: `midazolam.sedation.iv.12-16y`
- Decision: ______________________________

**24. Premedication by intramuscular injection before anaesthesia** — `AMBER`  
- Age: from 6 months; neonates excluded
- Dose: 0.1-0.15 mg/kg   Maximum: 10 mg single; up to 0.5 mg/kg cumulative   Route: IM
- Sources: US label + UK SmPC   Regulatory: UK approved / US approved
- Unresolved: numeric divergence: UK 0.08-0.2 mg/kg vs US 0.1-0.15 (UK range encloses US)
- Record id: `midazolam.premed.im`
- Decision: ______________________________

**25. Continuous sedation of an intubated and ventilated neonate born before 32 weeks gestation** — `AMBER`  
- Age: neonate onwards; up to 6 months
- Dose: -   Maximum: none stated   Route: IV infusion
- Sources: UK SmPC (single source)   Regulatory: UK approved / US not-established
- Unresolved: single source (UK only); US regulator: not-established
- Record id: `midazolam.sedation.infusion.preterm`
- Decision: ______________________________

**26. Continuous sedation of an intubated and ventilated neonate born at or after 32 weeks gestation, or an infant up to 6 months** — `AMBER`  
- Age: neonate onwards; up to 6 months
- Dose: -   Maximum: none stated   Route: IV infusion
- Sources: UK SmPC (single source)   Regulatory: UK approved / US not-established
- Unresolved: single source (UK only); US regulator: not-established
- Record id: `midazolam.sedation.infusion.term-to-6mo`
- Decision: ______________________________

**27. Continuous sedation of an intubated and ventilated child over 6 months** — `AMBER`  
- Age: from 6 months; neonates excluded
- Dose: 0.05-0.2 mg/kg   Maximum: none stated   Route: IV infusion
- Sources: UK SmPC (single source)   Regulatory: UK approved / US not-established
- Unresolved: single source (UK only); US regulator: not-established
- Record id: `midazolam.sedation.infusion.over-6mo`
- Decision: ______________________________


## Mivacurium

**28. Tracheal intubation and skeletal muscle relaxation** — `AMBER`  
- Age: 2 months to 6 months; neonates excluded
- Dose: 0.15 mg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC (single source)   Regulatory: UK approved-from-2-months / US no-us-label-found
- Unresolved: single source (UK only); US regulator: no-us-label-found
- Record id: `mivacurium.intubation.2-6mo`
- Decision: ______________________________

**29. Tracheal intubation and skeletal muscle relaxation** — `AMBER`  
- Age: 7 months to 12 years; neonates excluded
- Dose: 0.2 mg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC (single source)   Regulatory: UK approved-from-2-months / US no-us-label-found
- Unresolved: single source (UK only); US regulator: no-us-label-found
- Record id: `mivacurium.intubation.7mo-12y`
- Decision: ______________________________

**30. Maintenance of neuromuscular block by bolus or infusion** — `AMBER`  
- Age: 2 months to 12 years; neonates excluded
- Dose: 0.1 mg/kg   Maximum: none stated   Route: IV or IV infusion
- Sources: UK SmPC (single source)   Regulatory: UK approved-from-2-months / US no-us-label-found
- Unresolved: single source (UK only); US regulator: no-us-label-found
- Record id: `mivacurium.maintenance`
- Decision: ______________________________


## Morphine

**31. Symptomatic relief of severe pain, or pre-operative use, in a child of 6 to 12 years** — `AMBER`  
- Age: 6 years to 12 years; neonates excluded
- Dose: 5-10 mg   Maximum: 10 mg single   Route: SC or IM
- Sources: UK SmPC (single source)   Regulatory: UK approved-6-to-12-years-sc-im-only / US not-established-under-18-years
- Unresolved: single source (UK only); US regulator: not-established-under-18-years
- Record id: `morphine.severe-pain.6-12y.uk`
- Decision: ______________________________


## Propofol

**32. Induction of general anaesthesia** — `AMBER`  
- Age: 1 months to 3 years (exclusive); neonates excluded
- Dose: 2.5-4 mg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC + US label   Regulatory: UK approved-from-1-month / US not-recommended-under-3-years
- Unresolved: US regulator: not-recommended-under-3-years
- Record id: `propofol.induction.1mo-3y`
- Decision: ______________________________

**33. Induction of general anaesthesia** — `GREEN`  
- Age: 3 years to 16 years; neonates excluded
- Dose: 2.5-3.5 mg/kg   Maximum: none stated   Route: IV
- Sources: US label + UK SmPC   Regulatory: UK approved / US approved
- Record id: `propofol.induction.over-3y`
- Decision: ______________________________

**34. Maintenance of general anaesthesia by infusion or repeated bolus** — `AMBER`  
- Age: 2 months to 16 years; neonates excluded
- Dose: 1-4 mg/kg   Maximum: none stated   Route: IV infusion
- Sources: US label + UK SmPC   Regulatory: UK approved-from-1-month / US approved-from-2-months
- Unresolved: numeric divergence: US 7.5-18 mg/kg/h vs UK 9-15 mg/kg/h
- Record id: `propofol.maintenance.infusion`
- Decision: ______________________________

**35. Sedation for a diagnostic or surgical procedure** — `AMBER`  
- Age: from 1 months; neonates excluded
- Dose: 1-2 mg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC + US label   Regulatory: UK approved-from-1-month / US not-recommended
- Unresolved: US regulator: not-recommended
- Record id: `propofol.procedural-sedation`
- Decision: ______________________________


## Remifentanil

**36. Analgesic component for maintenance of general anaesthesia, with a volatile agent and nitrous oxide** — `AMBER`  
- Age: 1 years to 12 years; neonates excluded
- Dose: 1 mcg/kg   Maximum: none stated   Route: IV infusion
- Sources: UK SmPC + US label   Regulatory: UK approved-for-maintenance-only / US approved
- Unresolved: numeric divergence: UK narrows by agent (sevo 0.05-0.9, iso 0.06-0.9); record carries the wider US 0.05-1.3
- Record id: `remifentanil.maintenance.1-12y`
- Decision: ______________________________

**37. Analgesic component for maintenance of general anaesthesia with nitrous oxide 70%, from birth to 2 months** — `AMBER`  
- Age: neonate onwards; up to 2 months
- Dose: 1 mcg/kg   Maximum: none stated   Route: IV infusion
- Sources: US label + UK SmPC   Regulatory: UK not-recommended-under-1-year / US approved-from-birth
- Unresolved: UK regulator: not-recommended-under-1-year; final concentration not stated by the source
- Record id: `remifentanil.maintenance.birth-2mo`
- Decision: ______________________________


## Rocuronium

**38. Tracheal intubation during routine sequence induction of anaesthesia** — `AMBER`  
- Age: neonate onwards; up to 17 years
- Dose: 0.6 mg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC (single source)   Regulatory: UK approved-from-term-neonate / US approved
- Unresolved: single source (UK only)
- Record id: `rocuronium.intubation.routine`
- Decision: ______________________________

**39. Maintenance of neuromuscular block by intermittent bolus** — `AMBER`  
- Age: neonate onwards; up to 17 years
- Dose: 0.15 mg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC (single source)   Regulatory: UK approved-from-term-neonate / US approved
- Unresolved: single source (UK only)
- Record id: `rocuronium.maintenance.bolus`
- Decision: ______________________________

**40. Maintenance of neuromuscular block by continuous infusion** — `AMBER`  
- Age: neonate onwards; up to 17 years
- Dose: 0.6 mg/kg   Maximum: none stated   Route: IV infusion
- Sources: UK SmPC (single source)   Regulatory: UK approved-from-term-neonate / US approved
- Unresolved: single source (UK only)
- Record id: `rocuronium.maintenance.infusion`
- Decision: ______________________________


## Suxamethonium

**41. Tracheal intubation, in a neonate or infant** — `GREEN`  
- Age: neonate onwards; up to 6 months (exclusive)
- Dose: 2 mg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC + US label   Regulatory: UK approved / US approved-with-restriction
- Record id: `suxamethonium.intubation.iv.infant`
- Decision: ______________________________

**42. Tracheal intubation, in an infant of 6 months to under 2 years** — `AMBER`  
- Age: 6 months to 2 years (exclusive); neonates excluded
- Dose: 1-2 mg/kg   Maximum: none stated   Route: IV
- Sources: US label (single source)   Regulatory: UK no-figure-for-this-band / US approved-with-restriction
- Unresolved: single source (US only)
- Record id: `suxamethonium.intubation.iv.6mo-2y`
- Decision: ______________________________

**43. Tracheal intubation, in an older child or adolescent** — `GREEN`  
- Age: from 2 years; neonates excluded
- Dose: 1 mg/kg   Maximum: none stated   Route: IV
- Sources: UK SmPC + US label   Regulatory: UK approved / US approved-with-restriction
- Record id: `suxamethonium.intubation.iv.child`
- Decision: ______________________________

**44. Tracheal intubation where no suitable vein is accessible (UK SmPC)** — `AMBER`  
- Age: neonate onwards; all pediatric ages
- Dose: up to 4 mg/kg   Maximum: 150 mg single   Route: IM
- Sources: UK SmPC (single source)   Regulatory: UK approved / US see-the-us-record
- Unresolved: single source (UK only)
- Record id: `suxamethonium.intubation.im.uk`
- Decision: ______________________________

**45. Tracheal intubation where no suitable vein is accessible (US label)** — `AMBER`  
- Age: neonate onwards; all pediatric ages
- Dose: 3-4 mg/kg   Maximum: 150 mg single   Route: IM
- Sources: US label (single source)   Regulatory: UK see-the-uk-record / US approved-with-restriction
- Unresolved: single source (US only)
- Record id: `suxamethonium.intubation.im.us`
- Decision: ______________________________

