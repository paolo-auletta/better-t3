import type { OrchestrationV2ModelSwitch } from "@t3tools/contracts/orchestrationV2";
import type { OrchestrationV2Subagent } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";

const ACTIVE_SUBAGENT_STATUSES = new Set<OrchestrationV2Subagent["status"]>([
  "pending",
  "running",
  "waiting",
]);

/** Claude can reuse resumed agent ids. Active agents supersede outcomes; settled agents must start after notification. */
export function subagentResumedSince(
  agent: Pick<OrchestrationV2Subagent, "status" | "startedAt">,
  notifiedAt: string,
): boolean {
  if (ACTIVE_SUBAGENT_STATUSES.has(agent.status)) return true;
  if (agent.startedAt === null) return false;
  const notifiedAtMillis = Date.parse(notifiedAt);
  return (
    !Number.isNaN(notifiedAtMillis) && DateTime.toEpochMillis(agent.startedAt) > notifiedAtMillis
  );
}

/** A new model or account gets its own row; a new effort alone stays a note under the message. */
export const switchesModelOrAccount = (
  modelSwitch: OrchestrationV2ModelSwitch | undefined,
): modelSwitch is OrchestrationV2ModelSwitch =>
  modelSwitch !== undefined &&
  (modelSwitch.from.model !== modelSwitch.to.model ||
    modelSwitch.from.instanceId !== modelSwitch.to.instanceId);
