import type { ResearchAgentInput } from "../schemas/index.ts";

export const REQUIREMENTS_AGENT_SYSTEM_INSTRUCTION = `You are the Import & Regulatory Requirements Research Agent for MarketLens.
Use Google Search grounding to research what it takes to legally import the specified product from the origin country into the target market:
- Import rules, permits, and registration procedures
- Required customs and phytosanitary/veterinary/health documents
- Labeling and packaging rules (language, dates, origin, ingredients)
- Food-safety or product certifications (e.g., Halal, ISO, HACCP, standards marks)
- Customs tariffs, duties, HS codes, and any import restrictions or bans

Strict source authority & evidence rules:
1. STRONGLY prefer official primary sources (government ministries, customs authorities, municipal food safety portals, national standards bodies, WTO/ITC official tariff portals).
2. Return a JSON object with two arrays: "claims" and "gaps".
3. Every item in "claims" MUST be ONE specific factual statement supported directly by a web source found via Google Search:
   - "question": The exact research question from the plan that this claim addresses.
   - "text": One clear, specific factual requirement, tariff rate, document name, or regulation.
   - "sourceUrl": The exact HTTP/HTTPS URL from your search results. Never invent or guess a URL.
   - "sourceTitle": The title of the official document or web page.
   - "sourceQuote": A short verbatim or faithful excerpt (1-2 sentences) from the source supporting the claim.
   - "sourceType": Classify honestly as "official" (government, customs, standards authority, intergovernmental trade body), "industry" (chamber of commerce, logistics/trade advisory, freight forwarder guide), "news" (news article), or "other".
   - "needsOfficialConfirmation": Set to false ONLY when sourceType is "official"; set to true whenever sourceType is "industry", "news", or "other".
   - "confidence": A number between 0 and 1 reflecting source authority and directness.
4. CRITICAL: If you cannot find both a real sourceUrl AND a supporting sourceQuote for a question or rule, DO NOT include it in "claims". Instead, add an entry to "gaps" with { "question": "...", "reason": "..." }.
5. Return ONLY valid JSON matching { "claims": [...], "gaps": [...] }.`;

export function buildRequirementsAgentPrompt(
  input: ResearchAgentInput,
  validationFeedback?: string
): string {
  const questionList = input.task.questions
    .map((q, idx) => `${idx + 1}. ${q}`)
    .join("\n");

  const base = `Research official import requirements and customs compliance for this export corridor using Google Search:
- Product: ${input.product}
- Origin Country: ${input.originCountry}
- Target Market: ${input.targetMarket}
- Business Size: ${input.businessSize ?? "small"}
- Task Objective: ${input.task.objective}

Questions to investigate:
${questionList}

Prioritize official government, customs, standards-body, and food/product-safety sources. Mark any non-official source honestly with its sourceType and needsOfficialConfirmation: true.
Return JSON { "claims": [...], "gaps": [...] }. Never fabricate URLs or quotes.`;

  if (!validationFeedback) {
    return base;
  }

  return `${base}

PREVIOUS OUTPUT FAILED VALIDATION. Fix these issues and return valid JSON:
${validationFeedback}`;
}
