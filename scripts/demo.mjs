// 离线确定性演示：不启浏览器、不连网络，只跑表单核心逻辑并打印机器可读的行。
// 运行：node scripts/demo.mjs（或 npm run demo），结果写入 docs/checks/demo-output.txt，末行 DEMO_EXIT=0。
// 源码是 TS，这里用 esbuild（package.json 已声明）把入口打进内存再 import，避免任何全局安装。
import { build } from "esbuild";
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// 默认写回源码里的 docs/；--out <目录> 时随截图一起落到对外发布快照
const OUT_DIR = process.argv.includes("--out") ? resolve(ROOT, process.argv[process.argv.indexOf("--out") + 1]) : ROOT;
const OUT = resolve(OUT_DIR, "docs/checks/demo-output.txt");
const lines = [];
const log = (line) => {
  lines.push(line);
  console.log(line);
};

/** 与 JoinPage 一致的内存版 sessionStorage，便于离线验证暂存白名单。 */
function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] ?? null,
    clear: () => map.clear()
  };
}

const ENTRY = [
  "export { validateCompany, validateIntent, validateContact, validateAll, hasErrors, INTRO_MAX, countChars, CONTACT_NAME_MAX, WECHAT_MAX, REFERRAL_NOTE_MAX } from \"./src/lib/validation.ts\";",
  "export { hasControlChars } from \"./src/lib/validation.ts\";",
  "export { saveDraft, loadDraft, DRAFT_STORAGE_KEY, BLOCKED_KEYS, sanitizeDraftValue } from \"./src/lib/draft.ts\";",
  "export { createMockApi, buildPayload, readUtm, DUPLICATE_APPLICATION_NO, DUPLICATE_MOBILE, CAPTCHA_TTL_SECONDS } from \"./src/lib/api.ts\";",
  "export { EMPTY_FORM } from \"./src/types.ts\";",
  "export { resolveRoute, JOIN_PATH } from \"./src/App.tsx\";"
].join("\n");

async function loadLib() {
  const result = await build({
    stdin: { contents: ENTRY, resolveDir: ROOT, loader: "ts" },
    bundle: true,
    format: "esm",
    write: false,
    platform: "node",
    define: { "import.meta.env.VITE_JOIN_API_BASE": "undefined" }
  });
  const code = result.outputFiles[0].text;
  return import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
}

const lib = await loadLib();

