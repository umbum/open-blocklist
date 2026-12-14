import rawRegistry from "../../platforms/registry.json";
import llmsTxt from "../../llms.txt";
import instagramAgentMd from "../../platforms/instagram/AGENT.md";
import type { PlatformRegistry } from "./domain/types.js";

export const REGISTRY = rawRegistry as PlatformRegistry;
export const LLMS_TXT: string = llmsTxt;

export const AGENT_GUIDES: Record<string, string> = {
  instagram: instagramAgentMd,
};
