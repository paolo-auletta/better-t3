import { useGT } from "gt-react";
import { SquareMousePointerIcon } from "lucide-react";
import type { MouseEvent, Ref } from "react";

import { formatShortcutLabel } from "~/keybindings";
import { useLastMarkupMode, useMarkupShortcuts } from "./markupShortcuts";
import { Button, type ButtonSize, type ButtonVariant } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

type Open = (event: MouseEvent<HTMLButtonElement>) => void;

/** Opens the drawing tools with the one used last; the toolbar switches between them. */
export function MarkupEntryButton({
  onComment,
  onDraw,
  disabled = false,
  blocked = false,
  blockedReason,
  variant = "ghost",
  size = "icon-xs",
  className,
  ref,
}: {
  readonly onComment?: Open | undefined;
  readonly onDraw?: Open | undefined;
  readonly disabled?: boolean;
  /** Keeps the button focusable while it cannot open, saying why if it knows. */
  readonly blocked?: boolean | undefined;
  readonly blockedReason?: string | undefined;
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly className?: string;
  readonly ref?: Ref<HTMLButtonElement>;
}) {
  const gt = useGT();
  const [last] = useLastMarkupMode();
  const { comment, draw } = useMarkupShortcuts();
  const commentKey = formatShortcutLabel(comment.shortcut);
  const drawKey = formatShortcutLabel(draw.shortcut);
  if (!onComment && !onDraw) return null;
  const open = onComment && (last === "comment" || !onDraw) ? onComment : onDraw!;
  const label =
    onComment && onDraw
      ? gt`Comment or draw`
      : onComment
        ? gt`Comment on a region`
        : gt({ context: "verb, opens the drawing tools" })`Draw`;
  const tooltip =
    (blocked ? blockedReason : undefined) ??
    (onComment && onDraw
      ? open === onComment
        ? gt`Start commenting (${{ commentKey }}), or draw with ${{ drawKey }}`
        : gt`Start drawing (${{ drawKey }}), or comment with ${{ commentKey }}`
      : onComment
        ? gt`Comment on a region (${{ key: commentKey }})`
        : gt`Draw (${{ key: drawKey }})`);
  return (
    <SharedTooltipTrigger
      label={tooltip}
      render={
        <Button
          ref={ref}
          type="button"
          variant={variant}
          size={size}
          className={className}
          aria-label={label}
          disabled={disabled}
          aria-disabled={blocked || undefined}
          onClick={blocked ? undefined : open}
        />
      }
    >
      <SquareMousePointerIcon aria-hidden />
    </SharedTooltipTrigger>
  );
}
