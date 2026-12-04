import type { Bot, BotColorId, EnvironmentId, ProjectId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { BotIcon, PlusIcon, Settings2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { botsEnvironment } from "../../state/bots";
import { useAtomCommand } from "../../state/use-atom-command";
import { SidebarGroup } from "../ui/sidebar";
import { BotSettingsDialog } from "./BotSettingsDialog";

const AVATAR_BG: Record<BotColorId, string> = {
  gray: "bg-zinc-500",
  blue: "bg-blue-500",
  orange: "bg-orange-500",
  black: "bg-neutral-800",
  green: "bg-emerald-500",
  brown: "bg-amber-800",
  purple: "bg-purple-500",
  red: "bg-red-500",
  teal: "bg-teal-500",
  yellow: "bg-yellow-500",
  coral: "bg-rose-400",
  navy: "bg-indigo-900",
};

export interface SidebarBotsSectionProps {
  readonly environmentId: EnvironmentId | null;
  readonly defaultProjectId: ProjectId | null;
}

export function SidebarBotsSection({ environmentId, defaultProjectId }: SidebarBotsSectionProps) {
  const gt = useGT();
  const navigate = useNavigate();
  const listBots = useAtomCommand(botsEnvironment.list);
  const [bots, setBots] = useState<ReadonlyArray<Bot>>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingBot, setEditingBot] = useState<Bot | null>(null);

  const reloadBots = () => {
    if (!environmentId) return;
    void listBots({ environmentId, input: {} })
      .then((res) => {
        if (res._tag === "Success") {
          setBots(res.value.bots);
        }
      })
      .catch(() => {});
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Loads bots from server when active environment changes.
  useEffect(() => {
    if (!environmentId) return;
    let cancelled = false;
    void listBots({ environmentId, input: {} })
      .then((res) => {
        if (!cancelled && res._tag === "Success") {
          setBots(res.value.bots);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [environmentId, listBots]);

  if (!environmentId) {
    return null;
  }

  return (
    <SidebarGroup>
      <div className="flex items-center justify-between px-2 py-1 text-2xs font-medium text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <BotIcon className="size-3.5" />
          {gt`Bots`}
        </span>
        <button
          type="button"
          onClick={() => {
            setEditingBot(null);
            setDialogOpen(true);
          }}
          className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label={gt`New Bot`}
        >
          <PlusIcon className="size-3.5" />
        </button>
      </div>

      {bots.length > 0 ? (
        <div className="space-y-0.5 px-1">
          {bots.map((bot) => (
            <div
              key={bot.id}
              className="group flex items-center justify-between rounded-md px-1.5 py-1 text-xs hover:bg-accent/60"
            >
              <button
                type="button"
                onClick={() =>
                  void navigate({
                    to: "/$environmentId/$threadId",
                    params: { environmentId, threadId: bot.threadId },
                  })
                }
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-full text-2xs font-medium text-white ${AVATAR_BG[bot.appearance.color]}`}
                >
                  {bot.appearance.emoji ?? bot.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="truncate font-medium text-foreground">{bot.name}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingBot(bot);
                  setDialogOpen(true);
                }}
                className="rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-foreground group-hover:opacity-100"
                aria-label={gt`Settings for ${{ name: bot.name }}`}
              >
                <Settings2Icon className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <BotSettingsDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        environmentId={environmentId}
        defaultProjectId={defaultProjectId}
        bot={editingBot}
        onSaved={reloadBots}
        onRemoved={reloadBots}
      />
    </SidebarGroup>
  );
}
