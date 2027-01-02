import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ChildThreadApproval } from "@t3tools/client-runtime/state/thread-requests";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { T, useGT, Var } from "gt-react";
import { ShieldIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { ApprovalRequestBody } from "./ApprovalRequestBody";
import { StatusDockCard } from "./StatusDockCard";
import { InlineButton } from "../ui/button";
import { ComposerPendingApprovalActions } from "./ComposerPendingApprovalActions";

/** What a child asks to do and the answers to it, without saying which child. */
export function ChildApprovalBody({
  entry,
  staleNote,
}: {
  entry: Pick<ChildThreadApproval, "thread" | "approval">;
  /** What to do when the session that asked is gone. */
  staleNote?: ReactNode;
}) {
  const canRespond = useEnvironmentScope(entry.thread.environmentId, AuthOrchestrationOperateScope);
  const respond = useAtomCommand(threadEnvironment.respondToApproval, { reportFailure: false });
  const gt = useGT();
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { approval } = entry;
  return (
    <>
      <ApprovalRequestBody
        approval={approval}
        detailLabel={approval.requestKind}
        unavailable={
          staleNote ?? (
            <T>Provider process is gone. Interrupt or restart the child thread to respond.</T>
          )
        }
      >
        <ComposerPendingApprovalActions
          environmentId={entry.thread.environmentId}
          requestId={approval.requestId}
          isResponding={responding}
          canRespond={approval.responseCapability === "live"}
          disabled={!canRespond}
          options={approval.options}
          onRespondToApproval={async (requestId, decision) => {
            if (!canRespond || responding) return;
            setResponding(true);
            setError(null);
            const result = await respond({
              environmentId: entry.thread.environmentId,
              input: { threadId: entry.thread.threadId, requestId, decision },
            });
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const failure = squashAtomCommandFailure(result);
              setError(
                failure instanceof Error
                  ? failure.message
                  : gt`Failed to submit approval decision.`,
              );
            }
            setResponding(false);
            return result;
          }}
        />
      </ApprovalRequestBody>
      {error !== null ? (
        <p role="alert" className="px-4.5 pb-3 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </>
  );
}

function ChildApproval({
  entry,
  position,
  onOpenThread,
}: {
  entry: ChildThreadApproval;
  position: string | null;
  onOpenThread: (threadId: ThreadId, environmentId?: EnvironmentId) => void;
}) {
  const gt = useGT();
  const childLink = (
    <InlineButton onClick={() => onOpenThread(entry.thread.threadId, entry.thread.environmentId)}>
      {entry.title}
    </InlineButton>
  );
  return (
    <StatusDockCard
      defaultOpen
      icon={<ShieldIcon aria-hidden className="text-warning" />}
      label={<T>Child thread approval</T>}
      position={position}
    >
      <section aria-label={gt`Approval from ${{ title: entry.title }}`}>
        <p className="px-4.5 pt-3.5 text-xs text-muted-foreground">
          <T>
            Approval needed from <Var>{childLink}</Var>
          </T>
        </p>
        <ChildApprovalBody entry={entry} />
      </section>
    </StatusDockCard>
  );
}

/** Approvals the threads this one started wait on, one at a time. */
export function ChildThreadApprovals({
  approvals,
  onOpenThread,
}: {
  approvals: ReadonlyArray<ChildThreadApproval>;
  onOpenThread: (threadId: ThreadId, environmentId?: EnvironmentId) => void;
}) {
  const [entry] = approvals;
  if (entry === undefined) return null;
  return (
    <ChildApproval
      key={JSON.stringify([
        entry.thread.environmentId,
        entry.thread.threadId,
        entry.approval.requestId,
      ])}
      entry={entry}
      position={approvals.length > 1 ? `1/${approvals.length}` : null}
      onOpenThread={onOpenThread}
    />
  );
}
