const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const arr = (items, maxItems = 100) => ({ type: "array", items, maxItems });
const str = { type: "string" };
const num = { type: "number" };

export const EVIDENCE_FIELDS = ["pain", "alternative", "switchingCost", "objection", "pricePaid", "customerWords"];

export const EXTRACTION_SCHEMA = obj({
  findings: arr(obj({
    evidenceId: str,
    kind: { type: "string", enum: EVIDENCE_FIELDS },
    value: str,
    quote: str,
  }), 80),
});

export const PERSONA_SCHEMA = obj({
  personas: arr(obj({
    id: str,
    label: str,
    currentWorkaround: str,
    monthlyBudget: { anyOf: [num, { type: "null" }] },
    switchingCost: { type: "integer", minimum: 1, maximum: 5 },
    setupEffort: { type: "integer", minimum: 1, maximum: 5 },
    skepticism: { type: "integer", minimum: 1, maximum: 5 },
    problemSeverity: { type: "integer", minimum: 1, maximum: 5 },
    evidenceIds: arr(str, 12),
  }), 50),
});

export const REACTION_SCHEMA = obj({
  reactions: arr(obj({
    personaId: str,
    comprehension: str,
    comprehensionScore: { type: "integer", minimum: 1, maximum: 5 },
    initialWouldTry: { type: "string", enum: ["yes", "maybe", "no"] },
    wouldTry: { type: "string", enum: ["yes", "maybe", "no"] },
    socialPeerIds: arr(str, 5),
    tryPurchaseProbability: { type: "integer", minimum: 0, maximum: 100 },
    wouldPay: { type: "boolean" },
    payPurchaseProbability: { type: "integer", minimum: 0, maximum: 100 },
    objection: str,
    objectionEvidenceIds: arr(str, 5),
    priceTooCheap: { anyOf: [num, { type: "null" }] },
    priceBargain: { anyOf: [num, { type: "null" }] },
    priceExpensive: { anyOf: [num, { type: "null" }] },
    priceTooExpensive: { anyOf: [num, { type: "null" }] },
    maxDiffChoices: arr(obj({
      taskIndex: { type: "integer", minimum: 0 },
      mostValuable: str,
      leastValuable: str,
    }), 10),
    switchTrigger: str,
  }), 50),
});

export const CLUSTER_SCHEMA = obj({
  clusters: arr(obj({
    label: str,
    findingIds: arr(str, 100),
  }), 6),
});

export const REPORT_WORDING_SCHEMA = obj({
  reasonSentence: str,
  whatWouldChange: str,
});
