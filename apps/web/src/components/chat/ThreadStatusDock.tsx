import { useAtomValue } from "@effect/atom-react";
import type {
  EnvironmentId,
  ProviderApprovalDecision,
  RuntimeRequestId,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { PUSH_HOOKS_APPROVAL_LABEL } from "@t3tools/client-runtime/state/thread-requests";
import { msg, T, useMessages } from "gt-react";
import {
  KeyRoundIcon,
  LinkIcon,
  MessageSquareIcon,
  MonitorUpIcon,
  ShieldIcon,
  type LucideIcon,
} from "lucide-react";
import { useState, type Ref } from "react";
import type { MessageResolver } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import { tickTextContent } from "~/lib/tickTextContent";
import type { PendingApproval } from "../../session-logic";
import { useQuietThreadVisibleTurnItemsValue } from "../../state/entities";
import { childThreadApprovalsAtom } from "../../state/threads";
import { ApprovalRequestBody } from "./ApprovalRequestBody";
import { ChildThreadApprovals } from "./ChildThreadApprovals";
import { ComposerPendingApprovalActions } from "./ComposerPendingApprovalActions";
import { FeedbackRequestCard } from "./FeedbackRequestCard";
import { HandoffRequestCard } from "./HandoffRequestCard";
import { LinkRequestCard } from "./LinkRequestCard";
import type { PendingRequestItem } from "./pendingRequestItems";
import { SecretRequestCard } from "./SecretRequestCard";
import { StatusDockCard, StatusDockPill } from "./StatusDockCard";
import { selectPendingRequestItems } from "./threadSelections";
import { APPROVAL_PRESENTATION } from "./TimelinePendingApprovalRow";
import { formatWorkingTimerNow } from "./TimelineWorkGroupRows.logic";
import { TraceSignal } from "./TraceSignal";

/** What the thread is busy with, when it waits on nobody. */
export interface ThreadDockActivity {
  readonly kind: "working" | "compacting" | "setup";
  /** Named instead of "Working", such as the provider that is starting. */
  readonly label: string | null;
  readonly startedAt: string | null;
}

const REQUEST_PRESENTATION = {
  secret_request: { label: msg("Secret needed"), icon: KeyRoundIcon },
  link_request: { label: msg("Link request"), icon: LinkIcon },
  handoff_request: { label: msg("Move request"), icon: MonitorUpIcon },
  feedback_request: { label: msg("Feedback request"), icon: MessageSquareIcon },
} satisfies Record<PendingRequestItem["type"], { label: unknown; icon: LucideIcon }>;

function RequestItemCard({
  environmentId,
  item,
}: {
  environmentId: EnvironmentId;
  item: PendingRequestItem;
}) {
  switch (item.type) {
    case "secret_request":
      return <SecretRequestCard environmentId={environmentId} item={item} visibility="local" />;
    case "link_request":
      return <LinkRequestCard environmentId={environmentId} item={item} visibility="local" />;
    case "handoff_request":
      return <HandoffRequestCard environmentId={environmentId} item={item} visibility="local" />;
    case "feedback_request":
      return <FeedbackRequestCard environmentId={environmentId} item={item} visibility="local" />;
  }
}

function activityLabel(activity: ThreadDockActivity, m: MessageResolver) {
  if (activity.kind === "setup") return m(msg("Setting up worktree"));
  if (activity.kind === "compacting") return m(msg("Compacting"));
  return activity.label ?? m(msg({ context: "the agent is working" })`Working`);
}

/**
 * The one place above the composer that says what the thread is doing: a pill while it works, and
 * a card when it waits for the user. One thing shows at a time, the most blocking first; a
 * pending question comes from the composer, which owns its answers, through `questionHostRef`.
 */
export function ThreadStatusDock({
  environmentId,
  threadRef,
  questionHostRef,
  noticeHostRef,
  speechHostRef,
  floating = false,
  hasQuestion,
  approvals,
  respondingRequestIds,
  canOperateThread,
  onRespondToApproval,
  onOpenThread,
  activity,
}: {
  environmentId: EnvironmentId;
  threadRef: ScopedThreadRef | null;
  questionHostRef: Ref<HTMLDivElement>;
  /** Where the composer puts its own news: notices first, dictation closest to the editor. */
  noticeHostRef: Ref<HTMLDivElement>;
  speechHostRef: Ref<HTMLDivElement>;
  /** Out of the layout, for the centered composer of an empty chat, which must not move. */
  floating?: boolean;
  hasQuestion: boolean;
  approvals: ReadonlyArray<PendingApproval>;
  respondingRequestIds: ReadonlyArray<RuntimeRequestId>;
  canOperateThread: boolean;
  onRespondToApproval: (
    requestId: RuntimeRequestId,
    decision: ProviderApprovalDecision,
  ) => Promise<unknown>;
  onOpenThread: (threadId: ThreadId, environmentId?: EnvironmentId) => void;
  activity: ThreadDockActivity | null;
}) {
  const m = useMessages();
  const childApprovals = useAtomValue(childThreadApprovalsAtom(threadRef));
  const requestItems = useQuietThreadVisibleTurnItemsValue(threadRef, selectPendingRequestItems);
  const [closedKey, setClosedKey] = useState<string | null>(null);
  const [approval] = approvals;
  const [request] = requestItems;
  const position = (count: number) => (count > 1 ? `1/${count}` : null);

  let content = null;
  if (hasQuestion) {
    content = null;
  } else if (approval) {
    const presentation = APPROVAL_PRESENTATION[approval.requestKind];
    const label = m(approval.pushHooks ? PUSH_HOOKS_APPROVAL_LABEL : presentation.label);
    content = (
      <StatusDockCard
        key={approval.requestId}
        open={closedKey !== approval.requestId}
        onOpenChange={(open) => setClosedKey(open ? null : approval.requestId)}
        icon={<ShieldIcon aria-hidden className="text-warning" />}
        label={label}
        position={position(approvals.length)}
      >
        <div role="group" aria-label={label}>
          <ApprovalRequestBody
            approval={approval}
            detailLabel={m(presentation.detailLabel)}
            unavailable={<T>Provider process is gone. Interrupt or restart the run to respond.</T>}
          >
            <ComposerPendingApprovalActions
              environmentId={environmentId}
              requestId={approval.requestId}
              disabled={!canOperateThread}
              isResponding={respondingRequestIds.includes(approval.requestId)}
              canRespond
              options={approval.options}
              onRespondToApproval={onRespondToApproval}
            />
          </ApprovalRequestBody>
        </div>
      </StatusDockCard>
    );
  } else if (request) {
    const { label, icon: Icon } = REQUEST_PRESENTATION[request.type];
    content = (
      <StatusDockCard
        key={request.id}
        wide
        open={closedKey !== request.id}
        onOpenChange={(open) => setClosedKey(open ? null : request.id)}
        icon={<Icon aria-hidden className="text-warning" />}
        label={m(label)}
        position={position(requestItems.length)}
      >
        {/* The request's own card, without its frame: the dock is the frame here. */}
        <div className="p-1.5 *:border-0 *:bg-transparent *:p-0 *:[&>div:last-child]:border-0 *:[&>div:last-child]:bg-transparent">
          <RequestItemCard environmentId={environmentId} item={request} />
        </div>
      </StatusDockCard>
    );
  } else if (childApprovals.length > 0) {
    content = <ChildThreadApprovals approvals={childApprovals} onOpenThread={onOpenThread} />;
  } else if (activity) {
    const { startedAt } = activity;
    content = (
      <StatusDockPill data-thread-status={activity.kind}>
        <TraceSignal pattern={activity.kind === "working" ? "busy" : "wait"} live />
        <span className="min-w-0 truncate">{activityLabel(activity, m)}</span>
        {startedAt ? (
          <span
            key={startedAt}
            ref={tickTextContent(() => formatWorkingTimerNow(startedAt, environmentId, m), true)}
            className="text-muted-foreground tabular-nums"
          />
        ) : null}
      </StatusDockPill>
    );
  }

  return (
    <div
      data-thread-status-dock="true"
      className={cn(
        "group/status-dock pointer-events-none flex flex-col gap-1.5 not-has-[>:not(:empty)]:hidden",
        floating ? "absolute inset-x-0 bottom-full mb-2" : "pb-2",
      )}
    >
      <div ref={noticeHostRef} className="flex flex-col gap-1.5 empty:hidden" />
      <div ref={questionHostRef} className="empty:hidden" />
      {/* Dictation takes the activity pill's place and carries its signal. */}
      {content ? (
        <div className="has-[>[data-thread-status]]:group-has-data-dock-speech/status-dock:hidden">
          {content}
        </div>
      ) : null}
      <div ref={speechHostRef} className="empty:hidden" />
    </div>
  );
}
