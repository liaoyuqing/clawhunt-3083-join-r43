import type { JoinFormState, JoinSubmitPayload, JoinSubmitResult, UtmParams } from "../types";
import { CAPTCHA_CHARS } from "../options";
import { demoSeed, deriveApplicationDigits, deriveDigits, duplicateApplicationNo } from "./mock-config";

export const FORM_VERSION = "join-form/1.0.0";
export const SMS_COOLDOWN_SECONDS = 60;
/** 兼容旧引用：编号来自 src/lib/mock-config.ts（可用 VITE_DUPLICATE_APPLICATION_NO 覆盖）。 */
export const DUPLICATE_APPLICATION_NO = duplicateApplicationNo;
/** 演示环境里被 mock 视为「后端已存在申请」的手机号（虚构号码）。 */
export const DUPLICATE_MOBILE = "13900001111";

/**
 * 后端对接点。mock 与真实接口必须保持同一份契约：
 *   POST /api/v1/join/applications            提交入会申请，200 created / 200 duplicate
 *   POST /api/v1/join/sms-code                发送短信验证码 { mobile, captcha_ticket }
 *   POST /api/v1/join/captcha                 换取图形验证码令牌 { mobile } -> { captcha_token, expires_at }（一次性、TTL 5 分钟、绑定手机号）
 *   POST /api/v1/join/business-plan           上传商业计划书（multipart），返回 file_name/size_kb
 * 环境变量 VITE_JOIN_API_BASE 为空时走 mock；接真接口时把 realApi 换成 fetch 实现即可，页面层无需改动。
 */
export const API_BASE: string = typeof import.meta.env?.VITE_JOIN_API_BASE === "string" ? import.meta.env.VITE_JOIN_API_BASE : "";

/** 图形验证码令牌契约：一次性、TTL 5 分钟、绑定手机号；只放内存。 */
export const CAPTCHA_TTL_SECONDS = 5 * 60;

export type CaptchaFailureCode = "CAPTCHA_REQUIRED" | "CAPTCHA_EXPIRED" | "CAPTCHA_CODE_MISMATCH";

export class CaptchaError extends Error {
  readonly code: CaptchaFailureCode;
  readonly captchaToken?: string;
  constructor(code: CaptchaFailureCode, message: string, captchaToken?: string) {
    super(message);
    this.name = "CaptchaError";
    this.code = code;
    this.captchaToken = captchaToken;
  }
}

export interface CaptchaToken {
  captcha_token: string;
  expires_at: number;
}

export interface JoinApi {
  /** 提交前的令牌准入校验：不通过就抛 CaptchaError，调用方不应再发出提交请求。 */
  guardSubmit(payload: JoinSubmitPayload): void;
  sendSms(mobile: string): Promise<{ sent: boolean; cooldown_seconds: number }>;
  /** 换一张图形验证码：返回一次性令牌（绑定手机号、TTL 5 分钟），页面只放内存。 */
  fetchCaptcha(mobile: string): Promise<CaptchaToken>;
  /** 提交前先校验 captcha_token：缺失 / 过期 / 已用 / 手机号不符都直接抛 CaptchaError，不产生提交请求。 */
  submit(payload: JoinSubmitPayload): Promise<JoinSubmitResult>;
  uploadBusinessPlan(file: File, onProgress: (percent: number) => void): Promise<void>;
}

/** utm 只认这三个键，且只接受白名单字符、上限 64 字符：来源统计用，不承载业务语义。 */
export const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;
export const UTM_MAX = 64;
const UTM_SAFE = /[^A-Za-z0-9._-]/g;

export function readUtm(search: string): UtmParams {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const out: UtmParams = {};
  for (const key of UTM_KEYS) {
    const raw = params.get(key);
    if (!raw) continue;
    const clean = raw.replace(UTM_SAFE, "").slice(0, UTM_MAX);
    if (clean) out[key] = clean;
  }
  return out;
}

export function buildPayload(state: JoinFormState, utm: UtmParams, captchaToken?: string): JoinSubmitPayload {
  return {
    company: { ...state.company, company_name: state.company.company_name.trim() },
    business_plan_file_name: state.business_plan?.file_name ?? null,
    intent: { ...state.intent, intent_types: [...state.intent.intent_types] },
    contact: {
      contact_name: state.contact.contact_name.trim(),
      title: state.contact.title,
      mobile: state.contact.mobile.trim(),
      sms_code: state.contact.sms_code.trim(),
      wechat: state.contact.wechat.trim(),
      captcha_token: captchaToken
    },
    utm,
    form_version: FORM_VERSION
  };
}

export function maskMobile(mobile: string): string {
  if (mobile.length !== 11) return mobile;
  return `${mobile.slice(0, 3)}****${mobile.slice(7)}`;
}

export interface MockApiOptions {
  /** 返回 duplicate 的手机号（模拟「后端已有申请」规则）。 */
  duplicateMobiles?: string[];
  /** 预置既有申请的编号，duplicate 分支原样返回（默认 DUPLICATE_APPLICATION_NO）。 */
  duplicateApplicationNo?: string;
  uploadTickMs?: number;
}

