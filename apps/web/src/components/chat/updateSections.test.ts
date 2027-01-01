import { MessageId, RunId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import {
  deriveMessagesTimelineRows,
  timelineTurnFoldRunIdsByEntryId,
  timelineUpdateGroupIdForEntry,
  type MessagesTimelineRowsInput,
} from "./MessagesTimeline.logic";
import { updateGroupId, updateHeadline } from "./updateSections";
import { mSource } from "gt-react";

const time = (second: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString();
const report = (name: string) =>
  `${name} found two problems in the cleanup. The first is a missing check before a folder is ` +
  `removed, and the second is a label that never updates once the scan has finished.`;

const message = (
  id: string,
  run: string,
  second: number,
  text = id,
  role: "user" | "assistant" = "assistant",
  extra: object = {},
): TimelineEntry => ({
  kind: "message",
  id,
  createdAt: time(second),
  message: {
    id: MessageId.make(id),
    role,
    text,
    runId: RunId.make(run),
    createdAt: time(second),
    updatedAt: time(second),
    streaming: false,
    ...extra,
  },
});
const work = (id: string, run: string, second: number, item?: object): TimelineEntry => ({
  kind: "work",
  id,
  createdAt: time(second),
  entry: {
    id,
    runId: RunId.make(run),
    createdAt: time(second),
    label: id,
    tone: "info",
    ...(item ? { itemType: "notification" as const, projectedItem: { item } as never } : {}),
  },
});
const agent = (id: string, run: string, second: number, status = "completed"): TimelineEntry => ({
  kind: "event",
  id: `agent-${id}`,
  createdAt: time(second),
  projectedItem: {
    item: {
      id: `agent-${id}`,
      type: "subagent",
      runId: run,
      status,
      subagentId: id,
      childThreadId: `${id}-thread`,
    },
  } as never,
});
const wake = (id: string, run: string, second: number, outcome = "completed") =>
  work(`wake-${id}`, run, second, {
    type: "notification",
    source: { kind: "delegated_task", taskIds: [id] },
    outcome,
  });
const prompt = message("prompt", "r0", 0, "Review it", "user");

function present(
  timelineEntries: TimelineEntry[],
  {
    run,
    working = false,
    ...rest
  }: { run: string; working?: boolean } & Partial<MessagesTimelineRowsInput>,
) {
  return deriveMessagesTimelineRows({
    timelineEntries,
    latestRun: {
      runId: RunId.make(run),
      status: working ? "running" : "completed",
      startedAt: null,
      completedAt: working ? null : time(59),
    },
    isWorking: working,
    workingStatusDocked: true,
    turnDiffSummaries: [],
    supportsConversationRollback: false,
    ...rest,
  });
}
const ids = (rows: ReturnType<typeof present>) => rows.map((row) => row.id);
const label = (rows: ReturnType<typeof present>) =>
  rows.flatMap((row) => (row.kind === "turn-fold" ? [row.label] : []));

/** One launch, then each agent finishing on its own and waking the thread for a reply. */
function council(count: number, status = "completed") {
  const names = Array.from({ length: count }, (_, index) => `a${index + 1}`);
  return [
    prompt,
    work("launch", "r0", 1),
    ...names.map((name) => agent(name, "r0", 2, status)),
    message("started", "r0", 3, "The reviewers are running."),
    ...names.flatMap((name, index) => [
      wake(name, `r${index + 1}`, 10 + index * 4),
      work(`read-${name}`, `r${index + 1}`, 11 + index * 4),
      message(`reply-${name}`, `r${index + 1}`, 12 + index * 4, report(name)),
    ]),
  ];
}

describe("one answer at a time", () => {
  it.each([1, 2, 3, 4, 10])("keeps only the newest answer of %i staggered subagents", (count) => {
    const rows = present(council(count), { run: `r${count}` });
    expect(ids(rows)).toEqual(["prompt", "turn-fold:r0", `reply-a${count}`]);
    expect(label(rows)[0]).toContain(
      `, ${count} ${count === 1 ? "update" : "updates"}, ${count} ${count === 1 ? "subagent" : "subagents"}`,
    );
  });

  it("counts earlier updates while subagents still run, and says nothing of them in the text", () => {
    const entries = council(3)
      .map((entry) => (entry.id === "agent-a3" ? agent("a3", "r0", 2, "running") : entry))
      .slice(0, -3);
    const rows = present(entries, { run: "r2" });
    expect(ids(rows)).toEqual(["prompt", "turn-fold:r0", "reply-a2"]);
    expect(label(rows)).toEqual(["2 earlier updates"]);
  });

  it("replaces a short answer with a short note, and keeps a long report beside it", () => {
    const withNote = (answer: string) => [
      ...council(1).slice(0, -1),
      message("answer", "r1", 20, answer),
      message("note", "r2", 30, "Still waiting on a2."),
    ];
    const shown = (answer: string) =>
      ids(present(withNote(answer), { run: "r2" })).filter(
        (id) => id === "answer" || id === "note",
      );
    expect(shown(report("a1"))).toEqual(["note"]);
    expect(shown(report("a1").repeat(3))).toEqual(["answer", "note"]);
  });

  it("swaps answers only once the streaming one says something", () => {
    const streaming = (text: string) =>
      present(
        [
          ...council(2).slice(0, -1),
          message("reply-a2", "r2", 30, text, "assistant", { streaming: true }),
        ],
        { run: "r2", working: true, runningRunId: RunId.make("r2") },
      );
    expect(ids(streaming("Checking"))).toEqual(expect.arrayContaining(["reply-a1", "reply-a2"]));
    expect(ids(streaming(report("a2")))).not.toContain("reply-a1");
  });

  it("times the live turn on the line that counts the updates before it", () => {
    const rows = present(
      [
        prompt,
        message("started", "r0", 3, "The charts read from the device now."),
        message("tests", "r1", 6, "Two tests pass."),
        work("check", "r2", 9),
      ],
      {
        run: "r2",
        working: true,
        runningRunId: RunId.make("r2"),
        activeTurnStartedAt: time(9),
      },
    );
    expect(rows.find((row) => row.kind === "turn-fold")).toMatchObject({
      label: "1 earlier update",
      workingSince: time(9),
    });
    expect(rows.some((row) => row.kind === "working")).toBe(false);
  });

  it("opens to one line per update, and a line to the whole update", () => {
    const entries = council(3);
    const expandedRunIds = new Set([RunId.make("r0")]);
    const open = present(entries, { run: "r3", expandedRunIds });
    const lines = open.flatMap((row) => (row.kind === "update-line" ? [row] : []));
    expect(lines.map((row) => row.headline)).toEqual([
      "The reviewers are running.",
      "a1 found two problems in the cleanup.",
      "a2 found two problems in the cleanup.",
    ]);
    expect(ids(open)).not.toContain("reply-a1");
    expect(ids(open)).toContain("reply-a3");

    const read = present(entries, {
      run: "r3",
      expandedRunIds,
      expandedWorkGroupIds: new Set([lines[1]!.groupId]),
    });
    expect(ids(read).indexOf("reply-a1")).toBe(ids(read).indexOf("work-toggle:read-a1") + 1);
    expect(ids(read)).not.toContain("reply-a2");
  });

  it("gives a subagent its own row only when it failed or waits for the user", () => {
    const at = (status: string, extra: Partial<MessagesTimelineRowsInput> = {}) =>
      ids(
        present([prompt, agent("a1", "r0", 2, status), message("started", "r0", 3)], {
          run: "r0",
          ...extra,
        }),
      );
    expect(at("running")).not.toContain("agent-a1");
    expect(at("completed")).not.toContain("agent-a1");
    expect(at("failed")).toContain("agent-a1");
    expect(at("waiting")).toContain("agent-a1");
    expect(
      at("running", { subagentRequests: new Map([["a1-thread" as never, "approval"]]) }),
    ).toContain("agent-a1");
  });

  it("lists a working turn's subagents where they were launched, running ones first", () => {
    const live = (statuses: string[], extra: TimelineEntry[] = [], expanded: string[] = []) =>
      present(
        [
          prompt,
          work("launch", "r0", 1),
          ...statuses.map((status, index) => agent(`a${index + 1}`, "r0", 2, status)),
          ...extra,
        ],
        {
          run: "r0",
          working: true,
          runningRunId: RunId.make("r0"),
          expandedWorkGroupIds: new Set(expanded),
        },
      );
    const shown = (rows: ReturnType<typeof present>) =>
      rows.flatMap((row) =>
        row.kind === "event"
          ? (row.subagents ?? [row.projectedItem]).map(({ item }) => item.id as string)
          : [],
      );
    expect(shown(live(["running", "completed"]))).toEqual(["agent-a1", "agent-a2"]);
    // A failed read leaves them listed. The rows themselves drop their timers.
    const stale = present([prompt, work("launch", "r0", 1), agent("a1", "r0", 2, "running")], {
      run: "r0",
      stale: true,
      runningRunId: RunId.make("r0"),
    });
    expect(shown(stale)).toEqual(["agent-a1"]);

    const many = live([...Array.from({ length: 6 }, () => "completed"), "running", "running"]);
    expect(shown(many)).toEqual(["a1", "a2", "a3", "a4", "a7", "a8"].map((id) => `agent-${id}`));
    expect(many.find((row) => row.kind === "event")).toMatchObject({
      agentDisclosure: { count: 2, expanded: false },
    });

    // One that failed or waits always shows. It joins the same rows and leaves the button alone.
    for (const status of ["failed", "waiting"]) {
      const rows = live([...Array.from({ length: 7 }, () => "running"), status]);
      expect(shown(rows)).toEqual([1, 2, 3, 4, 5, 6, 8].map((n) => `agent-a${n}`));
      const row = rows.find((candidate) => candidate.kind === "event");
      expect(row).toMatchObject({ agentDisclosure: { count: 1, expanded: false } });
      const opened = live(
        [...Array.from({ length: 7 }, () => "running"), status],
        [],
        [row!.agentDisclosure!.groupId],
      );
      expect(shown(opened)).toHaveLength(8);
      expect(opened.find((candidate) => candidate.kind === "event")).toMatchObject({
        agentDisclosure: { count: 1, expanded: true },
      });
    }

    const steered = live(
      ["running", "completed"],
      [message("steer", "r0", 5, "Also the footer", "user", { inputIntent: "steer" })],
    );
    expect(shown(steered)).toContain("agent-a1");
  });

  it("keeps a running subagent in view when the updates around it fold", () => {
    const entries = council(3).map((entry) =>
      entry.id === "agent-a3" ? agent("a3", "r0", 2, "running") : entry,
    );
    const shown = ids(
      present(entries.slice(0, -3), {
        run: "r2",
        working: true,
        runningRunId: RunId.make("r2"),
      }),
    );
    expect(shown).toContain("agent-a3");
    expect(shown).not.toContain("agent-a1");

    // Once the turn is over, only an agent the server still tracks counts as running.
    const ended = (taskId: string) =>
      ids(
        present(entries.slice(0, -3), {
          run: "r2",
          pendingBackgroundTasks: [{ kind: "subagent", taskId }],
        }),
      );
    expect(ended("a3")).toContain("agent-a3");
    expect(ended("other")).not.toContain("agent-a3");
  });

  it("starts a new answer at every message of the user", () => {
    const entries = [
      ...council(2),
      message("steer", "r2", 40, "Also check the footer", "user", { inputIntent: "steer" }),
      message("footer", "r2", 45, report("The footer")),
    ];
    expect(ids(present(entries, { run: "r2" }))).toEqual([
      "prompt",
      "turn-fold:r0",
      "reply-a2",
      "steer",
      "footer",
    ]);
  });

  it("keeps the answer to a question when a subagent from before it reports", () => {
    const entries = [
      ...council(2).slice(0, -3),
      message("question", "q", 30, "What is a pool?", "user"),
      message("answer", "q", 31, report("A pool")),
      wake("a2", "r2", 35),
      message("reply-a2", "r2", 36, report("a2")),
    ];
    const shown = ids(present(entries, { run: "r2" }));
    expect(shown).toContain("answer");
    expect(shown).toContain("reply-a2");
  });

  it("maps a folded reply to the line that opens it", () => {
    const input: MessagesTimelineRowsInput = {
      timelineEntries: council(3),
      isWorking: false,
      turnDiffSummaries: [],
      supportsConversationRollback: false,
    };
    const runId = timelineTurnFoldRunIdsByEntryId(input, mSource).get("reply-a1");
    const groupId = timelineUpdateGroupIdForEntry(input, "reply-a1");
    expect(groupId).toBe(updateGroupId("wake-a1"));
    const rows = present(council(3), {
      run: "r3",
      expandedRunIds: new Set([runId!]),
      expandedWorkGroupIds: new Set([groupId!]),
    });
    expect(ids(rows)).toContain("reply-a1");
  });
});

it.each([
  ["## Round 7\n\nAll good.", "Round 7"],
  ["**Opus** approved [PR #12](https://x.dev/12). Gemini is next.", "Opus approved PR #12."],
  ["- `scan_all` passes v1.2 now", "scan_all passes v1.2 now"],
  ["```ts\nconst a = 1;\n```", "const a = 1;"],
])("names an update by its first sentence: %j", (markdown, headline) => {
  expect(updateHeadline(markdown)).toBe(headline);
});
