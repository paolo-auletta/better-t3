import { resolveEventKeys } from "@t3tools/shared/keybindingMatching";
import * as Schema from "effect/Schema";
import { useGT } from "gt-react";
import {
  memo,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";

import type { PreviewAnnotationPayload } from "@t3tools/contracts/ipc";
import { useComposerDraftStore } from "~/composerDraftStore";
import { toastManager } from "~/components/ui/toast";
import { splitRegionComment } from "~/lib/composerContextRecords";
import { isContextMenuOpen } from "../../contextMenuFallback";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { observeResize } from "~/lib/observeResize";
import { isElementOfAnyWindow, useOwnerWindow } from "~/lib/ownerWindow";
import { isPressMove } from "~/lib/pressPointer";
import { surfaceShortcutKey } from "~/lib/surfaceShortcutKey";
import { cn, isMacPlatform } from "~/lib/utils";
import { AssistantCitationCommentEditor } from "../chat/AssistantCitationCommentEditor";
import type { MediaAnnotationDestination } from "../chat/MediaAnnotationContext";
import { ZoomableImageNaturalSize, ZoomMarkupToolbar } from "../chat/ZoomableImage";
import { nextFileCommentId } from "../files/fileCommentAnnotations";
import { ARROWS, crop, nudge, storeRegionAnnotation } from "./regionAnnotation";
import { useLastMarkupMode, useMarkupShortcutMatcher } from "./markupShortcuts";
import { useCloseOnBack } from "../ui/open-popups";
import { Popover, PopoverPopup } from "../ui/popover";
import {
  AnnotationToolbar,
  DEFAULT_COLOR,
  INK_TOOLS,
  SHAPE_TOOLS,
  SIZE_COUNT,
  TOOL_KEYS,
  type AnnotationTool,
} from "./AnnotationToolbar";
import { flattenImage, paintOnImage } from "./exportMarks";
import type { AnnotationPage, PageState, Target } from "./annotationPage";
import {
  boxBetween,
  constrain,
  COMMENT_COLOR,
  COMMENT_RADIUS,
  eraseMarks,
  hitsMark,
  hitsPin,
  layoutPins,
  layoutText,
  markBounds,
  markBox,
  markHandles,
  markMiddle,
  markSpec,
  MIN_TEXT_SIZE,
  moveMark,
  PAGE_FRAME,
  pinSpecs,
  regionSpecs,
  resizeMark,
  restyleMark,
  TEXT_FLOW,
  TEXT_FONT,
  TEXT_LINE_HEIGHT,
  TEXT_WEIGHT,
  textOutline,
  textOutlineWidth,
  type Handle,
  type InkMark,
  type BoxMark,
  type Mark,
  type MarkSpec,
  type Point,
  type Rect,
  type Region,
  type ShapeKind,
  type TextMark,
} from "./marks";
import {
  deleteDrawing,
  nextMarkId,
  readDrawing,
  writeDrawing,
  type SavedDrawing,
} from "./savedDrawings";

/** The stored result of an edit: the new bytes and a URL that shows them. */
export interface EditedImage {
  readonly src: string;
  readonly file: File;
}

export interface AnnotationTarget {
  readonly file: File | (() => Promise<File>);
  readonly name: string;
  readonly mimeType: string;
  /** The content cannot be photographed, so only the marks and their place are sent. */
  readonly marksOnly?: boolean;
  /** Stores the flattened file; `null` when it could not be stored. */
  readonly save?: (file: File) => Promise<EditedImage | null>;
  /** Tells an attachment from others of the same name. */
  readonly id?: string;
}

// All in screen pixels, so a stroke looks the same on a small image and on a huge one.
const PEN_WIDTHS = [2, 4, 8] as const;
const HIGHLIGHT_WIDTHS = [10, 18, 30] as const;
const TEXT_SIZES = [14, 20, 32] as const;
const ERASER_RADII = [3, 6, 11, 20, 36] as const;
const HIT_MARGIN = 6;
const MIN_SHAPE = 4;
const PIN_SIZE = 64;
const MIN_TEXT_WIDTH = 240;
const TEXT_MARGIN = 8;
const HISTORY_LIMIT = 200;

const StyleSchema = Schema.Struct({
  color: Schema.String,
  size: Schema.Number,
  eraser: Schema.optional(Schema.Number),
});
const DEFAULT_STYLE: typeof StyleSchema.Type = { color: DEFAULT_COLOR, size: 1 };

/** The nearest step there is, also for what an older version saved. */
const stepOf = (value: number, count: number) =>
  Math.min(count - 1, Math.max(0, Math.round(value)));

interface History {
  readonly past: ReadonlyArray<ReadonlyArray<Mark>>;
  readonly marks: ReadonlyArray<Mark>;
  readonly future: ReadonlyArray<ReadonlyArray<Mark>>;
}

type Gesture =
  | { readonly kind: "ink"; mark: InkMark; readonly start: Point }
  | { readonly kind: "shape"; readonly shape: ShapeKind; readonly start: Point; mark: Mark | null }
  | {
      readonly kind: "move";
      readonly mark: Mark;
      /** Leaves the original where it is and moves a copy. */
      readonly copies: boolean;
      readonly start: Point;
      moved: boolean;
    }
  | { readonly kind: "resize"; readonly mark: Mark; readonly handle: Handle; readonly grab: Point }
  | { readonly kind: "erase"; last: Point }
  | { readonly kind: "place-text" }
  | {
      readonly kind: "region";
      readonly start: Point;
      readonly element: { readonly rect: Rect; readonly label: string } | null;
      box: Rect | null;
    };

interface Press {
  readonly pointerId: number;
  readonly pointerType: string;
  frame: string;
  /** Unset until the page says what is under the pointer. */
  gesture: Gesture | null;
  readonly early: Array<{ readonly points: ReadonlyArray<Point>; readonly even: boolean }>;
  released: boolean;
  /** Marks as this press leaves them; unset while it changed nothing. */
  marks: ReadonlyArray<Mark> | null;
}

/** A mark, or what is left of a long one, that still has to get in a picture. */
type MarkPart = Target & { readonly mark: Mark };
const partOf = (mark: Mark): MarkPart => ({ mark, frame: mark.frame, box: markBounds(mark) });

interface CommentDraft extends Region {
  readonly id: string;
  /** Set while a comment that is already in the draft is open again. */
  readonly saved?: PreviewAnnotationPayload;
  readonly label: string | null;
  readonly open: boolean;
}

const SpecShape = memo(function SpecShape({ spec }: { readonly spec: MarkSpec }) {
  return "path" in spec ? (
    <path
      d={spec.path}
      stroke={spec.color}
      strokeWidth={spec.width}
      opacity={spec.opacity}
      fill={spec.fill ? spec.color : "none"}
    />
  ) : (
    <text
      className="whitespace-pre [direction:ltr] [paint-order:stroke]"
      fill={spec.color}
      stroke={spec.outline}
      strokeWidth={spec.outlineWidth}
      style={{ font: spec.font }}
    >
      {spec.lines.map((line) => (
        <tspan key={line.y} x={line.x} y={line.y}>
          {line.text}
        </tspan>
      ))}
    </text>
  );
});

function SpecLayer({
  specs,
  viewBox,
  className,
  style,
}: {
  readonly specs: ReadonlyArray<MarkSpec>;
  readonly viewBox: string;
  readonly className: string;
  readonly style?: CSSProperties;
}) {
  return (
    <svg
      viewBox={viewBox}
      preserveAspectRatio="none"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn("pointer-events-none absolute", className)}
      style={style}
    >
      {specs.map((spec) => (
        <SpecShape key={spec.id} spec={spec} />
      ))}
    </svg>
  );
}

const withPicture = (
  sent: SavedDrawing["sent"],
  marks: ReadonlyArray<Mark>,
  id: string,
): SavedDrawing["sent"] =>
  new Map([...sent, ...marks.map((mark) => [mark, [...(sent.get(mark) ?? []), id]] as const)]);

const subscribeNothing = () => () => {};
const noPage = () => null;

