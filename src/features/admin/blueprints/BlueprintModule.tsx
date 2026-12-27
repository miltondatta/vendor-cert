/* Certification Management — Platform Admin module host, real backend only.
   No provider/context here any more: each page under bp-authorities,
   bp-catalog, bp-templates and bp-discovery fetches its own data straight
   from the real API (see authorities.tsx/catalogue.tsx/templates.tsx/
   discovery.tsx), the same self-contained pattern as users.tsx/orgs.tsx. */
import { AuthoritiesPage, AuthorityPage } from './authorities';
import { CertificationPage, CertificationsPage } from './catalogue';
import { DiscoveryHome, NewResearchPage } from './discovery';
import { TemplateDetailPage, TemplatesPage } from './templates';

export function BlueprintModule({ section, view }: { section: string; view: string }) {
  return (
    <>
      {section === 'bp-authorities' && (view === 'authority' ? <AuthorityPage /> : <AuthoritiesPage />)}
      {section === 'bp-catalog' && (view === 'cert' ? <CertificationPage /> : <CertificationsPage />)}
      {section === 'bp-templates' && (view === 'request' ? <TemplateDetailPage /> : <TemplatesPage />)}
      {section === 'bp-discovery' && (view === 'new' ? <NewResearchPage /> : <DiscoveryHome />)}
    </>
  );
}
