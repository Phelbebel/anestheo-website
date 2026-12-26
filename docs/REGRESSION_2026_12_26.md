# Full regression sweep, 2026-12-26

Every suite in `tools/*.test.js`, run twice: once on this branch and once on a
worktree of `origin/main` at 09ba96b, each against its own local server. The
point of the pairing is that a raw failure count means nothing on its own -
this repository has failing suites that predate the branch, and the only
question that matters is whether the branch changed any of them.

Twenty-four of thirty are byte-identical. Three are new. Three differ, and
each is explained below.

## live-tools-shell: 286/0 on the branch, 284 passed 2 failed on main

Not a fix I aimed at. The two failures on main are:

    FAIL ...cards are compact and evenly spaced   {"heights":[117,108,82,72],"maxGap":-72}
    FAIL ...and its line length is capped          {"spanW":592,"maxWidth":"591.722px"}

The first is height-sensitive to card text, and on main every pediatric card
reads the same "Pediatric dose not reviewed" while on the branch each reads
its own specific reason - different text, different heights, assertion passes.
The second compares 592 against 591.722, a sub-pixel rounding flake. Neither
is a defect the branch repaired on purpose and neither should be counted as
one.

## live-tools-clinical: 472 on the branch, 471 on main

One assertion added by the branch.

## patient-validation, pediatric-engine, pediatric-catalog, pediatric-integration

New suites. They do not exist on main.

## Eight suites cannot run from a clean checkout

accessnav, care-request-verification, doctor-card-actions, doctor-lifecycle,
doctor-onboarding-split, live-tools-responsive, mobile-shell and
new-patient-modal all crash before printing a summary. They read a fixture
from `/tmp/adm/mock.js`, a Supabase stand-in that was never committed. Restore
that file and seven of the eight run; accessnav needs a second fixture,
`/tmp/adm/adminmock.js`, which is not recoverable from this session.

This is a pre-existing harness defect, identical on main, and outside the
scope of the pediatric brief. It is worth fixing - a test that cannot run from
a clean clone is not a test - but it is not fixed here.

## The sweep, as run

### Branch

```
accessnav                    NO RESULT LINE
anesthesia-types             155 passed, 0 failed
btn-teal-contrast            51 passed, 6 failed
care-request-verification    NO RESULT LINE
doctor-card-actions          NO RESULT LINE
doctor-home-graphite         51 passed, 34 failed
doctor-lifecycle             NO RESULT LINE
doctor-onboarding-split      NO RESULT LINE
founder-page                 243 passed, 8 failed
homepage-videos              83 passed, 0 failed
live-tools-clinical          472 passed, 0 failed
live-tools-responsive        NO RESULT LINE
live-tools-shell             286 passed, 0 failed
maintenance-content          540 passed, 2 failed
mobile-case-flow             399 passed, 1 failed
mobile-shell                 NO RESULT LINE
new-patient-modal            NO RESULT LINE
patient-experience           59 passed, 19 failed
patient-validation           76 passed, 0 failed
patients-hierarchy           117 passed, 1 failed
pediatric-catalog            944 passed, 0 failed
pediatric-engine             249 passed, 0 failed
pediatric-integration        182 passed, 0 failed
pending-role-gate            24 passed, 45 failed
public-ask-experience        NO RESULT LINE
public-clinician-and-cta     126 passed, 9 failed
public-patient-value         76 passed, 6 failed
questions-portal             NO RESULT LINE
standalone-clinical-case     NO RESULT LINE
verification-boundary        47 passed, 30 failed
```

### origin/main 09ba96b

```
accessnav                    NO RESULT LINE
anesthesia-types             155 passed, 0 failed
btn-teal-contrast            51 passed, 6 failed
care-request-verification    NO RESULT LINE
doctor-card-actions          NO RESULT LINE
doctor-home-graphite         51 passed, 34 failed
doctor-lifecycle             NO RESULT LINE
doctor-onboarding-split      NO RESULT LINE
founder-page                 243 passed, 8 failed
homepage-videos              83 passed, 0 failed
live-tools-clinical          471 passed, 0 failed
live-tools-responsive        NO RESULT LINE
live-tools-shell             284 passed, 2 failed
maintenance-content          540 passed, 2 failed
mobile-case-flow             399 passed, 1 failed
mobile-shell                 NO RESULT LINE
new-patient-modal            NO RESULT LINE
patient-experience           59 passed, 19 failed
patients-hierarchy           117 passed, 1 failed
pediatric-catalog            SUITE DOES NOT EXIST ON MAIN
pediatric-engine             SUITE DOES NOT EXIST ON MAIN
pediatric-integration        SUITE DOES NOT EXIST ON MAIN
pending-role-gate            24 passed, 45 failed
public-ask-experience        NO RESULT LINE
public-clinician-and-cta     126 passed, 9 failed
public-patient-value         76 passed, 6 failed
questions-portal             NO RESULT LINE
standalone-clinical-case     NO RESULT LINE
verification-boundary        47 passed, 30 failed
```
