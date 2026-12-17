// 截帧脚本：Playwright 起本地 dev 服务（每步只监听回环地址），把三段表单、错误态、成功页与移动端截进 docs/screenshots。
import { chromium } from "@playwright/test";
/** 从当前页面地址里取 utm 参数（落地页带的三个参数，随提交一起交给接口）。 */
const utmOf = (page) => {
  const u = new URL(page.url());
  return { utm_source: u.searchParams.get("utm_source"), utm_medium: u.searchParams.get("utm_medium"), utm_campaign: u.searchParams.get("utm_campaign") };
};
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4320;
// 与 playwright.config.ts 的 webServer 一致：dev 态把图形码固定成常量，答案不进 DOM
const FIXED_CAPTCHA = "TEST";
const BASE = `http://127.0.0.1:${PORT}`;
// 默认写回源码里的 docs/；--out <目录> 时整套文档落到该目录（用于生成对外发布的 publish 快照）
const OUT_DIR = process.argv.includes("--out") ? resolve(ROOT, process.argv[process.argv.indexOf("--out") + 1]) : ROOT;
const SHOTS = resolve(OUT_DIR, "docs/screenshots");
const CHECKS = resolve(OUT_DIR, "docs/checks");
const log = [];
const stamp = () => new Date().toISOString();
const note = (line) => { log.push(`[${stamp()}] ${line}`); };

