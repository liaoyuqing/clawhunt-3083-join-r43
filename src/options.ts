/** 业务字典：与后端枚举保持一致，接口联调时由 /api/v1/join/options 下发覆盖。 */
export interface Option { value: string; label: string }

export const INDUSTRY_OPTIONS: Option[] = [
  { value: "advanced_manufacturing", label: "先进制造" },
  { value: "digital_economy", label: "数字经济" },
  { value: "biomedicine", label: "生物医药" },
  { value: "culture_creative", label: "文化创意" },
  { value: "modern_service", label: "现代服务" },
  { value: "other", label: "其他" }
];

export const SCALE_OPTIONS: Option[] = [
  { value: "micro", label: "10 人以下" },
  { value: "small", label: "10-49 人" },
  { value: "medium", label: "50-199 人" },
  { value: "large", label: "200 人以上" }
];

export const INTENT_OPTIONS: Option[] = [
  { value: "office_space", label: "办公工位" },
  { value: "meeting_room", label: "会议与路演空间" },
  { value: "resource_match", label: "产业资源对接" },
  { value: "capital_match", label: "投融资对接" },
  { value: "policy_service", label: "政策申报辅导" },
  { value: "brand_event", label: "品牌活动承办" }
];

export const CHANNEL_OPTIONS: Option[] = [
  { value: "referral", label: "会员推荐" },
  { value: "official_site", label: "官网" },
  { value: "wechat_mp", label: "微信公众号" },
  { value: "event", label: "线下活动" },
  { value: "search", label: "搜索引擎" },
  { value: "gov_service", label: "园区 / 政务窗口" }
];

export const TITLE_OPTIONS: Option[] = [
  { value: "founder", label: "创始人 / 合伙人" },
  { value: "executive", label: "高管" },
  { value: "admin", label: "行政 / 综合管理" },
  { value: "bd", label: "商务 / 市场" },
  { value: "other", label: "其他" }
];

export const CAPTCHA_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function labelOf(options: Option[], value: string): string {
  return options.find((o) => o.value === value)?.label ?? value;
}

export function labelsOf(options: Option[], values: string[]): string {
  return values.map((v) => labelOf(options, v)).join("、");
}

export function monthOptions(now: Date, count = 12): Option[] {
  const out: Option[] = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    out.push({ value, label: `${d.getFullYear()} 年 ${d.getMonth() + 1} 月` });
  }
  return out;
}
