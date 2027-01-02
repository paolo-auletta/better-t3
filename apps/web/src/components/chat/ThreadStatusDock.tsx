import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ProviderApprovalDecision } from "@t3tools/contracts/providerPolicy";
import {
  type CaptainCounts,
  type CaptainRequest,
  captainStatus,
  selectCaptainConversation,
} from "@t3tools/client-runtime/state/captain";
import type { ThreadCaptain } from "@t3tools/contracts/orchestrationV2";
import { PUSH_HOOKS_APPROVAL_LABEL } from "@t3tools/client-runtime/state/thread-requests";
import * as Atom from "effect/reactivity/Atom";
import { msg, T, useGT, useMessages } from "gt-react";
import {
  ArrowDownIcon,
  ChevronDownIcon,
  KeyRoundIcon,
  LinkIcon,
  MessageSquareIcon,
  MonitorUpIcon,
  ShieldIcon,
  type LucideIcon,
} from "lucide-react";
import { memo, useEffect, useState, type ReactNode, type Ref } from "react";
import { cn } from "~/lib/utils";
import type { PendingApproval } from "../../session-logic";
import {
  useTimelineVisibleTurnItems,
  useQuietThreadVisibleTurnItemsValue,
} from "../../state/entities";
import { childThreadApprovalsAtom, captainRequestsAtom } from "../../state/threads";
import { ApprovalRequestBody } from "./ApprovalRequestBody";
import { CaptainRequests } from "./CaptainRequests";
import { CaptainStatusLine } from "./CaptainStatusLine";
import { ChildThreadApprovals } from "./ChildThreadApprovals";
import { ComposerPendingApprovalActions } from "./ComposerPendingApprovalActions";
import { FeedbackRequestCard } from "./FeedbackRequestCard";
import { HandoffRequestCard } from "./HandoffRequestCard";
import { LinkRequestCard } from "./LinkRequestCard";
import type { PendingRequestItem } from "./pendingRequestItems";
import { SecretRequestCard } from "./SecretRequestCard";
import { measureDock, StatusDockCard } from "./StatusDockCard";
import { selectPendingRequestItems } from "./threadSelections";
import { APPROVAL_PRESENTATION } from "./TimelinePendingApprovalRow";
import { ThreadDockActivityFace, type ThreadDockActivity } from "./ThreadDockActivity";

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

/** What the pill needs to speak for a captain: its threads' requests, and how they are doing. */
interface DockCaptain {
  readonly threadRef: ScopedThreadRef;
  /** Null while its activity shows, or before the thread loaded. */
  readonly work: {
    readonly captain: ThreadCaptain;
    readonly sending: boolean;
    readonly working: boolean;
    readonly counts: CaptainCounts;
  } | null;
  readonly onOpenThread: (thread: ScopedThreadRef) => void;
  readonly onAskCaptain: (thread: ScopedThreadRef, title: string) => void;
  readonly onShowActivity: () => void;
}

const NO_CAPTAIN_REQUEST_ATOM = Atom.make<ReadonlyArray<CaptainRequest>>([]);

/** What the pill shows. It stays as it was while the pill fades out. */
const DockFace = memo(
  function DockFace({ children }: { readonly children: ReactNode; readonly leaving: boolean }) {
    return children;
  },
  (_shown, next) => next.leaving,
);

