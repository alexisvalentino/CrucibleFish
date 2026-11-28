import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createGuardedFetch, isPrivateAddress, resolveOnce, vetUrl } from "../lib/signals/safety.mjs";

test("private, loopback and link-local addresses are recognised", () => {
  for (const address of ["127.0.0.1", "10.1.2.3", "192.168.0.5", "172.16.0.1", "172.31.255.255", "169.254.1.1", "0.0.0.0", "224.0.0.1", "::1", "fe80::1", "fd00::1", "::ffff:127.0.0.1", ""]) {
    assert.equal(isPrivateAddress(address), true, `${address} must be private`);
  }
  for (const address of ["8.8.8.8", "1.1.1.1", "203.0.113.9", "172.32.0.1"]) {
    assert.equal(isPrivateAddress(address), false, `${address} must be public`);
  }
});

test("a URL is vetted before anything is resolved or fetched", () => {
  assert.equal(vetUrl("https://example.com/a?b=1").hostname, "example.com");
  assert.throws(() => vetUrl("file:///etc/passwd"), /HTTP or HTTPS/);
  assert.throws(() => vetUrl("ftp://example.com"), /HTTP or HTTPS/);
  assert.throws(() => vetUrl("not a url"), /valid website URL/);
  assert.throws(() => vetUrl("http://127.0.0.1/admin"), /Private network/);
  assert.throws(() => vetUrl("http://localhost:3000/"), /Private network/);
  assert.throws(() => vetUrl("http://example.com@evil.test/"), /username or password/);
});

test("a hostname that resolves to a private address is refused, not fetched", async () => {
  let asked = 0;
  const lookup = async () => { asked += 1; return { address: "10.0.0.7", family: 4 }; };
  await assert.rejects(() => resolveOnce(new URL("http://looks-public.test/"), { lookup }), /Private network/);
  assert.equal(asked, 1);
});

test("the address that was checked is the address that is connected to", async () => {
  const seen = [];
  const lookup = async () => ({ address: "93.184.216.34", family: 4 });
  const fetch = createGuardedFetch({
    lookup,
    now: () => 0,
    sleep: async () => {},
    request: async ({ address, url }) => {
      seen.push({ address, host: url.host });
      return { status: 200, headers: { "content-type": "text/html" }, body: "<html>ok</html>" };
    },
  });
  const response = await fetch("https://example.com/page");
  assert.equal(response.status, 200);
  assert.equal(response.body, "<html>ok</html>");
  assert.deepEqual(seen, [{ address: "93.184.216.34", host: "example.com" }], "the socket goes to the vetted address, the Host header keeps the name");
});

test("rebinding is refused: a second answer that differs never becomes the connection", async () => {
  let call = 0;
  const lookup = async () => {
    call += 1;
    return call === 1 ? { address: "93.184.216.34", family: 4 } : { address: "127.0.0.1", family: 4 };
  };
  const fetch = createGuardedFetch({
    lookup, now: () => 0, sleep: async () => {},
    request: async () => ({ status: 302, headers: { location: "/elsewhere" }, body: "" }),
  });
  await assert.rejects(() => fetch("https://example.com/"), /Private network/);
});

test("a redirect loop and an oversized body are both capped", async () => {
  let hops = 0;
  const loops = createGuardedFetch({
    lookup: async () => ({ address: "93.184.216.34", family: 4 }),
    now: () => 0, sleep: async () => {},
    limits: { maxRedirects: 2 },
    request: async () => { hops += 1; return { status: 302, headers: { location: "/again" }, body: "" }; },
  });
  await assert.rejects(() => loops("https://example.com/start"), /redirected more than 2 times/);
  assert.equal(hops, 3, "the cap is the number of hops, and no more");

  const big = createGuardedFetch({
    lookup: async () => ({ address: "93.184.216.34", family: 4 }),
    now: () => 0, sleep: async () => {},
    request: async () => { throw Object.assign(new Error("The page is larger than 2 kB and was not read."), { status: 400 }); },
  });
  await assert.rejects(() => big("https://example.com/big"), /larger than/);
});

test("a host is not hammered: the second request waits its turn", async () => {
  let clock = 0;
  const waits = [];
  const fetch = createGuardedFetch({
    lookup: async () => ({ address: "93.184.216.34", family: 4 }),
    now: () => clock,
    sleep: async (ms) => { waits.push(ms); clock += ms; },
    limits: { minHostIntervalMs: 250 },
    request: async () => ({ status: 200, headers: {}, body: "ok" }),
  });
  await fetch("https://example.com/a");
  await fetch("https://example.com/b");
  assert.equal(waits.length, 1);
  assert.ok(waits[0] > 0 && waits[0] <= 250);

  // A different host is a different bucket.
  await fetch("https://other.test/c");
  assert.equal(waits.length, 1);
});

test("a redirect to a private address is refused at the hop, not followed", async () => {
  const fetch = createGuardedFetch({
    lookup: async (host) => ({ address: host === "evil.test" ? "10.0.0.1" : "93.184.216.34", family: 4 }),
    now: () => 0, sleep: async () => {},
    request: async () => ({ status: 302, headers: { location: "http://evil.test/secret" }, body: "" }),
  });
  await assert.rejects(() => fetch("https://example.com/"), /Private network/);
});
