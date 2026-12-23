/* Academy initiative · Milestone 8 · Where a question is used, read from the Academy's own examinations (current and live
   versions, selected questions and recorded pools), so examinations made in the application are included. */
import { useContext, useMemo } from 'react';
import type { Exam } from '@/types/vendorExaminations';
import { ecur, elive } from '@/data/domain/vendorExaminations';
import { EmCtx } from '@/features/vendor/examinations/kit';
import { useOrg } from '@/features/vendor/organization/kit';

export type QuestionUse = { examId: string; name: string; v: number; status: string; /** Used by the version candidates get. */ live: boolean; published?: string; /** Drawn from a randomized pool. */ pool: boolean };

/** Question id → its uses in the given examinations. Archived examinations are not in use. */
export function questionUses(exams: Exam[]): Map<string, QuestionUse[]> {
  const out = new Map<string, QuestionUse[]>();
  for (const e of exams) {
    if (e.status === 'Archived') continue;
    const live = elive(e), cur = ecur(e);
    for (const ver of live && live.v !== cur.v ? [live, cur] : [cur]) {
      const c = ver.cfg; const isLive = ver.v === live?.v;
      const pooled = [...(c.publishedPool ?? []), ...Object.values(c.certification?.domainPlan?.poolPins ?? {}).flatMap((p) => p.members)];
      for (const [r, pool] of [...c.items.map((i) => [i, false] as const), ...pooled.map((m) => [m, true] as const)]) {
        const list = out.get(r.qid) ?? []; if (list.some((u) => u.examId === e.id && u.v === r.v)) continue;
        out.set(r.qid, [...list, { examId: e.id, name: c.basic.name || e.id, v: r.v, status: ver.status, live: isLive, published: isLive ? ver.published : undefined, pool }]);
      }
    }
  }
  return out;
}

/** The uses of the current Academy's questions. */
export function useQuestionUses() {
  const { org, dataMode } = useOrg(); const all = useContext(EmCtx)?.exams;
  const exams = useMemo(() => (dataMode === 'empty' ? [] : (all ?? []).filter((e) => e.orgId === org.id)), [all, org.id, dataMode]);
  const map = useMemo(() => questionUses(exams), [exams]);
  return { exams, usesOf: (qid: string) => map.get(qid) ?? [], publishedUses: (qid: string) => (map.get(qid) ?? []).filter((u) => u.live) };
}