/**
 * The one place above the composer that says what the thread is doing: a pill while it works, and
 * a card when it waits for the user, in one frame that turns from one into the next. One thing shows at a time, the most blocking first; a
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
  captain = null,
  scroll,
}: {
  environmentId: EnvironmentId;
  threadRef: ScopedThreadRef | null;
  questionHostRef: Ref<HTMLDivElement>;
  /** Where the composer puts its own news, which takes turns with the rest in the one pill. */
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
  captain?: DockCaptain | null;
  /** Set while the end of the timeline is out of view; the summary names what waits there. */
  scroll: { readonly summary: string | null; readonly onClick: () => void } | null;
}) {
  const m = useMessages();
  const gt = useGT();
  const childApprovals = useAtomValue(childThreadApprovalsAtom(threadRef));
  const requestItems = useQuietThreadVisibleTurnItemsValue(threadRef, selectPendingRequestItems);
  const captainAsks = useAtomValue(
    captain === null ? NO_CAPTAIN_REQUEST_ATOM : captainRequestsAtom(captain.threadRef),
    (requests) => requests.length > 0,
  );
  const captainWork = captain?.work ?? null;
  const captainRows = useTimelineVisibleTurnItems(captainWork === null ? null : threadRef);
  const captainNow =
    captainWork === null
      ? null
      : captainStatus(
          {
            ...captainWork,
            rows: captainRows,
            shown: selectCaptainConversation(captainRows, captainWork.captain),
          },
          m,
        );
  const [closedKey, setClosedKey] = useState<string | null>(null);
  const [approval] = approvals;
  const [request] = requestItems;
  const position = (count: number) => (count > 1 ? `1/${count}` : null);

  // Only celebrate a run seen live: opening an old thread must not bring back its result.
  const [liveRunId, setLiveRunId] = useState<string | null>(null);
  if (activity?.working && activity.runId !== null && activity.runId !== liveRunId) {
    setLiveRunId(activity.runId);
  }
  const finished =
    activity !== null &&
    !activity.working &&
    activity.background === null &&
    activity.completed &&
    activity.runId === liveRunId;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the timer retires a finished run's summary
  useEffect(() => {
    if (!finished) return;
    const timer = window.setTimeout(() => setLiveRunId(null), 12_000);
    return () => window.clearTimeout(timer);
  }, [finished]);
  const hasSummary = finished && (activity.changes !== null || activity.agents.length > 0);

  let content: ReactNode = null;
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
  } else if (captain && captainAsks) {
    content = (
      <CaptainRequests
        threadRef={captain.threadRef}
        onOpenThread={captain.onOpenThread}
        onAskCaptain={captain.onAskCaptain}
      />
    );
  } else if (captain && captainNow) {
    content = <CaptainStatusLine status={captainNow} onShowActivity={captain.onShowActivity} />;
  } else if (!captain && childApprovals.length > 0) {
    content = <ChildThreadApprovals approvals={childApprovals} onOpenThread={onOpenThread} />;
  } else if (activity && (activity.working || activity.background !== null || hasSummary)) {
    content = (
      <ThreadDockActivityFace
        key={activity.runId}
        activity={activity}
        environmentId={environmentId}
        threadRef={threadRef}
        done={!activity.working && activity.background === null}
      />
    );
  }

  const paired = hasQuestion || content !== null;
  const visible = paired || scroll !== null;
  const scrollLabel = [gt`Scroll to end`, scroll?.summary].filter(Boolean).join(", ");
  if (!paired && scroll) {
    content = (
      <div data-thread-status="scroll" data-activity="summary">
        <button
          type="button"
          data-activity="main"
          data-scroll-to-end="true"
          onPointerDown={(event) => event.preventDefault()}
          onClick={scroll.onClick}
        >
          <ChevronDownIcon aria-hidden />
          <span className="truncate">{scrollLabel}</span>
        </button>
      </div>
    );
  }
  const [faded, setFaded] = useState(true);
  if (visible && faded) setFaded(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drops the held face once the fade is over; no event fires when motion is off
  useEffect(() => {
    if (visible || faded) return;
    const timer = window.setTimeout(() => setFaded(true), 160);
    return () => window.clearTimeout(timer);
  }, [visible, faded]);

  return (
    <div
      data-thread-status-dock="true"
      className={cn(
        "pointer-events-none",
        floating ? "absolute inset-x-0 bottom-full" : "relative",
      )}
    >
      <div data-activity="anchor">
        <div
          data-activity="frame"
          data-visible={visible ? "" : undefined}
          data-paired={paired ? "" : undefined}
          data-scroll={scroll ? "" : undefined}
        >
          <div ref={measureDock} data-activity="inner">
            <div ref={questionHostRef} />
            <div data-dock-face="">
              <DockFace leaving={!visible && !faded}>{content}</DockFace>
            </div>
            <div ref={noticeHostRef} data-dock-notice-host="" />
            <div ref={speechHostRef} />
          </div>
          <button
            type="button"
            data-activity="arrow"
            aria-label={scrollLabel}
            disabled={!scroll}
            onPointerDown={(event) => event.preventDefault()}
            onClick={scroll?.onClick}
          >
            <ArrowDownIcon aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
