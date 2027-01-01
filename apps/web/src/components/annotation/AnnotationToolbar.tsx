import { useGT } from "gt-react";
import {
  ChevronDownIcon,
  CircleIcon,
  EraserIcon,
  HighlighterIcon,
  MinusIcon,
  MousePointer2Icon,
  MoveUpRightIcon,
  PencilIcon,
  Redo2Icon,
  SquareIcon,
  Trash2Icon,
  TypeIcon,
  Undo2Icon,
  XIcon,
  createLucideIcon,
  type LucideIcon,
} from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode } from "react";

import { cn, isMacPlatform } from "~/lib/utils";
import { AddToChatIcon, RegionCommentIcon } from "../media/annotationIcons";
import { Button } from "../ui/button";
import { CustomShade } from "../ui/custom-shade";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ToggleGroup, ToggleGroupItem } from "../ui/toggle-group";
import type { InkMark, ShapeKind } from "./marks";

export type AnnotationTool = "select" | "comment" | InkMark["kind"] | ShapeKind | "text" | "erase";

/** The first key of a tool is the one its tooltip names. */
export const TOOL_KEYS: Readonly<Record<AnnotationTool, ReadonlyArray<string>>> = {
  select: ["v"],
  comment: ["c"],
  pen: ["d", "p"],
  highlight: ["h"],
  arrow: ["a"],
  line: ["l"],
  rect: ["r"],
  ellipse: ["o"],
  cover: ["b"],
  text: ["t"],
  erase: ["e"],
};

export const INK_TOOLS = ["pen", "highlight"] as const;
export const SHAPE_TOOLS = ["arrow", "line", "rect", "ellipse", "cover"] as const;

/** What a cover leaves behind: a solid box. */
const SolidSquareIcon = createLucideIcon("square-solid", [
  [
    "rect",
    { x: "3", y: "3", width: "18", height: "18", rx: "2", fill: "currentColor", key: "box" },
  ],
]);

const TOOL_ICONS: Readonly<Record<AnnotationTool, LucideIcon>> = {
  select: MousePointer2Icon,
  comment: RegionCommentIcon,
  pen: PencilIcon,
  highlight: HighlighterIcon,
  arrow: MoveUpRightIcon,
  line: MinusIcon,
  rect: SquareIcon,
  ellipse: CircleIcon,
  cover: SolidSquareIcon,
  text: TypeIcon,
  erase: EraserIcon,
};

export const DEFAULT_COLOR = "#ef4444";
export const COLORS = [
  DEFAULT_COLOR,
  "#f97316",
  "#facc15",
  "#22c55e",
  "#3b82f6",
  "#a855f7",
  "#ec4899",
  "#ffffff",
  "#000000",
] as const;

export const SIZE_COUNT = 3;

const ROVING_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]);

function useToolLabels(): Readonly<Record<AnnotationTool, string>> {
  const gt = useGT();
  const key = (tool: AnnotationTool) => TOOL_KEYS[tool][0]!.toUpperCase();
  return {
    select: gt`Select and move (${{ key: key("select") }})`,
    comment: gt`Comment (${{ key: key("comment") }})`,
    pen: gt`Pen (${{ key: key("pen") }})`,
    highlight: gt`Highlighter (${{ key: key("highlight") }})`,
    arrow: gt`Arrow (${{ key: key("arrow") }})`,
    line: gt`Line (${{ key: key("line") }})`,
    rect: gt`Rectangle (${{ key: key("rect") }})`,
    ellipse: gt`Ellipse (${{ key: key("ellipse") }})`,
    cover: gt`Cover up (${{ key: key("cover") }})`,
    text: gt`Text (${{ key: key("text") }})`,
    erase: gt`Eraser (${{ key: key("erase") }})`,
  };
}

/** A tool with a choice behind it. Drawing closes the choice, so picking the tool never costs an extra click. */
function ToolMenu({
  tool,
  label,
  menuLabel,
  onOpen,
  children,
}: {
  readonly tool: AnnotationTool;
  readonly label: string;
  readonly menuLabel: string;
  readonly onOpen: () => void;
  readonly children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const Icon: LucideIcon = TOOL_ICONS[tool];
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) onOpen();
      }}
    >
      <SharedTooltipTrigger
        side="bottom"
        label={label}
        render={<PopoverTrigger render={<ToggleGroupItem value={tool} aria-label={label} />} />}
      >
        <span className="flex items-center gap-1.5">
          <Icon />
          {/* Where every tool has to fit in one row, only the arrows can go. */}
          <ChevronDownIcon className="hidden size-3 opacity-50 @min-[33rem]:block" />
        </span>
      </SharedTooltipTrigger>
      <PopoverPopup
        padding="none"
        sideOffset={6}
        aria-label={menuLabel}
        // Focus stays on the drawing, so the next key still picks a tool.
        initialFocus={false}
        finalFocus={false}
      >
        <div className="p-1">{children(() => setOpen(false))}</div>
      </PopoverPopup>
    </Popover>
  );
}

