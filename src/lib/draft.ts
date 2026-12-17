import type { JoinFormState } from "../types";
import { CHANNEL_OPTIONS, INDUSTRY_OPTIONS, INTENT_OPTIONS, SCALE_OPTIONS, TITLE_OPTIONS } from "../options";
import { CONTROL_CHARS_RE, COMPANY_NAME_MAX, CONTACT_NAME_MAX, INTRO_MAX, REFERRAL_NOTE_MAX, WECHAT_MAX } from "./validation";

export const DRAFT_STORAGE_KEY = "join.form.draft.v1";

/**
 * 暂存白名单：按「字段路径」显式列出的可暂存字段。
 * 采用白名单（而不是黑名单剥离）是因为手机号、短信验证码、图形验证码与商业计划书附件
 * 即使将来新增同名字段也不会被误存。
 */
export const STORAGE_WHITELIST = [
  "company.company_name",
  "company.credit_code",
  "company.industry",
  "company.scale",
  "company.founded_year",
  "company.intro",
  "intent.intent_types",
  "intent.seats",
  "intent.move_in_month",
  "intent.channel",
  "intent.referral_note",
  "contact.contact_name",
  "contact.title",
  "contact.wechat"
] as const;

/** 明确禁止落盘的字段（手机号 / 短信验证码 / 图形验证码 / 附件 / 授权勾选）。 */
export const STORAGE_DENYLIST = ["contact.mobile", "contact.sms_code", "contact.captcha", "contact.agreed", "business_plan"] as const;

/** 原型链上的危险键：任何路径拼接都不允许经过这里，避免原型污染。 */
export const BLOCKED_KEYS = ["__proto__", "constructor", "prototype"] as const;

function isBlockedKey(key: string): boolean {
  return (BLOCKED_KEYS as readonly string[]).includes(key);
}

function getPath(source: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (isBlockedKey(key) || !acc || typeof acc !== "object") return undefined;
    return Object.prototype.hasOwnProperty.call(acc, key) ? (acc as Record<string, unknown>)[key] : undefined;
  }, source);
}

function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split(".");
  if (keys.some(isBlockedKey)) return;
  let cursor: Record<string, unknown> = target;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const key = keys[i];
    if (typeof cursor[key] !== "object" || cursor[key] === null) {
      Object.defineProperty(cursor, key, { value: {}, writable: true, enumerable: true, configurable: true });
    }
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[keys[keys.length - 1]] = value;
}

/** 从全量表单里抽出可暂存的部分（只包含白名单字段）。 */
export function pickStorable(state: JoinFormState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const source = state as unknown as Record<string, unknown>;
  for (const path of STORAGE_WHITELIST) {
    const value = getPath(source, path);
    if (value === undefined) continue;
    setPath(out, path, value);
  }
  return out;
}

/** 恢复草稿时的单字段校验：类型不对、越界或不在枚举内的一律丢弃，回落空值。 */
export function sanitizeDraftValue(path: string, value: unknown): unknown {
  const text = (max: number): unknown =>
    typeof value === "string" && Array.from(value).length <= max && !CONTROL_CHARS_RE.test(value) ? value : undefined;
  const isOption = (options: { value: string }[]): boolean => typeof value === "string" && options.some((o) => o.value === value);
  switch (path) {
    case "company.company_name":
      return text(COMPANY_NAME_MAX);
    case "company.credit_code":
      return typeof value === "string" && new RegExp("^[0-9A-Za-z]{18}$").test(value) ? value : undefined;
    case "company.industry":
      return isOption(INDUSTRY_OPTIONS) ? value : undefined;
    case "company.scale":
      return isOption(SCALE_OPTIONS) ? value : undefined;
    case "company.founded_year": {
      if (typeof value !== "string" || !new RegExp("^[0-9]{4}$").test(value)) return undefined;
      const year = Number(value);
      return year >= 1900 && year <= new Date().getFullYear() ? value : undefined;
    }
    case "company.intro":
      return text(INTRO_MAX);
    case "intent.intent_types": {
      if (!Array.isArray(value) || value.length === 0) return undefined;
      return value.every((v) => INTENT_OPTIONS.some((o) => o.value === v)) ? (value as string[]) : undefined;
    }
    case "intent.seats":
      return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 500 ? value : undefined;
    case "intent.move_in_month":
      return typeof value === "string" && new RegExp("^[0-9]{4}-[0-9]{2}$").test(value) ? value : undefined;
    case "intent.channel":
      return isOption(CHANNEL_OPTIONS) ? value : undefined;
    case "intent.referral_note":
      return text(REFERRAL_NOTE_MAX);
    case "contact.contact_name":
      return typeof value === "string" && value.trim() !== "" ? text(CONTACT_NAME_MAX) : undefined;
    case "contact.title":
      return isOption(TITLE_OPTIONS) ? value : undefined;
    case "contact.wechat":
      return text(WECHAT_MAX);
    default:
      return undefined;
  }
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function saveDraft(state: JoinFormState, storage?: StorageLike | null): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ version: 1, saved_at: new Date().toISOString(), data: pickStorable(state) }));
  } catch {
    /* 存储配额或隐私模式失败时静默降级，不影响填写 */
  }
}

/** 读取暂存并合并到空白表单；手机号、验证码、图形码、附件、授权勾选一律回落为空值。 */
export function loadDraft(empty: JoinFormState, storage?: StorageLike | null): JoinFormState {
  const target = resolveStorage(storage);
  if (!target) return empty;
  let raw: string | null = null;
  try {
    raw = target.getItem(DRAFT_STORAGE_KEY);
  } catch {
    return empty;
  }
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as { data?: Record<string, unknown> };
    const data = parsed?.data ?? {};
    const merged: Record<string, unknown> = JSON.parse(JSON.stringify(empty));
    for (const path of STORAGE_WHITELIST) {
      if (!(STORAGE_WHITELIST as readonly string[]).includes(path)) continue;
      const clean = sanitizeDraftValue(path, getPath(data, path));
      if (clean !== undefined) setPath(merged, path, clean);
    }
    return merged as unknown as JoinFormState;
  } catch {
    return empty;
  }
}

export function clearDraft(storage?: StorageLike | null): void {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}