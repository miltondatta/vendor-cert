/* Blueprint initiative · Milestone 4 · Official versus mock identification on candidate screens.
   A Standard Certification mock names the certification blueprint it follows, the Academy who made it and the Academy's
   pass mark, and never presents the mock score as an official certification result. */
import { Icon } from '@/components/icons';
import { cx } from '@/components/ui';
import { productAt, academyOf } from '@/data/domain/candidate';
import { EXAMS0, type Exam } from '@/data/domain/vendorExaminations';
import { mockIdentity, type MockIdentity } from '@/services/examRuntime';
import { readKeep } from '@/services/workflows/keepRepository';
import { mockFormatLabel } from '@/services/examCreation';

/** Mock identity of the examination a product delivers, at the version the entitlement holds. */
export function mockOf(productId: string, v?: number): MockIdentity | null {
  const p = productAt(productId, v); if (!p?.examId) return null;
  const ex = readKeep<Exam[]>('ven:exams', () => EXAMS0).find((x) => x.id === p.examId);
  return ex ? mockIdentity(ex, v) : null;
}
export const isBlueprintMock = (productId: string, v?: number) => !!mockOf(productId, v)?.certification;

/** Pass / below text for a mock: always the Academy's pass mark, never an official result. */
export const mockResultText = (pass: boolean, mark: number) => (pass ? `At or above the Academy’s ${mark}% pass mark (mock result)` : `Below the Academy’s ${mark}% pass mark (mock result)`);

export function MockIdentityPanel({ productId, v, stage, className }: { productId: string; v?: number; stage: 'start' | 'result'; className?: string }) {
  const m = mockOf(productId, v); const c = m?.certification; if (!m || !c) return null;
  const p = productAt(productId, v);
  const rows: [string, string][] = [
    ['Examination template', `${c.provider} · ${c.name} (${c.code}) · template ${c.versionLabel}`],
    ['Academy-created mock exam', `${academyOf(p.academyId).name} · ${m.examId} v${m.version} · ${mockFormatLabel(c.format as 'full')}`],
    ['Passing threshold', `${m.academyPass}% — set by the Academy. Official passing score: ${c.officialPass}.`],
    ...(stage === 'result' ? [['Your mock performance', 'Practice score on this Academy’s questions. It is not an official certification result and doesn’t predict one.'], ['Domain-level performance', 'Shown per certification domain in Domain results, weighted by the template’s domain weights.']] as [string, string][] : []),
  ];
  return (
    <section aria-label="Mock examination identity" className={cx('rounded-card border border-info/30 bg-info-50/40 p-4', className)}>
      <p className="flex items-center gap-2 text-[13px] font-semibold text-info-700"><Icon name="info" size={15} />Independent mock examination — not an official {c.provider} exam</p>
      <dl className={cx('mt-2 grid gap-x-6 gap-y-2 text-[13px]', stage === 'result' && 'md:grid-cols-2')}>{rows.map(([k, val]) => <div key={k}><dt className="text-[12px] font-medium text-ink-3">{k}</dt><dd className="text-ink">{val}</dd></div>)}</dl>
    </section>
  );
}