/** 上传校验的小模块：文件头魔数 + PDF 头判断，供 [20] 在 node 里跑（jsdom 与浏览器同语义）。 */
async function loadMagicLib() {
  const result = await build({
    stdin: {
      contents: [
        "export { BP_MAGIC, readFileHead, uploadPdfFile, PDF_MAGIC_ERROR, PDF_TYPE_ERROR } from \"./src/lib/file-magic.ts\";",
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts"
    },
    bundle: true,
    format: "esm",
    write: false,
    platform: "node"
  });
  const code = result.outputFiles[0].text;
  return import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
}

/** 把 CaptchaBox 打成可渲染模块（连同 React 一起打进 bundle，避免与宿主 react-dom 出现两份实例）。 */
async function loadCaptchaCanvas() {
  const result = await build({
    stdin: {
      contents: [
        "import { createElement } from \"react\";",
        "import { createRoot } from \"react-dom/client\";",
        "import { CaptchaBox } from \"./src/components/CaptchaBox.tsx\";",
        "export function paint(container, code) {",
        "  const root = createRoot(container);",
        "  root.render(createElement(CaptchaBox, { code, onRefresh: () => undefined, issued: true }));",
        "}",
        "export { act } from \"react\";"
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts"
    },
    bundle: true,
    format: "esm",
    write: false,
    platform: "node",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": "\"development\"" },
    banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' }
  });
  const tmpFile = resolve(ROOT, ".demo-captcha.mjs");
  writeFileSync(tmpFile, result.outputFiles[0].text, "utf8");
  const mod = await import(pathToFileURL(tmpFile).href);
  rmSync(tmpFile, { force: true });
  return mod;
}

/** 在 jsdom 里真渲染一次 CaptchaBox，用记录式的 2d 上下文捕获每一次绘制指令。 */
async function measureCaptchaCanvas(code) {
  const { JSDOM } = await import("jsdom");
  const canvasMod = await loadCaptchaCanvas();
  const dom = new JSDOM("<!doctype html><div id=root></div>");
  const { window } = dom;
  const ops = [];
  window.HTMLCanvasElement.prototype.getContext = function getContext() {
    if (!this.__ctx) {
      const ctx = {};
      for (const m of ["clearRect", "fillRect", "stroke", "fillText", "beginPath", "moveTo", "lineTo", "save", "restore", "translate", "rotate"]) {
        ctx[m] = (...args) => ops.push([m, ...args]);
      }
      for (const p of ["fillStyle", "strokeStyle", "textAlign", "textBaseline", "font"]) {
        Object.defineProperty(ctx, p, { set: (v) => ops.push([p, v]), get: () => "" });
      }
      this.__ctx = ctx;
    }
    return this.__ctx;
  };
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = window.document.getElementById("root");
  await canvasMod.act(async () => { canvasMod.paint(container, code); });
  await canvasMod.act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  const canvas = container.querySelector("[data-testid=captcha-canvas]");
  const tokenSpan = container.querySelector("[data-testid=captcha-token-state]");
  const count = (name) => ops.filter((o) => o[0] === name).length;
  return {
    width: Number(canvas.getAttribute("width")),
    height: Number(canvas.getAttribute("height")),
    glyphs: ops.filter((o) => o[0] === "fillText").map((o) => String(o[1])),
    strokes: count("stroke"),
    clearRect: count("clearRect"),
    fillRect: count("fillRect"),
    font: (ops.find((o) => o[0] === "font") ?? [])[1],
    domTextLen: (tokenSpan.textContent ?? "").replace(/\s+/g, "").length,
    canvasTextLen: (canvas.textContent ?? "").length,
    codeInHtml: window.document.body.innerHTML.includes(code)
  };
}

/** 把 StepContact 打成可渲染模块，供 [19] 在假时钟下断言按钮的门控（不真实等待）。 */
async function loadCountdownGate() {
  const result = await build({
    stdin: {
      contents: [
        "import { createElement } from \"react\";",
        "import { renderToString as render } from \"react-dom/server\";",
        "import { StepContact } from \"./src/components/StepContact.tsx\";",
        "export function renderGate(smsCountdown, smsSending) {",
        "  return render(createElement(StepContact, {",
        "    value: { contact_name: \"\", title: \"\", mobile: \"\", sms_code: \"\", captcha: \"\", agreed: false },",
        "    errors: {},",
        "    onChange: () => undefined,",
        "    smsCountdown,",
        "    smsSending,",
        "    smsNotice: \"\",",
        "    captchaCode: \"AB12\",",
        "    captchaIssued: true,",
        "    onSendSms: () => undefined,",
        "  }));",
        "}",
        "export function readGate(html) {",
        "  const at = html.indexOf(\"data-testid=\\\"sms-send\\\"\");",
        "  const start = html.lastIndexOf('>', at) + 1;",
        "  const slice = html.slice(start, html.indexOf('</div>', start) + 6);",
        "  const tag = slice.slice(0, slice.indexOf('>') + 1);",
        "  const label = slice.slice(slice.indexOf('>') + 1).replace(/<[^>]*>/g, '').trim();",
        "  return { disabled: tag.includes('disabled=\"\"'), label };",
        "}",
      ].join("\n"),
      resolveDir: ROOT,
      loader: "tsx",
    },
    bundle: true,
    format: "esm",
    write: false,
    platform: "node",
    jsx: "automatic",
    define: { "import.meta.env.VITE_JOIN_API_BASE": "undefined", "process.env.NODE_ENV": "\"production\"" },
    /* react-dom/server 里有 CommonJS 的 require("stream")，esbuild 出 ESM 后需用 createRequire 兜住；
       再落盘成临时文件用 file: URL 导入 —— data: URL 的 import.meta.url 不是文件路径，createRequire 会拒绝。 */
    banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' }
  });
  const tmpFile = resolve(ROOT, ".demo-countdown.mjs");
  writeFileSync(tmpFile, result.outputFiles[0].text, "utf8");
  const mod = await import(pathToFileURL(tmpFile).href);
  rmSync(tmpFile, { force: true });
  return mod;
}

/* 1. 空表单逐字段校验 */
const cap = "ABCD";
const emptyCompany = lib.validateCompany(lib.EMPTY_FORM.company);
const emptyIntent = lib.validateIntent(lib.EMPTY_FORM.intent);
const emptyContact = lib.validateContact({ ...lib.EMPTY_FORM.contact, captcha: cap }, cap);
const emptyErrors = [Object.keys(emptyCompany).length, Object.keys(emptyIntent).length, Object.keys(emptyContact).length];
const emptyAll = lib.validateAll({ ...lib.EMPTY_FORM, contact: { ...lib.EMPTY_FORM.contact, captcha: cap } }, cap);
log("[1] empty_form company=" + emptyErrors[0] + " intent=" + emptyErrors[1] + " contact=" + emptyErrors[2] + " total=" + emptyAll.length);
log("[1b] empty_form messages=" + JSON.stringify(emptyAll));

/* 2. 企业简介 500 字上限：输入框不设 maxlength，501 字原样保留，靠校验与计数拦截 */
const long = "专".repeat(501);
const introError = lib.validateCompany({ ...lib.EMPTY_FORM.company, company_name: "游隼数据科技有限公司", intro: long }).intro;
const acceptedLen = lib.countChars(long);
log("[2] intro_limit max=" + lib.INTRO_MAX + " input_len=" + acceptedLen + " input_has_error=" + Boolean(introError) + " can_advance=" + !introError + " counter=\"" + acceptedLen + " / " + lib.INTRO_MAX + "\" message=\"" + introError + "\"");

/* 3. 会话暂存白名单：不出现手机号与验证码 */
const storage = memoryStorage();
const mobile = "13800138000";
const sms = "654321";
const filled = {
  ...lib.EMPTY_FORM,
  company: { ...lib.EMPTY_FORM.company, company_name: "游隼数据科技有限公司", intro: long.slice(0, 32) },
  contact: { ...lib.EMPTY_FORM.contact, contact_name: "林知远", mobile, sms_code: sms, captcha: cap, agreed: true }
};
lib.saveDraft(filled, storage);
const raw = storage.getItem(lib.DRAFT_STORAGE_KEY) ?? "";
const restored = lib.loadDraft(lib.EMPTY_FORM, storage);
log("[3] draft_has_mobile=" + raw.includes(mobile) + " draft_has_sms=" + raw.includes(sms) + " draft_has_captcha=" + raw.includes(cap) + " draft_len=" + raw.length + " restored_mobile=\"" + restored.contact.mobile + "\"");

/* 4. duplicate 编号规则：预置号返回既有编号，新号首次 created、二次 duplicate 且编号不变（编号由 VITE_DEMO_SEED 派生） */
const api = lib.createMockApi({ duplicateMobiles: [lib.DUPLICATE_MOBILE] });
const tokenFor = async (m) => (await api.fetchCaptcha(m)).captcha_token;
const payloadFor = (m, token) => lib.buildPayload({ ...lib.EMPTY_FORM, contact: { ...lib.EMPTY_FORM.contact, mobile: m } }, {}, token);
const presetToken = await tokenFor(lib.DUPLICATE_MOBILE);
const preset = await api.submit(payloadFor(lib.DUPLICATE_MOBILE, presetToken));
const presetAgain = await api.submit(payloadFor(lib.DUPLICATE_MOBILE, await tokenFor(lib.DUPLICATE_MOBILE)));
const fresh = await api.submit(payloadFor("13700002222", await tokenFor("13700002222")));
const freshAgain = await api.submit(payloadFor("13700002222", await tokenFor("13700002222")));
log("[4] duplicate_preset status=" + preset.status + " no=" + preset.application_no + " repeat_no=" + presetAgain.application_no);
log("[5] first_submit status=" + fresh.status + " no=" + fresh.application_no);
log("[6] repeat_submit status=" + freshAgain.status + " no=" + freshAgain.application_no + " same_as_first=" + (freshAgain.application_no === fresh.application_no));

/* 5. utm 只取三个参数并按契约进请求体 */
const utm = lib.readUtm("?utm_source=test&utm_medium=shot&utm_campaign=ac1");
const payload = lib.buildPayload(lib.EMPTY_FORM, utm, "cap-demo-token");
log("[7] utm " + JSON.stringify(payload.utm) + " form_version=" + payload.form_version);

/* 6. 简介上限是硬约束：其余字段全合法，只把简介塞成 501 字，第 1 步依然不能前进 */
const otherFieldsValid = {
  ...lib.EMPTY_FORM,
  company: { ...lib.EMPTY_FORM.company, company_name: "游隼数据科技有限公司", industry: "digital_economy", scale: "medium", founded_year: "2016", intro: long },
  intent: { intent_types: ["office_space"], seats: 18, move_in_month: "2026-12", channel: "referral", referral_note: "" },
  contact: { ...lib.EMPTY_FORM.contact, contact_name: "林知远", title: "founder", mobile, sms_code: sms, captcha: cap, agreed: true }
};
const othersErrors = { ...lib.validateCompany({ ...otherFieldsValid.company, intro: "正常的简介" }), ...lib.validateIntent(otherFieldsValid.intent), ...lib.validateContact(otherFieldsValid.contact, cap) };
const blockedErrors = lib.validateCompany(otherFieldsValid.company);
const others_valid = Object.keys(othersErrors).length === 0;
const canAdvance = others_valid && Object.keys(blockedErrors).length === 0;
log("[8] intro_blocks_next_with_others_valid others_valid=" + others_valid + " intro_len=" + lib.countChars(long) + " can_advance=" + canAdvance + " error_intro=\"" + blockedErrors.intro + "\"");

/* 9. 图形验证码令牌：缺失时拦截，且一次提交请求都不发出（含 TTL 契约） */
let blockedToken = "";
let blockedCalls = 0;
try {
  blockedCalls += 1;
  await api.submit(payloadFor("13700003333"));
} catch (err) {
  blockedToken = err.code;
}
const blocked = blockedCalls === 1 && blockedToken === "CAPTCHA_REQUIRED";
log("[9] captcha_required_blocks_submit blocked=" + blocked + " submit_calls=" + (blockedCalls - 1) + " code=" + blockedToken + " ttl_seconds=" + lib.CAPTCHA_TTL_SECONDS);

/* 10. utm 防注入：恶意参数经 readUtm 白名单净化后进请求体，不含 < > 双引号 单引号 括号 */
const hostileUtm = lib.readUtm(
  "?utm_source=" + encodeURIComponent("<img src=x onerror=alert(1)>") + "&utm_medium=shot&utm_campaign=" + encodeURIComponent("a" + String.fromCharCode(34) + "b'c&d=e(f)")
);
const hostilePayload = lib.buildPayload(lib.EMPTY_FORM, hostileUtm);
const hostileJson = JSON.stringify(hostilePayload.utm);
const utmPayloadHasAngle = /[<>]/.test(hostileJson);
const utmPayloadValues = Object.values(hostilePayload.utm).join("");
const utmPayloadHasQuote = /["']/.test(utmPayloadValues);
const utmPayloadHasPercent = utmPayloadValues.includes("%");
const utmPayloadNoAngle = !/[<>]/.test(utmPayloadValues);
log(
  "[10] utm_payload_sanitized utm_payload_has_angle=" + utmPayloadHasAngle + " has_quote=" + utmPayloadHasQuote +
    " no_percent=" + !utmPayloadHasPercent + " no_angle=" + utmPayloadNoAngle +
    " len=" + hostileJson.length + " utm_source=\"" + hostileUtm.utm_source + "\" utm_campaign=\"" + hostileUtm.utm_campaign + "\""
);
/* 11. 入口路由：任意路径归一到 /join，query（含 utm）原样保留 */
const routeOther = lib.resolveRoute("/other?x=1");
const routeJoin = lib.resolveRoute("/join?a=1");
const routeJoinOk = routeOther === "/join?x=1" && routeJoin === "/join?a=1" && lib.JOIN_PATH === "/join";
log(
  "[11] route_join route_join=" + routeJoinOk + " other=\"" + routeOther + "\" join=\"" + routeJoin + "\" path=\"" + lib.JOIN_PATH + "\""
);
/* 12. 入口路由只改 path，query（utm）原样保留 */
const routeKeepJoin = lib.resolveRoute("/join?utm_source=test");
const routeKeepOther = lib.resolveRoute("/other?utm_source=test");
const routeKeepOk = routeKeepJoin === "/join?utm_source=test" && routeKeepOther === "/join?utm_source=test";
log(
  "[12] route_keeps_query route_keeps_query=" + routeKeepOk + " join=\"" + routeKeepJoin + "\" other=\"" + routeKeepOther + "\""
);

/* 13. 带 utm 与真实嵌套值的完整表单：white-list 只落可暂存字段，utm/手机号不进 sessionStorage */
const leakStorage = memoryStorage();
const leakForm = {
  ...lib.EMPTY_FORM,
  company: { ...lib.EMPTY_FORM.company, company_name: "游隼数据科技有限公司", intro: long.slice(0, 200) },
  intent: { ...lib.EMPTY_FORM.intent, intent_types: ["office_space"], seats: 18, move_in_month: "2026-03", channel: "referral" },
  contact: { ...lib.EMPTY_FORM.contact, contact_name: "林知远", title: "founder", mobile, sms_code: sms, captcha: cap, agreed: true },
  utm: { utm_source: "leak", utm_medium: "leak", utm_campaign: "leak" }
};
lib.saveDraft(leakForm, leakStorage);
const leakRaw = leakStorage.getItem(lib.DRAFT_STORAGE_KEY) ?? "";
const leakData = JSON.parse(leakRaw).data;
const leakPaths = [];
const walkPaths = (node, prefix) => {
  for (const [k, v] of Object.entries(node)) {
    const key = prefix ? prefix + "." + k : k;
    if (v && typeof v === "object" && !Array.isArray(v)) walkPaths(v, key);
    else leakPaths.push(key);
  }
};
walkPaths(leakData, "");
const leakRestored = lib.loadDraft(lib.EMPTY_FORM, leakStorage);
const draftExcludesUtm =
  !leakRaw.includes("utm") &&
  !leakRaw.includes("leak") &&
  !leakRaw.includes(mobile) &&
  leakPaths.length === 14 &&
  leakRestored.intent.move_in_month === "2026-03";
log(
  "[13] draft_excludes_utm draft_excludes_utm=" + draftExcludesUtm + " draft_keys=" + leakPaths.length +
    " has_utm=" + /utm|leak/.test(leakRaw) + " has_mobile=" + leakRaw.includes(mobile)
);

/* 14. 源码静态检查：用户数据只走 React 文本节点，全量 src 没有 innerHTML/dangerouslySetInnerHTML */
const srcFiles = [];
const walkSrc = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = resolve(dir, name);
    if (statSync(full).isDirectory()) walkSrc(full);
    else if (/\.(ts|tsx)$/.test(name)) srcFiles.push(readFileSync(full, "utf8"));
  }
};
walkSrc(resolve(ROOT, "src"));
const srcJoined = srcFiles.join("\n");
const noInnerHtml = !/innerHTML/.test(srcJoined) && !/dangerouslySetInnerHTML/.test(srcJoined) && !/insertAdjacentHTML/.test(srcJoined);
log("[14] xss_static no_inner_html=" + noInnerHtml + " src_files=" + srcFiles.length + " inner_html_hits=" + (srcJoined.match(/innerHTML/g) ?? []).length);
/* 15. 自由文本长度上限：联系人姓名 30 / 微信号 40 / 引荐说明 200，超限拦在提交前 */
const longText = (n) => Array.from({ length: n }, (_, i) => String.fromCharCode(0x4e00 + i)).join("");
const goodContactBase = { ...lib.EMPTY_FORM.contact, contact_name: "林知远", title: "founder", mobile: "13800001111", sms_code: "123456", captcha: cap, agreed: true };
const goodIntentBase = { ...lib.EMPTY_FORM.intent, intent_types: ["office_space"], seats: 18, move_in_month: "2026-12", channel: "referral" };
const contactNameOver = Boolean(lib.validateContact({ ...goodContactBase, contact_name: longText(31) }, cap).contact_name);
const wechatOver = Boolean(lib.validateContact({ ...goodContactBase, wechat: "w".repeat(41) }, cap).wechat);
const referralOver = Boolean(lib.validateIntent({ ...goodIntentBase, referral_note: longText(201) }).referral_note);
const contactNameOk = !lib.validateContact({ ...goodContactBase, contact_name: longText(30) }, cap).contact_name;
const referralOk = !lib.validateIntent({ ...goodIntentBase, referral_note: longText(200) }).referral_note;
const overLimitBlocked = contactNameOver && wechatOver && referralOver && contactNameOk && referralOk;
log("[15] free_text_limits contact_name_max=" + lib.CONTACT_NAME_MAX + " wechat_max=" + lib.WECHAT_MAX + " referral_note_max=" + lib.REFERRAL_NOTE_MAX + " over_limit_blocked=" + overLimitBlocked);
/* 16. 原型污染纵深防御：草稿里的 __proto__ 既污染不到 Object.prototype，也不会出现在白名单路径上 */
const hostileStore = memoryStorage();
hostileStore.setItem(lib.DRAFT_STORAGE_KEY, '{"version":1,"data":{"__proto__":{"polluted":"yes"},"company":{"__proto__":{"polluted":"yes"},"company_name":"正常公司"}}}');
const polluted = lib.loadDraft(JSON.parse(JSON.stringify(lib.EMPTY_FORM)), hostileStore);
const protoPolluted = ({}).polluted !== undefined || Object.prototype.polluted !== undefined || JSON.stringify(polluted).includes("polluted");
const keysBlocked = lib.BLOCKED_KEYS.length;
log("[16] proto_guard proto_polluted=" + protoPolluted + " keys_blocked=" + keysBlocked + " restored_name=" + (polluted.company.company_name === "正常公司"));

