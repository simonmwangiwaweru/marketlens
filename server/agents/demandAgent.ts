import {
  runGroundedResearchAgent,
  type ResearchAgentContext,
} from "../lib/researchRunner.ts";
import {
  buildDemandAgentPrompt,
  DEMAND_AGENT_SYSTEM_INSTRUCTION,
} from "../prompts/demandAgent.ts";
import type {
  AgentResult,
  ResearchAgentInput,
  ResearchAgentOutput,
} from "../schemas/index.ts";

export async function runDemandAgent(
  input: ResearchAgentInput,
  context: ResearchAgentContext
): Promise<AgentResult<ResearchAgentOutput>> {
  return runGroundedResearchAgent(
    {
      agentName: "DemandAgent",
      section: "demand",
      systemInstruction: DEMAND_AGENT_SYSTEM_INSTRUCTION,
      buildPrompt: buildDemandAgentPrompt,
    },
    input,
    context
  );
}
