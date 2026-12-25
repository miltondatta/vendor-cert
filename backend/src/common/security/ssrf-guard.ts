import { promises as dns } from 'dns';

/**
 * Milestone 15 Part C §16 — "SSRF prevention." Blocks loopback, private,
 * link-local, carrier-grade-NAT, documentation/test-net, multicast and
 * unspecified address ranges, for both IPv4 and IPv6 (including an
 * IPv4-mapped IPv6 address, which would otherwise slip past an IPv6-only
 * check). `resolveSafeHttpUrl` resolves the hostname itself and returns the
 * exact address validated — the caller (`webhook-http-client.ts`) pins the
 * actual TCP connection to that address via a custom `lookup`, so a second,
 * different DNS answer at connect time (DNS rebinding) can never bypass
 * this check.
 */
export class SsrfBlockedError extends Error {}

const PRIVATE_IPV4_RANGES: Array<[string, number]> = [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // RFC1918
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local
  ['172.16.0.0', 12], // RFC1918
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation (TEST-NET-1)
  ['192.168.0.0', 16], // RFC1918
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation (TEST-NET-2)
  ['203.0.113.0', 24], // documentation (TEST-NET-3)
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved
];

function ipv4ToLong(ip: string): number {
  return (
    ip
      .split('.')
      .map(Number)
      .reduce((acc, octet) => (acc << 8) + octet, 0) >>> 0
  );
}

function isValidIpv4(ip: string): boolean {
  return (
    /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip) && ip.split('.').every((o) => Number(o) <= 255)
  );
}

export function isPrivateIpv4(ip: string): boolean {
  if (!isValidIpv4(ip)) return true; // fail closed on anything unparsable
  const n = ipv4ToLong(ip);
  return PRIVATE_IPV4_RANGES.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (n & mask) === (ipv4ToLong(base) & mask);
  });
}

export function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true; // loopback / unspecified
  if (lower.startsWith('fe80:') || lower.startsWith('fe8') || lower.startsWith('fe9')) return true; // link-local
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique local (fc00::/7)
  const mapped = lower.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (mapped?.[1]) return isPrivateIpv4(mapped[1]);
  return false;
}

export function isPrivateIp(address: string, family: number): boolean {
  return family === 4 ? isPrivateIpv4(address) : isPrivateIpv6(address);
}

export interface ResolvedSafeUrl {
  url: URL;
  address: string;
  family: 4 | 6;
}

export async function resolveSafeHttpUrl(rawUrl: string): Promise<ResolvedSafeUrl> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError('Not a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SsrfBlockedError('Only http/https URLs are allowed.');
  }
  if (url.username || url.password) {
    throw new SsrfBlockedError('URLs with embedded credentials are not allowed.');
  }
  if (!url.hostname) {
    throw new SsrfBlockedError('URL has no hostname.');
  }

  const lookup = await dns.lookup(url.hostname);
  if (isPrivateIp(lookup.address, lookup.family as 4 | 6)) {
    throw new SsrfBlockedError(
      `Resolved address ${lookup.address} for host "${url.hostname}" is not a public address.`,
    );
  }
  return { url, address: lookup.address, family: lookup.family as 4 | 6 };
}