/** Tools of one kind behind the one used last. */
function ToolFamily<T extends AnnotationTool>({
  tools,
  last,
  label,
  labels,
  onSelect,
}: {
  readonly tools: ReadonlyArray<T>;
  readonly last: T;
  readonly label: string;
  readonly labels: Readonly<Record<AnnotationTool, string>>;
  readonly onSelect: (tool: T) => void;
}) {
  return (
    <ToolMenu tool={last} label={labels[last]} menuLabel={label} onOpen={() => onSelect(last)}>
      {(close) => (
        <ToggleGroup
          variant="default"
          size="sm"
          aria-label={label}
          value={[last]}
          onValueChange={([next]) => {
            close();
            onSelect((next as T | undefined) ?? last);
          }}
        >
          {tools.map((tool) => {
            const ToolIcon: LucideIcon = TOOL_ICONS[tool];
            return (
              <SharedTooltipTrigger
                key={tool}
                side="bottom"
                label={labels[tool]}
                render={<ToggleGroupItem value={tool} aria-label={labels[tool]} />}
              >
                <ToolIcon />
              </SharedTooltipTrigger>
            );
          })}
        </ToggleGroup>
      )}
    </ToolMenu>
  );
}

function EraserMenu({
  label,
  size,
  onOpen,
  onSize,
}: {
  readonly label: string;
  readonly size: number;
  readonly onOpen: () => void;
  readonly onSize: (size: number) => void;
}) {
  const gt = useGT();
  const sizeLabels = [
    gt({ context: "stroke size" })`Extra small`,
    gt({ context: "stroke size" })`Small`,
    gt({ context: "stroke size" })`Medium`,
    gt({ context: "stroke size" })`Large`,
    gt({ context: "stroke size" })`Extra large`,
  ];
  return (
    <ToolMenu tool="erase" label={label} menuLabel={gt`Eraser size`} onOpen={onOpen}>
      {(close) => (
        <ToggleGroup
          variant="default"
          size="sm"
          aria-label={gt`Eraser size`}
          value={[String(size)]}
          onValueChange={([next]) => {
            close();
            if (next) onSize(Number(next));
          }}
        >
          {sizeLabels.map((sizeLabel, index) => (
            <SharedTooltipTrigger
              key={sizeLabel}
              side="bottom"
              label={sizeLabel}
              render={<ToggleGroupItem value={String(index)} aria-label={sizeLabel} />}
            >
              {/* A ring, like the one that follows the pointer. */}
              <span
                className="rounded-full border border-current opacity-80"
                style={{ width: 5 + index * 3, height: 5 + index * 3 }}
              />
            </SharedTooltipTrigger>
          ))}
        </ToggleGroup>
      )}
    </ToolMenu>
  );
}

