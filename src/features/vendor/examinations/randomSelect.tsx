/* VCS · "Select random questions" panel, used on the question bank step and in the selection workspace. */
import { useState } from 'react';
import { Button, Checkbox, cx, focusRing } from '@/components/ui';
import { Panel } from '@/features/vendor/organization/kit';
import { liveVersion } from '@/data/domain/vendorQuestions';
import { ecur, type Exam } from '@/data/domain/vendorExaminations';
import { useEm } from '@/features/vendor/examinations/kit';
import { NumIn, useSet } from '@/features/vendor/examinations/wizard';
import { isBlueprintExam, pickRandom, questionsNeeded, randomCandidates } from '@/services/examCreation';

export function RandomSelect({ e }: { e: Exam }) {
  const { questions, banks, toast } = useEm();
  const set = useSet(e);
  const c = ecur(e).cfg; const std = isBlueprintExam(c);
  const [bank, setBank] = useState(''); const [typed, setTyped] = useState<number | null>(null); const [unmapped, setUnmapped] = useState(true);
  const options = banks.filter((b) => b.orgId === e.orgId && (c.pool.banks.length ? c.pool.banks.includes(b.id) : b.status !== 'Archived'));
  const from = options.some((b) => b.id === bank) ? bank : '';
  const plan = questionsNeeded(c, questions, e.orgId); const needed = std || plan ? plan : null;
  const count = Math.floor(typed ?? needed ?? 10);
  const found = randomCandidates(c, questions, e.orgId, { bank: from, unmapped }).length;
  const run = () => {
    const next = pickRandom(c, questions, e.orgId, { count, bank: from, unmapped });
    const added = next.items.slice(c.items.length); const n = added.length;
    if (!n) { toast({ tone: 'error', title: 'No questions selected', body: 'No approved question in these banks can be used for the places that are still open.' }); return; }
    set((x) => ({ ...x, items: next.items })); setTyped(null);
    const mix = ['Easy', 'Medium', 'Hard'].map((l) => `${l} ${added.filter((i) => liveVersion(questions.find((q) => q.id === i.qid)!)!.meta.difficulty === l).length}`).join(' · ');
    toast({ tone: n < count ? 'warning' : 'success', title: n < count ? `${n} of ${count} questions selected` : `${n} question${n === 1 ? '' : 's'} selected`, body: `${mix}.${n < count ? ' The banks have no more questions that fit.' : ''}` });
  };
  return (
    <Panel title="Select random questions">
      <p className="mb-3 text-[13px] text-ink-2">Picks approved questions for you, mixing Easy, Medium and Hard as evenly as the banks allow{std ? ' and filling each template domain up to its target' : c.multi ? ' and spreading them over the sections' : ''}. You can remove or change any of them afterwards.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-[13px] font-medium">From<select aria-label="Bank for random selection" value={from} onChange={(x) => setBank(x.target.value)} className={cx('mt-1 block h-10 max-w-full rounded-control border border-line bg-surface px-2 text-[14px] cursor-pointer', focusRing)}><option value="">{c.pool.banks.length ? 'All chosen banks' : 'All banks'}</option>{options.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <div className="text-[13px] font-medium">Number of questions<div className="mt-1"><NumIn label="Number of random questions" value={count} onChange={setTyped} /></div></div>
        <Button leftIcon="sparkle" disabled={count < 1 || !found} onClick={run}>Select random questions</Button>
      </div>
      {std && <div className="mt-3"><Checkbox checked={unmapped} onChange={setUnmapped} label="Also use questions without a template domain" description="They are placed in a domain that still needs questions. Check that the domain fits." /></div>}
      <p className="mt-3 text-[12px] text-ink-3">{found} question{found === 1 ? '' : 's'} available{needed !== null ? ` · ${needed} still needed` : ''}.{needed !== null && needed > found ? ' The banks don’t have enough questions, so only part of the examination can be filled.' : ''}</p>
    </Panel>
  );
}
