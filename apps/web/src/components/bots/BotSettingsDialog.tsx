import {
  BOT_COLOR_IDS,
  type Bot,
  type BotColorId,
  type BotMemory,
  type BotMemoryMode,
  type EnvironmentId,
  type ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
} from "@t3tools/contracts";
import { useGT } from "gt-react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import { botsEnvironment } from "../../state/bots";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";

const COLOR_SWATCH: Record<BotColorId, string> = {
  gray: "bg-zinc-500",
  blue: "bg-blue-500",
  orange: "bg-orange-500",
  black: "bg-neutral-900",
  green: "bg-emerald-500",
  brown: "bg-amber-800",
  purple: "bg-purple-500",
  red: "bg-red-500",
  teal: "bg-teal-500",
  yellow: "bg-yellow-500",
  coral: "bg-rose-400",
  navy: "bg-indigo-900",
};

export interface BotSettingsDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly environmentId: EnvironmentId;
  readonly defaultProjectId: ProjectId | null;
  readonly bot: Bot | null;
  readonly onSaved: (bot: Bot) => void;
  readonly onRemoved?: () => void;
}

export function BotSettingsDialog({
  open,
  onOpenChange,
  environmentId,
  defaultProjectId,
  bot,
  onSaved,
  onRemoved,
}: BotSettingsDialogProps) {
  const gt = useGT();
  const saveBot = useAtomCommand(botsEnvironment.save);
  const removeBot = useAtomCommand(botsEnvironment.remove);
  const listMemories = useAtomCommand(botsEnvironment.listMemories);
  const rememberFact = useAtomCommand(botsEnvironment.remember);
  const forgetFact = useAtomCommand(botsEnvironment.forget);

  const [name, setName] = useState(bot?.name ?? "");
  const [instructions, setInstructions] = useState(bot?.instructions ?? "");
  const [color, setColor] = useState<BotColorId>(bot?.appearance.color ?? "blue");
  const [emoji, setEmoji] = useState(bot?.appearance.emoji ?? "");
  const [memoryMode, setMemoryMode] = useState<BotMemoryMode>(bot?.memoryMode ?? "tix");
  const [memories, setMemories] = useState<ReadonlyArray<BotMemory>>([]);
  const [newFact, setNewFact] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Loads bot memories from server when dialog opens for an existing bot.
  useEffect(() => {
    if (!open || !bot) return;
    let cancelled = false;
    void listMemories({ environmentId, input: { botId: bot.id } })
      .then((res) => {
        if (!cancelled) {
          setMemories(res._tag === "Success" ? res.value.memories : []);
        }
      })
      .catch(() => {
        if (!cancelled) setMemories([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, bot, environmentId, listMemories]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setName(bot?.name ?? "");
      setInstructions(bot?.instructions ?? "");
      setColor(bot?.appearance.color ?? "blue");
      setEmoji(bot?.appearance.emoji ?? "");
      setMemoryMode(bot?.memoryMode ?? "tix");
      setNewFact("");
      setError(null);
      if (!bot) setMemories([]);
    }
    onOpenChange(nextOpen);
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(gt`Bot name is required.`);
      return;
    }
    const projectId = bot?.projectId ?? defaultProjectId;
    if (!projectId) {
      setError(gt`Add or select a project first before creating a bot.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const generatedThreadId = ThreadId.make(
        `bot-thread-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      );
      const saved = await saveBot({
        environmentId,
        input: {
          ...(bot ? { id: bot.id } : { threadId: generatedThreadId }),
          name: TrimmedNonEmptyString.make(trimmedName),
          instructions,
          projectId,
          memoryMode,
          appearance: {
            color,
            ...(emoji.trim() ? { emoji: TrimmedNonEmptyString.make(emoji.trim()) } : {}),
          },
        },
      });
      if (saved._tag !== "Success") {
        setError(gt`Failed to save bot.`);
        return;
      }
      onSaved(saved.value);
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  const handleAddMemory = async () => {
    if (!bot || !newFact.trim()) return;
    try {
      const created = await rememberFact({
        environmentId,
        input: {
          botId: bot.id,
          text: TrimmedNonEmptyString.make(newFact.trim()),
        },
      });
      if (created._tag !== "Success") {
        setError(gt`Failed to save memory.`);
        return;
      }
      setMemories((prev) => [created.value, ...prev.filter((m) => m.id !== created.value.id)]);
      setNewFact("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const handleForgetMemory = async (memoryId: string) => {
    if (!bot) return;
    try {
      await forgetFact({
        environmentId,
        input: { botId: bot.id, id: TrimmedNonEmptyString.make(memoryId) },
      });
      setMemories((prev) => prev.filter((m) => m.id !== memoryId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const handleRemove = async () => {
    if (!bot) return;
    setSaving(true);
    try {
      await removeBot({ environmentId, input: { botId: bot.id } });
      onRemoved?.();
      onOpenChange(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{bot ? gt`Bot: ${{ name: bot.name }}` : gt`New Bot`}</DialogTitle>
          <DialogDescription>
            {gt`A bot is a permanent assistant chat with its own instructions and memory.`}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-4">
            {error ? <p className="text-xs text-destructive">{error}</p> : null}

            <div className="grid grid-cols-[1fr_84px] gap-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">{gt`Name`}</label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={gt`e.g. Release helper`}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">{gt`Emoji`}</label>
                <Input
                  value={emoji}
                  onChange={(e) => setEmoji(e.target.value)}
                  placeholder="🤖"
                  maxLength={4}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">{gt`Color`}</label>
              <div className="flex flex-wrap gap-1.5">
                {BOT_COLOR_IDS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`size-5 rounded-full ${COLOR_SWATCH[c]} ${
                      color === c
                        ? "ring-2 ring-foreground ring-offset-2 ring-offset-background"
                        : ""
                    }`}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">{gt`Instructions`}</label>
              <Textarea
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={gt`Describe this bot's role, style, and responsibilities...`}
                rows={4}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">{gt`Memory Mode`}</label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant={memoryMode === "tix" ? "default" : "outline"}
                  onClick={() => setMemoryMode("tix")}
                >
                  {gt`Tix Memory`}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={memoryMode === "agent" ? "default" : "outline"}
                  onClick={() => setMemoryMode("agent")}
                >
                  {gt`Managed by Agent`}
                </Button>
              </div>
            </div>

            {bot ? (
              <div className="space-y-2 border-t border-border/60 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    {gt`Memory (${{ count: memories.length }})`}
                  </span>
                </div>
                <div className="flex gap-1.5">
                  <Input
                    value={newFact}
                    onChange={(e) => setNewFact(e.target.value)}
                    placeholder={gt`Add a fact for this bot to remember...`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleAddMemory();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleAddMemory()}
                  >
                    <PlusIcon className="size-3.5" />
                  </Button>
                </div>
                <div className="max-h-40 space-y-1 overflow-y-auto">
                  {memories.length === 0 ? (
                    <p className="text-xs text-muted-foreground/70">{gt`No saved facts yet.`}</p>
                  ) : (
                    memories.map((mem) => (
                      <div
                        key={mem.id}
                        className="flex items-start justify-between gap-2 rounded-md border border-border/50 px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="mr-1.5 rounded bg-muted px-1 py-0.5 text-3xs text-muted-foreground">
                            {mem.owner}
                          </span>
                          <span className="break-words">{mem.text}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleForgetMemory(mem.id)}
                          className="shrink-0 text-muted-foreground hover:text-destructive"
                          aria-label={gt`Delete memory`}
                        >
                          <Trash2Icon className="size-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter>
          {bot ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={saving}
              onClick={() => void handleRemove()}
            >
              {gt`Remove Bot`}
            </Button>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>
              {gt`Cancel`}
            </Button>
            <Button type="button" size="sm" disabled={saving} onClick={() => void handleSave()}>
              {bot ? gt`Save` : gt`Create Bot`}
            </Button>
          </div>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
