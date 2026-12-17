import { expect, test, type Page } from "@playwright/test";

const COMPANY = "游隼数据科技有限公司";
const INTRO = "面向制造业的数据治理与工业软件服务商，服务 120 家规上企业。";
// mock 预置的那条既有申请编号（src/lib/api.ts 的 DUPLICATE_APPLICATION_NO）；e2e 在 node 侧，故在此复写一份
const DUPLICATE_APPLICATION_NO = "JN-2026-004271";
// 图形验证码在生产/预览里只存在于 canvas 像素；webServer 以 VITE_CAPTCHA_FIXED=TEST 起 dev 服务，故这里填固定值
const FIXED_CAPTCHA = "TEST";
// 返修：确认摘要需展示全部已填信息，E2E 也把这四项选填 / 必填内容填上再断言摘要
const CREDIT_CODE = "91310000MA1FL7X23K";
const REFERRAL_NOTE = "由会员企业海岚科技推荐";
const WECHAT = "lin_zy_demo";

async function pickOption(page: Page, itemLocator: ReturnType<Page["locator"]>, label: string) {
  await itemLocator.locator(".t-input__inner").first().click();
  await page.locator(".t-select-option", { hasText: label }).first().click();
}

function monthLabel(): string {
  const now = new Date();
  return `${now.getFullYear()} 年 ${now.getMonth() + 1} 月`;
}

function formItem(page: Page, label: string) {
  return page.locator(".t-form__item").filter({ hasText: label }).first();
}

async function fillStep1(page: Page) {
  await page.getByTestId("field-company_name").locator("input").fill(COMPANY);
  await page.getByTestId("field-credit_code").locator("input").fill(CREDIT_CODE);
  await page.getByTestId("field-intro").fill(INTRO);
  await pickOption(page, formItem(page, "产业方向"), "数字经济");
  await pickOption(page, formItem(page, "企业规模"), "50-199 人");
  await pickOption(page, formItem(page, "成立年份"), String(new Date().getFullYear() - 10));
}

async function fillStep2(page: Page) {
  await page.locator(".t-checkbox__label", { hasText: "办公工位" }).first().click();
  await formItem(page, "预计工位数").locator("input.t-input__inner").fill("18");
  await pickOption(page, formItem(page, "预计入驻月份"), monthLabel());
  await page.locator(".t-radio__label", { hasText: "会员推荐" }).first().click();
  await page.getByTestId("field-referral_note").fill(REFERRAL_NOTE);
}

async function goToStep(page: Page, step: number) {
  await expect(page.locator(`[data-step="${step}"]`)).toBeVisible();
}

