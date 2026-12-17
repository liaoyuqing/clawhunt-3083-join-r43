import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});

/* jsdom 没有实现 scrollTo，页面切成功页时会调用，这里补一个空实现。 */
if (!window.scrollTo) {
  Object.defineProperty(window, "scrollTo", { value: () => undefined, writable: true });
}

/* TDesign 用 matchMedia 判断响应式断点，jsdom 默认没有。 */
if (!window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false
    })
  });
}
/* jsdom 没有 canvas 实现：图形验证码组件在 jsdom 里拿不到 2D 上下文，这里给出无副作用的空实现，
   避免 jsdom 打印 "Not implemented: HTMLCanvasElement.prototype.getContext" 并返回 null（null 会让
   CaptchaBox 的 ctx 判空分支抛错，页面组件整块卸载）。captcha-canvas.test.tsx 再自行 spy 记录调用。 */
/* jsdom 的 getContext 存在但只打印 "Not implemented" 并返回 null，故无条件覆盖成空实现。 */
{
  const noop = () => undefined;
  const stubContext = {
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    stroke: noop,
    fillText: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textBaseline: "middle",
  };
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    writable: true,
    value: () => stubContext,
  });
}

/* TDesign 1.19 的 Select / InputNumber 把 data-testid 透传到内层 input（带 -input 后缀），
   具体封装见 tests/helpers/dom.tsx。 */