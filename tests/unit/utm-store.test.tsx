import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { JoinPage } from "../../src/JoinPage";
import { createMockApi } from "../../src/lib/api";
import { DRAFT_STORAGE_KEY } from "../../src/lib/draft";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe("暂存与 utm 的存储边界", () => {
  it("带恶意 utm 进页面，会话暂存里不出现 utm 原值", () => {
    const search =
      "?utm_source=" +
      encodeURIComponent("<img src=x onerror=alert(1)>") +
      "&utm_medium=shot&utm_campaign=" +
      encodeURIComponent("a" + String.fromCharCode(34) + "b" + String.fromCharCode(39) + "c&d=e(f)");
    render(<JoinPage api={createMockApi()} search={search} />);
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? "";
    expect(raw.includes("img src")).toBe(false);
    expect(raw.includes("onerror")).toBe(false);
    expect(raw).not.toContain("utm_source");
  });

  it("页面提交的 utm 与 readUtm 的净化结果一致", async () => {
    const { readUtm } = await import("../../src/lib/api");
    const search = "?utm_source=" + encodeURIComponent("<b>x</b>") + "&utm_medium=shot";
    const utm = readUtm(search);
    expect(utm.utm_source).toBe("bxb");
    expect(utm.utm_medium).toBe("shot");
    const json = JSON.stringify(utm);
    expect(json).not.toContain("<");
    expect(json).not.toContain(">");
    expect(json).toBe('{"utm_source":"bxb","utm_medium":"shot"}');
  });
});
