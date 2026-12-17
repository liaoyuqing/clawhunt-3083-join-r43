/** 表单项标签：必填项带红色星号，与 TDesign FormItem 的 label 插槽配合使用。 */
export function FieldLabel({ text, required }: { text: string; required?: boolean }) {
  return (
    <span>
      {text}
      {required ? <em className="req-mark" aria-hidden="true">*</em> : null}
    </span>
  );
}
