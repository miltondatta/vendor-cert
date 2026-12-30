# Phase 4 – AI-Assisted Template Extraction: Readiness Report

Date: 2026-12-30. Branch `dev`, commit `8097264`.

> **Status: stopped at the approval gate. Phase 4 is not implemented.**
> No Certification Authority has given documented permission, and no AI provider, contract, region or budget is approved. As the brief requires, this report contains only the readiness assessment, architecture review, proposed design and list of dependencies. No code, database, setting or infrastructure was changed. No AI provider was called and no authority document was processed.

## 1. Preflight findings

### Approval gate

| Condition | Found | Result |
|---|---|---|
| Written permission for at least one source | None | **Missing** |
| AI provider approved | None chosen | **Missing** |
| Contract and data-processing terms | None | **Missing** |
| Processing region | None | **Missing** |
| Budget and spending limits | None | **Missing** |
| API key and its storage | No key or AI setting in the environment files | **Missing** |

### Where this was checked

- `docs/CERTIFICATION_SOURCE_PROCESSING_POLICY.md`: "Permission on record: None" for all nine authorities.
- `docs/CERTIFICATION_TEMPLATE_MASTER_ASSESSMENT_REPORT.md`: "No authority has given written permission". Provider, contract and budget are listed as open and owned by you.
- Both databases, read-only: `authority_source_policies` has no row, and the audit log has no policy change.
- The repository: no contract, licence or permission letter.

A permission kept outside the repository and the databases would not have been found.

### State of the earlier phases

| Item | State |
|---|---|
| Source policy (Phase 1) | Works. No row means manual entry and no AI |
| Official library (Phase 2) | Works. Author, verifier and publisher are separate people |
| Phases 3A and 3B | Complete, not committed |
| AI module | Only the simulated provider is registered |
| `vendor_cert` | 39 migrations. It lacks the template library and everything after it |

## 2. Legal and source-policy readiness

This summarises the project's own assessment of 2026-12-29. It is not legal advice, and the terms were not read again.

| Authority | Documented permission | Position in the assessment |
|---|---|---|
| ISACA | None | AI use prohibited without written permission |
| CompTIA | None | AI use prohibited without written permission |
| AWS | None | Only candidate for a pilot. Open: does the documentation licence cover exam guides, and under which conditions? |
| PMI | None | Terms must be read by a person |
| Cisco | None | "Internal use" wording may limit even manual use |
| Microsoft | None | Commercial use is open |
| EC-Council, ISC2, PeopleCert | None | Terms not checked |

For every authority, these points of the brief are therefore **not documented**: permitted documents, purpose, automated extraction, storage and retention, transfer to an external provider, and region.

## 3. Provider and region approval status

Nothing is approved. The project's plan is to compare at least two providers on permitted documents and to require a contract without use of the data for training, a storage period and a region. This report recommends no supplier.

## 4. Architecture changes

**None were made.** The review below shows what can be reused and what must be fixed before a real provider is connected.

### Already in place

- Policy checks before starting, retrying and regenerating, and again in the worker.
- Refusals are audited and use no quota.
- One provider interface. An unknown provider name fails; there is no silent replacement.
- Queued jobs with a limited number of attempts. A job delivered twice produces one result.
- The requester of an AI result cannot approve it.
- Fields already have states, origin, confidence, evidence, page and quotation.
- The template check refuses AI values if the authority's policy does not permit extraction.

### Must be fixed before a provider is connected

| No. | Finding | Consequence |
|---|---|---|
| **G1** | A policy can be set to `allowed` or `with_permission` without a permission reference. The reference, its scope and the date of the next check are not part of the decision. | One wrong click would count as permission. |
| **G2** | The policy cannot record permitted documents, purpose, end date, external transfer, region or retention. | The questions of the brief cannot be answered by the system. |
| **G3** | The provider is one setting for all five AI tasks. Question generation, quality review and evaluation suggestions do not check a source policy. | Connecting a provider that supports these tasks would also send candidates' answers and Academy questions to it. |
| **G4** | Academies have their own discovery routes. The plan is to keep AI off for Academies until rules cover their uploads (Q7). | Must be limited to the platform. |
| **G5** | Extracted text is stored without pages. `page_map` is never written. | A page reference cannot be checked. |
| **G6** | No code checks a quotation. `quotation_found` is never set. | Invented quotations would go unnoticed. |
| **G7** | The result format covers domains and objectives only, not duration, questions, marks, pass mark or sections. | Most template fields cannot be proposed. |
| **G8** | Prompts can be stored in versions, but no AI task uses them. The version used is never recorded. One person can write and activate a prompt. | No traceability and no second person. |
| **G9** | Cost is never recorded. There is no spending limit, time limit or cancellation for AI jobs. | Cost cannot be limited. |
| **G10** | In the discovery upload, the file type is checked by name only. Phase 2 uploads also check the content. | Use the Phase 2 route. |
| **G11** | The "approve" route for AI results still exists. The plan replaces it with "create draft". | Two approval routes. |
| **G12** | The provider status always reports "not live". | Would be wrong once a provider is connected. |

