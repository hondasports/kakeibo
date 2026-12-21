import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isReportReady,
  isWaitingApproval,
  parseArguments,
  screenReadArgs,
  waitForReport,
} from "./wait-handoff-report.mjs";

describe("isReportReady", () => {
  it("accepts every final line of the handoff report format for the requested round", () => {
    for (const last of [
      "STATUS: DONE",
      "STATUS: BLOCKED",
      "VERDICT: CLEAN",
      "VERDICT: NEEDS_FIX",
    ]) {
      expect(isReportReady(`round: 2\n本文\n${last}\n\n`, 2), last).toBe(true);
    }
  });

  it("rejects an earlier round, an unfinished report and a final word inside a sentence", () => {
    expect(isReportReady("round: 1\nSTATUS: DONE\n", 2)).toBe(false);
    expect(isReportReady("round: 2\n作業中\n", 2)).toBe(false);
    expect(isReportReady("round: 2\n次は STATUS: DONE を書く\n", 2)).toBe(false);
    expect(isReportReady("round: 20\nSTATUS: DONE\n", 2)).toBe(false);
  });

  it("accepts CRLF line endings", () => {
    expect(isReportReady("round: 0\r\nSTATUS: DONE\r\n", 0)).toBe(true);
  });
});

describe("isWaitingApproval", () => {
  it("detects the approval prompt text passed by the caller", () => {
    expect(isWaitingApproval("...\nAllow this command? [y/N]\n", "Allow this command?")).toBe(true);
    expect(isWaitingApproval("running tests\n", "Allow this command?")).toBe(false);
  });

  it("never reports approval without a pattern", () => {
    expect(isWaitingApproval("Allow this command?", "")).toBe(false);
  });
});

describe("screenReadArgs", () => {
  it("builds the cmux 2.0 command for reading a terminal screen", () => {
    expect(screenReadArgs("term_abc123")).toEqual([
      "terminal",
      "term_abc123",
      "screen",
      "read",
      "--lines",
      "15",
    ]);
  });
});

describe("parseArguments", () => {
  it("defaults the timeout by whether approval prompts can be observed", () => {
    expect(parseArguments(["--report", "/tmp/r.md", "--round", "0"]).timeoutMinutes).toBe(30);
    expect(
      parseArguments([
        "--report",
        "/tmp/r.md",
        "--round",
        "1",
        "--surface",
        "s:1",
        "--approval-pattern",
        "Allow?",
      ]).timeoutMinutes,
    ).toBe(360);
  });

  it("requires the screen and the approval text together", () => {
    const base = ["--report", "/tmp/r.md", "--round", "0"];
    expect(() => parseArguments([...base, "--surface", "s:1"])).toThrow();
    expect(() => parseArguments([...base, "--approval-pattern", "Allow?"])).toThrow();
  });

  it("accepts a positive integer pid and rejects anything else", () => {
    const base = ["--report", "/tmp/r.md", "--round", "0"];
    expect(parseArguments([...base, "--pid", "4242"]).pid).toBe(4242);
    expect(parseArguments(base).pid).toBeNull();
    expect(() => parseArguments([...base, "--pid", "0"])).toThrow();
    expect(() => parseArguments([...base, "--pid", "abc"])).toThrow();
  });

  it("rejects a relative report path and a missing round", () => {
    expect(() => parseArguments(["--report", "r.md", "--round", "0"])).toThrow();
    expect(() => parseArguments(["--report", "/tmp/r.md"])).toThrow();
  });

  it("rejects a timeout or an interval that would never end or never pause", () => {
    const base = ["--report", "/tmp/r.md", "--round", "0"];
    expect(() => parseArguments([...base, "--timeout-minutes", "abc"])).toThrow();
    expect(() => parseArguments([...base, "--timeout-minutes", "0"])).toThrow();
    expect(() => parseArguments([...base, "--interval-seconds", "0"])).toThrow();
    expect(() => parseArguments([...base, "--interval-seconds", "abc"])).toThrow();
  });
});

