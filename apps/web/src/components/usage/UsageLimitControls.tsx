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
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import type { LimitPresentations } from "./UsageLimitAccount";
import type { UsageLimitsView } from "./usagePagePreferences";

const ALL = "all";
const BURN_HOURS = [1, 3, 6, 24] as const;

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
  const isFuture = (value: string | null): value is UsageLimitsView["future"] =>
    value !== null && value in future;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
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
      <div className="flex items-center gap-2">
        <span aria-hidden className="whitespace-nowrap">{gt`Burn rate`}</span>
        <ToggleGroup
          aria-label={gt`Hours the burn rate averages over`}
          value={[String(view.burnHours)]}
          onValueChange={([value]) => {
            const burnHours = BURN_HOURS.find((hours) => String(hours) === value);
            if (burnHours) onViewChange({ ...view, burnHours });
          }}
        >
          {BURN_HOURS.map((hours) => (
            <Toggle key={hours} value={String(hours)}>
              {gt`${{ hours }}h`}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      <div className="flex items-center gap-2">
        <span aria-hidden className="whitespace-nowrap">{gt`Future usage`}</span>
        <Select
          value={view.future}
          onValueChange={(value) => {
            if (isFuture(value)) onViewChange({ ...view, future: value });
          }}
        >
          <SelectTrigger aria-label={gt`Future usage`} size="compact">
            <SelectValue>{future[view.future]}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {Object.entries(future).map(([value, label]) => (
              <SelectItem key={value} value={value} label={label}>
                {label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
      <ToggleGroup
        className="@2xl/usage-page:ms-auto"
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
