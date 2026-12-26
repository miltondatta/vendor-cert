/* Sign-in settings of the real account. Password, two-step verification and sessions belong to Keycloak, so this
   links to its account console and never lists made-up devices or sign-ins. */
import { Button, Card } from '@/components/ui';
import type { UnifiedT } from '@/app/unified/embed';

export function AccountSecurity({ account }: { account: UnifiedT }) {
  return (
    <Card className="p-5">
      <h2 className="text-[16px] font-semibold">Sign-in and security</h2>
      <p className="mt-1 text-[14px] text-ink-2">Signed in as <b className="font-semibold [overflow-wrap:anywhere]">{account.email}</b>. Your password, two-step verification and active sessions are managed in your account console, which opens in a new tab.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button leftIcon="shield" onClick={account.manageAccount}>Manage password, 2-step and sessions</Button>
        <Button variant="outline" leftIcon="logout" onClick={account.signOut}>Sign out</Button>
      </div>
    </Card>
  );
}
