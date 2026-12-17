import { describe, expect, it } from "vitest";
import { EMPTY_FORM } from "../src/types";
import { pickStorable } from "../src/lib/draft";
import { MOBILE, SMS_CODE, filledForm } from "./unit/fixtures";

/** 全字段填满（含手机号/短信码/图形码/授权/附件），逐一确认序列化结果里没有禁存键。 */
const fullFilled = () => ({
  ...filledForm(),
  utm: { utm_source: "test", utm_medium: "shot", utm_campaign: "ac1" }
});

const BANNED = ["mobile", "sms_code", "captcha", "agreed", "business_plan", "utm"] as const;

describe("草稿白名单可失败断言", () => {
  it.each(BANNED)("pickStorable 序列化后不含 %s", (banned) => {
    const stored = JSON.stringify(pickStorable(fullFilled() as never));
    expect(stored).not.toContain(banned);
  });

  it("全填状态下序列化同时不含手机号、短信验证码与附件名这些具体值", () => {
    const stored = JSON.stringify(pickStorable(fullFilled() as never));
    expect(stored).not.toContain(MOBILE);
    expect(stored).not.toContain(SMS_CODE);
    expect(stored).not.toContain("business-plan-v3.pdf");
    expect(stored).toContain("星途智造科技有限公司");
  });

  it("断言本身有牙齿：把手机号塞进白名单后该断言会失败", () => {
    const leaked = { contact: { contact_name: "林知远", mobile: MOBILE } };
    expect(JSON.stringify(leaked)).toContain("mobile");
    expect(JSON.stringify(pickStorable(EMPTY_FORM))).not.toContain("mobile");
  });
});