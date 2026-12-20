import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { DesignSystemReference, isReferencePath } from '@/app/reference';
import { initializeDemoData } from '@/services/dataInitialization';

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

if (isReferencePath(location.pathname)) {
  // /design-system/* serves the approved M1 design-system pages (reviewer reference, no demo data needed).
  render(<DesignSystemReference />);
} else {
  render(<Message title="Loading demo data…" body="Preparing the sample data in this browser." />);
  // The application modules read their datasets at load time, so they are imported only after initialization.
  initializeDemoData()
    .then(() => import('@/app/App'))
    .then(({ VcsPrototype }) => render(<VcsPrototype />))
    .catch((e: unknown) => {
      console.error(e);
      render(
        <Message
          title="The demo data could not be loaded"
          body={e instanceof Error ? e.message : 'Unknown error.'}
          action={<button type="button" className="mt-4 rounded-control border border-line bg-surface px-3 py-1.5 text-[14px] hover:bg-surface-2" onClick={() => { Object.keys(localStorage).filter((k) => k.startsWith('vcs-demo:')).forEach((k) => localStorage.removeItem(k)); location.reload(); }}>Clear saved demo data and reload</button>}
        />,
      );
    });
}
