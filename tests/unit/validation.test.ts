import { describe, expect, it } from "vitest";
import { EMPTY_FORM } from "../../src/types";
import { CONTACT_NAME_MAX, REFERRAL_NOTE_MAX, WECHAT_MAX, countChars, generateCaptchaText, validateCompany, validateContact, validateIntent } from "../../src/lib/validation";
import { readUtm, buildPayload } from "../../src/lib/api";

const goodCompany = { ...EMPTY_FORM.company, company_name: "星途智造科技有限公司", industry: "advanced_manufacturing", scale: "medium", founded_year: "2018", intro: "工业视觉质检设备研发。" };

describe("企业信息校验", () => {
  it("必填项为空时逐字段给出提示", () => {
    const errors = validateCompany(EMPTY_FORM.company);
    expect(Object.keys(errors).sort()).toEqual(["company_name", "founded_year", "industry", "intro", "scale"]);
    expect(errors.company_name).toBe("请填写企业名称");
  });

  it("统一社会信用代码选填，填了则要求 18 位", () => {
    expect(validateCompany({ ...goodCompany, credit_code: "123" }).credit_code).toBeTruthy();
    expect(validateCompany({ ...goodCompany, credit_code: "91310000MA1FL7X23K" }).credit_code).toBeUndefined();
  });

  it("成立年份早于 1900 或晚于今年时报错", () => {
    expect(validateCompany({ ...goodCompany, founded_year: "1899" }).founded_year).toBeTruthy();
    expect(validateCompany({ ...goodCompany, founded_year: String(new Date().getFullYear() + 1) }).founded_year).toBeTruthy();
  });

  it("企业简介按 Unicode 码点计数", () => {
    expect(countChars("汉字")).toBe(2);
    expect(countChars("😀")).toBe(1);
  });

  it("企业简介恰好 500 字通过", () => {
    expect(countChars("字".repeat(500))).toBe(500);
    expect(validateCompany({ ...goodCompany, intro: "字".repeat(500) }).intro).toBeUndefined();
  });

  it("企业简介 501 字报错并带当前字数", () => {
    const errors = validateCompany({ ...goodCompany, intro: "字".repeat(501) });
    expect(errors.intro).toBe("企业简介不超过 500 字（当前 501 字）");
    expect(Object.keys(errors)).toContain("intro");
  });

  it("合法企业信息通过", () => {
    expect(validateCompany(goodCompany)).toEqual({});
  });
});

describe("需求意向校验", () => {
  const good = { intent_types: ["office_space"], seats: 12, move_in_month: "2026-03", channel: "referral", referral_note: "" };
  it("空表单报四项", () => {
    const errors = validateIntent(EMPTY_FORM.intent);
    expect(Object.keys(errors).sort()).toEqual(["channel", "intent_types", "move_in_month", "seats"]);
  });
  it("工位数超出 1..500 报错", () => {
    expect(validateIntent({ ...good, seats: 0 }).seats).toBeTruthy();
    expect(validateIntent({ ...good, seats: 501 }).seats).toBeTruthy();
    expect(validateIntent(good)).toEqual({});
  });
});

describe("联系人校验", () => {
  const good = { contact_name: "林知远", title: "founder", mobile: "13800138000", sms_code: "654321", wechat: "", captcha: "Q7KD", agreed: true };
  it("手机号规则", () => {
    expect(validateContact({ ...good, mobile: "12345" }, "Q7KD").mobile).toBe("请填写 11 位手机号");
    expect(validateContact({ ...good, mobile: "12800138000" }, "Q7KD").mobile).toBe("请填写 11 位手机号");
  });
  it("图形验证码不区分大小写", () => {
    expect(validateContact({ ...good, captcha: "q7kd" }, "Q7KD").captcha).toBeUndefined();
    expect(validateContact({ ...good, captcha: "AAAA" }, "Q7KD").captcha).toBe("图形验证码不正确");
  });
  it("未勾选授权报错", () => {
    expect(validateContact({ ...good, agreed: false }, "Q7KD").agreed).toBeTruthy();
  });
  it("全部合法通过", () => {
    expect(validateContact(good, "Q7KD")).toEqual({});
  });
});

