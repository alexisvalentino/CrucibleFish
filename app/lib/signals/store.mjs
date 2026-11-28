// The evidence store. Contract: P2-03.
//
// Evidence is what the rest of the system is allowed to cite: items (one claim,
// one source), series (one number over time), and a response cache with a TTL so
// re-reading the same thing costs nothing. Everything on disk is plain JSON or
// JSONL, per D1 — no database.
//
// Two rules the store enforces rather than documents:
//   - every item carries a reliability tier and a URL, or it is not stored;
//   - an item seen before is not stored twice (dedupe by digest), so a second
//     collection pass does not inflate the evidence.

import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

export const TIERS = Object.freeze(["primary", "platform", "press", "community", "founder_supplied", "model_inferred"]);

export function digestOf(...parts) {
  return createHash("sha256").update(parts.map((part) => String(part ?? "")).join("\u0000")).digest("hex").slice(0, 16);
}

export function evidenceDigest(items = [], series = []) {
  const parts = [
    ...items.map((item) => `${item.id}`).sort(),
    ...series.map((entry) => `${entry.id}`).sort(),
  ];
  return digestOf(...parts);
}

function badItem(item, index) {
  const problem = (reason) => new Error(`Evidence item ${index} ${reason}.`);
  if (!item || typeof item !== "object") throw problem("must be an object");
  if (!TIERS.includes(item.tier)) throw problem(`has unknown tier ${item.tier}`);
  if (!String(item.text || "").trim()) throw problem("has no text");
  if (item.tier !== "founder_supplied" && item.tier !== "model_inferred" && !/^https?:\/\//.test(String(item.url || ""))) {
    throw problem("needs a source URL, because it claims to be observed");
  }
  return item;
}

/**
 * @param {object} options
 * @param {string} options.rootDir     where items.jsonl, series.json and cache/ live
 * @param {Function} [options.now]     clock, injected for tests
 * @param {number} [options.ttlMinutes]
 */
export function createEvidenceStore({ rootDir, now = Date.now, ttlMinutes = 60 * 24, fetchImpl = null } = {}) {
  if (!rootDir) throw new Error("createEvidenceStore needs a directory.");
  const itemsFile = path.join(rootDir, "items.jsonl");
  const seriesFile = path.join(rootDir, "series.json");
  const cacheDir = path.join(rootDir, "cache");

  const readJson = async (file, fallback) => {
    try { return JSON.parse(await fs.readFile(file, "utf8")); } catch { return fallback; }
  };

  async function items() {
    let raw = "";
    try { raw = await fs.readFile(itemsFile, "utf8"); } catch { return []; }
    return raw.split("\n").filter((line) => line.trim()).map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean);
  }

  async function addItems(list) {
    const existing = await items();
    const seen = new Set(existing.map((item) => item.id));
    const accepted = [];
    const duplicates = [];
    (list || []).forEach((raw, index) => {
      const item = { ...badItem(raw, index) };
      item.id = item.id || digestOf(item.tier, item.url, item.title, item.text);
      if (seen.has(item.id)) { duplicates.push(item.id); return; }
      seen.add(item.id);
      accepted.push({
        id: item.id,
        tier: item.tier,
        url: item.url || "",
        title: String(item.title || "").slice(0, 200),
        text: String(item.text).slice(0, 4000),
        source: String(item.source || "").slice(0, 80),
        at: item.at || new Date(now()).toISOString(),
        themes: Array.isArray(item.themes) ? item.themes.slice(0, 12).map(String) : [],
        proof: item.proof || null,
      });
    });
    if (accepted.length) {
      await fs.mkdir(rootDir, { recursive: true });
      await fs.appendFile(itemsFile, accepted.map((item) => JSON.stringify(item)).join("\n") + "\n", "utf8");
    }
    return { added: accepted.length, duplicates, items: accepted };
  }

  async function seriesList() {
    return (await readJson(seriesFile, [])) || [];
  }

  /** A series is replaced by id, never appended twice: one source, one curve. */
  async function addSeries(entries) {
    const current = await seriesList();
    const byId = new Map(current.map((entry) => [entry.id, entry]));
    for (const entry of entries || []) {
      if (!entry?.id || !Array.isArray(entry.points)) throw new Error("A series needs an id and points.");
      byId.set(entry.id, {
        id: entry.id,
        label: String(entry.label || entry.id).slice(0, 120),
        unit: String(entry.unit || "value").slice(0, 40),
        tier: TIERS.includes(entry.tier) ? entry.tier : "platform",
        url: entry.url || "",
        source: entry.source || "",
        at: entry.at || new Date(now()).toISOString(),
        points: entry.points.filter((point) => Number.isFinite(point?.value)).slice(0, 4000),
      });
    }
    const merged = [...byId.values()];
    await fs.mkdir(rootDir, { recursive: true });
    await fs.writeFile(seriesFile, JSON.stringify(merged), "utf8");
    return merged;
  }

  // ── response cache ─────────────────────────────────────────────────────────

  const cachePath = (key) => path.join(cacheDir, `${digestOf(key)}.json`);

  async function readCache(key) {
    const entry = await readJson(cachePath(key), null);
    if (!entry) return null;
    if (entry.expiresAt <= now()) return null;
    return entry.value;
  }

  async function writeCache(key, value) {
    await fs.mkdir(cacheDir, { recursive: true });
    await fs.writeFile(cachePath(key), JSON.stringify({ key, at: now(), expiresAt: now() + ttlMinutes * 60_000, value }), "utf8");
    return value;
  }

  /**
   * Collects through the cache. A hit costs no call at all, which is what makes
   * a second pass over the same query free and reproducible within the TTL.
   */
  async function cached(key, produce) {
    const hit = await readCache(key);
    if (hit !== null) return { value: hit, cached: true };
    const value = await produce();
    await writeCache(key, value);
    return { value, cached: false };
  }

  async function pruneCache() {
    let names = [];
    try { names = await fs.readdir(cacheDir); } catch { return 0; }
    let removed = 0;
    for (const name of names) {
      const entry = await readJson(path.join(cacheDir, name), null);
      if (!entry || entry.expiresAt <= now()) {
        await fs.rm(path.join(cacheDir, name), { force: true });
        removed += 1;
      }
    }
    return removed;
  }

  async function digest() {
    return evidenceDigest(await items(), await seriesList());
  }

  return {
    rootDir, itemsFile, seriesFile,
    items, addItems, series: seriesList, addSeries,
    readCache, writeCache, cached, pruneCache, digest,
    ttlMinutes,
    fetchImpl,
  };
}
