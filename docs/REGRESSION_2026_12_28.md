# Regression sweep, 2026-12-28

Every suite in `tools/*.test.js` on this branch, and main's own suites on a
worktree of `origin/main` 09ba96b with the repository path, page address and
fixture path rewritten so that main's tests read main's files.

## Correction to the previous record

REGRESSION_2026_12_26.md said no failure is newly introduced by this branch.
That was wrong. Main's suites hard-code `/home/user/anestheo-website`, so in
that sweep their source checks read the branch and "failed on main too".

**18 assertions pass on main and fail on this branch.** None was edited.

**Resolved 2026-12-29.** See DOSE_MAXIMUM_AUDIT.md, section 4.

| Cause | Count | Where |
|---|---|---|
| Asset version stamps changed `ask.html`, `styles.css` and similar; no other content of those pages changed | 14 | doctor-card-actions 6, founder-page 5, public-ask-experience 2, public-patient-value 1 |
| Two documents under docs/ contain the text "doctor-home" | 1 | doctor-home-graphite |
| The patient-validity change (9867998, the 500 kg child) moved the readiness decision into `patientValidity()`; two checks match the old source text | 2 | maintenance-content (ASA / `complete:`), mobile-case-flow (readiness) |
| The warning disclosure measure was changed from 78ch to 68ch | 1 | maintenance-content |

The last three are deliberate changes whose old wording is still pinned by a
test. Updating those checks is the reviewer's decision.

`live-tools-shell` goes the other way: 286/0 here, 284/2 on main.
`verification-boundary` recorded 76/1 once under parallel load; run alone it
is 77/0 with both the old and the new fixture.

## The six suites previously listed as unrunnable

| Suite | Now | Reason |
|---|---|---|
| live-tools-responsive | 381/0 on both | It imported a package path that is not installed |
| new-patient-modal | 90/2 on both | The fixture ignored `__LC_UID`. The two failures are checks of older wording and source layout |
| doctor-lifecycle | 143/2 on both | Same fixture fault. Archived and Recycle Bin counters read null under the fixture |
| care-request-verification | stops after 25 ok, 7 fail, on both | Needs a database double the fixture does not have |
| doctor-onboarding-split | stops after 6 ok, on both | Same |
| questions-portal | stops after 145 ok, 1 fail, on both | Stops at the sign-in modal step. In a direct check as a signed-out visitor the modal opens at 1440 and 390 px |

The last three do not have a complete result. They cover care requests, doctor
onboarding and the question sign-in journey. `auth.js`, `navbar.js`,
`new-patient.js`, `supabase.js` and `clinical-open.js` are identical to main.

## Pediatric suites

pediatric-catalog 997/0, pediatric-engine 249/0, pediatric-integration 189/0,
patient-validation 76/0, deploy-filter 22/0. 49 records, 0 approved, 0 of 49
carried by the deployment package.

## Open defect on main, not changed here

The existing glycopyrrolate card computes 0.004 mg/kg without the 0.1 mg single
dose maximum its own citation states: 0.14 mg at 35 kg, 0.22 mg at 55 kg. The
maximum is not printed on the page. It affects children over 25 kg.
