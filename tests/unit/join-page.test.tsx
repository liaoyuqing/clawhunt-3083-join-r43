import { act, fireEvent, render, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JoinPage } from "../../src/JoinPage";
import { buildPayload, CAPTCHA_TTL_SECONDS, createMockApi, DUPLICATE_APPLICATION_NO, type JoinApi } from "../../src/lib/api";
import { DRAFT_STORAGE_KEY } from "../../src/lib/draft";
import type { JoinSubmitPayload, JoinSubmitResult } from "../../src/types";
import { TEST_CAPTCHA, byTestId, captchaAnswer, clickLabel, inputByLabelText, inputInside, isDisabled, pickSelect, setText } from "../helpers/dom";
import { COMPANY, MOBILE, SMS_CODE, currentMonthLabel, filledForm } from "./fixtures";

/** TDesign Input 的 data-testid 落在外壳 div 上，值要读里面的 input。 */
function captchaInput(el: HTMLElement): HTMLInputElement {
  return inputInside(el, "field-captcha") as HTMLInputElement;
}

function renderPage(props: Parameters<typeof JoinPage>[0] = {}) {
  const utils = render(<JoinPage {...props} />);
  return { ...utils, el: utils.container };
}

function fillStep1(el: HTMLElement) {
  setText(el, "field-company_name", COMPANY);
  setText(el, "field-intro", "面向制造业的数据治理与工业软件服务商。");
}

async function pickStep1Selects(el: HTMLElement) {
  await pickSelect(el, "产业方向", "数字经济");
  await pickSelect(el, "企业规模", "50-199 人");
  await pickSelect(el, "成立年份", String(new Date().getFullYear() - 10));
}

async function goToStep2(el: HTMLElement) {
  fillStep1(el);
  await pickStep1Selects(el);
  fireEvent.click(byTestId(el, "btn-next"));
  await waitFor(() => expect(byTestId(el, "field-referral_note")).toBeInTheDocument());
}

async function fillStep2(el: HTMLElement) {
  clickLabel(el, "办公工位");
  fireEvent.change(inputByLabelText(el, "预计工位数"), { target: { value: "18" } });
  await pickSelect(el, "预计入驻月份", currentMonthLabel());
  clickLabel(el, "会员推荐");
}

async function goToStep3(el: HTMLElement) {
  await goToStep2(el);
  await fillStep2(el);
  fireEvent.click(byTestId(el, "btn-next"));
  await waitFor(() => expect(byTestId(el, "field-mobile")).toBeInTheDocument());
}

async function fillAll(el: HTMLElement) {
  await goToStep3(el);
  await fillStep3(el, { sms: false });
}

async function fillStep3(el: HTMLElement, opts: { sms?: boolean } = {}) {
  setText(el, "field-contact_name", "林知远");
  clickLabel(el, "创始人 / 合伙人");
  setText(el, "field-mobile", MOBILE);
  if (opts.sms !== false) {
    fireEvent.click(byTestId(el, "sms-send"));
    await waitFor(() => expect(byTestId(el, "sms-send").textContent).toContain("秒"));
  }
  setText(el, "field-sms_code", SMS_CODE);
  // 图形码输入框的 placeholder 是「输入右侧 4 位字符」—— 用它确认码面（canvas）已渲染，再勾协议
  await waitFor(() => expect(captchaInput(el)).toBeInTheDocument());
  fireEvent.click(inputInside(el, "field-agreed"));
  /* 图形验证码令牌是异步下发的（进第 3 步或换一张时取），最后再填图形验证码，避开中途重绘 */
  await waitFor(() => expect(byTestId(el, "field-captcha")).toBeInTheDocument());
  setText(el, "field-captcha", captchaAnswer(el));
  await waitFor(() => expect((captchaInput(el).value ?? "").toUpperCase()).toBe(captchaAnswer(el).toUpperCase()));
}

