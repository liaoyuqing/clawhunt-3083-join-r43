// 确定性自检：确保基准日志存在（干净克隆里先跑一次 capture）→ 备份 → 再跑一次 capture → 去掉首列时间戳后逐字节比对。
// 运行：npm run determinism（或 node scripts/determinism.mjs --out publish-rNN）；打印 DETERMINISM_LINES / DETERMINISM_DIFFS，末行 DETERMINISM_EXIT=0 表示两次运行完全一致。
// 结果同时写入 docs/checks/determinism.txt，便于随仓库一起留证。
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
/* 与 repro.mjs 一样支持 --out <目录>：证据直接写进发布快照，不必再手工拷贝。 */
const OUT_ARG = process.argv.indexOf("--out");
const PUBLISH = OUT_ARG > 0 ? process.argv[OUT_ARG + 1] : "publish";
const CHECKS = resolve(ROOT, PUBLISH, "docs/checks");
const LOG = resolve(CHECKS, "ac-states.log");
const OUT = OUT_ARG > 0 ? resolve(CHECKS, "determinism.txt") : resolve(ROOT, "docs/checks/determinism.txt");
const BACKUP = join(tmpdir(), "clawhunt-3083-ac-states.prev.log");
const lines = [];
const say = (line) => {
  lines.push(line);
  console.log(line);
};

function capture() {
  return spawnSync(process.execPath, [resolve(ROOT, "scripts/capture.mjs"), "--out", PUBLISH], { cwd: ROOT, encoding: "utf8" });
}

/** 没有基准日志（如干净克隆）时先生成一份，不把「缺文件」当成失败。 */
if (!existsSync(LOG)) {
  say("BASELINE_MISSING=1 先跑一次 capture 生成基准日志");
  mkdirSync(CHECKS, { recursive: true });
  const first = capture();
  if (first.status !== 0 || !existsSync(LOG)) {
    say("BASELINE_FAILED exit=" + first.status);
    say("DETERMINISM_EXIT=1");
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
  say("DETERMINISM_EXIT=1");
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
  process.exit(1);
}
const after = readFileSync(LOG, "utf8");

/**
 * 比对口径是「忽略首列 ISO 时间戳，其余逐字节相同」：申请编号与图形验证码串都由 VITE_DEMO_SEED（默认常量）
 * 派生，不再归一化——一旦哪里偷偷恢复随机，这里会直接报出差异行。
 * 手工复现：两次 `npm run shots` 后各取 docs/checks/ac-states.log，执行
 * `Get-Content a.log | % { $_ -replace '^\[[^\]]+\] ', '' } | Set-Content a.norm`（b 同理）再 Compare-Object a.norm b.norm。
 */
function normalize(text) {
  return text
    .split("\n")
    .map((line) => line.replace(/^\[[0-9T:.\-Z]+\] /, ""))
    .filter((line) => line.length > 0);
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
say("DETERMINISM_EXIT=" + (process.exitCode ?? 0));
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join("\n") + "\n", "utf8");