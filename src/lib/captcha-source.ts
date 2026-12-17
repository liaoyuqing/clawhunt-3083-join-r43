/** 图形验证码取值：生产构建里固定值分支被 Vite 静态替换掉，测试/截图环境才走固定值。
 *  开发（DEV）且设置了 VITE_CAPTCHA_FIXED 时用固定值，方便 E2E 与截图脚本；
 *  其余情况都随机生成，答案只存在于 canvas 像素里，不进 DOM、不进无障碍树。 */
import { generateCaptchaText } from "./validation";

export const FIXED_CAPTCHA_MIN_LENGTH = 4;

export function nextCaptchaCode(rand: () => number = Math.random): string {
  const fixed = import.meta.env?.DEV ? import.meta.env?.VITE_CAPTCHA_FIXED : undefined;
  if (typeof fixed === "string" && fixed.length >= FIXED_CAPTCHA_MIN_LENGTH) return fixed;
  return generateCaptchaText(4, rand);
}
