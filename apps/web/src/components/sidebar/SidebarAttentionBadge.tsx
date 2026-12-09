import { useAtomValue } from "@effect/atom-react";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";
import { isShownUnderParent } from "@t3tools/client-runtime/state/threads";
import { part, plural, useGT } from "gt-react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { cn } from "../../lib/utils";
import { environmentThreadShells } from "../../state/threads";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";

/** Most urgent first; the badge takes the color of the first kind with any threads. */
const KINDS = ["approval", "input", "request", "failed", "done"] as const;
type AttentionKind = (typeof KINDS)[number];

export type SidebarAttention = Readonly<Record<AttentionKind, number>> & {
  readonly total: number;
  readonly kind: AttentionKind | null;
};

/** Matches the sidebar rows' status colors, as fills. */
const FILL: Record<AttentionKind, string> = {
  approval: "bg-warning",
  input: "bg-indigo-500",
  request: "bg-guest",
  failed: "bg-error",
  done: "bg-success",
};

/**
 * Threads the sidebar would flag for you: waiting on an approval, an answer or a guest request,
 * or finished (or failed) since you last opened them. Snoozed, settled and nested threads stay
 * quiet there, so they do here too.
 */
export function useSidebarAttention(): SidebarAttention {
  const threads = useAtomValue(environmentThreadShells.quietThreadShellsAtom);
  const delegatedUnderParent = useAtomValue(environmentThreadShells.delegatedUnderParentAtom);
  const localVisits = useUiStateStore((state) => state.threadLastVisitedAtById);
  const now = useNowMinute();
  const counts: Record<AttentionKind, number> = {
    approval: 0,
    input: 0,
    request: 0,
    failed: 0,
    done: 0,
  };
  for (const thread of threads) {
    const ref = { environmentId: thread.environmentId, threadId: thread.id };
    if (
      thread.archivedAt !== null ||
      thread.settledOverride === "settled" ||
      effectiveSnoozed(thread, { now }) ||
      isShownUnderParent(ref, thread.lineage, delegatedUnderParent)
    ) {
      continue;
    }
    const lastVisitedAt = resolveThreadLastVisitedAt(
      thread.lastVisitedAt,
      localVisits[threadKey(ref)],
    );
    const status = resolveThreadListRowStatus({ ...thread, lastVisitedAt });
    if (
      status === "approval" ||
      status === "input" ||
      status === "request" ||
      status === "failed"
    ) {
      counts[status] += 1;
    } else if (hasUnseenCompletion({ ...thread, lastVisitedAt })) {
      counts.done += 1;
    }
  }
  const total = KINDS.reduce((sum, kind) => sum + counts[kind], 0);
  return { ...counts, total, kind: KINDS.find((kind) => counts[kind] > 0) ?? null };
}

/** "1 needs approval, 2 finished": what the badge counts, for its tooltip and label. */
export function useSidebarAttentionSummary(attention: SidebarAttention): string | null {
  const gt = useGT();
  if (attention.total === 0) return null;
  const parts: Array<string> = [];
  if (attention.approval > 0) {
    parts.push(gt`${{ count: attention.approval }} awaiting approval`);
  }
  if (attention.input > 0) {
    parts.push(
      gt`${plural(
        { count: attention.input },
        {
          one: part`${{ count: attention.input }} needs your input`,
          other: part`${{ count: attention.input }} need your input`,
        },
      )}`,
    );
  }
  if (attention.request > 0) {
    parts.push(gt`${{ count: attention.request }} with a guest request`);
  }
  if (attention.failed > 0) parts.push(gt`${{ count: attention.failed }} failed`);
  if (attention.done > 0) parts.push(gt`${{ count: attention.done }} finished`);
  return parts.join(", ");
}

/** A count on the corner of the sidebar toggle, so a collapsed sidebar still tells you. */
export function SidebarAttentionBadge({ attention }: { attention: SidebarAttention }) {
  if (attention.kind === null) return null;
  return (
    <span
      // A new count replays the entrance, so each thread that comes in draws the eye once.
      key={attention.total}
      aria-hidden="true"
      data-sidebar-attention={attention.kind}
      className={cn(
        "pointer-events-none absolute -top-0.5 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 font-semibold text-3xs text-white tabular-nums leading-none ring-2 ring-background motion-safe:animate-step-in",
        FILL[attention.kind],
      )}
    >
      {attention.total > 9 ? "9+" : attention.total}
    </span>
  );
}
