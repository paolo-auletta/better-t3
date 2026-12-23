import {
  fullAccessOverrideExplanation,
  PUSH_HOOKS_APPROVAL_QUESTION,
} from "@t3tools/client-runtime/state/thread-requests";
import { useMessages } from "gt-react";
import type { ReactNode } from "react";
import type { PendingApproval } from "../../session-logic";
import { ApprovalText } from "./ApprovalText";
import { PushHooksApprovalDetails } from "./PushHooksApprovalDetails";

/** What an approval asks for and its answers, as they show above the composer. */
export function ApprovalRequestBody({
  approval,
  detailLabel,
  unavailable,
  children,
}: {
  approval: PendingApproval;
  detailLabel: string;
  /** Said instead of the answers when the agent that asked is gone. */
  unavailable: ReactNode;
  children: ReactNode;
}) {
  const m = useMessages();
  const { pushHooks } = approval;
  return (
    <div className="flex min-w-0 flex-col gap-3 p-3 text-xs">
      <div className="flex min-w-0 flex-col gap-1.5 px-1.5 pt-1">
        {pushHooks ? (
          <>
            <span className="text-sm select-text! wrap-anywhere">
              {m(PUSH_HOOKS_APPROVAL_QUESTION)}
            </span>
            <PushHooksApprovalDetails pushHooks={pushHooks} />
          </>
        ) : (
          <ApprovalText
            text={approval.detail || detailLabel}
            label={detailLabel}
            {...(approval.requestKind === "command" ? {} : { className: "font-sans" })}
          />
        )}
        {approval.appName ? (
          <p className="text-muted-foreground wrap-anywhere">{approval.appName}</p>
        ) : null}
        {approval.reason ? (
          <p className="text-muted-foreground select-text wrap-anywhere">{approval.reason}</p>
        ) : null}
        {approval.fullAccessOverride ? (
          <p className="text-muted-foreground">
            {fullAccessOverrideExplanation(approval.fullAccessOverride, m)}
          </p>
        ) : null}
      </div>
      {approval.responseCapability === "live" ? (
        <div className="flex min-w-0 items-center gap-1.5 [&>button:not([aria-haspopup])]:min-w-0 [&>button:not([aria-haspopup])]:flex-1">
          {children}
        </div>
      ) : (
        <p className="px-1.5 text-warning-foreground">{unavailable}</p>
      )}
    </div>
  );
}
