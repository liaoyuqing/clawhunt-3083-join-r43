import type { JoinFormState } from "../../src/types";

export const MOBILE = "13800138000";
export const SMS_CODE = "654321";
export const COMPANY = "游隼数据科技有限公司";

export function filledForm(): JoinFormState {
  return {
    company: {
      company_name: "星途智造科技有限公司",
      credit_code: "91310000MA1FL7X23K",
      industry: "advanced_manufacturing",
      scale: "medium",
      founded_year: "2018",
      intro: "专注工业视觉质检设备的研发与集成。"
    },
    business_plan: { file_name: "business-plan-v3.pdf", size_kb: 88 },
    intent: { intent_types: ["office_space", "resource_match"], seats: 24, move_in_month: "2026-03", channel: "referral", referral_note: "由会员企业海岚科技推荐" },
    contact: { contact_name: "林知远", title: "founder", mobile: MOBILE, sms_code: SMS_CODE, wechat: "lin_zy_demo", captcha: "Q7KD", agreed: true }
  };
}

export function currentMonthLabel(): string {
  const d = new Date();
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`;
}