describe("三步流程与每步校验", () => {
  it("第 1 步必填项为空时无法进入第 2 步，出错字段下方显示提示", async () => {
    const { container: el } = renderPage();
    fireEvent.click(byTestId(el, "btn-next"));
    await waitFor(() => expect(byTestId(el, "step-error-banner")).toBeInTheDocument());
    expect(el.querySelector("[data-step=\"2\"]")).toBeNull();
    const nameItem = Array.from(el.querySelectorAll(".t-form__item")).find((n) => (n.textContent ?? "").includes("企业名称")) as HTMLElement;
    expect(nameItem.textContent).toContain("请填写企业名称");
    expect(el.querySelector(".t-input.t-is-error")).not.toBeNull();
    for (const msg of ["请选择产业方向", "请选择企业规模", "请选择成立年份", "请填写企业简介"]) {
      expect(byTestId(el, "step-error-banner").textContent!.length).toBeGreaterThan(0);
      expect(el.textContent).toContain(msg);
    }
  });

  it("企业简介实时字数计数，500 字上限被拦截", async () => {
    const { container: el } = renderPage();
    expect(byTestId(el, "intro-counter").textContent).toBe("0 / 500");
    fireEvent.change(byTestId(el, "field-intro"), { target: { value: "字".repeat(120) } });
    await waitFor(() => expect(byTestId(el, "intro-counter").textContent).toBe("120 / 500"));
    fireEvent.change(byTestId(el, "field-intro"), { target: { value: "字".repeat(500) } });
    await waitFor(() => expect(byTestId(el, "intro-counter").textContent).toBe("500 / 500"));
    expect(byTestId(el, "intro-counter").className).not.toContain("over");
    expect((byTestId(el, "field-intro") as HTMLTextAreaElement).value).toHaveLength(500);
  });

  it("简介第 501 字能真实输入（无 maxlength），计数变红、字段报错且不能进第 2 步", async () => {
    const { container: el } = renderPage();
    expect((byTestId(el, "field-intro") as HTMLTextAreaElement).hasAttribute("maxlength")).toBe(false);
    fireEvent.change(byTestId(el, "field-intro"), { target: { value: "字".repeat(501) } });
    await waitFor(() => expect(byTestId(el, "intro-counter").textContent).toBe("501 / 500"));
    expect(byTestId(el, "intro-counter").className).toContain("over");
    expect((byTestId(el, "field-intro") as HTMLTextAreaElement).value).toHaveLength(501);
    await pickStep1Selects(el);
    fireEvent.click(byTestId(el, "btn-next"));
    await waitFor(() => expect(byTestId(el, "error-intro").textContent).toBe("企业简介不超过 500 字（当前 501 字）"));
    expect(el.querySelector("[data-step=\"2\"]")).toBeNull();
    expect(el.textContent).toContain("企业简介不超过 500 字（当前 501 字）");
  });

  it("其余字段全合法、仅简介 501 字时，第 1 步依然进不了第 2 步", async () => {
    const { container: el } = renderPage();
    setText(el, "field-company_name", COMPANY);
    await pickStep1Selects(el);
    fireEvent.change(byTestId(el, "field-intro"), { target: { value: "字".repeat(501) } });
    await waitFor(() => expect(byTestId(el, "intro-counter").textContent).toBe("501 / 500"));
    fireEvent.click(byTestId(el, "btn-next"));
    await waitFor(() => expect(byTestId(el, "error-intro").textContent).toBe("企业简介不超过 500 字（当前 501 字）"));
    expect(el.querySelector("[data-step=\"2\"]")).toBeNull();
    expect(byTestId(el, "step-error-banner")).toBeInTheDocument();
    fireEvent.change(byTestId(el, "field-intro"), { target: { value: "字".repeat(500) } });
    fireEvent.click(byTestId(el, "btn-next"));
    await waitFor(() => expect(el.querySelector("[data-step=\"2\"]")).not.toBeNull());
  });

  it("第 1 步填完才能进第 2 步；第 2 步校验通过才能进第 3 步；可逐级回退且内容保留", async () => {
    const { container: el } = renderPage();
    await goToStep2(el);
    fireEvent.click(byTestId(el, "btn-next"));
    await waitFor(() => expect(el.textContent).toContain("请至少选择一项意向类型"));
    expect(el.querySelector("[data-step=\"3\"]")).toBeNull();
    clickLabel(el, "办公工位");
    fireEvent.change(inputByLabelText(el, "预计工位数"), { target: { value: "18" } });
    await pickSelect(el, "预计入驻月份", currentMonthLabel());
    clickLabel(el, "会员推荐");
    fireEvent.click(byTestId(el, "btn-next"));
    await waitFor(() => expect(byTestId(el, "field-mobile")).toBeInTheDocument());
    expect(byTestId(el, "summary")).toBeInTheDocument();
    fireEvent.click(byTestId(el, "btn-prev"));
    await waitFor(() => expect(byTestId(el, "field-referral_note")).toBeInTheDocument());
    fireEvent.click(byTestId(el, "btn-prev"));
    expect(el.querySelector("[data-step=\"1\"]")).not.toBeNull();
  });
});

