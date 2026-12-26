import type { LimitPool } from "@t3tools/shared/usageLimits";
import { useGT } from "gt-react";
import { LayersIcon } from "lucide-react";

import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import type { UsageLimitsView } from "./usagePagePreferences";

const ALL = "all";
const BURN_HOURS = [1, 3, 6, 24] as const;

/** Every provider with its number of accounts. Picking one leaves only its card. */
export function LimitProviderTabs({
  pools,
  selected,
  onSelect,
}: {
  readonly pools: readonly LimitPool[];
  readonly selected: LimitPool["driver"] | null;
  readonly onSelect: (driver: LimitPool["driver"] | null) => void;
}) {
  const gt = useGT();
  return (
    <ToggleGroup
      className="flex-wrap"
      aria-label={gt`Providers`}
      variant="default"
      value={[selected ?? ALL]}
      onValueChange={(next) => {
        const pool = pools.find(({ driver }) => driver === next[0]);
        if (next.length > 0) onSelect(pool?.driver ?? null);
      }}
    >
      <Toggle value={ALL}>
        <LayersIcon />
        {gt({ context: "every provider" })`All`}
        <span className="font-normal text-muted-foreground tabular-nums">
          {pools.reduce((sum, { accounts }) => sum + accounts.length, 0)}
        </span>
      </Toggle>
      {pools.map(({ driver, accounts }) => {
        const name = providerClients.get(driver)?.label ?? String(driver);
        return (
          <Toggle key={driver} value={driver}>
            <ProviderInstanceIcon driverKind={driver} displayName={name} iconClassName="size-4" />
            {name}
            <span className="font-normal text-muted-foreground tabular-nums">
              {accounts.length}
            </span>
          </Toggle>
        );
      })}
    </ToggleGroup>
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
