/**
 * Guardrail: the bot never asks for sensitive data, and if a visitor volunteers
 * an SSN or card number we redact it before it is stored or sent to the LLM.
 */

const SSN = /\b(?!000|666|9\d\d)\d{3}[- ]?(?!00)\d{2}[- ]?(?!0000)\d{4}\b/g;
const CARD_CANDIDATE = /\b(?:\d[ -]?){13,19}\b/g;

/** Luhn checksum — keeps us from flagging ordinary long numbers. */
function luhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = parseInt(digits[i], 10);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

export interface RedactResult {
  text: string;
  found: boolean;
}

export function redactSensitive(input: string): RedactResult {
  let found = false;
  let text = input.replace(CARD_CANDIDATE, (m) => {
    const digits = m.replace(/\D/g, '');
    if (digits.length >= 13 && luhn(digits)) {
      found = true;
      return '[card number removed]';
    }
    return m;
  });
  // An SSN has exactly 9 digits; a 10-digit phone number must not trip this.
  text = text.replace(SSN, (m) => {
    if (m.replace(/\D/g, '').length !== 9) return m;
    if (!/[- ]/.test(m) && !/\b(ssn|social)\b/i.test(input)) return m; // bare 9 digits only when SSN is mentioned
    found = true;
    return '[SSN removed]';
  });
  if (/\b(ssn|social security)\b.{0,20}\d/i.test(input) && !found) {
    found = true;
    text = text.replace(/\d/g, '•');
  }
  return { text, found };
}
