import {
  collectLimitAccounts,
  collectLimitPools,
  type LimitPool,
} from "@t3tools/shared/usageLimits";
import { useGT } from "gt-react";
import { BotIcon, CalendarDaysIcon, ChevronDownIcon, SlidersHorizontalIcon } from "lucide-react";

import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { Button } from "../ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import type { LimitPresentations } from "./UsageLimitAccount";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import type { UsageLimitsDetail, UsageLimitsView } from "./usagePagePreferences";

const ALL = "all";
const WINDOWS = ["weekly", "session"] as const;
const CHARTS = ["remaining", "rate"] as const;
const BURN_HOURS = [1, 3, 6, 24] as const;
const FUTURES = ["same", "double", "half", "none"] as const;

interface LimitViewProps {
  readonly view: UsageLimitsView;
  readonly onViewChange: (view: UsageLimitsView) => void;
}

/** Takes the provider filter's place on Limits: one provider or all, each with its accounts. */
export function LimitProviderFilter({
  presentations,
  now,
  selected,
  onSelect,
}: {
  readonly presentations: LimitPresentations;
  readonly now: number;
  readonly selected: LimitPool["driver"] | null;
  readonly onSelect: (driver: LimitPool["driver"] | null) => void;
}) {
  const gt = useGT();
  const pools = collectLimitPools(collectLimitAccounts(presentations), now);
  const nameOf = (driver: LimitPool["driver"]) =>
    providerClients.get(driver)?.label ?? String(driver);
  const current = pools.find(({ driver }) => driver === selected);
  const label = current ? nameOf(current.driver) : gt`All providers`;
  const count = (accounts: number) => (
    <span className="ms-auto ps-4 text-muted-foreground tabular-nums">{accounts}</span>
  );
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="outline" />}
        aria-label={gt`Providers: ${{ label }}`}
        className="min-w-0 max-w-60"
      >
        {current ? (
          <ProviderInstanceIcon
            driverKind={current.driver}
            displayName={label}
            iconClassName="size-4"
          />
        ) : (
          <BotIcon aria-hidden className="size-4" />
        )}
        <span className="hidden min-w-0 truncate @4xl/usage-page:inline">{label}</span>
        <ChevronDownIcon aria-hidden className="size-3 shrink-0 text-muted-foreground/70" />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuRadioGroup
          value={current?.driver ?? ALL}
          onValueChange={(value) =>
            onSelect(pools.find(({ driver }) => driver === value)?.driver ?? null)
          }
        >
          <MenuRadioItem value={ALL} closeOnClick>
            <span className="flex min-w-0 items-center gap-2">
              {gt`All providers`}
              {count(pools.reduce((sum, { accounts }) => sum + accounts.length, 0))}
            </span>
          </MenuRadioItem>
          <MenuSeparator />
          {pools.map(({ driver, accounts }) => (
            <MenuRadioItem key={driver} value={driver} closeOnClick>
              <span className="flex min-w-0 items-center gap-2">
                <ProviderInstanceIcon
                  driverKind={driver}
                  displayName={nameOf(driver)}
                  iconClassName="size-3.5"
                />
                <span className="truncate">{nameOf(driver)}</span>
                {count(accounts.length)}
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

export function useFutureUsageLabels(): Record<UsageLimitsView["future"], string> {
  const gt = useGT();
  return {
    same: gt`Same as now`,
    double: gt`Twice as much`,
    half: gt`Half as much`,
    none: gt`No usage`,
  };
}

/** Whether Limits says what is left in a sentence, or draws and forecasts it. */
export function LimitDetailSwitch({
  detail,
  onDetailChange,
}: {
  readonly detail: UsageLimitsDetail;
  readonly onDetailChange: (detail: UsageLimitsDetail) => void;
}) {
  const gt = useGT();
  return (
    <ToggleGroup
      className="flex-1 @xl/usage-page:flex-none"
      aria-label={gt`Limits view`}
      variant="segmented"
      size="toolbar"
      value={[detail]}
      onValueChange={(next) => {
        const value = next[0];
        if (value === "simple" || value === "detailed") onDetailChange(value);
      }}
    >
      <Toggle value="simple" className="flex-1 @xl/usage-page:flex-none">{gt`Simple`}</Toggle>
      <Toggle value="detailed" className="flex-1 @xl/usage-page:flex-none">{gt`Detailed`}</Toggle>
    </ToggleGroup>
  );
}

/** Stands where the other tabs pick their period. */
export function LimitWindowMenu({ view, onViewChange }: LimitViewProps) {
  const gt = useGT();
  const windows: Record<UsageLimitsView["window"], string> = {
    weekly: gt`Weekly`,
    session: gt`Session`,
  };
  const label = windows[view.window];
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="outline" />}
        aria-label={gt`Limit: ${{ label }}`}
        className="min-w-0 flex-1 justify-start @xl/usage-page:flex-none"
      >
        <CalendarDaysIcon aria-hidden className="size-4" />
        <span className="truncate">{label}</span>
        <ChevronDownIcon aria-hidden className="ms-auto size-3 shrink-0 text-muted-foreground/70" />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuRadioGroup
          value={view.window}
          onValueChange={(window: UsageLimitsView["window"]) => onViewChange({ ...view, window })}
        >
          {WINDOWS.map((window) => (
            <MenuRadioItem key={window} value={window} closeOnClick>
              {windows[window]}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

/** What every chart draws, and what its forecast assumes. */
export function LimitChartMenu({ view, onViewChange }: LimitViewProps) {
  const gt = useGT();
  const futures = useFutureUsageLabels();
  const charts: Record<UsageLimitsView["chart"], string> = {
    remaining: gt`Remaining`,
    rate: gt`Drain rate`,
  };
  const label = charts[view.chart];
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="outline" />}
        aria-label={gt`Chart: ${{ label }}`}
        className="min-w-0"
      >
        <SlidersHorizontalIcon aria-hidden className="size-4" />
        <span className="hidden min-w-0 truncate @7xl/usage-page:inline">{label}</span>
        <ChevronDownIcon aria-hidden className="size-3 shrink-0 text-muted-foreground/70" />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuGroup>
          <MenuGroupLabel>{gt`Chart`}</MenuGroupLabel>
          <MenuRadioGroup
            value={view.chart}
            onValueChange={(chart: UsageLimitsView["chart"]) => onViewChange({ ...view, chart })}
          >
            {CHARTS.map((chart) => (
              <MenuRadioItem key={chart} value={chart}>
                {charts[chart]}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
        <MenuSeparator />
        <MenuGroup>
          <MenuGroupLabel>{gt`Burn rate`}</MenuGroupLabel>
          <MenuRadioGroup
            value={view.burnHours}
            onValueChange={(burnHours: UsageLimitsView["burnHours"]) =>
              onViewChange({ ...view, burnHours })
            }
          >
            {BURN_HOURS.map((hours) => (
              <MenuRadioItem key={hours} value={hours}>
                {gt`Last ${{ hours }}h`}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
        <MenuSeparator />
        <MenuGroup>
          <MenuGroupLabel>{gt`Future usage`}</MenuGroupLabel>
          <MenuRadioGroup
            value={view.future}
            onValueChange={(future: UsageLimitsView["future"]) => onViewChange({ ...view, future })}
          >
            {FUTURES.map((future) => (
              <MenuRadioItem key={future} value={future}>
                {futures[future]}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
