import { describe, expect, it } from "vitest";
import { extractDocumentText } from "./documentExtract";

describe("extractDocumentText", () => {
  it("читает CSV как текст", async () => {
    const file = new File(["доход,50000\nрасход,30000"], "report.csv", { type: "text/csv" });
    const text = await extractDocumentText(file);
    expect(text).toContain("50000");
  });

  it("читает Excel (.xlsx) как таблицу", async () => {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["Статья", "Сумма"],
      ["Зарплата", 120000],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, "Бюджет");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const file = new File([buf], "budget.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const text = await extractDocumentText(file);
    expect(text).toContain("Зарплата");
    expect(text).toContain("120000");
  });
});
