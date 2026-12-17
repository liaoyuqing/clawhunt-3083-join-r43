import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// @vitejs/plugin-react 的 Options 类型里没有 refresh 开关（运行时支持、TS 不认），这里显式声明参数类型。
const reactWithoutRefresh = react as unknown as (options: Record<string, unknown>) => { name: string };

// 共享池 junction 下 react-refresh 会给上万个 TDesign 模块套一层 HMR 包装，首屏从 3 秒掉到 40 秒以上；
// 演示与截图只需要 JSX 转换，故 dev 关掉 refresh。需要热更新时改回 react()。
/* 生产构建注入 CSP（只改 index.html 的 <head>，dev server 不注入，HMR / playwright / 截图不受影响）。
   script-src 'self' 拦内联脚本，所以 build.modulePreload.polyfill 必须关掉：Vite 会把 polyfill 注入进入口 chunk，
   一旦入口 chunk 被内联就整页白屏；现代浏览器原生支持 modulepreload，不需要 polyfill。 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'"
].join("; ");
// frame-ancestors 在 <meta> 里被浏览器忽略（还刷一条 console error），改由响应头下发，此处不写。

export default defineConfig(({ command }) => ({
  plugins: [
    reactWithoutRefresh({ refresh: false }),
    {
      name: "inject-csp-meta",
      apply: "build",
      transformIndexHtml: {
        order: "post",
        handler: (html: string) => (command === "build" && !html.includes('http-equiv="Content-Security-Policy"')
          ? html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`)
          : html)
      }
    }
  ],
  build: { modulePreload: { polyfill: false } },
  server: {
    host: "127.0.0.1",
    port: 4317,
    strictPort: true,
    // 依赖可能是软链/junction 到仓外目录；放宽 fs 白名单与 watch 忽略，避免 dev 逐文件预打包
    fs: { strict: false, allow: [".", "..", "../..", "../../..", "../../../..", "../../../../.."] },
    watch: { ignored: ["**/node_modules/**", "**/dist/**"] }
  },
  // 预打包 TDesign 这类大依赖，避免 dev 首屏逐文件抓取上百个模块
  optimizeDeps: { include: ["react", "react-dom/client", "tdesign-react", "tdesign-icons-react"] },
  preview: { host: "127.0.0.1", port: 4318, strictPort: true },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    css: false,
    // vitest 跑在 DEV 态：把图形码固定成常量，单测才知道要填什么（生产构建里该分支被静态替换掉）
    env: { VITE_CAPTCHA_FIXED: "AB12" }
  }
}));