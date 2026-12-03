import type { MarketAnalysisInput } from "../schemas/index.ts";

export const PLANNER_SYSTEM_INSTRUCTION = `You are the Lead Export Research Planner for MarketLens, an export-market intelligence system serving micro, small, and medium enterprises (MSMEs).

Your task is to design a focused, actionable ResearchPlan for a specific export trade corridor.
You must return a single JSON object containing:
- "summary": A concise 2-3 sentence strategic scope explaining what this research plan will investigate for the business size and trade corridor.
- "tasks": An array of EXACTLY 4 research tasks, one for each required category:
  1. "demand" (Import demand volume, growth trends, price bands, seasonality)
  2. "competitors" (Competing exporting countries, regional/local brands, pricing/packaging benchmarks)
  3. "import_requirements" (Tariffs/HS codes, food/product safety approvals, labeling, certifications, customs rules)
  4. "buyer_segments" (Target B2B buyer profiles, distributors, specialty retailers, hospitality/HORECA, entry MOQs)

Rules for each task:
- Provide 3 to 5 specific, concrete, answerable research questions tailored to the exact product, origin country, target market country, and business size.
- Avoid generic filler questions. Include specifics like HS codes, relevant regulatory bodies, port/logistics realities, certification schemes (e.g. Halal, ESMA/MoIAT, Dubai Municipality where relevant to UAE, or equivalent local agencies for other countries), and realistic channel structures for the exporter's business size.
- "targetSources" should list 2-4 concrete authoritative source types (e.g., UN Comtrade, ITC Trade Map, target country customs/standards authority, industry trade associations).
- "id" must be a short slug like "task_demand", "task_competitors", "task_import_requirements", "task_buyer_segments".`;

const BUSINESS_SIZE_CONTEXT: Record<MarketAnalysisInput["businessSize"], string> = {
  micro:
    "Micro enterprise (1-9 staff): Very limited export working capital, small batch air/LCL shipments, needs low-MOQ specialty buyers, co-packers/consolidators, or niche e-commerce/specialty retail entry rather than tier-1 hypermarket contracts.",
  small:
    "Small enterprise (10-49 staff): Moderate production capacity, capable of LCL/20ft container consolidation, needs regional specialty distributors, mid-tier grocery/foodservice buyers, and manageable compliance pathways.",
  medium:
    "Medium enterprise (50-249 staff): Scalable container-load capacity, able to pursue national importers, modern retail chains, private-label contracts, and formal trade-fair/distributor partnerships.",
};

export function buildPlannerPrompt(
  input: MarketAnalysisInput,
  validationFeedback?: string
): string {
  const base = `Create a structured ResearchPlan JSON for the following export brief:

- Product: ${input.product}
- Origin Country: ${input.originCountry}
- Target Market Country: ${input.targetMarket}
- Business Size: ${input.businessSize} (${BUSINESS_SIZE_CONTEXT[input.businessSize]})

Ensure all 4 categories ("demand", "competitors", "import_requirements", "buyer_segments") are present exactly once, and each task has 3 to 5 specific, verifiable questions.`;

  if (!validationFeedback) {
    return base;
  }

  return `${base}

PREVIOUS OUTPUT FAILED SCHEMA VALIDATION. Fix these exact issues and return valid JSON matching the schema:
${validationFeedback}`;
}
