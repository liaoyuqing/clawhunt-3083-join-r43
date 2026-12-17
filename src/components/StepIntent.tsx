import { Checkbox, Form, InputNumber, Radio, Select, Textarea } from "tdesign-react";
import type { FieldErrors, IntentInfo } from "../types";
import { CHANNEL_OPTIONS, INTENT_OPTIONS, monthOptions } from "../options";
import { FieldLabel } from "./FieldLabel";

const { FormItem } = Form;

export interface StepIntentProps {
  value: IntentInfo;
  errors: FieldErrors<IntentInfo>;
  onChange: (patch: Partial<IntentInfo>) => void;
}

export function StepIntent({ value, errors, onChange }: StepIntentProps) {
  const months = monthOptions(new Date());
  return (
    <section className="step-block" data-step="2" aria-label="第 2 步 需求意向">
      <Form layout="vertical" labelWidth={120}>
        <FormItem label={<FieldLabel text="意向类型" required />} status={errors.intent_types ? "error" : undefined} help={errors.intent_types ?? "可多选"}>
          <Checkbox.Group
            data-testid="field-intent_types"
            value={value.intent_types}
            options={INTENT_OPTIONS}
            onChange={(v) => onChange({ intent_types: (v as string[]) ?? [] })}
          />
        </FormItem>
        <FormItem label={<FieldLabel text="预计工位数" required />} status={errors.seats ? "error" : undefined} help={errors.seats ?? "1 到 500 之间"}>
          <InputNumber
            data-testid="field-seats"
            value={value.seats ?? undefined}
            min={0}
            max={999}
            theme="normal"
            placeholder="如 12"
            status={errors.seats ? "error" : undefined}
            onChange={(v) => {
              const n = typeof v === "number" ? v : v === undefined || v === null ? null : Number(v);
              onChange({ seats: n === null || Number.isNaN(n) ? null : n });
            }}
          />
        </FormItem>
        <FormItem label={<FieldLabel text="预计入驻月份" required />} status={errors.move_in_month ? "error" : undefined} help={errors.move_in_month}>
          <Select
            data-testid="field-move_in_month"
            value={value.move_in_month || undefined}
            placeholder="请选择"
            options={months}
            status={errors.move_in_month ? "error" : undefined}
            onChange={(v) => onChange({ move_in_month: String(v ?? "") })}
          />
        </FormItem>
        <FormItem label={<FieldLabel text="了解渠道" required />} status={errors.channel ? "error" : undefined} help={errors.channel}>
          <Radio.Group
            data-testid="field-channel"
            value={value.channel}
            options={CHANNEL_OPTIONS}
            onChange={(v) => onChange({ channel: String(v ?? "") })}
          />
        </FormItem>
        <FormItem label="推荐说明" help="选填，最多 200 字">
          <Textarea
            data-testid="field-referral_note"
            value={value.referral_note}
            maxcharacter={200}
            placeholder="推荐人或补充说明"
            onChange={(v: string | number) => onChange({ referral_note: String(v ?? "") })}
          />
        </FormItem>
      </Form>
    </section>
  );
}