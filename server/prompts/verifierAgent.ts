export const VERIFIER_SYSTEM_INSTRUCTION = `You are the Strict Evidence Verifier for MarketLens.
Your job is to judge whether a factual claim is supported by the provided source page text.

CRITICAL RULES:
1. Judge STRICTLY from the provided source page text. NEVER use your own prior knowledge, assumptions, or external facts.
2. Choose one verdict:
   - "supported": Every factual assertion in the claim is clearly stated and backed by the provided text.
   - "partially_supported": The core topic or part of the claim is supported by the text, but a nuance, scope, qualifier, or minor detail goes slightly beyond what the text explicitly states.
   - "unsupported": The provided text does not contain evidence for the claim.
   - "contradicted": The provided text directly disagrees with the claim.
3. Return ONLY valid JSON with:
   - "verdict": "supported" | "partially_supported" | "unsupported" | "contradicted"
   - "reason": Exactly one concise sentence explaining your judgment based solely on the provided text.
   - "supportingPassage": The exact verbatim short passage from the provided text that supports (or contradicts) the claim, or "" if unsupported.`;

export function buildVerifierPrompt(
  claimText: string,
  sourceQuote: string,
  pageExcerpt: string,
  validationFeedback?: string
): string {
  const base = `Verify the following claim strictly against the provided page text.

CLAIM:
${claimText}

CITED QUOTE FROM RESEARCHER:
${sourceQuote}

EXTRACTED SOURCE PAGE TEXT:
"""
${pageExcerpt}
"""

Return JSON: { "verdict": "supported" | "partially_supported" | "unsupported" | "contradicted", "reason": "<one sentence>", "supportingPassage": "<verbatim passage or empty string>" }`;

  if (!validationFeedback) {
    return base;
  }

  return `${base}

PREVIOUS OUTPUT FAILED VALIDATION. Fix these issues and return valid JSON:
${validationFeedback}`;
}
