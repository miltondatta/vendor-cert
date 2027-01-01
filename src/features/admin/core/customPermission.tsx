/* Milestone 03 — create, edit, and activate/deactivate a platform
   permission. A system permission's name/description/module/code are
   fixed and never editable here; only whether it is active is. Creating a
   genuinely new permission is allowed (brief \u00a73/\u00a75), clearly labelled as
   not yet enforced until a developer adds a matching @RequirePermission(...)
   to some route \u2014 see permission-route-scan.service.ts. */
import { useState } from 'react';
import { Alert, Button, Checkbox, Field, Modal, TextInput, Textarea } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiPatch, apiPost } from '@/services/auth/apiClient';
import { useAdmin } from '@/features/admin/core/kit';
import type { PermissionDetail } from '@/features/admin/core/permissions';

type Form = { name: string; code: string; description: string; module: string; actionType: string; active: boolean };
const ACTION_TYPES = ['View', 'Create', 'Edit', 'Delete', 'Approve', 'Publish', 'Manage'];
const MODULES = [
  'Dashboard', 'User Management', 'Academy Management', 'Certification Authority Management',
  'Exam Template Management', 'Question Bank', 'Examination Management', 'Candidate Management',
  'Verification Management', 'Publishing Management', 'Reports and Analytics', 'System Configuration',
  'Access Control',
];

export function CreatePermissionModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { user } = useRealAuth();
  const { toast } = useAdmin();
  const [f, setF] = useState<Form>({ name: '', code: '', description: '', module: '', actionType: '', active: true });
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const set = (key: keyof Form) => (value: string) => setF((x) => ({ ...x, [key]: value }));
  const errors = {
    name: f.name.trim() ? undefined : 'Enter a permission name',
    code: /^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)+$/.test(f.code.trim()) ? undefined : 'Lowercase, dot-separated \u2014 e.g. module.action',
    module: f.module.trim() ? undefined : 'Choose the associated module',
  };

  const submit = async () => {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    if (!user) return;
    setBusy(true); setFailed(null);
    try {
      const row = await apiPost<{ id: string }>('/platform-admin/permission-management', user.access_token, {
        name: f.name.trim(), code: f.code.trim(), description: f.description.trim() || undefined,
        module: f.module.trim(), actionType: f.actionType || undefined, active: f.active,
      });
      toast({ tone: 'success', title: `${f.name.trim()} created` });
      onCreated(row.id);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Create a custom permission" size="lg"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={submit} loading={busy}>Create permission</Button></>}>
      <div className="space-y-4">
        {failed && <Alert tone="error" title="Couldn\u2019t create this permission">{failed}</Alert>}
        <Alert tone="warning" title="Not enforced until wired in code">
          A new permission id controls nothing by itself \u2014 every existing screen and API route checks a fixed list of permission ids chosen in code. This one will show "Not yet enforced" until a developer adds a matching check to some route.
        </Alert>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Permission name" htmlFor="cp-name" required error={touched ? errors.name : undefined}>
            <TextInput id="cp-name" maxLength={100} value={f.name} invalid={touched && !!errors.name} onChange={(e) => set('name')(e.target.value)} />
          </Field>
          <Field label="Permission code" htmlFor="cp-code" required hint="e.g. exam-template.manage" error={touched ? errors.code : undefined}>
            <TextInput id="cp-code" maxLength={80} value={f.code} invalid={touched && !!errors.code} onChange={(e) => set('code')(e.target.value)} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Associated module" htmlFor="cp-module" required error={touched ? errors.module : undefined} hint="Pick the closest area, or type your own.">
            <TextInput id="cp-module" maxLength={100} list="cp-modules" value={f.module} invalid={touched && !!errors.module} onChange={(e) => set('module')(e.target.value)} />
            <datalist id="cp-modules">{MODULES.map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <Field label="Action type" htmlFor="cp-action" optional>
            <TextInput id="cp-action" maxLength={40} list="cp-actions" value={f.actionType} onChange={(e) => set('actionType')(e.target.value)} />
            <datalist id="cp-actions">{ACTION_TYPES.map((a) => <option key={a} value={a} />)}</datalist>
          </Field>
        </div>
        <Field label="Description" htmlFor="cp-desc" optional>
          <Textarea id="cp-desc" rows={3} maxLength={2000} value={f.description} onChange={(e) => set('description')(e.target.value)} />
        </Field>
        <Checkbox checked={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Active"
          description="An inactive permission is granted to nobody, by any role, at once." />
      </div>
    </Modal>
  );
}

export function EditPermissionModal({ open, onClose, permission, onSaved }: { open: boolean; onClose: () => void; permission: PermissionDetail; onSaved: () => void }) {
  const { user } = useRealAuth();
  const { toast } = useAdmin();
  const [f, setF] = useState<Form>({
    name: permission.label, code: permission.id, description: permission.description ?? '',
    module: permission.category, actionType: permission.actionType ?? '', active: permission.active,
  });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const set = (key: keyof Form) => (value: string) => setF((x) => ({ ...x, [key]: value }));
  const protectedPermission = permission.id === 'role.manage';

  const save = async () => {
    if (!user) return;
    setBusy(true); setFailed(null);
    try {
      if (permission.type === 'system') {
        await apiPatch(`/platform-admin/permission-management/${permission.id}/active`, user.access_token, { active: f.active });
      } else {
        await apiPatch(`/platform-admin/permission-management/${permission.id}`, user.access_token, {
          name: f.name.trim(), description: f.description.trim(), module: f.module.trim(), actionType: f.actionType || undefined, active: f.active,
        });
      }
      toast({ tone: 'success', title: 'Permission updated' });
      onSaved();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Edit ${permission.label}`} size="lg"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Save changes</Button></>}>
      <div className="space-y-4">
        {failed && <Alert tone="error" title="Couldn\u2019t save this permission">{failed}</Alert>}
        {permission.type === 'system' ? (
          <>
            <Alert tone="info" title="System permission">
              Its name, description, module and code are fixed and can\u2019t be changed here \u2014 only whether it is active.
            </Alert>
            {protectedPermission ? (
              <p className="text-[13px] text-ink-3">Protected: this permission can never be deactivated.</p>
            ) : (
              <Checkbox checked={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Active"
                description="An inactive permission is granted to nobody, by any role, at once." />
            )}
          </>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Permission name" htmlFor="ep-name"><TextInput id="ep-name" maxLength={100} value={f.name} onChange={(e) => set('name')(e.target.value)} /></Field>
              <Field label="Code" htmlFor="ep-code"><TextInput id="ep-code" value={f.code} disabled /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Associated module" htmlFor="ep-module"><TextInput id="ep-module" maxLength={100} value={f.module} onChange={(e) => set('module')(e.target.value)} /></Field>
              <Field label="Action type" htmlFor="ep-action" optional><TextInput id="ep-action" maxLength={40} value={f.actionType} onChange={(e) => set('actionType')(e.target.value)} /></Field>
            </div>
            <Field label="Description" htmlFor="ep-desc" optional>
              <Textarea id="ep-desc" rows={3} maxLength={2000} value={f.description} onChange={(e) => set('description')(e.target.value)} />
            </Field>
            <Checkbox checked={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Active"
              description="An inactive permission is granted to nobody, by any role, at once." />
          </>
        )}
      </div>
    </Modal>
  );
}
