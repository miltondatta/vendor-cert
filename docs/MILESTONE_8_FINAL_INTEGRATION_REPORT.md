# Milestone 8 — Final Integration Report

## Integration checklist (written before any change)

Sources: the documents of Milestones 1–7, `DEVELOPMENT_PROGRESS.md`, the code, a reference audit of all seed data, and a crawl
of 165 screens in five roles at 1280, 768 and 390 px.

| # | Finding | Kind | Decision |
|---|---|---|---|
| 1 | `/candidate/learning` shows "undefined undefined NaN" as activity dates | Defect | Fix |
| 2 | The Academy dashboard shows fixed sample numbers and says examinations, products and question banks "arrive in a later milestone", although they exist | Unresolved integration | Use the real modules |
| 3 | "Usage in exams" of a question lists fixed sample exams and ignores exams made in the application | Unresolved integration | Read the Academy's examinations |
| 4 | About 60 texts refer to development milestones ("Milestone 10", "a later milestone") | Terminology | Reword |
| 5 | The publish dialog says no candidate can take the exam, which is untrue for open and invited access | Wrong text | Fix |
| 6 | "Blueprint" still visible in template titles and generated descriptions | Terminology | Reword |
| 7 | "Learn more" on the marketplace home page does nothing | Dead button | Fix |
| 8 | No Standard Certification examination in the sample data | Missing data | Add two illustrative examples, with a safe upgrade of saved data |
| 9 | No test checks template and question references of examinations, or a completed result after later changes | Missing test | Add |
| 10 | No guide for demonstrating the roles | Missing document | Write |
| 11 | Broken references in sample data; overflow; console errors; menu items without a page | Checked | None found |

Found later, while testing:

| # | Finding | Kind | Decision |
|---|---|---|---|
| 12 | A candidate's result, exam details and access read the **newest** published version of the examination, so an old result could change; details of archived examinations went missing | **Critical defect** (version preservation) | Fixed |
| 13 | The team screens named the roles "Organization Owner" and "Organization Administrator" | Terminology | Now Academy Owner and Academy Admin, also in saved data |
| 14 | Order confirmation didn't open the Candidate workspace | Broken navigation | Fixed |

**Status: complete (2026-12-23), awaiting user review, uncommitted.** Demo steps: [PROTOTYPE_DEMO_GUIDE.md](PROTOTYPE_DEMO_GUIDE.md).

## 1. Final architecture

A browser-only React 18 + TypeScript + Vite application. No backend, API, database or AI service.

- `src/data/seed` holds the sample data, `src/data/domain` the models, `src/data/validation` the tests.
- `src/services` holds the rules: templates, examination creation, question attachment, publication, delivery, research simulation.
- `src/features` holds the screens per workspace: admin, vendor (the Academy workspace; the folder name is internal), candidate,
  examination, marketplace, corporate, authentication.
- An Academy examination points to one template version and to exact question versions. `src/services/bridge.ts` turns each published
  version into a candidate product. `src/services/examRuntime.ts` delivers it to the existing examination engine.

No architectural change was made in this milestone.

## 2. Completed modules

Certification Management, Question Management, Examination Management (Standard and Custom), Candidate workspace, examination
environment, results, marketplace, products and storefront, finance, analytics, corporate workspace and platform administration. The last
six existed before this initiative and only had texts, links and version handling corrected.

## 3. Platform Admin

Authorities, certifications, templates with parameters, domains, sections, rules and official sources, a verification status per value,
simulated research with correction of findings, submit → approve → publish, new versions, history, archive and restore. A published
version is read-only. The research is labelled as a simulation everywhere; it returns nothing for certifications without prepared results.

## 4. Academy

Standard and Custom creation, question attachment, pools, validation, review by another member, publication, versions, and figures from
its own records. Changed here: the dashboard shows real examinations and products (customers come from sample transactions), and
"Usage in exams" reads the Academy's real examinations.

## 5. Candidate

Explore, access, instructions, attempt, flagging, resume, submission, result, domain results, question review and history. The engine
wasn't redesigned. What a candidate sees is now bound to the examination version they have access to.

## 6. Standard Certification workflow

Authority → certification → published template → read-only structure → mock details → draft → own questions per domain → pools →
summary → validation → review → publication → candidate → result. Tested through the interface from first to last step with CCNA.
Mock examinations state that they are independent and not official.

## 7. Custom Certification workflow

Works without an authority or template, from creation to a candidate's result, for fixed, random and sectioned examinations.
Data saved by the version before this initiative loads unchanged and stays editable.

## 8. Question Management integration

Only the Academy's own approved questions can be attached. Each selection stores its question version, and randomized pools store the
versions they may draw from. Ownership is checked at selection, validation, publication and delivery.

## 9. Versioning

| Scenario | Result |
|---|---|
| A. Template v2 is published after an examination used v1 | The examination stays on v1; a new one can select v2 |
| B. A question is edited after it was attached | The examination keeps the attached version |
| C. Exam, questions or product change after an attempt | The complete result page is identical, also when the exam is archived |

