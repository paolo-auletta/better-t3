import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useGT } from "gt-react";
import {
  Children,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { observeResize } from "~/lib/observeResize";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";

/** A card's natural width (13rem) and the gap between cards (1.5rem), in pixels. */
const CARD_WIDTH = 208;
const CARD_GAP = 24;

/**
 * One row of provider summaries. While they fit, each keeps its natural width, aligned to the
 * end of the row. When they do not, the row pages: as many whole cards as fit share the width,
 * and the arrows (or a trackpad swipe) move a page at a time.
 */
export function UsageProviderStrip({
  className,
  children,
}: {
  readonly className?: string;
  /** The `<li>` items; each takes its width from `w-(--usage-provider-card)`. */
  readonly children: ReactNode;
}) {
  const gt = useGT();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ width: 0, scrollLeft: 0 });
  const count = Children.count(children);

  const measure = useEffectEvent(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const width = scroller.clientWidth;
    const scrollLeft = scroller.scrollLeft;
    setLayout((current) =>
      current.width === width && current.scrollLeft === scrollLeft
        ? current
        : { width, scrollLeft },
    );
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- resize and scroll listeners size the cards and track the page shown
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    measure();
    const stopObserving = observeResize(scroller, () => measure());
    scroller.addEventListener("scroll", measure, { passive: true });
    return () => {
      stopObserving();
      scroller.removeEventListener("scroll", measure);
    };
  }, []);

  const perPage = Math.max(1, Math.floor((layout.width + CARD_GAP) / (CARD_WIDTH + CARD_GAP)));
  const paged = layout.width > 0 && count > perPage;
  const cardWidth = paged ? (layout.width - CARD_GAP * (perPage - 1)) / perPage : CARD_WIDTH;
  const pageWidth = (cardWidth + CARD_GAP) * perPage;
  const pages = paged ? Math.ceil(count / perPage) : 1;
  const lastScroll = paged ? (cardWidth + CARD_GAP) * count - CARD_GAP - layout.width : 0;
  const page = !paged
    ? 0
    : layout.scrollLeft >= lastScroll - 1
      ? pages - 1
      : Math.min(pages - 1, Math.round(layout.scrollLeft / pageWidth));

  const goTo = (next: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollTo({ left: Math.min(next * pageWidth, lastScroll), behavior: "smooth" });
  };

  return (
    <div className={cn("flex min-w-0 items-center gap-4", className)}>
      <div
        ref={scrollerRef}
        className="min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* w-max keeps the cards at their width; ms-auto aligns them to the end while they fit. */}
        <ul
          className={cn("flex w-max gap-6", !paged && "@3xl/usage-page:ms-auto")}
          style={{ "--usage-provider-card": `${cardWidth}px` } as CSSProperties}
        >
          {children}
        </ul>
      </div>
      {paged ? (
        <div className="flex shrink-0 items-center">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={gt`Previous providers`}
            disabled={page === 0}
            onClick={() => goTo(page - 1)}
          >
            <ChevronLeftIcon aria-hidden />
          </Button>
          <span
            aria-live="polite"
            className="min-w-8 text-center text-xs text-muted-foreground tabular-nums"
          >
            {gt`${{ page: page + 1 }}/${{ pages }}`}
          </span>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={gt`More providers`}
            disabled={page === pages - 1}
            onClick={() => goTo(page + 1)}
          >
            <ChevronRightIcon aria-hidden />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
