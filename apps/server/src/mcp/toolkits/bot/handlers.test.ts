import { it } from "@effect/vitest";
import { ProjectId, ThreadId, TrimmedNonEmptyString } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { describe, expect } from "vite-plus/test";
import { BotService, BotServiceLive } from "../../../bots/BotService.ts";
import { layerMemory } from "../../../persistence/Sqlite.ts";
import { McpInvocationContext } from "../../McpInvocationContext.ts";
import { botHandlers } from "./handlers.ts";

const makeLayer = (threadId: ThreadId) => {
  const botLayer = BotServiceLive.pipe(Layer.provide(layerMemory));
  const invocationLayer = Layer.succeed(McpInvocationContext, {
    thread: { id: threadId },
  } as never);
  return Layer.mergeAll(botLayer, invocationLayer);
};

describe("BotToolkit handlers", () => {
  it.effect(
    "allows a bot to remember, list, and forget its own memories while protecting user memories",
    () => {
      const threadId = ThreadId.make("bot-thread-mcp-1");
      return Effect.gen(function* () {
        const bots = yield* BotService;
        const bot = yield* bots.save({
          name: TrimmedNonEmptyString.make("Release Bot"),
          instructions: "Manage releases.",
          threadId,
          projectId: ProjectId.make("project-1"),
        });

        yield* bots.remember(
          {
            botId: bot.id,
            id: TrimmedNonEmptyString.make("user-rule"),
            text: TrimmedNonEmptyString.make("Never push to upstream"),
          },
          "user",
        );

        const saved = yield* botHandlers.bot_remember({
          id: TrimmedNonEmptyString.make("last-tag"),
          text: TrimmedNonEmptyString.make("v0.1.17 was released"),
        });
        expect(saved.memory.id).toBe("last-tag");
        expect(saved.memory.owner).toBe("bot");

        const listed = yield* botHandlers.bot_memory({});
        expect(listed.total).toBe(2);
        expect(listed.memories[0]?.id).toBe("user-rule");

        const protectedForget = yield* Effect.exit(
          botHandlers.bot_forget({ id: TrimmedNonEmptyString.make("user-rule") }),
        );
        expect(protectedForget._tag).toBe("Failure");

        const forgot = yield* botHandlers.bot_forget({
          id: TrimmedNonEmptyString.make("last-tag"),
        });
        expect(forgot.forgotten).toBe(true);
      }).pipe(Effect.provide(makeLayer(threadId)));
    },
  );

  it.effect("rejects memory tools on non-bot threads", () => {
    const threadId = ThreadId.make("ordinary-thread-mcp-1");
    return Effect.gen(function* () {
      const res = yield* Effect.exit(botHandlers.bot_memory({}));
      expect(res._tag).toBe("Failure");
    }).pipe(Effect.provide(makeLayer(threadId)));
  });
});
