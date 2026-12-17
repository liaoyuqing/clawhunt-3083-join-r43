import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CaptchaBox } from "../../src/components/CaptchaBox";

/** 用假的 2d 上下文记录绘制调用：jsdom 没有 canvas 实现，真画不出来的部分在这里断言「画了什么」。 */
function stubContext() {
  const calls: { fillText: unknown[][]; stroke: number; fillRect: number; clearRect: number } = { fillText: [], stroke: 0, fillRect: 0, clearRect: 0 };
  const ctx = {
    clearRect: () => { calls.clearRect += 1; },
    fillRect: () => { calls.fillRect += 1; },
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    stroke: () => { calls.stroke += 1; },
    save: () => undefined,
    restore: () => undefined,
    translate: () => undefined,
    rotate: () => undefined,
    fillText: (text: string, x: number, y: number) => { calls.fillText.push([text, x, y]); },
    fillStyle: "",
    strokeStyle: "",
    font: "",
    textAlign: "",
    textBaseline: ""
  };
  const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  return { calls, spy };
}

describe("图形验证码 canvas 真绘制", () => {
  it("按字符逐个 fillText，4 道干扰线，先清屏再铺底色", () => {
    const { calls } = stubContext();
    const view = render(<CaptchaBox code="AB12" onRefresh={() => undefined} />);
    expect(calls.clearRect).toBe(1);
    expect(calls.fillRect).toBe(1);
    expect(calls.stroke).toBe(4);
    expect(calls.fillText.map((c) => c[0])).toEqual(["A", "B", "1", "2"]);
    for (const [, x, y] of calls.fillText) {
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
    }
    // 画布是真实 DOM 元素，但答案不进 DOM：没有 data-code，aria-label 也不带码
    const canvas = view.getByTestId("captcha-canvas") as HTMLCanvasElement;
    expect(canvas.tagName).toBe("CANVAS");
    expect(canvas.hasAttribute("data-code")).toBe(false);
    expect(view.getByTestId("captcha-box").getAttribute("aria-label")).not.toContain("AB12");
    expect(canvas.width).toBe(112);
    expect(canvas.height).toBe(40);
    vi.restoreAllMocks();
  });

  it("换一个 code 重绘：fillText 参数随之改变，且每次重绘都不累积", () => {
    const { calls } = stubContext();
    const view = render(<CaptchaBox code="AB12" onRefresh={() => undefined} />);
    const first = calls.fillText.map((c) => c[0]);
    calls.fillText.length = 0;
    view.rerender(<CaptchaBox code="XQ90" onRefresh={() => undefined} />);
    const second = calls.fillText.map((c) => c[0]);
    expect(first).toEqual(["A", "B", "1", "2"]);
    expect(second).toEqual(["X", "Q", "9", "0"]);
    expect(view.getByTestId("captcha-canvas").hasAttribute("data-code")).toBe(false);
    expect(view.getByTestId("captcha-box").getAttribute("aria-label")).toBe("换一张图形验证码");
    vi.restoreAllMocks();
  });

  it("点一下画布会回调 onRefresh（换一张）", () => {
    stubContext();
    const onRefresh = vi.fn();
    const view = render(<CaptchaBox code="AB12" onRefresh={onRefresh} />);
    view.getByTestId("captcha-box").click();
    expect(onRefresh).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });
});
