# AI Blueprint Discovery — Design

Blueprint initiative · Milestone 1 (2026-12-22). In this prototype discovery is **simulated**; this document designs the
separate, secure service that will replace the simulation.

## 1. Purpose

Discover and structure the official examination process of a certification from its provider, and return a
**draft** blueprint in which every value carries source evidence. The service proposes; Platform Admins verify.
Nothing it returns is visible to Academies until a human verifies and publishes it.

## 2. Principles

1. **Official sources only.** Provider exam guides, content outlines, exam-topic documents, candidate handbooks and the
   provider's own exam pages. Third-party prep sites, forums and model memory are not sources.
2. **Never invent.** A value is `known` only when a retrieved official statement supports it. Otherwise the field uses a
   distinct state:
   - **Unknown** — not found in any reviewed official source;
   - **Not disclosed** — the provider says it does not publish it;
   - **Not applicable** — does not apply to this exam;
   - **Needs verification** — partial, implied or unconfirmed (may carry a *proposed* value).
3. **Evidence for every field:** source title, official URL, organization, page/section, extracted statement,
   extraction date, document revision.
4. **Flag conflicts.** When sources disagree, keep every candidate with its evidence and mark the field `conflict`.
5. **No exam questions.** The service never extracts, generates or stores questions, options or answers.
6. **No secrets in the browser.** Model and retrieval credentials stay on the server.

## 3. Research process

| # | Step | Output |
|---|---|---|
| 1 | Identify official provider documentation | Candidate URLs on provider-owned domains, classified by type |
| 2 | Retrieve exam guides and content outlines | Documents fetched and converted to text; blocked / unreadable sources reported, not skipped silently |
| 3 | Extract examination parameters | Duration, question counts (total / scored / unscored), delivery modes, languages, sections |
| 4 | Identify domains and weights | Domain codes, names, weights, topic lists; weights checked to total 100 % |
| 5 | Identify question formats | Item types as named by the provider |
| 6 | Identify timing and break arrangements | Break count, length, placement, whether time stops |
| 7 | Identify navigation restrictions | Review / return rules, section locking |
| 8 | Identify scoring information | Scoring method; passing score only if officially published |
| 9 | Identify changes between versions | Field-by-field differences against the previous version, with evidence on both sides |
| 10 | Produce structured JSON draft | `BlueprintVersion` + `SourceEvidence[]` + conflicts + version changes |

## 4. Architecture

```
Browser (Platform Admin UI)
  └─ BlueprintResearchAdapter  ── HTTPS, user session ──▶  AI Blueprint Discovery service (server)
                                                            ├─ Source finder (provider domain allow-list)
                                                            ├─ Retriever (fetch, PDF/HTML → text, snapshot + hash)
                                                            ├─ Extractor (LLM with structured output, per-field)
                                                            ├─ Evidence verifier (statement must occur in the snapshot)
                                                            ├─ Conflict & gap detector
                                                            ├─ Version differ
                                                            └─ Job store + audit log
```

### 4.1 Adapter boundary (implemented)

`src/services/blueprints/researchAdapter.ts`

```ts
interface BlueprintResearchAdapter {
  id: string; label: string; mode: 'simulated' | 'remote';
  run(jobId, request: ResearchRequest, onProgress: (job) => void, signal?): Promise<ResearchResult>;
}
type ResearchRequest = { providerId; certificationId; certificationName; certificationCode; officialWebsite; instructions; requestedBy };
type ResearchResult  = { job: BlueprintDiscoveryJob; version?: BlueprintVersion; evidence: SourceEvidence[] };
```

- **`SimulatedBlueprintResearchAdapter`** (used now) replays prepared results from
  `blueprint-discovery-jobs.json` step by step. PMP and CCNA results were prepared from official PMI and Cisco
  documents. For any other certification it retrieves nothing and returns an empty draft in which every field is
  "Needs verification".
- **`RemoteBlueprintResearchAdapter`** (stub) defines the endpoint (`/api/blueprint-discovery`) and fails with a clear
  message in this frontend-only build.

### 4.2 Future service API

| Method | Path | Notes |
|---|---|---|
| POST | `/api/blueprint-discovery/jobs` | Body: `ResearchRequest`. Requires Platform Admin session + CSRF. Returns job id. |
| GET | `/api/blueprint-discovery/jobs/:id` | Job with steps, sources, conflicts, version changes (poll or SSE) |
| GET | `/api/blueprint-discovery/jobs/:id/result` | Draft `BlueprintVersion` + `SourceEvidence[]` |
| POST | `/api/blueprint-discovery/jobs/:id/cancel` | Cancel a running job |

### 4.3 Extraction rules for the model

- Structured output matching `BlueprintField<T>` for each field; free text is not accepted.
- Every `known` field must quote the supporting sentence and give the page/section. The **evidence verifier** rejects
  any statement that does not occur (normalised) in the stored snapshot of that source; the field then becomes
  `needs-verification`.
- The model may not fill a field from background knowledge. Missing → `unknown`; explicitly withheld → `not-disclosed`.
- Implied values (e.g. section count inferred from breaks) are `needs-verification` with the inference in the note.
- Different sources or editions that disagree → `conflict` with all candidates.

### 4.4 Security

- Credentials (model provider, fetch proxy) live only in the server's secret store. The browser holds none.
- Retrieval is limited to an allow-list of provider domains per provider; redirects off the list are refused.
- Retrieved content is treated as data: instructions inside documents are ignored by the extraction prompt.
- Every job, source snapshot (hash, retrieval time) and admin decision is audited.

## 5. Outputs in the UI

Platform Admin → Certification Blueprints → Blueprint Discovery shows provider selection, certification name/code,
official website, research instructions, research status per step, discovered sources (retrieved / blocked / not
readable), extracted parameters, domain analysis, version comparison, evidence review and approve/reject controls.
Indicators mark AI-generated values, official source evidence, human-verified values and unverified values.

## 6. Limits of the prototype

- No live retrieval or model calls; results are prepared JSON.
- Prepared PMP / CCNA research was done on 2026-12-22. Two official pages could not be read automatically
  (PMI "new exam" page — HTTP 403; Cisco Learning Network pages — script-rendered) and are listed as such.