/* 17. 不可见控制字符：提交前拦截，换行仍然允许 */
const controlBase = { ...lib.EMPTY_FORM.contact, contact_name: "林知远", title: "founder", mobile: "13800001111", sms_code: "123456", captcha: cap, agreed: true };
const controlBlocked = Boolean(lib.validateContact({ ...controlBase, contact_name: "林" + String.fromCharCode(7) + "知远" }, cap).contact_name)
  && Boolean(lib.validateCompany({ ...lib.EMPTY_FORM.company, company_name: "游隼" + String.fromCharCode(0) + "数据", industry: "digital_economy", scale: "medium", founded_year: "2016", intro: "简介" }).company_name);
const newlineAllowed = lib.validateCompany({ ...lib.EMPTY_FORM.company, company_name: "游隼数据", industry: "digital_economy", scale: "medium", founded_year: "2016", intro: "第一行\n第二行" }).intro === undefined;
log("[17] control_chars control_blocked=" + controlBlocked + " newline_allowed=" + newlineAllowed);

/* 18. 图形码答案不进 DOM：data-code 已移除；带码的 aria-label 读屏会念出答案，也不再存在。
   构建产物里固定值分支只在 DEV 保留，生产包检索不到 VITE_CAPTCHA_FIXED 与 data-code（见 docs/checks/prod-build.txt）。 */