test("三步表单走完并提交成功，sessionStorage 不含手机号与验证码", async ({ page }) => {
  await page.goto("/join?utm_source=test&utm_medium=e2e&utm_campaign=ac1");
  expect(new URL(page.url()).pathname).toBe("/join");
  expect(new URL(page.url()).search).toBe("?utm_source=test&utm_medium=e2e&utm_campaign=ac1");
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  expect(new URL(page.url()).pathname).toBe("/join");
  await goToStep(page, 1);

  // 步骤 1 校验：必填为空时无法进入第 2 步
  await page.getByTestId("btn-next").click();
  await expect(page.getByTestId("step-error-banner")).toBeVisible();
  await expect(page.locator(".t-form__item", { hasText: "企业名称" }).first()).toContainText("请填写企业名称");
  await expect(page.locator("[data-step=\"2\"]")).toHaveCount(0);

  await fillStep1(page);
  await expect(page.getByTestId("intro-counter")).toHaveText(`${INTRO.length} / 500`);
  await page.getByTestId("btn-next").click();
  await goToStep(page, 2);

  // 步骤 2 校验：未勾选意向不能进第 3 步
  await page.getByTestId("btn-next").click();
  await expect(page.getByTestId("step-error-banner")).toBeVisible();
  await expect(page.locator("[data-step=\"3\"]")).toHaveCount(0);
  await fillStep2(page);
  await page.getByTestId("btn-next").click();
  await goToStep(page, 3);

  // 步骤 3：验证码 / 手机号 / 倒计时
  await page.getByTestId("field-contact_name").locator("input").fill("林知远");
  await page.locator(".t-radio__label", { hasText: "创始人 / 合伙人" }).first().click();
  await page.getByTestId("field-mobile").locator("input").fill("13800138000");
  await page.getByTestId("field-wechat").locator("input").fill(WECHAT);
  await page.getByTestId("sms-send").click();
  await expect(page.getByTestId("sms-send")).toHaveText("60 秒后重新获取");
  // TDesign 用 div 渲染按钮并把 disabled 当成自定义属性，故断言 t-is-disabled 与 disabled 属性
  await expect(page.getByTestId("sms-send")).toHaveClass(/t-is-disabled/);
  await expect(page.getByTestId("sms-send")).toHaveAttribute("disabled", "");

  // 暂存白名单：等到 sessionStorage 出现意向字段后再断言，不含手机号与验证码
  const draft = await page.evaluate(() => window.sessionStorage.getItem("join.form.draft.v1") ?? "");
  expect(draft).toContain("office_space");
  expect(draft).toContain(COMPANY);
  expect(draft).not.toContain("13800138000");
  expect(draft).not.toContain("captcha");

  await page.getByTestId("field-sms_code").locator("input").fill("654321");
  // 图形验证码令牌是异步签发的：等 token-ready=1 再读验证码，避免中途重绘
  await expect(page.getByTestId("captcha-token-state")).toHaveAttribute("data-token-ready", "1");
  await page.getByTestId("field-captcha").locator("input").fill(FIXED_CAPTCHA);
  await page.getByTestId("field-agreed").locator(".t-checkbox__input").click();

  await expect(page.getByTestId("summary")).toContainText("138****8000");
  await expect(page.getByTestId("summary")).not.toContainText("13800138000");
  await expect(page.getByTestId("summary-credit-code")).toHaveText(`统一社会信用代码：${CREDIT_CODE}`);
  await expect(page.getByTestId("summary-intro")).toHaveText(`企业简介：${INTRO}`);
  await expect(page.getByTestId("summary-referral")).toHaveText(`推荐说明：${REFERRAL_NOTE}`);
  await expect(page.getByTestId("summary-wechat")).toHaveText(`微信号：${WECHAT}`);
  await page.getByTestId("btn-submit").click();
  await expect(page.getByTestId("success-card")).toBeVisible();
  await expect(page.getByTestId("application-no")).toHaveText(/^JN-\d{4}-\d{6}$/);
  await expect(page.getByTestId("success-sla")).toHaveText("招商顾问将在 2 个工作日内联系您");

  // 提交后清空暂存
  const cleared = await page.evaluate(() => window.sessionStorage.getItem("join.form.draft.v1"));
  expect(cleared).toBeNull();
});

test("已存在申请的手机号再提交，走同一套已收到提示", async ({ page }) => {
  await page.goto("/join");
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  await page.locator("[data-step=\"1\"]").waitFor();
  await fillStep1(page);
  await page.getByTestId("btn-next").click();
  await page.locator("[data-step=\"2\"]").waitFor();
  await fillStep2(page);
  await page.getByTestId("btn-next").click();
  await page.locator("[data-step=\"3\"]").waitFor();
  await page.getByTestId("field-contact_name").locator("input").fill("林知远");
  await page.locator(".t-radio__label", { hasText: "创始人 / 合伙人" }).first().click();
  await page.getByTestId("field-mobile").locator("input").fill("13900001111");
  await page.getByTestId("field-sms_code").locator("input").fill("654321");
  await expect(page.getByTestId("captcha-token-state")).toHaveAttribute("data-token-ready", "1");
  await page.getByTestId("field-captcha").locator("input").fill(FIXED_CAPTCHA);
  await page.getByTestId("field-agreed").locator(".t-checkbox__input").click();
  await page.getByTestId("btn-submit").click();
  await expect(page.getByTestId("success-card")).toHaveAttribute("data-result-status", "duplicate");
  await expect(page.getByTestId("success-title")).toHaveText("您的入会申请已收到，无需重复提交");
  await expect(page.getByTestId("success-sla")).toHaveText("招商顾问将在 2 个工作日内联系您");
  await expect(page.getByTestId("success-card")).toContainText("沿用原申请的编号与处理进度");
  // 编号是 mock 预置的那条既有申请，前端原样展示，不自己拼
  await expect(page.getByTestId("application-no")).toHaveText(DUPLICATE_APPLICATION_NO);
});

