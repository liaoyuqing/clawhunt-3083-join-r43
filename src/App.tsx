import { useEffect, useMemo, useState } from "react";
import { JoinPage } from "./JoinPage";
import { createMockApi, DUPLICATE_MOBILE } from "./lib/api";

/** 申请页的固定入口路径；其它路径一律 replaceState 到这里，query 原样保留（utm 不丢）。 */
export const JOIN_PATH = "/join";

/** 纯函数：把任意 path+search 归一到入口路径，方便单测与离线 demo 直接断言。 */
export function resolveRoute(input: string): string {
  const q = input.indexOf("?");
  const path = q === -1 ? input : input.slice(0, q);
  const search = q === -1 ? "" : input.slice(q);
  return (path === JOIN_PATH ? path : JOIN_PATH) + search;
}

/**
 * 演示用页面信息：成功页展示的申请编号与「已收到」文案都在这里，改文案不用翻组件。
 * 生产环境由后端返回的应用编号覆盖，这里只做演示与单测断言用。
 */
const DEMO_PAGE_INFO = {
  /** 预置「已存在申请」的手机号，用于现场验证 duplicate 分支。 */
  duplicateMobile: DUPLICATE_MOBILE,
  /** 入会申请提交成功后的咨询服务说明（与 src/components/SuccessView.tsx 的 ADVISOR_SLA_TEXT 同值）。 */
  contactNote: "招商顾问将在 2 个工作日内联系您"
} as const;

/** 页面信息出口：组件按字段读取，避免在 JSX 里散落演示常量。 */
export { DEMO_PAGE_INFO };

function currentLocation(): string {
  if (typeof window === "undefined") return JOIN_PATH;
  return window.location.pathname + window.location.search;
}

export function App() {
  // 演示环境用 mock：预置手机号按 DEMO_PAGE_INFO 登记，便于现场验证 duplicate 分支。
  const api = useMemo(() => createMockApi({ duplicateMobiles: [DEMO_PAGE_INFO.duplicateMobile] }), []);
  const raw = currentLocation();
  const [route, setRoute] = useState(() => resolveRoute(raw));

  /* 非 /join 路径：地址栏改成 /join（保留 query），页面再按新路径渲染，避免刷新后停在 404。 */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const target = resolveRoute(window.location.pathname + window.location.search);
    if (target !== window.location.pathname + window.location.search) {
      window.history.replaceState(window.history.state, "", target);
    }
    setRoute(target);
  }, [raw]);

  const search = route.slice(route.indexOf("?") === -1 ? route.length : route.indexOf("?"));
  return (
    <div data-testid="app-route" data-route={route}>
      <JoinPage api={api} search={search} />
    </div>
  );
}
