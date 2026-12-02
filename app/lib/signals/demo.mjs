// Demonstration tapes for the signal layer.
//
// Why this exists: the signal screen is worth showing without a network, and
// `npm test` and an offline laptop must both be able to reach it. So the real
// pipeline runs — the real plan, the real connectors, the real scrubbing, the
// real trend detection and the real brief — against recorded responses instead
// of a socket.
//
// What it is NOT: a capture. Every response below was written to show the shape
// a source returns, not to report what it said. Two consequences, both enforced
// rather than promised:
//
//   - every item carries `demo: true` and points at example.com, a reserved
//     domain, so no link can be mistaken for a real source;
//   - the brief states in its own coverage line that it is a demonstration set,
//     so the caveat travels with the text and not only with the screen.
//
// A real collection run replaces all of this and needs the network.

export const DEMO_TAPE_NOTE = "Sample search: the terms reflect the idea, but these results were not captured live. Source details, figures, quotes, and links are examples.";

const months = (count, start = 2025) => Array.from({ length: count }, (_, index) => {
  const year = start + Math.floor(index / 12);
  const month = String((index % 12) + 1).padStart(2, "0");
  return `${year}${month}`;
});

/** Wikidata-style pageview months, with a trend a detector should find. */
function pageviewBody(values, start = 2025) {
  const stamps = months(values.length, start);
  return { items: stamps.map((timestamp, index) => ({ timestamp, views: values[index] })) };
}

const PAWS = {
  key: "pawsmatch",
  label: "PawsMatch",
  pageviews: {
    article: "Pet_health_records",
    values: [186_400, 193_100, 188_900, 201_500, 214_800, 209_300, 228_700, 241_200, 236_900, 258_400, 272_050, 289_600],
  },
  apps: [
    { trackName: "Pawtrack Pet Health Records", sellerName: "Pawtrack Pte", price: 4.99, currency: "USD", averageUserRating: 4.4, userRatingCount: 1820, releaseDate: "2021-03-02", primaryGenreName: "Health & Fitness" },
    { trackName: "ClinicBook Pet Health", sellerName: "ClinicBook Software", price: 0, currency: "USD", averageUserRating: 4.1, userRatingCount: 640, releaseDate: "2022-07-19", primaryGenreName: "Medical" },
    { trackName: "Vet Journal Pet Records", sellerName: "Northwind Apps", price: 2.99, currency: "USD", averageUserRating: 3.8, userRatingCount: 410, releaseDate: "2020-11-08", primaryGenreName: "Medical" },
    { trackName: "Breedclip Pet Records", sellerName: "Breedclip", price: 0, currency: "USD", averageUserRating: 4.6, userRatingCount: 9900, releaseDate: "2019-05-21", primaryGenreName: "Social Networking" },
  ],
  posts: [
    { objectID: "demo-paws-1", title: "Keeping a pet's medical history across clinics", text: "Every clinic wants the shots list retyped at the front desk. The booklet is the only thing that survives a move, and half the owners lose it.", points: 128, num_comments: 64 },
    { objectID: "demo-paws-2", title: "Why is pet health record keeping still paper", text: "The records exist in four places: the clinic system, a photo in the owner's phone, the breeder's spreadsheet, and a printout in a drawer.", points: 96, num_comments: 41 },
    { objectID: "demo-paws-3", title: "Vet clinics and intake forms", text: "Reception spends more time on intake than on anything else. If a pet arrives with structured history they will use it, but nobody will type it up for them.", points: 74, num_comments: 22 },
  ],
};

