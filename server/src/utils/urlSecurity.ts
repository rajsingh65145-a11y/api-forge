import dns from 'node:dns/promises';
import net from 'node:net';
import { AppError } from './appError';

export interface ValidatedTarget {
  url: URL;
  hostname: string;
  port: number;
  resolvedIps: string[];
}

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
];

// Standard infra/database/admin ports that should never be reachable via proxy
const BLOCKED_PORTS = new Set([
  22, 23, 25, 53, 110, 111, 135, 139, 143, 445, 465, 587, 993, 995,
  1433, 1521, 2049, 2375, 2376, 3306, 3389, 5432, 5900, 6379, 9000,
  9200, 11211, 27017,
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return (
    ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
  );
}

function isIpv4InCidr(ip: string, network: string, prefixLen: number): boolean {
  const ipInt = ipv4ToInt(ip);
  const netInt = ipv4ToInt(network);
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (netInt & mask);
}

const RESTRICTED_IPV4_CIDRS: ReadonlyArray<[string, number]> = [
  ['0.0.0.0', 8],       // Current network
  ['10.0.0.0', 8],      // RFC 1918 private
  ['100.64.0.0', 10],   // CGNAT (RFC 6598)
  ['127.0.0.0', 8],     // Loopback
  ['169.254.0.0', 16],  // Link-local & cloud metadata
  ['172.16.0.0', 12],   // RFC 1918 private
  ['192.0.0.0', 24],    // IETF protocol assignments
  ['192.0.2.0', 24],    // TEST-NET-1
  ['192.168.0.0', 16],  // RFC 1918 private
  ['198.18.0.0', 15],   // Benchmarking
  ['198.51.100.0', 24], // TEST-NET-2
  ['203.0.113.0', 24],  // TEST-NET-3
  ['224.0.0.0', 4],     // Multicast
  ['240.0.0.0', 4],     // Reserved & broadcast
];

function isRestrictedIpv4(ip: string): boolean {
  return RESTRICTED_IPV4_CIDRS.some(([network, prefix]) =>
    isIpv4InCidr(ip, network, prefix)
  );
}

function expandIpv6(ip: string): number[] | null {
  const zoneIndex = ip.indexOf('%');
  const cleanIp = zoneIndex !== -1 ? ip.slice(0, zoneIndex) : ip;

  const halves = cleanIp.split('::');
  if (halves.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const parts = side.split(':');
    const result: number[] = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.includes('.')) {
        if (i !== parts.length - 1 || net.isIPv4(part) === false) return null;
        const octets = part.split('.').map(Number);
        result.push((octets[0] << 8) | octets[1]);
        result.push((octets[2] << 8) | octets[3]);
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(part)) return null;
        result.push(parseInt(part, 16));
      }
    }
    return result;
  };

  const left = parseSide(halves[0]);
  if (!left) return null;

  if (halves.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseSide(halves[1]);
  if (!right) return null;

  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isRestrictedIpv6(ip: string): boolean {
  const hextets = expandIpv6(ip);
  if (!hextets) return true;

  // :: (unspecified)
  if (hextets.every((h) => h === 0)) return true;

  // ::1 (loopback)
  if (hextets.slice(0, 7).every((h) => h === 0) && hextets[7] === 1) return true;

  // fc00::/7 (Unique Local Addresses - includes fd00::/8)
  if ((hextets[0] & 0xfe00) === 0xfc00) return true;

  // fe80::/10 (Link-Local)
  if ((hextets[0] & 0xffc0) === 0xfe80) return true;

  // ff00::/8 (Multicast)
  if ((hextets[0] & 0xff00) === 0xff00) return true;

  // 100::/64 (Discard-Only)
  if (
    hextets[0] === 0x0100 &&
    hextets[1] === 0 &&
    hextets[2] === 0 &&
    hextets[3] === 0
  ) {
    return true;
  }

  // 2001:db8::/32 (Documentation)
  if (hextets[0] === 0x2001 && hextets[1] === 0x0db8) return true;

  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (
    hextets.slice(0, 5).every((h) => h === 0) &&
    hextets[5] === 0xffff
  ) {
    const ipv4 = [
      (hextets[6] >> 8) & 0xff,
      hextets[6] & 0xff,
      (hextets[7] >> 8) & 0xff,
      hextets[7] & 0xff,
    ].join('.');
    return isRestrictedIpv4(ipv4);
  }

  // 64:ff9b::/96 (NAT64)
  if (
    hextets[0] === 0x0064 &&
    hextets[1] === 0xff9b &&
    hextets[2] === 0 &&
    hextets[3] === 0 &&
    hextets[4] === 0 &&
    hextets[5] === 0
  ) {
    const ipv4 = [
      (hextets[6] >> 8) & 0xff,
      hextets[6] & 0xff,
      (hextets[7] >> 8) & 0xff,
      hextets[7] & 0xff,
    ].join('.');
    return isRestrictedIpv4(ipv4);
  }

  return false;
}

export function isRestrictedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) {
    return isRestrictedIpv4(ip);
  }
  if (version === 6) {
    return isRestrictedIpv6(ip);
  }
  return true;
}

export function validatePort(url: URL): number {
  const port = url.port
    ? Number(url.port)
    : url.protocol === 'https:'
      ? 443
      : 80;

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new AppError('Invalid target port', 400);
  }

  if (port < 1024 && port !== 80 && port !== 443) {
    throw new AppError('Target port is not allowed', 403);
  }

  if (BLOCKED_PORTS.has(port)) {
    throw new AppError('Target port is not allowed', 403);
  }

  return port;
}

export function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (BLOCKED_HOSTNAMES.has(lower)) return true;
  return BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

export async function validateAndResolveTarget(
  rawUrl: string
): Promise<ValidatedTarget> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError('Invalid target URL', 400);
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new AppError(
      `Unsupported protocol "${parsed.protocol}". Only http: and https: are allowed`,
      400
    );
  }

  if (parsed.username !== '' || parsed.password !== '') {
    throw new AppError('Credentials in URL are not allowed', 400);
  }

  const port = validatePort(parsed);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');

  if (!hostname) {
    throw new AppError('Target URL must include a valid hostname', 400);
  }

  if (isBlockedHostname(hostname)) {
    throw new AppError('Access to restricted hostnames is not allowed', 403);
  }

  // If hostname is already an IP literal, validate it directly without DNS
  if (net.isIP(hostname) !== 0) {
    if (isRestrictedIp(hostname)) {
      throw new AppError('Access to restricted IP addresses is not allowed', 403);
    }
    return {
      url: parsed,
      hostname,
      port,
      resolvedIps: [hostname],
    };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new AppError('Unable to resolve target hostname', 502);
  }

  if (!records || records.length === 0) {
    throw new AppError('Unable to resolve target hostname', 502);
  }

  const resolvedIps: string[] = [];
  for (const record of records) {
    if (isRestrictedIp(record.address)) {
      throw new AppError(
        'Target hostname resolved to a restricted IP address',
        403
      );
    }
    resolvedIps.push(record.address);
  }

  return {
    url: parsed,
    hostname,
    port,
    resolvedIps,
  };
}