describe("utm 与提交体", () => {
  it("readUtm 只取三个 utm 参数", () => {
    expect(readUtm("?utm_source=test&utm_medium=poster&utm_campaign=spring&x=1")).toEqual({ utm_source: "test", utm_medium: "poster", utm_campaign: "spring" });
    expect(readUtm("")).toEqual({});
  });
  it("utm 正常值原样保留（AC3 口径不被净化破坏）", () => {
    expect(readUtm("?utm_source=test&utm_medium=shot&utm_campaign=ac1")).toEqual({ utm_source: "test", utm_medium: "shot", utm_campaign: "ac1" });
    expect(readUtm("?utm_source=poster.v2_alpha-beta")).toEqual({ utm_source: "poster.v2_alpha-beta" });
  });
  it("utm 含换行等控制字符时被净化掉", () => {
    const utm = readUtm("?utm_source=a%0Ab%0Dc%00d");
    expect(utm.utm_source).toBe("abcd");
    expect(utm.utm_source).not.toMatch(/[\u0000-\u001f\u007f]/);
  });
  it("utm 含尖括号与脚本片段时被净化掉", () => {
    const utm = readUtm("?utm_medium=%3Cscript%3Ealert(1)%3C%2Fscript%3E");
    expect(utm.utm_medium).toBe("scriptalert1script");
    expect(utm.utm_medium).not.toMatch(/[<>/()\s]/);
  });
  it("utm 超过 64 字符被截断", () => {
    const long = "a".repeat(200);
    const utm = readUtm("?utm_campaign=" + long);
    expect(utm.utm_campaign).toHaveLength(64);
  });
  it("utm 净化后为空则该键不出现", () => {
    const utm = readUtm("?utm_source=%3C%3E%2F&utm_medium=shot");
    expect(utm).not.toHaveProperty("utm_source");
    expect(utm).toEqual({ utm_medium: "shot" });
    expect(buildPayload(EMPTY_FORM, utm).utm).toEqual({ utm_medium: "shot" });
  });
  it("buildPayload 把 utm 与业务字段一起装进请求体", () => {
    const payload = buildPayload(EMPTY_FORM, { utm_source: "test" });
    expect(payload.utm).toEqual({ utm_source: "test" });
    expect(payload.form_version).toBe("join-form/1.0.0");
    expect(payload.contact.sms_code).toBe("");
  });
  it("图形验证码取值可复现且不含易混字符", () => {
    const code = generateCaptchaText(4, () => 0.99);
    expect(code).toHaveLength(4);
    expect(code).not.toMatch(/[01IO]/);
  });
});
describe("自由文本长度上限", () => {
  const goodContact = { ...EMPTY_FORM.contact, contact_name: "林知远", title: "founder", mobile: "13800000000", sms_code: "123456", captcha: "ABCD", agreed: true };
  const goodIntent = { ...EMPTY_FORM.intent, intent_types: ["office_space"], seats: 18, move_in_month: "2026-12", channel: "referral" };
  const chars = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(0x4e00 + i)).join("");

  it("联系人姓名 30 字通过、31 字拦截", () => {
    expect(CONTACT_NAME_MAX).toBe(30);
    expect(countChars(chars(30))).toBe(30);
    expect(validateContact({ ...goodContact, contact_name: chars(30) }, "ABCD").contact_name).toBeUndefined();
    expect(validateContact({ ...goodContact, contact_name: chars(31) }, "ABCD").contact_name).toBe("联系人姓名不超过 30 个字");
  });

  it("微信号 40 字符通过、41 字符拦截", () => {
    expect(WECHAT_MAX).toBe(40);
    expect(validateContact({ ...goodContact, wechat: "w".repeat(40) }, "ABCD").wechat).toBeUndefined();
    expect(validateContact({ ...goodContact, wechat: "w".repeat(41) }, "ABCD").wechat).toBe("微信号不超过 40 个字符");
  });

  it("引荐说明 200 字通过、201 字拦截，且拦在提交前", () => {
    expect(REFERRAL_NOTE_MAX).toBe(200);
    expect(validateIntent({ ...goodIntent, referral_note: chars(200) }).referral_note).toBeUndefined();
    expect(validateIntent({ ...goodIntent, referral_note: chars(201) }).referral_note).toBe("引荐说明不超过 200 字");
  });
});
describe("不可见控制字符", () => {
  const baseCompany = { ...goodCompany };
  const baseContact = { ...EMPTY_FORM.contact, contact_name: "林知远", title: "founder", mobile: "13800000000", sms_code: "123456", captcha: "ABCD", agreed: true };

  it("企业名称含 NUL 时给出控制字符提示", () => {
    const errors = validateCompany({ ...baseCompany, company_name: "游隼\u0000数据" });
    expect(errors.company_name).toBe("企业名称含有不可见控制字符");
  });

  it("联系人姓名含 BEL 时给出控制字符提示", () => {
    const errors = validateContact({ ...baseContact, contact_name: "林\u0007知远" }, "ABCD");
    expect(errors.contact_name).toBe("联系人姓名含有不可见控制字符");
  });

  it("企业简介允许换行，NUL 仍被拦", () => {
    expect(validateCompany({ ...baseCompany, intro: "第一行\n第二行" }).intro).toBeUndefined();
    expect(validateCompany({ ...baseCompany, intro: "第一行\u0000" }).intro).toBe("企业简介含有不可见控制字符");
  });
});