/** mock 接口：行为与契约一致，测试与演示都用它；所有数据均为虚构。 */
export function createMockApi(options: MockApiOptions = {}): JoinApi {
  const duplicateMobiles = new Set(options.duplicateMobiles ?? []);
  const tickMs = options.uploadTickMs ?? 120;
  const issued: string[] = [];
  /** 预置既有申请的编号：同一手机号再次提交时沿用第一次的编号。 */
  const duplicateNo = options.duplicateApplicationNo ?? DUPLICATE_APPLICATION_NO;
  const submittedMobiles = new Map<string, string>(Array.from(duplicateMobiles, (mobile) => [mobile, duplicateNo]));
  let ticketSeq = 0;
  /** 申请编号序号：只在真正 created 时自增，编号由种子派生。 */
  let applicationSeq = 0;
  /** 令牌签发序号：同一手机号取「最新一张」，移动端未消费的旧令牌自动作废（换一张即失效上一张）。 */
  const latestTicket = new Map<string, number>();
  /** 已签发令牌：token -> { mobile, expires_at, used_at }。真实实现里这张表在服务端。 */
  const tokens = new Map<string, { mobile: string; expires_at: number; seq: number }>();
  /** 已消费令牌（一次性）：消费即从 tokens 表移除并记入此表，第二次使用按过期处理。 */
  const spent = new Set<string>();
  /** verify=true 时才消费令牌（mock 的 submit 用）；页面侧准入校验只看不消耗，保证同一令牌能被服务端消费一次。 */
  const checkCaptcha = (token: string | undefined, mobile: string, verify = false) => {
    if (!token) throw new CaptchaError("CAPTCHA_REQUIRED", "请先获取图形验证码");
    const record = tokens.get(token);
    // 不存在 / 已消费 / 已过期：页面侧与服务端都按失效处理，一个提交请求都不发
    if (!record || spent.has(token) || record.expires_at <= Date.now()) {
      throw new CaptchaError("CAPTCHA_EXPIRED", "图形验证码已失效，请换一张重试", token);
    }
    if (!verify) return;
    if (record.mobile !== mobile) {
      throw new CaptchaError("CAPTCHA_REQUIRED", "手机号与图形验证码不匹配，请重新获取", token);
    }
    spent.add(token);
    tokens.delete(token);
  };
  /**
   * 提交前的令牌准入校验（真实部署里由服务端自己做）：缺失 / 不存在 / 过期 / 已用 / 手机号不符
   * 都会抛 CaptchaError，页面据此不发提交请求。mock 的 submit 也会再调一次，防止绕过。
   */
  function guardSubmit(payload: JoinSubmitPayload): void {
    checkCaptcha(payload.contact.captcha_token, payload.contact.mobile, false);
  }

  return {
    async sendSms(mobile) {
      if (!/^1[3-9]\d{9}$/.test(mobile)) throw new Error("手机号格式不正确");
      issued.push(mobile);
      return { sent: true, cooldown_seconds: SMS_COOLDOWN_SECONDS };
    },
    async fetchCaptcha(mobile) {
      ticketSeq += 1;
      const seq = ticketSeq;
      const token = `cap-${seq}-${deriveDigits(demoSeed, "captcha:" + seq, 1000000)}`;
      const expires_at = Date.now() + CAPTCHA_TTL_SECONDS * 1000;
      latestTicket.set(mobile, seq);
      tokens.set(token, { mobile, expires_at, seq });
      // 「换一张」后上一张即作废：同一手机号只有最新一张可用
      for (const [key, value] of tokens) {
        if (value.mobile === mobile && value.seq < seq) tokens.delete(key);
      }
      return { captcha_token: token, expires_at };
    },

    guardSubmit,
    async submit(payload) {
      // 先验令牌再看业务：校验失败时一个提交请求都不发出去（这里才真正消费令牌）
      checkCaptcha(payload.contact.captcha_token, payload.contact.mobile, true);
      await new Promise((resolve) => setTimeout(resolve, 30));
      const now = new Date().toISOString();
      const existing = submittedMobiles.get(payload.contact.mobile);
      if (existing) {
        return { status: "duplicate", application_no: existing, advisor_contact_sla_hours: 48, accepted_at: now };
      }
      applicationSeq += 1;
      // 编号 = 种子 + 序号派生：同一份演示重复跑得到同一个编号，两次日志逐字节可比
      const applicationNo = `JN-${new Date().getFullYear()}-${deriveApplicationDigits(demoSeed, applicationSeq)}`;
      submittedMobiles.set(payload.contact.mobile, applicationNo);
      return { status: "created", application_no: applicationNo, advisor_contact_sla_hours: 48, accepted_at: now };
    },
    async uploadBusinessPlan(file, onProgress) {
      const steps = [10, 35, 62, 88, 100];
      for (const pct of steps) {
        await new Promise((resolve) => setTimeout(resolve, tickMs));
        if (file.size === 0) throw new Error("文件为空");
        onProgress(pct);
      }
    }
  };
}

export function captchaCharcode(index: number): string {
  return CAPTCHA_CHARS[index % CAPTCHA_CHARS.length];
}
