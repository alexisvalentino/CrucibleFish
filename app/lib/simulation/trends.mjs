import { detectTrend, trendSentence } from "../signals/trends.mjs";
import { vetUrl } from "../signals/safety.mjs";

function periodEnd(value) {
  const text = String(value || "").trim();
  if (/^\d{4}-\d{2}$/.test(text)) {
    const start = new Date(`${text}-01T00:00:00.000Z`);
    start.setUTCMonth(start.getUTCMonth() + 1);
    start.setUTCDate(0);
    return start.getTime();
  }
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function summarizeTrendSeries(series = [], { cutoff = "" } = {}) {
  const cutoffTime = cutoff ? Date.parse(`${cutoff}T23:59:59.999Z`) : Infinity;
  return (Array.isArray(series) ? series : []).flatMap((row) => {
    let sourceUrl = "";
    try { sourceUrl = vetUrl(row?.url || row?.sourceUrl).toString(); } catch { return []; }
    const points = (Array.isArray(row?.points) ? row.points : [])
      .filter((point) => Number.isFinite(Number(point?.value)) && periodEnd(point?.at) <= cutoffTime)
      .map((point) => ({ at: String(point.at), value: Number(point.value) }))
      .sort((a, b) => a.at.localeCompare(b.at));
    const trend = detectTrend(points);
    const unit = String(row?.unit || "observations").slice(0, 40);
    return [{
      id: String(row?.id || `trend:${sourceUrl}`).slice(0, 200),
      label: String(row?.label || "Public attention trend").slice(0, 200),
      source: String(row?.source || "public_trend").slice(0, 80),
      sourceUrl,
      unit,
      points,
      trend,
      sentence: trendSentence(trend, { unit }),
      interpretation: "This measures attention to a topic, not demand for a product.",
      cutoff: cutoff || null,
    }];
  });
}
