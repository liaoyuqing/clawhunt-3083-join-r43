import { describe, expect, it } from "vitest";
import { DRAFT_STORAGE_KEY, loadDraft } from "../../src/lib/draft";
import { EMPTY_FORM } from "../../src/types";

function storageWith(data: Record<string, unknown>) {
  const store = new Map<string, string>();
  store.set(DRAFT_STORAGE_KEY, JSON.stringify({ version: 1, saved_at: "2026-12-11T00:00:00.000Z", data }));
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
}

const empty = () => JSON.parse(JSON.stringify(EMPTY_FORM));

describe("草稿恢复的字段级校验", () => {
  it("脏草稿：枚举外的产业/规模、越界工位数、非法年份都被丢弃", () => {
    const merged = loadDraft(empty(), storageWith({
      company: { company_name: "游隼数据", industry: "hacked", scale: "xxx", founded_year: "1800", credit_code: "<script>" },
      intent: { intent_types: ["hacked"], seats: 99999, move_in_month: "abc", channel: "hacked" },
      contact: { contact_name: "", title: "hacked", wechat: "x".repeat(41) },
    }));
    expect(merged.company.company_name).toBe("游隼数据");
    expect(merged.company.industry).toBe("");
    expect(merged.company.scale).toBe("");
    expect(merged.company.founded_year).toBe("");
    expect(merged.company.credit_code).toBe("");
    expect(merged.intent.intent_types).toEqual([]);
    expect(merged.intent.seats).toBeNull();
    expect(merged.intent.move_in_month).toBe("");
    expect(merged.intent.channel).toBe("");
    expect(merged.contact.title).toBe("");
    expect(merged.contact.wechat).toBe("");
  });

  it("合法草稿原样恢复", () => {
    const merged = loadDraft(empty(), storageWith({
      company: { company_name: "游隼数据", industry: "digital_economy", scale: "medium", founded_year: "2016", intro: "简介" },
      intent: { intent_types: ["office_space"], seats: 18, move_in_month: "2026-12", channel: "referral" },
      contact: { contact_name: "林知远", title: "founder", wechat: "lin_zhiyuan" },
    }));
    expect(merged.company.company_name).toBe("游隼数据");
    expect(merged.company.industry).toBe("digital_economy");
    expect(merged.company.scale).toBe("medium");
    expect(merged.company.founded_year).toBe("2016");
    expect(merged.intent.intent_types).toEqual(["office_space"]);
    expect(merged.intent.seats).toBe(18);
    expect(merged.intent.move_in_month).toBe("2026-12");
    expect(merged.contact.contact_name).toBe("林知远");
    expect(merged.contact.wechat).toBe("lin_zhiyuan");
  });

  it("company_name 是对象或数字时丢弃，不污染表单", () => {
    const asObject = loadDraft(empty(), storageWith({ company: { company_name: { a: 1 } } }));
    expect(asObject.company.company_name).toBe("");
    const asNumber = loadDraft(empty(), storageWith({ company: { company_name: 12345 } }));
    expect(asNumber.company.company_name).toBe("");
    const tooLong = loadDraft(empty(), storageWith({ company: { company_name: "企".repeat(61) } }));
    expect(tooLong.company.company_name).toBe("");
  });
});
describe("原型污染与不可见字符", () => {
  it("草稿里的 __proto__ 不会污染 Object.prototype，正常字段照常恢复", () => {
    const dirty = JSON.parse('{"data":{"__proto__":{"polluted":"yes"},"company":{"__proto__":{"polluted":"yes"},"company_name":"正常公司"}}}');
    const storage = storageWith(dirty.data);
    const merged = loadDraft(empty(), storage);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as unknown as Record<string, unknown>).polluted).toBeUndefined();
    expect(merged.company.company_name).toBe("正常公司");
    expect(JSON.stringify(merged)).not.toContain("polluted");
  });

  it("company_name 含 NUL 控制字符时丢弃", () => {
    const merged = loadDraft(empty(), storageWith({ company: { company_name: "A\u0000B" } }));
    expect(merged.company.company_name).toBe("");
  });

  it("简介保留换行，但丢弃 NUL", () => {
    const kept = loadDraft(empty(), storageWith({ company: { intro: "第一行\n第二行" } }));
    expect(kept.company.intro).toBe("第一行\n第二行");
    const dropped = loadDraft(empty(), storageWith({ company: { intro: "A\u0000B" } }));
    expect(dropped.company.intro).toBe("");
  });
});
