const MAX_TEXT_CHARS = 48_000;
const MAX_PDF_PAGES = 12;

function clipText(text: string, fileName: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    return `[Файл «${fileName}»: текст не найден — попробуйте CSV/Excel или уточните в сообщении]`;
  }
  if (trimmed.length <= MAX_TEXT_CHARS) return trimmed;
  return `${trimmed.slice(0, MAX_TEXT_CHARS)}\n\n[…обрезано, показаны первые ${MAX_TEXT_CHARS} символов]`;
}

async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
  const chunks: string[] = [];
  for (let i = 1; i <= pages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ");
    if (pageText.trim()) chunks.push(pageText);
  }
  const suffix =
    doc.numPages > MAX_PDF_PAGES
      ? `\n[…показаны первые ${MAX_PDF_PAGES} из ${doc.numPages} страниц PDF]`
      : "";
  return clipText(chunks.join("\n\n"), file.name) + suffix;
}

async function extractExcelText(file: File): Promise<string> {
  const [XLSX, buf] = await Promise.all([import("xlsx"), file.arrayBuffer()]);
  const wb = XLSX.read(buf, { type: "array" });
  const parts: string[] = [];
  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet, { FS: "\t" });
    if (csv.trim()) {
      parts.push(`--- Лист: ${sheetName} ---\n${csv}`);
    }
  }
  return clipText(parts.join("\n\n"), file.name);
}

async function extractWordText(file: File): Promise<string> {
  const [mammoth, buf] = await Promise.all([import("mammoth"), file.arrayBuffer()]);
  const result = await mammoth.extractRawText({ arrayBuffer: buf });
  return clipText(result.value, file.name);
}

function isExcel(file: File): boolean {
  const n = file.name.toLowerCase();
  return (
    n.endsWith(".xlsx") ||
    n.endsWith(".xls") ||
    n.endsWith(".xlsm") ||
    file.type.includes("spreadsheet") ||
    file.type.includes("excel")
  );
}

function isWord(file: File): boolean {
  const n = file.name.toLowerCase();
  return (
    n.endsWith(".docx") ||
    n.endsWith(".doc") ||
    file.type.includes("wordprocessing") ||
    file.type === "application/msword"
  );
}

function isPdf(file: File): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

/** Извлекает текст из отчётных документов для ИИ-чата */
export async function extractDocumentText(file: File): Promise<string> {
  if (file.type.startsWith("image/")) {
    if (typeof FileReader !== "undefined") {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
    }
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
    return `data:${file.type};base64,${btoa(binary)}`;
  }

  if (isPdf(file)) return extractPdfText(file);
  if (isExcel(file)) return extractExcelText(file);
  if (isWord(file)) return extractWordText(file);

  if (
    file.type.startsWith("text/") ||
    file.name.endsWith(".csv") ||
    file.name.endsWith(".json") ||
    file.name.endsWith(".txt")
  ) {
    return clipText(await file.text(), file.name);
  }

  return `[Файл «${file.name}» (${Math.round(file.size / 1024)} КБ): формат не поддерживается. Используйте PDF, Excel, Word, CSV или текст]`;
}
