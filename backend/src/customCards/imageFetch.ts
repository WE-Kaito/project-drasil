import { CUSTOM_CARD_ART_MAX_BYTES, parseArtUrl, type VerifyImageErrorCode } from '@drasil/shared';
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

/*
 * Fetching a user-supplied image URL for the NSFW check (ADR-090) without SSRF: https only, the
 * default port only, no credentials; every address the host resolves to must be public (checked in
 * the socket's own DNS lookup, so the address that was checked is the one connected to — no
 * DNS-rebinding window); IP-literal hosts are checked up front (Node skips the lookup for them).
 * At most `MAX_REDIRECTS` redirects, each target checked again; `FETCH_TIMEOUT_MS` for the whole
 * chain; at most `CUSTOM_CARD_ART_MAX_BYTES`; the response must say `image/*`.
 */

export const MAX_REDIRECTS = 3;
export const FETCH_TIMEOUT_MS = 10_000;

/** A failed fetch with the endpoint's error code. */
export class ImageFetchError extends Error {
  readonly code: Extract<
    VerifyImageErrorCode,
    'invalid_url' | 'blocked_host' | 'fetch_failed' | 'not_image' | 'too_large'
  >;
  constructor(code: ImageFetchError['code'], message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

/** Raised inside the socket lookup; mapped to `blocked_host`. */
class BlockedAddressError extends Error {
  readonly code = 'EBLOCKEDADDRESS';
}

const v4 = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (cloud metadata)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved + broadcast
] as const) {
  v4.addSubnet(net, prefix, 'ipv4');
}

/** IPv6: only global unicast (2000::/3) is allowed … */
const v6Global = new BlockList();
v6Global.addSubnet('2000::', 3, 'ipv6');
/** … minus the special ranges inside it (some embed IPv4 addresses that could be private). */
const v6Blocked = new BlockList();
for (const [net, prefix] of [
  ['2001::', 23], // IETF protocol assignments (Teredo, ORCHID, …)
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4
  ['3fff::', 20], // documentation
] as const) {
  v6Blocked.addSubnet(net, prefix, 'ipv6');
}

/**
 * Whether an address must not be fetched: anything that is not a public unicast address (private,
 * loopback, link-local, CGNAT, multicast, documentation, IPv4-mapped / NAT64 IPv6, …) or no IP.
 */
export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return v4.check(address, 'ipv4');
  if (family === 6) return !v6Global.check(address, 'ipv6') || v6Blocked.check(address, 'ipv6');
  return true;
}

/**
 * The server-side URL check: `parseArtUrl` (https, no credentials, length) plus the default port
 * only and, for an IP-literal host, a public address. Host names are checked at connect time.
 */
export function validateImageUrl(raw: string): URL {
  const url = parseArtUrl(raw);
  if (!url) throw new ImageFetchError('invalid_url');
  if (url.port !== '') throw new ImageFetchError('blocked_host', 'non-default port');
  const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
  if (isIP(host) !== 0 && isBlockedAddress(host)) throw new ImageFetchError('blocked_host');
  return url;
}

/** Resolves every address of a host name (the default: the OS resolver, like `fetch`). */
export type Resolver = (
  hostname: string,
  callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void,
) => void;

const systemResolver: Resolver = (hostname, callback) =>
  dnsLookup(hostname, { all: true }, (error, addresses) => callback(error, addresses ?? []));

/**
 * The socket's DNS lookup: resolves all addresses and fails when any of them is blocked (a host
 * with one private address among public ones is refused as a whole).
 */
export function createSafeLookup(resolve: Resolver = systemResolver): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname, (error, addresses) => {
      if (error) return callback(error, '', 0);
      const usable = addresses.filter((a) => !options.family || a.family === options.family);
      if (usable.length === 0 || addresses.some((a) => isBlockedAddress(a.address))) {
        return callback(new BlockedAddressError(`blocked address for ${hostname}`), '', 0);
      }
      if (options.all) return callback(null, usable);
      callback(null, usable[0]!.address, usable[0]!.family);
    });
  };
}

export interface FetchedImage {
  bytes: Buffer;
  contentType: string;
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

type Hop = { redirect: URL } | { image: FetchedImage };

function requestOnce(url: URL, lookup: LookupFunction, signal: AbortSignal): Promise<Hop> {
  return new Promise<Hop>((resolve, reject) => {
    const fail = (error: unknown) =>
      reject(
        error instanceof ImageFetchError
          ? error
          : error instanceof BlockedAddressError
            ? new ImageFetchError('blocked_host', error.message)
            : new ImageFetchError('fetch_failed', String(error)),
      );
    const req = https.get(
      url,
      {
        lookup,
        signal,
        // A fresh connection per request: a pooled socket could skip the address check.
        agent: false,
        headers: { accept: 'image/*', 'user-agent': 'DrasilImageCheck/1.0' },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (REDIRECTS.has(status)) {
          res.resume();
          const location = res.headers.location;
          if (!location)
            return fail(new ImageFetchError('fetch_failed', 'redirect without target'));
          let next: URL;
          try {
            next = validateImageUrl(new URL(location, url).href);
          } catch (error) {
            return fail(error);
          }
          return resolve({ redirect: next });
        }
        if (status !== 200) {
          res.resume();
          return fail(new ImageFetchError('fetch_failed', `status ${status}`));
        }
        const contentType = String(res.headers['content-type'] ?? '').toLowerCase();
        if (!contentType.startsWith('image/')) {
          res.destroy();
          return fail(new ImageFetchError('not_image', contentType || 'no content type'));
        }
        const declared = Number(res.headers['content-length']);
        if (Number.isFinite(declared) && declared > CUSTOM_CARD_ART_MAX_BYTES) {
          res.destroy();
          return fail(new ImageFetchError('too_large'));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > CUSTOM_CARD_ART_MAX_BYTES) {
            res.destroy();
            fail(new ImageFetchError('too_large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('error', fail);
        res.on('end', () => {
          if (size <= CUSTOM_CARD_ART_MAX_BYTES) {
            resolve({ image: { bytes: Buffer.concat(chunks), contentType } });
          }
        });
      },
    );
    req.on('error', fail);
  });
}

/**
 * Downloads the image at `raw` under the rules above. Throws `ImageFetchError` only.
 * `lookup` is a test seam (default: the safe lookup over the OS resolver).
 */
export async function fetchImage(
  raw: string,
  lookup: LookupFunction = createSafeLookup(),
): Promise<FetchedImage> {
  let url = validateImageUrl(raw);
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const result = await requestOnce(url, lookup, signal);
    if ('image' in result) return result.image;
    url = result.redirect;
  }
  throw new ImageFetchError('fetch_failed', 'too many redirects');
}
