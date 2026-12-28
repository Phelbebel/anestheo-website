# Full regression sweep, 2026-12-26

> **SUPERSEDED by REGRESSION_2026_12_28.md. Two statements below are wrong.**
> "No failure is newly introduced by this branch" is false: main's tests carry
> a hard-coded repository path, so their source checks read THIS branch.
> "Six suites still cannot run" for want of an RPC harness is also false.

Every suite in `tools/*.test.js`, run twice: on this branch, and on a worktree
of `origin/main` at 09ba96b pointed at the SAME fixture via NB_MOCK, so the
only variable is the application code.

**No failure in this repository is newly introduced by this branch.** Every
difference below is the branch fixing something or adding something.

## The correction that matters most

An earlier sweep reported large pre-existing failure counts and called them
product defects. They were not. They were the broken fixture.

| Suite | With the broken fixture | With the real fixture | Not real |
|---|---|---|---|
| accessnav | 66 passed, 28 failed | 92 passed, 2 failed | 26 |
| btn-teal-contrast | 51 passed, 6 failed | 57 passed, 0 failed | 6 |
| doctor-home-graphite | 51 passed, 34 failed | 84 passed, 1 failed | 33 |
| mobile-shell | 60 passed, 41 failed | 120 passed, 0 failed | 41 |
| patient-experience | 59 passed, 19 failed | 78 passed, 0 failed | 19 |
| patients-hierarchy | 117 passed, 1 failed | 118 passed, 0 failed | 1 |
| pending-role-gate | 24 passed, 45 failed | 69 passed, 0 failed | 45 |
| public-clinician-and-cta | 126 passed, 9 failed | 133 passed, 2 failed | 7 |
| public-patient-value | 76 passed, 6 failed | 81 passed, 1 failed | 5 |
| verification-boundary | 47 passed, 30 failed | 77 passed, 0 failed | 30 |

**213 reported failures were artefacts of a fixture that reported every user
as signed out.** The pages under test render nothing for an anonymous visitor,
so the suites asserted against empty pages and failed honestly against a lie.
I reported those counts as real. They were not, and the record is corrected
here rather than quietly overwritten.

## The five differences, branch against main

| Suite | Branch | main | Why |
|---|---|---|---|
| accessnav | 92 passed, 2 failed | CRASHED | main hard-codes `/tmp/adm/adminmock.js` with no override; the branch commits a reconstructed fixture |
| mobile-case-flow | 399 passed, 1 failed | CRASHED | main hard-codes `/tmp/adm/mock.js` with no override |
| mobile-shell | 120 passed, 0 failed | 114 passed, 0 failed | the branch adds 6 assertions where unguarded clicks used to crash |
| live-tools-shell | 286 passed, 0 failed | 284 passed, 2 failed | one height assertion is sensitive to card text the branch changes; one compares 592 px with 591.722 px. Not a fix aimed at either |
| live-tools-clinical | 472 passed, 0 failed | 471 passed, 0 failed | one assertion added |

New on the branch: `pediatric-catalog` 953/0, `pediatric-engine` 249/0,
`pediatric-integration` 185/0, `patient-validation` 76/0, `deploy-filter` 22/0.

## Six suites still cannot run, identically on both trees

`care-request-verification`, `doctor-lifecycle`, `doctor-onboarding-split`,
`live-tools-responsive`, `new-patient-modal`, `questions-portal`.

They drive a richer harness than the recovered fixture provides: a named RPC
dispatcher with branches such as `submit_doctor_onboarding`, which
`doctor-onboarding-split` rewrites by literal string replacement to simulate
older database versions, plus `__LC_DB`, `__LC_MODE` and
`__LC_PENDING_DOCTOR`. That contract is not reconstructed, because a guessed
harness produces failures that look like product defects and are not - which
is the exact mistake corrected above. If the original fixture exists on
another machine, dropping it in at `tools/fixtures/supabase-mock.js` should
restore all six.

## The sweep, as run

### Branch

```
accessnav                    92 passed, 2 failed
anesthesia-types             155 passed, 0 failed
btn-teal-contrast            57 passed, 0 failed
care-request-verification    CRASHED (no summary)
deploy-filter                22 passed, 0 failed
doctor-card-actions          182 passed, 6 failed
doctor-home-graphite         84 passed, 1 failed
doctor-lifecycle             CRASHED (no summary)
doctor-onboarding-split      CRASHED (no summary)
founder-page                 243 passed, 8 failed
homepage-videos              83 passed, 0 failed
live-tools-clinical          472 passed, 0 failed
live-tools-responsive        CRASHED (no summary)
live-tools-shell             286 passed, 0 failed
maintenance-content          540 passed, 2 failed
mobile-case-flow             399 passed, 1 failed
mobile-shell                 120 passed, 0 failed
new-patient-modal            CRASHED (no summary)
patient-experience           78 passed, 0 failed
patient-validation           76 passed, 0 failed
patients-hierarchy           118 passed, 0 failed
pediatric-catalog            953 passed, 0 failed
pediatric-engine             249 passed, 0 failed
pediatric-integration        185 passed, 0 failed
pending-role-gate            69 passed, 0 failed
public-ask-experience        78 passed, 2 failed
public-clinician-and-cta     133 passed, 2 failed
public-patient-value         81 passed, 1 failed
questions-portal             CRASHED (no summary)
standalone-clinical-case     47 passed, 16 failed
verification-boundary        77 passed, 0 failed
```

### origin/main 09ba96b, same fixture via NB_MOCK

```
accessnav                    CRASHED (no summary)
anesthesia-types             155 passed, 0 failed
btn-teal-contrast            57 passed, 0 failed
care-request-verification    CRASHED (no summary)
doctor-card-actions          182 passed, 6 failed
doctor-home-graphite         84 passed, 1 failed
doctor-lifecycle             CRASHED (no summary)
doctor-onboarding-split      CRASHED (no summary)
founder-page                 243 passed, 8 failed
homepage-videos              83 passed, 0 failed
live-tools-clinical          471 passed, 0 failed
live-tools-responsive        CRASHED (no summary)
live-tools-shell             284 passed, 2 failed
maintenance-content          540 passed, 2 failed
mobile-case-flow             CRASHED (no summary)
mobile-shell                 114 passed, 0 failed
new-patient-modal            CRASHED (no summary)
patient-experience           78 passed, 0 failed
patients-hierarchy           118 passed, 0 failed
pending-role-gate            69 passed, 0 failed
public-ask-experience        78 passed, 2 failed
public-clinician-and-cta     133 passed, 2 failed
public-patient-value         81 passed, 1 failed
questions-portal             CRASHED (no summary)
standalone-clinical-case     47 passed, 16 failed
verification-boundary        77 passed, 0 failed
```
