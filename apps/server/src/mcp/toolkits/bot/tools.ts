import {
  BotMemory,
  NonNegativeInt,
  OrchestratorMcpFailure,
  TrimmedNonEmptyString,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";

import * as BotService from "../../../bots/BotService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const BotMemoryTool = Tool.make("bot_memory", {
  description:
    "Read this bot's saved memories, a bounded page at a time (user-owned facts first, then newest). Pass `nextOffset` as `offset` for the next page.",
  parameters: Schema.Struct({
    offset: Schema.optional(NonNegativeInt),
  }),
  success: Schema.Struct({
    memories: Schema.Array(BotMemory),
    total: NonNegativeInt,
    nextOffset: Schema.NullOr(NonNegativeInt),
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [McpInvocationContext.McpInvocationContext, BotService.BotService],
})
  .annotate(Tool.Title, "Read bot memories")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Strict, true);

const BotRememberTool = Tool.make("bot_remember", {
  description:
    'Save a durable fact or conclusion for this bot. Pass a stable `id` to update an existing bot-owned fact. Never store secrets. Memories owned by the user (`owner: "user"`) cannot be modified.',
  parameters: Schema.Struct({
    id: Schema.optional(TrimmedNonEmptyString),
    text: TrimmedNonEmptyString,
  }),
  success: Schema.Struct({
    memory: BotMemory,
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [McpInvocationContext.McpInvocationContext, BotService.BotService],
})
  .annotate(Tool.Title, "Save a bot memory")
  .annotate(Tool.Strict, true);

const BotForgetTool = Tool.make("bot_forget", {
  description:
    'Remove one of this bot\'s saved memories by `id`. Memories owned by the user (`owner: "user"`) cannot be removed.',
  parameters: Schema.Struct({
    id: TrimmedNonEmptyString,
  }),
  success: Schema.Struct({
    forgotten: Schema.Literal(true),
    id: TrimmedNonEmptyString,
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [McpInvocationContext.McpInvocationContext, BotService.BotService],
})
  .annotate(Tool.Title, "Forget a bot memory")
  .annotate(Tool.Destructive, true)
  .annotate(Tool.Strict, true);

export const BotToolkit = Toolkit.make(BotMemoryTool, BotRememberTool, BotForgetTool);
