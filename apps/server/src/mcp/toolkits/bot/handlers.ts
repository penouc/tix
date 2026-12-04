import { NonNegativeInt, OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as BotService from "../../../bots/BotService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { BotToolkit } from "./tools.ts";

const PAGE_SIZE = 50;

const mcpFailure = (message: string) =>
  new OrchestratorMcpFailure({
    message,
    code: "invalid_request",
  });

const resolveTixManagedBot = Effect.gen(function* () {
  const invocation = yield* McpInvocationContext.McpInvocationContext;
  if (!invocation.thread) {
    return yield* mcpFailure("This tool requires an active thread.");
  }
  const bots = yield* BotService.BotService;
  const bot = yield* bots
    .getByThreadId(invocation.thread.id)
    .pipe(Effect.mapError((err) => mcpFailure(err.message)));
  if (!bot) {
    return yield* mcpFailure("This thread is not a bot chat.");
  }
  if (bot.memoryMode !== "tix") {
    return yield* mcpFailure(
      "This bot's memory is managed by the agent, so Tix memory tools are disabled.",
    );
  }
  return { bot, bots };
});

export const botHandlers = {
  bot_memory: Effect.fn("BotToolkit.bot_memory")(function* (input: {
    readonly offset?: number | undefined;
  }) {
    const { bot, bots } = yield* resolveTixManagedBot;
    const all = yield* bots
      .listMemories(bot.id)
      .pipe(Effect.mapError((err) => mcpFailure(err.message)));
    const offset = input.offset ?? 0;
    const page = all.slice(offset, offset + PAGE_SIZE);
    const nextOffset =
      offset + page.length < all.length ? NonNegativeInt.make(offset + page.length) : null;
    return {
      memories: page,
      total: NonNegativeInt.make(all.length),
      nextOffset,
    };
  }),
  bot_remember: Effect.fn("BotToolkit.bot_remember")(function* (input: {
    readonly id?: typeof import("@t3tools/contracts").TrimmedNonEmptyString.Type | undefined;
    readonly text: typeof import("@t3tools/contracts").TrimmedNonEmptyString.Type;
  }) {
    const { bot, bots } = yield* resolveTixManagedBot;
    const memory = yield* bots
      .remember(
        {
          botId: bot.id,
          ...(input.id !== undefined ? { id: input.id } : {}),
          text: input.text,
        },
        "bot",
      )
      .pipe(Effect.mapError((err) => mcpFailure(err.message)));
    return { memory };
  }),
  bot_forget: Effect.fn("BotToolkit.bot_forget")(function* (input: {
    readonly id: typeof import("@t3tools/contracts").TrimmedNonEmptyString.Type;
  }) {
    const { bot, bots } = yield* resolveTixManagedBot;
    yield* bots
      .forget(bot.id, input.id, "bot")
      .pipe(Effect.mapError((err) => mcpFailure(err.message)));
    return { forgotten: true as const, id: input.id };
  }),
};

export const layer = McpToolAccess.toLayer(BotToolkit, {
  bot_memory: McpToolAccess.reads(botHandlers.bot_memory),
  bot_remember: McpToolAccess.writesEnvironment(botHandlers.bot_remember),
  bot_forget: McpToolAccess.writesEnvironment(botHandlers.bot_forget),
});
