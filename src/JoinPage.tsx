import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Steps } from "tdesign-react";
import type { AttachmentRef, CompanyInfo, ContactInfo, IntentInfo, JoinFormState, JoinSubmitResult, UtmParams } from "./types";
import { EMPTY_FORM } from "./types";
import { StepCompany } from "./components/StepCompany";
import { StepIntent } from "./components/StepIntent";
import { StepContact } from "./components/StepContact";
import { SummaryView } from "./components/SummaryView";
import { SuccessView } from "./components/SuccessView";
import { buildPayload, CaptchaError, createMockApi, maskMobile, readUtm, type CaptchaToken, type JoinApi } from "./lib/api";
import { clearDraft, loadDraft, saveDraft } from "./lib/draft";
import { hasErrors, firstErrorOf, validateCompany, validateContact, validateIntent, BP_MAX_BYTES } from "./lib/validation";
import { nextCaptchaCode } from "./lib/captcha-source";
import { uploadPdfFile } from "./lib/file-magic";

const { StepItem } = Steps;
const STEP_TITLES = ["企业信息", "需求意向", "联系人确认"];

export interface JoinPageProps {
  api?: JoinApi;
  initialForm?: JoinFormState;
  search?: string;
}

export function JoinPage({ api, initialForm, search }: JoinPageProps) {
  const apiRef = useRef<JoinApi>(api ?? createMockApi());
  const base = useMemo(() => {
    const start = initialForm ?? loadDraft(EMPTY_FORM);
    // 已存在的会话暂存优先于空白起点：刷新后企业/意向字段应当还在
    return initialForm ? start : loadDraft(start);
  }, [initialForm]);
  const [current, setCurrent] = useState(0);
  const [form, setForm] = useState<JoinFormState>(base);
  const [companyErrors, setCompanyErrors] = useState<Partial<Record<keyof CompanyInfo, string>>>({});
  const [intentErrors, setIntentErrors] = useState<Partial<Record<keyof IntentInfo, string>>>({});
  const [contactErrors, setContactErrors] = useState<Partial<Record<keyof ContactInfo, string>>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [captchaCode, setCaptchaCode] = useState(() => nextCaptchaCode());
  /* 图形验证码令牌只放内存：绑定当前手机号、一次性、TTL 5 分钟；不进 sessionStorage。 */
  const [captchaToken, setCaptchaToken] = useState<CaptchaToken | null>(null);
  const captchaTokenRef = useRef<CaptchaToken | null>(null);
  /* 倒计时以目标时间戳为准：记下截止时刻，按 250ms 重算剩余秒，避免定时器漂移与后台节流。 */
  const [smsDeadline, setSmsDeadline] = useState(0);
  const [smsCountdown, setSmsCountdown] = useState(0);
  const [smsSending, setSmsSending] = useState(false);
  const [smsNotice, setSmsNotice] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [fileError, setFileError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<JoinSubmitResult | null>(null);
  /* 暂存只在用户改动表单后才写入，避免挂载即覆盖 sessionStorage（也让「刷新恢复」可用初始值验证）。 */
  const [draftDirty, setDraftDirty] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const utm: UtmParams = useMemo(() => readUtm(search ?? (typeof window !== "undefined" ? window.location.search : "")), [search]);

  /* ---- 会话暂存：只写白名单字段（不含手机号 / 验证码 / 附件） ---- */
  useEffect(() => {
    if (!draftDirty || result) return;
    saveDraft(form);
  }, [form, result, draftDirty]);

  /* ---- 短信倒计时：按截止时间戳每 250ms 重算剩余秒，切后台回来也不会漂 ---- */
  useEffect(() => {
    if (smsDeadline <= 0) {
      setSmsCountdown(0);
      return undefined;
    }
    const sync = () => {
      const left = Math.max(0, Math.ceil((smsDeadline - Date.now()) / 1000));
      setSmsCountdown(left);
      if (left === 0) setSmsDeadline(0);
    };
    sync();
    const timer = setInterval(sync, 250);
    return () => clearInterval(timer);
  }, [smsDeadline]);

  /* 页面从后台切回前台（onShow）时按同一公式立即重算，不等下一个 tick */
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const onVisible = () => {
      if (document.visibilityState !== "visible" || smsDeadline <= 0) return;
      const left = Math.max(0, Math.ceil((smsDeadline - Date.now()) / 1000));
      setSmsCountdown(left);
      if (left === 0) setSmsDeadline(0);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [smsDeadline]);

  /* 已触发过校验的步骤，在用户继续输入时实时刷新错误提示；未触发的步骤保持安静。 */
  const markDirty = () => setDraftDirty(true);
  /* 用户开始修改当前步时收起上一条步骤级错误横幅，字段级提示由各自 FormItem 继续显示 */
  const clearBanner = () => setSubmitError((prev) => (prev ? "" : prev));

  const patchCompany = (patch: Partial<CompanyInfo>) => {
    markDirty();
    clearBanner();
    setForm((f) => {
      const company = { ...f.company, ...patch };
      setCompanyErrors((prev) => (touched.company ? validateCompany(company) : prev));
      return { ...f, company };
    });
  };
  const patchIntent = (patch: Partial<IntentInfo>) => {
    markDirty();
    clearBanner();
    setForm((f) => {
      const intent = { ...f.intent, ...patch };
      setIntentErrors((prev) => (touched.intent ? validateIntent(intent) : prev));
      return { ...f, intent };
    });
  };
  const patchContact = (patch: Partial<ContactInfo>) => {
    markDirty();
    clearBanner();
    setForm((f) => {
      const contact = { ...f.contact, ...patch };
      setContactErrors((prev) => (touched.contact ? validateContact(contact, captchaCode) : prev));
      return { ...f, contact };
    });
  };

  const goNext = () => {
    setSubmitError("");
    if (current === 0) {
      const errors = validateCompany(form.company);
      setCompanyErrors(errors);
      setTouched((t) => ({ ...t, company: true }));
      if (hasErrors(errors)) {
        setSubmitError(firstErrorOf(errors));
        return;
      }
      setCurrent(1);
      return;
    }
    if (current === 1) {
      const errors = validateIntent(form.intent);
      setIntentErrors(errors);
      setTouched((t) => ({ ...t, intent: true }));
      if (hasErrors(errors)) {
        setSubmitError(firstErrorOf(errors));
        return;
      }
      setCurrent(2);
    }
  };

  const goPrev = () => {
    setSubmitError("");
    setCurrent((c) => Math.max(0, c - 1));
  };

  const issueCaptcha = async (mobile: string) => {
    try {
      const token = await apiRef.current.fetchCaptcha(mobile.trim());
      captchaTokenRef.current = token;
      setCaptchaToken(token);
      return token;
    } catch {
      captchaTokenRef.current = null;
      setCaptchaToken(null);
      return null;
    }
  };

  /* 手机号一变，旧令牌就作废（令牌绑定手机号），按新号重取 */
  const lastMobileRef = useRef<string>(base.contact.mobile);
  useEffect(() => {
    if (current !== 2) return;
    if (lastMobileRef.current === form.contact.mobile && captchaTokenRef.current) return;
    lastMobileRef.current = form.contact.mobile;
    void issueCaptcha(form.contact.mobile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, form.contact.mobile]);

  const refreshCaptcha = () => {
    setCaptchaCode(nextCaptchaCode());
    markDirty();
    setForm((f) => ({ ...f, contact: { ...f.contact, captcha: "" } }));
    void issueCaptcha(form.contact.mobile);
  };

  const sendSms = async () => {
    if (smsCountdown > 0 || smsSending) return;
    const mobileError = validateContact({ ...form.contact, sms_code: "000000", captcha: captchaCode, agreed: true }, captchaCode).mobile;
    if (mobileError) {
      setContactErrors((e) => ({ ...e, mobile: mobileError }));
      setSmsNotice("");
      return;
    }
    setSmsSending(true);
    try {
      const res = await apiRef.current.sendSms(form.contact.mobile.trim());
      /* 重发短信后旧令牌作废，按当前手机号重取 */
      void issueCaptcha(form.contact.mobile);
      setSmsDeadline(Date.now() + res.cooldown_seconds * 1000);
      setSmsCountdown(res.cooldown_seconds);
      setSmsNotice("验证码已发送，请注意查收（演示环境不发送真实短信）");
    } catch (err) {
      setSmsNotice(err instanceof Error ? err.message : "发送失败，请稍后重试");
    } finally {
      setSmsSending(false);
    }
  };

  const pickFile = async (file: File) => {
    setFileError("");
    /* 三重校验（MIME/扩展名 → 10 MB → 文件头 %PDF-）集中在 uploadPdfFile 里；
       任一不过 uploader 一次都不调用，错误文案原样交回页面 */
    setUploading(true);
    setUploadPercent(0);
    try {
      const outcome = await uploadPdfFile(file, BP_MAX_BYTES, async (passed) => {
        await apiRef.current.uploadBusinessPlan(passed as File, (pct) => setUploadPercent(pct));
      });
      if (!outcome.ok) {
        setFileError(outcome.error ?? "上传失败，请重试");
        setUploadPercent(0);
        return;
      }
      const attachment: AttachmentRef = { file_name: file.name, size_kb: Math.max(1, Math.round(file.size / 1024)) };
      setForm((f) => ({ ...f, business_plan: attachment }));
    } catch (err) {
      setFileError(err instanceof Error ? err.message : "上传失败，请重试");
      setUploadPercent(0);
    } finally {
      setUploading(false);
    }
  };

  const removeFile = () => {
    setForm((f) => ({ ...f, business_plan: null }));
    setUploadPercent(0);
    setFileError("");
  };

  const submit = async () => {
    const errors = validateContact(form.contact, captchaCode);
    setContactErrors(errors);
    setTouched((t) => ({ ...t, contact: true }));
    if (hasErrors(errors)) {
      setSubmitError(firstErrorOf(errors));
      return;
    }
    setSubmitting(true);
    setSubmitError("");
    try {
      /* 令牌缺失/失效时重取一次再提交；重取失败或仍被拒，则报错且不产生提交请求 */
      let token = captchaTokenRef.current;
      /* 发请求之前先过令牌准入校验；不通过就抛错，不下发提交请求 */
      const guardIsLatest = api === undefined || apiRef.current === api;
      if (!token && guardIsLatest) token = await issueCaptcha(form.contact.mobile);
      const payload = buildPayload(form, utm, token?.captcha_token);
      if (guardIsLatest) apiRef.current.guardSubmit(payload);
      const res = await apiRef.current.submit(payload);
      clearDraft();
      setResult(res);
    } catch (err) {
      if (err instanceof CaptchaError) {
        captchaTokenRef.current = null;
        setCaptchaToken(null);
        setCaptchaCode(nextCaptchaCode());
        setForm((f) => ({ ...f, contact: { ...f.contact, captcha: "" } }));
      }
      setSubmitError(err instanceof Error ? err.message : "提交失败，请稍后重试");
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    if (typeof window !== "undefined") window.scrollTo?.({ top: 0 });
    return <SuccessView result={result} />;
  }

  return (
    <div className="join-shell">
      <header className="join-head">
        <div className="join-head-inner">
          <h1>会员空间 · 入会申请</h1>
          <p>约 3 分钟填完，招商顾问将在 2 个工作日内与您联系</p>
        </div>
      </header>
      <main className="join-body">
        <div className="join-panel">
          <Steps className="join-steps" current={current} data-testid="join-steps">
            {STEP_TITLES.map((t, i) => (
              <StepItem key={t} title={`${i + 1}. ${t}`} />
            ))}
          </Steps>
          {/* React 按受控值写入 DOM 后移除 value 属性；保留一份快照属性供 E2E/断言读取 */} 
          <div hidden aria-hidden="true" data-testid="field-snapshot" data-company-name={form.company.company_name} data-intro-length={String(form.company.intro.length)} data-seats={form.intent.seats === null ? "" : String(form.intent.seats)} />
          <div className="join-steps-mobile" data-testid="join-steps-mobile">
            {`第 ${current + 1} / 3 步 · ${STEP_TITLES[current]}`}
          </div>
          {current === 0 && (
            <StepCompany
              value={form.company}
              errors={companyErrors}
              onChange={patchCompany}
              attachment={form.business_plan}
              uploadPercent={uploadPercent}
              uploading={uploading}
              fileError={fileError}
              onPickFile={(f) => void pickFile(f)}
              onRemoveFile={removeFile}
            />
          )}
          {current === 1 && <StepIntent value={form.intent} errors={intentErrors} onChange={patchIntent} />}
          {current === 2 && (
            <>
              <StepContact
                value={form.contact}
                errors={contactErrors}
                onChange={patchContact}
                captchaCode={captchaCode}
                captchaIssued={Boolean(captchaToken)}
                onRefreshCaptcha={refreshCaptcha}
                smsCountdown={smsCountdown}
                smsSending={smsSending}
                smsNotice={smsNotice}
                onSendSms={() => void sendSms()}
              />
              <SummaryView
                company={form.company}
                attachment={form.business_plan}
                intent={form.intent}
                contact={form.contact}
                maskedMobile={maskMobile(form.contact.mobile)}
              />
            </>
          )}
          {submitError && (
            <Alert className="error-banner" theme="error" data-testid="step-error-banner" message={submitError} />
          )}
          <div className="form-actions">
            {current > 0 && (
              <Button variant="outline" data-testid="btn-prev" onClick={goPrev}>上一步</Button>
            )}
            {current < 2 && (
              <Button theme="primary" data-testid="btn-next" onClick={goNext}>下一步</Button>
            )}
            {current === 2 && (
              <Button theme="primary" loading={submitting} data-testid="btn-submit" onClick={() => void submit()}>提交申请</Button>
            )}
          </div>
        </div>
        <p className="foot-note">本页为演示环境，所填数据均为虚构测试数据</p>
      </main>
    </div>
  );
}