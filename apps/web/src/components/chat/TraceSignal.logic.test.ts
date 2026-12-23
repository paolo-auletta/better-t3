import { describe, expect, it } from "vite-plus/test";

import { traceGroupPattern, tracePattern } from "./TraceSignal.logic";

const read = { itemType: "dynamic_tool", toolSurface: "browser", tone: "tool", label: "Browse" };
const command = { itemType: "command_execution", tone: "tool", label: "Ran", command: "pnpm test" };
const thought = { itemType: "reasoning", tone: "thinking", label: "Thought" };
const pattern = (...entries: ReadonlyArray<object>) => traceGroupPattern(entries as never);

describe("trace marks", () => {
  it("sorts every activity into one of four marks", () => {
    expect(tracePattern("brain")).toBe("think");
    expect(tracePattern("eye")).toBe("look");
    expect(tracePattern("globe")).toBe("look");
    expect(tracePattern("square-pen")).toBe("work");
    expect(tracePattern("terminal")).toBe("work");
    expect(tracePattern("bot")).toBe("wait");
  });

  it("marks a group by its weightiest step", () => {
    expect(pattern(thought)).toBe("think");
    expect(pattern(thought, read)).toBe("look");
    expect(pattern(read, read, command, thought)).toBe("work");
  });
});
