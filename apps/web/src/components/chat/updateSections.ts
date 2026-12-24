import { RunId } from "@t3tools/contracts/baseSchemas";
import {
  isSubstantiveReply,
  TURN_FOLD_CLASSIFICATION_TEXT_MAX_CHARS,
} from "@t3tools/shared/turnFoldReplies";
import type { TimelineEntry } from "../../session-logic";
import { timelineEntryRunId } from "./MessagesTimeline.logic";

type AssistantEntry = Extract<TimelineEntry, { kind: "message" }>;

/** One reply the agent gave on its way to its latest one, with the work that led to it. */
export interface TimelineUpdate {
  readonly id: string;
  readonly entries: ReadonlyArray<TimelineEntry>;
  readonly reply: AssistantEntry;
}

/** Everything the agent did after one message of the user, when that took more than one reply. */
export interface UpdateSection {
  /** The message the agent is answering, when it is loaded. */
  readonly prompt: TimelineEntry | undefined;
  readonly entries: ReadonlyArray<TimelineEntry>;
  /** Replies a newer one took the place of, oldest first. */
  readonly earlier: ReadonlyArray<TimelineUpdate>;
  readonly runs: ReadonlyArray<{ runId: RunId | null; entries: ReadonlyArray<TimelineEntry> }>;
  readonly isLast: boolean;
}

export const updateGroupId = (updateId: string) => `update:${updateId}`;

function entryRunId(entry: TimelineEntry): RunId | null {
  return entry.kind === "event" ? entry.projectedItem.item.runId : timelineEntryRunId(entry);
}

function isReply(entry: TimelineEntry): entry is AssistantEntry {
  return (
    entry.kind === "message" &&
    entry.message.role === "assistant" &&
    entry.message.text.trim() !== ""
  );
}

/**
 * Whether a run only reports on work from before the user's message. Its reply says nothing about
 * that message, so it does not take the place of the answer to it.
 */
function reportsOlderWork(
  runId: RunId | null,
  runEntries: ReadonlyArray<TimelineEntry>,
  section: { agentIds: ReadonlySet<string>; runIds: ReadonlySet<RunId | null> },
  commandLaunches: ReadonlyMap<RunId, ReadonlySet<RunId>>,
): boolean {
  const notices = runEntries.flatMap((entry) => {
    const item = entry.kind === "work" ? entry.entry.projectedItem?.item : undefined;
    return item?.type === "notification" ? [item.source] : [];
  });
  if (notices.length === 0) return false;
  return notices.every((source) => {
    if (source.kind === "delegated_task") {
      return !source.taskIds.some((id) => section.agentIds.has(id));
    }
    if (source.kind === "subagent") {
      return source.childThreadId != null && !section.agentIds.has(source.childThreadId);
    }
    const launches = runId === null ? undefined : commandLaunches.get(runId);
    return (
      source.kind === "command" &&
      launches !== undefined &&
      launches.size > 0 &&
      ![...launches].some((launch) => section.runIds.has(launch))
    );
  });
}

/**
 * Subagents and background commands wake the agent once each, and every wake ends in a reply of
 * its own. Only the newest one stays in view.
 */
export function deriveUpdateSections(
  timelineEntries: ReadonlyArray<TimelineEntry>,
  commandLaunches: ReadonlyMap<RunId, ReadonlySet<RunId>>,
): ReadonlyArray<UpdateSection> {
  const starts = timelineEntries.flatMap((entry, index) =>
    entry.kind === "message" && entry.message.role === "user" ? [index] : [],
  );
  const sections: UpdateSection[] = [];
  for (const start of [-1, ...starts]) {
    const end = starts.find((index) => index > start) ?? timelineEntries.length;
    const entries = timelineEntries.slice(start + 1, end);
    if (entries.filter(isReply).length < 2) continue;

    const byRun = new Map<RunId | null, TimelineEntry[]>();
    let runId: RunId | null = null;
    for (const entry of entries) {
      runId = entryRunId(entry) ?? runId;
      const run = byRun.get(runId);
      if (run) run.push(entry);
      else byRun.set(runId, [entry]);
    }
    const agentIds = new Set<string>();
    for (const entry of entries) {
      if (entry.kind !== "event" || entry.projectedItem.item.type !== "subagent") continue;
      const { item } = entry.projectedItem;
      agentIds.add(item.subagentId);
      if (item.childThreadId) agentIds.add(item.childThreadId);
    }
    const launched = { agentIds, runIds: new Set(byRun.keys()) };
    const updates: TimelineUpdate[] = [];
    let direct: number | undefined;
    // A wake that ended without a reply belongs to the update after it.
    let pending: TimelineEntry[] = [];
    for (const [id, runEntries] of byRun) {
      const reply = runEntries.findLast(isReply);
      pending.push(...runEntries);
      if (!reply) continue;
      if (updates.length > 0 && reportsOlderWork(id, runEntries, launched, commandLaunches)) {
        direct ??= updates.length - 1;
      }
      updates.push({ id: pending[0]!.id, entries: pending, reply });
      pending = [];
    }
    if (updates.length < 2) continue;
    const latest = updates.length - 1;
    const answered = updates.findLastIndex((update) => isSubstantiveReply(update.reply.message));
    // A long report stays beside the short note that follows it. Anything less gives way, once the
    // reply being written has said something.
    const stays =
      answered !== -1 &&
      (updates[latest]!.reply.message.streaming ||
        updates[answered]!.reply.message.text.trim().length >=
          TURN_FOLD_CLASSIFICATION_TEXT_MAX_CHARS);
    const current = stays ? answered : latest;
    sections.push({
      prompt: timelineEntries[start],
      entries,
      earlier: updates.filter(
        (_, index) => index !== current && index !== latest && index !== direct,
      ),
      runs: [...byRun].map(([id, runEntries]) => ({ runId: id, entries: runEntries })),
      isLast: end === timelineEntries.length,
    });
  }
  return sections;
}

/** The first sentence of a reply as plain text, to name it on one line. */
export function updateHeadline(markdown: string): string {
  const line =
    markdown
      .split("\n")
      .map((text) => text.trim())
      .find((text) => /[\p{L}\p{N}]/u.test(text) && !text.startsWith("```")) ?? "";
  const plain = line
    .replace(/^(?:#{1,6}|>|[-*+]|\d+[.)])\s+/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*`]+|~~|(?<!\w)_+|_+(?!\w)/g, "")
    .trim();
  return /^.+?[.!?](?=\s|$)/u.exec(plain)?.[0] ?? plain;
}
