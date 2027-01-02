import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  type CaptainRequest,
  captainRequestText,
  isCaptainsOwn,
  pickCaptainRequest,
} from "@t3tools/client-runtime/state/captain";
import {
  buildPendingUserInputAnswers,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "@t3tools/client-runtime/state/pending-user-input";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  questionAnswerModel,
  seedUserInputDraftAnswers,
  userInputDraftKey,
  displacedCustomAnswer,
} from "@t3tools/client-runtime/state/thread-requests";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { UserInputAttachments } from "@t3tools/contracts/providerPolicy";
import { msg, T, useGT, useMessages } from "gt-react";
import {
  ArrowUpRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  KeyRoundIcon,
  LinkIcon,
  MessageCircleQuestionMarkIcon,
  ShieldIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import {
  carryDisplacedCustomAnswerIntoPrompt,
  derivePendingUserInputProgress,
} from "~/pendingUserInput";
import { getUploadedAttachments } from "~/lib/attachmentUploadQueue";
import {
  countQuestionAttachments,
  questionAttachmentDraftId,
  setQuestionAttachmentsAside,
  usePendingUserInputAnswers,
  usePendingUserInputQuestionIndex,
} from "~/questionAttachments";
import { derivePendingUserInputs } from "~/session-logic";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useEnvironmentScope } from "~/state/session";
import { captainRequestsAtom, shownCaptainRequestAtom, threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";

import ChatMarkdown from "../ChatMarkdown";
import { Button, InlineButton } from "../ui/button";
import { Input } from "../ui/input";
import { ChildApprovalBody } from "./ChildThreadApprovals";
import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";
import { LinkRequestCard } from "./LinkRequestCard";
import { SecretRequestCard } from "./SecretRequestCard";
import { StatusDockCard } from "./StatusDockCard";
import { pickedModel } from "./usePendingThreadRequests";

// The card's own header has the dismiss button.
const NO_DISMISS = () => {};
const NO_ANSWERS: Record<string, PendingUserInputDraftAnswer> = {};

type QuestionRequest = Extract<CaptainRequest, { readonly kind: "question" }>;

/** Moves the keyboard to the card once the request just picked is drawn. */
export const focusCaptainRequest = (view: Document) =>
  void requestAnimationFrame(() =>
    view
      .querySelector<HTMLElement>(
        "[data-captain-requests] :is([aria-pressed], input, textarea, button)",
      )
      ?.focus(),
  );

/** A thread's question, answered from the captain's chat. Its draft is the one the thread itself has. */
function QuestionBody({
  request,
  staleNote,
}: {
  readonly request: QuestionRequest;
  readonly staleNote: ReactNode;
}) {
  const gt = useGT();
  const m = useMessages();
  const { thread, question: pending } = request;
  const { environmentId, id: threadId } = thread;
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const stale = pending.responseCapability === "not_resumable";
  const canRespond = canOperate && !stale;
  const respond = useAtomCommand(threadEnvironment.respondToUserInput, { reportFailure: false });
  const [responding, setResponding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draftKey = userInputDraftKey(environmentId, threadId, pending.requestId);
  const stored = usePendingUserInputAnswers((state) => state[draftKey] ?? NO_ANSWERS);
  const index = usePendingUserInputQuestionIndex((state) => state[draftKey] ?? 0);
  const answers = seedUserInputDraftAnswers(pending.questions, stored);
  const progress = derivePendingUserInputProgress(pending.questions, answers, index);
  const active = progress.activeQuestion;

  const send = async (input: Parameters<typeof respond>[0]) => {
    if (responding || !canRespond) return;
    setResponding(true);
    setError(null);
    const result = await respond(input);
    setResponding(false);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      setError(
        thrownErrorMessage(squashAtomCommandFailure(result), m) ??
          m(msg("Failed to submit user input.")),
      );
    }
  };
  const advance = () => {
    const current = {
      ...seedUserInputDraftAnswers(
        pending.questions,
        usePendingUserInputAnswers.getState()[draftKey] ?? NO_ANSWERS,
      ),
    };
    const now = derivePendingUserInputProgress(pending.questions, current, index);
    if (!now.canAdvance) return;
    if (!now.isLastQuestion) {
      usePendingUserInputQuestionIndex.setState({ [draftKey]: index + 1 });
      return;
    }
    const resolved = buildPendingUserInputAnswers(pending.questions, current);
    if (resolved === null) return;
    // Files attached to the question in the thread itself go with the answer.
    const attachmentsByQuestionId: Record<string, UserInputAttachments[string]> = {};
    for (const question of pending.questions) {
      const key = questionAttachmentDraftId(
        environmentId,
        threadId,
        pending.requestId,
        question.id,
      );
      if (countQuestionAttachments([key]) === 0) continue;
      const draft = useComposerDraftStore.getState().getComposerDraft(key);
      const files = draft ? [...draft.images, ...draft.files] : [];
      const uploaded = getUploadedAttachments({ environmentId, images: files });
      if (!uploaded || uploaded.length < countQuestionAttachments([key])) {
        setError(m(msg("Wait for attachments to finish uploading, or remove failed uploads.")));
        return;
      }
      attachmentsByQuestionId[question.id] = uploaded as UserInputAttachments[string];
    }
    void send({
      environmentId,
      input: {
        threadId,
        requestId: pending.requestId,
        answers: resolved,
        ...(Object.keys(attachmentsByQuestionId).length > 0 ? { attachmentsByQuestionId } : {}),
        ...questionAnswerModel(
          pending,
          thread.modelSelection,
          pickedModel(scopeThreadRef(environmentId, threadId)),
        ),
      },
    });
  };
  const update = (questionId: string, answer: PendingUserInputDraftAnswer) =>
    usePendingUserInputAnswers.setState((state) => ({
      [draftKey]: { ...state[draftKey], [questionId]: answer },
    }));
  const submitCustom = (event: FormEvent) => {
    event.preventDefault();
    advance();
  };

  return (
    <>
      <ComposerPendingUserInputPanel
        pendingUserInputs={derivePendingUserInputs([pending])}
        cwd={thread.worktreePath ?? undefined}
        threadRef={scopeThreadRef(environmentId, threadId)}
        disabled={!canRespond}
        respondingRequestIds={responding ? [pending.requestId] : []}
        answers={answers}
        questionIndex={index}
        onToggleOption={(questionId, optionValue) => {
          const question = pending.questions.find((entry) => entry.id === questionId);
          if (question === undefined) return false;
          const answer = togglePendingUserInputOptionSelection(
            question,
            answers[questionId],
            optionValue,
          );
          const displaced = displacedCustomAnswer(answers[questionId], answer);
          const target = scopeThreadRef(environmentId, threadId);
          // An option replaces the typed answer and its files, so both wait in the thread's composer.
          const key = questionAttachmentDraftId(
            environmentId,
            threadId,
            pending.requestId,
            questionId,
          );
          if (setQuestionAttachmentsAside(key, target, target) === null) {
            setError(m(msg("The attachment limit has been reached.")));
            return false;
          }
          update(questionId, answer);
          if (displaced !== "") {
            const store = useComposerDraftStore.getState();
            store.setPrompt(
              target,
              carryDisplacedCustomAnswerIntoPrompt(
                store.getComposerDraft(target)?.prompt ?? "",
                displaced,
              ),
            );
          }
          return true;
        }}
        onAdvance={advance}
        onDismiss={NO_DISMISS}
        showHeader={false}
      />
      {active === null || active === undefined ? null : (
        <form className="flex items-center gap-2 px-4.5 pb-3.5" onSubmit={submitCustom}>
          {active.allowCustomAnswer === false ? (
            <span className="flex-1" />
          ) : (
            <div className="flex-1">
              <Input
                size="sm"
                value={progress.customAnswer}
                disabled={responding || !canRespond}
                placeholder={
                  active.options.length > 0 ? gt`Or type another answer` : gt`Type your answer`
                }
                aria-label={gt`Your own answer`}
                onChange={(event) =>
                  update(
                    active.id,
                    setPendingUserInputCustomAnswer(active, answers[active.id], event.target.value),
                  )
                }
              />
            </div>
          )}
          {/* One click on a single choice already answers; the rest need a way to say they are done. */}
          {active.multiSelect ||
          progress.customAnswer.trim() !== "" ||
          active.options.length === 0 ? (
            <Button
              type="submit"
              size="sm"
              disabled={!progress.canAdvance || responding || !canRespond}
            >
              {progress.isLastQuestion ? <T>Send answer</T> : <T>Next question</T>}
            </Button>
          ) : null}
        </form>
      )}
      {stale ? <p className="px-4.5 pb-3 text-xs text-muted-foreground">{staleNote}</p> : null}
      {error === null ? null : (
        <p role="alert" className="px-4.5 pb-3 text-xs text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

/** The way out of a question without an answer. */
function DismissQuestion({ request }: { readonly request: QuestionRequest }) {
  const gt = useGT();
  const { thread, question: pending } = request;
  const { environmentId, id: threadId } = thread;
  const canRespond = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const dismiss = useAtomCommand(threadEnvironment.dismissUserInput, "question dismissal");
  const [dismissing, setDismissing] = useState(false);
  if (!pending.dismissible) return null;
  return (
    <Button
      variant="ghost-muted"
      size="icon-xs"
      aria-label={gt`Dismiss question without answering`}
      title={gt`Dismiss question without answering`}
      disabled={dismissing || !canRespond}
      onClick={async () => {
        setDismissing(true);
        await dismiss({ environmentId, input: { threadId, requestId: pending.requestId } });
        setDismissing(false);
      }}
    >
      <XIcon />
    </Button>
  );
}

const REQUEST_ICON: Record<CaptainRequest["kind"], LucideIcon> = {
  approval: ShieldIcon,
  question: MessageCircleQuestionMarkIcon,
  secret: KeyRoundIcon,
  link: LinkIcon,
  action: MessageCircleQuestionMarkIcon,
};

/** A request's own card, without its frame: the dock is the frame here. */
const FRAMELESS =
  "p-1.5 *:border-0 *:bg-transparent *:p-0 *:[&>div:last-child]:border-0 *:[&>div:last-child]:bg-transparent";

function RequestBody(props: {
  readonly request: CaptainRequest;
  readonly onAskCaptain: (thread: ScopedThreadRef, title: string) => void;
}) {
  const m = useMessages();
  const { request } = props;
  const { thread } = request;
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const staleNote = (
    <T>
      Its session ended before you answered.{" "}
      <InlineButton onClick={() => props.onAskCaptain(threadRef, thread.title)}>
        Ask the captain to pick it up again
      </InlineButton>
    </T>
  );
  switch (request.kind) {
    case "question":
      return <QuestionBody request={request} staleNote={staleNote} />;
    case "approval":
      return (
        <ChildApprovalBody
          entry={{ thread: threadRef, approval: request.approval }}
          staleNote={staleNote}
        />
      );
    case "secret":
      return (
        <div className={FRAMELESS}>
          <SecretRequestCard
            environmentId={thread.environmentId}
            item={request.item}
            visibility="local"
          />
        </div>
      );
    case "link":
      return (
        <div className={FRAMELESS}>
          <LinkRequestCard
            environmentId={thread.environmentId}
            item={request.item}
            visibility="local"
          />
        </div>
      );
    case "action":
      return (
        <ChatMarkdown
          text={captainRequestText(request, m)}
          cwd={thread.worktreePath ?? undefined}
          threadRef={threadRef}
          className="max-h-96 overflow-y-auto px-4.5 py-3.5 text-foreground/85"
        />
      );
  }
}

/**
 * Everything a captain's threads need from the user, one at a time in the pill above its composer,
 * so nobody has to open a thread to unblock it.
 */
export function CaptainRequests(props: {
  readonly threadRef: ScopedThreadRef;
  readonly onOpenThread: (thread: ScopedThreadRef) => void;
  readonly onAskCaptain: (thread: ScopedThreadRef, title: string) => void;
}) {
  const gt = useGT();
  const requests = useAtomValue(captainRequestsAtom(props.threadRef));
  const { index, request, folded } = useAtomValue(shownCaptainRequestAtom(props.threadRef));
  if (request === undefined) return null;
  const pick = (next: number, fold = false) =>
    pickCaptainRequest(appAtomRegistry, props.threadRef, requests[next]!.key, fold);
  const own = isCaptainsOwn(request, props.threadRef);
  const title = own ? gt`Captain` : request.thread.title;
  const Icon = REQUEST_ICON[request.kind];
  return (
    <StatusDockCard
      key={request.key}
      data-captain-requests=""
      wide={request.kind !== "approval"}
      open={!folded}
      onOpenChange={(open) => pick(index, !open)}
      icon={<Icon aria-hidden className="text-warning" />}
      label={gt`${{ title }} needs you`}
      position={requests.length > 1 ? `${index + 1}/${requests.length}` : null}
      toggleTitle={folded ? gt`Show the request` : gt`Hide the request`}
      actions={
        <>
          {requests.length > 1 ? (
            <>
              <Button
                variant="ghost-muted"
                size="icon-xs"
                aria-label={gt`Previous request`}
                disabled={index === 0}
                onClick={() => pick(index - 1)}
              >
                <ChevronLeftIcon className="rtl:rotate-180" />
              </Button>
              <Button
                variant="ghost-muted"
                size="icon-xs"
                aria-label={gt`Next request`}
                disabled={index === requests.length - 1}
                onClick={() => pick(index + 1)}
              >
                <ChevronRightIcon className="rtl:rotate-180" />
              </Button>
            </>
          ) : null}
          {own ? null : (
            <Button
              variant="ghost-muted"
              size="icon-xs"
              aria-label={gt`Open thread`}
              title={gt`Open thread`}
              onClick={() =>
                props.onOpenThread(scopeThreadRef(request.thread.environmentId, request.thread.id))
              }
            >
              <ArrowUpRightIcon className="rtl:-scale-x-100" />
            </Button>
          )}
          {request.kind === "question" ? <DismissQuestion request={request} /> : null}
        </>
      }
    >
      <RequestBody request={request} onAskCaptain={props.onAskCaptain} />
    </StatusDockCard>
  );
}
