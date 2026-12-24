import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";

import { SubagentIcon } from "~/icons/lucideReplacement";
import { providersIgnoringCheckedAtAtom } from "~/state/server";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

/** The logo of the agent a subagent runs on, or the subagent mark while that is unknown. */
export function SubagentProviderIcon(props: {
  environmentId: EnvironmentId;
  providerInstanceId: ProviderInstanceId | null;
  className: string;
}) {
  const provider = useAtomValue(
    providersIgnoringCheckedAtAtom(props.environmentId),
    (providers) =>
      providers.find((candidate) => candidate.instanceId === props.providerInstanceId) ?? null,
  );
  return provider === null ? (
    <SubagentIcon className={props.className} />
  ) : (
    <ProviderInstanceIcon
      driverKind={provider.driver}
      displayName={provider.displayName ?? provider.driver}
      acpRegistryIconUrl={provider.iconUrl}
      showBadge={false}
      iconClassName={props.className}
    />
  );
}
