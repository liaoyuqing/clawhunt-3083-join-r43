/**
 * 一键复现：串行跑类型检查 / 单测 / 离线 demo / demo 两次一致 / 生产构建 / 生产包检查，
 * 把每条命令的首行与末行、关键统计行、退出码写进 docs/checks/repro.txt，末行 REPRO_EXIT。
 * 运行：node scripts/repro.mjs（或 npm run repro）。--out <目录> 时日志写到该目录下。
 *
 * 命令一律用 node 直接跑仓库内的本地可执行文件（不经 npx / shell）：
 * 版本由 package-lock.json 锁死，路径不受 PATH 影响，Windows 下也不必引号转义。
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ARG = process.argv.indexOf("--out");
const OUT_DIR = ARG > 0 ? resolve(ROOT, process.argv[ARG + 1]) : ROOT;
const OUT = resolve(OUT_DIR, "docs/checks/repro.txt");
const NODE = process.execPath;

const steps = [
  { name: "tsc -b", cmd: NODE, args: ["node_modules/typescript/bin/tsc", "-b"] },
  { name: "vitest run", cmd: NODE, args: ["node_modules/vitest/vitest.mjs", "run"] },
  { name: "demo", cmd: NODE, args: ["scripts/demo.mjs"] },
  // 演示编号由 VITE_DEMO_SEED 派生：连跑两次 demo，逐字节比对（无时间戳列，直接比全部行）
  { name: "demo-determinism", cmd: NODE, args: ["scripts/demo-determinism.mjs"] },
  { name: "build", cmd: NODE, args: ["node_modules/vite/bin/vite.js", "build"] },
  { name: "prod-check", cmd: NODE, args: ["scripts/prod-check.mjs"] }
];

/* 只保留有信息量的行：统计行、机器可读检查行与错误行；栈帧噪声不计。 */
/* 只保留有信息量的行：统计行、机器可读检查行与失败行；
   jsdom 的 "Not implemented: window.scrollTo" 之类噪声不计（测试本身通过）。 */
const KEEP = /^(\s*Test Files|\s*Tests|\s*Duration|\[\d+\]|\[summary\]|\[1b\]|DEMO_EXIT=|PROD_BUILD_EXIT=|REPRO_EXIT=|FAIL|failed)/;
const NOISE = /Not implemented:/;

const lines = ["$ npm run repro"];
let failed = 0;
for (const step of steps) {
  const started = Date.now();
  const r = spawnSync(step.cmd, step.args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const raw = ((r.stdout || "") + (r.stderr || "")).split(/\r?\n/).filter((l) => l.trim());
  const code = r.status === null ? 1 : r.status;
  if (code !== 0) failed += 1;
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  const stats = raw.filter((l) => KEEP.test(l) && !NOISE.test(l)).map((l) => l.trim());
  lines.push("");
  lines.push("$ " + step.name + "   (" + secs + "s)");
  lines.push("  first: " + (raw[0] ?? "").trim());
  lines.push("  last:  " + (raw[raw.length - 1] ?? "").trim());
  for (const s of stats) lines.push("  stat:  " + s);
  lines.push("  exit:  " + code);
}
lines.push("");
lines.push("REPRO_EXIT=" + (failed === 0 ? 0 : 1));
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
console.log(lines.join("\n"));
if (failed !== 0) process.exitCode = 1;
