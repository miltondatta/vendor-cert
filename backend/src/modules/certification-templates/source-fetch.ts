import { createHash } from 'crypto';
import * as http from 'http';
import * as https from 'https';
import { resolveSafeHttpUrl, SsrfBlockedError } from '../../common/security/ssrf-guard';

export type SourceFetchOutcome = 'ok' | 'unavailable' | 'access_denied' | 'invalid_response';

export interface SourceFetchResult {
  outcome: SourceFetchOutcome;
  httpStatus?: number;
  /** Only set when the caller asked for one — §8/§13: no fingerprint is computed, let alone kept, unless the policy allows content storage. */
  fingerprint?: string;
  errorSummary?: string;
}

const MAX_BODY_BYTES = 2_000_000;
const TIMEOUT_MS = 10_000;

/**
 * Phase 5B §6 — the only way this module ever reaches outside the platform.
 * Read-only (GET), one request, no redirect ever followed (a redirect is
 * reported as `invalid_response`, not chased), and the actual TCP
 * connection is pinned to the address `resolveSafeHttpUrl` already checked
 * is not private/loopback/link-local — the same DNS-rebinding defense
 * `webhook-http-client.ts` uses for outbound webhooks. Never sends
 * credentials, never retries a CAPTCHA or a login wall; a 401/403 is simply
 * reported as `access_denied`.
 */
export async function fetchSourceForMonitoring(
  rawUrl: string,
  computeFingerprint: boolean,
): Promise<SourceFetchResult> {
  let safe: Awaited<ReturnType<typeof resolveSafeHttpUrl>>;
  try {
    safe = await resolveSafeHttpUrl(rawUrl);
  } catch (error) {
    if (error instanceof SsrfBlockedError) return { outcome: 'invalid_response', errorSummary: error.message };
    throw error;
  }
  const { url, address, family } = safe;
  const isHttps = url.protocol === 'https:';
  const transport = isHttps ? https : http;

  return new Promise<SourceFetchResult>((resolve) => {
    const request = transport.request(
      {
        hostname: url.hostname,
        host: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        timeout: TIMEOUT_MS,
        headers: { 'User-Agent': 'VendorCertPlatform-SourceMonitor/1.0 (read-only compliance check)' },
        lookup: (_hostname, _options, callback) => callback(null, address, family),
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          response.resume();
          resolve({ outcome: 'invalid_response', httpStatus: status, errorSummary: 'Redirect responses are not followed.' });
          return;
        }
        if (status === 401 || status === 403) {
          response.resume();
          resolve({ outcome: 'access_denied', httpStatus: status });
          return;
        }
        if (status < 200 || status >= 300) {
          response.resume();
          resolve({ outcome: 'invalid_response', httpStatus: status });
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        let truncated = false;
        response.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > MAX_BODY_BYTES) {
            truncated = true;
            response.destroy();
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => {
          if (truncated) {
            resolve({
              outcome: 'invalid_response',
              httpStatus: status,
              errorSummary: 'Response exceeded the size limit for a monitoring check.',
            });
            return;
          }
          const body = Buffer.concat(chunks);
          resolve({
            outcome: 'ok',
            httpStatus: status,
            fingerprint: computeFingerprint ? createHash('sha256').update(body).digest('hex') : undefined,
          });
        });
        response.on('error', () => resolve({ outcome: 'unavailable', httpStatus: status, errorSummary: 'The response could not be read.' }));
      },
    );
    request.on('timeout', () => {
      request.destroy();
      resolve({ outcome: 'unavailable', errorSummary: 'The request timed out.' });
    });
    request.on('error', () => resolve({ outcome: 'unavailable', errorSummary: 'The request failed.' }));
    request.end();
  });
}
