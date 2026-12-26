/* Real Super Admin screen — the one place a real account's real, backend-enforced
   platform role (Super Admin / Platform Admin) is granted or revoked. Everything
   here calls the real backend with the real signed-in Keycloak session; there is
   no sample/seed data and no simulated persona involved. Reachable only at
   /admin/real-roles (see src/app/AuthenticatedApp.tsx), entirely outside the
   prototype's own fictional routing.

   Scope: platform-wide roles only (Super Admin, Platform Admin). Academy Owner
   and Corporate Owner/Admin assignment are real backend operations too
   (RoleAssignmentService.assignTenantRole), but they assign into a specific real
   Academy/Corporate tenant — which this app does not yet create or list for real
   accounts (see docs/AUTHENTICATION_AUDIT_REPORT.md §6). Adding that is a
   follow-up once Academy/Corporate business data is wired to the real backend. */
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Badge, Button, Card, EmptyState, PageHeader, SearchField, Select, Spinner, cx, focusRing } from '@/components/ui';
import { pageGutter } from '@/layouts/AppShell';
import { API_BASE_URL } from './oidc';
import { useRealAuth } from './AuthProvider';

type AdminUser = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  status: string;
};

type RoleRow = {
  id: string;
  roleId: string;
  roleName: string;
  scope: 'platform' | 'academy' | 'corporate' | 'candidate';
  academyId: string | null;
  corporateId: string | null;
};

type RoleTemplate = { id: string; name: string; scope: string; description?: string };

async function call<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => null) as { data?: T; error?: { message: string } } | null;
  if (!res.ok) throw new Error(body?.error?.message ?? `${path} responded ${res.status}`);
  return body?.data as T;
}