describe("会话暂存", () => {
  it("填写后 sessionStorage 里有企业信息，但没有手机号与验证码", async () => {
    const { container: el } = renderPage();
    fillStep1(el);
    await waitFor(() => expect(window.sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? "").toContain(COMPANY));
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? "";
    expect(raw).not.toContain(MOBILE);
    expect(raw).not.toContain(SMS_CODE);
    expect(raw).toContain("面向制造业的数据治理与工业软件服务商。");
    expect(JSON.parse(raw).data).not.toHaveProperty("business_plan");
  });

  it("刷新后企业信息仍在，手机号与验证码输入框为空", async () => {
    const first = renderPage();
    await goToStep3(first.container);
    setText(first.container, "field-mobile", MOBILE);
    setText(first.container, "field-sms_code", SMS_CODE);
    await waitFor(() => expect(window.sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? "").toContain("office_space"));
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? "";
    expect(raw).not.toContain(MOBILE);
    expect(raw).not.toContain(SMS_CODE);
    first.unmount();
    expect(window.sessionStorage.getItem(DRAFT_STORAGE_KEY)).not.toBeNull();

    // 模拟刷新：读回 sessionStorage 暂存作为初始值重新挂载
    const second = renderPage();
    // TDesign Input 由 React 写入受控值后移除 value 属性（jsdom 读不到），改读页面快照属性
    const snap = () => byTestId(second.container, "field-snapshot");
    await waitFor(() => expect(snap().getAttribute("data-company-name")).toBe(COMPANY));
    expect(Number(snap().getAttribute("data-intro-length"))).toBeGreaterThan(0);
    fireEvent.click(byTestId(second.container, "btn-next"));
    await waitFor(() => expect(byTestId(second.container, "field-referral_note")).toBeInTheDocument());
    // 意向字段同样被暂存：无需重新勾选即可进入第 3 步
    fireEvent.click(byTestId(second.container, "btn-next"));
    await waitFor(() => expect(byTestId(second.container, "field-mobile")).toBeInTheDocument());
    expect(inputInside(second.container, "field-mobile").value).toBe("");
    expect(inputInside(second.container, "field-sms_code").value).toBe("");
  });
});

