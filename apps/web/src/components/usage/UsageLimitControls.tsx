import {
  collectLimitAccounts,
  collectLimitPools,
  type LimitPool,
} from "@t3tools/shared/usageLimits";
import { useGT } from "gt-react";
import { BotIcon, ChevronDownIcon } from "lucide-react";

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
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import type { LimitPresentations } from "./UsageLimitAccount";
import type { UsageLimitsView } from "./usagePagePreferences";

const ALL = "all";
const BURN_HOURS = [1, 3, 6, 24] as const;
const FUTURES = ["same", "double", "half", "none"] as const;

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

export function LimitControls({
  view,
  onViewChange,
}: {
  readonly view: UsageLimitsView;
  readonly onViewChange: (view: UsageLimitsView) => void;
}) {
  const gt = useGT();
  const future: Record<UsageLimitsView["future"], string> = {
    same: gt`Same as now`,
    double: gt`Twice as much`,
    half: gt`Half as much`,
    none: gt`No usage`,
  };
  const hoursLabel = (hours: number) => gt`${{ hours }}h`;
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
      <ToggleGroup
        aria-label={gt`Chart`}
        value={[view.chart]}
        onValueChange={([chart]) => {
          if (chart === "remaining" || chart === "rate") onViewChange({ ...view, chart });
        }}
      >
        <Toggle value="remaining">{gt`Remaining`}</Toggle>
        <Toggle value="rate">{gt`Drain rate`}</Toggle>
      </ToggleGroup>
      <Menu>
        <MenuTrigger render={<Button variant="outline" size="compact" />} className="ms-auto">
          <span className="text-muted-foreground">{gt`Forecast`}</span>
          <span className="hidden @6xl/usage-page:inline">
            {hoursLabel(view.burnHours)}, {future[view.future]}
          </span>
          <ChevronDownIcon aria-hidden className="size-3 shrink-0 text-muted-foreground/70" />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuGroup>
            <MenuGroupLabel>{gt`Burn rate`}</MenuGroupLabel>
            <MenuRadioGroup
              aria-label={gt`Hours the burn rate averages over`}
              value={view.burnHours}
              onValueChange={(burnHours: UsageLimitsView["burnHours"]) =>
                onViewChange({ ...view, burnHours })
              }
            >
              {BURN_HOURS.map((hours) => (
                <MenuRadioItem key={hours} value={hours}>
                  {hoursLabel(hours)}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>
          <MenuSeparator />
          <MenuGroup>
            <MenuGroupLabel>{gt`Future usage`}</MenuGroupLabel>
            <MenuRadioGroup
              value={view.future}
              onValueChange={(value: UsageLimitsView["future"]) =>
                onViewChange({ ...view, future: value })
              }
            >
              {FUTURES.map((value) => (
                <MenuRadioItem key={value} value={value}>
                  {future[value]}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuGroup>
        </MenuPopup>
      </Menu>
      <ToggleGroup
        aria-label={gt`Limit`}
        value={[view.window]}
        onValueChange={([window]) => {
          if (window === "weekly" || window === "session") onViewChange({ ...view, window });
        }}
      >
        <Toggle value="weekly">{gt`Weekly`}</Toggle>
        <Toggle value="session">{gt`Session`}</Toggle>
      </ToggleGroup>
    </div>
  );
}
