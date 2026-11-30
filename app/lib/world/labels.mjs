export const SEGMENT_LABELS = Object.freeze({
  seg_early: "People who try new ideas early",
  seg_mainstream: "Everyday customers",
  seg_skeptic: "People who stick with what they know",
  seg_price: "People on a tight budget",
  seg_power_user: "Pet owners looking for new options",
  seg_partner: "Audit partners",
  seg_junior: "Junior accounting staff",
  seg_outsource: "Bookkeeping firms",
  seg_hair_on_fire_power_user: "People who need it most",
  seg_pragmatic_urban_mainstream: "Everyday customers",
  seg_skeptical_incumbent_loyalist: "People who stick with what they know",
  seg_price_sensitive_free_rider: "People who need a free option",
  seg_b2b_supply_side_partner: "Business partners",
});

export function segmentLabel(id, name) {
  return SEGMENT_LABELS[id] || name || String(id || "segment").replace(/^seg_/, "").replaceAll("_", " ");
}
