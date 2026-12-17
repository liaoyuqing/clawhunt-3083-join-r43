import { render } from "@testing-library/react";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SuccessView } from "../../src/components/SuccessView";
import { SummaryView } from "../../src/components/SummaryView";
import { EMPTY_FORM } from "../../src/types";

const PAYLOAD = `公司<img src=x onerror=alert(1)>另一半`;

/** 把 src 目录下的所有 .ts/.tsx 读成一个大字符串，做静态断言。 */
function readAllSources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) out.push(...readAllSources(full));
    else if (/\.(ts|tsx)$/.test(name)) out.push(readFileSync(full, "utf8"));
  }
  return out;
}

describe("用户数据只走 React 文本节点（XSS）", () => {
  it("公司名里的 <img> 不会变成元素，只以纯文本呈现", () => {
    const view = render(
      <SummaryView
        company={{ ...EMPTY_FORM.company, company_name: PAYLOAD }}
        attachment={null}
        intent={EMPTY_FORM.intent}
        contact={EMPTY_FORM.contact}
        maskedMobile=""
      />
    );
    expect(view.container.querySelector("img")).toBeNull();
    expect(view.container.querySelector("script")).toBeNull();
    expect(view.container.textContent).toContain(PAYLOAD);
  });

  it("成功页的申请编号即使带标签也按文本渲染", () => {
    const view = render(
      <SuccessView
        result={{ status: "created", application_no: "<script>alert(1)</script>", advisor_contact_sla_hours: 48, accepted_at: "2026-12-11T00:00:00.000Z" }}
      />
    );
    expect(view.container.querySelector("script")).toBeNull();
    expect(view.getByTestId("application-no").textContent).toBe("<script>alert(1)</script>");
  });

  it("src 全量源码里没有任何 innerHTML / dangerouslySetInnerHTML", () => {
    const files = readAllSources(resolve(__dirname, "../../src"));
    expect(files.length).toBeGreaterThan(10);
    const joined = files.join("\n");
    expect(/innerHTML/.test(joined)).toBe(false);
    expect(/dangerouslySetInnerHTML/.test(joined)).toBe(false);
    expect(/insertAdjacentHTML/.test(joined)).toBe(false);
  });
});
