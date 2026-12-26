/* Self-service organization application (brief §1.2/§6; see
   docs/KEYCLOAK_AUTHORIZATION_ARCHITECTURE_AUDIT.md §14.2). Calls the real
   backend's new, unprivileged `POST /academies/apply` / `POST /corporate/apply`
   endpoints — every field here lands in the same admin review queue
   AcademiesAdminController/CorporateAdminController already serve. This never
   grants Academy/Corporate access by itself: the application starts
   pending_review/pending_approval and only becomes real access once a real
   Platform Admin approves it, exactly like the admin-initiated path. Reachable
   at /apply/organization (see src/app/AuthenticatedApp.tsx), outside the
   workspaces' own routing — mirrors SuperAdminRoles.tsx's pattern. */
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { Alert, Button, Card, Field, RadioGroup, TextInput, Textarea, cx } from '@/components/ui';
import { BrandMark, pageGutter } from '@/layouts/AppShell';
import { API_BASE_URL } from './oidc';
import { useRealAuth } from './AuthProvider';

type OrgKind = 'academy' | 'corporate';

async function post(path: string, token: string, body: unknown): Promise<void> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => null) as { error?: { message: string } } | null;
  if (!res.ok) throw new Error(payload?.error?.message ?? `${path} responded ${res.status}`);
}

export function OrganizationApplication({ onSkip, skipLabel = 'Skip for now — continue as Candidate' }: { onSkip?: () => void; skipLabel?: string }) {
  const { user } = useRealAuth();
  const token = user?.access_token;

  const [kind, setKind] = useState<OrgKind>('academy');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [country, setCountry] = useState('');
  const [website, setWebsite] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const submit = async () => {
    if (!token) return;
    setSubmitting(true);
    setError(null);
    try {
      if (kind === 'academy') {
        await post('/academies/apply', token, {
          name,
          contactEmail: contactEmail || undefined,
          contactPhone: contactPhone || undefined,
          country: country || undefined,
          website: website || undefined,
          registrationNotes: notes || undefined,
        });
      } else {
        await post('/corporate/apply', token, {
          code,
          legalName: name,
          contactEmail: contactEmail || undefined,
          contactPhone: contactPhone || undefined,
          country: country || undefined,
        });
      }
      setSubmitted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center bg-app px-4 py-10 text-ink" style={{ fontFamily: 'var(--font-body)' }}>
      <div className="mb-8"><BrandMark sub="Certification Preparation Marketplace" /></div>
      <div className={cx(pageGutter, 'w-full max-w-[640px]')}>
        <Card className="p-6 sm:p-8">
          {submitted ? (
            <div className="py-6 text-center">
              <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-success-50 text-success-700"><Icon name="check" size={26} /></span>
              <h1 className="text-[20px] font-semibold tracking-tight">Application submitted</h1>
              <p className="mx-auto mt-2 max-w-[420px] text-[14px] leading-6 text-ink-2">
                A Platform Admin will review it. You remain signed in with Candidate access in the
                meantime — your account only gains Academy or Corporate access once the application
                is approved.
              </p>
              {onSkip && <Button className="mt-6" onClick={onSkip}>Continue</Button>}
            </div>
          ) : (
            <>
              <h1 className="text-[20px] font-semibold tracking-tight">Apply to register your organization</h1>
              <p className="mt-2 text-[14px] leading-6 text-ink-2">
                This creates a pending application for a real Platform Admin to review — it does not
                grant any access by itself. You'll keep your Candidate access either way.
              </p>
              {error && <div className="mt-4"><Alert tone="error" title="Couldn't submit the application">{error}</Alert></div>}
              <div className="mt-5">
                <Field label="Organization type">
                  <RadioGroup
                    name="org-kind"
                    inline
                    value={kind}
                    onChange={(v) => setKind(v as OrgKind)}
                    options={[
                      { value: 'academy', label: 'Academy (training provider)' },
                      { value: 'corporate', label: 'Corporate (employer)' },
                    ]}
                  />
                </Field>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label={kind === 'academy' ? 'Academy name' : 'Legal name'} required>
                  <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Training Institute" />
                </Field>
                {kind === 'corporate' && (
                  <Field label="Corporate code" required hint="A short unique code for your organization.">
                    <TextInput value={code} onChange={(e) => setCode(e.target.value)} placeholder="ACME-CORP" />
                  </Field>
                )}
                <Field label="Contact email">
                  <TextInput type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="ops@example.com" />
                </Field>
                <Field label="Contact phone">
                  <TextInput value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
                </Field>
                <Field label="Country">
                  <TextInput value={country} onChange={(e) => setCountry(e.target.value)} />
                </Field>
                {kind === 'academy' && (
                  <Field label="Website">
                    <TextInput value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" />
                  </Field>
                )}
              </div>
              {kind === 'academy' && (
                <div className="mt-4">
                  <Field label="Notes for the reviewer" optional>
                    <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
                  </Field>
                </div>
              )}
              <div className="mt-6 flex flex-wrap gap-2">
                <Button
                  onClick={() => void submit()}
                  disabled={submitting || !name || (kind === 'corporate' && !code)}
                  leftIcon={submitting ? undefined : 'arrow-right'}
                >
                  {submitting ? 'Submitting…' : 'Submit application'}
                </Button>
                {onSkip && <Button variant="outline" onClick={onSkip}>{skipLabel}</Button>}
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
