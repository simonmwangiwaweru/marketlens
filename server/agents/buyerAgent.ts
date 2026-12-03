import {
  runGroundedResearchAgent,
  type ResearchAgentContext,
} from "../lib/researchRunner.ts";
import {
  buildBuyerAgentPrompt,
  BUYER_AGENT_SYSTEM_INSTRUCTION,
} from "../prompts/buyerAgent.ts";
import type {
  AgentResult,
  ResearchAgentInput,
  ResearchAgentOutput,
} from "../schemas/index.ts";

export async function runBuyerAgent(
  input: ResearchAgentInput,
  context: ResearchAgentContext
): Promise<AgentResult<ResearchAgentOutput>> {
  return runGroundedResearchAgent(
    {
      agentName: "BuyerAgent",
      section: "buyers",
      systemInstruction: BUYER_AGENT_SYSTEM_INSTRUCTION,
      buildPrompt: buildBuyerAgentPrompt,
    },
    input,
    context
  );
}
