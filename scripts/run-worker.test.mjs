import {
  existsSync,
  mkdirSync,
  renameSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { EventEmitter } from "node:events";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { parseArguments, runWorker } from "./run-worker.mjs";

describe("parseArguments", () => {
  it("splits the handoff directory from the command after --", () => {
    expect(parseArguments(["--dir", "/tmp/h", "--", "node", "-e", "1", "--dir", "x"])).toEqual({
      dir: "/tmp/h",
      command: "node",
      args: ["-e", "1", "--dir", "x"],
    });
  });

  it("rejects a relative directory and a missing command", () => {
    expect(() => parseArguments(["--dir", "h", "--", "node"])).toThrow();
    expect(() => parseArguments(["--dir", "/tmp/h"])).toThrow();
    expect(() => parseArguments(["--dir", "/tmp/h", "--"])).toThrow();
  });
});

describe("runWorker", () => {
  let dir;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("closes stdin, records pid, log and exit code, and returns the child's exit code", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    dir = mkdtempSync(path.join(os.tmpdir(), "run-worker-"));
    writeFileSync(path.join(dir, "exit"), "9\n"); // 前のroundの終了コードは起動時に消える
    const awake = [];
    const script = [
      "let input = '';",
      "process.stdin.on('data', (d) => (input += d));",
      // stdinが閉じていれば、追加入力を待たずにendが届く
      "process.stdin.on('end', () => { console.log('stdin closed:' + JSON.stringify(input)); console.error('to stderr'); process.exit(3); });",
    ].join("");

    const code = await runWorker(
      { dir, command: process.execPath, args: ["-e", script] },
      { keepAwake: (pid) => awake.push(pid) },
    );

    expect(code).toBe(3);
    const pid = Number(readFileSync(path.join(dir, "pid"), "utf8"));
    expect(pid).toBeGreaterThan(0);
    expect(awake).toEqual([pid]);
    expect(readFileSync(path.join(dir, "exit"), "utf8").trim()).toBe("3");
    const log = readFileSync(path.join(dir, "log"), "utf8");
    expect(log).toContain('stdin closed:""');
    expect(log).toContain("to stderr");
  });

  it("appends to an existing log instead of overwriting earlier rounds", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    dir = mkdtempSync(path.join(os.tmpdir(), "run-worker-"));
    writeFileSync(path.join(dir, "log"), "round 0\n");

    await runWorker(
      { dir, command: process.execPath, args: ["-e", "console.log('round 1')"] },
      { keepAwake: () => {} },
    );

    expect(readFileSync(path.join(dir, "log"), "utf8")).toMatch(/^round 0\n[\s\S]*round 1/);
  });

  it("returns 127 and records it when the command cannot be started", async () => {
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    dir = mkdtempSync(path.join(os.tmpdir(), "run-worker-"));

    const code = await runWorker(
      { dir, command: path.join(dir, "no-such-command"), args: [] },
      { keepAwake: () => {} },
    );

    expect(code).toBe(127);
    expect(readFileSync(path.join(dir, "exit"), "utf8").trim()).toBe("127");
    expect(existsSync(path.join(dir, "pid"))).toBe(false);
  });

  it("never follows symlinks the worker planted in the handoff directory", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    dir = mkdtempSync(path.join(os.tmpdir(), "run-worker-"));
    const outside = mkdtempSync(path.join(os.tmpdir(), "run-worker-outside-"));
    try {
      for (const name of ["exit", "pid", "log"]) {
        writeFileSync(path.join(outside, name), "keep\n");
        symlinkSync(path.join(outside, name), path.join(dir, name));
      }
      // 委譲先が実行中に exit・pid をリンクへ差し替える
      const script = [
        "const fs = require('node:fs'); const p = require('node:path');",
        `const d = ${JSON.stringify(dir)}; const o = ${JSON.stringify(outside)};`,
        "for (const n of ['exit', 'pid']) { fs.rmSync(p.join(d, n), { force: true }); fs.symlinkSync(p.join(o, n), p.join(d, n)); }",
        "console.log('planted');",
      ].join("");

      const code = await runWorker(
        { dir, command: process.execPath, args: ["-e", script] },
        { keepAwake: () => {} },
      );

      expect(code).toBe(0);
      for (const name of ["exit", "pid", "log"]) {
        expect(readFileSync(path.join(outside, name), "utf8"), name).toBe("keep\n");
      }
      // pid まで差し替えられた起動は自分の記録と確かめられないので、exit は書かない（リンクもたどらない）
      expect(lstatSync(path.join(dir, "exit")).isSymbolicLink()).toBe(true);
      expect(lstatSync(path.join(dir, "log")).isSymbolicLink()).toBe(false);
      expect(readFileSync(path.join(dir, "log"), "utf8")).toContain("planted");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("announces the worker pid so the caller can wait on this launch rather than an earlier one", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const errors = [];
    vi.spyOn(process.stderr, "write").mockImplementation(
      (chunk) => (errors.push(String(chunk)), true),
    );
    dir = mkdtempSync(path.join(os.tmpdir(), "run-worker-"));

    await runWorker({ dir, command: process.execPath, args: ["-e", "0"] }, { keepAwake: () => {} });

    const pid = readFileSync(path.join(dir, "pid"), "utf8").trim();
    expect(errors.join("")).toContain(`RUN_WORKER pid=${pid}`);
  });

  it("does not write the exit code when a newer launch has taken over the pid file", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    dir = mkdtempSync(path.join(os.tmpdir(), "run-worker-"));
    // 後から起動した別の run-worker が pid を書き換えた状態を作る
    const script = `require('node:fs').writeFileSync(${JSON.stringify(path.join(dir, "pid"))}, '99999\\n')`;

    await runWorker(
      { dir, command: process.execPath, args: ["-e", script] },
      { keepAwake: () => {} },
    );

    expect(existsSync(path.join(dir, "exit"))).toBe(false);
  });

  it("refuses to write records when the handoff directory itself was swapped for a link", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    dir = mkdtempSync(path.join(os.tmpdir(), "run-worker-"));
    const outside = mkdtempSync(path.join(os.tmpdir(), "run-worker-outside-"));
    try {
      const script = [
        "const fs = require('node:fs');",
        `const d = ${JSON.stringify(dir)}; const o = ${JSON.stringify(outside)};`,
        "fs.renameSync(d, d + '.moved'); fs.symlinkSync(o, d);",
      ].join("");

      await runWorker(
        { dir, command: process.execPath, args: ["-e", script] },
        { keepAwake: () => {} },
      );

      expect(existsSync(path.join(outside, "exit"))).toBe(false);
    } finally {
      rmSync(outside, { recursive: true, force: true });
      rmSync(`${dir}.moved`, { recursive: true, force: true });
      rmSync(dir, { force: true });
    }
  });

  it("keeps running to the end and records the failure when the log cannot be written", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    dir = mkdtempSync(path.join(os.tmpdir(), "run-worker-"));
    const failingLog = () => {
      const stream = new EventEmitter();
      stream.write = () => {
        queueMicrotask(() =>
          stream.emit("error", Object.assign(new Error("EFBIG"), { code: "EFBIG" })),
        );
        return true;
      };
      stream.end = (callback) => callback();
      return stream;
    };

    const code = await runWorker(
      { dir, command: process.execPath, args: ["-e", "console.log('x'); process.exit(4)"] },
      { keepAwake: () => {}, createLog: failingLog },
    );

    expect(code).toBe(4);
    expect(readFileSync(path.join(dir, "exit"), "utf8").trim()).toBe("4");
    expect(readFileSync(path.join(dir, "log-error"), "utf8")).toContain("EFBIG");
  });
});
