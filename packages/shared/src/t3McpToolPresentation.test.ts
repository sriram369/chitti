import { describe, expect, it } from "vite-plus/test";

import {
  T3_MCP_TOOL_NAMES,
  resolveT3McpSummaryAction,
  resolveT3McpToolPresentation,
} from "./t3McpToolPresentation.ts";

describe("resolveT3McpToolPresentation", () => {
  it("recognizes every Chitti tool across provider prefixes and completion suffixes", () => {
    for (const tool of T3_MCP_TOOL_NAMES) {
      const presentation = resolveT3McpToolPresentation(tool);
      // Some tools' own names start as the server's prefix does.
      expect(presentation, tool).not.toBeNull();
      for (const prefix of [
        "mcp__chitti__",
        "mcp__chitti__",
        "mcp__chitti__",
        "Chitti.",
        "chitti.",
        "chitti-direct.",
        "mcp__chitti_direct__",
        "chitti/",
        "chitti:",
        "mcp_chitti_",
        "Chitti ",
        "chitti · ",
      ]) {
        expect(resolveT3McpToolPresentation(`${prefix}${tool} completed`), tool).toEqual(
          presentation,
        );
      }
      expect(resolveT3McpToolPresentation(`mcp__another-server__${tool}`), tool).toBeNull();
    }
  });
});

describe("resolveT3McpSummaryAction", () => {
  it("summarizes an action tool by the action each call ran", () => {
    expect(resolveT3McpSummaryAction("mcp__chitti__chitti_queue", { action: "list" })).toBe(
      "queue-list",
    );
    expect(resolveT3McpSummaryAction("chitti_queue", { action: "edit" })).toBe("queue-edit");
    expect(resolveT3McpSummaryAction("chitti_thread_transfer", { action: "status" })).toBe(
      "thread-transfers",
    );
    expect(resolveT3McpSummaryAction("chitti_thread_configure", {})).toBe("thread-configuration");
    expect(
      resolveT3McpSummaryAction("chitti_thread_configure", {
        toolName: "chitti_thread_configure",
        args: { modelSelection: { provider: "codex", model: "gpt-5" } },
      }),
    ).toBe("thread-configure");
    expect(resolveT3McpSummaryAction("schedule_task", { scheduledTaskId: "task-1" })).toBe(
      "schedule-update",
    );
    expect(resolveT3McpSummaryAction("delegate_task", { task: "x" })).toBe("delegate");
  });
});
