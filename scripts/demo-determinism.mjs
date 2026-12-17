/**
 * demo 确定性比对：独立跑两次 scripts/demo.mjs，逐字节比对输出文件（demo 输出没有时间戳列），
 * 打印 DEMO_DETERMINISM_LINES / DEMO_DETERMINISM_DIFFS，末行 DEMO_DETERMINISM_EXIT=0 表示两次完全一致。
 * 运行：node scripts/demo-determinism.mjs（或 npm run determinism:demo）。
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOG = resolve(ROOT, "publish/docs/checks/demo-output.txt");
const OUT = resolve(ROOT, "docs/checks/demo-determinism.txt");
const FIRST = join(ROOT, "publish/docs/checks/demo-output.first.log");
const lines = [];
const say = (line) => {
  lines.push(line);
  console.log(line);
};
const finish = (code) => {
  say("DEMO_DETERMINISM_EXIT=" + code);
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
  rmSync(FIRST, { force: true });
  process.exit(code);
};

function runDemo() {
  return spawnSync(process.execPath, [resolve(ROOT, "scripts/demo.mjs"), "--out", "publish"], { cwd: ROOT, encoding: "utf8" });
}

const first = runDemo();
if (first.status !== 0 || !existsSync(LOG)) {
  say("DEMO_RUN_1_FAILED exit=" + first.status);
  finish(1);
}
copyFileSync(LOG, FIRST);
const second = runDemo();
if (second.status !== 0 || !existsSync(LOG)) {
  say("DEMO_RUN_2_FAILED exit=" + second.status);
  finish(1);
}

const a = readFileSync(FIRST, "utf8").split("\n").filter((line) => line.length > 0);
const b = readFileSync(LOG, "utf8").split("\n").filter((line) => line.length > 0);
const diffs = [];
for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
  if (a[i] !== b[i]) diffs.push("line " + (i + 1) + "\n  run1: " + a[i] + "\n  run2: " + b[i]);
}
say("DEMO_DETERMINISM_LINES=" + a.length + " DEMO_DETERMINISM_DIFFS=" + diffs.length);
for (const line of diffs) say(line);
say("DEMO_INSTANCE_A_NO=" + ((a.find((l) => l.startsWith("[5] ")) ?? "").split("no=")[1] ?? ""));
say("DEMO_INSTANCE_B_NO=" + ((b.find((l) => l.startsWith("[5] ")) ?? "").split("no=")[1] ?? ""));
finish(diffs.length === 0 ? 0 : 1);
