// Domains that are not fetched or retained by automated discovery without
// source-specific permission. Search providers also receive this exclusion list.
export const RESTRICTED_AUTOMATED_SOURCE_DOMAINS = Object.freeze([
  "google.com",
  "play.google.com",
  "youtube.com",
  "reddit.com",
  "g2.com",
  "capterra.com",
  "getapp.com",
  "softwareadvice.com",
]);

export function isPolicyRestrictedSourceUrl(value) {
  try {
    const hostname = new URL(String(value || "")).hostname.toLowerCase().replace(/^www\./, "");
    return RESTRICTED_AUTOMATED_SOURCE_DOMAINS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
  } catch { return false; }
}
