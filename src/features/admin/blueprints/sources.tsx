/* Certification Management — official source references: one form, used in the Sources tab and while correcting a value. */
import { useState } from 'react';
import { Alert, Button, Field, Modal, Select, TextInput, Textarea } from '@/components/ui';
import type { SourceEvidence, SourceType } from '@/types/certifications';
import { isOfficialSource } from '@/services/examTemplates';
import { nextId } from '@/services/blueprints';
import { useBp } from './kit';

const TYPES: SourceType[] = ['Exam content outline', 'Exam topics', 'Official web page', 'Candidate handbook', 'Announcement'];

export function useAuthorityOf(certificationId: string) {
  const { certs, authorities } = useBp();
  const providerId = certs.find((c) => c.id === certificationId)?.providerId;
  return authorities.find((a) => a.id === providerId);
}

/** Adds or edits a source statement. It is saved as "Not reviewed": someone still has to confirm it against the source. */
export function SourceForm({ certificationId, source, onSaved, onCancel }: { certificationId: string; source?: SourceEvidence; onSaved: (e: SourceEvidence) => void; onCancel: () => void }) {
  const { setEvidence, who } = useBp();
  const authority = useAuthorityOf(certificationId);
  const [d, setD] = useState({
    title: source?.title ?? '', organization: source?.organization ?? authority?.name ?? '', url: source?.url ?? '', sourceType: source?.sourceType ?? 'Exam content outline',
    page: source?.pageNumber ? String(source.pageNumber) : '', section: source?.sectionReference ?? (source?.pageNumber ? '' : source?.reference ?? ''),
    published: source?.publicationDate ?? '', accessed: source?.extractedAt ?? who().at.slice(0, 10), statement: source?.statement ?? '', notes: source?.notes ?? '',
  });
  const [touched, setTouched] = useState(false);
  const set = (k: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });
  const domains = authority?.officialDomains ?? [];
  const pageOk = d.page.trim() === '' || (Number.isInteger(Number(d.page)) && Number(d.page) > 0);
  const err = {
    title: !d.title.trim() && 'Enter the source title.', organization: !d.organization.trim() && 'Enter the organization.', statement: !d.statement.trim() && 'Enter what the source states.',
    url: !domains.length ? 'Add the authority’s official domains first (Certification Authorities).' : !(authority && isOfficialSource(d.url.trim(), authority)) && `Use an https page on ${domains.join(' or ')}. Exam-preparation and other third-party sites are not official sources.`,
    page: !pageOk && 'Enter a page number.', section: pageOk && !d.page.trim() && !d.section.trim() && 'Enter a page number or a section.', accessed: !/^\d{4}-\d{2}-\d{2}$/.test(d.accessed) && 'Enter the date you opened the source.',
  };
  const show = (k: keyof typeof err) => (touched && err[k] ? String(err[k]) : undefined);
  const save = () => {
    setTouched(true);
    if (Object.values(err).some(Boolean)) return;
    const same = { title: d.title.trim(), organization: d.organization.trim(), url: d.url.trim(), sourceType: d.sourceType as SourceType, statement: d.statement.trim(), extractedAt: d.accessed };
    const e: SourceEvidence = {
      ...source, id: source?.id ?? nextId('EV-ADM'), sourceId: source?.sourceId ?? nextId('SRC-ADM'), certificationId, ...same,
      reference: [d.page.trim() && `Page ${Number(d.page)}`, d.section.trim()].filter(Boolean).join(' · '), pageNumber: d.page.trim() ? Number(d.page) : undefined, sectionReference: d.section.trim() || undefined,
      publicationDate: d.published || undefined, notes: d.notes.trim() || undefined, verification: 'unverified', retrievedBy: source?.retrievedBy ?? 'admin', reviewedBy: undefined, reviewedAt: undefined,
    };
    setEvidence((xs) => (source ? xs.map((x) => (x.id === e.id ? e : x)) : [...xs, e]));
    onSaved(e);
  };
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label="Source title" htmlFor="sf-t" required error={show('title')} className="sm:col-span-2"><TextInput id="sf-t" value={d.title} invalid={!!show('title')} onChange={set('title')} /></Field>
      <Field label="Official URL" htmlFor="sf-u" required error={show('url')} className="sm:col-span-2"><TextInput id="sf-u" value={d.url} invalid={!!show('url')} placeholder={domains[0] ? `https://${domains[0]}/…` : 'https://'} onChange={set('url')} /></Field>
      <Field label="Official organization" htmlFor="sf-o" required error={show('organization')}><TextInput id="sf-o" value={d.organization} onChange={set('organization')} /></Field>
      <Field label="Document type" htmlFor="sf-d" required><Select id="sf-d" options={TYPES.map((t) => ({ value: t, label: t }))} value={d.sourceType} onChange={(x) => setD({ ...d, sourceType: x as SourceType })} /></Field>
      <Field label="Page number" htmlFor="sf-p" error={show('page')}><TextInput id="sf-p" value={d.page} inputMode="numeric" onChange={set('page')} /></Field>
      <Field label="Section reference" htmlFor="sf-s" error={show('section')}><TextInput id="sf-s" value={d.section} onChange={set('section')} /></Field>
      <Field label="Publication date" htmlFor="sf-pd" optional><TextInput id="sf-pd" type="date" value={d.published} onChange={set('published')} /></Field>
      <Field label="Access date" htmlFor="sf-a" required error={show('accessed')}><TextInput id="sf-a" type="date" value={d.accessed} onChange={set('accessed')} /></Field>
      <Field label="What the source states" htmlFor="sf-st" required error={show('statement')} hint="A short statement, not a copy of the document." className="sm:col-span-2"><Textarea id="sf-st" rows={2} value={d.statement} onChange={set('statement')} /></Field>
      <Field label="Notes" htmlFor="sf-n" optional className="sm:col-span-2"><Textarea id="sf-n" rows={2} value={d.notes} onChange={set('notes')} /></Field>
      <div className="flex justify-end gap-2 sm:col-span-2"><Button variant="outline" onClick={onCancel}>Cancel</Button><Button onClick={save}>{source ? 'Save source' : 'Add source'}</Button></div>
    </div>
  );
}

export function SourceDialog({ certificationId, source, onClose, onSaved }: { certificationId: string; source?: SourceEvidence; onClose: () => void; onSaved?: (e: SourceEvidence) => void }) {
  return (
    <Modal open onClose={onClose} size="lg" icon="file" title={source ? 'Edit source reference' : 'Add source reference'} description="Only pages of the certification authority itself count as official.">
      {source && <div className="mb-3"><Alert tone="info" title="The source must be reviewed again after you save">Published versions keep their own copy and don’t change.</Alert></div>}
      <SourceForm certificationId={certificationId} source={source} onCancel={onClose} onSaved={(e) => { onSaved?.(e); onClose(); }} />
    </Modal>
  );
}
