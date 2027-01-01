/* Milestone 02 — create, edit, activate/deactivate and delete a platform
   role. A system role's name/description/permissions are fixed in code and
   never editable here; only whether it can still be newly assigned is. */
import { useState } from 'react';
import { Alert, Button, Checkbox, Field, Modal, TextInput, Textarea } from '@/components/ui';
import { useRealAuth } from '@/services/auth/AuthProvider';
import { apiDelete, apiPatch, apiPost } from '@/services/auth/apiClient';
import { useApi } from '@/services/auth/useApi';
import { ConfirmDialog, useAdmin } from '@/features/admin/core/kit';
import type { RoleDetail } from '@/features/admin/core/roles';

type PermissionEntry = { id: string; category: string; label: string; description?: string };

function PermissionPicker({ value, onChange }: { value: Set<string>; onChange: (v: Set<string>) => void }) {
  const { data, error } = useApi<PermissionEntry[]>('/platform-admin/permissions?scope=platform');
  if (!data) return error ? <Alert tone="error" title="Couldn’t load the permissions">{error.message}</Alert> : <p className="text-[13px] text-ink-3">Loading permissions…</p>;
  const categories = [...new Set(data.map((p) => p.category))];
  const toggle = (id: string) => { const next = new Set(value); if (next.has(id)) next.delete(id); else next.add(id); onChange(next); };
  return (
    <div className="max-h-80 space-y-4 overflow-y-auto rounded-control border border-line p-3">
      {categories.map((cat) => (
        <section key={cat}>
          <h4 className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">{cat}</h4>
          <div className="mt-1.5 space-y-1.5">
            {data.filter((p) => p.category === cat).map((p) => (
              <Checkbox key={p.id} checked={value.has(p.id)} onChange={() => toggle(p.id)} label={p.label} description={p.description} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

type Form = { name: string; code: string; description: string; category: string; active: boolean };

export function CreateRoleModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (roleId: string) => void }) {
  const { user } = useRealAuth();
  const { toast } = useAdmin();
  const [f, setF] = useState<Form>({ name: '', code: '', description: '', category: '', active: true });
  const [permissions, setPermissions] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const set = (key: keyof Form) => (value: string) => setF((x) => ({ ...x, [key]: value }));
  const errors = {
    name: f.name.trim() ? undefined : 'Enter a role name',
    code: /^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/.test(f.code.trim()) ? undefined : '2-40 characters: letters, digits, dash or underscore',
    permissions: permissions.size ? undefined : 'Choose at least one permission',
  };

  const submit = async () => {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    if (!user) return;
    setBusy(true); setFailed(null);
    try {
      const role = await apiPost<{ id: string }>('/platform-admin/platform-roles', user.access_token, {
        name: f.name.trim(),
        code: f.code.trim(),
        description: f.description.trim() || undefined,
        category: f.category.trim() || undefined,
        permissionIds: [...permissions],
        active: f.active,
      });
      toast({ tone: 'success', title: `${f.name.trim()} created` });
      setF({ name: '', code: '', description: '', category: '', active: true });
      setPermissions(new Set());
      setTouched(false);
      onCreated(role.id);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Create a custom role" size="lg"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={submit} loading={busy}>Create role</Button></>}>
      <div className="space-y-4">
        {failed && <Alert tone="error" title="Couldn’t create this role">{failed}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role name" htmlFor="cr-name" required error={touched ? errors.name : undefined}>
            <TextInput id="cr-name" maxLength={100} value={f.name} invalid={touched && !!errors.name} onChange={(e) => set('name')(e.target.value)} />
          </Field>
          <Field label="Role code" htmlFor="cr-code" required hint="Unique. Letters, digits, dash or underscore." error={touched ? errors.code : undefined}>
            <TextInput id="cr-code" maxLength={40} value={f.code} invalid={touched && !!errors.code} onChange={(e) => set('code')(e.target.value)} />
          </Field>
        </div>
        <Field label="Category" htmlFor="cr-cat" optional>
          <TextInput id="cr-cat" maxLength={100} value={f.category} onChange={(e) => set('category')(e.target.value)} />
        </Field>
        <Field label="Description" htmlFor="cr-desc" optional>
          <Textarea id="cr-desc" rows={3} maxLength={2000} value={f.description} onChange={(e) => set('description')(e.target.value)} />
        </Field>
        <Field label="Permissions" htmlFor="cr-perms" required error={touched ? errors.permissions : undefined}>
          <PermissionPicker value={permissions} onChange={setPermissions} />
        </Field>
        <Checkbox checked={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Active"
          description="An inactive role can’t be newly assigned. It never takes the role away from someone who already has it." />
      </div>
    </Modal>
  );
}

export function EditRoleModal({ open, onClose, role, onSaved }: { open: boolean; onClose: () => void; role: RoleDetail; onSaved: () => void }) {
  const { user } = useRealAuth();
  const { toast } = useAdmin();
  const [f, setF] = useState<Form>({ name: role.name, code: role.code ?? '', description: role.description ?? '', category: role.category ?? '', active: role.active });
  const [permissions, setPermissions] = useState<Set<string>>(new Set(role.permissions.map((p) => p.id)));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const set = (key: keyof Form) => (value: string) => setF((x) => ({ ...x, [key]: value }));

  const save = async () => {
    if (!user) return;
    setBusy(true); setFailed(null);
    try {
      if (role.system) {
        await apiPatch(`/platform-admin/platform-roles/${role.id}/active`, user.access_token, { active: f.active });
      } else {
        await apiPatch(`/platform-admin/platform-roles/${role.id}`, user.access_token, {
          name: f.name.trim(),
          description: f.description.trim(),
          category: f.category.trim(),
          permissionIds: [...permissions],
          active: f.active,
        });
      }
      toast({ tone: 'success', title: 'Role updated' });
      onSaved();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={`Edit ${role.name}`} size="lg"
      footer={<><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={save} loading={busy}>Save changes</Button></>}>
      <div className="space-y-4">
        {failed && <Alert tone="error" title="Couldn’t save this role">{failed}</Alert>}
        {role.system ? (
          <>
            <Alert tone="info" title="System role">
              Its name, description and permissions are fixed and can’t be changed here — only whether it can still be newly assigned.
            </Alert>
            {role.protected ? (
              <p className="text-[13px] text-ink-3">Protected: this role can never be deactivated.</p>
            ) : (
              <Checkbox checked={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Active"
                description="An inactive role can’t be newly assigned. It never takes the role away from someone who already has it." />
            )}
          </>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Role name" htmlFor="er-name"><TextInput id="er-name" maxLength={100} value={f.name} onChange={(e) => set('name')(e.target.value)} /></Field>
              <Field label="Category" htmlFor="er-cat" optional><TextInput id="er-cat" maxLength={100} value={f.category} onChange={(e) => set('category')(e.target.value)} /></Field>
            </div>
            <Field label="Description" htmlFor="er-desc" optional>
              <Textarea id="er-desc" rows={3} maxLength={2000} value={f.description} onChange={(e) => set('description')(e.target.value)} />
            </Field>
            <Field label="Permissions" htmlFor="er-perms"><PermissionPicker value={permissions} onChange={setPermissions} /></Field>
            <Checkbox checked={f.active} onChange={(v) => setF((x) => ({ ...x, active: v }))} label="Active"
              description="An inactive role can’t be newly assigned. It never takes the role away from someone who already has it." />
          </>
        )}
      </div>
    </Modal>
  );
}

export function DeleteRoleDialog({ open, onClose, role, onDeleted }: { open: boolean; onClose: () => void; role: RoleDetail; onDeleted: () => void }) {
  const { user } = useRealAuth();
  const { toast } = useAdmin();
  const run = async () => {
    if (!user) throw new Error('Sign in again to continue.');
    await apiDelete(`/platform-admin/platform-roles/${role.id}`, user.access_token);
    toast({ tone: 'success', title: `${role.name} deleted` });
    onDeleted();
  };
  return (
    <ConfirmDialog open={open} onClose={onClose} onConfirm={run} destructive
      title={`Delete ${role.name}?`} icon="trash" tone="error" confirmLabel="Delete role"
      body={<>This permanently removes the custom role <b className="font-semibold text-ink">{role.name}</b>.</>}
      consequences={['This cannot be undone.', 'Refused while anyone still holds this role — revoke it from them first.']} />
  );
}
