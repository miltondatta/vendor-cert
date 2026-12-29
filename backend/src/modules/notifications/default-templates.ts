interface DefaultTemplate {
  subject: string;
  body: string;
}

const applicant = (subject: string, ...paragraphs: string[]): DefaultTemplate => ({
  subject,
  body: ['Hello {{recipient}},', ...paragraphs, 'Vendor Certification Platform'].join('\n\n'),
});

/**
 * Wording used until an administrator publishes a template for the same
 * event in Notification Settings. None of these repeats a reviewer's
 * remarks: the email says where to read them after signing in.
 */
export const DEFAULT_TEMPLATES: Readonly<Record<string, DefaultTemplate>> = {
  'organization_application.submitted': applicant(
    'We received your application for {{organization}}',
    'Thank you. Your application {{reference}} to register {{organization}} has been submitted and is waiting for review.',
    'You will hear from us when the review starts or if we need more information. You can follow the status here:\n{{link}}',
  ),
  'organization_application.under_review': applicant(
    'Your application for {{organization}} is under review',
    'A reviewer has started to look at your application {{reference}}. You do not need to do anything now.',
    'Follow the status here:\n{{link}}',
  ),
  'organization_application.information_requested': applicant(
    'We need more information about {{organization}}',
    'The review of your application {{reference}} needs something more from you.',
    'Sign in to read the request, add what is missing and send the application back:\n{{link}}',
  ),
  'organization_application.resubmitted': applicant(
    'We received your updated application for {{organization}}',
    'Thank you. Your updated application {{reference}} is back in the review queue.',
    'Follow the status here:\n{{link}}',
  ),
  'organization_application.approved': applicant(
    'Your application for {{organization}} is approved',
    'Good news: your application {{reference}} has been approved. We are now setting up your access as Owner and will tell you as soon as the workspace is open.',
    'Follow the status here:\n{{link}}',
  ),
  'organization_application.rejected': applicant(
    'Decision on your application for {{organization}}',
    'We have reviewed your application {{reference}} and cannot approve it. Your personal account is not affected.',
    'Sign in to read the reason:\n{{link}}',
  ),
  'organization_application.activated': applicant(
    'Your workspace for {{organization}} is open',
    '{{organization}} is now active and you are its Owner. If you are signed in, sign out and in again so that your new access takes effect.',
    'Open your workspace:\n{{link}}',
  ),
  'organization_application.awaiting_review': applicant(
    'Application {{reference}} is waiting for review',
    'An application to register {{organization}} is waiting for a Super Admin.',
    'Open it here:\n{{link}}',
  ),
  'organization_application.activation_failed': applicant(
    'Activation of {{organization}} is delayed',
    'Application {{reference}} was approved, but the Owner’s access could not be set up yet, so the organization is still closed. VCS keeps trying.',
    'See the details or try again here:\n{{link}}',
  ),
};
