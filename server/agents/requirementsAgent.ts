import {
  runGroundedResearchAgent,
  type ResearchAgentContext,
} from "../lib/researchRunner.ts";
import {
  buildRequirementsAgentPrompt,
  REQUIREMENTS_AGENT_SYSTEM_INSTRUCTION,
} from "../prompts/requirementsAgent.ts";
import type {
  AgentResult,
  ResearchAgentInput,
  ResearchAgentOutput,
} from "../schemas/index.ts";

export async function runRequirementsAgent(
  input: ResearchAgentInput,
  context: ResearchAgentContext
): Promise<AgentResult<ResearchAgentOutput>> {
  return runGroundedResearchAgent(
    {
      agentName: "RequirementsAgent",
      section: "requirements",
      systemInstruction: REQUIREMENTS_AGENT_SYSTEM_INSTRUCTION,
      buildPrompt: buildRequirementsAgentPrompt,
      requireOfficialConfirmationFlag: true,
    },
    input,
    context
  );
}