/** A line that shows on any content: its color, with the background's color around it. */
const outlineShadow = (color: string) =>
  `0 0 0 1px ${color}, 0 0 0 2px color-mix(in srgb, var(--background) 70%, transparent)`;

function eraserCursor(radius: number) {
  const size = radius * 2 + 4;
  const circle = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><circle cx='${size / 2}' cy='${size / 2}' r='${radius}' fill='white' fill-opacity='.35' stroke='white' stroke-width='3'/><circle cx='${size / 2}' cy='${size / 2}' r='${radius}' fill='none' stroke='black' stroke-width='1.25'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(circle)}") ${size / 2} ${size / 2}, crosshair`;
}

/** On the end of a line, but a little outside of a box. */
const handleOffset = (at: number, length: number, isLine: boolean) => {
  const share = length ? at / length : 0;
  return `calc(${share * 100}% + ${isLine ? 0 : (share - 0.5) * 12}px)`;
};

const HANDLE_CURSORS: Readonly<Record<Handle, string>> = {
  from: "grab",
  to: "grab",
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  e: "ew-resize",
  w: "ew-resize",
};

/**
 * Draws and comments on something in place. The surface covers it exactly, so nothing around it
 * moves. Over an image the marks are drawn here, in the image's own pixels; over content that scrolls
 * they are drawn inside that content, and this holds only the controls.
 */