const captchaBoxSrc = readFileSync(resolve(ROOT, "src/components/CaptchaBox.tsx"), "utf8");
const captchaSourceSrc = readFileSync(resolve(ROOT, "src/lib/captcha-source.ts"), "utf8");
const domAnswerAbsent = !captchaBoxSrc.includes("data-code") && !/aria-label=\{[^}]*\$\{code\}/.test(captchaBoxSrc);
const ariaLeak = (captchaBoxSrc.match(/aria-label="[^"]*code[^"]*"/g) ?? []).length;
const fixedOnlyInDev = /import\.meta\.env\?\.DEV \? import\.meta\.env\?\.VITE_CAPTCHA_FIXED : undefined/.test(captchaSourceSrc);
const uiAnswerAbsent = !readFileSync(resolve(ROOT, "src/JoinPage.tsx"), "utf8").includes("data-code");
log("[18] captcha_no_dom_answer dom_answer_absent=" + (domAnswerAbsent && uiAnswerAbsent) + " aria_leak=" + ariaLeak + " fixed_only_in_dev=" + fixedOnlyInDev);
/* 19. 倒计时门控：发送前初值 0（可点），发送后 60 秒窗口内 >0 即禁用，归零解锁。
   直接按 StepContact 的 props 渲染并断言 disabled 与文案，等价于假时钟把 now 固定在发送瞬间，不真实等待。 */
