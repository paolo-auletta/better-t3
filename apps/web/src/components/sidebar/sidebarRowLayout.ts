import type { SidebarRowLayout, SidebarRowToken } from "@t3tools/client-runtime/thread-row-layout";

export * from "@t3tools/client-runtime/thread-row-layout";

/**
 * A grouped card stays compact: the title takes the project name's place beside the project icon,
 * and the line it held folds away. Layouts that hide the project name stay as they are.
 */
export function groupedCardRowLayout(layout: SidebarRowLayout): SidebarRowLayout {
  const shown = [...layout.top, ...layout.middle, ...layout.bottom];
  const projectName = shown.find((token) => token.id === "projectName");
  const title = shown.find((token) => token.id === "title");
  if (projectName === undefined || title === undefined) return layout;
  const swap = (tokens: ReadonlyArray<SidebarRowToken>) =>
    tokens.flatMap((token) =>
      token.id === "projectName" ? [title] : token.id === "title" ? [] : [token],
    );
  return {
    ...layout,
    top: swap(layout.top),
    middle: swap(layout.middle),
    bottom: swap(layout.bottom),
    hidden: [...layout.hidden, projectName],
  };
}

const SHARED_TEXT_CLASS_NAME = "min-w-0 max-w-max basis-0 grow-[100]";

/**
 * Text items split a crowded line evenly and give back what they don't need, so a short branch
 * keeps its full width beside a long project name. Spacers get only what the text leaves over.
 */
export function sidebarRowItemFlexClassName(token: SidebarRowToken, titleStretches: boolean) {
  switch (token.id) {
    case "spacer":
      return "min-w-0 flex-1";
    case "title":
      // A crowded line still leaves the title a few characters.
      return titleStretches
        ? "min-w-12 basis-0 grow-[100]"
        : "min-w-12 max-w-max basis-0 grow-[100]";
    case "projectName":
      return SHARED_TEXT_CLASS_NAME;
    case "branch":
    case "environment":
      return token.form === "compact" ? "shrink-0" : SHARED_TEXT_CLASS_NAME;
    default:
      return "shrink-0";
  }
}