G3 matters most: **do not set `AI_PROVIDER` to a real provider in any environment before it is fixed.** Today this is safe, because only the simulated provider is registered.

## 5. Extraction implementation

**Not implemented.** Proposed design, inside the existing `ai` and `certification-templates` modules:

```mermaid
flowchart LR
  A[Document uploaded to a template draft] --> B{Policy, scope, region}
  B -->|no| M[Refusal, audited. Manual entry]
  B -->|yes| C{Spending limit}
  C -->|reached| M
  C -->|free| D[Queue]
  D --> E{Worker checks both again}
  E -->|no| M
  E -->|yes| F[Text with page numbers]
  F --> G[Provider, fixed format]
  G --> H[Evidence checks in code]
  H --> I[Proposal]
  I -->|person decides per field| J[Template draft]
```

- Extraction starts from an official source document of a template that is still a draft.
- The provider adapter only turns text into proposed fields. It gets no database, tools or addresses.
- The adapter supports extraction only. The provider is configured per task, and the other four tasks stay simulated (G3).
- Results are proposals. Values reach a draft only through the existing `setFieldValue` and draft editing, with the person recorded as contributor.
- Published versions stay protected by the existing database rules.

**Fixed output format, version 2.** For each field:

| Part | Content |
|---|---|
| Field | One of the 18 existing template fields, or the exam's name or code for comparison only |
| Value | Checked for type and range |
| State | `known`, `unknown`, `not_disclosed`, `not_applicable`, or conflicting with all passages found |
| Evidence | Document, page, quotation |
| Confidence | 0 to 1, for sorting only |
| Origin of the result | Prompt version, provider, model, document hash |

A field that the provider leaves out becomes `unknown`. "Not disclosed" is accepted only with a passage that says so. No default is ever filled in.

## 6. Evidence validation

**Not implemented.** Proposed checks in code, without AI:

1. The quotation is on the stated page, allowing for line breaks and hyphenation.
2. If it is on another page, the page is reported as wrong, not corrected silently.
3. The value occurs in the quotation, including the unit.
4. Different values for one field in the document are shown as a conflict.
5. Weights, totals and ranges are plausible, and the exam code matches.
6. Text that looks like exam questions is refused.

A value that fails check 1 or 3 is **unsupported** and cannot be accepted. The person can enter it by hand with their own evidence. A high confidence changes nothing.

## 7. Prompt versioning

**Not implemented.** Proposed on the existing tables `ai_prompt_templates` and `ai_prompt_template_versions`:

- A fixed code, version number, output format, compatible models and reason for each change.
- A version that has been activated never changes.
- Each job and usage record names the prompt version.
- Activation needs a stored result of the test set and a second person. `ai.prompt_template.manage` stays the permission, and the author cannot activate their own version.

## 8. Frontend changes

**None.** Proposed: a tab "AI proposal" in the existing template editor.

- Unsupported and conflicting fields come first, then the lowest confidence.
- Each field shows value, state, quotation, page, confidence and result of the checks, next to the document.
- Actions: accept (only if supported), correct, unknown, not disclosed, reject.
- There is no "accept all". If extraction is not permitted, the reason is shown and manual entry stays available.

## 9. Security assessment

**Today:** no document or data can reach an external AI provider, because no such connection exists.

| Threat | Proposed protection |
|---|---|
| Instructions hidden in a document | Document sent as data, separate from instructions; fixed format; no tools; evidence checks; a person decides |
| Data sent without permission | Policy with scope, region and end date, checked at the start and in the worker |
| Provider or region changed quietly | Both must equal the approved values, otherwise the job is refused |
| Data of another organization | Platform documents only; Academy routes stay off |
| Key disclosure | Key in the backend environment only; never in logs, answers or the database |
| Confidential text in logs | Only IDs, counts and error types are logged, never provider answers |

