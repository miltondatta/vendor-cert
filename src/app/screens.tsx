/* VCS · system screens (not found, access, recovery).
   Built only from the M1 design system; no new visual language. */
import { Component, type ReactNode } from 'react';
import { Icon } from '@/components/icons';
import { Button } from '@/components/ui';
import { WS_LABEL, type WsId } from '@/data/domain/personas';
import type { StorageIssue } from '@/services/demoStore';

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
      <p className="mt-2 text-[14px] text-ink-2">There is no screen at <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px] [overflow-wrap:anywhere]">{path}</code>.</p>
      <div className="mt-5 flex flex-wrap gap-2"><Button onClick={onHome} leftIcon="home">Go to my workspace</Button><Button variant="outline" onClick={onMarket} leftIcon="store">Public marketplace</Button></div>
    </Frame>
  );
}

export function NoAccess({ ws, email, partial, onHome, onSignOut }: { ws: WsId; email: string; /** The account can open the workspace, but not this section. */ partial: boolean; onHome: () => void; onSignOut: () => void }) {
  return (
    <Frame icon="lock" title={partial ? 'You don’t have access to this section' : `You don’t have access to the ${WS_LABEL[ws]}`}>
      <p className="mt-2 text-[14px] text-ink-2">
        You’re signed in as <b className="font-semibold [overflow-wrap:anywhere]">{email}</b>, and {partial ? 'your role doesn’t include this section' : 'this account has no role in this workspace'}. Ask an administrator if you need it.
      </p>
      <div className="mt-5 flex flex-wrap gap-2"><Button onClick={onHome} leftIcon="home">Go to my workspace</Button><Button variant="outline" onClick={onSignOut} leftIcon="logout">Sign out</Button></div>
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
        <p className="font-semibold">Saved sample data needed attention</p>
        <ul className="mt-0.5 space-y-0.5 text-ink-2">{issues.map((i) => <li key={i.kind + i.detail}>{i.detail}</li>)}</ul>
      </div>
      <div className="flex shrink-0 gap-2">
        {serious && <Button size="sm" variant="outline" onClick={onReset} leftIcon="refresh">Reset sample data</Button>}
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

/** Contains a failing screen so the rest of the application keeps working. */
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
      <Frame icon="search" title={chunk ? 'This workspace couldn’t be loaded' : 'This screen couldn’t be shown'}>
        <p className="mt-2 text-[14px] text-ink-2">
          {chunk
            ? 'Part of the application could not be downloaded (connection lost, or the application was updated). Reloading the page usually fixes this.'
            : 'The screen hit a problem with its data. The rest of the application still works. If it keeps happening, resetting the sample data restores the original.'}
        </p>
        <p className="mt-2 text-[12px] text-ink-3 [overflow-wrap:anywhere]">{e.message}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => location.reload()} leftIcon="refresh">Reload page</Button>
          <Button variant="outline" onClick={this.props.onHome} leftIcon="home">Home</Button>
          {!chunk && this.props.onReset && <Button variant="outline" onClick={this.props.onReset}>Reset sample data…</Button>}
        </div>
      </Frame>
    );
  }
}
