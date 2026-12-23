/* VCS Interactive Prototype · landing page and system screens (not found, access).
   Built only from the M1 design system; no new visual language. */
import { Component, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Badge, Button, cx, focusRing } from '@/components/ui';
import { BrandMark } from '@/layouts/AppShell';
import { ROLES, WS_ICON, WS_LABEL, personOf, type RoleEntry, type WsId } from '@/data/domain/personas';
import { JOURNEYS } from '@/app/journeys';
import type { StorageIssue } from '@/services/demoStore';

export function Landing({ onRole, onJourney, onMarket }: { onRole: (key: string) => void; onJourney: (id: string) => void; onMarket: () => void }) {
  const main = ROLES.filter((r) => r.group === 'Main personas' && r.key !== 'visitor');
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-app">
      <div className="bg-nav text-white">
        <div className="mx-auto max-w-[1200px] px-4 py-10 md:px-8 md:py-14">
          <BrandMark />
          <h1 className="mt-6 max-w-3xl text-[28px] font-semibold leading-tight md:text-[36px]">VCS Interactive Prototype</h1>
          <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-white/85">
            One navigable prototype of the Vendor Certification Simulator: the public marketplace, sign-in and onboarding, Platform Admin, the Academy,
            Candidate and Corporate workspaces and the examination environment, built from the approved design milestones.
          </p>
          <p className="mt-2 max-w-2xl text-[13px] text-white/70">Demonstration data only. Sign-in, payments, invitations, email, storage and DNS are simulated in this browser; nothing is sent or charged.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={onMarket} leftIcon="store" className="bg-white! text-brand-dark! hover:bg-white/90!">Enter Public Marketplace</Button>
            <a href="#personas" className={cx('inline-flex h-10 items-center gap-2 rounded-control border border-white/40 px-4 text-[14px] font-semibold text-white hover:bg-white/10', focusRing)}><Icon name="users" size={16} />Enter Demo Workspace</a>
          </div>
        </div>
      </div>
      <main className="mx-auto max-w-[1200px] px-4 py-8 md:px-8">
        <section id="personas" aria-labelledby="h-personas" className="scroll-mt-4">
          <h2 id="h-personas" className="text-[20px] font-semibold">Select a demo persona</h2>
          <p className="mt-1 text-[14px] text-ink-2">Prototype Persona – Simulated User. One account per person; people with several memberships can switch workspace from the account menu.</p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {main.map((r) => <PersonaCard key={r.key} r={r} onSelect={() => onRole(r.key)} />)}
          </ul>
        </section>
        <section aria-labelledby="h-journeys" className="mt-10">
          <h2 id="h-journeys" className="text-[20px] font-semibold">Demo journeys</h2>
          <p className="mt-1 text-[14px] text-ink-2">Guided, end-to-end walkthroughs. The toolbar shows each step; you perform the action on the screen.</p>
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {JOURNEYS.map((j) => (
              <li key={j.id} className="flex flex-col rounded-card border border-line bg-surface p-4">
                <h3 className="text-[15px] font-semibold">{j.title}</h3>
                <p className="mt-1 flex-1 text-[13px] text-ink-2">{j.summary}</p>
                <div className="mt-3 flex items-center justify-between gap-2"><span className="text-[12px] text-ink-3">{j.steps.length} steps</span>
                  <Button size="sm" variant="outline" rightIcon="arrow-right" onClick={() => onJourney(j.id)}>Start journey</Button></div>
              </li>
            ))}
          </ul>
        </section>
        <p className="mt-10 border-t border-line pt-4 text-[12px] text-ink-3">Frontend prototype for stakeholder review. Not a production application; permissions are simulated and not enforced by a server. <a href="/design-system" className="underline hover:text-ink">Design system reference</a></p>
      </main>
    </div>
  );
}

function PersonaCard({ r, onSelect }: { r: RoleEntry; onSelect: () => void }) {
  const p = personOf(r.person);
  return (
    <li>
      <button onClick={onSelect} className={cx('flex h-full w-full items-start gap-3 rounded-card border border-line bg-surface p-4 text-start hover:border-brand hover:bg-brand-50 cursor-pointer', focusRing)}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={WS_ICON[r.ws]} size={18} /></span>
        <span className="min-w-0">
          <span className="block text-[14px] font-semibold">{r.label}</span>
          <span className="block truncate text-[13px] text-ink-2">{r.role}</span>
          <span className="mt-1.5 flex flex-wrap gap-1">{(['candidate', 'academy', 'corporate', 'admin'] as const).filter((w) => p.ws[w]).map((w) => <Badge key={w} tone={w === r.ws ? 'brand' : 'neutral'}>{WS_LABEL[w]}</Badge>)}</span>
        </span>
      </button>
    </li>
  );
}

