import type { FeedbackRequestItem } from "@t3tools/client-runtime/feedback-request";
import type { HandoffRequestItem } from "@t3tools/client-runtime/handoff-request";
import type { LinkRequestItem } from "@t3tools/client-runtime/link-request";
import type { SecretRequestItem } from "@t3tools/client-runtime/secret-request";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts/orchestrationV2";

export type PendingRequestItem =
  | SecretRequestItem
  | FeedbackRequestItem
  | HandoffRequestItem
  | LinkRequestItem;

/** A request the user answers in its own card, still open: a secret, a link, a move or feedback. */
export function isPendingRequestItem(
  item: Pick<OrchestrationV2TurnItem, "type">,
): item is PendingRequestItem {
  const request = item as OrchestrationV2TurnItem;
  switch (request.type) {
    case "secret_request":
      return request.secretStatus === "pending";
    case "feedback_request":
      return request.feedbackStatus === "pending";
    case "handoff_request":
      return request.handoffStatus === "pending";
    case "link_request":
      return request.linkStatus === "pending";
    default:
      return false;
  }
}
