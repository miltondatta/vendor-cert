/* VCS · account and workspace toolbar.
   A compact strip above the application (never overlapping it): the real signed-in account, the current
   workspace, and (while a guided walkthrough from the landing page is in progress) its step controls.
   Collapsible; on small screens the controls fold behind a "Tools" toggle. The role/persona picker, the
   walkthrough browser and the "reset sample data" control used to live here too — removed at the user's
   request once real sign-in/sign-out made them read as leftover prototype chrome rather than real app
   controls. A role can still be picked from the landing page's own "Choose a workspace to preview" grid,
   and a walkthrough still started from its "Guided walkthroughs" section — this toolbar no longer
   duplicates either. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { cx, focusRing } from '@/components/ui';
import type { ResetPlan } from '@/services/dataRecovery';
import { ROLES, WS_LABEL, workspacesOf, type Person, type WsId } from '@/data/domain/personas';
import { journeyOf } from '@/app/journeys';

const sel = 'h-7 min-w-0 rounded-md border border-white/20 bg-white/10 px-2 text-[12px] text-white cursor-pointer [&_option]:text-ink [&_optgroup]:text-ink ' + focusRing;
const btn = 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[12px] text-white/85 hover:bg-white/10 hover:text-white cursor-pointer ' + focusRing;

export type JState = { id: string; step: number } | null;

export function Toolbar(p: {
  role: string; person: Person; ws: WsId | null; minimized: boolean; journey: JState;
  onRole: (key: string) => void; onWs: (w: WsId) => void; onMinimize: (m: boolean) => void;
  /** Full reset, or (with the plan shown in the dialog) the current workspace only. */
  onReset: (plan: ResetPlan | null) => void; planWorkspace: () => ResetPlan | null;
  onJourney: (j: JState) => void; onStep: (n: number) => void; toolsRef: (el: HTMLDivElement | null) => void;
  /** The real, Keycloak-authenticated account for this browser session — distinct from the simulated persona below. */
  account: { email: string } | null; onSignOut: () => void;
  /** Real backend RBAC, not the simulated persona — only true if this account actually holds the global Super Admin role. */
  isSuperAdmin?: boolean;
}) {
  const [open, setOpen] = useState(false); // small-screen tools
  const j = journeyOf(p.journey?.id); const step = j && p.journey ? j.steps[p.journey.step] : undefined;
  const roleEntry = ROLES.find((r) => r.key === p.role);
  return (
    <div role="region" aria-label="Account and workspace toolbar" className="shrink-0 border-b border-black/30 bg-ink text-[12px] text-white">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 px-3 py-1.5 md:px-4">
        {p.account && (
          <span className="inline-flex min-w-0 shrink-0 items-center gap-1" title="The real, signed-in Keycloak account for this browser session">
            <Icon name="lock" size={13} className="text-white/60" />
            <span className="hidden max-w-[160px] truncate text-white/70 sm:inline">{p.account.email}</span>
            {p.isSuperAdmin && <a href="/admin/real-roles" className={btn} title="Grant or revoke real platform roles for real accounts"><Icon name="shield" size={13} />Role admin</a>}
            <button className={btn} onClick={p.onSignOut}><Icon name="logout" size={13} />Sign out</button>
          </span>
        )}
        {p.minimized ? (
          <>
            <span className="min-w-0 truncate text-white/80">{roleEntry ? `${roleEntry.label} · ${roleEntry.role}` : p.person.name}</span>
            <button className={cx(btn, 'ms-auto')} onClick={() => p.onMinimize(false)} aria-expanded={false}><Icon name="chevron-down" size={14} />Show tools</button>
          </>
        ) : (
          <>
            <button className={cx(btn, 'md:hidden')} onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="vcs-tools"><Icon name="sliders" size={14} />Tools</button>
            <div id="vcs-tools" className={cx('w-full flex-wrap items-center gap-x-2.5 gap-y-1.5 md:flex md:w-auto md:flex-1 md:justify-end', open ? 'flex' : 'hidden')}>
              <label className="flex items-center gap-1.5"><span className="hidden text-white/70 xl:inline">Workspace</span>
                <select aria-label="Current workspace" value={p.ws ?? ''} onChange={(e) => p.onWs(e.target.value as WsId)} className={cx(sel, 'max-w-[190px]')}>
                  {!p.ws && <option value="">Choose…</option>}
                  {workspacesOf(p.person).map((w) => <option key={w} value={w}>{WS_LABEL[w]}</option>)}
                </select></label>
              <button className={btn} onClick={() => p.onMinimize(true)} aria-label="Hide workspace tools"><Icon name="chevron-up" size={14} /><span className="hidden lg:inline">Hide</span></button>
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
    </div>
  );
}
