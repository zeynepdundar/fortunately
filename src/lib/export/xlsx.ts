import ExcelJS from "exceljs";
import type { Sheet } from "./sheets";

/** Write the sheets as an .xlsx workbook: bold, frozen header row, filters, wrapped long text. */
export async function toXlsx(sheets: Sheet[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Fortunately";
  workbook.created = new Date();
  for (const sheet of sheets) {
    const ws = workbook.addWorksheet(sheet.name, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    ws.columns = sheet.columns.map((c) => ({
      header: c.header,
      width: c.width,
    }));
    ws.getRow(1).font = { bold: true };
    for (const row of sheet.rows) {
      const added = ws.addRow(row);
      row.forEach((cell, i) => {
        if (typeof cell === "string" && /^https?:\/\//.test(cell))
          added.getCell(i + 1).value = { text: cell, hyperlink: cell };
        if (cell instanceof Date) added.getCell(i + 1).numFmt = "yyyy-mm-dd";
        if (typeof cell === "string" && cell.includes("\n"))
          added.getCell(i + 1).alignment = { wrapText: true, vertical: "top" };
      });
    }
    if (sheet.rows.length > 0)
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: sheet.columns.length },
      };
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
