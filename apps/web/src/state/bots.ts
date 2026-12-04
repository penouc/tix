import { createBotsEnvironmentAtoms } from "@t3tools/client-runtime/state/bots";
import { connectionAtomRuntime } from "./connection";

export const botsEnvironment = createBotsEnvironmentAtoms(connectionAtomRuntime);
