# Certification templates: master assessment report

Date: 2026-12-29. Repository `vendor-cert`, branch `dev`, commit `bb57f6a`.

## 1. Executive summary

**The project can start with Phase 0 after the decisions in section 6.** The existing platform is a good basis. It needs one new backend module and no new infrastructure.

Three facts shape the project:

1. **There is no template library yet.** What the screens call "Examination Templates" are AI proposals. No official template can be published, and no Academy can use one.
2. **Academy exam screens are not connected to the backend.** They store data in the browser. This is the largest work package (Phase 3A) and is required before Academies can use templates.
3. **Two conditions lie outside the software:** permission to use authority content, and enough people for independent approval.

The earlier analysis remains correct. No code has changed since, so none of its gaps is closed. This review found 19 further items, five of them serious: people can approve their own exam or question versions in some cases, exams can be changed after review, and exams with question pools fail on republishing or lose their domain scores.

No exam data exists yet. This is the best time to correct these points.

## 2. Current readiness

| Area | Readiness | Reason |
|---|---|---|
| Infrastructure | Ready | All services reachable and reused |
| Sign-in, roles, isolation | Ready | Tested foundation; one new permission needed |
| Authorities and certifications | Partly | Exams, dates and source rules are missing |
| AI proposals | Not ready | Defects D1–D8; only a simulator is connected |
| Official template library | Not started | |
| Exam backend | Partly | Good basis; N1–N4 and missing settings |
| Academy exam screens | Not connected | Browser storage only |
| Legal position on content | Open | No authority has given written permission |
| Staffing for approval | Not ready | One platform person |
| Tests | Backend good, frontend none | Tests use the shared development database |

## 3. Recommended architecture

- Extend the existing application with one module, `certification-templates`. No separate service.
- One set of tables for official, custom and adapted templates; ownership tells them apart.
- Certification exams become separate records.
- Each field stores its value, state, origin, evidence and verification.
- Published versions are locked in the database. Changes always create a new version.
- An adapted template is an independent copy that names its exact official version.
- Each exam keeps a permanent snapshot of the template it was created from.
- AI only proposes. People verify and publish.
- Creating an exam without a template remains possible.

## 4. Major risks

| No. | Risk | Level | Response |
|---|---|---|---|
| R1 | Authority content may not be used in a paid product, even when entered by hand | High | Legal advice before publishing real templates; build with sample data |
| R2 | Too few people for independent approval | High | Name people before the Phase 2 pilot |
| R3 | Phase 3A is larger than expected | High | Two parts, one area at a time |
| R4 | Template exams are scored wrongly | High | Correct N3 and N4 before Phase 3B, compare with manual calculation |
| R5 | A small Academy cannot publish because nobody else can review | High | Decision Q9. **The one active Academy has a single member.** |
| R6 | Wrong or outdated template values | Medium | Evidence, second person, review dates |
| R7 | Migration damages the shared database | Medium | Separate test database, backup, only additions |
| R8 | Official and suggested values are confused | Medium | Origin shown for every value |

## 5. Key dependencies

| Dependency | Needed for | Owner |
|---|---|---|
| Legal answer on manual use of exam facts | Publishing real templates | You, with a lawyer |
| Reading the terms of PMI, EC-Council, ISC2, PeopleCert | Their templates | Platform team |
| Licence check for AWS exam guides | AI pilot | You, with a lawyer |
| At least two further platform people | First publication | You |
| Separate test database | Phase 1 | You approve, development team sets up |
| AI provider, contract and budget | Phase 4 | You |

## 6. Decisions requiring approval

### Needed before Phase 0

| No. | Decision | Recommendation |
|---|---|---|
| **Q1** | Two or three people for an official template? The brief contains both readings. | **Three:** author, verifier and publisher all differ. This satisfies both statements. |
| **Q2** | Platform Admins may write official templates | **Yes.** They lack this permission today, so the role must be extended. |
| **Q4** | Correct the PMP approval | **Yes, archive it.** It was a misclick that was left in place on purpose; the new brief replaces that decision. Archiving is the only route the database allows and cannot be undone. |

### Needed later

| No. | Decision | Recommendation | Before |
|---|---|---|---|
| Q3 | Who verifies and who publishes | Two people with the Template Reviewer role, granted by the Super Admin | Phase 2 pilot |
| Q5 | Legal position; order of pilots | Ask now, since the answer takes time. PMP and CCNA only by hand. AWS SAA is the only possible AI candidate of the three. | Phase 2 content |
| Q6 | Official library for all Academies | Yes, no restriction by plan at first | Phase 3B |
| Q7 | AI discovery for Academies | Keep off until source rules also cover Academy uploads | Phase 4 |
| Q8 | Who publishes an exam | Use the existing `examination.publish` permission. Reviewers approve but no longer publish; Examination Managers can publish and also create exams. | Phase 3A |
| Q9 | Academies with one person | Keep the second-person rule and explain it on the screen. Alternative: the Owner may approve alone, with a recorded reason. | Phase 3A |
| Q10 | Options in the prototype that the backend cannot execute, such as six of the eight evaluation methods | Hide them | Phase 3A |
| Q11 | Changes to availability after publication | End date and enrolment deadline may change, with an audit entry. Everything else stays locked. | Phase 3A |
| Q12 | Separate database for automated tests | Yes | Phase 1 |
| Q13 | Exam drafts whose template is withdrawn | Retired: draft may be completed, with a warning. Suspended: blocked. | Phase 3B |

### Your proposed decisions, evaluated

| Topic | Result |
|---|---|
| Authors: authorized Platform Admins | Suitable; needs Q2 |
| Verification: independent reviewer | Suitable; needs read access for Template Reviewers |
| Publishing: person other than the author | Suitable, but see Q1 |
| Pilots: PMP, AWS SAA, CCNA | Suitable by hand, subject to Q5 |
| Available to all Academies | Suitable |
| Retired templates block new exams only | Suitable; today the backend checks nothing here |
| Customization as independent copy | Suitable |
| Navigation and breaks described first | Suitable; the screen must say they are not enforced |
| AI never publishes | Suitable; also enforced technically |
| Creation without a template stays | Suitable |

No business rule was changed.

## 7. Recommended first phase

**Phase 0: Critical corrections and governance.** It needs no migration, works on existing code and removes known approval gaps. Two points go beyond the examples in your brief because they are the same kind of defect:

- the self-approval gaps for exams and questions (N1, N6)
- the organization filter for blueprint analysis (N5)

The other exam defects (N2, N3, N4) belong in Phase 3A, because no Academy uses these functions yet.

## 8. Overall assessment

| Question | Answer |
|---|---|
| Is the architecture baseline complete? | Yes |
| Is the platform suitable? | Yes, without new infrastructure |
| Can Phase 0 start? | **Yes, after Q1, Q2 and Q4** |
| Can real official templates be published soon? | **No.** Legal clearance and people are missing. |
| When do Academies benefit? | After Phase 3A for real exams, after 3B for templates |

## 9. Limits of this assessment

- Defects were found by reading. Only the PMP self-approval and the state of the data were confirmed live.
- No application, screen or test was run, because the tests write to the shared database.
- Redis, SeaweedFS and the mail server were checked for a network connection only.
- Statements about authority terms come from the assessment of 2026-12-29 and are not legal advice.
- No estimate in days is given, because no team size or speed is known.
