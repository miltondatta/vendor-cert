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
  'certification_template.new_version': applicant(
    'New version of “{{template}}”',
    'Version {{version}} of the official template “{{template}}” has been published. {{academy}} uses an earlier version of it.',
    'Nothing of yours was changed: your examinations and your own templates stay as they are, with the version they were made from. New examinations from the official template use version {{version}}.',
    'Compare the versions and decide whether to use the new one:\n{{link}}',
  ),
  'certification_template.suspended': applicant(
    'Suspended: version {{version}} of “{{template}}”',
    'The platform has suspended version {{version}} of the official template “{{template}}”, which {{academy}} uses.',
    'Published examinations go on, and nothing in them was changed. Until the version is available again, no new examination can be made from it or from a template adapted from it, and a draft based on it cannot be submitted for review or published.',
    'See what is affected:\n{{link}}',
  ),
  'certification_template.retired': applicant(
    'Retired: version {{version}} of “{{template}}”',
    'Version {{version}} of the official template “{{template}}”, which {{academy}} uses, has been retired.',
    'Existing examinations and drafts can go on, and nothing in them was changed. No new examination can be made from this version. Check whether your examinations and adapted templates still match the exam.',
    'See what is affected:\n{{link}}',
  ),
  'certification_template.unavailable': applicant(
    '“{{template}}” can no longer be used for new examinations',
    'The exam, certification or authority behind the official template “{{template}}” is no longer active. {{academy}} uses this template.',
    'Existing examinations and drafts can go on, and nothing in them was changed. No new examination can be made from the official template.',
    'See what is affected:\n{{link}}',
  ),
  'certification_template.review_upcoming': applicant(
    'Review coming up: “{{template}}” ({{authority}})',
    '“{{template}}” version {{version}}, for {{certification}}, is due for review on {{nextReviewOn}}.',
    '{{requiredAction}}',
    'Open it here:\n{{link}}',
  ),
  'certification_template.review_due_today': applicant(
    'Review due today: “{{template}}” ({{authority}})',
    '“{{template}}” version {{version}}, for {{certification}}, is due for review today, {{nextReviewOn}}.',
    '{{requiredAction}}',
    'Open it here:\n{{link}}',
  ),
  'certification_template.review_overdue': applicant(
    'Overdue for review: “{{template}}” ({{authority}})',
    '“{{template}}” version {{version}}, for {{certification}}, was due for review on {{nextReviewOn}} and is now overdue.',
    '{{requiredAction}}',
    'Open it here:\n{{link}}',
  ),
  'certification_template_change_report.submitted': applicant(
    'New change report: “{{template}}”',
    'An Academy reported a possible issue with the official template “{{template}}”.',
    'Open the queue to review it:\n{{link}}',
  ),
  'certification_template_change_report.clarification_requested': applicant(
    'More detail needed: your report on “{{template}}”',
    'The platform needs more detail on your change report for “{{template}}” before it can decide.',
    '{{reviewNote}}',
    'Open your report here:\n{{link}}',
  ),
  'certification_template_change_report.accepted': applicant(
    'Accepted for investigation: your report on “{{template}}”',
    'Your change report on “{{template}}” has been accepted for investigation.',
    '{{reviewNote}}',
    'Open your report here:\n{{link}}',
  ),
  'certification_template_change_report.rejected': applicant(
    'Decision on your report on “{{template}}”',
    'Your change report on “{{template}}” was reviewed and not accepted.',
    '{{reviewNote}}',
    'Open your report here:\n{{link}}',
  ),
  'certification_template_change_report.draft_created': applicant(
    'A draft was started from your report on “{{template}}”',
    'Your change report on “{{template}}” led to a new draft version of the official template.',
    '{{reviewNote}}',
    'Open your report here:\n{{link}}',
  ),
  'certification_template_change_report.closed': applicant(
    'Closed: your report on “{{template}}”',
    'Your change report on “{{template}}” has been closed.',
    '{{reviewNote}}',
    'Open your report here:\n{{link}}',
  ),
  'source_review_task.created': applicant(
    'Possible source change: “{{authority}}”',
    'A monitored source for {{authority}} may have changed. This does not mean the certification itself has changed — a person still needs to look.',
    'Affected template: “{{template}}”.',
    'Open the review task here:\n{{link}}',
  ),
};
