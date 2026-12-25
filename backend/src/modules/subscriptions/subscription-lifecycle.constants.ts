export const SUBSCRIPTION_LIFECYCLE_QUEUE = 'subscription-lifecycle';

export type SubscriptionLifecycleJobKind =
  'trial_end' | 'renewal' | 'grace_period_end' | 'override_expire';

export interface SubscriptionLifecycleJobData {
  kind: SubscriptionLifecycleJobKind;
  subscriptionId?: string;
  overrideId?: string;
}