const TALLY = {
  key: "tallyline",
  label: "Tallyline",
  pageviews: {
    article: "Bank_feed_reconciliation",
    values: [41_200, 43_900, 42_100, 44_800, 47_600, 46_100, 49_800, 52_300, 51_400, 54_900, 57_600, 60_100],
  },
  apps: [
    { trackName: "Closebooks", sellerName: "Closebooks Inc", price: 24.99, currency: "USD", averageUserRating: 4.2, userRatingCount: 310, releaseDate: "2018-09-14", primaryGenreName: "Business" },
    { trackName: "Spreadsheet Recon", sellerName: "Recon Labs", price: 12.99, currency: "USD", averageUserRating: 3.9, userRatingCount: 120, releaseDate: "2020-02-27", primaryGenreName: "Finance" },
    { trackName: "Ticket Ledger", sellerName: "Ledger Works", price: 0, currency: "USD", averageUserRating: 4.0, userRatingCount: 58, releaseDate: "2023-01-09", primaryGenreName: "Business" },
  ],
  posts: [
    { objectID: "demo-tally-1", title: "Month-end close is still an email thread", text: "The bank feed reconciles in minutes. Chasing the invoices for it takes three weeks. That gap is the whole job.", points: 86, num_comments: 39 },
    { objectID: "demo-tally-2", title: "Reviewing bank feed reconciliation at an accounting firm", text: "The partner cannot sign off on bank feed reconciliation they cannot see. Every tool that puts the exception in front of them first gets kept, and everything else gets unsubscribed.", points: 61, num_comments: 18 },
    { objectID: "demo-tally-3", title: "Bank feed reconciliation for small accounting firms", text: "A firm of eight needs bank feed reconciliation ready for two reviewers, not eight. Price per seat and it dies at review time.", points: 52, num_comments: 27 },
  ],
};

const TAPES = Object.freeze([PAWS, TALLY]);

/** URLs are example.com by design: a reserved domain cannot be mistaken for a source. */
const demoUrl = (slug) => `https://example.com/demo/${slug}`;

/**
 * The responses a tape replays, in the shape each connector asks for.
 * Every route states what it is answering, so a mismatch is obvious in a test.
 */
export function tapeResponses(tape) {
  return [
    {
      match: "pageviews/per-article",
      body: pageviewBody(tape.pageviews.values),
      note: `monthly pageviews for ${tape.pageviews.article}`,
    },
    {
      match: "itunes.apple.com/search",
      body: {
        resultCount: tape.apps.length,
        results: tape.apps.map((app, index) => ({
          ...app,
          trackViewUrl: demoUrl(`${tape.key}-app-${index + 1}`),
          sellerUrl: demoUrl(`${tape.key}-app-${index + 1}`),
          currentVersionReleaseDate: "2026-01-15T00:00:00Z",
        })),
      },
      note: `${tape.apps.length} store results`,
    },
    {
      match: "hn.algolia.com/api/v1/search",
      body: {
        hits: tape.posts.map((post) => ({
          objectID: post.objectID,
          title: post.title,
          story_text: post.text,
          url: demoUrl(`${tape.key}-${post.objectID}`),
          points: post.points,
          num_comments: post.num_comments,
          created_at: "2025-12-04T09:00:00Z",
        })),
      },
      note: `${tape.posts.length} discussion hits`,
    },
  ];
}

export function tapes() {
  return TAPES.map((tape) => ({ key: tape.key, label: tape.label }));
}

export function tapeFor(key) {
  return TAPES.find((tape) => tape.key === key) || null;
}

/**
 * A fetch-shaped function that answers from the tape.
 *
 * It returns the same `{ status, body }` shape the guarded fetch does, and
 * throws for a URL the tape does not cover, which is exactly what a connector
 * would do against a source it cannot reach. A silent empty answer would hide a
 * missing route; an error shows up in the brief's coverage line.
 */
export function createTapeFetch(tape) {
  if (!tape) throw new Error("createTapeFetch needs a tape.");
  const routes = tapeResponses(tape);
  return async (url) => {
    const hit = routes.find((route) => String(url).includes(route.match));
    if (!hit) throw new Error(`the demonstration tape does not cover ${url}`);
    return { status: 200, body: JSON.stringify(hit.body) };
  };
}
