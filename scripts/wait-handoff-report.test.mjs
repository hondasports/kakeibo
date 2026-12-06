import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isReportReady,
  isWaitingApproval,
  parseArguments,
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
  it("detects the Devin CLI permission prompt", () => {
    expect(isWaitingApproval("...\n❭ Allow once\n")).toBe(true);
    expect(isWaitingApproval("running tests\n")).toBe(false);
  });
});

describe("parseArguments", () => {
  it("defaults the timeout by whether approval prompts can be observed", () => {
    expect(parseArguments(["--report", "/tmp/r.md", "--round", "0"]).timeoutMinutes).toBe(30);
    expect(
      parseArguments(["--report", "/tmp/r.md", "--round", "1", "--surface", "s:1"]).timeoutMinutes,
    ).toBe(360);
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
        { report: missing, round: 0, surface: "s:1", timeoutMinutes: 360, intervalSeconds: 30 },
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
        { report: missing, round: 0, surface: "s:1", timeoutMinutes: 360, intervalSeconds: 30 },
        { ...fakeClock(), screen: () => "❭ Allow" },
      ),
    ).resolves.toBe(2);
    await expect(
      waitForReport(
        { report: missing, round: 0, surface: "", timeoutMinutes: 1, intervalSeconds: 30 },
        fakeClock(),
      ),
    ).resolves.toBe(1);
  });
});
