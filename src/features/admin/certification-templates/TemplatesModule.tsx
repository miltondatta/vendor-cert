/* Official Certification Template Library — Platform Admin module host, real backend only. */
import { TemplateDetailPage } from './detail';
import { TemplateLibraryPage } from './library';
import { VerificationQueuePage } from './verification';

export function TemplatesModule({ section, view }: { section: string; view: string }) {
  return (
    <>
      {section === 'tpl-library' && (view === 'template' ? <TemplateDetailPage /> : <TemplateLibraryPage />)}
      {section === 'tpl-verify' && <VerificationQueuePage />}
    </>
  );
}
