import { CheckCircleFilledIcon } from "tdesign-icons-react";
import type { JoinSubmitResult } from "../types";

export const ADVISOR_SLA_TEXT = "招商顾问将在 2 个工作日内联系您";

export interface SuccessViewProps {
  result: JoinSubmitResult;
}

/** 成功页与 duplicate 共用同一套「已收到」提示，只切换标题措辞。 */
export function SuccessView({ result }: SuccessViewProps) {
  const isDuplicate = result.status === "duplicate";
  return (
    <div className="success-wrap">
      <div className="success-card" data-testid="success-card" data-result-status={result.status}>
        <span className="success-icon"><CheckCircleFilledIcon size="56px" /></span>
        <h2 className="success-title" data-testid="success-title">
          {isDuplicate ? "您的入会申请已收到，无需重复提交" : "入会申请已提交成功"}
        </h2>
        <p className="success-sub" data-testid="success-sla">{ADVISOR_SLA_TEXT}</p>
        <div className="success-no-wrap">
          <span className="success-no-label">申请编号</span>
          <div className="success-no" data-testid="application-no">{result.application_no}</div>
        </div>
        <div className="success-meta">
          <p>{isDuplicate ? "系统检测到该企业近期已有申请，沿用原申请的编号与处理进度。" : "我们已记录您的申请，招商顾问会按申请顺序致电核实。"}</p>
          <p data-testid="success-accepted-at">{`受理时间：${new Date(result.accepted_at).toLocaleString("zh-CN", { hour12: false })}`}</p>
        </div>
        <p className="hint-line" style={{ marginTop: 18 }}>请保持手机畅通；如需补充材料，可在通话中告知招商顾问。</p>
      </div>
    </div>
  );
}