export function AnnotationSurface({
  target,
  page,
  revision,
  destination,
  sourceName,
  location,
  startInComment,
  inPanel = false,
  toolbarHost,
  onSavingChange,
  onSaved,
  onAdded,
  onExit,
}: {
  readonly target: AnnotationTarget;
  readonly page?: AnnotationPage | undefined;
  readonly revision?: string | undefined;
  readonly destination: MediaAnnotationDestination | null;
  readonly sourceName: string;
  readonly location: string | undefined;
  readonly startInComment: boolean;
  readonly inPanel?: boolean;
  readonly toolbarHost?: HTMLElement | null;
  /** Set while a result is being stored, which cannot be cancelled. */
  readonly onSavingChange?: (saving: boolean) => void;
  readonly onSaved?: (edited: EditedImage) => void;
  /** The drawing is in the chat. */
  readonly onAdded: () => void;
  readonly onExit: () => void;
}) {
  const gt = useGT();
  const zoomToolbar = use(ZoomMarkupToolbar);
  const toolbarParent = toolbarHost ?? zoomToolbar;
  const ownerDocument = useOwnerWindow().document;
  const imageSize = use(ZoomableImageNaturalSize);
  const markupShortcut = useMarkupShortcutMatcher();
  const [, setLastMode] = useLastMarkupMode();
  const shortName = target.name.split(/[\\/]/).pop() || target.name;
  const pageState = useSyncExternalStore<PageState | null>(
    page?.subscribe ?? subscribeNothing,
    page?.state ?? noPage,
  );
  const view = pageState ?? imageSize;
  const layer = page?.layer?.element() ?? null;
  // Saving an edit changes the size, so its drawing never comes back on top of itself.
  const attachment =
    target.id && typeof target.file !== "function" ? [target.id, target.file.size] : null;
  const draftKey = JSON.stringify([
    destination?.target,
    // Many pages rewrite their hash as you scroll.
    /^https?:/.test(sourceName) ? sourceName.replace(/#.*$/, "") : sourceName,
    location,
    page ? null : imageSize,
    revision,
    attachment,
  ]);

  const [tool, setTool] = useState<AnnotationTool>(
    startInComment && destination ? "comment" : "pen",
  );
  const [ink, setInk] = useState<(typeof INK_TOOLS)[number]>("pen");
  const [shape, setShape] = useState<(typeof SHAPE_TOOLS)[number]>("arrow");
  const [style, setStyle] = useLocalStorage("t3code.annotationStyle", DEFAULT_STYLE, StyleSchema);
  const [live, setLive] = useState<ReadonlyArray<Mark> | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editing, setEditing] = useState<{
    /** As it shows, moved and shrunk to stay in view. */
    mark: TextMark;
    /** Where and how large it was meant to be, which it returns to once the text fits again. */
    base: TextMark;
    isNew: boolean;
  } | null>(null);
  const [comment, setComment] = useState<CommentDraft | null>(null);
  const drafted = useComposerDraftStore((store) =>
    destination ? store.getComposerDraft(destination.target)?.previewAnnotations : undefined,
  );
  const isDrafted = (id: string) => drafted?.some((annotation) => annotation.id === id) ?? false;
  // Closing the tools never throws a drawing away: it is back when the same thing is annotated
  // again, until the message with its picture is sent.
  const [saved] = useState(() => readDrawing(draftKey, isDrafted));
  const [pins, setPins] = useState(saved.pins);
  const regions = (drafted ?? []).flatMap((annotation) => {
    const region = pins.get(annotation.id);
    return region ? [{ ...region, annotation }] : [];
  });
  const [sent, setSent] = useState(saved.sent);
  const [history, setHistory] = useState<History>({ past: [], marks: saved.marks, future: [] });
  const [hovered, setHovered] = useState<Region | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const [over, setOver] = useState<"move" | "copy" | "pointer" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"comment" | "cover" | null>(null);
  const [voiceSetup, setVoiceSetup] = useState(false);
  const [cover, setCover] = useState<string | null>(null);
  // Content units per screen pixel.
  const [scale, setScale] = useState(1);

  const surfaceRef = useRef<HTMLDivElement>(null);
  const regionRef = useRef<HTMLDivElement>(null);
  const commentInputRef = useRef<HTMLTextAreaElement>(null);
  // Pointer events can outrun a render, so the newest marks are read from here.
  const historyRef = useRef(history);
  const pressRef = useRef<Press | null>(null);
  const restyling = useRef<string | null>(null);
  const locating = useRef(false);

  const size = stepOf(style.size, SIZE_COUNT);
  const eraser = stepOf(style.eraser ?? 2, ERASER_RADII.length);
  const shown = (live ?? history.marks).filter((mark) => mark.id !== editing?.mark.id);
  const selected = shown.find((mark) => mark.id === selectedId) ?? null;
  const color = editing?.mark.color ?? selected?.color ?? style.color;
  const comments = layoutPins(regions, scale, (frame) => {
    const area = pageState?.frames[frame];
    return area ? Math.min(view.width, area.right) - area.x : view.width;
  }).map((pin, index) => ({ ...regions[index]!, pin }));
  const idle = comments.filter(({ annotation }) => annotation.id !== comment?.id);
  const pointing = idle.some(({ annotation }) => annotation.id === pointed);
  const adds = !target.save && !!destination && history.marks.some((mark) => !sent.has(mark));
  const specs: ReadonlyArray<MarkSpec> = [
    ...shown.map(markSpec),
    // Every number is above every outline, so none is crossed out by a neighbour.
    ...idle
      .filter(({ annotation }) => annotation.id !== pointed)
      .flatMap((region) =>
        regionSpecs(region, `c${region.pin.number}`, scale, pointing ? "faint" : "quiet"),
      ),
    ...idle
      .filter(({ annotation }) => annotation.id === pointed)
      .flatMap((region) => regionSpecs(region, "pointed", scale, "pointed")),
    ...idle.flatMap(({ frame, pin }) => pinSpecs(frame, pin, scale)),
  ];

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- draws the marks inside the web page, which React does not render
  useLayoutEffect(() => {
    page?.show(specs);
  });
  const viewWidth = view.width;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- measures how far the content is zoomed, which only layout knows
  useLayoutEffect(() => {
    const node = surfaceRef.current;
    if (!node) return;
    const update = () => {
      const width = node.getBoundingClientRect().width;
      if (width > 0) setScale(viewWidth / width);
    };
    update();
    return observeResize(node, update);
  }, [viewWidth]);

  const originOf = (frame: string): Point => {
    if (!page) return { x: 0, y: 0 };
    return page.state().frames[frame] ?? { x: -1e6, y: -1e6 };
  };
  /** What shows of the frame, in its own units. A scrolling area shows less than the whole view. */
  const seenOf = (frame: string) => {
    const at = page?.state().frames[frame];
    if (!at) return { left: 0, top: 0, right: view.width, bottom: view.height, ...view };
    return {
      left: at.left - at.x,
      top: at.top - at.y,
      right: at.right - at.x,
      bottom: at.bottom - at.y,
      // All it can show, also while part of it is scrolled away.
      width: at.width || view.width,
      height: at.height || view.height,
    };
  };
  /** Whether a frame shows at a point. What a scrolling area hides cannot be grabbed or erased. */
  const showsAt = (frame: string, { x, y }: Point) => {
    if (!page) return true;
    const at = page.state().frames[frame];
    return !!at && x >= at.left && x <= at.right && y >= at.top && y <= at.bottom;
  };
  const toFrame = (point: Point, frame: string): Point => {
    const origin = originOf(frame);
    return { x: point.x - origin.x, y: point.y - origin.y };
  };
  const toView = (event: { clientX: number; clientY: number }): Point => {
    const rect = surfaceRef.current!.getBoundingClientRect();
    const point = {
      x: ((event.clientX - rect.left) / rect.width) * view.width,
      y: ((event.clientY - rect.top) / rect.height) * view.height,
    };
    return {
      x: Math.min(view.width, Math.max(0, point.x)),
      y: Math.min(view.height, Math.max(0, point.y)),
    };
  };
  /** Places something in a frame over the content, wherever that is scrolled or zoomed to. */
  const placed = (frame: string, box: Rect): CSSProperties => {
    const { x, y } = pageState ? (pageState.frames[frame] ?? { x: -1e6, y: -1e6 }) : { x: 0, y: 0 };
    return {
      left: `${((box.x + x) / view.width) * 100}%`,
      top: `${((box.y + y) / view.height) * 100}%`,
      width: `${(box.width / view.width) * 100}%`,
      height: `${(box.height / view.height) * 100}%`,
    };
  };

  const keepDrawing = (marks: ReadonlyArray<Mark>, added = sent, places = pins) =>
    writeDrawing(draftKey, { marks, sent: added, pins: places });
  /** Keeps a label that is still being typed with the drawing, however the tools get closed. */
  const openText = (mark: TextMark, isNew = false) => setEditing({ mark, base: mark, isNew });
  const editText = (base: TextMark, isNew: boolean) => {
    const mark = fitted(base);
    setEditing({ mark, base, isNew });
    const others = historyRef.current.marks.filter(({ id }) => id !== mark.id);
    keepDrawing(mark.text.trim() ? [...others, mark] : others);
  };
  const write = (next: History) => {
    historyRef.current = next;
    setHistory(next);
    setFailed(null);
    keepDrawing(next.marks);
  };
  const commit = (marks: ReadonlyArray<Mark>) => {
    restyling.current = null;
    const { past, marks: before } = historyRef.current;
    if (marks === before) return;
    write({ past: [...past, before].slice(-HISTORY_LIMIT), marks, future: [] });
  };
  const focusSurface = () => surfaceRef.current?.focus({ preventScroll: true });

  /** A label that grows past an edge moves back, and one taller than the view gets smaller. */
  const fitted = (mark: TextMark): TextMark => {
    const seen = seenOf(mark.frame);
    const sized = (size: number): TextMark => ({ ...mark, size });
    let next = sized(mark.size);
    // Smaller letters also wrap less, so a step at a time finds the largest that fit.
    while (layoutText(next).height > seen.height && next.size > MIN_TEXT_SIZE)
      next = sized(Math.max(MIN_TEXT_SIZE, next.size * 0.95));
    const typed = layoutText(next);
    return {
      ...next,
      at: {
        x: Math.max(seen.left, Math.min(mark.at.x, seen.right - typed.width - TEXT_MARGIN * scale)),
        y: Math.max(seen.top, Math.min(mark.at.y, seen.bottom - typed.height)),
      },
    };
  };

  const finishText = (keepSelected = false) => {
    if (!editing) return false;
    const { mark, base, isNew } = editing;
    setEditing(null);
    const { marks } = historyRef.current;
    const text = mark.text.replace(/\s+$/, "");
    if (!text) {
      keepDrawing(marks);
      if (!isNew) commit(marks.filter((candidate) => candidate.id !== mark.id));
      setSelectedId(null);
      return false;
    }
    const next = text === mark.text ? mark : fitted({ ...base, text });
    if (isNew) commit([...marks, next]);
    // Opening a label and leaving it as it was is nothing to undo.
    else if (JSON.stringify(next) !== JSON.stringify(marks.find(({ id }) => id === mark.id)))
      commit(marks.map((candidate) => (candidate.id === mark.id ? next : candidate)));
    setSelectedId(keepSelected ? mark.id : null);
    return true;
  };
  const endText = () => {
    finishText(true);
    focusSurface();
  };
  useCloseOnBack(editing !== null, endText);

  const step = (direction: "undo" | "redo") => {
    if (busy || pressRef.current) return;
    if (editing) return endText();
    restyling.current = null;
    setSelectedId(null);
    const { past, marks, future } = historyRef.current;
    if (direction === "undo") {
      const previous = past.at(-1);
      if (previous) write({ past: past.slice(0, -1), marks: previous, future: [marks, ...future] });
    } else {
      const next = future[0];
      if (next) write({ past: [...past, marks], marks: next, future: future.slice(1) });
    }
  };

  // Comments need somewhere to go, so only a choice between both is remembered.
  const remember = (next: AnnotationTool) => {
    if (destination && next !== "select") setLastMode(next === "comment" ? "comment" : "draw");
  };
  const selectTool = (next: AnnotationTool) => {
    finishText();
    remember(next);
    setTool(next);
    setHovered(null);
    setPointed(null);
    setOver(null);
    if (next !== "select") setSelectedId(null);
    if (next !== "comment" && !comment?.open) setComment(null);
    if (next === "pen" || next === "highlight") setInk(next);
    const nextShape = SHAPE_TOOLS.find((candidate) => candidate === next);
    if (nextShape) setShape(nextShape);
  };

  /** Restyles what is selected or being typed. Dragging through shades is one step to undo. */
  const resizeEraser = (next: number) => setStyle((current) => ({ ...current, eraser: next }));

  const restyle = (change: { color?: string; size?: number }) => {
    setStyle((current) => ({ ...current, ...change }));
    const styled = (mark: Mark) =>
      restyleMark(mark, {
        ...(change.color ? { color: change.color } : {}),
        ...(change.size === undefined
          ? {}
          : {
              size: TEXT_SIZES[change.size]! * scale,
              width:
                (mark.kind === "highlight" ? HIGHLIGHT_WIDTHS : PEN_WIDTHS)[change.size]! * scale,
            }),
      });
    if (editing) {
      editText(styled(editing.base) as TextMark, editing.isNew);
      return;
    }
    if (!selected) {
      // The eraser has a size of its own, so choosing one for strokes means drawing next.
      if ((tool === "erase" || (tool === "comment" && change.color)) && !comment?.open)
        selectTool(ink);
      return;
    }
    const step = `${selected.id}:${change.color ? "color" : "size"}`;
    const { marks, past } = historyRef.current;
    // Each size in a row starts from the first, so trying a large one leaves a label where it was.
    const from = (restyling.current === step && past.at(-1)) || marks;
    const next = from.map((mark) => {
      if (mark.id !== selected.id) return mark;
      const restyled = styled(mark);
      return restyled.kind === "text" && change.size !== undefined ? fitted(restyled) : restyled;
    });
    if (restyling.current === step) write({ past, marks: next, future: [] });
    else commit(next);
    restyling.current = step;
  };

  const removeComment = (id: string) => {
    if (!destination) return;
    // What only that picture showed is not in the chat any more, but it was not deleted.
    settle(
      new Map(
        [...sent].flatMap(([mark, ids]) => {
          const others = ids.filter((other) => other !== id);
          return others.length > 0 ? [[mark, others]] : [];
        }),
      ),
    );
    useComposerDraftStore.getState().removePreviewAnnotation(destination.target, id);
    setComment(null);
    focusSurface();
  };

  const removeSelected = () => {
    commit(historyRef.current.marks.filter((mark) => mark.id !== selectedId));
    setSelectedId(null);
  };

  const markAt = (point: Point): Mark | null =>
    historyRef.current.marks.findLast(
      (mark) =>
        showsAt(mark.frame, point) &&
        hitsMark(mark, toFrame(point, mark.frame), HIT_MARGIN * scale),
    ) ?? null;

  /** The comment whose number is at a point, for the tools that do not draw there. */
  const pinAt = (point: Point) =>
    comment || (tool !== "comment" && tool !== "select")
      ? undefined
      : comments.findLast(
          (region) =>
            showsAt(region.frame, point) &&
            hitsPin(region.pin, toFrame(point, region.frame), scale),
        );

  const overlaps = (mark: BoxMark, region: Region) => {
    const from = originOf(mark.frame);
    const to = originOf(region.frame);
    const x = mark.box.x + from.x - to.x - region.box.x;
    const y = mark.box.y + from.y - to.y - region.box.y;
    return (
      x < region.box.width &&
      y < region.box.height &&
      x + mark.box.width > 0 &&
      y + mark.box.height > 0
    );
  };

  /** Moves a mark but keeps its middle in view, so nothing can be moved out of reach. */
  const moveInView = (mark: Mark, dx: number, dy: number): Mark => {
    const { x, y } = markMiddle(mark);
    const seen = seenOf(mark.frame);
    // One that is scrolled past an edge already can only come back.
    return moveMark(
      mark,
      Math.min(Math.max(0, seen.right - x), Math.max(Math.min(0, seen.left - x), dx)),
      Math.min(Math.max(0, seen.bottom - y), Math.max(Math.min(0, seen.top - y), dy)),
    );
  };

  /**
   * What gets smaller towards a corner beyond an edge would follow it out of view, so it moves in
   * just enough to show as large a part of itself as before.
   */
  const keepShown = (before: Mark, mark: Mark): Mark => {
    const seen = seenOf(mark.frame);
    const was = { ...markBox(before), middle: markMiddle(before) };
    const is = { ...markBox(mark), middle: markMiddle(mark) };
    const shift = (axis: "x" | "y", side: "width" | "height", start: number, end: number) => {
      const share = Math.min(1, is[side] / (was[side] || 1));
      const low = start - Math.max(0, start - was.middle[axis]) * share;
      const high = end + Math.max(0, was.middle[axis] - end) * share;
      return Math.max(low, Math.min(high, is.middle[axis])) - is.middle[axis];
    };
    return moveMark(
      mark,
      shift("x", "width", seen.left, seen.right),
      shift("y", "height", seen.top, seen.bottom),
    );
  };

  /** A narrower label has more lines: it moves up to keep them in view, and stops once it is full. */
  const inView = (before: Mark, mark: Mark, handle: Handle): Mark | null => {
    if (mark.kind !== "text" || (handle !== "e" && handle !== "w")) return mark;
    const seen = seenOf(mark.frame);
    const { height } = markBox(mark);
    const from = markBox(before);
    if (height > Math.max(from.height, seen.height)) return null;
    // What was scrolled out of view already may stay there.
    const bottom = Math.max(seen.bottom, from.y + from.height);
    return { ...mark, at: { ...mark.at, y: Math.min(mark.at.y, bottom - height) } };
  };

  const startText = (point: Point, frame: string) => {
    const seen = seenOf(frame);
    const at = toFrame(point, frame);
    const fontSize = Math.min(TEXT_SIZES[size]! * scale, seen.height / 2);
    const height = fontSize * TEXT_LINE_HEIGHT;
    const x = Math.max(seen.left, Math.min(at.x, seen.right - fontSize));
    const y = Math.max(seen.top, Math.min(at.y - height / 2, seen.bottom - height));
    const mark: TextMark = {
      kind: "text",
      id: nextMarkId(),
      frame,
      color: style.color,
      width: 0,
      size: fontSize,
      text: "",
      at: { x, y },
      maxWidth: Math.max(
        fontSize * 2,
        Math.min(MIN_TEXT_WIDTH * scale, seen.width - 2 * TEXT_MARGIN * scale),
        seen.right - x - TEXT_MARGIN * scale,
      ),
    };
    setSelectedId(null);
    openText(mark, true);
  };

  /** Follows the pointer. Everything is in the pressed frame's units, so a scroll midway is fine. */
  const drag = (press: Press, points: ReadonlyArray<Point>, even: boolean) => {
    const { gesture } = press;
    const last = points.at(-1);
    if (!gesture || !last) return;
    const { marks } = historyRef.current;
    const at = toFrame(last, press.frame);
    switch (gesture.kind) {
      case "ink": {
        let next: ReadonlyArray<Point>;
        if (even) next = [gesture.start, constrain(gesture.start, at, "pen")];
        else {
          const added = [...gesture.mark.points];
          for (const point of points) {
            const next = toFrame(point, press.frame);
            const previous = added.at(-1)!;
            if (Math.hypot(next.x - previous.x, next.y - previous.y) >= 1.5 * scale)
              added.push(next);
          }
          if (added.length === gesture.mark.points.length) return;
          next = added;
        }
        gesture.mark = { ...gesture.mark, points: next };
        press.marks = [...marks, gesture.mark];
        break;
      }
      case "shape": {
        const { start, shape } = gesture;
        const to = even ? constrain(start, at, shape) : at;
        const base = {
          id: gesture.mark?.id ?? nextMarkId(),
          frame: press.frame,
          color: style.color,
          width: PEN_WIDTHS[size]! * scale,
        };
        gesture.mark =
          shape === "rect" || shape === "ellipse" || shape === "cover"
            ? { ...base, kind: shape, box: boxBetween(start, to) }
            : { ...base, kind: shape, from: start, to };
        press.marks = [...marks, gesture.mark];
        break;
      }
      case "move": {
        let dx = at.x - gesture.start.x;
        let dy = at.y - gesture.start.y;
        if (!gesture.moved && Math.hypot(dx, dy) < 3 * scale) return;
        gesture.moved = true;
        if (even) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        const moved = moveInView(gesture.mark, dx, dy);
        press.marks = gesture.copies
          ? [...marks, moved]
          : marks.map((mark) => (mark.id === moved.id ? moved : mark));
        break;
      }
      case "resize": {
        // What is resized ends at the edge, where its handle can still be grabbed.
        const seen = seenOf(press.frame);
        const to = {
          x: Math.max(seen.left, Math.min(seen.right, at.x - gesture.grab.x)),
          y: Math.max(seen.top, Math.min(seen.bottom, at.y - gesture.grab.y)),
        };
        const resized = inView(
          gesture.mark,
          resizeMark(gesture.mark, gesture.handle, to, even, seen),
          gesture.handle,
        );
        if (!resized) return;
        const shown = keepShown(gesture.mark, resized);
        press.marks = marks.map((mark) => (mark.id === shown.id ? shown : mark));
        break;
      }
      case "erase": {
        let next = press.marks ?? marks;
        for (const point of points) {
          for (const frame of new Set(next.map((mark) => mark.frame))) {
            if (!showsAt(frame, point)) continue;
            next = eraseMarks(
              next,
              frame,
              toFrame(gesture.last, frame),
              toFrame(point, frame),
              ERASER_RADII[eraser]! * scale,
              nextMarkId,
            );
          }
          gesture.last = point;
        }
        if (next === marks) return;
        press.marks = next;
        break;
      }
      case "region":
        gesture.box = boxBetween(gesture.start, at);
        setComment((current) => ({
          id: current?.id ?? nextFileCommentId(),
          open: current?.open ?? false,
          frame: press.frame,
          box: gesture.box!,
          label: null,
        }));
        return;
      case "place-text":
        return;
    }
    setLive(press.marks);
  };

  const begin = (
    press: Press,
    point: Point,
    even: boolean,
    element: { readonly rect: Rect; readonly label: string } | null,
  ) => {
    const at = toFrame(point, press.frame);
    if (tool === "pen" || tool === "highlight") {
      const widths = tool === "pen" ? PEN_WIDTHS : HIGHLIGHT_WIDTHS;
      const mark: InkMark = {
        kind: tool,
        id: nextMarkId(),
        frame: press.frame,
        color: style.color,
        width: widths[size]! * scale,
        points: [at],
      };
      press.gesture = { kind: "ink", mark, start: at };
      press.marks = [...historyRef.current.marks, mark];
      setLive(press.marks);
    } else if (tool === "erase") {
      press.gesture = { kind: "erase", last: point };
      drag(press, [point], even);
    } else if (tool === "comment") {
      press.gesture = { kind: "region", start: at, element, box: null };
      setHovered(null);
    } else if (tool === "text") press.gesture = { kind: "place-text" };
    else if (tool !== "select")
      press.gesture = { kind: "shape", shape: tool, start: at, mark: null };
    for (const { points, even } of press.early) drag(press, points, even);
    if (press.released) finish(press, point, false);
  };

  const finish = (press: Press, point: Point, cancelled: boolean) => {
    if (pressRef.current === press) pressRef.current = null;
    setLive(null);
    const { gesture } = press;
    if (!gesture) return;
    if (gesture.kind === "region") {
      const { box } = gesture;
      const minimum = MIN_SHAPE * (press.pointerType === "touch" ? 3 : 1) * scale;
      if (!cancelled && box && box.width >= minimum && box.height >= minimum) {
        setComment((current) => current && { ...current, open: true });
        commentInputRef.current?.focus({ preventScroll: true });
        return;
      }
      // A click that moves nothing leaves the open comment alone.
      if (cancelled || comment?.open) return setComment(comment?.open ? comment : null);
      const origin = originOf(press.frame);
      const half = (PIN_SIZE / 2) * scale;
      const { element } = gesture;
      const left = Math.max(0, element ? element.rect.x : point.x - half);
      const top = Math.max(0, element ? element.rect.y : point.y - half);
      const right = Math.min(
        view.width,
        element ? element.rect.x + element.rect.width : point.x + half,
      );
      const bottom = Math.min(
        view.height,
        element ? element.rect.y + element.rect.height : point.y + half,
      );
      setComment({
        id: nextFileCommentId(),
        open: true,
        frame: press.frame,
        label: element?.label ?? null,
        box: { x: left - origin.x, y: top - origin.y, width: right - left, height: bottom - top },
      });
      return;
    }
    if (cancelled) return;
    if (gesture.kind === "place-text") {
      startText(point, press.frame);
      return;
    }
    if (gesture.kind === "move" && !gesture.moved) {
      if (tool === "text" && gesture.mark.kind === "text") openText(gesture.mark);
      return;
    }
    if (gesture.kind === "shape") {
      const box = gesture.mark && markBox(gesture.mark);
      if (!box || Math.max(box.width, box.height) < MIN_SHAPE * scale) {
        setSelectedId(markAt(point)?.id ?? null);
        return;
      }
      setSelectedId(gesture.mark!.id);
    }
    if (press.marks) commit(press.marks);
  };

  const press = (event: PointerEvent, gesture: Gesture | null, frame: string): Press => {
    event.preventDefault();
    surfaceRef.current?.setPointerCapture(event.pointerId);
    const next: Press = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      frame,
      gesture,
      early: [],
      released: false,
      marks: null,
    };
    pressRef.current = next;
    return next;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (busy || event.button !== 0 || pressRef.current) return;
    const point = toView(event);
    if (editing) {
      // The click that ends a label only ends it.
      const kept = finishText(tool === "text");
      if (kept || tool !== "text") {
        event.preventDefault();
        focusSurface();
        return;
      }
    }
    const pin = pinAt(point);
    if (pin) {
      event.preventDefault();
      setSelectedId(null);
      setHovered(null);
      setComment({
        id: pin.annotation.id,
        saved: pin.annotation,
        open: true,
        frame: pin.frame,
        box: pin.box,
        label: null,
      });
      return;
    }
    if (!comment?.open) focusSurface();
    const hit =
      tool === "comment" || tool === "erase" || tool === "pen" || tool === "highlight"
        ? null
        : markAt(point);
    const grabs =
      hit &&
      (tool === "select" || hit.id === selectedId || (tool === "text" && hit.kind === "text"));
    if (hit && grabs) {
      const mark = event.altKey ? { ...hit, id: nextMarkId() } : hit;
      setSelectedId(mark.id);
      press(
        event,
        {
          kind: "move",
          mark,
          copies: mark !== hit,
          start: toFrame(point, hit.frame),
          moved: false,
        },
        hit.frame,
      );
      return;
    }
    setSelectedId(null);
    if (tool === "select") return;
    const next = press(event, null, page?.home() ?? PAGE_FRAME);
    const even = event.shiftKey;
    if (!page) {
      begin(next, point, even, null);
      return;
    }
    void page.locate(point).then((spot) => {
      if (pressRef.current !== next && !next.released) return;
      if (spot) next.frame = spot.frame;
      begin(next, point, even, spot?.element ?? null);
    });
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = pressRef.current;
    if (current) {
      if (!isPressMove(current, event)) return;
      const events = event.nativeEvent.getCoalescedEvents?.() ?? [];
      const points = (events.length > 0 ? events : [event.nativeEvent]).map(toView);
      if (current.gesture) drag(current, points, event.shiftKey);
      else current.early.push({ points, even: event.shiftKey });
      return;
    }
    if (event.pointerType === "touch" || busy) return;
    const point = toView(event);
    const pin = pinAt(point);
    setPointed(pin?.annotation.id ?? null);
    if (pin) {
      setOver("pointer");
      setHovered(null);
      return;
    }
    if (tool === "comment") {
      setOver(null);
      if (!page || comment || locating.current) return;
      locating.current = true;
      void page.locate(point).then((spot) => {
        locating.current = false;
        if (pressRef.current) return;
        const origin = spot && originOf(spot.frame);
        setHovered(
          spot?.element && origin
            ? {
                frame: spot.frame,
                box: {
                  ...spot.element.rect,
                  x: spot.element.rect.x - origin.x,
                  y: spot.element.rect.y - origin.y,
                },
              }
            : null,
        );
      });
      return;
    }
    const hit = tool === "erase" || tool === "pen" || tool === "highlight" ? null : markAt(point);
    setOver(
      hit &&
        (tool === "select" || hit.id === selectedId || (tool === "text" && hit.kind === "text"))
        ? event.altKey
          ? "copy"
          : "move"
        : null,
    );
  };

  const release = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const current = pressRef.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const point = toView(event);
    // A quick flick can end without a single move before it.
    if (event.type === "pointerup") {
      if (current.gesture) drag(current, [point], event.shiftKey);
      else current.early.push({ points: [point], even: event.shiftKey });
    }
    if (!current.gesture && !cancelled) {
      // The page has not answered yet; the press ends as soon as it does.
      current.released = true;
      pressRef.current = null;
      return;
    }
    finish(current, point, cancelled);
  };

  /**
   * Adds a comment, or `parts` of the drawing, to the chat with a picture. Returns the marks the
   * picture shows and the parts it had no room for, or `null` when it could not be added.
   */
  const deliver = async (
    region: CommentDraft | null,
    text: string,
    send: boolean,
    parts: ReadonlyArray<MarkPart>,
  ): Promise<{
    id: string;
    shown: ReadonlyArray<Mark>;
    left: ReadonlyArray<MarkPart>;
  } | null> => {
    if (!destination) return null;
    const { marks } = historyRef.current;
    let shown = marks;
    let left: ReadonlyArray<MarkPart> = [];
    const id = region?.id ?? nextFileCommentId();
    let canvas: HTMLCanvasElement | OffscreenCanvas;
    let rect: Rect;
    let where: string;
    if (page) {
      const outlined = region ? regionSpecs(region, "comment", scale, "picture") : [];
      const shot = await page.capture<Target & { readonly mark?: Mark }>(
        [...marks.map(markSpec), ...outlined],
        region ? [region] : parts,
        marks.map(partOf),
        region,
        (still) =>
          setCover((current) => {
            if (current) URL.revokeObjectURL(current);
            return still && URL.createObjectURL(still);
          }),
      );
      canvas = shot.canvas;
      shown = [...shot.shown].flatMap(({ mark }) => mark ?? []);
      left = region ? [] : (shot.left as ReadonlyArray<MarkPart>);
      rect = shot.region ?? { x: 0, y: 0, width: canvas.width, height: canvas.height };
      where = [
        // The name of an element can be the very text a cover hides.
        region && !marks.some((mark) => mark.kind === "cover" && overlaps(mark, region))
          ? region.label
          : null,
        shot.note,
        shot.left.length > 0 &&
          (region ? "the region continues beyond it" : "continues in the next picture"),
      ]
        .filter(Boolean)
        .join(", ");
    } else {
      const file = typeof target.file === "function" ? await target.file() : target.file;
      const surface = await paintOnImage(file, marks, view);
      if (!surface) return null;
      canvas = surface.canvas;
      const ratio = { x: canvas.width / view.width, y: canvas.height / view.height };
      rect = region
        ? {
            x: region.box.x * ratio.x,
            y: region.box.y * ratio.y,
            width: region.box.width * ratio.x,
            height: region.box.height * ratio.y,
          }
        : { x: 0, y: 0, width: canvas.width, height: canvas.height };
      where = location ?? "";
    }
    const { width, height } = canvas;
    rect = {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.max(1, Math.round(rect.width)),
      height: Math.max(1, Math.round(rect.height)),
    };
    // The page outlines the region itself, so its picture needs no second outline.
    const screenshot = crop(canvas, { width, height }, rect, region && !page ? "full" : "drawing");
    if (!screenshot) return null;
    const pictured = !target.marksOnly || marks.length > 0;
    const place = region
      ? `top-left (${rect.x}, ${rect.y}), size ${rect.width}×${rect.height} in ${width}×${height} ${target.marksOnly ? "viewport" : "original"}${pictured ? `, outlined in the attached ${screenshot.width}×${screenshot.height} image` : ""}`
      : `user drawing over the full image, top-left (0, 0), size ${width}×${height}`;
    const address = page?.address?.() ?? sourceName;
    // A query can name the very person or key that a cover hides.
    const source =
      /^https?:/.test(address) && marks.some(({ kind }) => kind === "cover")
        ? address.replace(/[?#].*$/, "")
        : address;
    const stored = await storeRegionAnnotation(
      destination.target,
      {
        id,
        pageUrl: source,
        pageTitle: source.split(/[\\/]/).pop() || source,
        comment: `${region ? `${text.trim()}\n` : ""}[${where ? `${where}, ` : ""}${place}]`,
        regions: [{ id, rect }],
        elements: [],
        strokes: [],
        styleChanges: [],
        createdAt: new Date().toISOString(),
        screenshot: pictured ? screenshot : null,
      },
      { onSend: send ? destination.onSend : undefined, keepFocus: region !== null },
    );
    return stored ? { id, shown, left } : null;
  };

  const lostCover = gt`The page changed and lost a cover. Cover it again.`;
  /** Whether every cover is still over the page. One that is not must not go unnoticed. */
  const coversHold = async () => {
    const isCover = ({ kind }: Mark) => kind === "cover";
    const { marks } = historyRef.current;
    if (!page?.lost || !marks.some(isCover)) return true;
    const lost = await page.lost(marks.filter(isCover).map(({ frame }) => frame));
    if (lost.length === 0) return true;
    commit(marks.filter((mark) => !isCover(mark) || !lost.includes(mark.frame)));
    return false;
  };

  const settle = (added: SavedDrawing["sent"], places = pins) => {
    setSent(added);
    setPins(places);
    keepDrawing(historyRef.current.marks, added, places);
  };

  const saveComment = async (text: string, send: boolean) => {
    if (!comment || busy) return;
    if (comment.saved && destination) {
      const { id } = comment.saved;
      const store = useComposerDraftStore.getState();
      store.setPreviewAnnotations(
        destination.target,
        (drafted ?? []).map((annotation) =>
          annotation.id === id
            ? {
                ...annotation,
                comment: [text.trim(), splitRegionComment(annotation).location]
                  .filter(Boolean)
                  .join("\n"),
              }
            : annotation,
        ),
      );
      setComment(null);
      focusSurface();
      return;
    }
    setBusy(true);
    setFailed(null);
    onSavingChange?.(true);
    const held = await coversHold().catch(() => false);
    const stored = held && (await deliver(comment, text, send, []).catch(() => null));
    setBusy(false);
    onSavingChange?.(false);
    if (!stored) {
      setFailed(held ? "comment" : "cover");
      return;
    }
    setComment(null);
    settle(
      target.save ? sent : withPicture(sent, stored.shown, stored.id),
      new Map([...pins, [comment.id, { frame: comment.frame, box: comment.box }]]),
    );
    focusSurface();
  };

  const close = () => {
    if (target.save && historyRef.current.marks.some(({ kind }) => kind === "cover"))
      toastManager.add({
        type: "warning",
        title: gt`The attached image is not covered`,
        description: gt`To cover it, finish with Done instead of Close.`,
      });
    onExit();
  };

  const done = async () => {
    if (busy || pressRef.current) return;
    finishText();
    const { marks } = historyRef.current;
    const waiting = marks.some((mark) => !sent.has(mark));
    if (marks.length === 0 || (!target.save && (!waiting || !destination))) return onExit();
    setSelectedId(null);
    setBusy(true);
    setFailed(null);
    onSavingChange?.(true);
    if (target.save) {
      const file = await (typeof target.file === "function"
        ? target.file().catch(() => null)
        : target.file);
      const flat =
        file &&
        (await flattenImage(
          { file, name: target.name, mimeType: target.mimeType },
          marks,
          view,
        ).catch(() => null));
      const edited = flat ? await target.save(flat).catch(() => null) : null;
      if (edited) {
        deleteDrawing(draftKey);
        return onSaved?.(edited);
      }
    } else {
      // One picture holds only so much of a long page, so the rest goes in the next.
      const held = await coversHold().catch(() => false);
      if (!held) {
        setBusy(false);
        toastManager.add({ type: "error", title: lostCover });
        onSavingChange?.(false);
        return;
      }
      let parts = marks.filter((mark) => !sent.has(mark)).map(partOf);
      let added = sent;
      while (parts.length > 0) {
        const result = await deliver(null, "", false, parts).catch(() => null);
        if (!result) break;
        const left = result.left.filter(({ mark }) => !result.shown.includes(mark));
        if (left.length === parts.length && left.every((part) => parts.includes(part))) break;
        parts = left;
        added = withPicture(
          added,
          marks.filter(
            (mark) =>
              result.shown.includes(mark) ||
              (!added.has(mark) && !left.some((part) => part.mark === mark)),
          ),
          result.id,
        );
        settle(added);
      }
      if (parts.length === 0) return onAdded();
    }
    setBusy(false);
    toastManager.add({
      type: "error",
      title: gt`The drawing could not be saved. Try again.`,
    });
    onSavingChange?.(false);
  };

  /** What was sent, or removed from the draft, leaves the content too. */
  const dropGone = useEffectEvent((ids: ReadonlySet<string>, added: SavedDrawing["sent"]) => {
    const isGone = (mark: Mark) => added.get(mark)?.every((id) => !ids.has(id)) ?? false;
    const { past, marks, future } = historyRef.current;
    if (![...past, marks, ...future].some((step) => step.some(isGone))) return;
    const keep = (step: ReadonlyArray<Mark>) => step.filter((mark) => !isGone(mark));
    write({ past: past.map(keep), marks: keep(marks), future: future.map(keep) });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows the composer draft, which the chat empties or edits while the tools are open
  useEffect(() => dropGone(new Set(drafted?.map(({ id }) => id)), sent), [drafted, sent]);

  const handleKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (isElementOfAnyWindow(event.target) && event.target !== ownerDocument.body) {
      const inside =
        surfaceRef.current?.contains(event.target) ||
        toolbarParent?.contains(event.target) ||
        page?.owns?.(event.target) ||
        (!inPanel && surfaceRef.current?.closest("[role=dialog]")?.contains(event.target));
      if (!inside || event.target.matches("input, textarea")) return;
    }
    if (busy || isContextMenuOpen()) return;
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (event.key === "Escape") {
      if (comment && !comment.open) {
        handled();
        setComment(null);
      } else if (selected) {
        handled();
        setSelectedId(null);
      } else if (inPanel && !comment) {
        handled();
        close();
      }
      return;
    }
    if (comment?.open) return;
    const mode = markupShortcut(event);
    if (mode && (mode === "draw" || destination)) {
      handled();
      // Picking a tool never leaves: only Done covers an attachment, so exiting stays explicit.
      if (mode === "comment") selectTool("comment");
      else if (!INK_TOOLS.some((candidate) => candidate === tool)) selectTool(ink);
      return;
    }
    const mac = isMacPlatform(navigator.platform);
    const mod = mac ? event.metaKey : event.ctrlKey;
    const otherMod = mac ? event.ctrlKey : event.metaKey;
    if (mod && !otherMod && !event.altKey) {
      const keys = resolveEventKeys(event);
      if (keys.has("z")) {
        handled();
        step(event.shiftKey ? "redo" : "undo");
      } else if (keys.has("y") && !mac) {
        handled();
        step("redo");
      }
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const arrow = ARROWS[event.key];
    if (arrow && selected) {
      handled();
      const distance = (event.shiftKey ? 10 : 1) * scale;
      const key = `${selected.id}:nudge`;
      const { marks, past } = historyRef.current;
      const next = marks.map((mark) =>
        mark.id === selected.id ? moveInView(mark, arrow[0] * distance, arrow[1] * distance) : mark,
      );
      if (restyling.current === key) write({ past, marks: next, future: [] });
      else commit(next);
      restyling.current = key;
      return;
    }
    if (arrow && tool === "comment") {
      handled();
      const frame = comment?.frame ?? page?.home() ?? PAGE_FRAME;
      const origin = originOf(frame);
      const width = view.width / 3;
      const height = view.height / 3;
      const box = comment
        ? nudge(
            { ...comment.box, x: comment.box.x + origin.x, y: comment.box.y + origin.y },
            arrow,
            event.shiftKey,
            view,
            scale,
          )
        : { x: width, y: height, width, height };
      setHovered(null);
      setComment({
        id: comment?.id ?? nextFileCommentId(),
        open: false,
        label: null,
        frame,
        box: { ...box, x: box.x - origin.x, y: box.y - origin.y },
      });
      return;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && selected) {
      handled();
      removeSelected();
      return;
    }
    // Enter on a focused button presses that button instead.
    if (
      event.key === "Enter" &&
      !(isElementOfAnyWindow(event.target) && event.target.closest("button"))
    ) {
      handled();
      if (comment) setComment({ ...comment, open: true });
      else if (selected?.kind === "text") openText(selected);
      else void done();
      return;
    }
    if (event.shiftKey) return;
    if (event.key === "[" || event.key === "]") {
      handled();
      const change = event.key === "]" ? 1 : -1;
      if (tool === "erase") resizeEraser(stepOf(eraser + change, ERASER_RADII.length));
      else restyle({ size: stepOf(size + change, SIZE_COUNT) });
      return;
    }
    const key = surfaceShortcutKey(event);
    const next = (Object.keys(TOOL_KEYS) as AnnotationTool[]).find(
      (candidate) => key !== null && TOOL_KEYS[candidate].includes(key),
    );
    if (!next || (next === "comment" && !destination)) return;
    handled();
    selectTool(next);
  });
  /** A click beside the content ends what is being typed or selected, and the keys keep working. */
  const handleBeside = useEffectEvent((event: MouseEvent) => {
    const surface = surfaceRef.current;
    if (!surface || busy || comment?.open || !isElementOfAnyWindow(event.target)) return;
    if (event.target === surface || !event.target.contains(surface)) return;
    event.preventDefault();
    finishText();
    setSelectedId(null);
    focusSurface();
  });
  // A shortcut can open the tools as well as the button, and both count as a choice.
  const rememberOpening = useEffectEvent(() => remember(tool));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for drawing keys anywhere around the surface and takes focus so they work at once
  useEffect(() => {
    const surface = surfaceRef.current;
    surface?.focus({ preventScroll: true });
    rememberOpening();
    const onKeyDown = (event: globalThis.KeyboardEvent) => handleKey(event);
    // Escape has to come before the dialog or panel around this hears it.
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") handleKey(event);
    };
    // A narrow window shows the panel as a sheet, which keeps the arrow keys to itself.
    surface?.addEventListener("keydown", onKeyDown);
    ownerDocument.addEventListener("keydown", onKeyDown);
    ownerDocument.addEventListener("keydown", onEscape, true);
    const onMouseDown = (event: MouseEvent) => handleBeside(event);
    ownerDocument.addEventListener("mousedown", onMouseDown);
    return () => {
      ownerDocument.removeEventListener("mousedown", onMouseDown);
      surface?.removeEventListener("keydown", onKeyDown);
      ownerDocument.removeEventListener("keydown", onKeyDown);
      ownerDocument.removeEventListener("keydown", onEscape, true);
    };
  }, [ownerDocument]);

  const handleWheel = useEffectEvent((event: WheelEvent) => {
    if (!page) return;
    if (event.ctrlKey) {
      if (busy || !page.zoom) return;
      event.preventDefault();
      setHovered(null);
      setPointed(null);
      return page.zoom(event);
    }
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.height : 1;
    page.scroll(toView(event), event.deltaX * unit * scale, event.deltaY * unit * scale);
    setHovered(null);
    setPointed(null);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- React's wheel listener is passive, and the page underneath has to scroll instead of this app
  useEffect(() => {
    const node = surfaceRef.current;
    if (!page || !node) return;
    const onWheel = (event: WheelEvent) => handleWheel(event);
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [page]);

  const cursor =
    tool === "erase"
      ? eraserCursor(ERASER_RADII[eraser]!)
      : over
        ? over
        : tool === "select"
          ? "default"
          : tool === "text"
            ? "text"
            : "crosshair";
  const selectedBox = selected && !editing ? markBox(selected) : null;
  const isLine = selected?.kind === "arrow" || selected?.kind === "line";
  const small = selectedBox && Math.max(selectedBox.width, selectedBox.height) < 24 * scale;

  const toolbar = (
    <AnnotationToolbar
      tool={tool}
      ink={ink}
      shape={shape}
      color={color}
      size={size}
      eraser={eraser}
      canComment={!!destination}
      canUndo={history.past.length > 0 || !!editing}
      canRedo={history.future.length > 0}
      adds={adds || (!target.save && !!destination && !!editing?.mark.text.trim())}
      busy={busy || !!comment?.open}
      floating={!inPanel}
      onTool={(next) => {
        selectTool(next);
        focusSurface();
      }}
      onColor={(next) => restyle({ color: next })}
      onSize={(next) => restyle({ size: next })}
      onEraser={resizeEraser}
      onStyleClosed={() => {
        restyling.current = null;
        if (!editing) focusSurface();
      }}
      onUndo={() => step("undo")}
      onRedo={() => step("redo")}
      removes={selected ? "mark" : history.marks.length > 0 || editing ? "drawing" : null}
      onRemove={() => {
        finishText();
        if (selected) removeSelected();
        else commit([]);
        focusSurface();
      }}
      onDone={() => void done()}
      onClose={close}
    />
  );

  return (
    <>
      <div
        ref={surfaceRef}
        tabIndex={0}
        role="application"
        aria-label={gt`Draw on ${{ name: shortName }}`}
        className="absolute inset-0 touch-none overflow-clip outline-none select-none"
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => release(event, false)}
        onPointerCancel={(event) => release(event, true)}
        onLostPointerCapture={(event) => {
          if (event.target === event.currentTarget) release(event, false);
        }}
        onPointerLeave={() => {
          setHovered(null);
          setPointed(null);
        }}
        onDoubleClick={(event) => {
          const hit = markAt(toView(event));
          if (tool === "select" && hit?.kind === "text") openText(hit);
        }}
      >
        {target.marksOnly ? (
          <p className="pointer-events-none absolute bottom-2 left-1/2 w-max max-w-[calc(100%-1rem)] -translate-x-1/2 rounded-md border border-border/60 bg-popover px-2 py-1 text-center text-xs text-muted-foreground shadow-sm">
            {gt`Only your marks and their position will be attached.`}
          </p>
        ) : null}
        {cover ? (
          <img src={cover} alt="" className="absolute inset-0 size-full" draggable={false} />
        ) : null}
        {page ? null : (
          <SpecLayer
            specs={specs}
            viewBox={`0 0 ${view.width} ${view.height}`}
            className="inset-0 size-full"
          />
        )}
        {layer && page?.layer
          ? createPortal(
              [...new Set(specs.map((spec) => spec.frame))].map((frame) => {
                const place = page.layer!.place(frame);
                return place ? (
                  <SpecLayer
                    key={frame}
                    specs={specs.filter((spec) => spec.frame === frame)}
                    viewBox={place.viewBox}
                    className="overflow-visible"
                    style={{
                      left: place.box.x,
                      top: place.box.y,
                      width: place.box.width,
                      height: place.box.height,
                    }}
                  />
                ) : null;
              }),
              layer,
            )
          : null}
        {hovered && !comment ? (
          <div
            className="pointer-events-none absolute"
            style={{
              ...placed(hovered.frame, hovered.box),
              borderRadius: COMMENT_RADIUS,
              boxShadow: outlineShadow(COMMENT_COLOR),
            }}
          />
        ) : null}
        {comment ? (
          // Forced colors drop the shadows and paint the transparent outline in a system color.
          <div
            ref={regionRef}
            className="pointer-events-none absolute outline-2 outline-transparent outline-solid"
            style={{
              ...placed(comment.frame, comment.box),
              borderRadius: COMMENT_RADIUS,
              // The rest of the content steps back while the region is chosen.
              boxShadow: `${outlineShadow(COMMENT_COLOR)}, 0 0 0 9999px color-mix(in srgb, var(--background) 45%, transparent)`,
            }}
          />
        ) : null}
        {selected && selectedBox ? (
          <div className="pointer-events-none absolute" style={placed(selected.frame, selectedBox)}>
            {isLine ? null : (
              <div
                className="absolute -inset-1.5 rounded-sm"
                style={{ boxShadow: outlineShadow("var(--ring)") }}
              />
            )}
            {markHandles(selected)
              .filter(({ handle }) => isLine || !small || handle === "se")
              .map(({ handle, x, y }) => (
                <div
                  key={handle}
                  className="pointer-events-auto absolute grid size-5 -translate-1/2 place-items-center"
                  style={{
                    cursor: HANDLE_CURSORS[handle],
                    left: handleOffset(x - selectedBox.x, selectedBox.width, isLine),
                    top: handleOffset(y - selectedBox.y, selectedBox.height, isLine),
                  }}
                  onPointerDown={(event) => {
                    if (busy || event.button !== 0 || pressRef.current) return;
                    event.stopPropagation();
                    focusSurface();
                    const at = toFrame(toView(event), selected.frame);
                    // The handle sits a little off the corner it moves.
                    const grab = { x: at.x - x, y: at.y - y };
                    press(event, { kind: "resize", mark: selected, handle, grab }, selected.frame);
                  }}
                >
                  <span className="size-2.5 rounded-full border-2 border-ring bg-background shadow-sm" />
                </div>
              ))}
          </div>
        ) : null}
        {editing ? (
          <textarea
            ref={(node) => {
              if (!node || node.ownerDocument.activeElement === node) return;
              node.focus({ preventScroll: true });
              node.setSelectionRange(node.value.length, node.value.length);
            }}
            key={editing.mark.id}
            aria-label={gt`Text label`}
            // The same side as in the finished mark, which starts on the left in every script.
            dir="ltr"
            rows={1}
            spellCheck={false}
            value={editing.mark.text}
            className="absolute m-0 block max-h-full resize-none overflow-x-hidden overflow-y-auto scrollbar-none border-0 bg-transparent p-0 text-start outline-none field-sizing-content [paint-order:stroke_fill] select-text"
            style={{
              ...placed(editing.mark.frame, { ...editing.mark.at, width: 0, height: 0 }),
              ...TEXT_FLOW,
              // Not squeezed by the edge it is about to move away from.
              width: "max-content",
              height: undefined,
              minWidth: "2px",
              maxWidth: editing.mark.maxWidth / scale,
              fontFamily: TEXT_FONT,
              fontWeight: TEXT_WEIGHT,
              fontSize: editing.mark.size / scale,
              color: editing.mark.color,
              caretColor: editing.mark.color,
              WebkitTextStroke: `${textOutlineWidth(editing.mark.size / scale)}px ${textOutline(editing.mark.color)}`,
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onPaste={(event) => {
              // A picture has no tab stops. Typed in, so undo still takes it back.
              const pasted = event.clipboardData.getData("text/plain");
              if (!pasted.includes("\t")) return;
              event.preventDefault();
              event.currentTarget.ownerDocument.execCommand(
                "insertText",
                false,
                pasted.replaceAll("\t", "    "),
              );
            }}
            onChange={(event) =>
              editText({ ...editing.base, text: event.target.value }, editing.isNew)
            }
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              event.stopPropagation();
              if (event.key !== "Escape" && (event.key !== "Enter" || event.shiftKey)) return;
              event.preventDefault();
              endText();
            }}
          />
        ) : null}
        <span aria-live="polite" className="sr-only">
          {comment && !comment.open
            ? gt`Selection ${{ width: Math.round(comment.box.width) }} by ${{ height: Math.round(comment.box.height) }} pixels`
            : comments.length > 0
              ? gt`Comment ${{ number: comments.length }} added to chat`
              : null}
        </span>
      </div>
      {comment?.open && destination ? (
        <Popover open={!voiceSetup}>
          <PopoverPopup
            keepMounted
            anchor={regionRef}
            width="md"
            padding="compact"
            sideOffset={10}
            initialFocus={commentInputRef}
            finalFocus={false}
            aria-label={gt`Region comment`}
          >
            <AssistantCitationCommentEditor
              key={comment.id}
              onVoiceSetupOpenChange={setVoiceSetup}
              citation={{
                regionId: comment.id,
                environmentId: destination.environmentId,
                projectId: destination.projectId,
                comment: comment.saved ? splitRegionComment(comment.saved).text : "",
              }}
              onRemove={comment.saved ? () => removeComment(comment.id) : undefined}
              inputRef={commentInputRef}
              onSubmit={(text) => {
                void saveComment(text, false);
                return true;
              }}
              {...(destination.onSend && !comment.saved
                ? {
                    onSubmitAndSend: (text: string) => {
                      void saveComment(text, true);
                      return true;
                    },
                  }
                : {})}
              onCancel={() => {
                setComment(null);
                setFailed(null);
                focusSurface();
              }}
            />
            {failed === "comment" || failed === "cover" ? (
              <span role="alert" className="text-xs text-destructive">
                {failed === "cover" ? lostCover : gt`Your comment could not be added. Try again.`}
              </span>
            ) : null}
          </PopoverPopup>
        </Popover>
      ) : null}
      {toolbarParent ? (
        createPortal(toolbar, toolbarParent)
      ) : (
        <div className="absolute top-2 left-1/2 z-10 -translate-x-1/2">{toolbar}</div>
      )}
    </>
  );
}
