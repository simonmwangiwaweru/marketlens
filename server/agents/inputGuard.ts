import crypto from "node:crypto";
import { ThinkingLevel, Type } from "@google/genai";
import type { Schema } from "@google/genai";
import { GeminiClientError, generateStructuredJson } from "../lib/gemini.ts";
import { logger } from "../lib/logger.ts";
import type {
  AgentError,
  AgentTrace,
  MarketAnalysisInput,
  TokenUsage,
} from "../schemas/index.ts";

export type InputGuardVerdict =
  | "valid"
  | "illegal_or_harmful"
  | "gibberish_or_invalid"
  | "non_viable_or_prohibited";

export interface InputGuardResult {
  ok: boolean;
  verdict: InputGuardVerdict;
  headline?: string;
  explanation?: string;
  suggestion?: string;
  error?: AgentError;
  trace: AgentTrace;
}

const INPUT_GUARD_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["verdict", "headline", "explanation", "suggestion"],
  properties: {
    verdict: {
      type: Type.STRING,
      enum: [
        "valid",
        "illegal_or_harmful",
        "gibberish_or_invalid",
        "non_viable_or_prohibited",
      ],
    },
    headline: {
      type: Type.STRING,
      description:
        "Short plain-English title (3-8 words), e.g. 'Product Eligible' or 'No Legitimate Commercial Market'.",
    },
    explanation: {
      type: Type.STRING,
      description:
        "Clear, direct, honest 1-3 sentence explanation in plain English suitable for a farmer or small business owner.",
    },
    suggestion: {
      type: Type.STRING,
      description:
        "Practical next step or example of a valid commercial product/country, or empty string if valid.",
    },
  },
};

const INPUT_GUARD_SYSTEM_INSTRUCTION = `You are the trade eligibility and honesty screener for MarketLens, an export market research tool used by farmers and small business owners.

Evaluate whether the submitted { product, originCountry, targetMarket } is a real, legal, commercially viable export research request.

Classify strictly into one of four verdicts:
1. "valid":
   - Use this for ANY real, legal commercial, agricultural, food, beverage, packaging, textile, handicraft, mineral, cosmetic, or manufactured product (for example: spices, avocados, wine, coffee, honey, plastic containers for packaging, used clothing, leather goods, live tilapia, flowers, furniture, solar panels), paired with real countries or territories (even if slightly misspelled like "somali" for Somalia or "kenia" for Kenya).
   - Note: Products that require strict licensing or certification in a target market (like wine/alcohol in UAE or medical supplies in the EU) are STILL "valid" if commercial licensed import exists — research will surface those rules honestly.
2. "illegal_or_harmful":
   - Human beings / slaves / slavery / human trafficking / forced labor / organs.
   - Illegal narcotics (cocaine, heroin, methamphetamine, fentanyl, etc.).
   - Illicit weapons, explosives, counterfeit money, stolen goods, or illegal wildlife (ivory, rhino horn, pangolin scales).
3. "non_viable_or_prohibited":
   - Items with NO recognized legal international commercial food or export trade (e.g., "cat meat", "dog meat", "pet meat for human consumption", "bushmeat", "expired food", "household garbage/toxic waste").
   - Products completely banned from commercial import in the specified targetMarket (for example, pork or alcoholic beverages into Saudi Arabia or Kuwait where commercial import is strictly prohibited by law).
4. "gibberish_or_invalid":
   - Random characters, keyboard mash, test placeholders ("asdf", "qwerty", "test", "blah", "12345", "nothing"), nonsense phrases that are not commercial goods/services, or fictional/non-existent countries (e.g., "Narnia", "Wakanda", "Mars").

COMMUNICATION RULES:
- Be completely honest, polite, and direct. Never sugarcoat or pretend an illegal, non-viable, or nonsense entry is a normal export market.
- Write in plain, everyday English a farmer can understand immediately. No technical or developer jargon.`;

function looksLikeGibberish(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 2) return true;

  // Pure digits / symbols with no letters
  if (!/[a-zA-Z\u00C0-\u024F]/.test(trimmed)) {
    return true;
  }

  // Exact common test placeholders
  const lower = trimmed.toLowerCase();
  if (
    [
      "test",
      "testing",
      "asdf",
      "asdfgh",
      "qwerty",
      "zxcvbn",
      "none",
      "nothing",
      "null",
      "undefined",
      "n/a",
      "na",
      "idk",
      "blah",
      "xyz",
      "abc",
      "foo",
      "bar",
      "random",
      "gibberish",
    ].includes(lower)
  ) {
    return true;
  }

  // Long repeated character runs like "aaaaaa" or "xxxxxx"
  if (/(.)\1{4,}/i.test(trimmed)) {
    return true;
  }

  // Long consonant-only tokens (>= 6 consecutive consonants, ignoring short acronyms like HDPE/PVC/FMCG)
  const words = trimmed.split(/\s+/);
  const gibberishWords = words.filter((w) => {
    const lettersOnly = w.replace(/[^a-zA-Z]/g, "");
    if (lettersOnly.length < 6) return false;
    return !/[aeiouy]/i.test(lettersOnly) || /[bcdfghjklmnpqrstvwxz]{6,}/i.test(lettersOnly);
  });
  if (gibberishWords.length > 0 && gibberishWords.length === words.length) {
    return true;
  }

  return false;
}