export function SuperAdminRoles() {
  const { contexts, user, me } = useRealAuth();
  const token = user?.access_token;
  const isSuperAdmin = contexts?.platformRoles.includes('Super Admin') ?? false;

  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [catalogue, setCatalogue] = useState<RoleTemplate[]>([]);

  const [selected, setSelected] = useState<AdminUser | null>(null);
  const [roles, setRoles] = useState<RoleRow[] | null>(null);
  const [roleToAssign, setRoleToAssign] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !isSuperAdmin) return;
    call<RoleTemplate[]>('/platform-admin/roles?scope=platform', token).then(setCatalogue).catch(() => {});
  }, [token, isSuperAdmin]);

  if (!isSuperAdmin) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-app p-6">
        <Card className="max-w-md">
          <div className="flex items-start gap-3">
            <Icon name="lock" size={20} className="mt-0.5 shrink-0 text-ink-3" />
            <div>
              <h1 className="text-[16px] font-semibold">Not authorized</h1>
              <p className="mt-1 text-[14px] text-ink-2">
                Signed in as <strong>{me?.email}</strong>, which does not hold the real, backend-enforced Super Admin
                platform role. This page only has anything to show a real Super Admin.
              </p>
              <a href="/" className={cx('mt-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-brand', focusRing)}>
                <Icon name="arrow-left" size={14} />Back to VCS
              </a>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!token) return;
    setSearching(true);
    setSearchError(null);
    try {
      const page = await call<{ data: AdminUser[] }>(`/platform-admin/users?q=${encodeURIComponent(query)}&pageSize=25`, token);
      setUsers(page.data);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const selectUser = async (u: AdminUser) => {
    setSelected(u);
    setRoles(null);
    setRoleToAssign(null);
    setActionError(null);
    setNotice(null);
    if (!token) return;
    try {
      const data = await call<RoleRow[]>(`/platform-admin/users/${u.id}/roles`, token);
      setRoles(data);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load this user’s roles.');
    }
  };

  const assign = async () => {
    if (!token || !selected || !roleToAssign) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await call(`/platform/users/${selected.id}/roles`, token, {
        method: 'POST',
        body: JSON.stringify({ roleId: roleToAssign }),
      });
      setNotice('Role granted.');
      setRoleToAssign(null);
      await selectUser(selected);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to assign the role.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (row: RoleRow) => {
    if (!token || !selected) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await call(`/platform/users/${selected.id}/roles/${row.id}`, token, { method: 'DELETE' });
      setNotice('Role revoked.');
      await selectUser(selected);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to revoke the role.');
    } finally {
      setBusy(false);
    }
  };

  const platformRoles = roles?.filter((r) => r.scope === 'platform') ?? [];
  const otherRoles = roles?.filter((r) => r.scope !== 'platform') ?? [];
  const heldRoleIds = new Set(platformRoles.map((r) => r.roleId));
  const assignable = catalogue.filter((r) => !heldRoleIds.has(r.id));

  return (
    <div className="min-h-dvh bg-app">
      <div className="bg-nav text-white">
        <div className={cx(pageGutter, 'py-6')}>
          <PageHeader
            title={<span className="text-white">Role administration</span>}
            description={<span className="text-white/80">Grant or revoke a real account's real, backend-enforced platform role. Signed in as {me?.email}.</span>}
          />
        </div>
      </div>
      <div className={cx(pageGutter, 'grid gap-6 py-8 lg:grid-cols-[1fr_1.2fr]')}>
        <Card title="Find a real account">
          <form onSubmit={search} className="flex gap-2">
            <SearchField value={query} onChange={setQuery} placeholder="Search by name, email or user id…" className="flex-1" />
            <Button type="submit" loading={searching}>Search</Button>
          </form>
          {searchError && <div className="mt-3"><Alert tone="error" title="Search failed">{searchError}</Alert></div>}
          <ul className="mt-4 divide-y divide-line">
            {users === null && <li className="py-6 text-[13px] text-ink-3">Search for a real, registered account by email or name.</li>}
            {users?.length === 0 && <li className="py-6"><EmptyState icon="search" title="No accounts matched" compact /></li>}
            {users?.map((u) => (
              <li key={u.id}>
                <button
                  onClick={() => void selectUser(u)}
                  className={cx(
                    'flex w-full items-center justify-between gap-3 rounded-control px-2 py-2.5 text-start hover:bg-surface-2 cursor-pointer',
                    focusRing,
                    selected?.id === u.id && 'bg-brand-50',
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold">
                      {[u.firstName, u.lastName].filter(Boolean).join(' ') || u.email}
                    </span>
                    <span className="block truncate text-[12px] text-ink-3">{u.email}</span>
                  </span>
                  <Badge tone={u.status === 'active' ? 'success' : 'neutral'}>{u.status}</Badge>
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card title={selected ? `Roles — ${selected.email}` : 'Roles'}>
          {!selected && <EmptyState icon="shield" title="No account selected" body="Search for and select a real account to manage its roles." compact />}
          {selected && (
            <div>
              {actionError && <div className="mb-3"><Alert tone="error" title="Action failed">{actionError}</Alert></div>}
              {notice && <div className="mb-3"><Alert tone="success" title={notice} /></div>}
              {roles === null ? (
                <div className="flex items-center gap-2 py-6 text-[13px] text-ink-3"><Spinner size={16} />Loading roles…</div>
              ) : (
                <>
                  <h3 className="text-[13px] font-semibold text-ink-2">Platform-wide roles</h3>
                  <ul className="mt-2 space-y-1.5">
                    {platformRoles.length === 0 && <li className="text-[13px] text-ink-3">No platform role — this account can only ever reach the Candidate workspace.</li>}
                    {platformRoles.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2 rounded-control border border-line px-3 py-2">
                        <span className="flex items-center gap-2 text-[14px] font-medium"><Icon name="shield" size={14} className="text-brand-dark" />{r.roleName}</span>
                        <Button size="sm" variant="outline" onClick={() => void revoke(r)} disabled={busy}>Revoke</Button>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-4 flex items-end gap-2">
                    <div className="flex-1">
                      <Select
                        id="grant-role"
                        placeholder={assignable.length ? 'Grant a platform role…' : 'All platform roles already granted'}
                        options={assignable.map((r) => ({ value: r.id, label: r.name, hint: r.description }))}
                        value={roleToAssign}
                        onChange={setRoleToAssign}
                        disabled={assignable.length === 0}
                      />
                    </div>
                    <Button onClick={assign} disabled={!roleToAssign || busy} loading={busy}>Grant</Button>
                  </div>

                  {otherRoles.length > 0 && (
                    <div className="mt-6">
                      <h3 className="text-[13px] font-semibold text-ink-2">Other roles (read-only here)</h3>
                      <ul className="mt-2 space-y-1.5">
                        {otherRoles.map((r) => (
                          <li key={r.id} className="flex items-center justify-between gap-2 rounded-control border border-line px-3 py-2 text-[14px]">
                            <span>{r.roleName}</span>
                            <Badge>{r.scope}</Badge>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[12px] text-ink-3">The global Candidate role and any Academy/Corporate membership roles aren't managed here yet — Candidate is auto-granted at sign-up, and Academy/Corporate roles are granted within that tenant's own membership flow.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
