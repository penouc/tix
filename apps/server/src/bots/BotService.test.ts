import { it } from "@effect/vitest";
import { BotId, ProjectId, ThreadId, TrimmedNonEmptyString } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { describe, expect } from "vite-plus/test";
import { layerMemory } from "../persistence/Sqlite.ts";
import { BotService, BotServiceLive } from "./BotService.ts";

const makeTestLayer = () => BotServiceLive.pipe(Layer.provide(layerMemory));

describe("BotService", () => {
  it.effect("creates, updates, lists, and removes bots", () =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const created = yield* bots.save({
        name: TrimmedNonEmptyString.make("Release helper"),
        instructions: "Help prepare releases and verify changelogs.",
        threadId: ThreadId.make("thread-release-1"),
        projectId: ProjectId.make("project-1"),
      });

      expect(created.name).toBe("Release helper");
      expect(created.memoryMode).toBe("tix");
      expect(created.threadId).toBe("thread-release-1");

      const all = yield* bots.list();
      expect(all).toHaveLength(1);
      expect(all[0]?.id).toBe(created.id);

      const updated = yield* bots.save({
        id: created.id,
        name: TrimmedNonEmptyString.make("Release manager"),
        instructions: "Updated instructions",
        projectId: ProjectId.make("project-1"),
        memoryMode: "agent",
      });
      expect(updated.name).toBe("Release manager");
      expect(updated.memoryMode).toBe("agent");

      yield* bots.remove(created.id);
      const afterRemove = yield* bots.list();
      expect(afterRemove).toHaveLength(0);
    }).pipe(Effect.provide(makeTestLayer())),
  );

  it.effect("enforces user memory ownership and builds turn context", () =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const bot = yield* bots.save({
        name: TrimmedNonEmptyString.make("Ops bot"),
        instructions: "Monitor deployments.",
        threadId: ThreadId.make("thread-ops-1"),
        projectId: ProjectId.make("project-1"),
      });

      const userMem = yield* bots.remember(
        {
          botId: bot.id,
          id: TrimmedNonEmptyString.make("deploy-branch"),
          text: TrimmedNonEmptyString.make("Always deploy from main"),
        },
        "user",
      );
      expect(userMem.owner).toBe("user");

      const overwriteResult = yield* Effect.exit(
        bots.remember(
          {
            botId: bot.id,
            id: TrimmedNonEmptyString.make("deploy-branch"),
            text: TrimmedNonEmptyString.make("Deploy from dev"),
          },
          "bot",
        ),
      );
      expect(overwriteResult._tag).toBe("Failure");

      const forgetResult = yield* Effect.exit(bots.forget(bot.id, "deploy-branch", "bot"));
      expect(forgetResult._tag).toBe("Failure");

      yield* bots.remember(
        {
          botId: bot.id,
          id: TrimmedNonEmptyString.make("last-check"),
          text: TrimmedNonEmptyString.make("CI was green"),
        },
        "bot",
      );

      const captured = yield* bots.maybeCaptureRememberMessage(
        bot.threadId,
        "Remember: Never push to upstream",
      );
      expect(captured?.owner).toBe("user");
      expect(captured?.text).toBe("Never push to upstream");

      const ctx = yield* bots.buildTurnContext(bot.threadId);
      expect(ctx).toContain('name="Ops bot"');
      expect(ctx).toContain("Monitor deployments.");
      expect(ctx).toContain("Always deploy from main");
      expect(ctx).toContain("Never push to upstream");
      expect(ctx).toContain("CI was green");

      yield* bots.save({
        id: bot.id,
        name: bot.name,
        projectId: bot.projectId,
        memoryMode: "agent",
      });
      const agentModeCtx = yield* bots.buildTurnContext(bot.threadId);
      expect(agentModeCtx).not.toContain("<bot_memory>");
      const ignored = yield* bots.maybeCaptureRememberMessage(
        bot.threadId,
        "Remember: should be ignored",
      );
      expect(ignored).toBeNull();
    }).pipe(Effect.provide(makeTestLayer())),
  );

  it.effect("returns null for non-bot threads", () =>
    Effect.gen(function* () {
      const bots = yield* BotService;
      const ctx = yield* bots.buildTurnContext(ThreadId.make("ordinary-thread"));
      expect(ctx).toBeNull();
      const missing = yield* bots.getById(BotId.make("bot_missing"));
      expect(missing).toBeNull();
    }).pipe(Effect.provide(makeTestLayer())),
  );
});
