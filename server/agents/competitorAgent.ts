import {
  runGroundedResearchAgent,
  type ResearchAgentContext,
} from "../lib/researchRunner.ts";
import {
  buildCompetitorAgentPrompt,
  COMPETITOR_AGENT_SYSTEM_INSTRUCTION,
} from "../prompts/competitorAgent.ts";
import type {
  AgentResult,
  ResearchAgentInput,
  ResearchAgentOutput,
} from "../schemas/index.ts";

export async function runCompetitorAgent(
  input: ResearchAgentInput,
  context: ResearchAgentContext
): Promise<AgentResult<ResearchAgentOutput>> {
  return runGroundedResearchAgent(
    {
      agentName: "CompetitorAgent",
      section: "competitors",
      systemInstruction: COMPETITOR_AGENT_SYSTEM_INSTRUCTION,
      buildPrompt: buildCompetitorAgentPrompt,
    },
    input,
    context
  );
}