function StylePicker({
  color,
  size,
  onColor,
  onSize,
  onClosed,
}: {
  readonly color: string;
  readonly size: number;
  readonly onColor: (color: string) => void;
  readonly onSize: (size: number) => void;
  readonly onClosed: () => void;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const colorLabels = [
    gt({ context: "stroke color" })`Red`,
    gt({ context: "stroke color" })`Orange`,
    gt({ context: "stroke color" })`Yellow`,
    gt({ context: "stroke color" })`Green`,
    gt({ context: "stroke color" })`Blue`,
    gt({ context: "stroke color" })`Purple`,
    gt({ context: "stroke color" })`Pink`,
    gt({ context: "stroke color" })`White`,
    gt({ context: "stroke color" })`Black`,
  ];
  const sizeLabels = [
    gt({ context: "stroke size" })`Small`,
    gt({ context: "stroke size" })`Medium`,
    gt({ context: "stroke size" })`Large`,
  ];
  const label = gt`Color and size`;
  // It sits among the tools but is not one, so its arrows stay out of theirs. React also bubbles
  // them out of the popup.
  const keepArrows = (event: KeyboardEvent) => {
    if (ROVING_KEYS.has(event.key)) event.stopPropagation();
  };
  // A custom shade matches no swatch, so Tab then lands on the first.
  const tabStop = Math.max(
    0,
    COLORS.findIndex((swatch) => swatch === color),
  );
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed();
      }}
    >
      <SharedTooltipTrigger
        side="bottom"
        label={label}
        render={
          <PopoverTrigger
            render={
              <Button size="icon-sm" variant="ghost" aria-label={label} onKeyDown={keepArrows} />
            }
          />
        }
      >
        <span
          className="size-4 rounded-full ring-1 ring-foreground/20 ring-inset forced-color-adjust-none"
          style={{ background: color }}
        />
      </SharedTooltipTrigger>
      <PopoverPopup padding="compact" sideOffset={6} aria-label={label}>
        <div className="w-54 space-y-3 pb-1" onKeyDown={keepArrows}>
          <div className="grid grid-cols-9" role="radiogroup" aria-label={gt`Stroke color`}>
            {COLORS.map((swatch, index) => (
              <SharedTooltipTrigger
                key={swatch}
                label={colorLabels[index]!}
                render={
                  <button
                    type="button"
                    aria-label={colorLabels[index]}
                    role="radio"
                    aria-checked={color === swatch}
                    tabIndex={index === tabStop ? 0 : -1}
                    className="group grid size-6 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-checked:ring-1 aria-checked:ring-foreground aria-checked:ring-inset"
                    onKeyDown={(event) => {
                      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                      const previous = event.key === "ArrowLeft" || event.key === "ArrowUp";
                      if (!previous && event.key !== "ArrowRight" && event.key !== "ArrowDown")
                        return;
                      event.preventDefault();
                      const next = (index + (previous ? -1 : 1) + COLORS.length) % COLORS.length;
                      const swatches =
                        event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
                          '[role="radio"]',
                        );
                      swatches?.[next]?.focus();
                      // Unlike a click, this keeps the choice open to step further.
                      onColor(COLORS[next]!);
                    }}
                    onClick={() => {
                      onColor(swatch);
                      setOpen(false);
                    }}
                  >
                    <span
                      className="size-3.5 rounded-full ring-1 ring-foreground/20 transition-transform ring-inset forced-color-adjust-none group-hover:scale-110 motion-reduce:transition-none"
                      style={{ background: swatch }}
                    />
                  </button>
                }
              />
            ))}
          </div>
          <CustomShade
            label={gt`Stroke color`}
            initial={color}
            onChange={onColor}
            onDone={() => setOpen(false)}
          >
            <ToggleGroup
              className="ms-auto"
              aria-label={gt`Stroke size`}
              value={[String(size)]}
              onValueChange={([next]) => {
                if (next) onSize(Number(next));
              }}
            >
              {sizeLabels.map((sizeLabel, index) => (
                <SharedTooltipTrigger
                  key={sizeLabel}
                  label={sizeLabel}
                  render={<ToggleGroupItem value={String(index)} aria-label={sizeLabel} />}
                >
                  <span className="grid size-3 place-items-center">
                    <span
                      className="rounded-full bg-current"
                      style={{ width: 4 + index * 4, height: 4 + index * 4 }}
                    />
                  </span>
                </SharedTooltipTrigger>
              ))}
            </ToggleGroup>
          </CustomShade>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export function AnnotationToolbar({
  tool,
  ink,
  shape,
  color,
  size,
  eraser,
  canComment,
  canUndo,
  canRedo,
  removes,
  adds,
  busy,
  floating,
  onTool,
  onColor,
  onSize,
  onEraser,
  onStyleClosed,
  onUndo,
  onRedo,
  onRemove,
  onDone,
  onClose,
}: {
  readonly tool: AnnotationTool;
  readonly ink: (typeof INK_TOOLS)[number];
  readonly shape: (typeof SHAPE_TOOLS)[number];
  readonly color: string;
  readonly size: number;
  readonly eraser: number;
  readonly canComment: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** What the bin takes: the selected mark, or else the whole drawing. */
  readonly removes: "mark" | "drawing" | null;
  /** Whether finishing puts something new in the chat, which the button then says. */
  readonly adds: boolean;
  readonly busy: boolean;
  /** On its own over a full-screen image instead of filling a panel's header. */
  readonly floating: boolean;
  readonly onTool: (tool: AnnotationTool) => void;
  readonly onColor: (color: string) => void;
  readonly onSize: (size: number) => void;
  readonly onEraser: (size: number) => void;
  readonly onStyleClosed: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onRemove: () => void;
  readonly onDone: () => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const labels = useToolLabels();
  const mac = isMacPlatform(navigator.platform);
  const undoLabel = gt`Undo (${{ key: mac ? "⌘Z" : "Ctrl+Z" }})`;
  const redoLabel = gt`Redo (${{ key: mac ? "⇧⌘Z" : "Ctrl+Shift+Z" }})`;
  const removeLabel =
    removes === "mark" ? gt`Delete (${{ key: mac ? "⌫" : "Delete" }})` : gt`Clear drawing`;
  const closeLabel = gt`Close (Esc)`;
  const single = (value: "comment" | "select" | "text"): ReactNode => {
    const Icon = TOOL_ICONS[value];
    return (
      <SharedTooltipTrigger
        side="bottom"
        label={labels[value]}
        render={<ToggleGroupItem value={value} aria-label={labels[value]} />}
      >
        <Icon />
      </SharedTooltipTrigger>
    );
  };
  const action = (label: string, disabled: boolean, onClick: () => void, icon: ReactNode) => (
    <SharedTooltipTrigger
      side="bottom"
      label={label}
      render={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          disabled={disabled || busy}
          onClick={onClick}
        />
      }
    >
      {icon}
    </SharedTooltipTrigger>
  );
  return (
    <div
      role="toolbar"
      aria-label={gt`Annotation tools`}
      className={cn(
        // Equal sides keep the tools centered when Done turns into Add to chat.
        "@container relative grid grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-x-1 text-popover-foreground @md:gap-x-3",
        floating
          ? "pointer-events-auto w-[min(37rem,calc(100vw-3rem))] gap-y-1 rounded-xl border border-border/70 bg-popover p-1 shadow-lg"
          : // Above the content, which a failure message hangs over.
            "z-40 w-full",
      )}
    >
      <div className="col-start-1 row-start-1 justify-self-start">
        <SharedTooltipTrigger
          side="bottom"
          label={closeLabel}
          render={
            <Button
              size="icon-sm"
              variant="ghost-muted"
              aria-label={closeLabel}
              disabled={busy}
              onClick={onClose}
            />
          }
        >
          <XIcon />
        </SharedTooltipTrigger>
      </div>
      <ScrollArea
        // Narrower than every tool, the row scrolls rather than growing or dropping one.
        scrollFade="horizontal"
        hideScrollbars
        focusRing={false}
        radius="none"
        className={cn(
          "col-start-2 row-start-1 min-w-0",
          // Floating has room for a second row, so too narrow for one the tools go under Close and Done.
          floating &&
            "col-span-3 col-start-1 row-start-2 @min-[25rem]:col-span-1 @min-[25rem]:col-start-2 @min-[25rem]:row-start-1",
        )}
      >
        <div className="mx-auto flex w-max items-center gap-1.5 @md:gap-3">
          <ToggleGroup
            disabled={busy}
            variant="default"
            size="sm"
            aria-label={gt`Annotation tools`}
            value={[tool]}
            onValueChange={([next]) => {
              // Pressing the tool in use keeps it.
              if (next) onTool(next as AnnotationTool);
            }}
          >
            {/* The group keeps touch targets from spilling onto neighbors only for its direct children. */}
            <div className="flex gap-0.5 *:pointer-coarse:after:min-w-auto">
              {single("select")}
              {canComment ? single("comment") : null}
            </div>
            {/* With the group's own gap, the same space as between the other clusters. */}
            <div className="ms-1 flex gap-0.5 *:pointer-coarse:after:min-w-auto @md:ms-2.5">
              <ToolFamily
                tools={INK_TOOLS}
                last={ink}
                label={gt`Pens`}
                labels={labels}
                onSelect={onTool}
              />
              <ToolFamily
                tools={SHAPE_TOOLS}
                last={shape}
                label={gt`Shapes`}
                labels={labels}
                onSelect={onTool}
              />
              {single("text")}
              <StylePicker
                color={color}
                size={size}
                onColor={onColor}
                onSize={onSize}
                onClosed={onStyleClosed}
              />
              <EraserMenu
                label={labels.erase}
                size={eraser}
                onOpen={() => onTool("erase")}
                onSize={onEraser}
              />
            </div>
          </ToggleGroup>
          <div className="flex gap-0.5">
            {action(undoLabel, !canUndo, onUndo, <Undo2Icon />)}
            {action(redoLabel, !canRedo, onRedo, <Redo2Icon />)}
            {action(removeLabel, !removes, onRemove, <Trash2Icon />)}
          </div>
        </div>
      </ScrollArea>
      <div className="col-start-3 row-start-1 justify-self-end">
        <Button
          size="xs"
          aria-label={adds ? gt`Add to chat` : gt`Done`}
          disabled={busy}
          onClick={onDone}
        >
          {adds ? (
            <>
              <AddToChatIcon />
              {/* The long name only where it leaves the tools centered. */}
              <span className="@min-[36rem]:hidden">{gt`Add`}</span>
              <span className="hidden @min-[36rem]:inline">{gt`Add to chat`}</span>
            </>
          ) : (
            gt`Done`
          )}
        </Button>
      </div>
    </div>
  );
}