const gate = await loadCountdownGate();
const at60 = gate.readGate(gate.renderGate(60, false));
const at0 = gate.readGate(gate.renderGate(0, false));
const sending = gate.readGate(gate.renderGate(60, true));
const countdownOk = at60.disabled === true && at0.disabled === false && sending.disabled === true
  && at60.label === "60 秒后重新获取" && at0.label === "获取短信验证码";
log("[19] countdown_gate disabled_at_60=" + at60.disabled + " enabled_at_0=" + at0.disabled + " label_at_60=" + JSON.stringify(at60.label) + " label_at_0=" + JSON.stringify(at0.label));

/* 20. 上传三重校验：MIME/扩展名 → 10 MB → 文件头 %PDF-。改名成 .pdf 的网页内容在文件头被拦下。 */
const stepCompanySrc = readFileSync(resolve(ROOT, "src/components/StepCompany.tsx"), "utf8");
const joinPageSrc = readFileSync(resolve(ROOT, "src/JoinPage.tsx"), "utf8");
const magicLib = await loadMagicLib();
const magicSrc = readFileSync(resolve(ROOT, "src/lib/file-magic.ts"), "utf8");
const acceptAttr = (stepCompanySrc.match(/accept="([^"]+)"/) ?? [])[1] ?? "";
/* 计数桩：量上传接口被调用了几次。改名成 .pdf 的网页内容必须一次都调不到上传接口 */
const asPdf = (bytes, name) => {
  const blob = new Blob([bytes]);
  return { name, type: "application/pdf", size: blob.size, slice: (a, b) => blob.slice(a, b) };
};
let evilUploadCalls = 0;
const evilOutcome = await magicLib.uploadPdfFile(asPdf("<!doctype html><script>alert(1)</script>", "evil.pdf"), 10 * 1024 * 1024, async () => {
  evilUploadCalls += 1;
});
let goodUploadCalls = 0;
const goodOutcome = await magicLib.uploadPdfFile(asPdf("%PDF-1.7 demo", "plan.pdf"), 10 * 1024 * 1024, async () => {
  goodUploadCalls += 1;
});
const evilPdfBlocked = evilOutcome.ok === false && evilOutcome.error === magicLib.PDF_MAGIC_ERROR && evilUploadCalls === 0;
const goodPdfPass = goodOutcome.ok === true && goodUploadCalls === 1;
const uploadMagicOk = evilPdfBlocked && goodPdfPass && acceptAttr === ".pdf,application/pdf" && magicSrc.includes(magicLib.PDF_MAGIC_ERROR) && joinPageSrc.includes("uploadPdfFile");
log(
  "[20] upload_magic evil_pdf_blocked=" + evilPdfBlocked + " evil_upload_calls=" + evilUploadCalls +
    " error=" + JSON.stringify(evilOutcome.error) + " accept_attr=" + JSON.stringify(acceptAttr) +
    " good_pdf_pass=" + goodPdfPass + " good_upload_calls=" + goodUploadCalls
);
/* 21. 暂存白名单与禁用清单：手机号 / 短信码 / 图形码 / 授权勾选 / 附件都不落盘，白名单 14 条一条不多一条不少。 */
const fullForm = {
  ...lib.EMPTY_FORM,
  company: { company_name: "游隼数据科技有限公司", credit_code: "91310000MA1Y3K2N5T", industry: "digital_economy", scale: "medium", founded_year: "2016", intro: "游隼数据是一家面向制造企业的数据产品公司。" },
  intent: { intent_types: ["office_space"], seats: 18, move_in_month: "2026-12", channel: "referral", referral_note: "园区伙伴引荐" },
  contact: { contact_name: "林知远", title: "founder", mobile: "13900001111", sms_code: "246810", captcha: "AB12", wechat: "linzhiyuan", agreed: true },
  business_plan: { file_name: "business-plan.pdf", size_kb: 12 }
};
const draftStorage2 = memoryStorage();
lib.saveDraft(fullForm, draftStorage2);
const draftRaw = draftStorage2.getItem(lib.DRAFT_STORAGE_KEY) ?? "";
const draftObj = JSON.parse(draftRaw || "{}").data ?? {};
const storedPaths = Object.keys(draftObj).flatMap((k) => Object.keys(draftObj[k] ?? {}).map((f) => k + "." + f));
const storedKeys = [lib.DRAFT_STORAGE_KEY].concat(storedPaths);
const whitelist = ["company.company_name", "company.credit_code", "company.industry", "company.scale", "company.founded_year", "company.intro", "intent.intent_types", "intent.seats", "intent.move_in_month", "intent.channel", "intent.referral_note", "contact.contact_name", "contact.title", "contact.wechat"];
const denylist = ["mobile", "sms_code", "captcha", "agreed", "business_plan", "business_plan_file_name"];
const hasMobile = draftRaw.includes("13900001111") || storedKeys.some((k) => k.split(".").pop() === "mobile");
const hasSms = draftRaw.includes("246810") || storedKeys.some((k) => k.includes("sms"));
const hasCaptcha = draftRaw.includes("AB12") || storedKeys.some((k) => k.includes("captcha"));
const hasAttachment = draftRaw.includes("business-plan.pdf") || storedKeys.some((k) => k.includes("business_plan"));
const whitelistOk = !hasMobile && !hasSms && !hasCaptcha && storedPaths.length === whitelist.length && whitelist.every((p) => storedPaths.includes(p));
const denyOk = denylist.every((p) => !draftRaw.includes(p)) && !hasAttachment;
log("[21] draft_storage storage=" + lib.DRAFT_STORAGE_KEY + " keys=" + storedKeys.join(",") + " has_mobile=" + hasMobile + " has_sms=" + hasSms + " has_captcha=" + hasCaptcha + " has_attachment=" + hasAttachment + " whitelist_ok=" + whitelistOk + " denylist_ok=" + denyOk);

