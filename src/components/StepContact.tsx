import { Button, Checkbox, Form, Input, Radio } from "tdesign-react";
import type { ContactInfo, FieldErrors } from "../types";
import { TITLE_OPTIONS } from "../options";
import { CaptchaBox } from "./CaptchaBox";
import { FieldLabel } from "./FieldLabel";

const { FormItem } = Form;

export interface StepContactProps {
  value: ContactInfo;
  errors: FieldErrors<ContactInfo>;
  onChange: (patch: Partial<ContactInfo>) => void;
  captchaCode: string;
  onRefreshCaptcha: () => void;
  /** 图形验证码令牌是否已签发（令牌只放内存，UI 只显示状态） */
  captchaIssued: boolean;
  smsCountdown: number;
  smsSending: boolean;
  smsNotice: string;
  onSendSms: () => void;
}

export function StepContact(props: StepContactProps) {
  const { value, errors, onChange } = props;
  const cooling = props.smsCountdown > 0;
  const smsLabel = cooling ? `${props.smsCountdown} 秒后重新获取` : "获取短信验证码";
  return (
    <section className="step-block" data-step="3" aria-label="第 3 步 联系人与确认">
      <Form layout="vertical" labelWidth={120}>
        <FormItem label={<FieldLabel text="联系人" required />} status={errors.contact_name ? "error" : undefined} help={errors.contact_name}>
          <Input
            data-testid="field-contact_name"
            value={value.contact_name}
            placeholder="请填写真实姓名"
            status={errors.contact_name ? "error" : undefined}
            onChange={(v) => onChange({ contact_name: String(v ?? "") })}
          />
        </FormItem>
        <FormItem label={<FieldLabel text="职务" required />} status={errors.title ? "error" : undefined} help={errors.title}>
          <Radio.Group
            data-testid="field-title"
            value={value.title}
            options={TITLE_OPTIONS}
            onChange={(v) => onChange({ title: String(v ?? "") })}
          />
        </FormItem>
        <FormItem label={<FieldLabel text="手机号" required />} status={errors.mobile ? "error" : undefined} help={errors.mobile}>
          <div className="inline-row">
            <Input
              data-testid="field-mobile"
              value={value.mobile}
              maxlength={11}
              placeholder="仅用于招商顾问联系"
              status={errors.mobile ? "error" : undefined}
              onChange={(v) => onChange({ mobile: String(v ?? "").replace(/\s/g, "") })}
            />
            <Button
              data-testid="sms-send"
              disabled={cooling || props.smsSending}
              onClick={props.onSendSms}
            >
              {props.smsSending ? "发送中…" : smsLabel}
            </Button>
          </div>
        </FormItem>
        <FormItem label={<FieldLabel text="短信验证码" required />} status={errors.sms_code ? "error" : undefined} help={errors.sms_code ?? props.smsNotice}>
          <Input
            data-testid="field-sms_code"
            value={value.sms_code}
            maxlength={6}
            placeholder="6 位数字"
            status={errors.sms_code ? "error" : undefined}
            onChange={(v) => onChange({ sms_code: String(v ?? "").replace(/\D/g, "") })}
          />
        </FormItem>
        <FormItem label="微信号" help="选填">
          <Input data-testid="field-wechat" value={value.wechat} placeholder="选填" onChange={(v) => onChange({ wechat: String(v ?? "") })} />
        </FormItem>
        <FormItem label={<FieldLabel text="图形验证码" required />} status={errors.captcha ? "error" : undefined} help={errors.captcha}>
          <div className="inline-row">
            <Input
              data-testid="field-captcha"
              value={value.captcha}
              maxlength={4}
              placeholder="不区分大小写"
              status={errors.captcha ? "error" : undefined}
              onChange={(v) => onChange({ captcha: String(v ?? "").toUpperCase() })}
            />
            <CaptchaBox code={props.captchaCode} issued={props.captchaIssued} onRefresh={props.onRefreshCaptcha} />
          </div>
        </FormItem>
        <FormItem status={errors.agreed ? "error" : undefined} help={errors.agreed}>
          <Checkbox data-testid="field-agreed" checked={value.agreed} onChange={(checked) => onChange({ agreed: Boolean(checked) })}>
            我已阅读并同意《隐私政策》与《个人信息处理授权说明》
          </Checkbox>
        </FormItem>
      </Form>
    </section>
  );
}
