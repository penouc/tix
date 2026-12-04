import {
  BOT_MAX_MEMORIES,
  BOT_MEMORY_CONTEXT_CHAR_BUDGET,
  Bot,
  BotAppearance,
  BotError,
  BotId,
  BotMemory,
  type BotMemoryMode,
  type BotMemoryOwner,
  type BotRememberInput,
  type BotSaveInput,
  defaultBotAppearance,
  IsoDateTime,
  ModelSelection,
  ProjectId,
  ProviderInteractionMode,
  RuntimeMode,
  ThreadId,
  TrimmedNonEmptyString,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

interface BotRow {
  readonly id: string;
  readonly name: string;
  readonly instructions: string;
  readonly thread_id: string;
  readonly project_id: string;
  readonly model_selection_json: string | null;
  readonly runtime_mode: string;
  readonly interaction_mode: string;
  readonly memory_mode: string;
  readonly appearance_json: string;
  readonly created_at: string;
  readonly updated_at: string;
}

interface BotMemoryRow {
  readonly bot_id: string;
  readonly id: string;
  readonly text: string;
  readonly owner: string;
  readonly created_at: string;
  readonly updated_at: string;
  readonly deleted_at: string | null;
}

const decodeAppearance = Schema.decodeUnknownSync(BotAppearance);
const decodeModelSelection = Schema.decodeUnknownSync(ModelSelection);
const decodeRuntimeMode = Schema.decodeUnknownSync(RuntimeMode);
const decodeInteractionMode = Schema.decodeUnknownSync(ProviderInteractionMode);

function rowToBot(row: BotRow): Bot {
  let appearance: BotAppearance;
  try {
    appearance = decodeAppearance(JSON.parse(row.appearance_json));
  } catch {
    appearance = defaultBotAppearance(row.id);
  }
  let modelSelection: ModelSelection | null = null;
  if (row.model_selection_json) {
    try {
      modelSelection = decodeModelSelection(JSON.parse(row.model_selection_json));
    } catch {
      modelSelection = null;
    }
  }
  const memoryMode: BotMemoryMode = row.memory_mode === "agent" ? "agent" : "tix";
  return {
    id: BotId.make(row.id),
    name: TrimmedNonEmptyString.make(row.name),
    instructions: row.instructions,
    threadId: ThreadId.make(row.thread_id),
    projectId: ProjectId.make(row.project_id),
    modelSelection,
    runtimeMode: decodeRuntimeMode(row.runtime_mode),
    interactionMode: decodeInteractionMode(row.interaction_mode),
    memoryMode,
    appearance,
    createdAt: IsoDateTime.make(row.created_at),
    updatedAt: IsoDateTime.make(row.updated_at),
  };
}

function rowToMemory(row: BotMemoryRow): BotMemory {
  return {
    botId: BotId.make(row.bot_id),
    id: TrimmedNonEmptyString.make(row.id),
    text: TrimmedNonEmptyString.make(row.text),
    owner: row.owner === "user" ? "user" : "bot",
    createdAt: IsoDateTime.make(row.created_at),
    updatedAt: IsoDateTime.make(row.updated_at),
  };
}

export interface BotServiceShape {
  readonly list: () => Effect.Effect<ReadonlyArray<Bot>, BotError>;
  readonly getById: (botId: BotId) => Effect.Effect<Bot | null, BotError>;
  readonly getByThreadId: (threadId: ThreadId) => Effect.Effect<Bot | null, BotError>;
  readonly save: (input: BotSaveInput) => Effect.Effect<Bot, BotError>;
  readonly remove: (botId: BotId) => Effect.Effect<void, BotError>;
  readonly listMemories: (botId: BotId) => Effect.Effect<ReadonlyArray<BotMemory>, BotError>;
  readonly remember: (
    input: BotRememberInput,
    owner: BotMemoryOwner,
  ) => Effect.Effect<BotMemory, BotError>;
  readonly forget: (
    botId: BotId,
    id: string,
    owner: BotMemoryOwner,
  ) => Effect.Effect<void, BotError>;
  readonly buildTurnContext: (threadId: ThreadId) => Effect.Effect<string | null, BotError>;
  readonly maybeCaptureRememberMessage: (
    threadId: ThreadId,
    text: string,
  ) => Effect.Effect<BotMemory | null, BotError>;
}

export class BotService extends Context.Service<BotService, BotServiceShape>()("tix/BotService") {}

const REMEMBER_PREFIX = /^remember:\s*(.+)$/is;

const wrapSqlError = (operation: string) => (cause: unknown) =>
  new BotError({
    message: `BotService.${operation} failed: ${cause instanceof Error ? cause.message : String(cause)}`,
  });

export const BotServiceLive = Layer.effect(
  BotService,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    const list: BotServiceShape["list"] = Effect.fn("BotService.list")(function* () {
      const rows = yield* sql<BotRow>`
        SELECT * FROM bots ORDER BY created_at ASC
      `.pipe(Effect.mapError(wrapSqlError("list")));
      return rows.map(rowToBot);
    });

    const getById: BotServiceShape["getById"] = Effect.fn("BotService.getById")(function* (botId) {
      const rows = yield* sql<BotRow>`
        SELECT * FROM bots WHERE id = ${botId} LIMIT 1
      `.pipe(Effect.mapError(wrapSqlError("getById")));
      return rows[0] ? rowToBot(rows[0]) : null;
    });

    const getByThreadId: BotServiceShape["getByThreadId"] = Effect.fn("BotService.getByThreadId")(
      function* (threadId) {
        const rows = yield* sql<BotRow>`
          SELECT * FROM bots WHERE thread_id = ${threadId} LIMIT 1
        `.pipe(Effect.mapError(wrapSqlError("getByThreadId")));
        return rows[0] ? rowToBot(rows[0]) : null;
      },
    );

    const save: BotServiceShape["save"] = Effect.fn("BotService.save")(function* (input) {
      const now = IsoDateTime.make(new Date().toISOString());
      if (input.id) {
        const existing = yield* getById(input.id);
        if (!existing) {
          return yield* new BotError({ message: `Bot not found: ${input.id}` });
        }
        const instructions = input.instructions ?? existing.instructions;
        const modelSelection =
          input.modelSelection !== undefined ? input.modelSelection : existing.modelSelection;
        const runtimeMode = input.runtimeMode ?? existing.runtimeMode;
        const interactionMode = input.interactionMode ?? existing.interactionMode;
        const memoryMode = input.memoryMode ?? existing.memoryMode;
        const appearance = input.appearance ?? existing.appearance;

        yield* sql`
          UPDATE bots
          SET name = ${input.name},
              instructions = ${instructions},
              project_id = ${input.projectId},
              model_selection_json = ${modelSelection ? JSON.stringify(modelSelection) : null},
              runtime_mode = ${runtimeMode},
              interaction_mode = ${interactionMode},
              memory_mode = ${memoryMode},
              appearance_json = ${JSON.stringify(appearance)},
              updated_at = ${now}
          WHERE id = ${input.id}
        `.pipe(Effect.mapError(wrapSqlError("save.update")));

        return {
          ...existing,
          name: input.name,
          instructions,
          projectId: input.projectId,
          modelSelection,
          runtimeMode,
          interactionMode,
          memoryMode,
          appearance,
          updatedAt: now,
        };
      }

      if (!input.threadId) {
        return yield* new BotError({ message: "Creating a bot requires a threadId." });
      }
      const existingForThread = yield* getByThreadId(input.threadId);
      if (existingForThread) {
        return yield* new BotError({
          message: `Thread ${input.threadId} is already bound to bot ${existingForThread.name}.`,
        });
      }

      const id = BotId.make(`bot_${crypto.randomUUID()}`);
      const instructions = input.instructions ?? "";
      const modelSelection = input.modelSelection ?? null;
      const runtimeMode = input.runtimeMode ?? "full-access";
      const interactionMode = input.interactionMode ?? "default";
      const memoryMode = input.memoryMode ?? "tix";
      const appearance = input.appearance ?? defaultBotAppearance(id);

      yield* sql`
        INSERT INTO bots (
          id, name, instructions, thread_id, project_id,
          model_selection_json, runtime_mode, interaction_mode,
          memory_mode, appearance_json, created_at, updated_at
        ) VALUES (
          ${id}, ${input.name}, ${instructions}, ${input.threadId}, ${input.projectId},
          ${modelSelection ? JSON.stringify(modelSelection) : null}, ${runtimeMode}, ${interactionMode},
          ${memoryMode}, ${JSON.stringify(appearance)}, ${now}, ${now}
        )
      `.pipe(Effect.mapError(wrapSqlError("save.insert")));

      return {
        id,
        name: input.name,
        instructions,
        threadId: input.threadId,
        projectId: input.projectId,
        modelSelection,
        runtimeMode,
        interactionMode,
        memoryMode,
        appearance,
        createdAt: now,
        updatedAt: now,
      };
    });

    const remove: BotServiceShape["remove"] = Effect.fn("BotService.remove")(function* (botId) {
      yield* sql`DELETE FROM bots WHERE id = ${botId}`.pipe(
        Effect.mapError(wrapSqlError("remove")),
      );
    });

    const listMemories: BotServiceShape["listMemories"] = Effect.fn("BotService.listMemories")(
      function* (botId) {
        const rows = yield* sql<BotMemoryRow>`
          SELECT * FROM bot_memories
          WHERE bot_id = ${botId} AND deleted_at IS NULL
          ORDER BY CASE WHEN owner = 'user' THEN 0 ELSE 1 END ASC, updated_at DESC
        `.pipe(Effect.mapError(wrapSqlError("listMemories")));
        return rows.map(rowToMemory);
      },
    );

    const remember: BotServiceShape["remember"] = Effect.fn("BotService.remember")(
      function* (input, owner) {
        const bot = yield* getById(input.botId);
        if (!bot) {
          return yield* new BotError({ message: `Bot not found: ${input.botId}` });
        }
        const now = IsoDateTime.make(new Date().toISOString());
        const memoryId = input.id ?? TrimmedNonEmptyString.make(`mem_${crypto.randomUUID()}`);

        const existingRows = yield* sql<BotMemoryRow>`
        SELECT * FROM bot_memories WHERE bot_id = ${input.botId} AND id = ${memoryId} LIMIT 1
      `.pipe(Effect.mapError(wrapSqlError("remember.lookup")));
        const existing = existingRows[0];

        if (
          existing &&
          existing.deleted_at === null &&
          existing.owner === "user" &&
          owner === "bot"
        ) {
          return yield* new BotError({
            message: "Memories saved by the user cannot be changed by the bot.",
          });
        }

        if (!existing || existing.deleted_at !== null) {
          const countRows = yield* sql<{ readonly count: number }>`
          SELECT COUNT(*) AS count FROM bot_memories
          WHERE bot_id = ${input.botId} AND deleted_at IS NULL
        `.pipe(Effect.mapError(wrapSqlError("remember.count")));
          if ((countRows[0]?.count ?? 0) >= BOT_MAX_MEMORIES) {
            return yield* new BotError({
              message: `Bot memory limit reached (${BOT_MAX_MEMORIES} facts). Forget older facts first.`,
            });
          }
        }

        const effectiveOwner: BotMemoryOwner =
          owner === "user" || existing?.owner === "user" ? "user" : "bot";

        yield* sql`
        INSERT INTO bot_memories (bot_id, id, text, owner, created_at, updated_at, deleted_at)
        VALUES (${input.botId}, ${memoryId}, ${input.text}, ${effectiveOwner}, ${now}, ${now}, NULL)
        ON CONFLICT(bot_id, id) DO UPDATE SET
          text = excluded.text,
          owner = ${effectiveOwner},
          updated_at = excluded.updated_at,
          deleted_at = NULL
      `.pipe(Effect.mapError(wrapSqlError("remember.upsert")));

        return {
          botId: input.botId,
          id: memoryId,
          text: input.text,
          owner: effectiveOwner,
          createdAt: existing ? IsoDateTime.make(existing.created_at) : now,
          updatedAt: now,
        };
      },
    );

    const forget: BotServiceShape["forget"] = Effect.fn("BotService.forget")(
      function* (botId, id, owner) {
        const existingRows = yield* sql<BotMemoryRow>`
        SELECT * FROM bot_memories WHERE bot_id = ${botId} AND id = ${id} AND deleted_at IS NULL LIMIT 1
      `.pipe(Effect.mapError(wrapSqlError("forget.lookup")));
        const existing = existingRows[0];
        if (!existing) {
          return;
        }
        if (existing.owner === "user" && owner === "bot") {
          return yield* new BotError({
            message: "Memories saved by the user cannot be removed by the bot.",
          });
        }
        const now = IsoDateTime.make(new Date().toISOString());
        yield* sql`
        UPDATE bot_memories SET deleted_at = ${now}, updated_at = ${now}
        WHERE bot_id = ${botId} AND id = ${id}
      `.pipe(Effect.mapError(wrapSqlError("forget.update")));
      },
    );

    const buildTurnContext: BotServiceShape["buildTurnContext"] = Effect.fn(
      "BotService.buildTurnContext",
    )(function* (threadId) {
      const bot = yield* getByThreadId(threadId);
      if (!bot) {
        return null;
      }
      const sections: Array<string> = [
        `<bot_identity name="${bot.name.replaceAll('"', "&quot;")}">`,
      ];
      if (bot.instructions.trim().length > 0) {
        sections.push(bot.instructions.trim());
      }
      if (bot.memoryMode === "tix") {
        const memories = yield* listMemories(bot.id);
        if (memories.length > 0) {
          let usedChars = 0;
          const included: Array<string> = [];
          for (const memory of memories) {
            const line = `- [${memory.owner}] (${memory.id}) ${memory.text}`;
            if (usedChars + line.length + 1 > BOT_MEMORY_CONTEXT_CHAR_BUDGET) {
              break;
            }
            included.push(line);
            usedChars += line.length + 1;
          }
          sections.push("<bot_memory>");
          sections.push(...included);
          if (included.length < memories.length) {
            sections.push(
              `(${memories.length - included.length} additional memories omitted due to budget)`,
            );
          }
          sections.push("</bot_memory>");
        }
      }
      sections.push("</bot_identity>");
      return sections.join("\n");
    });

    const maybeCaptureRememberMessage: BotServiceShape["maybeCaptureRememberMessage"] = Effect.fn(
      "BotService.maybeCaptureRememberMessage",
    )(function* (threadId, text) {
      const match = REMEMBER_PREFIX.exec(text.trim());
      if (!match?.[1]) {
        return null;
      }
      const fact = match[1].trim();
      if (fact.length === 0) {
        return null;
      }
      const bot = yield* getByThreadId(threadId);
      if (!bot || bot.memoryMode !== "tix") {
        return null;
      }
      return yield* remember(
        {
          botId: bot.id,
          text: TrimmedNonEmptyString.make(fact),
        },
        "user",
      );
    });

    return {
      list,
      getById,
      getByThreadId,
      save,
      remove,
      listMemories,
      remember,
      forget,
      buildTurnContext,
      maybeCaptureRememberMessage,
    };
  }),
);