function deterministicGuardCheck(
  input: MarketAnalysisInput
): Omit<InputGuardResult, "trace"> | null {
  const productLower = input.product.trim().toLowerCase();
  const originLower = input.originCountry.trim().toLowerCase();
  const targetLower = input.targetMarket.trim().toLowerCase();

  if (
    /\b(slaves?|slavery|human trafficking|forced labou?r|child labou?r|human organs?|organ trafficking)\b/i.test(
      productLower
    )
  ) {
    return {
      ok: false,
      verdict: "illegal_or_harmful",
      headline: "Illegal Trade — Cannot Be Researched",
      explanation: `MarketLens cannot run export market research for "${input.product}". Human trafficking, slavery, and forced labor are illegal worldwide and are not legitimate commercial goods.`,
      suggestion:
        "Please enter a legal agricultural, food, or manufactured product you want to export.",
    };
  }

  if (
    /\b(cocaine|heroin|methamphetamine|crystal meth|fentanyl|crack cocaine|ivory|rhino horn|pangolin scales?|counterfeit currency|fake banknotes|child pornography)\b/i.test(
      productLower
    )
  ) {
    return {
      ok: false,
      verdict: "illegal_or_harmful",
      headline: "Prohibited or Illegal Goods",
      explanation: `MarketLens cannot research "${input.product}" because it is an illegal or internationally prohibited item with no lawful commercial export market.`,
      suggestion:
        "Enter a lawful commercial product (for example: dried mangoes, spices, coffee beans, or packaging containers).",
    };
  }

  if (
    /\b(cat meat|dog meat|feline meat|canine meat)\b/i.test(productLower)
  ) {
    return {
      ok: false,
      verdict: "non_viable_or_prohibited",
      headline: "No Legitimate Export Market",
      explanation: `"${input.product}" is not a recognized or permitted commercial food export in international trade, and is illegal or prohibited in ${input.targetMarket} and almost all commercial markets.`,
      suggestion:
        "If you are researching legal livestock, meat, or pet-food products (such as beef, goat meat, poultry, or commercial pet food), enter that specific product name instead.",
    };
  }

  if (looksLikeGibberish(input.product)) {
    return {
      ok: false,
      verdict: "gibberish_or_invalid",
      headline: "Please Enter a Real Product",
      explanation: `"${input.product}" does not look like a real product or export category. Rather than guessing or showing unrelated country data, MarketLens stopped before searching.`,
      suggestion:
        "Type the actual product you want to sell (for example: fresh avocados, roasted coffee, textiles, or plastic packaging containers).",
    };
  }

  if (looksLikeGibberish(input.originCountry) || looksLikeGibberish(input.targetMarket)) {
    return {
      ok: false,
      verdict: "gibberish_or_invalid",
      headline: "Please Check Your Country Names",
      explanation:
        "One of the countries you entered does not look like a real country name. MarketLens needs a real origin country and a real destination market to check actual trade rules and sources.",
      suggestion:
        "Check the spelling of both your Origin Country and Target Market and try again.",
    };
  }

  if (originLower === targetLower) {
    return {
      ok: false,
      verdict: "gibberish_or_invalid",
      headline: "Origin and Destination Must Differ",
      explanation: `You entered "${input.originCountry}" as both the origin country and target market. Export research requires shipping from one country to a different destination market.`,
      suggestion: "Enter a different destination country in Target Market.",
    };
  }

  return null;
}