## 10. Persistence

Browser storage. Changes survive a refresh. Data schema 6 upgrades saved data once: it adds the two Standard examples and renames the two
roles. It doesn't remove or overwrite records the user created. Reset demo data restores the samples.

New sample data: `EX-NW-21` (Standard, published, on template edition 1) and `EX-NW-22` (Standard, draft, on edition 2). Both belong to
Northwind, use the fictional authority and are marked illustrative.

## 11. Roles and permissions

Platform Administrator, eight Academy roles, candidates and corporate roles. An Academy can't open or select another Academy's banks,
questions, examinations or figures. An author can't approve their own examination. A candidate can't open another candidate's attempt,
result or access.

**These checks run in the browser. They demonstrate the intended rules and are not security.** Anyone with developer tools can
read or change the stored data.

## 12. Testing results

| Check | Result |
|---|---|
| Type-check (`npx tsc --noEmit`) | 0 errors |
| Production build | OK; the existing chunk-size warning remains |
| `npm run validate:data` | 45 of 45 |
| `npm run validate:workflows` | 85 of 85, including 7 new integration tests |
| Lint | Not available: the project has no lint script |
| Browser scenarios | 120 of 120, no page or console errors |
| Screens | 170 opened at 1280, 768 and 390 px: no overflow, no console errors |

| Area | Automated tests in the repository | Browser scenario |
|---|---|---|
| Admin templates, simulated research, approval and publication | `validateTemplates.ts` | Yes |
| Standard creation, question selection, pools | `validateWorkflows.ts` and the files it registers | Yes |
| Custom creation | `validateCustomCertification.ts` | Yes |
| Template and question version preservation, completed results | `validateIntegration.ts` | Yes |
| Candidate attempt, evaluation, results | `validateWorkflows.ts` | Yes |
| Academy isolation | `validateIntegration.ts` | Yes |
| Persistence and upgrade of saved data | `validateDemoData.ts`, `validateIntegration.ts` | Yes |
| Responsive layouts | None | Yes |

The browser scripts are not part of the repository, because the project has no browser test dependency. To repeat them by hand:

1. Follow parts A, B and C of the demo guide, refreshing after each part. Records must still be there.
2. Follow "Version preservation in two minutes" and compare the result before and after.
3. As Daniel, switch to Atlas and open `/academy/examinations/exam/EX-NW-01` and `/academy/questions/question/Q-NW-1001`. Both must
   be refused.
4. As Farah, open the address of one of Amara's results. It must not be shown.
5. Repeat the main screens at 1280, 768 and 390 px. The page must not scroll sideways.

How far the browser runs go: they used Chromium only. In the last runs of Scenario C the new exam version, the question edits and the
archiving were written into the browser's storage; the publishing screens themselves were tested in other scenarios. The screens were
crawled on a build that differs from the final one in two sentences.

## 13. Known limitations

- Real templates (PMP, CCNA) aren't verified by a person. In the demo they are published with "Simulate platform publication", which is
  recorded as simulated.
- The fictional authority can't be chosen for new examinations; it only serves the examples.
- One Platform Admin can both submit and approve a template. Template actions aren't in the platform Audit Logs.
- Scheduling a new examination version replaces the live one immediately.
- Randomized examinations published before Milestone 7 have no recorded pool.
- The engine doesn't apply untimed exams, negative marking, section time limits, domain weights in Custom exams, or scaled, rubric and
  readiness evaluation. The Academy sees a warning.
- A random draw is made per access, not per attempt.
- Exam analytics, finance and customer figures are samples.
- Search across a workspace, the footer information pages and the storefront preview buttons are placeholders.
- Two browser tabs with different roles can overwrite each other's changes.
- Older history entries keep the recorded actor name "AI Blueprint Discovery (simulated)". Internal names such as `vendor` and
  `blueprint` remain in code and storage keys.

## 14. Remaining defects

No critical defect is known. The limitations above are not hidden defects: each one is stated here or shown in the interface.

## 15. Production-readiness gaps

Nothing below was started.

| Area | Needed |
|---|---|
| Backend and database | Services and a relational model for authorities, templates, versions, questions, examinations and attempts |
| Authentication | Real accounts, sessions, multi-factor sign-in; the role switcher removed |
| Role-based access | Every permission enforced on the server |
| Tenant isolation | Each query limited to one Academy, with tests |
| Question and exam storage | Encrypted; answers never sent to the browser before they may be shown |
| Scoring | On the server, with server time |
| Audit logs | Complete and unchangeable, including template actions |
| Template approval | Separate people for submission and approval |
| Official source verification | People check the sources, with dates and re-checks |
| AI research | A real service with citations, cost limits and human review |
| Files and documents | Storage, virus scanning, access control |
| Subscription and billing | A payment provider, taxes, refunds, payouts |
| Performance and scale | Paging, caching, load tests, smaller bundles |
| Security testing | Threat model, penetration test, dependency checks |
| Backup and recovery | Automatic backups and practised restores |
| Legal | Review of trademark use and of any wording about Certification Authorities |
