import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { mSource } from "gt-react";
import { expect, it } from "vite-plus/test";

import { threadBackgroundView } from "./ThreadDockBackground";

const command = (id: string, text: string, extra: object = {}) =>
  ({
    taskId: id,
    kind: "command",
    description: text,
    command: text,
    awaited: true,
    ...extra,
  }) as never;
const view = (...tasks: never[]) =>
  threadBackgroundView(
    {
      environmentId: EnvironmentId.make("mac"),
      threadId: ThreadId.make("thread"),
      tasks,
      turnItems: [],
      runIsLive: false,
    },
    mSource,
  )!;

it("names a waiting command by its program, or by what the agent called it", () => {
  const plain = view(command("ci", "cd /private/tmp/worktree && make ci"));
  expect(plain).toMatchObject({ name: "make ci", waiting: true, forUser: false });
  expect(plain.commands[0]!.command).toBe("cd /private/tmp/worktree && make ci");
  expect(
    view(command("ci", 'sleep 5; export DIR="/Applications/A; B"; cargo test --all')).name,
  ).toBe("cargo test");
  expect(view(command("ci", "make ci", { description: "the full checks" })).name).toBe(
    "the full checks",
  );
  expect(view(command("dev", "vite dev", { awaited: false })).waiting).toBe(false);
});

it("puts what only the user can finish ahead of the rest", () => {
  const both = view(
    command("ci", "make ci"),
    command("login", "wait-for-login", { description: "Wait for sign-in", needsUserAction: true }),
  );
  expect(both).toMatchObject({ forUser: true, name: "Wait for sign-in" });
  expect(both.commands).toHaveLength(2);
  expect(view(command("a", "make a"), command("b", "make b")).name).toBeNull();
});