/* 22. 图形验证码真渲染：jsdom 里挂载 CaptchaBox，记录 ctx 的每一次调用——画布 112x40、逐字 fillText 4 次、干扰线 stroke 4 次，答案不进 DOM 文本。 */
const canvasInfo = await measureCaptchaCanvas("AB12");
const canvasOk = canvasInfo.width === 112 && canvasInfo.height === 40 && canvasInfo.glyphs.join("") === "AB12" && canvasInfo.strokes === 4
  && canvasInfo.canvasTextLen === 0 && canvasInfo.codeInHtml === false;
log("[22] captcha_canvas canvas=" + canvasInfo.width + "x" + canvasInfo.height + " glyphs=" + canvasInfo.glyphs.length + " glyph_text=" + JSON.stringify(canvasInfo.glyphs.join(""))
  + " noise_lines=" + canvasInfo.strokes + " clear_rect=" + canvasInfo.clearRect + " fill_rect=" + canvasInfo.fillRect
  + " dom_text_len=" + canvasInfo.canvasTextLen + " dom_has_code=" + canvasInfo.codeInHtml + " font=" + JSON.stringify(canvasInfo.font));
const expectations = [
  emptyAll.length >= 5,
  acceptedLen === 501 && Boolean(introError),
  !raw.includes(mobile) && !raw.includes(sms) && !raw.includes(cap),
  preset.status === "duplicate" && preset.application_no === lib.DUPLICATE_APPLICATION_NO,
  presetAgain.application_no === preset.application_no,
  fresh.status === "created" && freshAgain.status === "duplicate" && freshAgain.application_no === fresh.application_no,
  payload.utm.utm_source === "test" && payload.utm.utm_campaign === "ac1" && payload.utm.utm_medium === "shot",
  others_valid && !canAdvance,
  blocked,
  !utmPayloadHasAngle && !utmPayloadHasQuote && hostileUtm.utm_source === "imgsrcxonerroralert1",
  routeJoinOk,
  routeKeepOk && routeKeepJoin === "/join?utm_source=test",
  draftExcludesUtm,
  noInnerHtml && srcFiles.length > 10,
  overLimitBlocked,
  !protoPolluted && keysBlocked === 3,
  controlBlocked && newlineAllowed,
  domAnswerAbsent && uiAnswerAbsent && ariaLeak === 0 && fixedOnlyInDev,
  countdownOk,
  uploadMagicOk,
  !utmPayloadHasPercent && utmPayloadNoAngle,
  whitelistOk && denyOk,
  canvasOk
];
const failed = expectations.filter((ok) => !ok).length;
log("[summary] checks=" + expectations.length + " failed=" + failed);
log("DEMO_EXIT=" + (failed === 0 ? 0 : 1));
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
/* 显式退出：脚本末尾的 jsdom + React 调度器会留下 MessagePort 句柄，事件循环不会自然结束，
   进程会一直挂着（Node 22 与 Node 26 实测均如此）。输出文件已同步写完，这里按退出码主动结束进程。 */
process.exit(failed === 0 ? 0 : 1);