/**
 * 前端 mock 的可覆盖配置。只放演示数据，不放任何真实密钥；
 * 通过 Vite 的环境变量（.env.local / 构建注入）读取，默认值即演示值。
 */
const DUPLICATE_APPLICATION_NO_DEFAULT = "JN-2026-004271";

const raw: unknown = import.meta.env?.VITE_DUPLICATE_APPLICATION_NO;

/** 演示环境里「后端已存在的那条申请」的编号：duplicate 分支沿用这条申请的编号，不另外生成。 */
export const duplicateApplicationNo: string =
  (typeof raw === "string" ? raw.trim() : "") || DUPLICATE_APPLICATION_NO_DEFAULT;

const DEMO_SEED_DEFAULT = "clawhunt-3083-demo";
const rawSeed: unknown = import.meta.env?.VITE_DEMO_SEED;

/** 演示数据种子：默认常量，可用 VITE_DEMO_SEED 覆盖；同一 seed 永远派生出同一串编号。 */
export const demoSeed: string = (typeof rawSeed === "string" ? rawSeed.trim() : "") || DEMO_SEED_DEFAULT;

/** FNV-1a 32 位散列：纯函数，浏览器、Node、两次运行结果完全一致。 */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** 由 seed + 序号派生 6 位数字：同一 (seed, 序号) 永远得到同一个数字，不读时钟也不读随机数。 */
export function deriveDigits(seed: string, key: string, mod: number): string {
  return String(hashSeed(seed + "#" + key) % mod);
}

/** 申请编号的 6 位数字段：100000..999999。 */
export function deriveApplicationDigits(seed: string, seq: number): number {
  return (hashSeed(seed + "#application:" + seq) % 900000) + 100000;
}
