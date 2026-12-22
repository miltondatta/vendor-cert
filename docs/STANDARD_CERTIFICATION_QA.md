# Standard Certification Examination — QA (Milestone 4)

2026-12-23 · automated suite `npm run validate:workflows` (file `src/data/validation/validateRuntime.ts`)
plus a browser end-to-end run. All tests use the demo data and leave the seed files untouched.

## Test setup

- The PMP 2026 blueprint has an unresolved break-policy conflict, so it can't be published in the browser. The suite
  resolves it as a named person (`resolveConflict` → `simulatePlatformPublication`), the same path an administrator
  would take.
- Vendor questions are mapped to blueprint domains by subject. PMP: People ← Identity & access; Process ← Network
  security and Data protection; Business Environment ← Compliance and Governance. Only approved, live, same-org
  questions attach. Randomized domains use a per-candidate pool.
- Each exam is published as `EX-QA-n` (eligibility *all*), turned into a product by `syncPublishedExams`, and sat
  through the real engine: `ensureProfile` → `newSession` → answers → `toAttempt` → `scoreOf`.

## Acceptance tests

| # | Test | Result | Evidence |
|---|---|---|---|
| 1 | PMP full-length mock | PASS | Official 180 questions / 240 min taken from the blueprint; 22 attached → 3 blocking count errors (not publishable). Issues reported: thresholds, breaks, formats (unsupported); marks, official-nav, unscored, pass (adapted). |
| 2 | PMP short practice | PASS | 15 questions / 30 min in 3 domains (5 / 6 / 4), manual plus randomized; all correct → 100%; vendor pass mark 70%. |
| 3 | PMP domain practice | PASS | Domains I and III only: 8 questions, 20 min, section navigation; weights rescaled to I 56% / III 44%. |
| 4 | CCNA mock (domain practice) | PASS | 2.0 randomized (5) and 4.0 manual (4): 9 questions, 30 min. |
| 5 | Custom examination | PASS | EX-NW-01 configuration: 12 questions in its own 3 sections (3 / 2 / 7), section navigation, 100% when all correct. |
| 6 | Manual question selection | PASS | Exactly the attached questions, at their pinned versions, in their mapped domains. |
| 7 | Randomized question selection | PASS | PMP Process pool draws 6 (2 / 2 / 2 by difficulty); another candidate gets a different draw; custom EX-NW-03 draws 12 of 12. |
| 8 | Domain-specific scoring | PASS | Correct in People only → 33% overall (People's 33% weight) → below the vendor pass mark. |
| 9 | Submission | PASS | 5 of 9 answered; the submitted attempt records credit per domain (3 / 2). |
| 10 | Result generation | PASS | Identity: PRV-PMI PMP · 2026 · July 2026 exam update; vendor pass 70%; official passing score "Not published by the provider". |
| 11 | Refresh / persistence | PASS | The profile rebuilds identically: same questions, order, options and keys. |
| 12 | Blueprint immutability | PASS | Publishing CCNA blueprint version BPV-CCNA-0001 leaves EX-QA-3 delivering its pinned BPV-CCNA-20. |

Suite totals: `validate:workflows` 31 passed, 0 failed (M4: setup plus 12). `validate:data` 38 passed, 0 failed.
Type-check: 0 errors. Production build: OK (chunk-size warning only).

## Browser end-to-end (localhost:5173)

CCNA domain-based practice EX-NW-12 (2.0 randomized 5, 4.0 manual 4, 30 min, sequential navigation, pass 70%):

1. Vendor Exam Manager: validation page shows the compatibility panel → submitted for review.
2. Vendor Owner: review checklist → approve → publish (simulated). The exam shows "Available to candidates".
3. Candidate: Explore shows the product under **Cisco Certified Network Associate (CCNA) (200-301)**, category
   Networking, version EX-NW-12 v1. Free access locks the entitlement to EX-NW-12 v1.
4. Start page: 9 questions, 30 min, sections 2.0 / 4.0, sequential rules, and the panel "Independent mock
   examination — not an official Cisco Systems, Inc exam" (blueprint v2.0, vendor exam, 70% vendor-set threshold,
   official passing score not published).
5. Exam room: vendor questions grouped as 1. 2.0 (5) and 2. 4.0 (4). Two answered → **browser refresh** → both
   answers kept, still on question 3, timer continued.
6. Submitted with 6 unanswered (warning shown) → submitted page with the mock panel.
7. Result details: "Mock result" badge; "Below the vendor's 70% pass mark (mock result)"; domain results 2.0 3/5 =
   60% × 56% = 33.6 pts, 4.0 0/4 → total 33.6%.
8. Console: no errors from clean page loads. An earlier `useEm` null-context error came only from a hot-reload while
   editing `kit.tsx`. Demo data reset, persona restored, viewport reset afterwards.

Fixes made during the browser run: blueprint mocks were listed under an unrelated marketplace certification (now
their own); the mock panel was too cramped in the start-page sidebar (labels now stack); "Untimed" was shown as the
time taken for sub-minute attempts (now "Under 1 min"); in the vendor preview and exam-structure tables a randomized domain section showed "0 questions" (now its pool draw, e.g. "5 questions (drawn at random)").

## Not verified / not supported

See `STANDARD_EXAM_RUNTIME_REPORT.md` §4–§5. Breaks, untimed exams, negative marking, per-question marks,
domain thresholds and scaled/rubric/readiness evaluation are **not supported** and are not reported as complete.