function Frame({ icon, title, children }: { icon: 'search' | 'lock' | 'user'; title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto bg-app px-4 py-12">
      <div className="w-full max-w-xl rounded-card border border-line bg-surface p-6 shadow-sm md:p-8">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-dark"><Icon name={icon} size={20} /></span>
        <h1 className="mt-4 text-[22px] font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export function NotFound({ path, onHome, onMarket }: { path: string; onHome: () => void; onMarket: () => void }) {
  return (
    <Frame icon="search" title="Page not found">
      <p className="mt-2 text-[14px] text-ink-2">There is no prototype screen at <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px] [overflow-wrap:anywhere]">{path}</code>.</p>
      <div className="mt-5 flex flex-wrap gap-2"><Button onClick={onHome} leftIcon="home">Prototype home</Button><Button variant="outline" onClick={onMarket} leftIcon="store">Public marketplace</Button></div>
    </Frame>
  );
}

export function NoAccess({ ws, who, signedIn, options, onRole, onHome, onSignIn }: { ws: WsId; who: string; signedIn: boolean; options: RoleEntry[]; onRole: (k: string) => void; onHome: () => void; onSignIn: () => void }) {
  return (
    <Frame icon={signedIn ? 'lock' : 'user'} title={signedIn ? `${who} can’t open the ${WS_LABEL[ws]}` : `Sign in to open the ${WS_LABEL[ws]}`}>
      <p className="mt-2 text-[14px] text-ink-2">
        {signedIn ? 'This simulated user has no membership for this workspace, so its navigation and data stay hidden. In the product this check happens on the server.' : 'Workspaces are only available to signed-in members.'}
      </p>
      {options.length > 0 && <>
        <p className="mt-5 text-[13px] font-semibold text-ink-2">Continue as a prototype persona with access</p>
        <ul className="mt-2 space-y-2">{options.map((r) => (
          <li key={r.key}><button onClick={() => onRole(r.key)} className={cx('flex w-full items-center justify-between gap-3 rounded-control border border-line px-3 py-2.5 text-start text-[14px] hover:bg-surface-2 cursor-pointer', focusRing)}>
            <span className="min-w-0"><span className="font-semibold">{r.label}</span><span className="block truncate text-[12px] text-ink-3">{r.role}</span></span><Icon name="arrow-right" size={16} className="shrink-0 text-ink-3" /></button></li>))}
        </ul>
      </>}
      <div className="mt-5 flex flex-wrap gap-2">{!signedIn && <Button onClick={onSignIn} leftIcon="user">Sign in (simulated)</Button>}<Button variant="outline" onClick={onHome} leftIcon="home">Go to my workspace</Button></div>
    </Frame>
  );
}

/** Shown once after launch when saved demo data had to be repaired, comes from another version, or cannot be saved. */
export function RecoveryBanner({ issues, onDismiss, onReset }: { issues: StorageIssue[]; onDismiss: () => void; onReset: () => void }) {
  const serious = issues.some((i) => i.kind === 'seed-changed' || i.kind === 'damaged' || i.kind === 'newer-version');
  return (
    <div role="status" aria-live="polite" className="flex shrink-0 flex-wrap items-start gap-x-3 gap-y-2 border-b border-warning-500/40 bg-warning-50 px-3 py-2 text-[13px] text-ink md:px-4">
      <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-warning-700" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Saved demo data needed attention</p>
        <ul className="mt-0.5 space-y-0.5 text-ink-2">{issues.map((i) => <li key={i.kind + i.detail}>{i.detail}</li>)}</ul>
      </div>
      <div className="flex shrink-0 gap-2">
        {serious && <Button size="sm" variant="outline" onClick={onReset} leftIcon="refresh">Reset demo data</Button>}
        <Button size="sm" variant="ghost" onClick={onDismiss}>Dismiss</Button>
      </div>
    </div>
  );
}

/** Shown while a workspace's code is loading (first visit only). */
export function WorkspaceLoading({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="grid min-h-0 flex-1 place-items-center bg-app px-4">
      <div className="flex items-center gap-3 text-[14px] text-ink-2">
        <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-line border-t-brand" />
        Opening the {label}…
      </div>
    </div>
  );
}

const isChunkError = (e: Error) => /dynamically imported module|Importing a module script failed|Loading chunk|error loading dynamically/i.test(e.message);

/** Contains a failing screen so the rest of the prototype (toolbar, navigation) keeps working. */
export class ScreenBoundary extends Component<{ resetKey: string; onHome: () => void; onReset?: () => void; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error('[VCS] screen error', error); }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    const e = this.state.error;
    if (!e) return this.props.children;
    const chunk = isChunkError(e);
    return (
      <Frame icon="search" title={chunk ? 'This workspace couldn’t be loaded' : 'This prototype screen couldn’t be shown'}>
        <p className="mt-2 text-[14px] text-ink-2">
          {chunk
            ? 'Part of the application could not be downloaded (connection lost, or the prototype was updated). Reloading the page usually fixes this; your demonstration data is kept.'
            : 'The screen hit a problem with its demonstration data. The rest of the prototype still works. If it keeps happening, resetting the demonstration data restores the original sample.'}
        </p>
        <p className="mt-2 text-[12px] text-ink-3 [overflow-wrap:anywhere]">{e.message}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => location.reload()} leftIcon="refresh">Reload page</Button>
          <Button variant="outline" onClick={this.props.onHome} leftIcon="home">Prototype home</Button>
          {!chunk && this.props.onReset && <Button variant="outline" onClick={this.props.onReset}>Reset demo data…</Button>}
        </div>
      </Frame>
    );
  }
}