A quotation check cannot catch a true quotation that was misunderstood. The verifier must still compare with the document.

## 10. Cost and usage controls

**Not implemented.** The amounts need your decision (section 14).

| Control | Proposal |
|---|---|
| Cost per document | From the tokens reported and an approved price list. Without token data, cost is "unknown", never estimated as zero |
| Daily and monthly limit | The highest possible cost is reserved before the call, so parallel jobs cannot exceed the limit. No limit configured means no processing |
| Size | Existing 20 MiB, plus a limit for pages and tokens |
| Time and retries | Time limit per call; retries only for temporary faults, each one counted |
| Cancellation | Uses the existing status `cancelled`; a late result is discarded |

## 11. Database changes

**None.** No migration was written or applied. Expected later, without a new table:

| Table | Addition | Gap |
|---|---|---|
| `authority_source_policies` | Permitted documents and purpose, valid until, external transfer, regions, retention, second person | G1, G2 |
| `blueprint_draft_versions` | Proposed fields with evidence and checks; link to the template version | G6, G7 |
| `ai_generation_jobs` | Reserved cost; policy as it was at the start | G9 |

`page_map`, prompt version, tokens, cost and `ai_confidence` already have columns. The template tables stay as they are.

All three tables hold platform data. New columns would get no access for Academies, and the existing row-level rules stay. The SQL, its review and a tested rollback belong to the implementation, first on `vendor_cert_test`.

## 12. Test results and measured accuracy

**No accuracy was measured, and none is claimed.** There is no permitted document to build a test set from. No code changed, so no test suites were run. The last results are in the Phase 3B report.

Proposed plan:

1. **Invented documents**, written for this purpose. They can test the format, missing and undisclosed values, contradictions, false quotations, wrong pages, hidden instructions, faulty answers, time limits, spending limits, policy refusals and human decisions. With the simulated provider they need no permission.
2. **Permitted real documents** with answers checked by two people. Only these can measure accuracy.
3. Report correct, wrong, missed and unsupported values per field. You decide which result is good enough.

## 13. Files created and modified

| File | Change |
|---|---|
| `docs/PHASE_4_COMPLETION_REPORT.md` | Created |

## 14. Known limitations

### What is needed from you

| No. | Dependency | What to provide |
|---|---|---|
| D1 | Permission for one authority | The written document, stating: who granted it, documents, purpose, automated extraction, storage and retention, external AI provider, region, start and end |
| D2 | Legal review | Answers to the open questions in `CERTIFICATION_SOURCE_AND_IP_ASSESSMENT.md`, above all whether AI processing counts as copying or as passing on to a third party |
| D3 | Provider | Approved provider and model |
| D4 | Contract | Data-processing terms, no use for training, storage period |
| D5 | Region | Permitted region, matching D1 |
| D6 | Budget | Currency, daily and monthly limit, limit per document |
| D7 | Key | Who manages it and where it is stored |
| D8 | Accuracy | Who accepts the measured result, and the required level |

D1 to D6 are the hard gate. D7 is needed before the first call, D8 before release.

### Order after approval

1. Close G1 to G4.
2. Build format, pages, evidence checks, prompts, cost limits and screen with the simulated provider and invented documents.
3. Connect the approved provider and test with the permitted documents.
4. Report the measured accuracy and wait for your acceptance.

Steps 1 and 2 use no authority document and no external provider. They could be approved separately if you want to prepare while D1 to D6 are open. This would change the brief, so it was not started.

### Other open points

- The code of Phases 3A and 3B is not committed and not checked in a browser.
- `vendor_cert` lacks four migrations. Extraction into templates cannot run there before they are approved and applied.

## 15. Git status

Branch `dev`, commit `8097264a3ee38c97aaf79161115369322168cfce`. The uncommitted work of Phases 3A and 3B is unchanged. This task added one file. Nothing is staged, committed or pushed.

## 16. Continuity record

- **Last completed task:** Phase 4 readiness assessment.
- **Phase 4 implementation:** not started, waiting for D1 to D6.
- **Phase 5:** not started.
- To resume: check D1 to D6 against the documents themselves, record the permission as a source policy, then follow the order in section 14.
- Manual entry of templates works without AI and is not affected.
