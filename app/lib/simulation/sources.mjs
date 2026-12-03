const SOURCED_DOMAINS = ["play.google.com", "reddit.com", "g2.com", "capterra.com"];

export function planEvidenceSearches(query, requestedLimit = 5) {
  const limit = Math.max(0, Math.min(5, Math.trunc(Number(requestedLimit) || 0)));
  if (!limit) return [];
  const base = String(query || "").trim().slice(0, 450);
  if (limit <= 2) return [{ kind: "general", query: base, limit }];
  const generalLimit = Math.ceil(limit * 0.6);
  const platformLimit = limit - generalLimit;
  const siteQuery = SOURCED_DOMAINS.map((domain) => `site:${domain}`).join(" OR ");
  return [
    { kind: "general", query: base, limit: generalLimit },
    { kind: "platforms", query: `${base} (${siteQuery})`, limit: platformLimit },
  ];
}

export function estimatedFirecrawlCredits(searches = []) {
  return searches.reduce((total, search) => {
    const limit = Math.max(0, Math.min(5, Math.trunc(Number(search?.limit) || 0)));
    return total + (limit ? 2 * Math.ceil(limit / 10) + limit : 0);
  }, 0);
}
