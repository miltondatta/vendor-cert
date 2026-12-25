# Frontend-to-Backend Mapping

Purpose: ensure no existing frontend functionality (`BACKEND_CODEBASE_AUDIT.md` §3) is forgotten during backend implementation. Priority: **P1** blocks a core workflow (purchase, exam delivery, auth); **P2** needed for a complete Academy/Admin experience; **P3** polish/analytics/nice-to-have, can trail later milestones.

**Revision note (2026-12-25):** Corporate (last row) is reclassified from "P3 / pending scope confirmation" to its actual priority now that Decision 1 makes it required and non-optional — see `MILESTONE_01_ARCHITECTURE_DECISIONS.md`.

| Frontend module | Frontend page/component | Role | Backend service | API (`API_SPECIFICATION.md` §) | DB entities | Existing mock data | Priority |
|---|---|---|---|---|---|---|---|
| Authentication | `entry.tsx`, `account.tsx`, `kit.tsx` | All | Identity | §1 | `users`, `user_sessions` | Persona picker only, no real credentials | **P1** |
| Authentication | `vendor.tsx` (Academy application form) | Public/Academy applicant | Identity + Academy | §1, §4 | `academies`, `academy_applications` | `AcademyDraft`/`AcademyApp` seed | **P1** |
| Marketplace | `PublicWorkspace.tsx`, `market/{pages,components}.tsx` | Public/Candidate | Catalogue | §15 (read) | `products`, `certifications`, `industries/categories` | `PRODUCTS`, `CERTS`, `TAXONOMY` seed | P2 |
| Marketplace | cart/checkout (`market/pages.tsx` ConfirmationPage) | Candidate | Commerce | §15 | `orders`, `order_lines`, `entitlements`, `payment_transactions` | Simulated `PAY-SIM-*` refs | **P1** |
| Academy Organization | `organization/{dashboard,org,team,roles,settings}.tsx` | Academy Owner/Admin | Academies, RBAC | §4, §3 | `academies`, `academy_members`, `user_roles`, `roles` | `OrgsSeed`, `MembersSeed`, `SystemRolesSeed` | P2 |
| Question Management | `questions/{home,editor,review,io,analytics}.tsx` | Question Manager/Reviewer | Question Management | §9, §10 | `question_banks`, `questions`, `question_versions`, `question_reviews` | `QuestionsSeed` (52), `BanksSeed` | **P1** |
| Examination Management | `examinations/{wizard,standard,domains,evaluation,availability,review}.tsx` | Examination Manager | Examination Management | §8, §11 | `examinations`, `examination_versions`, `examination_questions`, `evaluation_rules` | `ExamsSeed`, templates in `vendor/examinations/*.json` | **P1** |
| Commerce & Finance | `commerce/{products,listings,pricing,storefront,whitelabel,domains}.tsx` | Academy Commerce roles | Commerce, Products | §8 (listing), §15 | `products`, `product_listings`, `promotions` | `ProductsSeed`, `PromosSeed`, storefront/domain seeds | P2 |
| Commerce & Finance | `finance/{finance,earnings,payouts,analytics,reports}.tsx` | Finance Manager | Finance | §18, §19 | `payment_transactions`, `academy_payouts` | `Products6Seed`, academy finance seeds | P2 |
| Platform Operations | `operations/{verify,moderation,taxonomy}.tsx` | Platform Admin | Academies, Moderation, Taxonomy | §4, §5, §20 | `academy_applications`, `moderation_cases`, `industries/categories/subcategories` | `AppsSeed`, `CasesSeed`, `TaxSeed` | **P1** (verify), P2 (taxonomy/moderation) |
| Platform Operations | `core/{dashboard,orgs,users}.tsx` | Platform Admin | Academies, Users | §2, §4 | `academies`, `users` | `OrgsSeed`, `UsersSeed` | P2 |
| Platform Finance | `finance/{commission,finance,payouts,reports,settings}.tsx` | Finance Administrator | Finance | §18 | `commission_rules`, `payment_transactions`, `academy_payouts`, `subscription_plans` | `RulesSeed`, `TxnsSeed` (1,496 records), `PayoutsSeed` | **P1** (commission/payout engine), P3 (reports) |
| Certification Templates | `blueprints/{catalogue,blueprint,discovery}.tsx` | Platform Admin / Template Reviewer | Platform Governance | §6, §7 | `certification_authorities`, `certifications`, `certification_template_versions`, `discovery_jobs` | `ProvidersSeed`, `BlueprintsSeed`, `BlueprintSourcesSeed` | **P1** |
| Candidate Portal | `candidate/portal/{home,exams,billing,learning,results,account,kit}.tsx` | Candidate | Candidates, Commerce | §12, §15 | `entitlements`, `orders`, `users` | `EntitlementsSeed`, `OrdersSeed` per candidate | **P1** |
| Candidate Portal | study planner, performance, readiness screens | Candidate | Analytics | §19 | `readiness_reports`, `candidate_performance` | `GoalSeed`, `SessionsSeed` | P3 |
| Examination Engine | `examination/{start,room,mock,finish}.tsx` | Candidate | Examination Execution | §13, §14 | `examination_attempts`, `candidate_responses`, `examination_results` | `ProfilesSeed` (runtime profiles) | **P1** |
| Corporate Portal | `corporate/portal/{home,people,assign,commerce,insight,settings}.tsx` | Corporate roles | Corporate | §21 (`/corporate/*`) | `corporate_accounts`, `corporate_departments`, `corporate_employees`, `corporate_entitlement_units`, `corporate_assignments`, `corporate_campaigns` | `MembersSeed`, `DeptsSeed`, `CampaignsSeed`, `OrdersSeed` (corporate) | **P1** (account/employee/assignment core, same tier as Academy onboarding) / P2 (campaigns, reporting polish) |

## Screens with no backend equivalent needed (pure UI/simulation, not in the table above)

Persona switcher toolbar, "Reset demo data" control, journey walkthroughs (`journeys.ts`), the MagicPath reference pages (`src/app/reference/`), and the design-system showcase — these are prototype-only scaffolding and are expected to be removed, not ported, when the frontend is wired to the real API.

## Coverage check

Every module row in `BACKEND_CODEBASE_AUDIT.md` §3 appears at least once above. **Refined:** the Corporate row previously carried a "pending scope confirmation" marker; Decision 1 (`MILESTONE_01_ARCHITECTURE_DECISIONS.md`) resolves that question — Corporate is required, and its priority above reflects that it is now scheduled identically to Academy onboarding (P1 for the identity/tenancy/assignment core, not deferred to a trailing milestone).
