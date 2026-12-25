import * as crypto from 'crypto';
import * as http from 'http';
import * as https from 'https';
import { resolveSafeHttpUrl } from '../../common/security/ssrf-guard';

/**
 * Milestone 15 Part C §16/§17 — the actual outbound delivery. Signs
 * `${timestamp}.${body}` with HMAC-SHA256 (the same scheme Stripe's
 * webhooks use), so the receiver can verify authenticity and reject a
 * replayed request by checking the timestamp is recent and the
 * (eventId, timestamp) pair hasn't been seen before. The TCP connection is
 * pinned to the exact address `resolveSafeHttpUrl` validated via a custom
 * `lookup` — the hostname is still sent as the `Host`/TLS SNI value, only
 * the actual socket target is forced, so a second DNS answer at connect
 * time (rebinding) can never reach a different address than the one that
 * was checked.
 */
export interface WebhookDeliveryRequest {
  url: string;
  eventId: string;
  eventType: string;
  payload: unknown;
  secret: string;
  timeoutMs?: number;
}

export interface WebhookDeliveryResult {
  status: number;
  bodySnippet: string;
}

export function signWebhookPayload(secret: string, timestamp: string, body: string): string {
  return crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export async function deliverWebhook(req: WebhookDeliveryRequest): Promise<WebhookDeliveryResult> {
  const { url: safeUrl, address, family } = await resolveSafeHttpUrl(req.url);
  const body = JSON.stringify({
    id: req.eventId,
    type: req.eventType,
    data: req.payload,
  });
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = signWebhookPayload(req.secret, timestamp, body);

  const isHttps = safeUrl.protocol === 'https:';
  const transport = isHttps ? https : http;

  return new Promise((resolve, reject) => {
    const request = transport.request(
      {
        hostname: safeUrl.hostname,
        host: safeUrl.hostname,
        port: safeUrl.port || (isHttps ? 443 : 80),
        path: `${safeUrl.pathname}${safeUrl.search}`,
        method: 'POST',
        timeout: req.timeoutMs ?? 10_000,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'X-Webhook-Id': req.eventId,
          'X-Webhook-Timestamp': timestamp,
          'X-Webhook-Signature': `sha256=${signature}`,
        },
        lookup: (_hostname, _options, callback) => {
          callback(null, address, family);
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const bodySnippet = Buffer.concat(chunks).toString('utf8').slice(0, 500);
          resolve({ status: res.statusCode ?? 0, bodySnippet });
        });
      },
    );
    request.on('timeout', () => request.destroy(new Error('Webhook delivery timed out.')));
    request.on('error', reject);
    request.write(body);
    request.end();
  });
}
