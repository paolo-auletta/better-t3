import { useGT } from "gt-react";
import { ChevronDownIcon, InfoIcon } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ComposerBanner, type ComposerBannerVariant } from "./ComposerBanner";
import { cn } from "~/lib/utils";
import { HELD_COMPOSER_SEND_BANNER_ID } from "./ComposerHeldSendBanner";
import { DOCK_SURFACE_CLASS, useCloseOnOutsidePress } from "./StatusDockCard";
import { ESCAPE_LAYER_SELECTOR } from "./composerFocusRedirect";
import { isEditableFocused } from "~/lib/editableFocus";
import { observeResize } from "~/lib/observeResize";
import { isElementOfAnyWindow } from "~/lib/ownerWindow";
import { isPreviewFocused } from "~/lib/previewFocus";
import { getTerminalFocusOwner } from "~/lib/terminalFocus";
import { backgroundVoiceInput, hasPresentedActiveVoiceInput } from "~/speech/voiceInputSession";

/**
 * Where a notice sits in the stack. The machine comes first, then what needs you; the
 * order is fixed so rows never trade places as notices come and go.
 */
export type ComposerBannerGroup = "environment" | "attention";

export interface ComposerBannerStackItem {
  readonly id: string;
  readonly variant: ComposerBannerVariant;
  readonly group?: ComposerBannerGroup;
  readonly icon: ReactNode;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
  readonly dismissLabel?: string;
  readonly onDismiss?: () => void;
  /** Drawn instead of the icon, text and actions, such as the read-aloud controls. */
  readonly face?: ReactNode;
  /** A standing fact, which never takes the pill from what the thread is doing. */
  readonly passive?: boolean;
  /** For a card the user opened: Escape dismisses it before reaching window shortcuts such as Stop. */
  readonly closesOnEscape?: boolean;
}

const GROUPS = ["environment", "attention"] as const;

const FADE_IN =
  "transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none";

const inGroupOrder = (items: ReadonlyArray<ComposerBannerStackItem>) =>
  GROUPS.flatMap((group) => items.filter((item) => (item.group ?? "attention") === group));

/**
 * Notices where there is no status pill, such as an empty chat or a read-only one, each in a pill
 * of its own.
 */
export function ComposerBannerStack({
  items,
}: {
  readonly items: ReadonlyArray<ComposerBannerStackItem>;
}) {
  return inGroupOrder(items).map((item) => (
    <div key={item.id} data-composer-banner-stack="true" className={cn("flex", FADE_IN)}>
      <NoticePill item={item} />
    </div>
  ));
}

const SUBPIXEL_ROUNDING = 0.001;

function NoticeText({
  children,
  className,
  detailsLabel,
}: {
  readonly children: ReactNode;
  readonly className: string;
  readonly detailsLabel: string;
}) {
  const gt = useGT();
  const textRef = useRef<HTMLSpanElement>(null);
  const detailsRef = useRef<HTMLButtonElement>(null);
  const [detailsAtWidth, setDetailsAtWidth] = useState<number | null>(null);
  const showDetails = detailsAtWidth !== null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures text overflow in the DOM via ResizeObserver and MutationObserver to show the details button
  useLayoutEffect(() => {
    const text = textRef.current;
    if (!text) return;
    const banner = text.closest("[data-slot=composer-banner]");
    const range = document.createRange();
    const measure = () => {
      // Ignore the space taken by the details button itself so it cannot
      // sustain its own overflow after the text would otherwise fit.
      const recoveredWidth = detailsRef.current ? detailsRef.current.offsetWidth + 4 : 0;
      const hidden =
        getComputedStyle(text).position === "absolute" && Boolean(text.textContent?.trim());
      const overflowing =
        hidden ||
        [text, ...text.querySelectorAll("*")].some((element) => {
          // A range spans laid-out content only; scrollWidth also counts positioned layers
          // such as a link's touch hit area, which overflow without cutting any text.
          // The two rects can disagree by float rounding (~0.00001px on phones); real
          // overflow is at least one layout unit, 1/64 of a device pixel.
          range.selectNodeContents(element);
          return (
            range.getBoundingClientRect().width >
            element.getBoundingClientRect().width + recoveredWidth + SUBPIXEL_ROUNDING
          );
        });
      // The button's width can wrap the banner's actions onto a second row, which gives
      // the text room and removes the button, which unwraps the row again. Once shown,
      // the button stays until the banner itself gets wider than where it appeared.
      const width = banner?.clientWidth ?? text.clientWidth;
      setDetailsAtWidth((shownAt) =>
        overflowing
          ? (shownAt ?? width)
          : banner && shownAt !== null && width <= shownAt
            ? shownAt
            : null,
      );
    };
    measure();
    const stopObserving = observeResize([text, banner ?? text], measure);
    let content = text.textContent;
    const mutations = new MutationObserver(() => {
      if (text.textContent !== content) {
        content = text.textContent;
        setDetailsAtWidth(null);
      }
      measure();
    });
    mutations.observe(text, { childList: true, subtree: true, characterData: true });
    return () => {
      stopObserving();
      mutations.disconnect();
    };
  }, []);

  return (
    <span className="contents">
      <span ref={textRef} className={className}>
        {children}
      </span>
      {showDetails ? (
        <Popover>
          <PopoverTrigger
            openOnHover
            render={
              <Button
                ref={detailsRef}
                size="icon-xs"
                variant="ghost-muted"
                aria-label={detailsLabel}
                className="flex-none self-center"
              />
            }
          >
            <InfoIcon />
          </PopoverTrigger>
          <PopoverPopup
            aria-label={gt`Notice details`}
            tooltipStyle
            side="top"
            className="max-w-[min(30rem,calc(100vw-2rem))] whitespace-normal wrap-anywhere [--inline-button-text-align:start] [--inline-button-white-space:normal] [&_[data-slot=inline-button]]:max-w-full"
          >
            <ComposerBanner.Scroll>{children}</ComposerBanner.Scroll>
          </PopoverPopup>
        </Popover>
      ) : null}
    </span>
  );
}

