const THREAD_DETAILS_PANEL_RESTING_BUTTON_SURFACE_CLASS = "bg-transparent shadow-none";

const THREAD_DETAILS_PANEL_HOVER_SURFACE_CLASS =
  "hover:!bg-black/[0.035] data-pressed:!bg-black/[0.035] dark:hover:!bg-white/[0.08] dark:data-pressed:!bg-white/[0.08]";

const THREAD_DETAILS_PANEL_HALF_HOVER_SURFACE_CLASS =
  "hover:bg-black/[0.035] dark:hover:bg-white/[0.08]";

const THREAD_DETAILS_PANEL_ROW_SURFACE_CLASS = `${THREAD_DETAILS_PANEL_RESTING_BUTTON_SURFACE_CLASS} ${THREAD_DETAILS_PANEL_HOVER_SURFACE_CLASS}`;
const THREAD_DETAILS_PANEL_SPLIT_GROUP_SURFACE_CLASS = `${THREAD_DETAILS_PANEL_HOVER_SURFACE_CLASS} has-[[data-popup-open]]:bg-black/[0.035] dark:has-[[data-popup-open]]:bg-white/[0.08]`;

// Rows keep their hover fill under a press; only small buttons react, as every other icon button does.
export const THREAD_DETAILS_PANEL_BUTTON_PRESS_CLASS =
  "transition-[box-shadow,scale] [&:not([aria-haspopup]):not(:disabled):not([aria-disabled=true])]:will-change-[scale] [&:active:not([aria-haspopup])]:scale-[0.97]";

// Every row shares three edges: icons 10px in, labels 36px in, and chevrons or values 10px from the end.
export const THREAD_DETAILS_PANEL_ROW_CONTENT_CLASS = "gap-2.5 px-2.5 text-left";

export const THREAD_DETAILS_PANEL_LABEL_CLASS =
  "[text-box:trim-both_cap_alphabetic] overflow-x-clip overflow-y-visible";

// Readings share the text size of the rows around them.
export const THREAD_DETAILS_PANEL_READING_CLASS = "text-[13px]";

const THREAD_DETAILS_PANEL_CONTROL_CLASS = `h-7 min-w-0 rounded-lg border-0 ${THREAD_DETAILS_PANEL_ROW_CONTENT_CLASS} text-[13px] font-medium text-foreground/80 hover:text-foreground`;

export const THREAD_DETAILS_PANEL_INLINE_CLASS = `${THREAD_DETAILS_PANEL_CONTROL_CLASS} px-2 ${THREAD_DETAILS_PANEL_RESTING_BUTTON_SURFACE_CLASS}`;

export const THREAD_DETAILS_PANEL_ROW_CLASS = `${THREAD_DETAILS_PANEL_CONTROL_CLASS} w-full justify-start ${THREAD_DETAILS_PANEL_ROW_SURFACE_CLASS}`;

export const THREAD_DETAILS_PANEL_SELECT_ROW_CLASS = `${THREAD_DETAILS_PANEL_ROW_CLASS} data-popup-open:!bg-black/[0.035] dark:data-popup-open:!bg-white/[0.08]`;

export const THREAD_DETAILS_PANEL_LOCKED_ROW_CLASS = `h-7 w-full min-w-0 justify-start rounded-lg border-0 ${THREAD_DETAILS_PANEL_ROW_CONTENT_CLASS} text-[13px] font-medium text-foreground/80 sm:h-7 sm:text-[13px]`;

export const THREAD_DETAILS_PANEL_ICON_CLASS = "size-4 shrink-0 text-muted-foreground";

// Pointing at a chevron's own button brightens it, as the sidebar's row actions do.
export const THREAD_DETAILS_PANEL_CHEVRON_CLASS =
  "size-4 shrink-0 text-muted-foreground in-[button:hover]:text-foreground in-data-popup-open:text-foreground";

export const THREAD_DETAILS_PANEL_ICON_ACTION_CLASS = `size-6 justify-center rounded-md border-transparent bg-transparent p-0 text-muted-foreground shadow-none hover:text-foreground sm:size-6`;

export const THREAD_DETAILS_PANEL_META_ACTION_CLASS = `h-6 gap-1 rounded-md border-transparent px-1.5 text-xs font-medium text-muted-foreground ${THREAD_DETAILS_PANEL_ROW_SURFACE_CLASS}`;

// Two buttons under one fill: the row lights up whole, and only the pointed icon brightens.
export const THREAD_DETAILS_PANEL_SPLIT_GROUP_CLASS = `group/details-split flex w-full items-center rounded-lg ${THREAD_DETAILS_PANEL_SPLIT_GROUP_SURFACE_CLASS}`;

export const THREAD_DETAILS_PANEL_SPLIT_PRIMARY_CLASS = `${THREAD_DETAILS_PANEL_CONTROL_CLASS} flex-1 justify-start group-hover/details-split:text-foreground ${THREAD_DETAILS_PANEL_RESTING_BUTTON_SURFACE_CLASS}`;

export const THREAD_DETAILS_PANEL_SPLIT_SECONDARY_CLASS = `${THREAD_DETAILS_PANEL_CONTROL_CLASS} h-auto min-h-7 w-9 self-stretch justify-center px-0 text-muted-foreground ${THREAD_DETAILS_PANEL_RESTING_BUTTON_SURFACE_CLASS}`;

// A linked item: a title over one line of details, tinted as a single row.
export const THREAD_DETAILS_PANEL_ITEM_CLASS = `relative isolate rounded-lg pb-1.5 ${THREAD_DETAILS_PANEL_HALF_HOVER_SURFACE_CLASS}`;

// The title's hit area covers the whole item, and the buttons on the details line sit above it.
export const THREAD_DETAILS_PANEL_ITEM_TITLE_CLASS = `${THREAD_DETAILS_PANEL_CONTROL_CLASS} static flex h-auto w-full items-start justify-start bg-transparent pt-1.75 pb-0 shadow-none before:absolute before:inset-0 before:-z-1 before:rounded-lg focus-visible:ring-0 focus-visible:before:ring-2 focus-visible:before:ring-ring focus-visible:before:ring-inset disabled:opacity-100 sm:h-auto [&>svg]:mt-px`;

export const THREAD_DETAILS_PANEL_ITEM_META_CLASS =
  "pointer-events-none mt-0.5 flex h-5 min-w-0 items-center gap-2 ps-9 pe-2.5 text-xs text-muted-foreground pointer-coarse:h-8 [&_a]:pointer-events-auto [&_button]:pointer-events-auto";

export const BACKGROUND_WORK_TOOLTIP = {
  side: "top",
  align: "center",
  sideOffset: 4,
  collisionAvoidance: { align: "shift", fallbackAxisSide: "none" },
} as const;
