/* One blueprint result, old or new. The contract is the backend's own
   (backend/src/modules/ai/blueprint-result.contract.ts): the same file reads
   the stored record there and gives the types here. A result that does not
   fit it is reported as such; it never takes the page down. */
import { Alert, Badge, EmptyState } from '@/components/ui';
import { readBlueprintResult, type BlueprintDomain, type BlueprintResult, type BlueprintTopic } from '../../../../backend/src/modules/ai/blueprint-result.contract';
import { FieldBadge, FieldValue } from './kit';

/** `result` comes from the API; a backend from before the contract sends only the stored columns. */
export type StoredResult = { result?: BlueprintResult; domains?: unknown; flags?: unknown; weightingComplete?: unknown; weightingTotal?: unknown };
export const resultOf = (v: StoredResult): BlueprintResult => v.result ?? readBlueprintResult(v);

export const weightingLabel = (r: BlueprintResult) =>
  r.state === 'invalid' ? 'Result can’t be read in full' : r.weightingComplete ? `${r.weightingTotal ?? 100}% weighting` : 'Weighting incomplete';

const Inferred = () => <Badge tone="warning">Inferred, not stated by the source</Badge>;

function Topics({ topics }: { topics: BlueprintTopic[] }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5">
      {topics.map((t, i) => (
        <li key={i} className="rounded-card border border-line bg-surface-2 px-2 py-0.5 text-[12px] text-ink-2">
          {t.code} {t.title}
          {t.subTopics.length > 0 && <Topics topics={t.subTopics} />}
        </li>
      ))}
    </ul>
  );
}

function DomainCard({ d }: { d: BlueprintDomain }) {
  const questions = d.recommendedMockQuestionCount;
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[12px] text-ink-3">{d.code}</span>
        <span className="text-[14px] font-semibold text-ink">{d.name || 'Unnamed domain'}</span>
        <FieldValue field={d.weight} unit="%" />
        <FieldBadge field={d.weight} />
        {d.inferred && <Inferred />}
      </div>
      {d.description.state === 'known' && d.description.value && <p className="mt-1.5 text-[13px] text-ink-2">{d.description.value}</p>}
      {questions.state === 'known' && questions.value != null && <p className="mt-1.5 text-[12px] text-ink-3">Suggested mock questions: {questions.value}</p>}
      {d.topics.length > 0 && <Topics topics={d.topics} />}
      {d.extra && <details className="mt-2 text-[12px] text-ink-3"><summary className="cursor-pointer">Other recorded details</summary><pre className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{JSON.stringify(d.extra, null, 2)}</pre></details>}
    </li>
  );
}

export function BlueprintResultView({ version }: { version: StoredResult }) {
  const r = resultOf(version);
  return (
    <>
      {r.state === 'invalid' && (
        <div className="px-5 pt-4">
          <Alert tone="error" title="This stored result is incomplete or malformed">
            It can’t be submitted or approved. The stored record is unchanged{r.domains.length > 0 ? '; the parts that could be read are shown below' : ''}.
            <ul className="mt-1 list-inside list-disc">{r.issues.slice(0, 10).map((issue, i) => <li key={i} className="font-mono text-[12px]">{issue}</li>)}</ul>
            {r.issues.length > 10 && <p className="mt-1">And {r.issues.length - 10} more.</p>}
          </Alert>
        </div>
      )}
      {r.domains.length > 0 ? <ul className="divide-y divide-line">{r.domains.map((d, i) => <DomainCard key={i} d={d} />)}</ul> : <EmptyState icon="layers" title="No domains recorded" />}
      {r.flags.length > 0 && (
        <div className="border-t border-line px-5 py-3"><p className="mb-1 text-[12px] font-medium text-ink-3">Flags</p><ul className="list-inside list-disc text-[13px] text-ink-2">{r.flags.map((f, i) => <li key={i}>{f.message}</li>)}</ul></div>
      )}
    </>
  );
}
