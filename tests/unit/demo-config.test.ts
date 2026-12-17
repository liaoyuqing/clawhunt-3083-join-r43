import { describe, expect, it } from "vitest";
import { DEMO_PAGE_INFO } from "../../src/App";
import { ADVISOR_SLA_TEXT } from "../../src/components/SuccessView";
import { DUPLICATE_MOBILE } from "../../src/lib/api";

describe("演示页面积木与成功页文案收敛", () => {
  it("DEMO_PAGE_INFO 的文案与 ADVISOR_SLA_TEXT 一致，手机号与 mock 预置手机号一致", () => {
    expect(DEMO_PAGE_INFO.contactNote).toBe(ADVISOR_SLA_TEXT);
    expect(DEMO_PAGE_INFO.duplicateMobile).toBe(DUPLICATE_MOBILE);
  });
});
