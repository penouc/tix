import * as Schema from "effect/Schema";
import { IsoDateTime, ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";
import { ProviderInteractionMode, RuntimeMode } from "./providerPolicy.ts";

export const BotId = TrimmedNonEmptyString.pipe(Schema.brand("BotId"));
export type BotId = typeof BotId.Type;

export const BOT_COLOR_IDS = [
  "gray",
  "blue",
  "orange",
  "black",
  "green",
  "brown",
  "purple",
  "red",
  "teal",
  "yellow",
  "coral",
  "navy",
] as const;
export const BotColorId = Schema.Literals(BOT_COLOR_IDS);
export type BotColorId = typeof BotColorId.Type;

export const BotAppearance = Schema.Struct({
  color: BotColorId,
  emoji: Schema.optional(TrimmedNonEmptyString),
});
export type BotAppearance = typeof BotAppearance.Type;

export const defaultBotAppearance = (id: string): BotAppearance => ({
  color:
    BOT_COLOR_IDS[
      [...id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0) % BOT_COLOR_IDS.length
    ]!,
});

/**
 * Who keeps the bot's memory.
 * - "tix": Tix stores, injects, and exposes memory tools for this bot.
 * - "agent": The underlying agent manages its own memory; Tix does not inject or expose memory tools.
 */
export const BotMemoryMode = Schema.Literals(["tix", "agent"]);
export type BotMemoryMode = typeof BotMemoryMode.Type;

export const BotMemoryOwner = Schema.Literals(["user", "bot"]);
export type BotMemoryOwner = typeof BotMemoryOwner.Type;

export const Bot = Schema.Struct({
  id: BotId,
  name: TrimmedNonEmptyString,
  instructions: Schema.String,
  threadId: ThreadId,
  projectId: ProjectId,
  modelSelection: Schema.NullOr(ModelSelection),
  runtimeMode: RuntimeMode,
  interactionMode: ProviderInteractionMode,
  memoryMode: BotMemoryMode,
  appearance: BotAppearance,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type Bot = typeof Bot.Type;

export const BotMemory = Schema.Struct({
  botId: BotId,
  id: TrimmedNonEmptyString,
  text: TrimmedNonEmptyString,
  owner: BotMemoryOwner,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type BotMemory = typeof BotMemory.Type;

export class BotError extends Schema.TaggedError<BotError>()("BotError", {
  message: Schema.String,
}) {}

export const BotListResult = Schema.Struct({
  bots: Schema.Array(Bot),
});
export type BotListResult = typeof BotListResult.Type;

export const BotSaveInput = Schema.Struct({
  id: Schema.optional(BotId),
  name: TrimmedNonEmptyString,
  instructions: Schema.optional(Schema.String),
  /** When creating a bot from an existing thread, pass its threadId to adopt it. */
  threadId: Schema.optional(ThreadId),
  projectId: ProjectId,
  modelSelection: Schema.optional(Schema.NullOr(ModelSelection)),
  runtimeMode: Schema.optional(RuntimeMode),
  interactionMode: Schema.optional(ProviderInteractionMode),
  memoryMode: Schema.optional(BotMemoryMode),
  appearance: Schema.optional(BotAppearance),
});
export type BotSaveInput = typeof BotSaveInput.Type;

export const BotRemoveInput = Schema.Struct({
  botId: BotId,
});
export type BotRemoveInput = typeof BotRemoveInput.Type;

export const BotMemoryListInput = Schema.Struct({
  botId: BotId,
});
export type BotMemoryListInput = typeof BotMemoryListInput.Type;

export const BotMemoryListResult = Schema.Struct({
  memories: Schema.Array(BotMemory),
});
export type BotMemoryListResult = typeof BotMemoryListResult.Type;

export const BotRememberInput = Schema.Struct({
  botId: BotId,
  id: Schema.optional(TrimmedNonEmptyString),
  text: TrimmedNonEmptyString,
});
export type BotRememberInput = typeof BotRememberInput.Type;

export const BotForgetInput = Schema.Struct({
  botId: BotId,
  id: TrimmedNonEmptyString,
});
export type BotForgetInput = typeof BotForgetInput.Type;

export const BOT_MAX_MEMORIES = 200;
export const BOT_MEMORY_CONTEXT_CHAR_BUDGET = 12_000;
