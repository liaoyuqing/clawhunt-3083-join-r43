import { useRef } from "react";
import { Button, Form, Input, Select, Textarea } from "tdesign-react";
import type { AttachmentRef, CompanyInfo, FieldErrors } from "../types";
import { INDUSTRY_OPTIONS, SCALE_OPTIONS } from "../options";
import { INTRO_MAX, countChars } from "../lib/validation";
import { FieldLabel } from "./FieldLabel";

const { FormItem } = Form;

export interface StepCompanyProps {
  value: CompanyInfo;
  errors: FieldErrors<CompanyInfo>;
  onChange: (patch: Partial<CompanyInfo>) => void;
  attachment: AttachmentRef | null;
  uploadPercent: number;
  uploading: boolean;
  fileError: string;
  onPickFile: (file: File) => void;
  onRemoveFile: () => void;
}

const YEARS = Array.from({ length: new Date().getFullYear() - 1899 }, (_, i) => {
  const y = String(new Date().getFullYear() - i);
  return { value: y, label: y };
});

export function StepCompany(props: StepCompanyProps) {
  const { value, errors, onChange } = props;
  const fileRef = useRef<HTMLInputElement | null>(null);
  const introLen = countChars(value.intro);
  const introOver = introLen > INTRO_MAX;

  return (
    <section className="step-block" data-step="1" aria-label="第 1 步 企业信息">
      <Form layout="vertical" labelWidth={120}>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,application/pdf"
          hidden
          data-testid="bp-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) props.onPickFile(file);
            e.target.value = "";
          }}
        />
        <FormItem label={<FieldLabel text="企业名称" required />} status={errors.company_name ? "error" : undefined} help={errors.company_name}>
          <Input
            data-testid="field-company_name"
            value={value.company_name}
            placeholder="请填写营业执照上的企业全称"
            status={errors.company_name ? "error" : undefined}
            onChange={(v: string | number) => onChange({ company_name: String(v ?? "") })}
          />
        </FormItem>
        <FormItem label="统一社会信用代码" help={errors.credit_code ?? "选填，18 位字母或数字"} status={errors.credit_code ? "error" : undefined}>
          <Input
            data-testid="field-credit_code"
            value={value.credit_code}
            placeholder="选填"
            status={errors.credit_code ? "error" : undefined}
            onChange={(v: string | number) => onChange({ credit_code: String(v ?? "").toUpperCase() })}
          />
        </FormItem>
        <FormItem label={<FieldLabel text="产业方向" required />} status={errors.industry ? "error" : undefined} help={errors.industry}>
          <Select
            data-testid="field-industry"
            value={value.industry || undefined}
            placeholder="请选择"
            status={errors.industry ? "error" : undefined}
            options={INDUSTRY_OPTIONS}
            onChange={(v) => onChange({ industry: String(v ?? "") })}
          />
        </FormItem>
        <FormItem label={<FieldLabel text="企业规模" required />} status={errors.scale ? "error" : undefined} help={errors.scale}>
          <Select
            data-testid="field-scale"
            value={value.scale || undefined}
            placeholder="请选择"
            status={errors.scale ? "error" : undefined}
            options={SCALE_OPTIONS}
            onChange={(v) => onChange({ scale: String(v ?? "") })}
          />
        </FormItem>
        <FormItem label={<FieldLabel text="成立年份" required />} status={errors.founded_year ? "error" : undefined} help={errors.founded_year}>
          <Select
            data-testid="field-founded_year"
            value={value.founded_year || undefined}
            placeholder="请选择"
            options={YEARS}
            status={errors.founded_year ? "error" : undefined}
            onChange={(v) => onChange({ founded_year: String(v ?? "") })}
          />
        </FormItem>
        <FormItem
          label={<FieldLabel text="企业简介" required />}
          status={errors.intro ? "error" : undefined}
          help={
            <span>
              {errors.intro ? <span data-testid="error-intro">{errors.intro}</span> : <span className="hint-line">介绍主营业务与核心能力，便于招商顾问匹配资源</span>}
              <span data-testid="intro-counter" className={introOver ? "char-counter over" : "char-counter"}>
                {`${introLen} / ${INTRO_MAX}`}
              </span>
            </span>
          }
        >
          <Textarea
            data-testid="field-intro"
            value={value.intro}
            autosize={{ minRows: 4, maxRows: 8 }}
            status={errors.intro ? "error" : undefined}
            placeholder="不超过 500 字"
            onChange={(v) => onChange({ intro: String(v ?? "") })}
          />
        </FormItem>
        <FormItem label="商业计划书" help={props.fileError || "支持 PDF，单个不超过 10 MB，可随时删除重传"} status={props.fileError ? "error" : undefined}>
          {!props.attachment ? (
            <Button variant="outline" data-testid="bp-pick" onClick={() => fileRef.current?.click()}>
              {props.uploading ? "上传中…" : "选择 PDF 文件"}
            </Button>
          ) : (
            <div className="bp-card" data-testid="bp-attachment">
              <div className="bp-head">
                <span className="bp-name" data-testid="bp-name">{props.attachment.file_name}</span>
                <span className="bp-size">{`${props.attachment.size_kb} KB`}</span>
                <Button theme="danger" variant="text" size="small" data-testid="bp-remove" onClick={props.onRemoveFile}>
                  删除
                </Button>
              </div>
              <div className="bp-progress" data-testid="bp-progress" data-percent={props.uploadPercent}>
                <div className="bp-progress-bar" style={{ width: `${props.uploadPercent}%` }} />
              </div>
              <span className="bp-status" data-testid="bp-status">
                {props.uploading || props.uploadPercent < 100 ? `上传中 ${props.uploadPercent}%` : "上传完成，可继续填写下一步"}
              </span>
            </div>
          )}
        </FormItem>
      </Form>
    </section>
  );
}