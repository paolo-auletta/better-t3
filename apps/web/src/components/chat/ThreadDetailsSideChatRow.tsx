import type { ModelSelection, ServerProvider } from "@t3tools/contracts";
import { formatModelSelectionEffort } from "@t3tools/client-runtime/state/thread-execution";
import { formatModelSlugName } from "@t3tools/shared/model";
import { useMessages } from "gt-react";
import { CircleAlertFilledIcon } from "../Icons";
import { MessagesSquareIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";

import { shouldShowInstanceBadge, type ProviderInstanceEntry } from "../../providerInstances";
import { RelativeTimeLabel } from "../sidebar/SidebarThreadRow";
import { Spinner } from "../ui/spinner";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import { getTriggerDisplayModelName } from "./providerIconUtils";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import { threadRelationshipStatusLabel } from "./ThreadRelationshipIcon";
import {
  THREAD_DETAILS_PANEL_ITEM_CLASS,
  THREAD_DETAILS_PANEL_ITEM_META_CLASS,
} from "./threadDetailsPanelStyles";

const RUNNING = new Set(["preparing", "starting", "running", "in_progress", "pending", "queued"]);

/** A side chat: its agent and name, over the model it uses and when it last moved. */
export function ThreadDetailsSideChatRow(props: {
  title: string;
  status: string | null;
  modelSelection: ModelSelection | undefined;
  provider: ServerProvider | undefined;
  providerEntries: ReadonlyArray<ProviderInstanceEntry>;
  activityAt: string | null;
  openProps: Partial<ComponentProps<typeof ThreadDetailsControl>>;
}) {
  const m = useMessages();
  const { provider, status, modelSelection } = props;
  const entry = props.providerEntries.find(
    (candidate) => candidate.instanceId === provider?.instanceId,
  );
  const running = status !== null && RUNNING.has(status);
  const failed = status === "failed" || status === "error";
  const waiting = status === "waiting" || status === "blocked";
  const model = provider?.models.find((candidate) => candidate.slug === modelSelection?.model);
  const modelLabel = model
    ? getTriggerDisplayModelName(model, provider?.driver)
    : modelSelection
      ? formatModelSlugName(modelSelection.model)
      : null;
  const effort = modelSelection
    ? formatModelSelectionEffort(modelSelection, provider?.models)
    : null;
  return (
    <li className={cn("list-none", THREAD_DETAILS_PANEL_ITEM_CLASS)}>
      <ThreadDetailsControl size="sm" variant="ghost" part="title" {...props.openProps}>
        {provider ? (
          <ProviderInstanceIcon
            driverKind={provider.driver}
            displayName={entry?.displayName ?? provider.displayName ?? provider.driver}
            accentColor={entry?.accentColor}
            acpRegistryAgentId={entry?.acpRegistryAgentId}
            acpRegistryIconUrl={entry?.acpRegistryIconUrl ?? provider.iconUrl}
            showBadge={entry !== undefined && shouldShowInstanceBadge(entry, props.providerEntries)}
            size="compact"
            iconClassName="size-4 shrink-0"
            className="z-auto mt-px"
          />
        ) : (
          <MessagesSquareIcon className="size-4 shrink-0 text-muted-foreground" />
        )}
        <span
          className="min-w-0 flex-1 truncate text-start leading-4.5"
          dir={textDirection(props.title)}
        >
          {props.title}
        </span>
        {/* Only a state worth acting on or waiting for shows; an idle chat needs no mark. */}
        <span className="flex h-4.5 shrink-0 items-center text-muted-foreground">
          {running ? (
            <Spinner aria-hidden size="xs" />
          ) : failed || waiting ? (
            <CircleAlertFilledIcon
              aria-hidden
              className={cn(
                "size-3.5",
                failed ? "text-error-foreground" : "text-warning-foreground",
              )}
            />
          ) : null}
          <span className="sr-only">{threadRelationshipStatusLabel(status, m)}</span>
        </span>
      </ThreadDetailsControl>
      <div className={cn(THREAD_DETAILS_PANEL_ITEM_META_CLASS, "gap-1.5")}>
        {modelLabel ? (
          <span className="min-w-0 truncate">
            {modelLabel}
            {effort ? <span className="opacity-70"> {effort}</span> : null}
          </span>
        ) : null}
        {props.activityAt ? (
          <span className="ms-auto shrink-0 tabular-nums opacity-70">
            <RelativeTimeLabel timestamp={props.activityAt} />
          </span>
        ) : null}
      </div>
    </li>
  );
}
