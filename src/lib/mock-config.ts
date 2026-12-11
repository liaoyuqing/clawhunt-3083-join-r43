/**
 * 前端 mock 的可覆盖配置。只放演示数据，不放任何真实密钥；
 * 通过 Vite 的环境变量（.env.local / 构建注入）读取，默认值即演示值。
 */
const DUPLICATE_APPLICATION_NO_DEFAULT = "JN-2026-004271";

const raw: unknown = import.meta.env?.VITE_DUPLICATE_APPLICATION_NO;

/** 演示环境里「后端已存在的那条申请」的编号：duplicate 分支沿用这条申请的编号，不另外生成。 */
export const duplicateApplicationNo: string =
  (typeof raw === "string" ? raw.trim() : "") || DUPLICATE_APPLICATION_NO_DEFAULT;
