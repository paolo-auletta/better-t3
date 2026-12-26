import {
  CHATGPT_USAGE_URL,
  collectHttpQuotaSources,
  collectLimitAccounts,
  collectLimitPools,
  remainingPercent,
  usageLimitDisplayPercent,
} from "@t3tools/shared/usageLimits";
import {
  collectExternalUsageLinks,
  collectLimitNotices,
  formatResetsIn,
} from "@t3tools/shared/usageLimitsCopy";
import type { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { T, useGT, useMessages } from "gt-react";
import { AlertTriangleIcon, ExternalLinkIcon, InfoIcon } from "lucide-react";
import { useRef, useState } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { ensureLocalApi } from "../../localApi";
import { UsageMeter } from "../chat/UsageMeter";
import { OpenAI } from "../Icons";
import { Alert, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";
import { Popover, PopoverCreateHandle, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  ActiveSegmentPopover,
  type LimitPresentations,
  SegmentPopoverContext,
  type SegmentPayload,
} from "./UsageLimitAccount";
import { UsageLimitGauge } from "./UsageLimitGauge";
import { UsageLimitSchedule } from "./UsageLimitSchedule";
import type { UsageLimitsView } from "./usagePagePreferences";

type ExternalUsageLink = ReturnType<typeof collectExternalUsageLinks>[number];

function ExternalUsageMessage({ link }: { readonly link: ExternalUsageLink }) {
  return link.url === CHATGPT_USAGE_URL ? (
    <T>
      T3 Code cannot show limits for ChatGPT connections. View your usage in ChatGPT, or use a Codex
      CLI subscription login to see limits here.
    </T>
  ) : (
    (link.message ?? null)
  );
}

function ManageUsageButton({ link }: { readonly link: ExternalUsageLink }) {
  const gt = useGT();
  return (
    <Button
      variant="ghost-muted"
      size="xs"
      onClick={() => void ensureLocalApi().shell.openExternal(link.url)}
    >
      {gt`Manage usage`}
      <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
    </Button>
  );
}

/** A provider that already has limit bars keeps its external usage note behind an info button. */
function ExternalUsageInfo({ link }: { readonly link: ExternalUsageLink }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        render={<Button size="icon-micro" variant="ghost-muted" aria-label={link.label} />}
      >
        <InfoIcon className="size-3.5" />
      </PopoverTrigger>
      <PopoverPopup
        side="bottom"
        align="start"
        width="md"
        padding="compact"
        aria-label={link.label}
      >
        <div className="flex flex-col items-start gap-1.5 text-xs">
          <p className="text-foreground">
            <ExternalUsageMessage link={link} />
          </p>
          <p className="break-words text-muted-foreground">{link.accounts.join(", ")}</p>
          <span className="-ms-2">
            <ManageUsageButton link={link} />
          </span>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export function UsageLimitsPooled({
  presentations,
  now,
  view = "gauges",
  onViewChange,
}: {
  readonly presentations: LimitPresentations;
  readonly now: number;
  readonly view?: UsageLimitsView;
  readonly onViewChange?: (view: UsageLimitsView) => void;
}) {
  const showUsed = useClientSettings((settings) => settings.usageLimitsShowUsed);
  const gt = useGT();
  const m = useMessages();
  const [segmentPopover] = useState(() => PopoverCreateHandle<SegmentPayload>());
  const segmentPopoverActions = useRef<PopoverPrimitive.Root.Actions | null>(null);
  const pools = collectLimitPools(collectLimitAccounts(presentations), now);
  const quotaSources = collectHttpQuotaSources(presentations);
  const notices = collectLimitNotices(presentations, m);
  const externalLinks = collectExternalUsageLinks(presentations, m);
  const unplacedLinks = externalLinks.filter(
    (link) => !pools.some((pool) => pool.driver === link.driver),
  );
  return (
    <div className="flex flex-col gap-10">
      {pools.length === 0 &&
      notices.length === 0 &&
      externalLinks.length === 0 &&
      quotaSources.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          <T>No provider on the selected environments reports subscription limits.</T>
        </p>
      ) : null}
      <SegmentPopoverContext value={segmentPopover}>
        {pools.length > 0 ? (
          <section className="flex flex-col gap-5">
            <div className="flex min-h-8 items-center justify-between gap-3">
              <p className="hidden min-w-0 text-xs text-muted-foreground @lg/usage-page:block">
                {view === "schedule"
                  ? gt`Next reset first. The marks show the time left in each window`
                  : gt`One ring per window, one arc per account. The marks show the time left`}
              </p>
              {onViewChange ? (
                <ToggleGroup
                  className="ms-auto"
                  aria-label={gt`Limits view`}
                  variant="segmented"
                  value={[view]}
                  onValueChange={(next) => {
                    const value = next[0];
                    if (value === "gauges" || value === "schedule") onViewChange(value);
                  }}
                >
                  <Toggle value="gauges">{gt`Gauges`}</Toggle>
                  <Toggle value="schedule">{gt`Schedule`}</Toggle>
                </ToggleGroup>
              ) : null}
            </div>
            {view === "schedule" ? (
              <UsageLimitSchedule pools={pools} now={now} />
            ) : (
              <div
                className={cn(
                  "grid gap-4 @2xl/usage-page:grid-cols-2",
                  pools.length > 2 && "@5xl/usage-page:grid-cols-3",
                )}
              >
                {pools.map((pool) => (
                  <UsageLimitGauge
                    key={pool.driver}
                    pool={pool}
                    now={now}
                    aside={externalLinks
                      .filter((link) => link.driver === pool.driver)
                      .map((link) => (
                        <ExternalUsageInfo key={`${link.driver}:${link.url}`} link={link} />
                      ))}
                  />
                ))}
              </div>
            )}
          </section>
        ) : null}
      </SegmentPopoverContext>
      <Popover handle={segmentPopover} actionsRef={segmentPopoverActions}>
        {({ payload }) =>
          payload ? (
            <ActiveSegmentPopover
              handle={segmentPopover}
              actions={segmentPopoverActions}
              payload={payload}
              pools={pools}
              presentations={presentations}
              now={now}
              // Beside a dial's row, so neither the dial nor the next account is covered.
              side={view === "gauges" ? "right" : "top"}
            />
          ) : null
        }
      </Popover>
      {quotaSources.map((source) => (
        <section key={source.key} className="space-y-3 rounded-xl border p-4">
          <h2 className="text-sm font-medium">{source.label}</h2>
          {source.quotaAccounts?.map((account) => (
            <div key={account.id} className="space-y-1">
              <h3 className="text-sm font-medium">{account.label}</h3>
              {account.windows.map((window) => {
                const remaining = remainingPercent(window);
                const reset = formatResetsIn(window, now, m);
                return (
                  <div
                    key={window.id}
                    className="grid gap-y-1.5 py-1 text-sm text-muted-foreground"
                  >
                    <div className="flex justify-between gap-3">
                      <span>{window.label}</span>
                      <span>
                        {showUsed
                          ? gt`${{ used: usageLimitDisplayPercent(remaining, true) }}% used`
                          : gt`${{ remaining }}% left`}
                        {reset ? ` · ${reset}` : ""}
                      </span>
                    </div>
                    <span
                      aria-hidden
                      className="relative h-5 overflow-hidden rounded-md bg-muted md:h-8"
                    >
                      <UsageMeter fill={usageLimitDisplayPercent(remaining, showUsed)} track />
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      ))}
      {unplacedLinks.map((link) => (
        <section
          key={`${link.driver}:${link.url}`}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {link.url === CHATGPT_USAGE_URL ? (
              <OpenAI className="size-5 shrink-0" aria-hidden="true" />
            ) : null}
            <div className="min-w-0 space-y-1">
              <h2 className="text-sm font-medium">{link.label}</h2>
              <p className="text-xs break-words text-muted-foreground">
                {link.accounts.join(", ")}
              </p>
              <p className="max-w-xl text-xs text-muted-foreground empty:hidden">
                <ExternalUsageMessage link={link} />
              </p>
            </div>
          </div>
          <ManageUsageButton link={link} />
        </section>
      ))}
      <LimitNotices notices={notices} />
    </div>
  );
}

function LimitNotices({ notices }: { readonly notices: readonly string[] }) {
  if (notices.length === 0) return null;
  return (
    <Alert variant="warning" controlAlignment="first-line">
      <AlertTriangleIcon />
      {notices.map((notice) => (
        <AlertTitle key={notice} className="break-words">
          {notice}
        </AlertTitle>
      ))}
    </Alert>
  );
}
