/* M1 design-system reference pages (p01–p08), kept accessible after the migration.
   Opened with a full page load at /design-system and /design-system/p01 … /design-system/p08. */
import type { ComponentType } from 'react';
import { GeneratedComponent as P01 } from './p01';
import { GeneratedComponent as P02 } from './p02';
import { GeneratedComponent as P03 } from './p03';
import { GeneratedComponent as P04 } from './p04';
import { GeneratedComponent as P05 } from './p05';
import { GeneratedComponent as P06 } from './p06';
import { GeneratedComponent as P07 } from './p07';
import { GeneratedComponent as P08 } from './p08';

const PAGES: { id: string; title: string; C: ComponentType }[] = [
  { id: 'p01', title: 'Global design system', C: P01 },
  { id: 'p02', title: 'Desktop application shell', C: P02 },
  { id: 'p03', title: 'Collapsed sidebar', C: P03 },
  { id: 'p04', title: 'Mobile application shell', C: P04 },
  { id: 'p05', title: 'Buttons and form components', C: P05 },
  { id: 'p06', title: 'Data and feedback components', C: P06 },
  { id: 'p07', title: 'Dialogs and navigation components', C: P07 },
  { id: 'p08', title: 'Shared page templates', C: P08 },
];

export const isReferencePath = (path: string) => path === '/design-system' || path.startsWith('/design-system/');

export function DesignSystemReference() {
  const id = location.pathname.split('/')[2];
  const page = PAGES.find((p) => p.id === id);
  if (page) return <page.C />;
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <h1 className="text-[24px] font-semibold">Design system reference (Milestone 1)</h1>
      <p className="mt-2 text-[14px] text-ink-2">The approved MagicPath design-system pages. Reviewer reference only; not part of the product.</p>
      <ul className="mt-5 space-y-2">
        {PAGES.map((p) => (
          <li key={p.id}><a className="text-brand-dark underline" href={`/design-system/${p.id}`}>{p.id.toUpperCase()} · {p.title}</a></li>
        ))}
      </ul>
      <p className="mt-6 text-[14px]"><a className="text-brand-dark underline" href="/">Back to the VCS application</a></p>
    </main>
  );
}
