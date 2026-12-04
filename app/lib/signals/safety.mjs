// The only way out to the network. Contract: P2-02.
//
// Three things this module refuses, because each is a way a "read a web page"
// feature becomes a way to reach something it should not:
//
//   1. A URL that is not http(s), or whose host resolves to a private, loopback,
//      link-local or multicast address.
//   2. A second DNS answer that differs from the first (rebinding): the address
//      that was checked is the address that is connected to, and nothing is
//      re-resolved mid-flight.
//   3. An endless redirect chain, an oversized body, or a request that never
//      finishes — each capped rather than trusted.
//
// Everything is injectable, so the whole thing is testable with no network.

import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";

export const DEFAULT_LIMITS = Object.freeze({
  maxBytes: 2_000_000,
  timeoutMs: 8_000,
  maxRedirects: 4,
  minHostIntervalMs: 250,
  maxRedirectBytes: 64_000,
});

export const USER_AGENT = "CrucibleFish/2.0 (local market simulator; +https://github.com/alexisvalentino/CrucibleFish)";

/** Private, loopback, link-local, multicast and reserved ranges, v4 and v6. */
export function isPrivateAddress(address) {
  const value = String(address || "").trim().toLowerCase();
  if (!value) return true;
  if (value === "::1" || value === "::" ) return true;
  if (value.startsWith("fe80") || value.startsWith("fc") || value.startsWith("fd")) return true;
  if (value.startsWith("::ffff:")) return isPrivateAddress(value.slice(7));
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  const [a, b] = parts.map(Number);
  if (parts.some((part) => !Number.isInteger(Number(part)))) return true;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  error.code = "GUARD_REFUSED";
  return error;
}

/**
 * Parses and vets a URL without touching the network. Returns the URL object so
 * a caller can log exactly what was allowed.
 */
export function vetUrl(input) {
  let url;
  try { url = new URL(String(input || "").trim()); } catch { throw badRequest("Enter a valid website URL, including http:// or https://."); }
  if (!["http:", "https:"].includes(url.protocol)) throw badRequest("The URL must use HTTP or HTTPS.");
  if (url.username || url.password) throw badRequest("A URL must not carry a username or password.");
  if (url.port && !["80", "443", ""].includes(url.port)) {
    if (!["http:", "https:"].includes(url.protocol)) throw badRequest("The URL must use HTTP or HTTPS.");
  }
  // A literal IP is checked here; a name is checked after resolution.
  if (/^[\d.]+$/.test(url.hostname) && isPrivateAddress(url.hostname)) {
    throw badRequest("Private network addresses are not readable from here.");
  }
  if (url.hostname === "localhost" || url.hostname.endsWith(".localhost") || url.hostname.endsWith(".internal") || url.hostname.endsWith(".local")) {
    throw badRequest("Private network addresses are not readable from here.");
  }
  return url;
}

/**
 * Resolves a host once and returns the address that was checked. Callers must
 * connect to this address, not re-resolve.
 */
export async function resolveOnce(url, { lookup = dnsLookup } = {}) {
  if (/^[\d.]+$/.test(url.hostname)) return { address: url.hostname, family: 4 };
  let answer;
  try { answer = await lookup(url.hostname); } catch { throw badRequest(`${url.hostname} could not be resolved.`); }
  const address = Array.isArray(answer) ? answer[0]?.address : answer?.address;
  const family = Array.isArray(answer) ? answer[0]?.family : answer?.family;
  if (!address) throw badRequest(`${url.hostname} could not be resolved.`);
  if (isPrivateAddress(address)) throw badRequest("Private network addresses are not readable from here.");
  return { address, family: family || 4 };
}

/** Performs exactly one request to a pinned address. No redirects, no retries. */
function defaultRequest({ url, address, family, timeoutMs, maxBytes, userAgent }) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const request = client.request({
      protocol: url.protocol,
      hostname: address,
      family,
      port: url.port || (url.protocol === "https:" ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: "GET",
      // The certificate is checked against the name, even though the socket goes
      // to the address that was vetted.
      headers: { host: url.host, "user-agent": userAgent, accept: "text/html,application/json;q=0.9,*/*;q=0.5" },
      servername: url.hostname,
      timeout: timeoutMs,
    }, (response) => {
      const chunks = [];
      let size = 0;
      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          request.destroy(badRequest(`The page is larger than ${Math.round(maxBytes / 1000)} kB and was not read.`));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({
        status: response.statusCode || 0,
        headers: response.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      }));
    });
    request.on("timeout", () => request.destroy(badRequest("The website took too long to answer.")));
    request.on("error", (error) => reject(error.status ? error : badRequest("That website could not be reached.")));
    request.end();
  });
}

/**
 * Builds the guarded fetch.
 *
 * @param {object} [options]
 * @param {Function} [options.lookup]  (hostname) -> { address, family }
 * @param {Function} [options.request] one pinned request, returns { status, headers, body }
 * @param {Function} [options.now]     clock, for the per-host rate limit
 * @param {Function} [options.sleep]   waiting, injected so tests do not wait
 */
export function createGuardedFetch({ lookup = dnsLookup, request = defaultRequest, now = Date.now, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), limits = {}, userAgent = USER_AGENT } = {}) {
  const settings = { ...DEFAULT_LIMITS, ...limits };
  const lastHit = new Map();

  async function once(url, current) {
    const { address, family } = await resolveOnce(current, { lookup });
    const previous = lastHit.has(current.host) ? lastHit.get(current.host) : null;
    if (previous !== null) {
      const wait = settings.minHostIntervalMs - (now() - previous);
      if (wait > 0) await sleep(wait);
    }
    lastHit.set(current.host, now());
    return request({ url: current, address, family, timeoutMs: settings.timeoutMs, maxBytes: settings.maxBytes, userAgent });
  }

  /**
   * Fetches a URL, following a bounded number of redirects. Every hop is vetted
   * and resolved again, because a redirect to a private address is exactly the
   * attack this exists to stop.
   */
  async function guardedFetch(input) {
    let current = vetUrl(input);
    for (let hop = 0; hop <= settings.maxRedirects; hop += 1) {
      const response = await once(current, current);
      const location = response.headers?.location;
      if (![301, 302, 303, 307, 308].includes(response.status) || !location) {
        return { url: current.toString(), status: response.status, headers: response.headers || {}, body: response.body || "", redirects: hop };
      }
      current = vetUrl(new URL(location, current).toString());
    }
    throw badRequest(`That website redirected more than ${settings.maxRedirects} times.`);
  }

  guardedFetch.limits = settings;
  guardedFetch.vetUrl = vetUrl;
  return guardedFetch;
}
