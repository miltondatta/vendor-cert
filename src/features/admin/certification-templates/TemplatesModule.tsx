/* Official Certification Template Library — Platform Admin module host, real backend only. */
import { ChangeReportsQueuePage } from './change-reports';
import { TemplateDetailPage } from './detail';
import { TemplateLibraryPage } from './library';
import { TemplateReviewsPage } from './reviews';
import { SourceMonitoringPage } from './source-monitoring';
import { VerificationQueuePage } from './verification';

export function TemplatesModule({ section, view }: { section: string; view: string }) {
  return (
    <>
      {section === 'tpl-library' && (view === 'template' ? <TemplateDetailPage /> : <TemplateLibraryPage />)}
      {section === 'tpl-verify' && <VerificationQueuePage />}
      {section === 'tpl-reviews' && <TemplateReviewsPage />}
      {section === 'tpl-reports' && <ChangeReportsQueuePage />}
      {section === 'tpl-sources' && <SourceMonitoringPage />}
    </>
  );
}
