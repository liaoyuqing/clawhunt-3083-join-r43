// 远端匿名核验：匿名下载已推送仓库的 codeload tar.gz，打印字节数 / sha256 / 解包文件数与分项。
// 运行：npm run verify:remote [-- <owner> <repo> <ref>] [--out <文件>]，缺省用下面三行常量。
// ref 可以是分支名（main）或 commit sha（短 sha / 40 位全 sha）；分支名会用匿名 git ls-remote 解析成完整 sha。
// 唯一基准是下面这一行常量钉住的 ref（交付时用短 sha 取包）；分支名 / 短 sha / 完整 sha 三种 URL 打出的 tar.gz 字节数不同，
// 只是因为 GitHub 把 ref 名写进了包内根目录前缀（clawhunt-...-<ref>/），内容一样——所以同一性用解包后逐文件 sha256 判定（TREE_MATCH）。
// 结果写入 docs/checks/remote-check.txt，末行 REMOTE_EXIT=0 表示下载、校验、计数全部通过。
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync as fsExistsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const OWNER_DEFAULT = "liaoyuqing";
const REPO_DEFAULT = "clawhunt-3083-join-r43";
// 本次交付对应的仓库首页（人读用）与上面三行常量必须一起改，见 docs/checks/remote-check.txt 首行。
const REF_DEFAULT = "main";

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

/** 匿名 ls-remote：把分支名解析成完整 40 位 sha（只读公开信息，不带 token）。 */
function gitBin() {
  if (process.env.GIT_BIN && fsExistsSync(process.env.GIT_BIN)) return process.env.GIT_BIN;
  const candidates = [
    "git",
    "C:/Program Files/Git/cmd/git.exe",
    "C:/Program Files/Git/bin/git.exe",
    "E:/Git/cmd/git.exe",
    "E:/Git/bin/git.exe"
  ];
  for (const c of candidates) {
    const r = spawnSync(c, ["--version"], { encoding: "utf8" });
    if (!r.error && r.status === 0) return c;
  }
  return "git";
}
const GIT = gitBin();
function lsRemote(owner, repo, ref) {
  const url = "https://github.com/" + owner + "/" + repo;
  const args = ref ? ["ls-remote", url, ref] : ["ls-remote", url];
  // GitHub 连接偶发 reset/超时：重试 3 次，每次间隔 2s；全失败才放弃（脚本降级，不影响 tar 核验）。
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const r = spawnSync(GIT, args, { encoding: "utf8", timeout: 60000 });
    if (!r.error && r.status === 0) return r.stdout || "";
    if (attempt < 3) spawnSync(process.execPath, ["-e", "setTimeout(()=>{},2000)"], { encoding: "utf8" });
  }
  return "";
}
function resolveFullSha(owner, repo, ref) {
  if (/^[0-9a-f]{40}$/.test(ref)) return ref;
  // 先按 ref 名（分支 / tag / 短 sha）精确查；查不到再列出全部 ref 用前缀匹配短 sha。
  for (const line of lsRemote(owner, repo, ref).split(/\r?\n/)) {
    const m = line.trim().match(/^([0-9a-f]{40})\s/);
    if (m) return m[1];
  }
  if (!/^[0-9a-f]{7,40}$/.test(ref)) return null;
  for (const line of lsRemote(owner, repo, null).split(/\r?\n/)) {
    const m = line.trim().match(/^([0-9a-f]{40})\s/);
    if (m && m[1].startsWith(ref)) return m[1];
  }
  return null;
}

const FULL_SHA = resolveFullSha(OWNER, REPO, REF);
const URL = `https://codeload.github.com/${OWNER}/${REPO}/tar.gz/${REF}`;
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

  say("REMOTE_BASELINE_REF=" + REF + (FULL_SHA ? " (resolved " + FULL_SHA.slice(0, 8) + ")" : "") + " 基准：交付正文里的短 sha 取包 URL");
  say("REMOTE_SHORT_SHA=" + (FULL_SHA ? FULL_SHA.slice(0, 8) : REF.slice(0, 8)) + " REMOTE_FULL_SHA=" + (FULL_SHA ?? "n/a"));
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

  /* 同一提交用 main / 短 sha / 全 sha 取包，字节与哈希都不同：GitHub 的 tarball 根目录前缀带着 ref 名
     （clawhunt-...-<ref>/），压缩流随之变化，但文件内容完全一样。判定「是不是同一制品」不能看 tar 字节，
     要看解包后逐文件的 sha256。这里依次取这几个 ref，比较 <相对路径, 文件 sha256> 集合。 */
  const fingerprint = (dir, rootName2) => {
    const map = [];
    for (const rel of files) map.push(rel + " " + createHash("sha256").update(readFileSync(join(dir, rootName2, rel))).digest("hex"));
    return map.sort().join("\n");
  };
  const basePrint = fingerprint(tree, rootName);
  say("REMOTE_ROOT_PREFIX=" + rootName + "/");
  const variants = [];
  const refList = [
    { ref: "main", value: "main" },
    { ref: "short-sha", value: FULL_SHA ? FULL_SHA.slice(0, 8) : REF.slice(0, 8) },
    { ref: "full-sha", value: FULL_SHA ?? REF }
  ];
  for (const item of refList) {
    if (item.value === REF) {
      variants.push({ ref: item.ref, value: item.value, bytes: statSync(tarball).size, same: true });
      continue;
    }
    const otherTar = join(work, "other-" + item.ref + ".tar.gz");
    const dl = spawnSync("curl", ["-sS", "-L", "-o", otherTar, "-w", "%{http_code}", URL.replace(/\/tar\.gz\/.+$/, "/tar.gz/" + item.value)], { encoding: "utf8" });
    if (dl.status !== 0 || (dl.stdout ?? "").trim() !== "200") {
      variants.push({ ref: item.ref, value: item.value, bytes: -1, same: false });
      continue;
    }
    const otherTree = join(work, "other-" + item.ref);
    mkdirSync(otherTree, { recursive: true });
    const ex = spawnSync("tar", ["-xzf", otherTar, "-C", otherTree], { encoding: "utf8" });
    const [otherRoot] = readdirSync(otherTree);
    const same = ex.status === 0 && fingerprint(otherTree, otherRoot) === basePrint;
    variants.push({ ref: item.ref, value: item.value, bytes: statSync(otherTar).size, same });
  }
  for (const v of variants) say("REMOTE_REF " + v.ref + "=" + v.value + " tar_bytes=" + v.bytes + " tree_matches_base=" + (v.same ? "true" : "false"));
  const treeMatch = variants.every((v) => v.same);
  say("TREE_MATCH=" + (treeMatch ? "True" : "False") + " files=" + files.length);
  finish(gitdirs === 0 && envLeaks === 0 && treeMatch ? 0 : 1);
} finally {
  rmSync(work, { recursive: true, force: true });
}
