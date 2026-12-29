# Certification templates: implementation roadmap

Date: 2026-12-29. For approval. Complexity is Low, Medium or High; no hour estimates are given because there is no evidence to base them on.

## 1. Sequence

The brief's five phases are kept, with two changes:
1. **A Phase 0** for legal answers, decisions and small defects that would otherwise be built upon.
2. **Connecting the Academy exam area to the backend is named as its own part (3A).** Academies cannot use templates in practice until exams and questions are stored in the backend.

```mermaid
flowchart LR
  P0[0 Decisions<br/>and fixes] --> P1[1 Authorities<br/>and catalogue]
  P1 --> P2[2 Official<br/>template library]
  P0 --> P3A[3A Academy exams<br/>on real API]
  P2 --> P3B[3B Academy<br/>templates]
  P3A --> P3B
  P2 --> P4[4 AI-assisted<br/>extraction]
  P4 --> P5B[5B Source checks]
  P2 --> P5A[5A Review<br/>reminders]
```

3A can run alongside phases 1 and 2. **The first real benefit for Academies comes at the end of 3B and does not need AI.**

## Phase 0: Decisions and preparation (Low)

- **Objectives:** remove blockers and wrong starting data.
- **Scope:** legal questions; business decisions B1–B7; source rule for each pilot authority; status of the PMP version.
- **Dependencies:** the owner and a lawyer.
- **Backend:** fix regeneration, swallowed job errors and self-approval; check certification status when creating exams.
- **Frontend:** fix the result display mismatch; let the user choose the source type; add a confirmation step to approval.
- **Database:** none. **AI:** none.
- **Security:** requester cannot approve.
- **Testing:** one generated result displayed end to end with the simulated provider.
- **Acceptance:** decisions recorded; a new result opens without error; PMP is no longer presented as verified.

## Phase 1: Authorities and catalogue (Medium)

- **Objectives:** a catalogue that can describe exams and their lifecycle.
- **Scope:** exams per certification, codes, dates, retirement; source rules; level list; taxonomy management.
- **Dependencies:** Phase 0 decisions.
- **Backend:** exam and source rule endpoints; taxonomy writes; status rules.
- **Frontend:** extend authority and certification pages.
- **Database:** `certification_exams`, `authority_source_policies`; additive.
- **AI:** none.
- **Security:** new sources start as manual only with AI off.
- **Testing:** permissions, code uniqueness, retired exam cannot be used for new work.
- **Acceptance:** a new authority with a certification of two exams can be added without a code change.

## Phase 2: Official template library (High)

- **Objectives:** verified, versioned official templates, entered by hand.
- **Scope:** templates, versions, domains, topics, sections, field states, evidence, review, publish, suspend, retire, compare.
- **Dependencies:** Phase 1; two people with template permissions.
- **Backend:** new module; publish rules ported from the prototype.
- **Frontend:** library, editor, evidence view, review queue, version comparison.
- **Database:** template, content, field, evidence and review tables; source documents extended; locks and row-level security.
- **AI:** none. Existing PMP and CCNA data may be loaded as drafts.
- **Security:** use `certification.template.*`; author cannot publish; published versions locked in the database.
- **Testing:** every publish rule, locks, visibility of drafts, audit entries.
- **Acceptance:** two pilot templates published with every known value traceable to a source, and unknown values shown as unknown.

## Phase 3A: Academy exams on the real backend (High)

- **Objectives:** the Academy's questions and exams are stored in the backend.
- **Scope:** question banks, questions, exam wizard, review and publishing screens.
- **Dependencies:** none on templates.
- **Backend:** expose weighted scoring, negative marking and availability; complete the clone; keep sections together when shuffling.
- **Frontend:** replace browser storage; hide options the backend does not support.
- **Database:** extend the exam lock trigger. **AI:** none.
- **Security:** tenant isolation through real screens.
- **Testing:** create, review, publish, take and score an exam end to end.
- **Acceptance:** an exam created on one computer appears on another, and a candidate can complete it.

This is the largest uncertainty in the roadmap. It should get its own short analysis before approval.

## Phase 3B: Academy template use (Medium)

- **Objectives:** Academies start from official or own templates.
- **Scope:** browse, view, create mock, customise, save, manage; version notices.
- **Dependencies:** 2 and 3A.
- **Backend:** create from template, Academy templates, snapshot, setting sources, notices.
- **Frontend:** reconnect the standard creation flow; new "My templates".
- **Database:** template link and snapshot on exam versions; domain link on sections.
- **AI:** none.
- **Security:** two-Academy isolation; official rows not writable by Academies.
- **Testing:** the 60-question, 90-minute example; publishing a newer official version leaves existing exams unchanged.
- **Acceptance:** all 15 business rules pass.

Question-to-domain mapping and enforcement of navigation, breaks and section timing (Medium to High) can follow as a separate step.

## Phase 4: AI-assisted extraction (Medium)

- **Objectives:** less typing for reviewers, with the same accuracy.
- **Scope:** one live provider, page-aware extraction, evidence, automatic checks, job history, cost limits.
- **Dependencies:** Phase 2; legal answers; provider contract and key.
- **Backend:** provider adapter; source rule check; validated result; create draft from result.
- **Frontend:** AI proposals beside the source; job history.
- **Database:** page positions and model details on existing tables.
- **AI:** provider comparison and test set.
- **Security:** no training on documents, instruction-injection tests, spending limit.
- **Testing:** quality measures in `AI_BLUEPRINT_DISCOVERY_ARCHITECTURE.md` §11.
- **Acceptance:** no invented value in the test set and clearly less reviewer time. **If not met, stay with manual entry.**

## Phase 5: Monitoring

- **5A Reminders (Low), after Phase 2:** verification due dates, notices, change reports from Academies. Acceptance: no template passes its review date unnoticed.
- **5B Source checks (Medium), after Phase 4:** official API first, then page comparison for permitted sources only.
- **Database:** `source_checks`. **Security:** address guard, fixed site list, low speed.
- **Testing:** changed, unchanged, unreachable and blocked sources.
- **Acceptance:** a change creates a proposal and never alters a published version.

## 2. Smallest useful release

Phases 0, 1, 2, 3A and 3B, without topics-level mapping, delivery enforcement, AI or source checks, and with two or three pilot certifications.

If 3A must wait, phases 1, 2 and 5A still give the platform a verified library, but Academies cannot use it yet.

## 3. Release rules for every phase

- Additive database changes only, tested on a copy first.
- Existing exam creation without a template keeps working and stays covered by tests.
- New features stay hidden until accepted.
- Phase ends with a report and an approval before the next one starts.
- The open items from User Management Milestone 08 remain separate and are not changed by this roadmap.