test("商业计划书 PDF 上传显示进度并可删除重传", async ({ page }) => {
  await page.goto("/join");
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "latin1");
  await page.getByTestId("bp-input").setInputFiles({ name: "business-plan.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.getByTestId("bp-progress")).toHaveAttribute("data-percent", "100");
  await expect(page.getByTestId("bp-name")).toHaveText("business-plan.pdf");
  await page.getByTestId("bp-remove").click();
  await expect(page.getByTestId("bp-attachment")).toHaveCount(0);
  await page.getByTestId("bp-input").setInputFiles({ name: "business-plan-v2.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.getByTestId("bp-name")).toHaveText("business-plan-v2.pdf");
});

test("短信验证码按钮在假时钟下走完 59 秒 / 60 秒边界", async ({ page }) => {
  // Playwright 假时钟必须在 goto 之前安装，整条链路不依赖真实等待，故不受机器快慢影响
  await page.clock.install({ time: new Date("2026-12-01T10:00:00+08:00") });
  await page.goto("/join");
  await goToStep(page, 1);
  await fillStep1(page);
  await page.getByTestId("btn-next").click();
  await goToStep(page, 2);
  await fillStep2(page);
  await page.getByTestId("btn-next").click();
  await goToStep(page, 3);

  const send = page.getByTestId("sms-send");
  await page.getByTestId("field-mobile").locator("input").fill("13800138000");
  await send.click();
  await expect(send).toHaveText("60 秒后重新获取");
  await expect(send).toHaveClass(/t-is-disabled/);
  await expect(send).toHaveAttribute("disabled", "");

  await page.clock.fastForward("00:59");
  await expect(send).toHaveText("1 秒后重新获取");
  await expect(send).toHaveClass(/t-is-disabled/);

  await page.clock.fastForward("00:01");
  await expect(send).toHaveText("获取短信验证码");
  await expect(send).not.toHaveClass(/t-is-disabled/);
});

// 移动端：逐步断言无横向溢出，且三个步骤指示器互不压叠；溢出最大值写进 docs/checks/ac-states.log
const MOBILE_STATES: { step: number; lat: number; lon: number }[] = [];

test("移动端 390x844 三步均无横向溢出，步骤指示器互不压叠", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto("/join");
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  await goToStep(page, 1);

  const measure = async (step: number) => {
    const box = await page.evaluate(() => ({
      inner: window.innerWidth,
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth
    }));
    expect(box.inner).toBe(390);
    expect(box.doc - box.inner).toBeLessThanOrEqual(0);
    const indicators = page.locator(".t-steps-item");
    const count = await indicators.count();
    expect(count).toBe(3);
    const rects = await indicators.evaluateAll((items) => items.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    }));
    for (let i = 1; i < rects.length; i += 1) {
      const a = rects[i - 1];
      const b = rects[i];
      const apart = a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
      expect(apart).toBe(true);
    }
    // 窄屏下桌面步骤条按设计隐藏，改由一行「第 N / 3 步 · 标题」承担，这里断言它不换行溢出
    const bar = await page.getByTestId("join-steps-mobile").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { visible: r.width > 0 && r.height > 0, right: r.right, left: r.left, sw: el.scrollWidth, cw: el.clientWidth };
    });
    expect(bar.visible).toBe(true);
    expect(bar.left).toBeGreaterThanOrEqual(0);
    expect(bar.right).toBeLessThanOrEqual(390 + 0.5);
    expect(bar.sw - bar.cw).toBeLessThanOrEqual(0);
    MOBILE_STATES.push({ step, lat: box.doc - box.inner, lon: bar.sw - bar.cw });
  };

  await measure(1);
  await fillStep1(page);
  await page.getByTestId("btn-next").click();
  await goToStep(page, 2);
  await measure(2);
  await fillStep2(page);
  await page.getByTestId("btn-next").click();
  await goToStep(page, 3);
  await measure(3);

  // 移动端用的是「第 N / 3 步 · 标题」一行文本，桌面步骤条在窄屏隐藏
  await expect(page.getByTestId("join-steps-mobile")).toContainText("第 3 / 3 步");
  await expect(page.getByTestId("join-steps-mobile")).toContainText("联系人确认");
  await expect(page.locator(".join-steps")).toBeHidden();

  const maxOverflow = Math.max(...MOBILE_STATES.map((s) => s.lat));
  const maxBar = Math.max(...MOBILE_STATES.map((s) => s.lon));
  expect(maxOverflow).toBeLessThanOrEqual(0);
  expect(maxBar).toBeLessThanOrEqual(0);
  console.log("[mobile] overflow_steps=" + MOBILE_STATES.length + " max_overflow_px=" + maxOverflow + " max_stepsbar_overflow_px=" + maxBar);
  await context.close();
});

test("非 /join 路径进入后被 replaceState 到 /join，query 原样保留", async ({ page }) => {
  await page.goto("/other?utm_source=deep&utm_medium=e2e");
  await expect(page.getByTestId("app-route")).toHaveAttribute("data-route", "/join?utm_source=deep&utm_medium=e2e");
  const url = new URL(page.url());
  expect(url.pathname).toBe("/join");
  expect(url.search).toBe("?utm_source=deep&utm_medium=e2e");
  await expect(page.getByTestId("field-company_name")).toBeVisible();
});
