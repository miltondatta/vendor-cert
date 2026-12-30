export const NOTIFICATIONS_QUEUE = 'notifications';

export enum NotificationJobName {
  Deliver = 'deliver',
}

export interface NotificationDeliverJobData {
  eventId: string;
}

/**
 * Brief §6 — "essential security and account notifications must follow
 * approved security policy" / "must not disable legally or operationally
 * required notifications". Matched against `eventType` by exact value or
 * dot-prefix (e.g. `auth.` matches `auth.password_reset`). The `in_app`
 * channel is never suppressed for one of these events regardless of
 * preference (so it is always at least visible in-app); `email`/`sms`
 * still honor the user's own channel preference for these — "mandatory"
 * here means "always delivered to the in-app inbox", not "forced into
 * every channel the user has explicitly disabled".
 */
export const MANDATORY_NOTIFICATION_EVENT_PREFIXES = [
  'auth.',
  'user.account.suspended',
  'user.account.terminated',
  'academy.approved',
  'academy.suspended',
  'academy.terminated',
  'corporate.approved',
  'corporate.suspended',
  'corporate.terminated',
  'organization_application.',
  // An Academy must learn that a template it uses was withdrawn for a legal or accuracy problem.
  'certification_template.suspended',
  // Phase 5A §6 — overdue governance information must never be silently suppressed.
  'certification_template.review_overdue',
];

export const MAX_NOTIFICATION_ATTEMPTS = 5;
