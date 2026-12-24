import { createContext, use, useEffect, useState } from "react";
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { readThreadShell } from "../../state/entities";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";

/** The last time the user was not looking at this thread. It is still going without `to`. */
interface AwayWindow {
  readonly threadKey: string;
  readonly from: number;
  readonly to: number | null;
}

export const AwayWindowCtx = createContext<AwayWindow | null>(null);

function awayBeforeOpening(threadKey: string): AwayWindow {
  const ref = parseScopedThreadKey(threadKey);
  const lastVisitedAt = resolveThreadLastVisitedAt(
    ref ? readThreadShell(ref)?.lastVisitedAt : undefined,
    useUiStateStore.getState().threadLastVisitedAtById[threadKey],
  );
  const now = Date.now();
  return { threadKey, from: lastVisitedAt ? Date.parse(lastVisitedAt) : now, to: now };
}

export function useAwayWindow(threadKey: string): AwayWindow {
  const ownerWindow = useOwnerWindow();
  const [stored, setAway] = useState(() => awayBeforeOpening(threadKey));
  let away = stored;
  if (stored.threadKey !== threadKey) {
    // Read while rendering: an effect marks the thread visited right after.
    away = awayBeforeOpening(threadKey);
    setAway(away);
  }
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the window's focus and blur
  useEffect(() => {
    const leave = () => setAway({ threadKey, from: Date.now(), to: null });
    const comeBack = () =>
      setAway((current) => (current.to === null ? { ...current, to: Date.now() } : current));
    ownerWindow.addEventListener("blur", leave);
    ownerWindow.addEventListener("focus", comeBack);
    return () => {
      ownerWindow.removeEventListener("blur", leave);
      ownerWindow.removeEventListener("focus", comeBack);
    };
  }, [ownerWindow, threadKey]);
  return away;
}

/** Whether something arrived while the user was away. */
export function useArrivedWhileAway(at: string | undefined): boolean {
  const away = use(AwayWindowCtx);
  if (away === null || at === undefined) return false;
  const time = Date.parse(at);
  return time > away.from && (away.to === null || time <= away.to);
}