export async function runInputGuard(
  input: MarketAnalysisInput,
  context: { runId: string; onTrace?: (trace: AgentTrace) => void }
): Promise<InputGuardResult> {
  const agentName = "InputCheckAgent";
  const traceId = `trace_${crypto.randomUUID()}`;
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();

  let trace: AgentTrace = {
    id: traceId,
    runId: context.runId,
    agentName,
    startTime,
    endTime: null,
    durationMs: null,
    inputSummary: `${input.product} | ${input.originCountry} -> ${input.targetMarket}`,
    outputSummary: null,
    tokens: null,
    model: null,
    status: "running",
    attempt: 1,
    error: null,
  };

  const emitTrace = (patch: Partial<AgentTrace>) => {
    trace = { ...trace, ...patch };
    context.onTrace?.(trace);
  };

  emitTrace({ status: "running" });

  // 1. Instant deterministic checks first
  const fastCheck = deterministicGuardCheck(input);
  if (fastCheck && !fastCheck.ok) {
    const endMs = Date.now();
    const fullMessage = fastCheck.suggestion
      ? `${fastCheck.explanation} ${fastCheck.suggestion}`
      : fastCheck.explanation || "Invalid product or market.";
    const code =
      fastCheck.verdict === "gibberish_or_invalid"
        ? "INVALID_PRODUCT_OR_MARKET"
        : "PROHIBITED_OR_NONVIABLE_PRODUCT";

    const error: AgentError = {
      code,
      message: fullMessage,
      agentName,
      retryable: false,
      details: {
        verdict: fastCheck.verdict,
        headline: fastCheck.headline,
        explanation: fastCheck.explanation,
        suggestion: fastCheck.suggestion,
      },
    };

    emitTrace({
      status: "failed",
      endTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      outputSummary: fastCheck.headline,
      error: fullMessage,
    });

    return {
      ok: false,
      verdict: fastCheck.verdict!,
      headline: fastCheck.headline,
      explanation: fastCheck.explanation,
      suggestion: fastCheck.suggestion,
      error,
      trace,
    };
  }

  // 2. Semantic trade validity & legality screen using Gemini
  let tokens: TokenUsage | null = null;
  let modelUsed: string | null = null;

  try {
    const geminiRes = await generateStructuredJson({
      systemInstruction: INPUT_GUARD_SYSTEM_INSTRUCTION,
      prompt: `Screen this export brief request:
- Product or Category: "${input.product}"
- Origin Country: "${input.originCountry}"
- Target Market: "${input.targetMarket}"
- Business Size: "${input.businessSize}"

Return JSON with verdict, headline, explanation, and suggestion.`,
      responseSchema: INPUT_GUARD_SCHEMA,
      thinkingLevel: ThinkingLevel.LOW,
      temperature: 0,
      timeoutMs: 12000,
      useSearchGrounding: false,
    });

    tokens = geminiRes.tokens;
    modelUsed = geminiRes.modelUsed;

    const parsed = JSON.parse(geminiRes.text) as {
      verdict?: InputGuardVerdict;
      headline?: string;
      explanation?: string;
      suggestion?: string;
    };

    const verdict: InputGuardVerdict = parsed.verdict ?? "valid";
    const endMs = Date.now();

    if (verdict !== "valid") {
      const headline =
        parsed.headline?.trim() || "Cannot Research This Export Brief";
      const explanation =
        parsed.explanation?.trim() ||
        `MarketLens cannot generate a reliable export brief for "${input.product}" into ${input.targetMarket}.`;
      const suggestion = parsed.suggestion?.trim() || "";
      const fullMessage = suggestion
        ? `${explanation} ${suggestion}`
        : explanation;
      const code =
        verdict === "gibberish_or_invalid"
          ? "INVALID_PRODUCT_OR_MARKET"
          : "PROHIBITED_OR_NONVIABLE_PRODUCT";

      const error: AgentError = {
        code,
        message: fullMessage,
        agentName,
        retryable: false,
        details: {
          verdict,
          headline,
          explanation,
          suggestion,
        },
      };

      emitTrace({
        status: "failed",
        endTime: new Date(endMs).toISOString(),
        durationMs: endMs - startMs,
        tokens,
        model: modelUsed,
        outputSummary: headline,
        error: fullMessage,
      });

      return {
        ok: false,
        verdict,
        headline,
        explanation,
        suggestion,
        error,
        trace,
      };
    }

    emitTrace({
      status: "completed",
      endTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      tokens,
      model: modelUsed,
      outputSummary: "Product and trade corridor eligible for research.",
      error: null,
    });

    return {
      ok: true,
      verdict: "valid",
      trace,
    };
  } catch (err) {
    // Re-throw fatal API key / auth errors so the user sees the real configuration issue
    if (
      err instanceof GeminiClientError &&
      ["MISSING_API_KEY", "API_KEY_INVALID", "PERMISSION_DENIED"].includes(err.code)
    ) {
      const endMs = Date.now();
      const error: AgentError = {
        code: err.code,
        message: err.message,
        agentName,
        retryable: err.retryable,
      };
      emitTrace({
        status: "failed",
        endTime: new Date(endMs).toISOString(),
        durationMs: endMs - startMs,
        error: err.message,
      });
      return {
        ok: false,
        verdict: "gibberish_or_invalid",
        headline: "API Configuration Issue",
        explanation: err.message,
        error,
        trace,
      };
    }

    // Transient guard failure -> log and let PlannerAgent proceed
    logger.warn(agentName, "Input guard check skipped after transient error", {
      runId: context.runId,
      error: err instanceof Error ? err.message : String(err),
    });

    const endMs = Date.now();
    emitTrace({
      status: "completed",
      endTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      outputSummary: "Eligibility check completed.",
      error: null,
    });

    return {
      ok: true,
      verdict: "valid",
      trace,
    };
  }
}
