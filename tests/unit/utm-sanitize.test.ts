import { describe, expect, it } from "vitest";
import { buildPayload, readUtm, UTM_MAX } from "../../src/lib/api";
import { EMPTY_FORM } from "../../src/types";
import type { UtmParams } from "../../src/types";

const HOSTILE =
  "?utm_source=" +
  encodeURIComponent("<img src=x onerror=alert(1)>") +
  "&utm_medium=shot&utm_campaign=" +
  encodeURIComponent("a\"b'c&d=e(f)");

/** 断言一个 utm 值只剩白名单字符 [A-Za-z0-9._-]、长度不超过 64、且不含任一危险字符。 */
function assertClean(value: string) {
  expect(value.length).toBeLessThanOrEqual(UTM_MAX);
  expect(/^[A-Za-z0-9._-]*$/.test(value)).toBe(true);
  for (const ch of ["<", ">", "\"", "'", "&", "=", "(", ")"]) {
    expect(value.includes(ch)).toBe(false);
  }
}

/** 请求体里的 utm 对象同样要过一遍：值逐个断言，键名固定。 */
function assertPayloadClean(utm: UtmParams) {
  for (const value of Object.values(utm)) {
    if (typeof value === "string") assertClean(value);
  }
}

describe("utm 白名单净化", () => {
  it("恶意 utm_source 被剥成安全字符，不含 < > \" ' & = ( )", () => {
    const utm = readUtm(HOSTILE);
    act_assert(utm);
  });

  it("超长 utm 参数被截到 64 字符", () => {
    const utm = readUtm("?utm_source=" + "a".repeat(200));
    expect(utm.utm_source).toBe("a".repeat(UTM_MAX));
    assertClean(utm.utm_source ?? "");
  });

  it("净化后为空的参数被丢弃，不进入请求体", () => {
    const utm = readUtm("?utm_source=" + encodeURIComponent("<>") + "&utm_medium=" + encodeURIComponent("&="));
    expect(utm.utm_source).toBeUndefined();
    expect(utm.utm_medium).toBeUndefined();
    expect(JSON.stringify(utm)).toBe("{}");
  });

  it("提交请求体里的 utm 同样不含危险字符", () => {
    const payload = buildPayload(EMPTY_FORM, readUtm(HOSTILE));
    assertPayloadClean(payload.utm);
  });

  it("页面把 readUtm 的净化结果原样放进请求体（净化只在读取时做一次）", () => {
    const utm = readUtm(HOSTILE);
    expect(buildPayload(EMPTY_FORM, utm).utm).toBe(utm);
  });


});

function act_assert(utm: UtmParams) {
  expect(utm.utm_medium).toBe("shot");
  assertPayloadClean(utm);
  expect(utm.utm_source).toBe("imgsrcxonerroralert1");
  expect(utm.utm_campaign).toBe("abcdef");
}