async function waitForServer(url, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      /* 服务尚未就绪 */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function pick(page, item, label) {
  await item.locator(".t-input__inner").first().click();
  await page.locator(".t-select-option", { hasText: label }).first().click();
}

async function main() {
  mkdirSync(SHOTS, { recursive: true });
  mkdirSync(CHECKS, { recursive: true });
  // 截图脚本用固定图形码（仅 dev 生效的环境变量），答案不进 DOM，脚本直接填常量
  const server = spawn(process.execPath, [resolve(ROOT, "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], {
    cwd: ROOT,
    stdio: "ignore",
    env: { ...process.env, VITE_CAPTCHA_FIXED: FIXED_CAPTCHA },
  });
  const stop = () => { try { server.kill(); } catch { /* ignore */ } };
  process.on("exit", stop);
  try {
    const up = await waitForServer(`${BASE}/join`);
    note(`dev server ${BASE} ready=${up}`);
    if (!up) throw new Error("dev server did not start");
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
    await page.goto(`${BASE}/join?utm_source=test&utm_medium=shot&utm_campaign=ac1`);
    await page.evaluate(() => window.sessionStorage.clear());
    await page.reload();
    await page.locator("[data-step=\"1\"]").waitFor();

    await page.getByTestId("btn-next").click();
    await page.locator("[data-testid=step-error-banner]").waitFor();
    // 先拍错误态，再填表；拍完把错误横幅收掉，避免它残留在后续「填好」的截图里
    await page.screenshot({ path: resolve(SHOTS, "step1-error.png"), fullPage: true });
    const errText = await page.getByTestId("step-error-banner").innerText();
    const fieldHints = await page.locator(".t-input__help, .t-form__label").allInnerTexts();
    note(`step1 error banner="${errText.trim()}" hints=${JSON.stringify(fieldHints.filter((t) => t.includes("请")))}`);

    await page.getByTestId("field-company_name").locator("input").fill("游隼数据科技有限公司");
    // 返修：四项曾缺席确认摘要的字段也填上，截图与 ac-states.log 的摘要才能覆盖它们
    await page.getByTestId("field-credit_code").locator("input").fill("91310000MA1FL7X23K");
    await page.getByTestId("field-intro").fill("面向制造业的数据治理与工业软件服务商，服务 120 家规上企业。");
    await pick(page, page.locator(".t-form__item").filter({ hasText: "产业方向" }).first(), "数字经济");
    await pick(page, page.locator(".t-form__item").filter({ hasText: "企业规模" }).first(), "50-199 人");
    await pick(page, page.locator(".t-form__item").filter({ hasText: "成立年份" }).first(), String(new Date().getFullYear() - 10));
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "latin1");
    await page.getByTestId("bp-input").setInputFiles({ name: "business-plan.pdf", mimeType: "application/pdf", buffer: pdf });
    await page.waitForFunction(() => document.querySelector("[data-testid=bp-progress]")?.getAttribute("data-percent") === "100");
    note(`step1 counter="${await page.getByTestId("intro-counter").innerText()}" bp=${await page.getByTestId("bp-name").innerText()} percent=${await page.getByTestId("bp-progress").getAttribute("data-percent")}`);
    await page.screenshot({ path: resolve(SHOTS, "step1-filled.png"), fullPage: true });

    await page.getByTestId("btn-next").click();
    await page.locator("[data-step=\"2\"]").waitFor();
    note(`step2 visible title="${(await page.locator("[data-step=\"2\"]").getAttribute("aria-label")) ?? ""}"`);
    await page.locator(".t-checkbox__label", { hasText: "办公工位" }).first().click();
    await page.locator(".t-form__item").filter({ hasText: "预计工位数" }).first().locator("input.t-input__inner").fill("18");
    const now = new Date();
    await pick(page, page.locator(".t-form__item").filter({ hasText: "预计入驻月份" }).first(), `${now.getFullYear()} 年 ${now.getMonth() + 1} 月`);
    await page.screenshot({ path: resolve(SHOTS, "step2-intent.png"), fullPage: true });
    await page.locator(".t-radio__label", { hasText: "会员推荐" }).first().click();
    await page.getByTestId("field-referral_note").fill("由会员企业海岚科技推荐");
    await page.getByTestId("btn-next").click();
    await page.locator("[data-step=\"3\"]").waitFor();
    await page.getByTestId("field-contact_name").locator("input").fill("林知远");
    await page.locator(".t-radio__label", { hasText: "创始人 / 合伙人" }).first().click();
    await page.getByTestId("field-mobile").locator("input").fill("13800138000");
    await page.getByTestId("field-wechat").locator("input").fill("lin_zy_demo");
    await page.getByTestId("sms-send").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=sms-send]")?.textContent?.includes("秒"));
    const draftRaw = await page.evaluate(() => window.sessionStorage.getItem("join.form.draft.v1") ?? "");
    note(`step3 sms="${await page.getByTestId("sms-send").innerText()}" draft_has_mobile=${draftRaw.includes("13800138000")} draft_has_sms=${draftRaw.includes("654321")} draft_len=${draftRaw.length}`);
    await page.screenshot({ path: resolve(SHOTS, "step3-contact.png"), fullPage: true });

    await page.getByTestId("field-sms_code").locator("input").fill("654321");
    const code = FIXED_CAPTCHA;
    await page.getByTestId("field-captcha").locator("input").fill(code);
    await page.getByTestId("field-agreed").locator(".t-checkbox__input").click();
    // 摘要在返修后变长：放宽截断上限，让信用代码/简介/推荐说明/微信号都能在日志里看到
    note(`captcha=${code} summary="${(await page.getByTestId("summary").innerText()).replace(/\s+/g, " ").slice(0, 400)}"`);
    await page.getByTestId("btn-submit").click();
    await page.getByTestId("success-card").waitFor();
    note(`success no="${await page.getByTestId("application-no").innerText()}" sla="${await page.getByTestId("success-sla").innerText()}"`);
    // 证据来源只有页面内可见结果：成功页 DOM 上的编号、分支状态与落地页带进来的 utm（页面地址本身）
    const outcome = await page.evaluate(() => {
      const card = document.querySelector("[data-testid=success-card]");
      return { no: document.querySelector("[data-testid=application-no]")?.textContent ?? "", status: card?.getAttribute("data-result-status") ?? "" };
    });
    note(`success page status=${outcome.status} no="${outcome.no}" utm=${JSON.stringify(utmOf(page))}`);
    await page.getByTestId("success-card").screenshot({ path: resolve(SHOTS, "success.png") });

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await mobile.goto(`${BASE}/join`);
    await mobile.evaluate(() => window.sessionStorage.clear());
    await mobile.reload();
    await mobile.locator("[data-step=\"1\"]").waitFor();
    await mobile.getByTestId("btn-next").click();
    await mobile.locator("[data-testid=step-error-banner]").waitFor();
    const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    /* 窄屏第 1 步的步骤条提示：桌面 Steps 隐藏，改由一行文本承担，两者都要不超出视口 */
    const mobileBar = await mobile.getByTestId("join-steps-mobile").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { sw: el.scrollWidth, cw: el.clientWidth, right: Math.round(r.right) };
    });
    note(`mobile viewport=390x844 horizontal_overflow_px=${overflow} stepsbar_overflow_px=${mobileBar.sw - mobileBar.cw} stepsbar_right=${mobileBar.right}`);
    await mobile.screenshot({ path: resolve(SHOTS, "mobile-step1.png"), fullPage: true });

    const duplicate = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await duplicate.goto(`${BASE}/join?utm_source=duplicate`);
    await duplicate.evaluate(() => window.sessionStorage.clear());
    await duplicate.reload();
    await duplicate.locator("[data-step=\"1\"]").waitFor();
    await duplicate.getByTestId("field-company_name").locator("input").fill("游隼数据科技有限公司");
    await duplicate.getByTestId("field-intro").fill("面向制造业的数据治理与工业软件服务商。");
    await pick(duplicate, duplicate.locator(".t-form__item").filter({ hasText: "产业方向" }).first(), "数字经济");
    await pick(duplicate, duplicate.locator(".t-form__item").filter({ hasText: "企业规模" }).first(), "50-199 人");
    await pick(duplicate, duplicate.locator(".t-form__item").filter({ hasText: "成立年份" }).first(), String(new Date().getFullYear() - 10));
    await duplicate.getByTestId("btn-next").click();
    await duplicate.locator(".t-checkbox__label", { hasText: "办公工位" }).first().click();
    await duplicate.locator(".t-form__item").filter({ hasText: "预计工位数" }).first().locator("input.t-input__inner").fill("18");
    await pick(duplicate, duplicate.locator(".t-form__item").filter({ hasText: "预计入驻月份" }).first(), `${now.getFullYear()} 年 ${now.getMonth() + 1} 月`);
    await duplicate.locator(".t-radio__label", { hasText: "会员推荐" }).first().click();
    await duplicate.getByTestId("btn-next").click();
    await duplicate.getByTestId("field-contact_name").locator("input").fill("林知远");
    await duplicate.locator(".t-radio__label", { hasText: "创始人 / 合伙人" }).first().click();
    await duplicate.getByTestId("field-mobile").locator("input").fill("13900001111");
    await duplicate.getByTestId("field-sms_code").locator("input").fill("654321");
    await duplicate.getByTestId("field-captcha").locator("input").fill(FIXED_CAPTCHA);
    await duplicate.getByTestId("field-agreed").locator(".t-checkbox__input").click();
    await duplicate.getByTestId("btn-submit").click();
    await duplicate.getByTestId("success-card").waitFor();
    note(`duplicate status=${await duplicate.getByTestId("success-card").getAttribute("data-result-status")} no="${await duplicate.getByTestId("application-no").innerText()}" title="${await duplicate.getByTestId("success-title").innerText()}"`);
    await duplicate.screenshot({ path: resolve(SHOTS, "duplicate.png"), fullPage: true });

    writeFileSync(resolve(CHECKS, "ac-states.log"), log.join("\n") + "\n", "utf8");
    process.stdout.write(log.join("\n") + "\n");
    await browser.close();
  } finally {
    stop();
  }
}

main().catch((err) => {
  writeFileSync(resolve(CHECKS, "ac-states.log"), log.join("\n") + `\n[FAILED] ${String(err)}\n`, "utf8");
  process.stdout.write(log.join("\n") + `\n[FAILED] ${String(err)}\n`);
  process.exitCode = 1;
});