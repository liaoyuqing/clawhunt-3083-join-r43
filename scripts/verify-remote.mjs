// 远端匿名核验：匿名下载已推送仓库的 codeload tar.gz，打印字节数 / sha256 / 解包文件数与分项。
// 运行：npm run verify:remote [-- <owner> <repo> <ref>] [--out <文件>]，缺省用下面三行常量；REF 是完整 40 位 commit，
// 不同 ref 形式（分支名 / 短 sha / 完整 sha）会被 codeload 打成不同字节数的包，所以核验与正文必须钉同一个 ref。
// 结果写入 docs/checks/remote-check.txt，末行 REMOTE_EXIT=0 表示下载、校验、计数全部通过。
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const OWNER_DEFAULT = "liaoyuqing";
const REPO_DEFAULT = "clawhunt-3083-join-r43";
// 本次交付对应的仓库首页（人读用）与上面三行常量必须一起改，见 docs/checks/remote-check.txt 首行。
const REF_DEFAULT = "e951de2b49625b9f5439da5092c5d64d8614e65a";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ARG = process.argv.indexOf("--out");
const OUT = resolve(ROOT, ARG > 0 ? process.argv[ARG + 1] : "docs/checks/remote-check.txt");
const rawArgs = process.argv.slice(2).filter((a) => a !== "--");
const args = [];
for (let i = 0; i < rawArgs.length; i += 1) {
  if (rawArgs[i] === "--out") {
    i += 1;
    continue;
  }
  args.push(rawArgs[i]);
}
const OWNER = args[0] ?? OWNER_DEFAULT;
const REPO = args[1] ?? REPO_DEFAULT;
const REF = args[2] ?? REF_DEFAULT;
const URL = `https://codeload.github.com/${OWNER}/${REPO}/tar.gz/${REF}`;
const lines = [];
const say = (line) => {
  lines.push(line);
  console.log(line);
};
const finish = (code) => {
  say("REMOTE_EXIT=" + code);
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
  process.exit(code);
};

say("REMOTE_URL=" + URL);
const work = mkdtempSync(join(tmpdir(), "clawhunt-3083-remote-"));
try {
  // 匿名：不带任何 token，-L 跟随重定向，-w 打印 HTTP 状态码
  const tarball = join(work, "repo.tar.gz");
  const download = spawnSync("curl", ["-sS", "-L", "-o", tarball, "-w", "%{http_code}", URL], { encoding: "utf8" });
  if (download.error || download.status !== 0) {
    say("REMOTE_DOWNLOAD_FAILED status=" + download.status + " error=" + (download.error?.message ?? "n/a"));
    finish(1);
  }
  const httpCode = (download.stdout ?? "").trim();
  say("REMOTE_HTTP=" + httpCode);
  if (httpCode !== "200") finish(1);

  say("REMOTE_TAR_BYTES=" + statSync(tarball).size);
  say("REMOTE_SHA256=" + createHash("sha256").update(readFileSync(tarball)).digest("hex"));

  const tree = join(work, "tree");
  mkdirSync(tree, { recursive: true });
  const extract = spawnSync("tar", ["-xzf", tarball, "-C", tree], { encoding: "utf8" });
  if (extract.error || extract.status !== 0) {
    say("REMOTE_EXTRACT_FAILED status=" + extract.status + " error=" + (extract.error?.message ?? "n/a"));
    finish(1);
  }
  const [rootName] = readdirSync(tree);
  const files = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? prefix + "/" + entry.name : entry.name;
      if (entry.isDirectory()) walk(join(dir, entry.name), rel);
      else if (entry.isFile()) files.push(rel);
    }
  };
  walk(join(tree, rootName), "");
  let totalBytes = 0;
  for (const rel of files) totalBytes += statSync(join(tree, rootName, rel)).size;
  const count = (predicate) => files.filter(predicate).length;
  say("REMOTE_FILES=" + files.length + " REMOTE_BYTES=" + totalBytes);
  say(
    "REMOTE_SPLIT src=" + count((r) => r.startsWith("src/")) +
      " tests=" + count((r) => r.startsWith("tests/")) +
      " e2e=" + count((r) => r.startsWith("e2e/")) +
      " scripts=" + count((r) => r.startsWith("scripts/")) +
      " screenshots=" + count((r) => r.startsWith("docs/screenshots/")) +
      " checks=" + count((r) => r.startsWith("docs/checks/")) +
      " root=" + count((r) => !r.includes("/"))
  );
  const gitdirs = count((r) => r.split("/").includes(".git"));
  const envLeaks = count((r) => /(^|\/)\.env(\..+)?$/.test(r) && !r.endsWith(".env.example"));
  say("REMOTE_GITDIRS=" + gitdirs + " REMOTE_ENV_LEAKS=" + envLeaks);
  finish(gitdirs === 0 && envLeaks === 0 ? 0 : 1);
} finally {
  rmSync(work, { recursive: true, force: true });
}
