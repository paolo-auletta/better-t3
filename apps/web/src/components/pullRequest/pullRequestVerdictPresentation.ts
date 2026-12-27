import type { PullRequestVerdict } from "@t3tools/client-runtime/pull-request-verdict";
import { msg, type Msg } from "gt-react";

import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CircleXIcon,
  EyeIcon,
  MessageSquareIcon,
} from "lucide-react";

import { PullRequestGlyph } from "./pullRequestIcons";

const GOOD = "text-emerald-600 dark:text-emerald-300/90";
const BAD = "text-destructive";
const WAITS = "text-amber-600 dark:text-amber-400/90";
const QUIET = "text-muted-foreground";

/** Each verdict's icon, its color, and the few words a list row has room for. */
export const PULL_REQUEST_VERDICTS: Record<
  PullRequestVerdict,
  { readonly Icon: typeof CircleCheckIcon; readonly tone: string; readonly words: string | Msg }
> = {
  merged: {
    Icon: PullRequestGlyph.merged,
    tone: "text-violet-600 dark:text-violet-300/90",
    words: msg({ context: "pull request state" })`Merged`,
  },
  closed: {
    Icon: PullRequestGlyph.closed,
    tone: QUIET,
    words: msg({ context: "pull request state" })`Closed`,
  },
  conflicts: { Icon: PullRequestGlyph.conflicting, tone: BAD, words: msg("Has conflicts") },
  failing: { Icon: CircleXIcon, tone: BAD, words: msg("Checks failing") },
  "changes-requested": { Icon: MessageSquareIcon, tone: WAITS, words: msg("Changes requested") },
  draft: {
    Icon: PullRequestGlyph.draft,
    tone: QUIET,
    words: msg({ context: "pull request state" })`Draft`,
  },
  "awaiting-action": { Icon: CircleDotIcon, tone: WAITS, words: msg("Awaiting action") },
  running: { Icon: CircleDotIcon, tone: WAITS, words: msg("Checks running") },
  "open-threads": { Icon: MessageSquareIcon, tone: WAITS, words: msg("Conversations open") },
  "your-review": { Icon: EyeIcon, tone: "text-foreground", words: msg("Your review") },
  "awaiting-review": { Icon: CircleDashedIcon, tone: QUIET, words: msg("Review required") },
  ready: { Icon: CircleCheckIcon, tone: GOOD, words: msg("Ready to merge") },
  passing: { Icon: CircleCheckIcon, tone: QUIET, words: msg("Checks passing") },
  open: {
    Icon: PullRequestGlyph.pullRequest,
    tone: QUIET,
    words: msg({ context: "pull request state" })`Open`,
  },
};
