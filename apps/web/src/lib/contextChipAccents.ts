/** Three families share the chat's references, so a color tells what a name is. */
const FILES = "oklch(0.62 0.1 250)";
const CONVERSATIONS = "oklch(0.62 0.1 300)";
const TOOLS = "oklch(0.62 0.09 50)";

export const CONTEXT_CHIP_ACCENTS = {
  image: FILES,
  video: FILES,
  file: FILES,
  mention: FILES,
  terminal: FILES,
  element: FILES,
  "preview-annotation": CONVERSATIONS,
  "review-comment": CONVERSATIONS,
  "pull-request": "oklch(0.62 0.02 259)",
  "pr-open": "oklch(0.62 0.134 163)",
  "pr-draft": "oklch(0.62 0.02 259)",
  "pr-merged": "oklch(0.62 0.16 292)",
  "pr-closed": "oklch(0.62 0.16 16)",
  skill: TOOLS,
  model: TOOLS,
  thread: CONVERSATIONS,
  environment: TOOLS,
  citation: CONVERSATIONS,
  "doc-pdf": "oklch(0.62 0.16 24)",
  "doc-word": "oklch(0.62 0.136 248)",
  "doc-spreadsheet": "oklch(0.62 0.134 148)",
  "doc-slides": "oklch(0.62 0.134 56)",
  "doc-epub": "oklch(0.62 0.16 291)",
} as const;

export type ContextChipAccentKind = keyof typeof CONTEXT_CHIP_ACCENTS;

export function contextChipColorVariable(kind: ContextChipAccentKind): string {
  return `--context-chip-${kind}`;
}
