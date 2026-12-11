import { afterEach, describe, expect, it, vi } from "vitest";

describe("mock 配置", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("未配置时用默认编号", async () => {
    vi.stubEnv("VITE_DUPLICATE_APPLICATION_NO", undefined);
    vi.resetModules();
    const mod = await import("../../src/lib/mock-config");
    expect(mod.duplicateApplicationNo).toBe("JN-2026-004271");
  });

  it("环境变量可覆盖（含首尾空格裁剪）", async () => {
    vi.stubEnv("VITE_DUPLICATE_APPLICATION_NO", "  JN-2026-777001 ");
    vi.resetModules();
    const mod = await import("../../src/lib/mock-config");
    expect(mod.duplicateApplicationNo).toBe("JN-2026-777001");
  });

  it("空串回退默认编号", async () => {
    vi.stubEnv("VITE_DUPLICATE_APPLICATION_NO", "");
    vi.resetModules();
    const mod = await import("../../src/lib/mock-config");
    expect(mod.duplicateApplicationNo).toBe("JN-2026-004271");
  });

  it("api.ts 的预置编号与配置一致", async () => {
    vi.stubEnv("VITE_DUPLICATE_APPLICATION_NO", undefined);
    vi.resetModules();
    const api = await import("../../src/lib/api");
    const cfg = await import("../../src/lib/mock-config");
    expect(api.DUPLICATE_APPLICATION_NO).toBe(cfg.duplicateApplicationNo);
  });
});
