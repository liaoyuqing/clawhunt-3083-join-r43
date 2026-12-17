import { fireEvent, waitFor } from "@testing-library/react";

function byTestId(container: ParentNode, testId: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  if (!el) throw new Error(`no element [data-testid=${testId}]`);
  return el;
}

/** 控件内的可编辑元素；data-testid 落在控件根节点时向里找 input/textarea。 */
export function inputInside(container: ParentNode, testId: string): HTMLInputElement | HTMLTextAreaElement {
  const host = byTestId(container, testId);
  const el = host.matches("input, textarea") ? host : host.querySelector("input.t-input__inner, textarea, input");
  if (!el) throw new Error(`no input inside [data-testid=${testId}]`);
  return el as HTMLInputElement;
}

export function setText(container: ParentNode, testId: string, value: string) {
  fireEvent.change(inputInside(container, testId), { target: { value } });
}

/** 在带标签的表单项里找到 input（用于 TDesign 未透传 testId 的控件）。 */
export function inputByLabel(container: ParentNode, labelText: string): HTMLInputElement {
  const labels = Array.from(container.querySelectorAll(".t-form__label"));
  const label = labels.find((l) => (l.textContent ?? "").trim().startsWith(labelText));
  if (!label) throw new Error(`no form label ${labelText}`);
  const item = label.closest(".t-form__item") as HTMLElement;
  const el = item.querySelector("input.t-input__inner, textarea");
  if (!el) throw new Error(`no input under label ${labelText}`);
  return el as HTMLInputElement;
}

export async function pickSelect(container: ParentNode, labelText: string, optionText: string) {
  fireEvent.click(inputByLabel(container, labelText));
  const option = await waitFor(() => {
    const nodes = Array.from(document.querySelectorAll(".t-select-option"));
    const found = nodes.find((el) => (el.textContent ?? "").trim() === optionText);
    if (!found) throw new Error(`option ${optionText} not found`);
    return found as HTMLElement;
  });
  fireEvent.click(option);
}

/** 勾选/单选：按可见文字点击 label。 */
export function clickLabel(container: ParentNode, text: string) {
  const nodes = Array.from(container.querySelectorAll(".t-checkbox__label, .t-radio__label"));
  const found = nodes.find((el) => (el.textContent ?? "").trim() === text);
  if (!found) throw new Error(`label ${text} not found`);
  fireEvent.click(found);
}

export function clickId(container: ParentNode, testId: string) {
  fireEvent.click(byTestId(container, testId));
}

/** 图形码答案不在 DOM 里（只画进 canvas 像素）：单测把候选码设为固定值 VITE_CAPTCHA_FIXED，
    （vitest 跑在 DEV 态，nextCaptchaCode 会返回它）；不带 react 插件的 canvas 测试文件用 TEST_CAPTCHA。 */
export const TEST_CAPTCHA = "AB12";

/** 测试里要填的图形码：等于 vite.config.ts 的 test.env.VITE_CAPTCHA_FIXED，页面渲染出来的码面也是它。 */
export function captchaAnswer(_container: ParentNode): string {
  return TEST_CAPTCHA;
}

export function summaryText(container: ParentNode, testId: string): string {
  return byTestId(container, testId).textContent ?? "";
}

/** 按标签文字找到输入框（TDesign 的 InputNumber 等控件未透传 testId）。 */
export function inputByLabelText(container: ParentNode, labelText: string): HTMLInputElement {
  const labels = Array.from(container.querySelectorAll(".t-form__label"));
  const label = labels.find((l) => (l.textContent ?? "").trim().startsWith(labelText));
  if (!label) throw new Error(`no form label ${labelText}`);
  const item = label.closest(".t-form__item") as HTMLElement;
  const el = item.querySelector("input.t-input__inner, input");
  if (!el) throw new Error(`no input under label ${labelText}`);
  return el as HTMLInputElement;
}

/** 按钮是否禁用：TDesign 用 disabled 属性或 is-disabled 类标记。 */
export function isDisabled(node: HTMLElement): boolean {
  return node.getAttribute("disabled") !== null || node.className.includes("is-disabled") || (node as HTMLButtonElement).disabled === true;
}

export { byTestId, waitFor };