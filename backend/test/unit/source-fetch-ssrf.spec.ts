import * as http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fetchSourceForMonitoring } from '../../src/modules/certification-templates/source-fetch';

/**
 * Phase 5B §6 — proves the real, unmocked SSRF guard is actually wired into
 * the monitoring fetcher, the same way `test/integration/webhooks.spec.ts`
 * proves it for outbound webhooks: any address reachable from this test
 * environment is necessarily loopback/private, so the one case provable
 * here without a real external target is exactly the security-critical
 * one — a server that really would answer is never even connected to.
 */
describe('fetchSourceForMonitoring — SSRF guard (real, not mocked)', () => {
  let server: http.Server;
  let port: number;

  beforeAll(async () => {
    server = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('this must never be reached');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as { port: number }).port;
  });

  afterAll(() => {
    server.close();
  });

  it('refuses a loopback address before ever connecting to it', async () => {
    const result = await fetchSourceForMonitoring(`http://127.0.0.1:${port}/`, false);
    expect(result.outcome).toBe('invalid_response');
    expect(result.errorSummary).toMatch(/not a public address/i);
  });

  it('refuses a non-http(s) scheme', async () => {
    const result = await fetchSourceForMonitoring('file:///etc/passwd', false);
    expect(result.outcome).toBe('invalid_response');
  });

  it('refuses a URL with embedded credentials', async () => {
    const result = await fetchSourceForMonitoring(`http://user:pass@127.0.0.1:${port}/`, false);
    expect(result.outcome).toBe('invalid_response');
  });
});