describe("waitForReport", () => {
  let dir;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  const fakeClock = () => {
    let t = 0;
    return { now: () => t, sleep: async (ms) => void (t += ms) };
  };

  it("returns 0 once the report for the round is written", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    dir = mkdtempSync(path.join(os.tmpdir(), "handoff-wait-"));
    const report = path.join(dir, "report.md");
    const clock = fakeClock();
    let polls = 0;
    const sleep = async (ms) => {
      polls += 1;
      if (polls === 2) writeFileSync(report, "round: 1\n変更\nSTATUS: DONE\n");
      await clock.sleep(ms);
    };

    await expect(
      waitForReport(
        { report, round: 1, surface: "", timeoutMinutes: 30, intervalSeconds: 30 },
        { now: clock.now, sleep },
      ),
    ).resolves.toBe(0);
  });

  it("falls back to the 30 minute timeout once the screen cannot be read", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const missing = path.join(os.tmpdir(), "no-such-handoff", "report.md");
    const clock = fakeClock();
    let screenReads = 0;

    await expect(
      waitForReport(
        {
          report: missing,
          round: 0,
          surface: "s:1",
          approvalPattern: "Allow?",
          timeoutMinutes: 360,
          intervalSeconds: 30,
        },
        {
          ...clock,
          screen: () => {
            screenReads += 1;
            return null;
          },
        },
      ),
    ).resolves.toBe(1);
    expect(clock.now()).toBeLessThanOrEqual(31 * 60_000);
    expect(screenReads).toBe(1);
  });

  it("returns 2 on an approval prompt and 1 after the timeout", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const missing = path.join(os.tmpdir(), "no-such-handoff", "report.md");

    await expect(
      waitForReport(
        {
          report: missing,
          round: 0,
          surface: "s:1",
          approvalPattern: "Allow?",
          timeoutMinutes: 360,
          intervalSeconds: 30,
        },
        { ...fakeClock(), screen: () => "Allow? (y/n)" },
      ),
    ).resolves.toBe(2);
    await expect(
      waitForReport(
        { report: missing, round: 0, surface: "", timeoutMinutes: 1, intervalSeconds: 30 },
        fakeClock(),
      ),
    ).resolves.toBe(1);
  });
  it("returns 3 when the worker given by --pid has exited without a final report", async () => {
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    dir = mkdtempSync(path.join(os.tmpdir(), "handoff-wait-"));
    const report = path.join(dir, "report.md");
    writeFileSync(report, "round: 0\n作業中\n");
    const alive = [];

    await expect(
      waitForReport(
        { report, round: 0, surface: "", pid: 4242, timeoutMinutes: 30, intervalSeconds: 30 },
        { ...fakeClock(), isAlive: (pid) => (alive.push(pid), false) },
      ),
    ).resolves.toBe(3);
    expect(alive).toContain(4242);
    expect(logs.mock.calls.flat()).toContain("WORKER_EXITED");
  });

  it("reads the worker pid from the pid file next to the report and shows its exit code and log", async () => {
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    dir = mkdtempSync(path.join(os.tmpdir(), "handoff-wait-"));
    const report = path.join(dir, "report.md");
    writeFileSync(path.join(dir, "pid"), "777\n");
    writeFileSync(path.join(dir, "exit"), "0\n");
    writeFileSync(path.join(dir, "log"), "Agent error: Connection error\n");
    const checked = [];

    await expect(
      waitForReport(
        { report, round: 0, surface: "", pid: null, timeoutMinutes: 30, intervalSeconds: 30 },
        { ...fakeClock(), isAlive: (pid) => (checked.push(pid), false) },
      ),
    ).resolves.toBe(3);
    expect(checked).toEqual([777]);
    const printed = logs.mock.calls.flat().join("\n");
    expect(printed).toContain("exit: 0");
    expect(printed).toContain("Agent error: Connection error");
  });

  it("keeps waiting while the worker is alive and returns 0 when the report lands just before it exits", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    dir = mkdtempSync(path.join(os.tmpdir(), "handoff-wait-"));
    const report = path.join(dir, "report.md");
    let checks = 0;
    const isAlive = () => {
      checks += 1;
      if (checks < 3) return true;
      // 報告を書いた直後に終わる委譲先: 終了を見た時点で報告がそろっていれば完了とする
      writeFileSync(report, "round: 0\n変更\nSTATUS: DONE\n");
      return false;
    };

    await expect(
      waitForReport(
        { report, round: 0, surface: "", pid: 4242, timeoutMinutes: 30, intervalSeconds: 30 },
        { ...fakeClock(), isAlive },
      ),
    ).resolves.toBe(0);
    expect(checks).toBe(3);
  });

  it("does not report a worker exit when no pid is known", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    dir = mkdtempSync(path.join(os.tmpdir(), "handoff-wait-"));

    await expect(
      waitForReport(
        {
          report: path.join(dir, "report.md"),
          round: 0,
          surface: "",
          pid: null,
          timeoutMinutes: 1,
          intervalSeconds: 30,
        },
        { ...fakeClock(), isAlive: () => false },
      ),
    ).resolves.toBe(1);
  });

  it("returns 3 when the launcher recorded an exit code without ever starting the worker", async () => {
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    dir = mkdtempSync(path.join(os.tmpdir(), "handoff-wait-"));
    writeFileSync(path.join(dir, "exit"), "127\n");
    writeFileSync(path.join(dir, "log"), "run-worker: 起動できなかった: spawn codex ENOENT\n");

    await expect(
      waitForReport(
        {
          report: path.join(dir, "report.md"),
          round: 0,
          surface: "",
          pid: null,
          timeoutMinutes: 30,
          intervalSeconds: 30,
        },
        { ...fakeClock(), isAlive: () => true },
      ),
    ).resolves.toBe(3);
    const printed = logs.mock.calls.flat().join("\n");
    expect(printed).toContain("WORKER_EXITED");
    expect(printed).toContain("exit: 127");
    expect(printed).toContain("ENOENT");
  });

  it("does not attach exit code and log recorded for a different pid", async () => {
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    dir = mkdtempSync(path.join(os.tmpdir(), "handoff-wait-"));
    writeFileSync(path.join(dir, "pid"), "111\n");
    writeFileSync(path.join(dir, "exit"), "8\n");
    writeFileSync(path.join(dir, "log"), "前回の失敗\n");

    await expect(
      waitForReport(
        {
          report: path.join(dir, "report.md"),
          round: 0,
          surface: "",
          pid: 222,
          timeoutMinutes: 30,
          intervalSeconds: 30,
        },
        { ...fakeClock(), isAlive: () => false },
      ),
    ).resolves.toBe(3);
    const printed = logs.mock.calls.flat().join("\n");
    expect(printed).toContain("pid: 222");
    expect(printed).not.toContain("exit: 8");
    expect(printed).not.toContain("前回の失敗");
  });
});
