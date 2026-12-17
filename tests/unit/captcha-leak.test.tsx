import { fireEvent, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CaptchaBox } from "../../src/components/CaptchaBox";
import { JoinPage } from "../../src/JoinPage";
import { createMockApi, type JoinApi } from "../../src/lib/api";
import { nextCaptchaCode } from "../../src/lib/captcha-source";
import { byTestId, clickLabel, inputByLabelText, pickSelect, setText } from "../helpers/dom";
import { COMPANY, currentMonthLabel } from "./fixtures";

/* jsdom 没有 2D 上下文，这里给无副作用实现（与 tests/setup.ts 同口径） */
const noop = () => undefined;
const stub = { clearRect: noop, fillRect: noop, strokeRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, fillText: noop, save: noop, restore: noop, translate: noop, rotate: noop, fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textBaseline: "middle" };

describe("图形码答案不进 DOM（可失败证据）", () => {
  it("CaptchaBox code=AB12：innerHTML 不含答案、无 data-code、aria-label 不含答案", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(stub as unknown as CanvasRenderingContext2D);
    const view = render(<CaptchaBox code="AB12" onRefresh={() => undefined} />);
    const { container } = view;
    expect(container.innerHTML).not.toContain("AB12");
    expect(container.querySelector("[data-code]")).toBeNull();
    expect(byTestId(container, "captcha-canvas").hasAttribute("data-code")).toBe(false);
    expect(byTestId(container, "captcha-box").getAttribute("aria-label")).toBe("换一张图形验证码");
    /* 反证：外层节点的 title 文案本身能被打出来，说明上面的字符串断言不是空转 */
    expect(byTestId(container, "captcha-box").getAttribute("title")).toBe("看不清？点击换一张");
    vi.restoreAllMocks();
  });

  it("JoinPage 走到第 3 步：页面 HTML 里没有当前图形码答案", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(stub as unknown as CanvasRenderingContext2D);
    const api = createMockApi({ uploadTickMs: 0 });
    api.uploadBusinessPlan = async (_file, onProgress) => { onProgress(100); };
    const { container: el } = render(<JoinPage api={api as JoinApi} />);
    setText(el, "field-company_name", COMPANY);
    setText(el, "field-intro", "面向制造业的数据治理与工业软件服务商。");
    await pickSelect(el, "产业方向", "数字经济");
    await pickSelect(el, "企业规模", "50-199 人");
    await pickSelect(el, "成立年份", String(new Date().getFullYear() - 10));
    fireEvent.click(byTestId(el, "btn-next"));
    await waitFor(() => expect(byTestId(el, "field-referral_note")).toBeInTheDocument());
    clickLabel(el, "办公工位");
    fireEvent.change(inputByLabelText(el, "预计工位数"), { target: { value: "18" } });
    await pickSelect(el, "预计入驻月份", currentMonthLabel());
    clickLabel(el, "会员推荐");
    fireEvent.click(byTestId(el, "btn-next"));
    await waitFor(() => expect(byTestId(el, "field-mobile")).toBeInTheDocument());
    await waitFor(() => expect(byTestId(el, "captcha-token-state")).toHaveAttribute("data-token-ready", "1"));

    const answer = nextCaptchaCode(); // 测试环境（DEV + VITE_CAPTCHA_FIXED=AB12）下的码面
    expect(answer.length).toBeGreaterThanOrEqual(4);
    expect(document.body.innerHTML).not.toContain(answer);
    expect(el.querySelector("[data-code]")).toBeNull();
    expect(document.body.innerHTML).not.toContain("data-code");
    /* 答案真的只在像素里：同一次渲染的画布内容无法从 DOM 文本反推 */
    expect(byTestId(el, "captcha-canvas").textContent ?? "").toBe("");
    vi.restoreAllMocks();
  });
});