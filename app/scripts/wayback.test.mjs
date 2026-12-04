import "./test-env.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import * as wayback from "../lib/signals/connectors/wayback.mjs";

const jsonResponse = (body) => ({ status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("Wayback uses the latest successful HTML capture at or before the strict cutoff", async () => {
  const requests = [];
  const captures = [
    ["timestamp", "original", "mimetype", "statuscode", "digest"],
    ["20191231120000", "https://source.example/meal-planning", "text/html", "200", "OLD"],
    ["20250120120000", "https://source.example/meal-planning", "text/html", "200", "LATEST"],
  ];
  const result = await wayback.collect({
    cutoff: "2025-01-31",
    items: [{ url: "https://source.example/meal-planning", title: "Meal planning", publishedAt: null }],
  }, {
    fetch: async (url) => {
      requests.push(String(url));
      if (String(url).includes("/cdx/search/cdx")) return jsonResponse(captures);
      return { status: 200, headers: { "content-type": "text/html" }, body: "<html><script>private@example.com</script><body>Families need a quicker weekly meal plan. Contact helper@example.com</body></html>" };
    },
  });

  assert.equal(requests.length, 2);
  const cdx = new URL(requests[0]);
  assert.equal(cdx.searchParams.get("to"), "20250131");
  assert.equal(cdx.searchParams.get("limit"), "-1");
  assert.equal(cdx.searchParams.get("fastLatest"), "true");
  assert.equal(result.items.length, 1);
  assert.match(result.items[0].url, /20250120120000id_/);
  assert.equal(result.items[0].publishedAt, "2025-01-20T12:00:00Z");
  assert.equal(result.items[0].source, "internet-archive-wayback");
  assert.match(result.items[0].text, /Families need a quicker weekly meal plan/);
  assert.doesNotMatch(result.items[0].text, /helper@example\.com|private@example\.com/);
});

test("Wayback skips already dated sources, restricted hosts, and any capture after cutoff", async () => {
  const requests = [];
  const result = await wayback.collect({
    cutoff: "2025-01-31",
    items: [
      { url: "https://source.example/already-dated", publishedAt: "2025-01-01" },
      { url: "https://www.google.com/search?q=meal", publishedAt: null },
      { url: "https://source.example/after-cutoff", publishedAt: null },
    ],
  }, {
    fetch: async (url) => {
      requests.push(String(url));
      return jsonResponse([
        ["timestamp", "original", "mimetype", "statuscode", "digest"],
        ["20250201120000", "https://source.example/after-cutoff", "text/html", "200", "FUTURE"],
      ]);
    },
  });
  assert.equal(requests.length, 1, "only the undated, permitted source is checked");
  assert.equal(result.items.length, 0, "a post-cutoff snapshot never becomes historical evidence");
});
