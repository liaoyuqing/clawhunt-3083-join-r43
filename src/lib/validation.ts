import type { ContactInfo, FieldErrors, IntentInfo, CompanyInfo, JoinFormState } from "../types";
import { CAPTCHA_CHARS, INDUSTRY_OPTIONS, SCALE_OPTIONS } from "../options";

export const INTRO_MAX = 500;
export const COMPANY_NAME_MAX = 60;
export const CONTACT_NAME_MAX = 30;
export const WECHAT_MAX = 40;
export const REFERRAL_NOTE_MAX = 200;
export const CHANNEL_MAX = 20;

/** 不可见控制字符（保留 \t \n \r）。 */
export const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export function hasControlChars(text: string): boolean {
  return CONTROL_CHARS_RE.test(text);
}

export const CONTROL_CHARS_MESSAGE = "含有不可见控制字符";
export const BP_MAX_BYTES = 10 * 1024 * 1024;
export const MOBILE_RE = /^1[3-9]\d{9}$/;

/** 按 Unicode 码点计数：一个汉字、一个字母、一个 emoji 都算 1 个字。 */
export function countChars(text: string): number {
  return Array.from(text).length;
}

export function isBlank(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

export function validateCompany(company: CompanyInfo): FieldErrors<CompanyInfo> {
  const errors: FieldErrors<CompanyInfo> = {};
  if (isBlank(company.company_name)) errors.company_name = "请填写企业名称";
  else if (countChars(company.company_name.trim()) > COMPANY_NAME_MAX) errors.company_name = `企业名称不超过 ${COMPANY_NAME_MAX} 个字`;
  else if (hasControlChars(company.company_name)) errors.company_name = `企业名称${CONTROL_CHARS_MESSAGE}`;
  if (!isBlank(company.credit_code) && !/^[0-9A-Za-z]{18}$/.test(company.credit_code.trim())) {
    errors.credit_code = "统一社会信用代码应为 18 位字母或数字";
  }
  if (!INDUSTRY_OPTIONS.some((o) => o.value === company.industry)) errors.industry = "请选择产业方向";
  if (!SCALE_OPTIONS.some((o) => o.value === company.scale)) errors.scale = "请选择企业规模";
  if (isBlank(company.founded_year)) {
    errors.founded_year = "请选择成立年份";
  } else {
    const year = Number(company.founded_year);
    const currentYear = new Date().getFullYear();
    if (!Number.isInteger(year) || year < 1900 || year > currentYear) errors.founded_year = "成立年份需在 1900 到今年之间";
  }
  if (isBlank(company.intro)) errors.intro = "请填写企业简介";
  else if (countChars(company.intro) > INTRO_MAX) errors.intro = `企业简介不超过 ${INTRO_MAX} 字（当前 ${countChars(company.intro)} 字）`;
  else if (hasControlChars(company.intro)) errors.intro = `企业简介${CONTROL_CHARS_MESSAGE}`;
  return errors;
}

export function validateIntent(intent: IntentInfo): FieldErrors<IntentInfo> {
  const errors: FieldErrors<IntentInfo> = {};
  if (!intent.intent_types || intent.intent_types.length === 0) errors.intent_types = "请至少选择一项意向类型";
  if (intent.seats === null || intent.seats === undefined) errors.seats = "请填写预计工位数";
  else if (!Number.isInteger(intent.seats) || intent.seats < 1 || intent.seats > 500) errors.seats = "工位数需为 1 到 500 的整数";
  if (isBlank(intent.move_in_month)) errors.move_in_month = "请选择预计入驻月份";
  if (isBlank(intent.channel)) errors.channel = "请选择了解渠道";
  if (countChars(intent.referral_note ?? "") > REFERRAL_NOTE_MAX) errors.referral_note = `引荐说明不超过 ${REFERRAL_NOTE_MAX} 字`;
  else if (hasControlChars(intent.referral_note ?? "")) errors.referral_note = `引荐说明${CONTROL_CHARS_MESSAGE}`;
  return errors;
}

export function generateCaptchaText(length = 4, rand: () => number = Math.random): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += CAPTCHA_CHARS[Math.floor(rand() * CAPTCHA_CHARS.length)] ?? "A";
  }
  return out;
}

export function validateContact(contact: ContactInfo, captchaCode: string): FieldErrors<ContactInfo> {
  const errors: FieldErrors<ContactInfo> = {};
  if (isBlank(contact.contact_name)) errors.contact_name = "请填写联系人姓名";
  else if (countChars(contact.contact_name.trim()) > CONTACT_NAME_MAX) errors.contact_name = `联系人姓名不超过 ${CONTACT_NAME_MAX} 个字`;
  else if (hasControlChars(contact.contact_name)) errors.contact_name = `联系人姓名${CONTROL_CHARS_MESSAGE}`;
  if (isBlank(contact.title)) errors.title = "请选择职务";
  if (isBlank(contact.mobile)) errors.mobile = "请填写手机号";
  else if (!MOBILE_RE.test(contact.mobile.trim())) errors.mobile = "请填写 11 位手机号";
  if (isBlank(contact.sms_code)) errors.sms_code = "请填写短信验证码";
  else if (!/^\d{6}$/.test(contact.sms_code.trim())) errors.sms_code = "短信验证码为 6 位数字";
  if (countChars(contact.wechat ?? "") > WECHAT_MAX) errors.wechat = `微信号不超过 ${WECHAT_MAX} 个字符`;
  else if (hasControlChars(contact.wechat ?? "")) errors.wechat = `微信号${CONTROL_CHARS_MESSAGE}`;
  if (isBlank(contact.captcha)) errors.captcha = "请填写图形验证码";
  else if (contact.captcha.trim().toUpperCase() !== captchaCode.toUpperCase()) errors.captcha = "图形验证码不正确";
  if (!contact.agreed) errors.agreed = "请阅读并勾选隐私政策与个人信息处理授权";
  return errors;
}

export function hasErrors(errors: object): boolean {
  return Object.values(errors).some(Boolean);
}

export function firstErrorOf(errors: object): string {
  return Object.values(errors).find((v) => typeof v === "string" && v) as string;
}

export function validateAll(state: JoinFormState, captchaCode: string): string[] {
  return [
    ...Object.values(validateCompany(state.company)),
    ...Object.values(validateIntent(state.intent)),
    ...Object.values(validateContact(state.contact, captchaCode))
  ].filter(Boolean) as string[];
}