const NOTICE_ICON_COLOR = {
  default: "text-muted-foreground",
  info: "text-muted-foreground",
  success: "text-success-foreground",
  warning: "text-warning-foreground",
  error: "text-destructive",
} satisfies Record<ComposerBannerVariant, string>;

/** A notice's icon and text, which give way before its actions do. */
function NoticeLabel({ item }: { readonly item: ComposerBannerStackItem }) {
  const gt = useGT();
  return (
    <>
      <span
        aria-hidden
        className={cn(
          "flex shrink-0 items-center [&>svg]:size-3.5",
          NOTICE_ICON_COLOR[item.variant],
        )}
      >
        {item.icon}
      </span>
      <NoticeText
        detailsLabel={
          typeof item.title === "string"
            ? gt`Show full title: ${{ title: item.title }}`
            : gt`Show title details`
        }
        className="min-w-0 truncate font-medium"
      >
        {item.title}
      </NoticeText>
      {item.description ? (
        <NoticeText
          detailsLabel={
            typeof item.title === "string"
              ? gt`Show details: ${{ title: item.title }}`
              : gt`Show notice details`
          }
          // Gives way before the title does.
          className="min-w-0 shrink-[99] truncate font-normal text-muted-foreground max-sm:sr-only"
        >
          {item.description}
        </NoticeText>
      ) : null}
    </>
  );
}

function NoticeActions({ item }: { readonly item: ComposerBannerStackItem }) {
  const gt = useGT();
  if (!item.actions && item.onDismiss === undefined) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 pe-1">
      {item.actions}
      {item.onDismiss ? (
        <ComposerBanner.Dismiss
          className="rounded-full"
          aria-label={item.dismissLabel ?? gt`Dismiss warning`}
          onClick={item.onDismiss}
        />
      ) : null}
    </span>
  );
}

const isAlert = (item: ComposerBannerStackItem) =>
  item.variant === "error" || item.variant === "warning";

/** A notice with everything it offers, on one line and over whatever it lists. */
function NoticeRow({ item }: { readonly item: ComposerBannerStackItem }) {
  if (item.face) return <div className="flex h-8 items-center justify-center">{item.face}</div>;
  return (
    <div role={isAlert(item) ? "alert" : undefined}>
      <div className="flex min-h-8 items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-2 px-3.5">
          <NoticeLabel item={item} />
        </span>
        <NoticeActions item={item} />
      </div>
      {item.children ? <NoticeBody>{item.children}</NoticeBody> : null}
    </div>
  );
}

function NoticeBody({ children }: { readonly children: ReactNode }) {
  return (
    <ComposerBanner.Children className="px-2 pb-2 text-xs/4">{children}</ComposerBanner.Children>
  );
}

// Document bubbling gives the editor first refusal and runs before the window stop shortcut.
function bannerTakesEscape(banner: HTMLElement, event: KeyboardEvent): boolean {
  if (event.key !== "Escape" || event.repeat || event.defaultPrevented) return false;
  if (event.isComposing || event.keyCode === 229) return false;
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
  // A maximized right panel leaves the chat column mounted but inert.
  if (banner.closest("[inert]") || banner.getClientRects().length === 0) return false;
  const doc = banner.ownerDocument;
  if (doc.querySelector(ESCAPE_LAYER_SELECTOR)) return false;
  if (getTerminalFocusOwner(doc) !== null || isPreviewFocused(doc)) return false;
  if (hasPresentedActiveVoiceInput() || backgroundVoiceInput() !== null) return false;
  const target = event.target;
  if (!isElementOfAnyWindow(target)) return false;
  const column = banner.closest("[data-chat-column]");
  if (!column || column.querySelector("[data-thread-find-bar]")) return false;
  // Stop's scope: the main chat also answers keys from the sidebar and panel controls.
  const pane = column.closest("[data-side-chat-pane]");
  if (target.closest("[data-side-chat-pane]") !== pane) return false;
  return !isEditableFocused(target) || target.closest('[data-testid="composer-editor"]') !== null;
}

