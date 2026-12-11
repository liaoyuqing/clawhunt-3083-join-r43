// 确定性自检：确保基准日志存在（干净克隆里先跑一次 capture）→ 备份 → 再跑一次 capture → 归一化易变字段后逐行比对。
// 运行：npm run determinism；打印 DETERMINISM_LINES / DETERMINISM_DIFFS，全等时追加 DETERMINISM_OK 并以 0 退出。
// 结果同时写入 docs/checks/determinism.txt，便于随仓库一起留证。
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHECKS = resolve(ROOT, "publish/docs/checks");
const LOG = resolve(CHECKS, "ac-states.log");
const OUT = resolve(ROOT, "docs/checks/determinism.txt");
const BACKUP = join(tmpdir(), "clawhunt-3083-ac-states.prev.log");
const lines = [];
const say = (line) => {
  lines.push(line);
  console.log(line);
};

function capture() {
  return spawnSync(process.execPath, [resolve(ROOT, "scripts/capture.mjs"), "--out", "publish"], { cwd: ROOT, encoding: "utf8" });
}

/** 没有基准日志（如干净克隆）时先生成一份，不把「缺文件」当成失败。 */
if (!existsSync(LOG)) {
  say("BASELINE_MISSING=1 先跑一次 capture 生成基准日志");
  mkdirSync(CHECKS, { recursive: true });
  const first = capture();
  if (first.status !== 0 || !existsSync(LOG)) {
    say("BASELINE_FAILED exit=" + first.status);
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
    process.exit(1);
  }
}

copyFileSync(LOG, BACKUP);
const before = readFileSync(LOG, "utf8");

const run = capture();
if (run.status !== 0) {
  say("capture 重跑失败 exit=" + run.status);
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
  process.exit(1);
}
const after = readFileSync(LOG, "utf8");

/** 去掉行首 ISO 时间戳，并把 captcha 与申请编号这两种 mock 随机值归一化。 */
function normalize(text) {
  return text
    .split("\n")
    .map((line) => line.replace(/^\[[0-9T:.\-Z]+\] /, ""))
    .filter((line) => line.length > 0)
    .map((line) => line.replace(/captcha=[A-Z0-9]{4}/g, "captcha=<X>").replace(/no="JN-\d{4}-\d{6}"/g, "no=<N>"));
}

const a = normalize(before);
const b = normalize(after);
const diffs = [];
for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
  if (a[i] !== b[i]) diffs.push("line " + (i + 1) + "\n  before: " + a[i] + "\n  after : " + b[i]);
}
say("DETERMINISM_LINES=" + a.length + " DETERMINISM_DIFFS=" + diffs.length);
if (diffs.length > 0) {
  for (const d of diffs) say(d);
  process.exitCode = 1;
} else {
  say("DETERMINISM_OK");
}
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
