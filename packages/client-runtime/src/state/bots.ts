import { WS_METHODS } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { createEnvironmentRpcCommand } from "./runtime.ts";

export function createBotsEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    list: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:bots:list",
      tag: WS_METHODS.botsList,
    }),
    save: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:bots:save",
      tag: WS_METHODS.botsSave,
    }),
    remove: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:bots:remove",
      tag: WS_METHODS.botsRemove,
    }),
    listMemories: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:bots:memory-list",
      tag: WS_METHODS.botsMemoryList,
    }),
    remember: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:bots:memory-remember",
      tag: WS_METHODS.botsMemoryRemember,
    }),
    forget: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:bots:memory-forget",
      tag: WS_METHODS.botsMemoryForget,
    }),
  };
}
