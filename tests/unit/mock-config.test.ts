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

  it("演示种子未配置时用默认常量，配置后按裁剪后的值生效", async () => {
    vi.stubEnv("VITE_DEMO_SEED", undefined);
    vi.resetModules();
    const fallback = await import("../../src/lib/mock-config");
    expect(fallback.demoSeed).toBe("clawhunt-3083-demo");

    vi.stubEnv("VITE_DEMO_SEED", "  ci-seed-2 ");
    vi.resetModules();
    const custom = await import("../../src/lib/mock-config");
    expect(custom.demoSeed).toBe("ci-seed-2");
  });

  it("派生是纯函数：同种子同序号恒定，换种子换结果，且在 100000..999999 区间", async () => {
    const mod = await import("../../src/lib/mock-config");
    const first = mod.deriveApplicationDigits("clawhunt-3083-demo", 1);
    expect(mod.deriveApplicationDigits("clawhunt-3083-demo", 1)).toBe(first);
    expect(mod.deriveApplicationDigits("clawhunt-3083-demo", 2)).not.toBe(first);
    expect(mod.deriveApplicationDigits("another-seed", 1)).not.toBe(first);
    for (let seq = 1; seq <= 50; seq += 1) {
      const digits = mod.deriveApplicationDigits("clawhunt-3083-demo", seq);
      expect(Number.isInteger(digits)).toBe(true);
      expect(digits).toBeGreaterThanOrEqual(100000);
      expect(digits).toBeLessThanOrEqual(999999);
    }
  });

  it("不读时钟也不读随机数：替身 Math.random 与 Date.now 后派生值不变", async () => {
    const mod = await import("../../src/lib/mock-config");
    const before = mod.deriveApplicationDigits(mod.demoSeed, 7);
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.999);
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(123);
    try {
      expect(mod.deriveApplicationDigits(mod.demoSeed, 7)).toBe(before);
    } finally {
      randomSpy.mockRestore();
      nowSpy.mockRestore();
    }
  });
});
