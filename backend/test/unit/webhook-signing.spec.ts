import { createHmac } from 'crypto';
import { describe, expect, it } from 'vitest';
import { signWebhookPayload } from '../../src/modules/integrations/webhook-http-client';

describe('signWebhookPayload (unit — pure)', () => {
  it('signs timestamp.body with HMAC-SHA256, matching a hand-computed signature', () => {
    const secret = 'test-secret';
    const timestamp = '1700000000';
    const body = '{"id":"evt_1","type":"academy.approved","data":{}}';
    const expected = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
    expect(signWebhookPayload(secret, timestamp, body)).toBe(expected);
  });

  it('a different secret produces a different signature', () => {
    const a = signWebhookPayload('secret-a', '1700000000', 'body');
    const b = signWebhookPayload('secret-b', '1700000000', 'body');
    expect(a).not.toBe(b);
  });

  it('a different timestamp produces a different signature (replay protection)', () => {
    const a = signWebhookPayload('secret', '1700000000', 'body');
    const b = signWebhookPayload('secret', '1700000001', 'body');
    expect(a).not.toBe(b);
  });

  it('a different body produces a different signature', () => {
    const a = signWebhookPayload('secret', '1700000000', 'body-a');
    const b = signWebhookPayload('secret', '1700000000', 'body-b');
    expect(a).not.toBe(b);
  });
});