/** Escape dismisses a visible notice the user opened, before it reaches window shortcuts. */
function useDismissOnEscape(
  rootRef: RefObject<HTMLElement | null>,
  item: ComposerBannerStackItem | undefined,
) {
  const onDismiss = item?.closesOnEscape ? item.onDismiss : undefined;
  const closesOnEscape = onDismiss !== undefined;
  const dismissOnEscape = useEffectEvent((event: KeyboardEvent) => {
    const root = rootRef.current;
    if (!root || !onDismiss || !bannerTakesEscape(root, event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (root.contains(root.ownerDocument.activeElement)) {
      root
        .closest("[data-chat-column]")
        ?.querySelector<HTMLElement>('[data-testid="composer-editor"]')
        ?.focus();
    }
    onDismiss();
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for Escape on the notice's own document, which may be a pop-out window
  useEffect(() => {
    const doc = rootRef.current?.ownerDocument;
    if (!closesOnEscape || !doc) return;
    const onKeyDown = (event: KeyboardEvent) => dismissOnEscape(event);
    doc.addEventListener("keydown", onKeyDown);
    return () => doc.removeEventListener("keydown", onKeyDown);
  }, [closesOnEscape, rootRef]);
}

/** A notice where there is no status pill to take, in a pill of its own. */
function NoticePill({ item }: { readonly item: ComposerBannerStackItem }) {
  const ref = useRef<HTMLDivElement>(null);
  useDismissOnEscape(ref, item);
  return (
    <div
      ref={ref}
      data-dock-notice=""
      data-slot="composer-banner"
      data-variant={item.variant}
      data-chat-composer-collapsed-controls="true"
      className={cn(DOCK_SURFACE_CLASS, NOTICE_CLASS, "w-fit rounded-2xl")}
    >
      <NoticeRow item={item} />
    </div>
  );
}

const NOTICE_CLASS =
  "[--composer-banner-corner-top:var(--control-radius)] [--composer-banner-icon-column:--spacing(6)]";

/** A held message first, then read aloud, then what went wrong, then the rest. */
function noticeRank(item: ComposerBannerStackItem): number {
  if (item.id === HELD_COMPOSER_SEND_BANNER_ID) return 0;
  if (item.face) return 1;
  if (item.variant === "error") return 2;
  if (item.passive) return 5;
  return item.variant === "warning" ? 3 : 4;
}

/**
 * The composer's notices inside the status pill, in the order refurnish settles them. One holds
 * the pill at a time; the others, and what the thread is doing, wait in the panel it opens. The
 * dock's styles place it around what else the pill holds.
 */
export function DockNotices({ items }: { readonly items: ReadonlyArray<ComposerBannerStackItem> }) {
  const gt = useGT();
  const ref = useRef<HTMLDivElement>(null);
  const [toggled, setToggled] = useState<{ id: string; open: boolean } | null>(null);
  const [face, ...others] = inGroupOrder(items).toSorted((a, b) => noticeRank(a) - noticeRank(b));
  const id = face?.id ?? "";
  // One that lists something was asked for, such as the usage limits, so it starts open.
  const open = toggled?.id === id ? toggled.open : Boolean(face?.children);
  useCloseOnOutsidePress(ref, open, () => setToggled({ id, open: false }));
  useDismissOnEscape(
    ref,
    face?.closesOnEscape || !open ? face : others.find((item) => item.closesOnEscape),
  );
  if (!face) return null;
  return (
    <div
      ref={ref}
      data-dock-notices=""
      data-open={open ? "" : undefined}
      data-passive={face.passive ? "" : undefined}
      data-slot="composer-banner"
      data-chat-composer-collapsed-controls="true"
      className={NOTICE_CLASS}
    >
      {open && (others.length > 0 || face.children) ? (
        <div data-dock-behind="">
          {others.map((item) => (
            <NoticeRow key={item.id} item={item} />
          ))}
          {face.children ? <NoticeBody>{face.children}</NoticeBody> : null}
        </div>
      ) : null}
      <div
        key={id}
        data-activity="summary"
        data-variant={face.variant}
        role={isAlert(face) ? "alert" : undefined}
      >
        {face.face ?? (
          <>
            <span data-activity="main">
              <NoticeLabel item={face} />
            </span>
            <NoticeActions item={face} />
          </>
        )}
        <button
          type="button"
          data-activity="toggle"
          data-more={others.length > 0 || face.children ? "" : undefined}
          aria-expanded={open}
          aria-label={open ? gt`Hide details` : gt`Show details`}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => setToggled({ id, open: !open })}
        >
          <ChevronDownIcon aria-hidden className={open ? undefined : "rotate-180"} />
        </button>
      </div>
    </div>
  );
}
