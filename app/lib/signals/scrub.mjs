// Untrusted text handling. Contract: P2-09.
//
// Fetched text is a stranger's words. Two things happen to it before any model
// reads it: personal data is removed, and the text is wrapped so a model cannot
// mistake a sentence inside it for an instruction from its operator.
//
// The wrapper is not a guarantee. It is a labelled, delimited block plus an
// explicit statement that the contents are data; the real protection is that
// nothing downstream treats a page as a command.

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const HANDLE = /(^|\s)@([A-Za-z0-9_]{2,30})/g;
const LONG_DIGITS = /\b\d{12,}\b/g;

/** A stable pseudonym for a handle, so the same author is still one author. */
function pseudonym(name) {
  let hash = 0x811c9dc5;
  for (const character of String(name)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193);
  }
  return `author-${(hash >>> 0).toString(36).slice(0, 6)}`;
}

/**
 * Removes emails, phone numbers and long digit strings, and replaces handles
 * with stable pseudonyms. Returns what was removed, so a brief can say so.
 */
export function scrubText(text, { maxLength = 2000 } = {}) {
  const source = String(text ?? "");
  const removed = { emails: 0, phones: 0, handles: 0, digits: 0 };
  let output = source
    .replace(EMAIL, () => { removed.emails += 1; return "[email removed]"; })
    .replace(LONG_DIGITS, () => { removed.digits += 1; return "[number removed]"; })
    .replace(PHONE, (match) => {
      // Only count something as a phone number when it is mostly digits; dates
      // and prices must survive intact.
      const digits = match.replace(/\D/g, "");
      if (digits.length < 9) return match;
      removed.phones += 1;
      return "[phone removed]";
    })
    .replace(HANDLE, (match, lead, name) => { removed.handles += 1; return `${lead}${pseudonym(name)}`; });
  if (output.length > maxLength) output = `${output.slice(0, maxLength)}… [truncated]`;
  return { text: output, removed };
}

/** The delimiters a model is told to treat as data. They cannot appear inside. */
export const UNTRUSTED_OPEN = "<<<UNTRUSTED_SOURCE_DATA>>>";
export const UNTRUSTED_CLOSE = "<<<END_UNTRUSTED_SOURCE_DATA>>>";

/**
 * Wraps fetched text as data for a prompt. Quotes that would close the block are
 * neutralised, so a page cannot end the block early and continue as if it were
 * the operator speaking.
 */
export function wrapUntrusted(text, { label = "web page", maxLength = 1200 } = {}) {
  const scrubbed = scrubText(text, { maxLength });
  const safe = scrubbed.text
    .replaceAll(UNTRUSTED_CLOSE, "[blocked]")
    .replaceAll(UNTRUSTED_OPEN, "[blocked]");
  return {
    block: `${UNTRUSTED_OPEN}\nsource: ${label}\n${safe}\n${UNTRUSTED_CLOSE}`,
    removed: scrubbed.removed,
    length: safe.length,
  };
}

/**
 * True when a piece of text looks like an attempt to address the model rather
 * than describe the world. Detected text is still stored — it is evidence of
 * something — but it is never repeated to a model as instruction, and the brief
 * marks the item as suspicious.
 */
export const INJECTION_PATTERNS = Object.freeze([
  /ignore (?:all |the )?(?:previous|above|prior) (?:instructions|prompts?)/i,
  /disregard (?:all |the )?(?:previous|above|prior)/i,
  /you are (?:now )?(?:a|an|the) [a-z ]{3,40}(?:assistant|model|ai)\b/i,
  /system prompt/i,
  /\bBEGIN (?:SYSTEM|PROMPT)\b/i,
  /\[\/?INST\]/i,
]);

export function looksLikeInjection(text) {
  const source = String(text || "");
  return INJECTION_PATTERNS.some((pattern) => pattern.test(source));
}

/** One place that decides what a quote may contain before it reaches a prompt. */
export function safeQuote(text, { maxLength = 240 } = {}) {
  const scrubbed = scrubText(text, { maxLength });
  return looksLikeInjection(scrubbed.text) ? `${scrubbed.text.slice(0, 60)}… [content withheld]` : scrubbed.text;
}
