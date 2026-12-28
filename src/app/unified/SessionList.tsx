import { Badge } from '@/components/ui';
import { dateTime, type AccountSecurityInfo } from '@/services/auth/accountStatus';

/** Sessions exactly as Keycloak reports them. */
export function SessionList({ info }: { info: AccountSecurityInfo }) {
  if (!info.connected || !info.sessions) return <p className="text-[13px] text-ink-2">VCS isn’t connected to Keycloak administration, so active sessions can’t be shown.</p>;
  if (!info.sessions.length) return <p className="text-[13px] text-ink-2">Keycloak reports no active sessions.</p>;
  return (
    <ul className="divide-y divide-line">
      {info.sessions.map((s, i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-[13px]">
          <span className="font-medium text-ink">{s.ipAddress ?? 'Unknown address'}</span>
          {s.current && <Badge tone="success">This session</Badge>}
          <span className="text-ink-3 sm:ms-auto">Signed in {dateTime(s.startedAt)} · last used {dateTime(s.lastAccessAt)}</span>
        </li>
      ))}
    </ul>
  );
}
