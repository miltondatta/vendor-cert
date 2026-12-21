import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';

const root = createRoot(document.getElementById('root')!);
const render = (node: ReactNode) => root.render(<StrictMode>{node}</StrictMode>);

const Message = ({ title, body, action }: { title: string; body: string; action?: ReactNode }) => (
  <main className="grid min-h-screen place-items-center bg-app px-4 text-ink" style={{ fontFamily: 'var(--font-body)' }}>
    <div className="max-w-md text-center">
      <h1 className="text-[18px] font-semibold">{title}</h1>
      <p className="mt-2 text-[14px] text-ink-2">{body}</p>
      {action}
    </div>
  </main>
);

const clearSaved = () => {
  try { Object.keys(localStorage).filter((k) => k.startsWith('vcs-demo:') || k.startsWith('vcs-prototype:data')).forEach((k) => localStorage.removeItem(k)); } catch { /* storage blocked */ }
  location.reload();
};
const btn = 'mt-4 rounded-control border border-line bg-surface px-3 py-1.5 text-[14px] hover:bg-surface-2 cursor-pointer';

if (location.pathname === '/design-system' || location.pathname.startsWith('/design-system/')) {
  // /design-system/* serves the approved M1 design-system pages (reviewer reference, no demo data needed; loaded on demand).
  import('@/app/reference').then(({ DesignSystemReference }) => render(<DesignSystemReference />));
} else {
  render(<Message title="Loading demo data…" body="Preparing the sample data in this browser." />);
  // Data layer first; the application modules read their datasets at load time, so they are imported only after initialization.
  import('@/services/dataInitialization')
    .then(({ initializeDemoData }) => initializeDemoData())
    .then(() => import('@/app/App'))
    .then(({ VcsPrototype }) => render(<VcsPrototype />))
    .catch((e: unknown) => {
      console.error(e);
      render(
        <Message
          title="The demo data could not be loaded"
          body={`${e instanceof Error ? e.message : 'Unknown error.'} If this keeps happening, clearing the saved demo data restores the original sample data (changes made in this browser are lost).`}
          action={<div className="flex flex-wrap justify-center gap-2">
            <button type="button" className={btn} onClick={() => location.reload()}>Try again</button>
            <button type="button" className={btn} onClick={clearSaved}>Clear saved demo data and reload</button>
          </div>}
        />,
      );
    });
}
