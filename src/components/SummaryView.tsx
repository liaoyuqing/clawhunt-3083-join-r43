import type { AttachmentRef, ContactInfo, IntentInfo, CompanyInfo } from "../types";
import { CHANNEL_OPTIONS, INDUSTRY_OPTIONS, INTENT_OPTIONS, SCALE_OPTIONS, TITLE_OPTIONS, labelOf, labelsOf } from "../options";

export interface SummaryViewProps {
  company: CompanyInfo;
  attachment: AttachmentRef | null;
  intent: IntentInfo;
  contact: ContactInfo;
  maskedMobile: string;
}

export function SummaryView({ company, attachment, intent, contact, maskedMobile }: SummaryViewProps) {
  return (
    <section className="summary-card" data-testid="summary" aria-label="信息确认摘要">
      <h4>企业信息</h4>
      <p data-testid="summary-company">{`${company.company_name} · ${labelOf(INDUSTRY_OPTIONS, company.industry)} · ${labelOf(SCALE_OPTIONS, company.scale)} · ${company.founded_year} 年成立`}</p>
      <p data-testid="summary-bp">
        {attachment ? `商业计划书：${attachment.file_name}` : "商业计划书：未上传（选填）"}
      </p>
      <h4>需求意向</h4>
      <p data-testid="summary-intent">{`${labelsOf(INTENT_OPTIONS, intent.intent_types)} · 预计 ${intent.seats ?? 0} 个工位 · ${intent.move_in_month} 入驻 · 渠道：${labelOf(CHANNEL_OPTIONS, intent.channel)}`}</p>
      <h4>联系人</h4>
      <p data-testid="summary-contact">{`${contact.contact_name}（${labelOf(TITLE_OPTIONS, contact.title)}）· ${maskedMobile}`}</p>
    </section>
  );
}