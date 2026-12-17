import type { MemorySourceRef } from "./memory.js";

export interface ContextInput {
  environment: import("../core/environment.js").DataEnvironment;
  localOwnerId: string;
  conversationId: string;
  conversationRevision: string;
  currentMessage: string;
  currentMessageId: string;
  connectionId: string;
  allowConversation: boolean;
  allowPersonalMemories: boolean;
  maxInputTokens: number;
}

export interface ContextResult {
  turns: { role: "user" | "assistant"; content: string }[];
  locallyConsulted: MemorySourceRef[];
  sharedSources: MemorySourceRef[];
  estimatedTokens: number;
  exclusions: string[];
  limitations: string[];
  truncated: boolean;
}