describe("短信验证码 60 秒倒计时（假计时器，按截止时间戳）", () => {
  beforeEach(() => {
    // 倒计时用 Date.now() 算剩余秒，假计时器必须同时接管系统时间
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 20, now: new Date("2026-12-01T10:00:00+08:00") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function reachSendButton() {
    const api = createMockApi({});
    const { container: el } = renderPage({ api, initialForm: filledForm() });
    await act(async () => {
      fireEvent.click(byTestId(el, "btn-next"));
    });
    await act(async () => {
      fireEvent.click(byTestId(el, "btn-next"));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    setText(el, "field-mobile", MOBILE);
    return el;
  }

  it("点击后按钮禁用，第 59 秒仍在禁用，第 60 秒解锁", async () => {
    const el = await reachSendButton();
    const sendBtn = byTestId(el, "sms-send") as HTMLButtonElement;
    expect(sendBtn.textContent).toBe("获取短信验证码");
    expect(isDisabled(sendBtn)).toBe(false);

    await act(async () => {
      fireEvent.click(sendBtn);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(byTestId(el, "sms-send").textContent).toBe("60 秒后重新获取");
    expect(isDisabled(byTestId(el, "sms-send"))).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(byTestId(el, "sms-send").textContent).toBe("59 秒后重新获取");

    // 走过 58.75 秒：仍在最后一秒内，按钮保持禁用
    await act(async () => {
      await vi.advanceTimersByTimeAsync(58_750);
    });
    expect(isDisabled(byTestId(el, "sms-send"))).toBe(true);
    expect(byTestId(el, "sms-send").textContent).toBe("1 秒后重新获取");

    // 满 60 秒：归零并解锁
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(byTestId(el, "sms-send").textContent).toBe("获取短信验证码");
    expect(isDisabled(byTestId(el, "sms-send"))).toBe(false);
  });

  it("切后台被节流（定时器只跑了几拍）后切回前台，按截止时间戳一次性重算剩余秒", async () => {
    const el = await reachSendButton();
    await act(async () => {
      fireEvent.click(byTestId(el, "sms-send"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(byTestId(el, "sms-send").textContent).toBe("60 秒后重新获取");

    // 直接推进系统时间 45 秒但只触发 1 次 tick，模拟后台节流；切回前台触发 focus
    await act(async () => {
      vi.setSystemTime(Date.now() + 45_000);
      fireEvent.focus(window);
    });
    expect(byTestId(el, "sms-send").textContent).toBe("15 秒后重新获取");
    expect(isDisabled(byTestId(el, "sms-send"))).toBe(true);
  });

  it("倒计时期间再次点击发送不会重复调用接口", async () => {
    const api = createMockApi({});
    const spy = vi.spyOn(api, "sendSms");
    const { container: el } = renderPage({ api, initialForm: filledForm() });
    await act(async () => {
      fireEvent.click(byTestId(el, "btn-next"));
    });
    await act(async () => {
      fireEvent.click(byTestId(el, "btn-next"));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    setText(el, "field-mobile", MOBILE);
    await act(async () => {
      fireEvent.click(byTestId(el, "sms-send"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      fireEvent.click(byTestId(el, "sms-send"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
function payloadFor(mobile: string, captchaToken?: string): JoinSubmitPayload {
  const state = filledForm();
  const payload = buildPayload({ ...state, contact: { ...state.contact, mobile } }, {}, captchaToken);
  return payload;
}

describe("提交、utm 与 duplicate", () => {
  function spyApi(overrides: Partial<JoinApi> = {}) {
    const base = createMockApi({ uploadTickMs: 0 });
    // 测试里 mock 上传瞬时完成（真实实现分 5 段推进度，耗时由 uploadTickMs 控制）
    base.uploadBusinessPlan = async (_file, onProgress) => { onProgress(100); };
    const submit = vi.fn<JoinApi["submit"]>(overrides.submit ?? base.submit);
    const api: JoinApi = { ...base, ...overrides, submit };
    return { api, submit };
  }

  it("提交体带 utm_source=test，成功页显示 application_no 与 2 个工作日内联系文案", async () => {
    const base = createMockApi({ uploadTickMs: 0 });
    const submit = vi.fn<JoinApi["submit"]>((payload) => base.submit(payload));
    submit.mockClear();
    const api: JoinApi = { ...base, submit };
    const { container: el } = renderPage({ api, search: "?utm_source=test&utm_medium=poster" });
    await fillAll(el);
    await waitFor(() => expect(byTestId(el, "captcha-token-state").getAttribute("data-token-ready")).toBe("1"));
    fireEvent.click(byTestId(el, "btn-submit"));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1), { timeout: 3000 });
    await waitFor(() => expect(byTestId(el, "success-card")).toBeInTheDocument(), { timeout: 3000 });
    const payload = submit.mock.calls[0][0] as JoinSubmitPayload;
    expect(payload.utm).toEqual({ utm_source: "test", utm_medium: "poster" });
    expect(payload.company.company_name).toBe(COMPANY);
    expect(payload.contact.mobile).toBe(MOBILE);
    expect(payload.contact.sms_code).toBe(SMS_CODE);
    expect(payload.intent.seats).toBe(18);
    expect(byTestId(el, "application-no").textContent).toMatch(/^JN-\d{4}-\d{6}$/);
    expect(byTestId(el, "success-sla").textContent).toBe("招商顾问将在 2 个工作日内联系您");
    expect(byTestId(el, "success-card").getAttribute("data-result-status")).toBe("created");
  });

  it("地址栏 query 的三个 utm 键原样进请求体（query → payload 闭环）", async () => {
    const { api, submit } = spyApi();
    const { container: el } = renderPage({ api, search: "?utm_source=test&utm_medium=shot&utm_campaign=ac1" });
    await fillAll(el);
    await waitFor(() => expect(byTestId(el, "captcha-token-state").getAttribute("data-token-ready")).toBe("1"));
    fireEvent.click(byTestId(el, "btn-submit"));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1), { timeout: 3000 });
    const payload = submit.mock.calls[0][0] as JoinSubmitPayload;
    expect(payload.utm).toEqual({ utm_source: "test", utm_medium: "shot", utm_campaign: "ac1" });
    expect(Object.keys(payload.utm).sort()).toEqual(["utm_campaign", "utm_medium", "utm_source"]);
    // utm 只进请求体：会话暂存里不出现
    const draft = window.sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? "";
    expect(draft).not.toContain("utm");
    expect(draft).not.toContain(MOBILE);
  });

  it("接口返回 duplicate 时显示同一套已收到提示，并展示后端返回的原申请编号", async () => {
    const duplicate: JoinSubmitResult = { status: "duplicate", application_no: "JN-2026-000123", advisor_contact_sla_hours: 48, accepted_at: "2026-12-10T04:00:00.000Z" };
    const { api } = spyApi({ submit: async () => duplicate });
    const { container: el } = renderPage({ api, search: "?utm_source=test" });
    await fillAll(el);
    fireEvent.click(byTestId(el, "btn-submit"));
    await waitFor(() => expect(byTestId(el, "success-title")).toHaveTextContent("已收到"));
    expect(byTestId(el, "application-no").textContent).toBe("JN-2026-000123");
    // 编号来自接口返回，前端不自己拼、也不固定成某个值
    expect(byTestId(el, "success-card").getAttribute("data-result-status")).toBe("duplicate");
    expect(byTestId(el, "success-sla").textContent).toBe("招商顾问将在 2 个工作日内联系您");
    expect(within(byTestId(el, "success-card")).getByText(/沿用原申请的编号/)).toBeInTheDocument();
  });

  it("mock 对已有申请的手机号返回预置编号，同一手机号再次提交沿用第一次的编号", async () => {
    const api = createMockApi({ duplicateMobiles: ["13900001111"] });
    const tokenFor = async (mobile: string) => (await api.fetchCaptcha(mobile)).captcha_token;
    const first = await api.submit(payloadFor("13900001111", await tokenFor("13900001111")));
    expect(first.status).toBe("duplicate");
    expect(first.application_no).toBe(DUPLICATE_APPLICATION_NO);
    const again = await api.submit(payloadFor("13900001111", await tokenFor("13900001111")));
    expect(again.status).toBe("duplicate");
    expect(again.application_no).toBe(first.application_no);

    const fresh = await api.submit(payloadFor("13700002222", await tokenFor("13700002222")));
    expect(fresh.status).toBe("created");
    const repeat = await api.submit(payloadFor("13700002222", await tokenFor("13700002222")));
    expect(repeat.status).toBe("duplicate");
    expect(repeat.application_no).toBe(fresh.application_no);
    expect(fresh.application_no).not.toBe(DUPLICATE_APPLICATION_NO);
  });

  it("第 3 步校验未通过时不调用提交接口", async () => {
    const { api, submit } = spyApi();
    const { container: el } = renderPage({ api });
    await goToStep3(el);
    fireEvent.click(byTestId(el, "btn-submit"));
    await waitFor(() => expect(el.textContent).toContain("请填写联系人姓名"));
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("图形验证码令牌契约（一次性 / TTL 5 分钟 / 绑定手机号）", () => {
  async function apiWithTokens() {
    const base = createMockApi({ uploadTickMs: 0 });
    const submitCalls: JoinSubmitPayload[] = [];
    const submit = vi.fn(async (payload: JoinSubmitPayload) => {
      submitCalls.push(payload);
      // 注入的 api 不跑 mock 的令牌表：只认页面已经通过 guardSubmit 的令牌，即「只放行前端校验过的请求」
      return { status: "created" as const, application_no: "JN-2026-000001", advisor_contact_sla_hours: 48, accepted_at: new Date().toISOString() };
    });
    const fetchCaptcha = vi.fn<JoinApi["fetchCaptcha"]>(base.fetchCaptcha);
    const api: JoinApi = { ...base, fetchCaptcha, submit };
    return { api, submit, fetchCaptcha, submitCalls };
  }

  it("没有令牌时提交被拦截，提交接口调用 0 次", async () => {
    const { api, submit, fetchCaptcha } = await apiWithTokens();
    // 令牌接口不可用：页面拿不到令牌，提交必须被拦在第 3 步，一个提交请求都不发
    fetchCaptcha.mockRejectedValue(new Error("captcha service unavailable"));
    const { container: el } = renderPage({ api });
    await goToStep3(el);
    await fillStep3(el, { sms: false });
    await waitFor(() => expect(byTestId(el, "captcha-token-state").getAttribute("data-token-ready")).toBe("0"));
    fireEvent.click(byTestId(el, "btn-submit"));
    await waitFor(() => expect(el.textContent).toContain("请先获取图形验证码"));
    expect(submit).not.toHaveBeenCalled();
  });

  it("令牌过期时提交被拦截，提交接口调用 0 次", async () => {
    // 注意：apiWithTokens 的 fetchCaptcha 是 mock，取到的令牌并不登记在 mock 的令牌表里，
    // 因此这组用例直接对真实 createMockApi 做断言，不经过 spy。
    const api = createMockApi({});
    let submitCalls = 0;
    const counted: JoinApi = {
      ...api,
      submit: (payload) => {
        submitCalls += 1;
        return api.submit(payload);
      }
    };
    // 1) 没带令牌：CAPTCHA_REQUIRED，不产生任何提交
    expect(() => counted.guardSubmit(payloadFor(MOBILE, undefined))).toThrow(/请先获取图形验证码/);
    // 2) 用完一次再拿同一张：CAPTCHA_EXPIRED，也不产生提交
    const token = await api.fetchCaptcha(MOBILE);
    await expect(api.submit(payloadFor(MOBILE, token.captcha_token))).resolves.toMatchObject({ status: "created" });
    expect(() => counted.guardSubmit(payloadFor(MOBILE, token.captcha_token))).toThrow(/图形验证码已失效/);
    // 3) 令牌不存在：CAPTCHA_EXPIRED
    expect(() => counted.guardSubmit(payloadFor(MOBILE, "cap-never-issued"))).toThrow(/图形验证码已失效/);
    expect(submitCalls).toBe(0);
  });



  it("令牌用过一次即作废：第二次提交不再带出可用令牌", async () => {
    const api = createMockApi({});
    const token = await api.fetchCaptcha(MOBILE);
    expect(token.expires_at - Date.now()).toBeGreaterThan(4 * 60 * 1000);
    expect(token.expires_at - Date.now()).toBeLessThanOrEqual(CAPTCHA_TTL_SECONDS * 1000);
    await expect(api.submit(payloadFor(MOBILE, token.captcha_token))).resolves.toMatchObject({ status: "created" });
    await expect(api.submit(payloadFor(MOBILE, token.captcha_token))).rejects.toMatchObject({ code: "CAPTCHA_EXPIRED" });
    // 手机号与令牌不匹配同样拦截
    const other = await api.fetchCaptcha("13700002222");
    await expect(api.submit(payloadFor(MOBILE, other.captcha_token))).rejects.toMatchObject({ code: "CAPTCHA_REQUIRED" });
  });

  it("正常提交返回 200，且请求体携带 captcha_token", async () => {
    const { api, fetchCaptcha, submitCalls } = await apiWithTokens();
    const { container: el } = renderPage({ api });
    await goToStep3(el);
    await fillStep3(el, { sms: false });
    await waitFor(() => expect(fetchCaptcha).toHaveBeenCalledWith(MOBILE));
    await waitFor(() => expect(byTestId(el, "captcha-token-state").getAttribute("data-token-ready")).toBe("1"));
    fireEvent.click(byTestId(el, "btn-submit"));
    await waitFor(() => expect(byTestId(el, "success-card")).toBeInTheDocument(), { timeout: 3000 });
    expect(submitCalls).toHaveLength(1);
    expect(submitCalls[0].contact.captcha_token).toMatch(/^cap-/);
    expect(byTestId(el, "success-card").getAttribute("data-result-status")).toBe("created");
  });
});

describe("确认摘要与商业计划书上传", () => {
  it("确认摘要显示脱敏手机号与企业信息", () => {
    const form = filledForm();
    const { container: el } = renderPage({ initialForm: { ...form, company: { ...form.company, company_name: COMPANY } } });
    fireEvent.click(byTestId(el, "btn-next"));
    fireEvent.click(byTestId(el, "btn-next"));
    expect(byTestId(el, "summary-company").textContent).toContain(COMPANY);
    expect(byTestId(el, "summary-contact").textContent).toContain("138****8000");
    expect(byTestId(el, "summary-contact").textContent).not.toContain(MOBILE);
    expect(byTestId(el, "summary-intent").textContent).toContain("24");
    expect(byTestId(el, "summary-bp").textContent).toContain("business-plan-v3.pdf");
    // 返修：统一社会信用代码 / 企业简介 / 推荐说明 / 微信号 也要进第 3 步的确认摘要
    expect(byTestId(el, "summary-credit-code").textContent).toContain(form.company.credit_code);
    expect(byTestId(el, "summary-intro").textContent).toContain(form.company.intro);
    expect(byTestId(el, "summary-referral").textContent).toContain(form.intent.referral_note);
    expect(byTestId(el, "summary-wechat").textContent).toContain(form.contact.wechat);
    // 完整手机号与两个验证码不得进摘要
    const summary = byTestId(el, "summary").textContent ?? "";
    expect(summary).not.toContain(MOBILE);
    expect(summary).not.toContain(SMS_CODE);
    expect(summary).not.toContain(form.contact.captcha);
  });

  it("PDF 上传显示进度条，可删除后重传", async () => {
    const api = createMockApi({ uploadTickMs: 5 });
    const { container: el } = renderPage({ api });
    const input = byTestId(el, "bp-input") as HTMLInputElement;
    const pdf = new File(["%PDF-1.4 demo"], "bp-2026.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [pdf] } });
    await waitFor(() => expect(byTestId(el, "bp-attachment")).toBeInTheDocument(), { timeout: 3000 });
    await waitFor(() => expect(byTestId(el, "bp-status").textContent).toContain("上传完成"));
    expect(byTestId(el, "bp-progress").getAttribute("data-percent")).toBe("100");
    expect(byTestId(el, "bp-name").textContent).toBe("bp-2026.pdf");
    fireEvent.click(byTestId(el, "bp-remove"));
    await waitFor(() => expect(el.querySelector("[data-testid=bp-attachment]")).toBeNull());
    const pdf2 = new File(["%PDF-1.4 demo v2"], "bp-2026-v2.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [pdf2] } });
    await waitFor(() => expect(byTestId(el, "bp-name").textContent).toBe("bp-2026-v2.pdf"), { timeout: 3000 });
  });

  it("非 PDF 文件被拒绝并提示", async () => {
    const { container: el } = renderPage();
    fireEvent.change(byTestId(el, "bp-input"), { target: { files: [new File(["x"], "notes.docx", { type: "application/msword" })] } });
    await waitFor(() => expect(el.textContent).toContain("商业计划书仅支持 PDF 格式"));
    expect(el.querySelector("[data-testid=bp-attachment]")).toBeNull();
  });

  it("改名成 .pdf 的网页内容被文件头校验拦下，上传接口调用 0 次", async () => {
    const base = createMockApi({ uploadTickMs: 0 });
    const uploadBusinessPlan = vi.fn<JoinApi["uploadBusinessPlan"]>(base.uploadBusinessPlan);
    const api: JoinApi = { ...base, uploadBusinessPlan };
    const { container: el } = renderPage({ api });
    const evil = new File(["<!doctype html><script>alert(1)</script>"], "evil.pdf", { type: "application/pdf" });
    fireEvent.change(byTestId(el, "bp-input"), { target: { files: [evil] } });
    await waitFor(() => expect(el.textContent).toContain("文件内容不是有效的 PDF"));
    expect(uploadBusinessPlan).toHaveBeenCalledTimes(0);
    expect(el.querySelector("[data-testid=bp-attachment]")).toBeNull();
  });

  it("文件头为 %PDF- 的真 PDF 正常上传并推进到 100", async () => {
    const base = createMockApi({ uploadTickMs: 0 });
    const uploadBusinessPlan = vi.fn<JoinApi["uploadBusinessPlan"]>(base.uploadBusinessPlan);
    const api: JoinApi = { ...base, uploadBusinessPlan };
    const { container: el } = renderPage({ api });
    const pdf = new File(["%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF"], "plan.pdf", { type: "application/pdf" });
    fireEvent.change(byTestId(el, "bp-input"), { target: { files: [pdf] } });
    await waitFor(() => expect(byTestId(el, "bp-progress").getAttribute("data-percent")).toBe("100"), { timeout: 3000 });
    expect(uploadBusinessPlan).toHaveBeenCalledTimes(1);
    expect(byTestId(el, "bp-name").textContent).toBe("plan.pdf");
  });

  it("扩展名不是 PDF 的文件仍先按格式拒绝（回归），且带 accept 属性", async () => {
    const base = createMockApi({ uploadTickMs: 0 });
    const uploadBusinessPlan = vi.fn<JoinApi["uploadBusinessPlan"]>(base.uploadBusinessPlan);
    const api: JoinApi = { ...base, uploadBusinessPlan };
    const { container: el } = renderPage({ api });
    const input = byTestId(el, "bp-input") as HTMLInputElement;
    expect(input.getAttribute("accept")).toBe(".pdf,application/pdf");
    fireEvent.change(input, { target: { files: [new File(["%PDF-1.7"], "notes.txt", { type: "text/plain" })] } });
    await waitFor(() => expect(el.textContent).toContain("商业计划书仅支持 PDF 格式"));
    expect(uploadBusinessPlan).toHaveBeenCalledTimes(0);
  });
});

describe("图形验证码画布与输入校验", () => {
  function spyApi() {
    const base = createMockApi({ uploadTickMs: 0 });
    base.uploadBusinessPlan = async (_file, onProgress) => { onProgress(100); };
    const submit = vi.fn<JoinApi["submit"]>(base.submit);
    const api: JoinApi = { ...base, submit };
    return { api, submit };
  }
  it("第 3 步渲染 canvas 画布，图形验证码留空时不能提交、也不调接口", async () => {
    const { api, submit } = spyApi();
    const { container: el } = renderPage({ api });
    await goToStep3(el);
    await waitFor(() => expect(byTestId(el, "captcha-canvas")).toBeInTheDocument());
    const canvas = byTestId(el, "captcha-canvas");
    expect(canvas.tagName).toBe("CANVAS");
    expect(canvas.hasAttribute("data-code")).toBe(false);
    expect(el.innerHTML).not.toContain(TEST_CAPTCHA);
    setText(el, "field-contact_name", "林知远");
    clickLabel(el, "创始人 / 合伙人");
    setText(el, "field-mobile", MOBILE);
    setText(el, "field-sms_code", SMS_CODE);
    fireEvent.click(inputInside(el, "field-agreed"));
    fireEvent.click(byTestId(el, "btn-submit"));
    await waitFor(() => expect(el.textContent).toContain("请填写图形验证码"));
    expect(submit).not.toHaveBeenCalled();
  });

  it("图形验证码不区分大小写：输入小写也能通过校验", async () => {
    const { api, submit } = spyApi();
    const { container: el } = renderPage({ api });
    await goToStep3(el);
    await fillStep3(el, { sms: false });
    const code = TEST_CAPTCHA;
    const lower = code.toLowerCase();
    expect(lower).not.toBe(code);
    setText(el, "field-captcha", lower);
    /* 输入框把字母统一转大写（不区分大小写的实现方式之一），断言输入后被规整成大写 */
    await waitFor(() => expect(captchaInput(el).value).toBe(code.toUpperCase()));
    fireEvent.click(byTestId(el, "btn-submit"));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1), { timeout: 3000 });
    await waitFor(() => expect(byTestId(el, "success-card")).toBeInTheDocument(), { timeout: 3000 });
    expect(el.textContent).not.toContain("图形验证码不正确");
  });
});