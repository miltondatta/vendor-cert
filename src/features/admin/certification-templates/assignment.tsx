/* Official Certification Template Library — "Assign Verifier" (Milestone 01 §5):
   who, among the accounts holding Template Reviewer, a template is assigned to
   for verification, and the history of that assignment. Real backend only. */
import { useState } from 'react';
import { Alert, Button, Field, Modal, Select, Textarea } from '@/components/ui';
import { ConfirmDialog, Panel } from '@/features/admin/core/kit';
import { apiDelete, apiPost } from '@/services/auth/apiClient';
import { useApi } from '@/services/auth/useApi';
import { when } from './kit';

export type TemplateAssignment = {
  id: string; assignedToUserId: string; assignedByUserId: string; status: 'active' | 'ended';
  note: string | null; assignedAt: string; endedAt: string | null; endedByUserId: string | null; endReason: string | null;
  assignedToName: string; assignedByName: string; endedByName: string | null;
};
export type AssignmentDetail = { current: TemplateAssignment | null; history: TemplateAssignment[] };
type EligibleVerifier = { id: string; name: string };

function AssignVerifierDialog({ base, token, current, onClose, onSaved }: { base: string; token: string; current: TemplateAssignment | null; onClose: () => void; onSaved: () => void }) {
  const eligible = useApi<EligibleVerifier[]>('/platform-admin/certification-templates/verifiers/eligible');
  const [userId, setUserId] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!userId) { setError('Choose a Template Reviewer.'); return; }
    setSaving(true); setError(null);
    try {
      await apiPost(`${base}/assignment`, token, { userId, note: note.trim() || undefined });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not assign this verifier.');
      setSaving(false);
    }
  };
  const options = (eligible.data ?? []).filter((v) => v.id !== current?.assignedToUserId).map((v) => ({ value: v.id, label: v.name }));
  return (
    <Modal open onClose={onClose} icon="user" title={current ? 'Reassign verifier' : 'Assign verifier'}
      description={current ? `Currently assigned to ${current.assignedToName}. Choosing someone else ends that assignment and starts a new one.` : 'Only accounts holding the Template Reviewer role (or Super Admin) are listed.'}
      footer={<><Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>{current ? 'Reassign' : 'Assign'}</Button></>}>
      {error && <div className="mb-3"><Alert tone="error" title="Not saved">{error}</Alert></div>}
      <div className="flex flex-col gap-3">
        <Field label="Template Reviewer" htmlFor="av-user" required>
          <Select id="av-user" options={options.length ? options : [{ value: '', label: eligible.data ? 'No one else holds Template Reviewer' : 'Loading…' }]} value={userId} onChange={setUserId} placeholder="Choose…" />
        </Field>
        <Field label="Note" htmlFor="av-note" optional>
          <Textarea id="av-note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/** Platform Admin / Super Admin only (`certification.template.assign`) — who verifies this template, and why. */
export function AssignmentPanel({ base, token, onChanged }: { base: string; token: string; onChanged?: () => void }) {
  const detail = useApi<AssignmentDetail>(`${base}/assignment`);
  const [assigning, setAssigning] = useState(false);
  const [removing, setRemoving] = useState(false);
  const current = detail.data?.current ?? null;
  const refresh = () => { void detail.reload(); onChanged?.(); };
  const remove = async (reason: string) => {
    await apiDelete(`${base}/assignment${reason ? `?reason=${encodeURIComponent(reason)}` : ''}`, token);
    setRemoving(false);
    refresh();
  };
  return (
    <Panel title="Assigned verifier" actions={<Button size="sm" variant="outline" onClick={() => setAssigning(true)}>{current ? 'Reassign' : 'Assign'}</Button>}>
      {!detail.data ? <p className="text-[13px] text-ink-3">Loading…</p> : current ? (
        <div className="flex flex-col gap-2 text-[13px]">
          <p><span className="font-semibold text-ink">{current.assignedToName}</span><span className="text-ink-3"> — assigned {when(current.assignedAt)} by {current.assignedByName}</span></p>
          {current.note && <p className="text-ink-2">{current.note}</p>}
          <div><Button size="sm" variant="destructive" onClick={() => setRemoving(true)}>Remove assignment</Button></div>
        </div>
      ) : (
        <p className="text-[13px] text-ink-3">Not assigned to anyone. Until it is, no Template Reviewer can verify this template — only Platform Admin or Super Admin can.</p>
      )}
      {!!detail.data?.history.length && (
        <details className="mt-3 text-[13px]">
          <summary className="cursor-pointer text-ink-3 hover:text-ink">Assignment history ({detail.data.history.length})</summary>
          <ul className="mt-2 flex flex-col gap-1.5 border-s border-line ps-3">
            {detail.data.history.map((a) => (
              <li key={a.id} className="text-ink-2">
                <span className="font-medium text-ink">{a.assignedToName}</span> — {when(a.assignedAt)} by {a.assignedByName}
                {a.status === 'ended' && <span className="text-ink-3"> · ended {when(a.endedAt)}{a.endedByName ? ` by ${a.endedByName}` : ''}{a.endReason ? `: ${a.endReason}` : ''}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {assigning && (
        <AssignVerifierDialog base={base} token={token} current={current} onClose={() => setAssigning(false)}
          onSaved={() => { setAssigning(false); refresh(); }} />
      )}
      {removing && (
        <ConfirmDialog open onClose={() => setRemoving(false)} title="Remove assignment" icon="alert" tone="warning" confirmLabel="Remove"
          reason="optional" reasonLabel="Reason" body="Remove this template's assignment?" consequences={['No Template Reviewer will be able to verify it until it is assigned again.']}
          onConfirm={remove} />
      )}
    </Panel>
  );
}
