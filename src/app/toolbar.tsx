/* VCS Interactive Prototype · reviewer toolbar.
   A compact strip above the application (never overlapping it): prototype label, simulated persona, workspace, demo journeys,
   the current module's screen jumps, reset. Collapsible; on small screens the controls fold behind a "Tools" toggle. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Button, Drawer, Modal, RadioGroup, cx, focusRing } from '@/components/ui';
import type { ResetPlan } from '@/services/dataRecovery';
import { ROLES, WS_LABEL, workspacesOf, type Person, type WsId } from '@/data/domain/personas';
import { JOURNEYS, journeyOf } from '@/app/journeys';

const sel = 'h-7 min-w-0 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
const btn = 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[12px] text-white/85 hover:bg-white/10 hover:text-white cursor-pointer ' + focusRing;

export type JState = { id: string; step: number } | null;

export function Toolbar(p: {
  role: string; person: Person; ws: WsId | null; minimized: boolean; journey: JState;
  onRole: (key: string) => void; onWs: (w: WsId) => void; onMinimize: (m: boolean) => void;
  /** Full reset, or (with the plan shown in the dialog) the current workspace only. */
  onReset: (plan: ResetPlan | null) => void; planWorkspace: () => ResetPlan | null;
  onJourney: (j: JState) => void; onStep: (n: number) => void; toolsRef: (el: HTMLDivElement | null) => void;
}) {
  const [open, setOpen] = useState(false); // small-screen tools
  const [picker, setPicker] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [plan, setPlan] = useState<ResetPlan | null>(null);
  const [scope, setScope] = useState<'all' | 'ws'>('all');
  const openReset = () => { setPlan(p.planWorkspace()); setScope('all'); setConfirm(true); };
  const j = journeyOf(p.journey?.id); const step = j && p.journey ? j.steps[p.journey.step] : undefined;
  const roleEntry = ROLES.find((r) => r.key === p.role);
  return (
    <div role="region" aria-label="Prototype reviewer toolbar" className="shrink-0 border-b border-black/30 bg-ink text-[12px] text-white">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 px-3 py-1.5 md:px-4">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-warning-700 px-2 py-0.5 font-semibold" title="Demonstration data only — nothing is sent, charged or stored on a server"><Icon name="layers" size={13} />VCS Interactive Prototype</span>
        {p.minimized ? (
          <>
            <span className="min-w-0 truncate text-white/80">{roleEntry ? `${roleEntry.label} · ${roleEntry.role}` : p.person.name}</span>
            <button className={cx(btn, 'ms-auto')} onClick={() => p.onMinimize(false)} aria-expanded={false}><Icon name="chevron-down" size={14} />Show tools</button>
          </>
        ) : (
          <>
            <label className="flex min-w-0 items-center gap-1.5"><span className="hidden text-white/70 xl:inline">Prototype Persona – Simulated User</span>
              <select aria-label="Prototype Persona – Simulated User" value={p.role} onChange={(e) => p.onRole(e.target.value)} className={cx(sel, 'max-w-[180px] sm:max-w-[300px]')}>
                {(['Main personas', 'More personas'] as const).map((g) => <optgroup key={g} label={g}>{ROLES.filter((r) => r.group === g).map((r) => <option key={r.key} value={r.key}>{`${r.label} — ${r.role}`}</option>)}</optgroup>)}
              </select></label>
            <button className={cx(btn, 'md:hidden')} onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="vcs-tools"><Icon name="sliders" size={14} />Tools</button>
            <div id="vcs-tools" className={cx('w-full flex-wrap items-center gap-x-2.5 gap-y-1.5 md:flex md:w-auto md:flex-1 md:justify-end', open ? 'flex' : 'hidden')}>
              <label className="flex items-center gap-1.5"><span className="hidden text-white/70 xl:inline">Workspace</span>
                <select aria-label="Current workspace" value={p.ws ?? ''} onChange={(e) => p.onWs(e.target.value as WsId)} className={cx(sel, 'max-w-[190px]')}>
                  {!p.ws && <option value="">Choose…</option>}
                  {workspacesOf(p.person).map((w) => <option key={w} value={w}>{WS_LABEL[w]}</option>)}
                </select></label>
              <button className={btn} onClick={() => setPicker(true)}><Icon name="target" size={14} />Demo Journeys</button>
              <button className={btn} onClick={openReset}><Icon name="refresh" size={14} />Reset demo data</button>
              <button className={btn} onClick={() => p.onMinimize(true)} aria-label="Hide prototype tools"><Icon name="chevron-up" size={14} /><span className="hidden lg:inline">Hide</span></button>
            </div>
          </>
        )}
      </div>
      {!p.minimized && <div ref={p.toolsRef} role="group" aria-label="Screen tools for this module" className={cx('flex flex-wrap items-center gap-2 border-t border-white/10 px-3 py-1 empty:hidden md:px-4', !open && 'max-md:hidden')} />}
      {j && p.journey && step && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-white/10 bg-white/5 px-3 py-1.5 md:px-4" aria-live="polite">
          <span className="min-w-0 font-semibold text-white"><span className="text-white/60">{j.title.split(' · ')[0]} · Step {p.journey.step + 1}/{j.steps.length}</span> {step.title}</span>
          <span className="hidden min-w-0 flex-1 text-white/75 lg:inline">{step.hint}</span>
          <span className="ms-auto flex shrink-0 items-center gap-1">
            <button className={btn} disabled={p.journey.step === 0} onClick={() => p.onStep(p.journey!.step - 1)} aria-label="Previous step"><Icon name="chevron-left" size={14} /><span className="hidden sm:inline">Back</span></button>
            {(step.url || step.role) && <button className={cx(btn, 'bg-white/10')} onClick={() => p.onStep(p.journey!.step)}><Icon name="arrow-right" size={14} />Open step</button>}
            <button className={btn} disabled={p.journey.step >= j.steps.length - 1} onClick={() => p.onStep(p.journey!.step + 1)} aria-label="Next step"><span className="hidden sm:inline">Next</span><Icon name="chevron-right" size={14} /></button>
            <button className={btn} onClick={() => p.onJourney(null)} aria-label="End journey"><Icon name="x" size={14} /></button>
          </span>
          <p className="w-full text-white/75 lg:hidden">{step.hint}</p>
        </div>
      )}
      <Drawer open={picker} onClose={() => setPicker(false)} title="Demo journeys" description="Each journey switches persona and opens the right screen step by step. You perform the action on each screen; everything is simulated.">
        <ul className="space-y-3">
          {JOURNEYS.map((x) => (
            <li key={x.id} className="rounded-card border border-line p-3">
              <p className="text-[14px] font-semibold text-ink">{x.title}</p>
              <p className="mt-1 text-[13px] text-ink-2">{x.summary}</p>
              <ol className="mt-2 list-decimal space-y-0.5 ps-5 text-[12px] text-ink-3">{x.steps.map((s, i) => <li key={i}>{s.title}</li>)}</ol>
              <Button size="sm" className="mt-3" rightIcon="arrow-right" onClick={() => { setPicker(false); p.onJourney({ id: x.id, step: 0 }); }}>{p.journey?.id === x.id ? 'Restart journey' : 'Start journey'}</Button>
            </li>
          ))}
        </ul>
      </Drawer>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Reset demo data?" icon="refresh" tone="warning"
        footer={<><Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button><Button onClick={() => { setConfirm(false); p.onReset(scope === 'ws' ? plan : null); }}>{scope === 'ws' && plan ? `Reset ${plan.label}` : 'Reset all demo data'}</Button></>}>
        <RadioGroup name="vcs-reset-scope" value={scope} onChange={(v) => setScope(v as 'all' | 'ws')} options={[
          { value: 'all', label: 'All demonstration data', hint: 'Every workspace returns to the original sample data: purchases, questions, exams, assignments, attempts, payouts and transactions. The persona and current page stay.' },
          ...(plan ? [{ value: 'ws', label: `Only the ${plan.label}`, disabled: !plan.safe, hint: plan.safe ? `${plan.keys.length ? `${plan.keys.length} saved screen record${plan.keys.length > 1 ? 's in this workspace return' : ' in this workspace returns'} to the sample data.` : 'Nothing has been changed in this workspace yet.'} Kept: ${plan.keeps.join(', ').toLowerCase()}.` : `Not available: ${plan.reason}` }] : []),
        ]} />
        <p className="mt-4 text-[13px] text-ink-3">This can’t be undone. Nothing outside this browser is affected.</p>
      </Modal>
    </div>
  );
}
