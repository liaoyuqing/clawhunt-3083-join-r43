import { describe, expect, it } from "vitest";
import { createMockApi, DUPLICATE_APPLICATION_NO, DUPLICATE_MOBILE } from "../../src/lib/api";
import { demoSeed, deriveApplicationDigits } from "../../src/lib/mock-config";
import { EMPTY_FORM } from "../../src/types";

const MOBILE_A = "13900002222";
const MOBILE_B = "13900003333";

function payloadFor(mobile: string, captchaToken: string) {
  return {
    form_version: "join-form/1.0.0",
    company: EMPTY_FORM.company,
    intent: EMPTY_FORM.intent,
    contact: { ...EMPTY_FORM.contact, mobile, captcha_token: captchaToken },
    utm: {},
    form_state: EMPTY_FORM,
    business_plan_file_name: null
  } as Parameters<ReturnType<typeof createMockApi>["submit"]>[0];
}

async function submitOnce(api: ReturnType<typeof createMockApi>, mobile: string) {
  const token = (await api.fetchCaptcha(mobile)).captcha_token;
  return api.submit(payloadFor(mobile, token));
}

describe("mock 申请编号由种子派生", () => {
  it("两次独立创建的内存服务给出同一个编号（不读时钟、不读随机数）", async () => {
    const first = await submitOnce(createMockApi({}), MOBILE_A);
    const second = await submitOnce(createMockApi({}), MOBILE_A);
    expect(first.status).toBe("created");
    expect(first.application_no).toMatch(/^JN-\d{4}-\d{6}$/);
    expect(second.application_no).toBe(first.application_no);
  });

  it("编号的数字段等于 deriveApplicationDigits(demoSeed, 1)", async () => {
    const result = await submitOnce(createMockApi({}), MOBILE_A);
    expect(result.application_no.endsWith("-" + deriveApplicationDigits(demoSeed, 1))).toBe(true);
  });

  it("同一实例内第二个新手机号拿到序号 2 的编号", async () => {
    const api = createMockApi({});
    const a = await submitOnce(api, MOBILE_A);
    const b = await submitOnce(api, MOBILE_B);
    expect(a.application_no.endsWith("-" + deriveApplicationDigits(demoSeed, 1))).toBe(true);
    expect(b.application_no.endsWith("-" + deriveApplicationDigits(demoSeed, 2))).toBe(true);
    expect(a.application_no).not.toBe(b.application_no);
  });

  it("duplicate 分支不受种子影响：仍返回 VITE_DUPLICATE_APPLICATION_NO 那条编号", async () => {
    const api = createMockApi({ duplicateMobiles: [DUPLICATE_MOBILE] });
    const first = await submitOnce(api, DUPLICATE_MOBILE);
    const again = await submitOnce(api, DUPLICATE_MOBILE);
    expect(first).toMatchObject({ status: "duplicate", application_no: DUPLICATE_APPLICATION_NO });
    expect(again).toMatchObject({ status: "duplicate", application_no: DUPLICATE_APPLICATION_NO });
  });

  it("图形验证码令牌也由种子派生：两个实例的首张令牌完全相同", async () => {
    const a = await createMockApi({}).fetchCaptcha(MOBILE_A);
    const b = await createMockApi({}).fetchCaptcha(MOBILE_A);
    expect(a.captcha_token).toBe(b.captcha_token);
    expect(a.captcha_token).toMatch(/^cap-1-\d+$/);
  });
});
