/** 商业计划书只收真 PDF：文件头必须是 %PDF-（扩展名与 MIME 都可以伪造，内容不能）。 */
export const BP_MAGIC = "%PDF-";

export const PDF_TYPE_ERROR = "商业计划书仅支持 PDF 格式";
export const PDF_SIZE_ERROR = "文件不能超过 10 MB";
export const PDF_MAGIC_ERROR = "文件内容不是有效的 PDF";

/** 只用到 File 的这几个成员，node 的 Blob / 浏览器 File 都满足。 */
export interface PdfLike {
  name?: string;
  type: string;
  size: number;
  slice(start?: number, end?: number): Blob;
}

/** 浏览器（含 jsdom）文件对象都提供 `arrayBuffer()`；拿不到再退回 FileReader。 */
export function readBlobBuffer(file: Blob, n: number): Promise<ArrayBuffer> {
  const part = file.slice(0, n);
  const maybe = part as unknown as { arrayBuffer?: () => Promise<ArrayBuffer> };
  if (typeof maybe.arrayBuffer === "function") {
    return Promise.resolve(maybe.arrayBuffer()).catch(() => readWithFileReader(part));
  }
  return readWithFileReader(part);
}

function readWithFileReader(part: Blob): Promise<ArrayBuffer> {
  const Reader = (globalThis as { FileReader?: new () => FileReader }).FileReader;
  if (!Reader) return Promise.reject(new Error("当前环境无法读取文件"));
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new Reader();
    reader.onerror = () => reject(new Error("文件读取失败"));
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(part);
  });
}

/** 读文件前 n 个字节并按 latin1 解码（%PDF- 全是 ASCII，latin1 不会改动字节）。 */
export async function readFileHead(file: PdfLike, n: number): Promise<string> {
  const buf = await readBlobBuffer(file.slice(0, n) as unknown as Blob, n);
  return new TextDecoder("latin1").decode(new Uint8Array(buf));
}

/** 上传三重校验：MIME/扩展名 → 体积上限 → 文件头 %PDF-；任一不过都不许上传。 */
export async function guardPdfUpload(file: PdfLike, maxBytes: number): Promise<{ ok: boolean; error?: string }> {
  const isPdf = file.type === "application/pdf" || (file.name ?? "").toLowerCase().endsWith(".pdf");
  if (!isPdf) return { ok: false, error: PDF_TYPE_ERROR };
  if (file.size > maxBytes) return { ok: false, error: PDF_SIZE_ERROR };
  try {
    const head = await readFileHead(file, BP_MAGIC.length);
    if (head !== BP_MAGIC) return { ok: false, error: PDF_MAGIC_ERROR };
  } catch {
    return { ok: false, error: PDF_MAGIC_ERROR };
  }
  return { ok: true };
}

/**
 * 页面与离线 demo 共用的上传入口：先过三重校验，通过了才调用 uploader。
 * 返回 uploaded=false 时 uploader 一次都没被调用（可用计数桩验证）。
 */
export async function uploadPdfFile(
  file: PdfLike,
  maxBytes: number,
  uploader: (file: PdfLike) => Promise<void>
): Promise<{ ok: boolean; error?: string; uploaded: boolean }> {
  const guard = await guardPdfUpload(file, maxBytes);
  if (!guard.ok) return { ok: false, error: guard.error, uploaded: false };
  await uploader(file);
  return { ok: true, uploaded: true };
}
