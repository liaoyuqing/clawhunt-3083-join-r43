import { describe, expect, it } from "vitest";
import { BP_MAGIC, guardPdfUpload, readFileHead, uploadPdfFile, PDF_MAGIC_ERROR, PDF_SIZE_ERROR, PDF_TYPE_ERROR } from "../../src/lib/file-magic";

const MAX = 10 * 1024 * 1024;

/** 造一个只暴露 guardPdfUpload 需要的那几个成员的假文件对象（node/jsdom 都没有真 File 构造器）。 */
function fakeFile(name: string, type: string, bytes: string, size?: number) {
  const blob = new Blob([bytes]);
  return {
    name,
    type,
    size: size ?? blob.size,
    slice: (a?: number, b?: number) => blob.slice(a, b)
  };
}

describe("商业计划书文件头校验", () => {
  it("真 PDF（%PDF- 开头）通过三重校验", async () => {
    const res = await guardPdfUpload(fakeFile("plan.pdf", "application/pdf", "%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF\n"), MAX);
    expect(res.ok).toBe(true);
  });

  it("改名成 .pdf 的网页内容被文件头拦下，报「文件内容不是有效的 PDF」", async () => {
    const res = await guardPdfUpload(fakeFile("evil.pdf", "application/pdf", "<!doctype html><script>alert(1)</script>"), MAX);
    expect(res.ok).toBe(false);
    expect(res.error).toBe(PDF_MAGIC_ERROR);
  });

  it("扩展名与 MIME 都不是 PDF 时报「仅支持 PDF 格式」", async () => {
    const res = await guardPdfUpload(fakeFile("notes.txt", "text/plain", "hello"), MAX);
    expect(res.ok).toBe(false);
    expect(res.error).toBe(PDF_TYPE_ERROR);
  });

  it("超过 10 MB 上限时报「文件不能超过 10 MB」", async () => {
    const res = await guardPdfUpload(fakeFile("big.pdf", "application/pdf", "%PDF-1.7", MAX + 1), MAX);
    expect(res.ok).toBe(false);
    expect(res.error).toBe(PDF_SIZE_ERROR);
  });

  it("上传接口在校验失败时一次都不被调用", async () => {
    let calls = 0;
    const out = await uploadPdfFile(fakeFile("evil.pdf", "application/pdf", "<html></html>"), MAX, async () => {
      calls += 1;
    });
    expect(out.ok).toBe(false);
    expect(out.uploaded).toBe(false);
    expect(calls).toBe(0);
  });

  it("上传接口在校验通过时恰好被调用一次", async () => {
    let calls = 0;
    const out = await uploadPdfFile(fakeFile("plan.pdf", "application/pdf", "%PDF-1.7"), MAX, async () => {
      calls += 1;
    });
    expect(out.ok).toBe(true);
    expect(out.uploaded).toBe(true);
    expect(calls).toBe(1);
  });

  it("读文件头拿到 %PDF- 前缀", async () => {
    const head = await readFileHead(fakeFile("plan.pdf", "application/pdf", "%PDF-1.7 rest"), BP_MAGIC.length);
    expect(head).toBe(BP_MAGIC);
  });
});
