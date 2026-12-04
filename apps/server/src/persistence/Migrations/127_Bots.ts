import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`CREATE TABLE bots (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    thread_id TEXT NOT NULL UNIQUE,
    project_id TEXT NOT NULL,
    model_selection_json TEXT,
    runtime_mode TEXT NOT NULL DEFAULT 'full-access',
    interaction_mode TEXT NOT NULL DEFAULT 'default',
    memory_mode TEXT NOT NULL DEFAULT 'tix',
    appearance_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`;
  yield* sql`CREATE TABLE bot_memories (
    bot_id TEXT NOT NULL REFERENCES bots(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    text TEXT NOT NULL,
    owner TEXT NOT NULL DEFAULT 'bot',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    PRIMARY KEY (bot_id, id)
  )`;
  yield* sql`CREATE INDEX bot_memories_bot_updated ON bot_memories(bot_id, updated_at)`;
});
