import { useGT } from "gt-react";
import type { ReactNode } from "react";

import { cn } from "../../lib/utils";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { THREAD_DETAILS_BLOCKS, type ThreadDetailsBlockId } from "./threadDetailsItems";

type Block = (typeof THREAD_DETAILS_BLOCKS)[number];

/** Where the work is and its branch read as one section, and so do the limits and the context. */
function sharesSection(first: Block, block: Block) {
  if (first.group !== null && block.group !== null) return true;
  return first.id === "usage" && block.id === "context";
}

/** Renders the card's blocks in the saved order. */
export function ThreadDetailsBlocks(props: {
  readonly order: ReadonlyArray<ThreadDetailsBlockId>;
  readonly blocks: Readonly<Record<ThreadDetailsBlockId, ReactNode>>;
}) {
  const gt = useGT();
  const shown = props.order
    .filter((id) => props.blocks[id] !== null)
    .map((id) => THREAD_DETAILS_BLOCKS.find((block) => block.id === id)!);
  const runs: Block[][] = [];
  for (const block of shown) {
    const last = runs.at(-1);
    if (last && sharesSection(last[0]!, block)) last.push(block);
    else runs.push([block]);
  }
  const groupTitles = { workspace: gt`Workspace`, versionControl: gt`Version Control` };

  return runs.map((run, index) => {
    const group = run[0]!.group;
    const rows = run.map((block) => (
      <div
        key={block.id}
        data-thread-details-block-id={block.id}
        className={cn(
          "has-[>div:last-child:empty]:hidden",
          group === null &&
            "[[data-thread-details-block-id]:has([data-thread-details-block]>*)~&]:-mt-4",
        )}
      >
        <div data-thread-details-block>{props.blocks[block.id]}</div>
      </div>
    ));
    return (
      <div
        // Stable while the order changes within a run, so the section keeps its children's state.
        key={
          group === null
            ? run[0]!.id
            : `${group}-${runs.slice(0, index).filter((other) => other[0]!.group === group).length}`
        }
        data-thread-details-unit
        // A unit hides when its blocks render nothing; a divider follows only a unit that shows.
        // `:not(:empty)` instead of `>*` makes WebKit restyle the page for each added icon.
        className={cn(
          "not-has-[[data-thread-details-block]>*]:hidden",
          "border-border/65 [[data-thread-details-unit]:has([data-thread-details-block]>*)~&]:border-t",
        )}
      >
        {group === null ? (
          rows
        ) : (
          <ThreadDetailsSection
            headingId={`thread-details-${run[0]!.id}-group-heading`}
            title={groupTitles[group]}
            showHeading={false}
            separated={false}
          >
            <div className="flex flex-col">{rows}</div>
          </ThreadDetailsSection>
        )}
      </div>
    );
  });
}
