import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
  beginIssueCommentPost,
  editIssueCommentDraft,
  finishIssueCommentPost,
  issueCommentDraftAtom,
} from "@t3tools/client-runtime/state/issues";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { IssueCommentAudience, IssueRef } from "@t3tools/contracts/issue";
import { useMessages, msg, useGT } from "gt-react";
import { ArrowUpIcon, ChevronDownIcon } from "lucide-react";
import { useContext, useRef } from "react";
import { flushSync } from "react-dom";

import {
  TextFieldDictationCover,
  TextFieldSpeechControls,
  useTextFieldSpeech,
} from "~/speech/useTextFieldSpeech";
import { cn } from "~/lib/utils";
import { issueEnvironment, refreshIssueLists } from "~/state/issues";
import { useAtomCommand } from "~/state/use-atom-command";
import { markdownProseDirection } from "~/textDirection";

import { WORK_COLUMN_CLASS } from "../workList/WorkPage";
import { readableFailure } from "../pullRequest/pullRequestDetail.logic";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";

/** One line under the issue to comment in, which grows with what is written. */
export function IssueCommentComposer({
  environmentId,
  reference,
  issueUrl,
  blocked,
  audiences,
}: {
  environmentId: EnvironmentId;
  reference: IssueRef;
  issueUrl: string;
  /** Why the viewer cannot comment here; null when they can. */
  blocked: string | null;
  /** Each comment is an internal note unless the viewer picks a reply to the customer. */
  audiences: boolean;
}) {
  const m = useMessages();
  const gt = useGT();
  const registry = useContext(RegistryContext);
  const draftAtom = issueCommentDraftAtom(environmentId, issueUrl);
  const { audience, body, posting: submitting } = useAtomValue(draftAtom);
  const setBody = (body: string) => editIssueCommentDraft(registry, draftAtom, { body });
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const comment = useAtomCommand(issueEnvironment.comment, { reportFailure: false });
  const locked = blocked !== null || submitting;
  const speech = useTextFieldSpeech({
    environmentId,
    projectId: reference.projectId,
    ownerKey: JSON.stringify(["issue-comment", environmentId, reference]),
    text: body,
    textareaRef,
    onTextChange: setBody,
    disabled: locked,
  });

  const submit = async (text: string) => {
    if (blocked !== null) return;
    const pending = beginIssueCommentPost(registry, draftAtom, text);
    if (pending === null) return;
    const form = textareaRef.current?.form;
    if (form?.contains(document.activeElement)) form.focus({ preventScroll: true });
    const result = await comment({
      environmentId,
      input: {
        ...reference,
        body: pending.body,
        ...(audiences ? { audience: pending.audience } : {}),
      },
    });
    flushSync(() =>
      finishIssueCommentPost(registry, draftAtom, pending, result._tag === "Success"),
    );
    if (document.activeElement === form) textareaRef.current?.focus({ preventScroll: true });
    if (result._tag === "Success") refreshIssueLists(environmentId);
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: m(msg("The comment could not be posted")),
        description: readableFailure(
          squashAtomCommandFailure(result),
          m(msg("The tracker refused it.")),
        ),
      });
    }
  };
  const submitAfterDictation = () => speech.submitAfterDictation((text) => void submit(text));
  const submitDisabled =
    speech.preparing || (body.trim().length === 0 && !speech.blocksSubmission) || locked;

  return (
    <div className="scrollbar-gutter-both shrink-0 overflow-hidden border-t border-border/60 bg-background">
      <div className={cn(WORK_COLUMN_CLASS, "py-2.5")}>
        <form
          tabIndex={-1}
          className={cn(
            "relative flex items-end rounded-lg border border-input bg-popover shadow-xs/5 outline-none focus-within:border-ring dark:bg-input/32",
            audiences && audience === "internal" && "bg-warning-surface dark:bg-warning-surface",
          )}
          onSubmit={(event) => {
            event.preventDefault();
            submitAfterDictation();
          }}
        >
          <div className="min-w-0 flex-1">
            <TextFieldDictationCover speech={speech}>
              <textarea
                ref={textareaRef}
                dir={markdownProseDirection(body)}
                rows={1}
                className="field-sizing-content block max-h-64 min-h-9 w-full resize-none bg-transparent px-3 py-2 text-base text-foreground outline-none wrap-anywhere placeholder:text-muted-foreground disabled:opacity-64 sm:text-sm sm:leading-5"
                aria-label={gt`Add a comment`}
                placeholder={blocked ?? gt`Leave a comment`}
                value={body}
                // Lock while posting because success clears the draft.
                disabled={locked}
                readOnly={speech.freezesEditor}
                onChange={(event) => setBody(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                  if (
                    event.key === "Enter" &&
                    (event.metaKey || event.ctrlKey) &&
                    !event.shiftKey &&
                    !event.altKey
                  ) {
                    event.preventDefault();
                    if (!event.repeat) submitAfterDictation();
                  }
                }}
              />
            </TextFieldDictationCover>
          </div>
          <div className="flex shrink-0 items-center gap-1 p-1">
            {audiences ? (
              <Menu>
                <MenuTrigger
                  render={<Button type="button" size="xs" variant="ghost" disabled={locked} />}
                >
                  {audience === "internal" ? gt`Internal note` : gt`Reply to customer`}
                  <ChevronDownIcon aria-hidden className="size-3" />
                </MenuTrigger>
                <MenuPopup align="start">
                  <MenuRadioGroup
                    value={audience}
                    onValueChange={(audience: IssueCommentAudience) =>
                      editIssueCommentDraft(registry, draftAtom, { audience })
                    }
                  >
                    <MenuRadioItem value="internal" closeOnClick>
                      {gt`Internal note`}
                    </MenuRadioItem>
                    <MenuRadioItem value="public" closeOnClick>
                      {gt`Reply to customer`}
                    </MenuRadioItem>
                  </MenuRadioGroup>
                </MenuPopup>
              </Menu>
            ) : null}
            <TextFieldSpeechControls speech={speech} disabled={locked} />
            <button
              type="submit"
              className="flex size-7 items-center justify-center rounded-full bg-message-action text-message-action-foreground shadow-xs transition-all duration-150 enabled:cursor-pointer enabled:shadow-message-action/24 enabled:inset-shadow-control-highlight hover:scale-105 hover:bg-message-action-hover active:shadow-none active:inset-shadow-control-pressed disabled:pointer-events-none disabled:bg-foreground/12 disabled:text-muted-foreground disabled:shadow-none"
              disabled={submitDisabled}
              aria-label={
                submitting
                  ? gt`Posting comment`
                  : gt({ context: "verb, posts the comment" })`Comment`
              }
            >
              {submitting ? (
                <Spinner size="sm" aria-hidden />
              ) : (
                <ArrowUpIcon aria-hidden className="size-4" />
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
