/** 表单全量状态：逐步累加，最后一步整体提交。 */
export interface CompanyInfo {
  company_name: string;
  credit_code: string;
  industry: string;
  scale: string;
  founded_year: string;
  intro: string;
}

export type AttachmentRef = { file_name: string; size_kb: number };

export interface IntentInfo {
  intent_types: string[];
  seats: number | null;
  move_in_month: string;
  channel: string;
  referral_note: string;
}

export interface ContactInfo {
  contact_name: string;
  title: string;
  mobile: string;
  sms_code: string;
  wechat: string;
  captcha: string;
  agreed: boolean;
}

export interface JoinFormState {
  company: CompanyInfo;
  business_plan: AttachmentRef | null;
  intent: IntentInfo;
  contact: ContactInfo;
}

export type FieldErrors<F> = Partial<Record<keyof F, string>>;

export interface UtmParams {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

export interface JoinSubmitPayload {
  company: CompanyInfo;
  business_plan_file_name: string | null;
  intent: IntentInfo;
  /** captcha_token：图形验证码一次性令牌（绑定手机号、TTL 5 分钟），不进 sessionStorage。 */
  contact: { contact_name: string; title: string; mobile: string; sms_code: string; wechat: string; captcha_token?: string };
  utm: UtmParams;
  form_version: string;
}

export interface JoinCreatedResult {
  status: "created";
  application_no: string;
  advisor_contact_sla_hours: number;
  accepted_at: string;
}

export interface JoinDuplicateResult {
  status: "duplicate";
  application_no: string;
  advisor_contact_sla_hours: number;
  accepted_at: string;
}

export type JoinSubmitResult = JoinCreatedResult | JoinDuplicateResult;

export const EMPTY_FORM: JoinFormState = {
  company: { company_name: "", credit_code: "", industry: "", scale: "", founded_year: "", intro: "" },
  business_plan: null,
  intent: { intent_types: [], seats: null, move_in_month: "", channel: "", referral_note: "" },
  contact: { contact_name: "", title: "", mobile: "", sms_code: "", wechat: "", captcha: "", agreed: false }
};
