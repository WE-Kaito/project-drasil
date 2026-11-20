import type { LookupAddress } from 'node:dns';
import { describe, expect, it } from 'vitest';
import {
  createSafeLookup,
  fetchImage,
  isBlockedAddress,
  validateImageUrl,
  type Resolver,
} from '../src/customCards/imageFetch';

/* The SSRF guard of the art check (ADR-090): address ranges, URL rules, the socket lookup. */

describe('isBlockedAddress', () => {
  it('blocks private, loopback, link-local, CGNAT, multicast and reserved IPv4', () => {
    for (const ip of [
      '0.0.0.0',
      '10.0.0.1',
      '100.64.0.1',
      '127.0.0.1',
      '169.254.169.254',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '198.18.0.1',
      '224.0.0.1',
      '255.255.255.255',
    ]) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
  });

  it('allows public IPv4', () => {
    for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '151.101.1.69']) {
      expect(isBlockedAddress(ip), ip).toBe(false);
    }
  });

  it('IPv6: only global unicast outside the special ranges', () => {
    for (const ip of [
      '::',
      '::1',
      'fe80::1',
      'fc00::1',
      'fd12:3456::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1',
      '64:ff9b::a00:1',
      '2001:db8::1',
      '2002:a00:1::1',
    ]) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
    expect(isBlockedAddress('2a00:1450:4001:80b::200e')).toBe(false);
    expect(isBlockedAddress('2606:4700::6810:84e5')).toBe(false);
  });

  it('anything that is no IP is blocked', () => {
    expect(isBlockedAddress('localhost')).toBe(true);
    expect(isBlockedAddress('')).toBe(true);
  });
});

describe('validateImageUrl', () => {
  it('accepts https URLs with host names or public IPs on the default port', () => {
    expect(validateImageUrl('https://images.example.com/a.png').hostname).toBe(
      'images.example.com',
    );
    expect(validateImageUrl('https://8.8.8.8/a.png').hostname).toBe('8.8.8.8');
  });

  it('rejects other schemes, ports, credentials and private IP literals', () => {
    const code = (raw: string) => {
      try {
        validateImageUrl(raw);
        return 'ok';
      } catch (error) {
        return (error as { code: string }).code;
      }
    };
    expect(code('http://example.com/a.png')).toBe('invalid_url');
    expect(code('file:///etc/passwd')).toBe('invalid_url');
    expect(code('https://user:pw@example.com/a.png')).toBe('invalid_url');
    expect(code('https://example.com:8080/a.png')).toBe('blocked_host');
    expect(code('https://127.0.0.1/a.png')).toBe('blocked_host');
    expect(code('https://[::1]/a.png')).toBe('blocked_host');
    expect(code('https://[::ffff:7f00:1]/a.png')).toBe('blocked_host');
    expect(code('https://169.254.169.254/latest/meta-data')).toBe('blocked_host');
  });

  it('fetchImage refuses a blocked URL before any connection', async () => {
    await expect(fetchImage('https://10.0.0.1/a.png')).rejects.toMatchObject({
      code: 'blocked_host',
    });
  });
});

describe('createSafeLookup', () => {
  const resolver =
    (addresses: LookupAddress[]): Resolver =>
    (_host, callback) =>
      callback(null, addresses);
  const run = (resolve: Resolver, all: boolean) =>
    new Promise<{ error: Error | null; address: unknown; family?: number }>((done) =>
      createSafeLookup(resolve)('images.example.com', { all }, (error, address, family) =>
        done({ error, address, family }),
      ),
    );

  it('passes public addresses through (single and all)', async () => {
    const pub = resolver([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1::1', family: 6 },
    ]);
    expect(await run(pub, false)).toEqual({ error: null, address: '93.184.216.34', family: 4 });
    expect((await run(pub, true)).address).toHaveLength(2);
  });

  it('fails when any resolved address is private (DNS pointing inside)', async () => {
    const mixed = resolver([
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ]);
    expect((await run(mixed, false)).error?.message).toMatch(/blocked address/);
    expect((await run(resolver([]), false)).error).not.toBeNull();
  });

  it('passes resolver errors on', async () => {
    const broken: Resolver = (_host, callback) =>
      callback(Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }), []);
    expect((await run(broken, false)).error?.message).toBe('ENOTFOUND');
  });
});
