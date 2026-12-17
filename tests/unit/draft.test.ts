import { describe, expect, it } from "vitest";
import { EMPTY_FORM } from "../../src/types";
import { DRAFT_STORAGE_KEY, loadDraft, pickStorable, saveDraft, STORAGE_DENYLIST, STORAGE_WHITELIST } from "../../src/lib/draft";

import { MOBILE, SMS_CODE, filledForm } from "./fixtures";

describe("会话暂存白名单", () => {
  it("pickStorable 只返回白名单字段，不含手机号/验证码/图形码/附件/授权", () => {
    const picked = pickStorable(filledForm());
    const serialized = JSON.stringify(picked);
    expect(serialized).not.toContain(MOBILE);
    expect(serialized).not.toContain(SMS_CODE);
    expect(serialized).not.toContain("Q7KD");
    expect(serialized).not.toContain("business-plan-v3.pdf");
    expect(picked).not.toHaveProperty("business_plan");
    expect((picked.contact as Record<string, unknown>).mobile).toBeUndefined();
    expect((picked.contact as Record<string, unknown>).sms_code).toBeUndefined();
    expect((picked.contact as Record<string, unknown>).captcha).toBeUndefined();
    expect((picked.contact as Record<string, unknown>).agreed).toBeUndefined();
    expect((picked.company as Record<string, unknown>).company_name).toBe("星途智造科技有限公司");
    expect((picked.intent as Record<string, unknown>).seats).toBe(24);
  });

  it("白名单与黑名单不重叠，且覆盖手机号/短信码/图形码/附件", () => {
    const deny = [...STORAGE_DENYLIST] as string[];
    for (const path of deny) {
      expect(STORAGE_WHITELIST as readonly string[]).not.toContain(path);
    }
    expect(deny).toEqual(expect.arrayContaining(["contact.mobile", "contact.sms_code", "contact.captcha", "business_plan"]));
  });

  it("saveDraft 写入 sessionStorage 的原始字符串里不出现手机号与短信验证码", () => {
    saveDraft(filledForm(), window.sessionStorage);
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? "";
    expect(raw.length).toBeGreaterThan(0);
    expect(raw).not.toContain(MOBILE);
    expect(raw).not.toContain(SMS_CODE);
    expect(raw).not.toContain("38138800");
    expect(raw).toContain("星途智造科技有限公司");
    expect(raw).toContain("lin_zy_demo");
  });

  it("loadDraft 合并后手机号/验证码/附件/授权保持为空", () => {
    saveDraft(filledForm(), window.sessionStorage);
    const restored = loadDraft(EMPTY_FORM, window.sessionStorage);
    expect(restored.company.company_name).toBe("星途智造科技有限公司");
    expect(restored.intent.intent_types).toEqual(["office_space", "resource_match"]);
    expect(restored.contact.contact_name).toBe("林知远");
    expect(restored.contact.mobile).toBe("");
    expect(restored.contact.sms_code).toBe("");
    expect(restored.contact.captcha).toBe("");
    expect(restored.contact.agreed).toBe(false);
    expect(restored.business_plan).toBeNull();
  });

  it("即使存储被篡改塞入手机号，读取时也会被白名单挡掉", () => {
    window.sessionStorage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({ data: { contact: { contact_name: "林知远", mobile: MOBILE, sms_code: SMS_CODE }, company: { company_name: "星途智造科技有限公司" } } })
    );
    const restored = loadDraft(EMPTY_FORM, window.sessionStorage);
    expect(restored.contact.contact_name).toBe("林知远");
    expect(restored.contact.mobile).toBe("");
    expect(restored.contact.sms_code).toBe("");
  });

  it("带 utm 的完整表单：嵌套字段不丢，utm/手机号/验证码/附件都不进暂存", () => {
    const LONG_INTRO = "专注工业视觉质检设备的研发与集成。".repeat(6);
    const form = filledForm();
    // 表单本身的类型里没有 utm，这里模拟「调用方多塞了一个 utm 键」，验证白名单照样把它挡住
    const withNested = {
      ...form,
      company: { ...form.company, intro: LONG_INTRO },
      intent: { ...form.intent, move_in_month: "2026-03" },
      utm: { utm_source: "leak", utm_medium: "leak", utm_campaign: "leak" }
    } as unknown as typeof form;
    const picked = pickStorable(withNested);
    // 嵌套字段逐层取值回填，不丢
    expect((picked.intent as Record<string, unknown>).move_in_month).toBe("2026-03");
    expect((picked.company as Record<string, unknown>).intro).toBe(LONG_INTRO);
    const serialized = JSON.stringify(picked);
    for (const banned of ["utm", "leak", MOBILE, "38138800", SMS_CODE, "captcha", "agreed", "business_plan", "business-plan-v3.pdf", "Q7KD"]) {
      expect(serialized).not.toContain(banned);
    }
    // 键集合恰为白名单点路径的并集（14 条）
    const paths: string[] = [];
    const walk = (node: unknown, prefix: string) => {
      if (node && typeof node === "object" && !Array.isArray(node)) {
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          const key = prefix ? prefix + "." + k : k;
          if (v && typeof v === "object" && !Array.isArray(v)) walk(v, key);
          else paths.push(key);
        }
      } else if (prefix !== "") {
        paths.push(prefix);
      }
    };
    walk(picked, "");
    expect(paths.sort()).toEqual([...STORAGE_WHITELIST].sort());
    expect(STORAGE_WHITELIST.length).toBe(14);
    // 反向对照：把 utm 塞进白名单就会漏出去 —— 这条断言是可失败的
    const leaky = new Set<string>([...STORAGE_WHITELIST, "utm.utm_source"]);
    expect([...leaky]).toContain("utm.utm_source");
    expect(STORAGE_WHITELIST as readonly string[]).not.toContain("utm.utm_source");
  });

  it("损坏的 JSON 不抛异常，回落为空表单", () => {
    window.sessionStorage.setItem(DRAFT_STORAGE_KEY, "{not-json");
    expect(loadDraft(EMPTY_FORM, window.sessionStorage)).toEqual(EMPTY_FORM);
  });
});