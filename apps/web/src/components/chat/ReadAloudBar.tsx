import { READ_ALOUD_SPEEDS } from "@t3tools/contracts/readAloud";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useGT } from "gt-react";
import { ArrowDownIcon, ArrowUpIcon, PauseIcon, PlayIcon, SquareIcon } from "lucide-react";
import { useFormattingLocale } from "~/i18n/I18nProvider";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { updateClientSettings, useClientSettings } from "../../hooks/useSettings";
import { readAloudController } from "../../speech/readAloud";
import {
  readAloudAway,
  returnToReadAloud,
  subscribeReadAloudAway,
} from "../../speech/readAloudHighlight";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { VoiceWaveform } from "./VoiceInputPill";

/** Whether a reply is read, which pauses for any video or audio the page starts. */
export function useReadAloudShown(): boolean {
  const view = useOwnerWindow();
  const shown = useSyncExternalStore(readAloudController.subscribe, () => {
    const { status } = readAloudController.getSnapshot();
    return status === "loading" || status === "playing" || status === "paused";
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Holds a document listener that pauses reading when a page video or audio starts.
  useEffect(() => {
    if (!shown) return;
    // Media events do not bubble, so only a capture listener hears every page video start.
    // The read-aloud audio is never in the document, so it does not pause itself.
    const pauseForMedia = () => readAloudController.pause();
    view.document.addEventListener("play", pauseForMedia, true);
    return () => view.document.removeEventListener("play", pauseForMedia, true);
  }, [shown, view]);
  return shown;
}

/** The status pill while a reply is read: what it is doing, how loud, how fast. */
function ReadAloudBar() {
  const gt = useGT();
  const speedFormat = new Intl.NumberFormat(useFormattingLocale());
  const state = useSyncExternalStore(
    readAloudController.subscribe,
    readAloudController.getSnapshot,
  );
  const away = useSyncExternalStore(subscribeReadAloudAway, readAloudAway);
  const settings = useClientSettings((value) => value.readAloud);
  const [level, setLevel] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Follows the playing audio's loudness, which only the player reports.
  useEffect(() => readAloudController.subscribeLevel(setLevel), []);
  const paused = state.status === "paused";
  const toggle = paused ? gt`Resume reading` : gt`Pause reading`;
  return (
    <div
      role="toolbar"
      aria-label={gt`Read aloud`}
      className="flex h-full min-w-0 items-center gap-1.5 px-1 select-none"
    >
      <BarButton
        label={toggle}
        onClick={() => (paused ? void readAloudController.resume() : readAloudController.pause())}
      >
        {paused ? <PlayIcon className="fill-current" /> : <PauseIcon className="fill-current" />}
      </BarButton>
      {/* Trimmed to its capitals, so centering lines the letters up with the icon, not the line box. */}
      <span className="min-w-0 truncate py-1 font-medium [text-box:trim-both_cap_alphabetic]">
        {state.status === "loading"
          ? gt`Preparing to read`
          : paused
            ? gt`Paused`
            : gt`Reading aloud`}
      </span>
      {away ? (
        <Badge
          variant="info"
          size="control"
          render={<button type="button" onClick={returnToReadAloud} />}
        >
          {away === "above" ? <ArrowUpIcon /> : <ArrowDownIcon />}
          {gt`Jump to current`}
        </Badge>
      ) : null}
      <div className="flex w-12 items-center">
        <VoiceWaveform level={paused ? 0 : level} />
      </div>
      {/* As wide as the widest speed, so picking one never moves the waveform. */}
      <div className="flex w-18 justify-end">
        <Select
          value={String(settings.speed)}
          onValueChange={(value) => {
            const speed = Number(value);
            void updateClientSettings({ readAloud: { ...settings, speed } });
            void readAloudController.setSpeed(speed);
          }}
        >
          <SelectTrigger size="compact" variant="ghost" aria-label={gt`Read-aloud speed`}>
            <SelectValue>{speedFormat.format(settings.speed)}×</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {READ_ALOUD_SPEEDS.map((speed) => (
              <SelectItem key={speed} value={String(speed)}>
                {speedFormat.format(speed)}×
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
      <BarButton label={gt`Stop reading`} onClick={() => readAloudController.stop()}>
        <SquareIcon className="fill-current" />
      </BarButton>
    </div>
  );
}

function BarButton(props: {
  readonly label: string;
  readonly onClick: () => void;
  readonly children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={props.label}
            onClick={props.onClick}
          >
            {props.children}
          </Button>
        }
      />
      <TooltipPopup>{props.label}</TooltipPopup>
    </Tooltip>
  );
}

/** Reading aloud takes turns in the status pill as any notice does. */
export const READ_ALOUD_NOTICE: ComposerBannerStackItem = {
  id: "read-aloud",
  variant: "default",
  icon: null,
  title: null,
  face: <ReadAloudBar />,
};
