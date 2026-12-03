import { PHILIPPINES_MARKET } from "./markets/philippines.mjs";

const PH_CITIES = PHILIPPINES_MARKET.cities;
export const METRO_MANILA_CITIES = PHILIPPINES_MARKET.metroManilaCities;

const ROLE_EXAMPLES = [
  {
    key: "accounting",
    matches: /\b(accountants?|accounting|bookkeepers?|bookkeeping|auditors?|audit|tax preparers?)\b/i,
    occupations: ["Bookkeeper", "Staff accountant", "Tax preparer", "Audit associate"],
  },
  {
    key: "pet owners",
    matches: /\b(pet owner|pet owners|dog owner|dog owners|cat owner|cat owners|pet parent|pet parents)\b/i,
    occupations: ["Dog owner", "Cat owner", "Owner of multiple pets", "First-time pet owner"],
  },
  {
    key: "freelance creatives",
    matches: /\b(freelanc|photograph|designer|illustrator|creative)\w*\b/i,
    occupations: ["Freelance photographer", "Independent designer", "Freelance creative"],
  },
  {
    key: "students",
    matches: /\b(student|students|university|college)\b/i,
    occupations: ["University student", "College student", "Graduate student"],
  },
  {
    key: "parents and caregivers",
    matches: /\b(parent|parents|caregiver|caregivers)\b/i,
    occupations: ["Parent", "Caregiver", "Parent balancing work and family"],
  },
  {
    key: "healthcare workers",
    matches: /\b(nurse|nurses|doctor|doctors|physician|healthcare worker|clinician)\w*\b/i,
    occupations: ["Nurse", "Physician", "Clinic administrator", "Care coordinator"],
  },
  {
    key: "educators",
    matches: /\b(teacher|teachers|educator|educators|school administrator)\w*\b/i,
    occupations: ["Teacher", "School administrator", "Education assistant"],
  },
  {
    key: "small business owners",
    matches: /\b(small business|business owner|shop owner|merchant|retailer|sme)\w*\b/i,
    occupations: ["Small business owner", "Independent shop owner", "Local service business owner"],
  },
  {
    key: "founders",
    matches: /\b(founder|founders|entrepreneur|entrepreneurs|startup team)\w*\b/i,
    occupations: ["Startup founder", "Early-stage founder", "Small team operator"],
  },
  {
    key: "transport workers",
    matches: /\b(driver|drivers|commuter|commuters|courier|couriers|delivery worker)\w*\b/i,
    occupations: ["Driver", "Daily commuter", "Delivery worker"],
  },
];

const clean = (value, limit) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, limit) : "";

function locationsFor(value) {
  if (!value) return { cities: [], marketId: "global-synthetic", mode: "not specified" };
  const cityMatch = PH_CITIES.find((city) => value.toLowerCase().includes(city.split(",")[0].toLowerCase()));
  const philippines = /\b(philippines|metro\s+manila|ncr|national capital region)\b/i.test(value)
    || /^manila(?:\b|,)/i.test(value)
    || Boolean(cityMatch);
  if (!philippines) return { cities: [value], marketId: "global-synthetic", mode: "founder-entered area" };
  if (/\b(metro\s+manila|ncr|national capital region)\b/i.test(value) || /^manila(?:\b|,)/i.test(value)) {
    return { cities: [...METRO_MANILA_CITIES], marketId: "philippines", mode: "illustrative city mix" };
  }
  if (cityMatch) return { cities: [cityMatch], marketId: "philippines", mode: "founder-entered area" };
  if (/\b(philippines|nationwide|countrywide|across the philippines)\b/i.test(value)) {
    return { cities: [...PH_CITIES], marketId: "philippines", mode: "illustrative city mix" };
  }
  return { cities: [value], marketId: "philippines", mode: "founder-entered area" };
}

/**
 * Choose profile labels from the founder's brief. These choices only tailor
 * profile labels: they do not make the population representative or localize
 * the simulation's behavioral rules.
 */
export function samplingProfileForBrief(brief = {}) {
  const geographyLabel = clean(brief.targetGeography, 120);
  const audienceLabel = clean(brief.targetCustomer, 200);
  const geography = { label: geographyLabel, ...locationsFor(geographyLabel) };
  const match = ROLE_EXAMPLES.find((entry) => entry.matches.test(audienceLabel));
  const occupations = match ? [...match.occupations] : [audienceLabel || "Customer type not specified"];
  const audience = {
    label: audienceLabel,
    mode: match ? "matched role examples" : "founder audience label",
    category: match?.key || null,
  };
  const disclosure = geographyLabel
    ? "These example profiles use the customer type and place you entered. Their mix and behavior are assumptions; they are not a sample of local customers."
    : "These example profiles use the customer type you entered. You did not give a location, so they are not assigned to a local market. Their mix and behavior are assumptions.";
  return {
    cities: geography.cities,
    marketId: geography.marketId,
    occupations,
    geography,
    audience,
    disclosure,
  };
}
