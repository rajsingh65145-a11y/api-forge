import dns from 'node:dns/promises';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isRestrictedIp,
  validateAndResolveTarget,
} from '../src/utils/urlSecurity';

describe('urlSecurity', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('isRestrictedIp', () => {
    it('blocks IPv4 loopback, private, link-local, metadata, and reserved ranges', () => {
      expect(isRestrictedIp('127.0.0.1')).toBe(true);
      expect(isRestrictedIp('127.255.255.254')).toBe(true);
      expect(isRestrictedIp('0.0.0.0')).toBe(true);
      expect(isRestrictedIp('10.0.0.1')).toBe(true);
      expect(isRestrictedIp('172.16.0.1')).toBe(true);
      expect(isRestrictedIp('172.31.255.255')).toBe(true);
      expect(isRestrictedIp('192.168.1.1')).toBe(true);
      expect(isRestrictedIp('169.254.169.254')).toBe(true);
      expect(isRestrictedIp('100.64.0.1')).toBe(true);
      expect(isRestrictedIp('224.0.0.1')).toBe(true);
      expect(isRestrictedIp('255.255.255.255')).toBe(true);
    });

    it('blocks IPv6 loopback, ULA, link-local, unspecified, and IPv4-mapped bypasses', () => {
      expect(isRestrictedIp('::1')).toBe(true);
      expect(isRestrictedIp('::')).toBe(true);
      expect(isRestrictedIp('fc00::1')).toBe(true);
      expect(isRestrictedIp('fd00:ec2::254')).toBe(true);
      expect(isRestrictedIp('fe80::1')).toBe(true);
      expect(isRestrictedIp('::ffff:127.0.0.1')).toBe(true);
      expect(isRestrictedIp('::ffff:7f00:1')).toBe(true);
      expect(isRestrictedIp('::ffff:169.254.169.254')).toBe(true);
      expect(isRestrictedIp('::ffff:10.0.0.1')).toBe(true);
      expect(isRestrictedIp('64:ff9b::127.0.0.1')).toBe(true);
    });

    it('allows public IPv4 and IPv6 addresses', () => {
      expect(isRestrictedIp('93.184.216.34')).toBe(false);
      expect(isRestrictedIp('1.1.1.1')).toBe(false);
      expect(isRestrictedIp('8.8.8.8')).toBe(false);
      expect(isRestrictedIp('2606:4700:4700::1111')).toBe(false);
    });
  });

  describe('validateAndResolveTarget', () => {
    it('rejects unsupported protocols and embedded credentials', async () => {
      await expect(
        validateAndResolveTarget('file:///etc/passwd')
      ).rejects.toMatchObject({ statusCode: 400 });

      await expect(
        validateAndResolveTarget('ftp://example.com/file')
      ).rejects.toMatchObject({ statusCode: 400 });

      await expect(
        validateAndResolveTarget('https://user:pass@example.com/api')
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it('rejects restricted hostnames and unsafe ports', async () => {
      await expect(
        validateAndResolveTarget('http://localhost:3000/api')
      ).rejects.toMatchObject({ statusCode: 403 });

      await expect(
        validateAndResolveTarget('http://metadata.google.internal/computeMetadata/v1/')
      ).rejects.toMatchObject({ statusCode: 403 });

      await expect(
        validateAndResolveTarget('https://example.com:5432/db')
      ).rejects.toMatchObject({ statusCode: 403 });

      await expect(
        validateAndResolveTarget('http://example.com:22/')
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('blocks alternative IP representations like decimal IP', async () => {
      await expect(
        validateAndResolveTarget('http://2130706433/')
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('rejects DNS resolution returning private or mixed public+private IPs', async () => {
      vi.spyOn(dns, 'lookup').mockResolvedValueOnce([
        { address: '93.184.216.34', family: 4 },
        { address: '127.0.0.1', family: 4 },
      ]);

      await expect(
        validateAndResolveTarget('https://rebind.example.com/test')
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('resolves and returns validated public IPs', async () => {
      vi.spyOn(dns, 'lookup').mockResolvedValueOnce([
        { address: '93.184.216.34', family: 4 },
      ]);

      const target = await validateAndResolveTarget('https://example.com/users');
      expect(target.hostname).toBe('example.com');
      expect(target.port).toBe(443);
      expect(target.resolvedIps).toEqual(['93.184.216.34']);
    });
  });
});
