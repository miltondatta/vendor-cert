import { describe, expect, it } from 'vitest';
import {
  isPrivateIpv4,
  isPrivateIpv6,
  resolveSafeHttpUrl,
  SsrfBlockedError,
} from '../../src/common/security/ssrf-guard';

/**
 * Milestone 15 Part C §16 — "SSRF prevention." Entirely offline: every case
 * uses a literal IP address as the URL's hostname, so `dns.lookup` only
 * ever reformats the literal (no real DNS query happens for an IP literal,
 * confirmed by Node's own `dns.lookup` docs), making this deterministic and
 * network-free while still exercising the real, unmocked resolution path.
 */
describe('ssrf-guard (unit — offline, IP literals only)', () => {
  describe('isPrivateIpv4', () => {
    it.each([
      ['10.0.0.1', true],
      ['10.255.255.255', true],
      ['172.16.0.1', true],
      ['172.31.255.255', true],
      ['172.32.0.1', false],
      ['192.168.1.1', true],
      ['127.0.0.1', true],
      ['169.254.1.1', true],
      ['100.64.0.1', true],
      ['0.0.0.0', true],
      ['224.0.0.1', true],
      ['8.8.8.8', false],
      ['1.1.1.1', false],
      ['203.0.113.5', true], // documentation range, also blocked
    ])('%s -> private=%s', (ip, expected) => {
      expect(isPrivateIpv4(ip)).toBe(expected);
    });

    it('fails closed on an unparsable address', () => {
      expect(isPrivateIpv4('not-an-ip')).toBe(true);
    });
  });

  describe('isPrivateIpv6', () => {
    it.each([
      ['::1', true],
      ['::', true],
      ['fe80::1', true],
      ['fc00::1', true],
      ['fd12:3456::1', true],
      ['::ffff:10.0.0.1', true], // IPv4-mapped private address
      ['::ffff:8.8.8.8', false], // IPv4-mapped public address
      ['2001:4860:4860::8888', false], // a real public IPv6 address (Google DNS)
    ])('%s -> private=%s', (ip, expected) => {
      expect(isPrivateIpv6(ip)).toBe(expected);
    });
  });

  describe('resolveSafeHttpUrl', () => {
    it('rejects a loopback literal', async () => {
      await expect(resolveSafeHttpUrl('http://127.0.0.1/hook')).rejects.toThrow(SsrfBlockedError);
    });

    it('rejects a private-range literal', async () => {
      await expect(resolveSafeHttpUrl('http://192.168.1.50:9000/hook')).rejects.toThrow(
        SsrfBlockedError,
      );
    });

    it('rejects link-local', async () => {
      await expect(resolveSafeHttpUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow(
        SsrfBlockedError,
      );
    });

    it('rejects a non-http(s) protocol', async () => {
      await expect(resolveSafeHttpUrl('ftp://8.8.8.8/x')).rejects.toThrow(SsrfBlockedError);
      await expect(resolveSafeHttpUrl('file:///etc/passwd')).rejects.toThrow(SsrfBlockedError);
    });

    it('rejects embedded credentials', async () => {
      await expect(resolveSafeHttpUrl('http://user:pass@8.8.8.8/hook')).rejects.toThrow(
        SsrfBlockedError,
      );
    });

    it('rejects an invalid URL', async () => {
      await expect(resolveSafeHttpUrl('not a url')).rejects.toThrow(SsrfBlockedError);
    });

    it('accepts a public IPv4 literal and returns the exact validated address', async () => {
      const result = await resolveSafeHttpUrl('https://8.8.8.8/hook');
      expect(result.address).toBe('8.8.8.8');
      expect(result.family).toBe(4);
      expect(result.url.hostname).toBe('8.8.8.8');
    });

    it('accepts a public IPv6 literal', async () => {
      const result = await resolveSafeHttpUrl('http://[2001:4860:4860::8888]/hook');
      expect(result.family).toBe(6);
    });
  });
});
