export const INTAKE_QUESTIONS = Object.freeze([
  { key: "startupName", label: "Idea name", question: "What should I call this idea?", hint: "A working name is fine." },
  { key: "oneLinePitch", label: "The idea", question: "What are you building? Describe the offer in one or two sentences.", hint: "Say what it does, in plain language." },
  { key: "targetCustomer", label: "Audience", question: "Who is it for? Be as specific as you can.", hint: "For example: independent clinics in Manila, or parents of toddlers." },
  { key: "currentWorkaround", label: "Current alternative", question: "How do they solve this today?", hint: "Include an app, service, spreadsheet, manual task, or doing nothing.", optional: true },
  { key: "buyerRole", label: "Who pays?", question: "If the person using it is not the buyer, who approves or pays?", hint: "This depends on the audience you described. Leave it blank if the user pays.", optional: true, adaptive: true },
  { key: "proposedPricing", label: "Price", question: "What will you charge, and how often?", hint: "Include a currency and billing period if known.", optional: true },
  { key: "currentPlan", label: "First version", question: "What can a customer do first, and which features make that possible?", hint: "The task and at least one current feature are needed for a simulation.", features: true },
  { key: "decisionQuestion", label: "Decision", question: "What decision are you trying to make, and what real test result would change your mind?", hint: "Keep the pass rule measurable if you can.", decision: true },
]);

const BUSINESS_BUYER_CUES = /\b(?:business(?:es)?|clinics?|teams?|companies|offices?|marketplaces?|sellers?|creators?|schools?|restaurants?|firms?|agencies|employers?|enterprises?|practices?|branches?|b2b)\b/i;

export function intakeQuestionsForBrief(brief = {}) {
  const context = `${brief.oneLinePitch || ""} ${brief.targetCustomer || ""} ${brief.businessModel || ""}`;
  const buyerMayDiffer = BUSINESS_BUYER_CUES.test(context);
  return INTAKE_QUESTIONS.filter((question) => !question.adaptive || buyerMayDiffer);
}
