export const WEBHOOKS_QUEUE = 'webhooks';

export enum WebhookJobName {
  Deliver = 'deliver',
}

export interface WebhookDeliverJobData {
  deliveryId: string;
}

export const MAX_WEBHOOK_ATTEMPTS = 6;
