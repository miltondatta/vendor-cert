/** Brief §20 — one queue for every commerce background job this milestone needs, mirroring every prior milestone's one-queue-per-domain convention. */
export const COMMERCE_QUEUE = 'commerce';

export type CommerceJobKind = 'order_expire' | 'order_fulfill';

export interface CommerceJobData {
  kind: CommerceJobKind;
  orderId: string;
}
