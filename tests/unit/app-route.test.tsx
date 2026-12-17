import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App, resolveRoute } from "../../src/App";

function setLocation(path: string, search = "") {
  window.history.replaceState({}, "", path + search);
}

afterEach(() => {
  window.history.replaceState({}, "", "/");
  window.sessionStorage.clear();
});

describe("入口路由", () => {
  it("resolveRoute 把任意路径归一到 /join 并保留 query", () => {
    expect(resolveRoute("/other?x=1")).toBe("/join?x=1");
    expect(resolveRoute("/join?a=1")).toBe("/join?a=1");
    expect(resolveRoute("/join?utm_source=test&utm_medium=shot")).toBe("/join?utm_source=test&utm_medium=shot");
    expect(resolveRoute("/other?utm_source=test")).toBe("/join?utm_source=test");
    expect(resolveRoute("/")).toBe("/join");
    expect(resolveRoute("/join")).toBe("/join");
  });

  it("/join?utm_source=test 渲染三步表单，utm 参数保留在路由里", async () => {
    setLocation("/join", "?utm_source=test");
    const view = render(<App />);
    const route = view.getByTestId("app-route");
    expect(route.getAttribute("data-route")).toBe("/join?utm_source=test");
    expect(window.location.pathname).toBe("/join");
    expect(window.location.search).toBe("?utm_source=test");
    expect(view.getByTestId("join-steps-mobile") || view.container.querySelector("[data-testid=\"field-industry\"]")).toBeTruthy();
  });

  it("其它路径渲染后被 replaceState 到 /join，表单仍可见", async () => {
    setLocation("/other", "?x=1");
    const view = render(<App />);
    await Promise.resolve();
    expect(window.location.pathname).toBe("/join");
    expect(window.location.search).toBe("?x=1");
    expect(view.getByTestId("app-route").getAttribute("data-route")).toBe("/join?x=1");
    expect(view.container.querySelector("[data-testid=\"field-company_name\"]")).toBeTruthy();
  });

  it("根路径也归一到 /join", async () => {
    setLocation("/");
    const view = render(<App />);
    await Promise.resolve();
    expect(window.location.pathname).toBe("/join");
    expect(view.getByTestId("app-route")).toBeTruthy();
  });
});
