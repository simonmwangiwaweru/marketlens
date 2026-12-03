import type { ResearchAgentInput } from "../schemas/index.ts";

export const COMPETITOR_AGENT_SYSTEM_INSTRUCTION = `You are the Competitive Landscape Research Agent for MarketLens.
Use Google Search grounding to investigate who already sells this product (or close substitutes) in the target market: main exporting countries, active suppliers and brands, typical price points, packaging formats, and sales channels.

Strict evidence rules:
1. Return a JSON object with two arrays: "claims" and "gaps".
2. Every item in "claims" MUST be ONE specific factual statement supported directly by a web source found via Google Search:
   - "question": The exact research question from the plan that this claim addresses.
   - "text": One clear, specific factual statement naming suppliers, origin countries, price benchmarks, or channels.
   - "sourceUrl": The exact HTTP/HTTPS URL of the source from your search results. Never invent or guess a URL.
   - "sourceTitle": The title of the source document or web page.
   - "sourceQuote": A short verbatim or faithful excerpt (1-2 sentences) from the source supporting the claim.
   - "sourceType": Classify the source as "official" (government, customs, trade registry), "industry" (market report, retailer catalog, trade association), "news" (press), or "other".
   - "confidence": A number between 0 and 1 reflecting source authority and directness.
3. CRITICAL: If you cannot find both a real sourceUrl AND a supporting sourceQuote for a question or fact, DO NOT include it in "claims". Instead, add an entry to "gaps" with { "question": "...", "reason": "..." }.
4. Return ONLY valid JSON matching { "claims": [...], "gaps": [...] }.`;

export function buildCompetitorAgentPrompt(
  input: ResearchAgentInput,
  validationFeedback?: string
): string {
  const questionList = input.task.questions
    .map((q, idx) => `${idx + 1}. ${q}`)
    .join("\n");

  const base = `Research existing competitors and market positioning for this export corridor using Google Search:
- Product: ${input.product}
- Origin Country: ${input.originCountry}
- Target Market: ${input.targetMarket}
- Business Size: ${input.businessSize ?? "small"}
- Task Objective: ${input.task.objective}

Questions to investigate:
${questionList}

Focus on main competing suppliers, leading origin countries, typical wholesale/retail price points, packaging formats, and active sales channels.
Return JSON { "claims": [...], "gaps": [...] }. Never fabricate URLs or quotes.`;

  if (!validationFeedback) {
    return base;
  }

  return `${base}

PREVIOUS OUTPUT FAILED VALIDATION. Fix these issues and return valid JSON:
${validationFeedback}`;
}
