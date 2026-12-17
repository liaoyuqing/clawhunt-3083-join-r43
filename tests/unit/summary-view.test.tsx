import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SummaryView, SUMMARY_EMPTY_TEXT } from "../../src/components/SummaryView";
import { EMPTY_FORM, type JoinFormState } from "../../src/types";
import { MOBILE, SMS_CODE, filledForm } from "./fixtures";
import { byTestId, summaryText } from "../helpers/dom";

/** 直接挂载确认摘要组件：已填 / 未填两种输入都能独立断言，不必绕过前置步骤校验。 */
function renderSummary(form: JoinFormState = filledForm(), maskedMobile = "138****8000") {
  return render(
    <SummaryView
      company={form.company}
      attachment={form.business_plan}
      intent={form.intent}
      contact={form.contact}
      maskedMobile={maskedMobile}
    />
  );
}

describe("SummaryView 确认摘要：字段完整", () => {
  it("已填的统一社会信用代码、企业简介、推荐说明、微信号都出现在摘要里", () => {
    const form = filledForm();
    const view = renderSummary(form);
    expect(summaryText(view.container, "summary-credit-code")).toBe(`统一社会信用代码：${form.company.credit_code}`);
    expect(summaryText(view.container, "summary-intro")).toBe(`企业简介：${form.company.intro}`);
    expect(summaryText(view.container, "summary-referral")).toBe(`推荐说明：${form.intent.referral_note}`);
    expect(summaryText(view.container, "summary-wechat")).toBe(`微信号：${form.contact.wechat}`);
    // 原有项保持原有文案与 testid
    expect(summaryText(view.container, "summary-company")).toContain(form.company.company_name);
    expect(summaryText(view.container, "summary-company")).toContain("先进制造");
    expect(summaryText(view.container, "summary-intent")).toContain("24");
    expect(summaryText(view.container, "summary-intent")).toContain("会员推荐");
    expect(summaryText(view.container, "summary-bp")).toContain("business-plan-v3.pdf");
    expect(summaryText(view.container, "summary-contact")).toContain("创始人 / 合伙人");
    expect(summaryText(view.container, "summary-contact")).toContain("138****8000");
  });

  it("摘要只出脱敏手机号，不出现完整手机号、短信验证码和图形验证码", () => {
    const form = filledForm();
    const view = renderSummary(form);
    const text = byTestId(view.container, "summary").textContent ?? "";
    expect(text).toContain("138****8000");
    expect(text).not.toContain(MOBILE);
    expect(text).not.toContain(SMS_CODE);
    expect(text).not.toContain(form.contact.captcha);
  });

  it("四项未填时统一显示「未填写」占位", () => {
    const view = renderSummary(EMPTY_FORM, "");
    expect(summaryText(view.container, "summary-credit-code")).toBe("统一社会信用代码：未填写");
    expect(summaryText(view.container, "summary-intro")).toBe("企业简介：未填写");
    expect(summaryText(view.container, "summary-referral")).toBe("推荐说明：未填写");
    expect(summaryText(view.container, "summary-wechat")).toBe("微信号：未填写");
    expect(SUMMARY_EMPTY_TEXT).toBe("未填写");
    expect(view.container.textContent?.match(/未填写/g)).toHaveLength(4);
    // 原有占位文案不受影响
    expect(summaryText(view.container, "summary-bp")).toBe("商业计划书：未上传（选填）");
  });

  it("部分填写：已填项照常展示，空串或纯空白的项回落为「未填写」", () => {
    const form = filledForm();
    const partial: JoinFormState = {
      ...form,
      company: { ...form.company, credit_code: "", intro: "   " },
      intent: { ...form.intent, referral_note: "" },
      contact: { ...form.contact, wechat: "wx_only" }
    };
    const view = renderSummary(partial);
    expect(summaryText(view.container, "summary-credit-code")).toBe("统一社会信用代码：未填写");
    expect(summaryText(view.container, "summary-intro")).toBe("企业简介：未填写");
    expect(summaryText(view.container, "summary-referral")).toBe("推荐说明：未填写");
    expect(summaryText(view.container, "summary-wechat")).toBe("微信号：wx_only");
  });
});
