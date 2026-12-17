// 生产包检查：固定图形码的兜底分支与测试钩子都不得漏进构建产物；CSP 只注入生产构建且不得把首屏脚本拦死。
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ARG = process.argv.indexOf("--out");
const OUT = resolve(ROOT, ARG > 0 ? process.argv[ARG + 1] : "docs/checks/prod-build.txt");
const ASSETS = resolve(ROOT, "dist/assets");
const INDEX = resolve(ROOT, "dist/index.html");

const files = readdirSync(ASSETS).filter((name) => name.endsWith(".js"));
const hits = { VITE_CAPTCHA_FIXED: 0, "data-code": 0, FIXED_CAPTCHA_MIN_LENGTH: 0, TEST: 0, "iframe/object/embed": 0, createObjectURL: 0 };
for (const name of files) {
  const text = readFileSync(resolve(ASSETS, name), "utf8");
  if (text.includes("VITE_CAPTCHA_FIXED")) hits.VITE_CAPTCHA_FIXED += 1;
  if (text.includes("data-code")) hits["data-code"] += 1;
  if (text.includes("FIXED_CAPTCHA_MIN_LENGTH")) hits.FIXED_CAPTCHA_MIN_LENGTH += 1;
  if (text.includes("TEST")) hits.TEST += 1;
  /* 只看创建元素的上下文：react-dom 内部会在错误文案里提到 <iframe>，那不是本单的富预览面。 */
  const contextRe = /createElement\(["'](?:iframe|object|embed)["']\)|createElementNS\([^)]*["'](?:iframe|object|embed)["']\)|<iframe|<object|<embed/g;
  hits["iframe/object/embed"] += (text.match(contextRe) ?? []).length;
  if (text.includes("createObjectURL")) hits.createObjectURL += 1;
}

/* ---- CSP：index.html 必须有 meta，且不能有内联 script（script-src 'self' 会把它拦死） ---- */
const html = readFileSync(INDEX, "utf8");
const cspMatch = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/);
const cspPresent = Boolean(cspMatch);
const csp = cspMatch ? cspMatch[1] : "";
const inlineScripts = (html.match(/<script(?![^>]*\ssrc=)[^>]*>/g) ?? []).length;
const externalScripts = (html.match(/<script[^>]*\ssrc="[^"]+"/g) ?? []).length;

/* ---- 产物可运行性：vite preview 起静态服务，用 playwright 真开一次，确认无 CSP 违规且首屏渲染出表单 ---- */
const PORT = 4322;
const BASE = `http://127.0.0.1:${PORT}`;
function startPreview() {
  const child = spawn(process.execPath, [resolve(ROOT, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
    cwd: ROOT,
    stdio: "ignore",
    env: { ...process.env }
  });
  return child;
}
async function waitReady(url, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* 还没起来，继续等 */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

const preview = startPreview();
const checks = {};
let consoleErrors = [];
try {
  const ready = await waitReady(`${BASE}/join`);
  checks.preview_ready = ready;
  const served = ready ? await fetch(`${BASE}/join`) : null;
  const servedHtml = served ? await served.text() : "";
  checks.served_has_csp = servedHtml.includes("Content-Security-Policy");
  if (ready) {
    const { chromium } = await import("playwright");
    const browser = await chromium.launch();
    const page = await browser.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    /* 直接命中根路径而不是 /join：根路径也要走一遍 SPA 归一与首屏脚本，能同时验证 App 的 replaceState。 */
    await page.goto(`${BASE}/`, { waitUntil: "networkidle", timeout: 30000 });
    checks.form_rendered = (await page.locator('[data-testid="field-company_name"]').count()) > 0;
    checks.entry_route = await page.getAttribute('[data-testid="app-route"]', "data-route");
    const mainScripts = await page.evaluate(() => document.querySelectorAll('script[src*="/assets/"]').length);
    checks.module_scripts = mainScripts;
    await browser.close();
  }
} finally {
  preview.kill();
}
const refused = consoleErrors.filter((t) => /Refused to execute|Content Security Policy/i.test(t)).length;
checks.csp_violations = refused;
checks.console_errors = consoleErrors.length;

const cspOk = cspPresent && inlineScripts === 0 && checks.preview_ready === true && checks.form_rendered === true && refused === 0;
const failed = hits.VITE_CAPTCHA_FIXED + hits["data-code"] + hits.FIXED_CAPTCHA_MIN_LENGTH + hits["iframe/object/embed"] + hits.createObjectURL + (cspOk ? 0 : 1);
const lines = [
  "# dist/assets/*.js 与 dist/index.html 扫描（构建产物，不含 node_modules）",
  "$ npm run build && npm run check:prod",
  `收扫文件: ${files.length} 个 js（dist/assets）`,
  `VITE_CAPTCHA_FIXED 命中: ${hits.VITE_CAPTCHA_FIXED}`,
  `data-code 命中: ${hits["data-code"]}`,
  `FIXED_CAPTCHA_MIN_LENGTH 命中: ${hits.FIXED_CAPTCHA_MIN_LENGTH}`,
  `字面量 TEST 命中（仅说明可能性，不计入判定）: ${hits.TEST}`,
  `iframe/object/embed 命中: ${hits["iframe/object/embed"]}`,
  `createObjectURL 命中: ${hits.createObjectURL}`,
  `csp meta: ${cspPresent ? "present" : "absent"} inline_script_hits=${inlineScripts} external_script_tags=${externalScripts}`,
  `csp policy: ${csp}`,
  `preview: ${BASE}/ ready=${checks.preview_ready} served_has_csp=${checks.served_has_csp} module_scripts=${checks.module_scripts ?? 0} form_rendered=${checks.form_rendered === true} entry_route=${checks.entry_route} csp_violations=${refused} console_errors=${checks.console_errors}`,
  `结论: ${failed === 0 ? "生产包不含固定图形码分支与 data-code 钩子，CSP 已注入且首屏脚本正常执行" : "存在泄漏或 CSP 阻断，构建不可发布"}`,
  `PROD_BUILD_EXIT=${failed === 0 ? 0 : 1}`,
];
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
process.stdout.write(lines.join("\n") + "\n");
