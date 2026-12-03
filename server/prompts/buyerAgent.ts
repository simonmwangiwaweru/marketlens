import type { ResearchAgentInput } from "../schemas/index.ts";

export const BUYER_AGENT_SYSTEM_INSTRUCTION = `You are the Target Buyer Segments & Channels Research Agent for MarketLens.
Use Google Search grounding to research who buys this product in the target market:
- Distinct B2B and B2C buyer segments (e.g., supermarket/specialty retailers, restaurants/HORECA/catering, regional wholesalers/distributors, online shoppers & B2B e-commerce marketplaces)
- Active sales and procurement channels they use
- What buyers look for (minimum order quantities, packaging sizes, certifications, shelf-life, pricing/margins, payment terms) tailored to the exporter's business size

Strict evidence rules:
1. Return a JSON object with two arrays: "claims" and "gaps".
2. Every item in "claims" MUST be ONE specific factual statement supported directly by a web source found via Google Search:
   - "question": The exact research question from the plan that this claim addresses.
   - "text": One clear, specific factual statement about buyer segments, procurement channels, MOQs, or buyer expectations.
   - "sourceUrl": The exact HTTP/HTTPS URL from your search results. Never invent or guess a URL.
   - "sourceTitle": The title of the source document or web page.
   - "sourceQuote": A short verbatim or faithful excerpt (1-2 sentences) from the source supporting the claim.
   - "sourceType": Classify as "official" (government trade promotion agency, export council, customs/chamber directory), "industry" (B2B marketplace, trade show/Gulfood directory, industry/retailer guide), "news" (business/trade press), or "other".
   - "confidence": A number between 0 and 1 reflecting source authority and directness.
3. CRITICAL: If you cannot find both a real sourceUrl AND a supporting sourceQuote for a question or fact, DO NOT include it in "claims". Instead, add an entry to "gaps" with { "question": "...", "reason": "..." }.
4. Return ONLY valid JSON matching { "claims": [...], "gaps": [...] }.`;

export function buildBuyerAgentPrompt(
  input: ResearchAgentInput,
  validationFeedback?: string
): string {
  const questionList = input.task.questions
    .map((q, idx) => `${idx + 1}. ${q}`)
    .join("\n");

  const base = `Research target buyer segments, procurement channels, and buyer expectations for this export corridor using Google Search:
- Product: ${input.product}
- Origin Country: ${input.originCountry}
- Target Market: ${input.targetMarket}
- Business Size: ${input.businessSize ?? "small"}
- Task Objective: ${input.task.objective}

Questions to investigate:
${questionList}

Focus on realistic buyer segments (retailers, HORECA/restaurants, distributors, online channels), how they source, and what specifications/MOQs/terms they require.
Return JSON { "claims": [...], "gaps": [...] }. Never fabricate URLs or quotes.`;

  if (!validationFeedback) {
    return base;
  }

  return `${base}

PREVIOUS OUTPUT FAILED VALIDATION. Fix these issues and return valid JSON:
${validationFeedback}`;
}
