import { useGT } from "gt-react";
import { BookmarkIcon } from "lucide-react";
import { memo } from "react";

import { cn } from "~/lib/utils";
import { stashSurface } from "./ComposerSurface";
import { ComposerBanner } from "./ComposerBanner";

export const ComposerStashBadge = memo(function ComposerStashBadge(props: {
  count: number;
  menuOpen: boolean;
  onToggleMenu: () => void;
}) {
  const gt = useGT();
  if (props.count === 0) return null;
  return (
    <ComposerBanner.Root
      width="content"
      data-composer-shoulder-tab
      className={cn(stashSurface, props.menuOpen && "opacity-0 pointer-events-none")}
    >
      <ComposerBanner.Row
        render={<button type="button" />}
        data-prompt-stash-badge="true"
        aria-label={gt`Stashed prompts: ${{ count: props.count }}. Open stash.`}
        aria-expanded={props.menuOpen}
        className="min-h-7 text-secondary-label hover:text-foreground [&:is(button)]:rounded-(--stash-radius)"
        onPointerDown={(event) => event.preventDefault()}
        onClick={props.onToggleMenu}
      >
        <ComposerBanner.Icon>
          <BookmarkIcon />
        </ComposerBanner.Icon>
        <ComposerBanner.Content>
          {gt({ context: "noun, saved prompts set aside for later" })`Stash`}
        </ComposerBanner.Content>
        <ComposerBanner.Actions>
          <ComposerBanner.Count className="text-secondary-label text-2xs">
            {props.count}
          </ComposerBanner.Count>
        </ComposerBanner.Actions>
      </ComposerBanner.Row>
    </ComposerBanner.Root>
  );
});
