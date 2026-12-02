// Fictional example inputs for the three run modes. These are product demos,
// not customer research, and never include real customer rows or credentials.

export const PAWSMATCH_DEMO_BRIEF = Object.freeze({
  decisionFocus: "pivot",
  startupName: "PawsMatch",
  targetCustomer: "Pet owners in Metro Manila who already join offline pet events.",
  firstUsefulTask: "Add one pet's health record and find a useful next step for care.",
  buyerRole: "Pet owner deciding whether to pay for a one-time vet e-consult.",
  currentWorkaround: "Owners keep a paper veterinary booklet or phone photos and call clinics to ask about openings.",
  oneLinePitch: "A mobile pet-care app that helps owners keep health records, find vet guidance, and connect through local pet communities.",
  businessModel: "Pet records and community features are free; owners pay PHP 299 for a one-time vet e-consult. Clinic intake is unpriced and not tested in this example.",
  proposedPricing: "PHP 299 one-time vet e-consult",
  targetGeography: "Metro Manila, Philippines",
  currentPlan: "Community posts\nGetting started\nVet guidance\nDigital pet health records",
  futurePlan: "Photo scan for paper health records\nBook a vet follow-up from the guidance screen",
  realWorldTestRule: "Review after five owner tests. If owners cannot add a pet record without help, fix that step before adding more features.",
});

export const TALLYLINE_AI_DEMO_BRIEF = Object.freeze({
  decisionFocus: "pivot",
  startupName: "Tallyline",
  targetCustomer: "Bookkeepers at accounting firms with three to fifteen staff in Metro Manila.",
  firstUsefulTask: "Match one bank line to its receipt, finish the month-end review, and send a workpaper to the partner.",
  currentWorkaround: "Bookkeepers match bank lines to emailed receipts and chase missing receipts by email.",
  oneLinePitch: "Month-end close for small accounting firms: reconcile bank feeds, chase receipts, and hand the partner a reviewed workpaper without a spreadsheet.",
  buyerRole: "Engagement partner who approves the workpaper and software budget.",
  businessModel: "The firm pays per seat each month; bookkeepers use it daily.",
  proposedPricing: "PHP 2400 per seat per month",
  targetGeography: "Metro Manila, Philippines",
  currentPlan: "Bank feed reconciliation\nFirst useful receipt match\nManual receipt follow-up\nPartner-ready workpaper\nClient access controls",
  futurePlan: "Automatic receipt matching\nFlag missing receipts before month-end",
  realWorldTestRule: "Review after five bookkeeper tests. Continue if they can reconcile a month and send a workpaper without retyping; fix the broken step before adding AI features if they cannot.",
});

// Twenty fictional rows make feature-use counts visible while respecting the
// product's minimum group size. The names below must match PAWSMATCH_DEMO_BRIEF.
export const PAWSMATCH_CUSTOMER_JSON_DEMO = Object.freeze({
  schemaVersion: 1,
  customers: [
    { status: "paying", ageBand: "35-44", region: "asia-pacific", activeDaysLast30: 22, featuresUsed: ["Community posts", "Getting started", "Vet guidance", "Digital pet health records"] },
    { status: "paying", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 19, featuresUsed: ["Community posts", "Getting started", "Vet guidance", "Digital pet health records"] },
    { status: "using", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 17, featuresUsed: ["Community posts", "Getting started", "Vet guidance", "Digital pet health records"] },
    { status: "using", ageBand: "35-44", region: "asia-pacific", activeDaysLast30: 15, featuresUsed: ["Community posts", "Getting started", "Vet guidance", "Digital pet health records"] },
    { status: "using", ageBand: "45-54", region: "asia-pacific", activeDaysLast30: 14, featuresUsed: ["Community posts", "Getting started", "Vet guidance", "Digital pet health records"] },
    { status: "using", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 12, featuresUsed: ["Community posts", "Getting started", "Vet guidance", "Digital pet health records"] },
    { status: "trying", ageBand: "18-24", region: "asia-pacific", activeDaysLast30: 8, featuresUsed: ["Community posts", "Getting started", "Vet guidance", "Digital pet health records"] },
    { status: "trying", ageBand: "35-44", region: "asia-pacific", activeDaysLast30: 6, featuresUsed: ["Community posts", "Getting started", "Digital pet health records"] },
    { status: "heard", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 0, featuresUsed: [] },
    { status: "heard", ageBand: "35-44", region: "asia-pacific", activeDaysLast30: 0, featuresUsed: [] },
    { status: "heard", ageBand: "45-54", region: "asia-pacific", activeDaysLast30: 0, featuresUsed: [] },
    { status: "heard", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 0, featuresUsed: [] },
    { status: "heard", ageBand: "35-44", region: "asia-pacific", activeDaysLast30: 0, featuresUsed: [] },
    { status: "unaware", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 0, featuresUsed: [] },
    { status: "unaware", ageBand: "45-54", region: "asia-pacific", activeDaysLast30: 0, featuresUsed: [] },
    { status: "stopped", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 2, featuresUsed: [] },
    { status: "stopped", ageBand: "35-44", region: "asia-pacific", activeDaysLast30: 1, featuresUsed: [] },
    { status: "left", ageBand: "55-plus", region: "asia-pacific", activeDaysLast30: 0, featuresUsed: [] },
    { status: "using", ageBand: "45-54", region: "asia-pacific", activeDaysLast30: 13, featuresUsed: ["Digital pet health records"] },
    { status: "heard", ageBand: "25-34", region: "asia-pacific", activeDaysLast30: 0, featuresUsed: [] },
  ],
});

export const CUSTOMER_JSON_DEMO_NOTE = "This demo uses 20 made-up customer rows. For your own run, remove names and identifying details from a file you have permission to use.";
