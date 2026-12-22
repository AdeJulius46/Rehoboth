// @vitest-environment node
import { describe, expect, it } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import writeExcelFile from "write-excel-file/universal";

import { buildReportSheets } from "@/features/reports/xlsx";
import type { ReportCsvData } from "@/features/reports/csv";

const data: ReportCsvData = {
  periodLabel: "This month (September 2026)",
  stats: {
    totalRevenue: 12450000,
    totalOrders: 620,
    costOfGoods: 9000000,
    grossProfit: 3450000,
    totalExpenses: 450000,
    netProfit: 3000000,
  },
  trend: [
    { date: "2026-09-05", revenue: 125000 },
    { date: "2026-09-06", revenue: 0 },
  ],
  categories: [{ name: "Cement", unitsSold: 150, revenue: 1050000, costOfGoods: 800000, grossProfit: 250000 }],
  products: [
    { name: "Dangote Cement, 50kg", sku: "CEM-001", category: "Cement", unitsSold: 120, revenue: 900000, costOfGoods: 700000, grossProfit: 200000 },
    { name: "Iron Rod 12mm", sku: "ROD-012", category: "Cement", unitsSold: 30, revenue: 150000, costOfGoods: 100000, grossProfit: 50000 },
  ],
  priceChanges: [],
};

type CellLike = { value?: unknown; format?: string; fontWeight?: string } | string | number | null | undefined;
const valueOf = (cell: CellLike) => (cell && typeof cell === "object" ? cell.value : cell);

describe("buildReportSheets", () => {
  const sheets = buildReportSheets(data, new Date(2026, 8, 3, 16, 56));
  const byName = Object.fromEntries(sheets.map((s) => [s.sheet, s]));

  it("puts each section on its own tab, in reading order", () => {
    expect(sheets.map((s) => s.sheet)).toEqual(["Summary", "By Category", "By Product", "Price Changes", "Revenue by Day"]);
  });

  it("keeps amounts as real numbers with a naira format", () => {
    const revenueRow = byName["Summary"].data.find((row) => valueOf(row[0] as CellLike) === "Total Revenue")!;
    const amount = revenueRow[1] as { value: number; format: string };
    expect(amount.value).toBe(12450000);
    expect(amount.format).toContain('"₦"#,##0.00');
  });

  it("writes margins as fractions shown as percentages", () => {
    const marginRow = byName["Summary"].data.find((row) => valueOf(row[0] as CellLike) === "Gross Margin")!;
    const cell = marginRow[1] as { value: number; format: string };
    expect(cell.value).toBeCloseTo(3450000 / 12450000);
    expect(cell.format).toContain("0.0%");
  });

  it("freezes the header row and totals each table", () => {
    const products = byName["By Product"];
    expect(products.stickyRowsCount).toBe(1);
    const total = products.data[products.data.length - 1];
    expect(valueOf(total[0] as CellLike)).toBe("TOTAL");
    expect(valueOf(total[4] as CellLike)).toBe(1050000);
    expect((total[0] as { fontWeight: string }).fontWeight).toBe("bold");
  });

  it("says so when no prices changed", () => {
    const rows = byName["Price Changes"].data;
    expect(valueOf(rows[1][0] as CellLike)).toBe("No product prices were changed in this period.");
  });

  it("rolls a long period up by month", () => {
    const trend = Array.from({ length: 90 }, (_, i) => {
      const d = new Date(2026, 0, 1 + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return { date: key, revenue: 1000 };
    });
    const revenue = buildReportSheets({ ...data, trend }).find((s) => s.sheet === "Revenue by Month")!;
    expect(valueOf(revenue.data[1][0] as CellLike)).toBe("Jan 2026");
    expect(valueOf(revenue.data[1][1] as CellLike)).toBe(31000);
  });

  it("leaves net profit out for periods too short to show it", () => {
    const summary = buildReportSheets({ ...data, stats: { ...data.stats, netProfit: undefined } })[0];
    expect(summary.data.some((row) => valueOf(row[0] as CellLike) === "Net Profit")).toBe(false);
  });
});

describe("the generated .xlsx file", () => {
  it("is a valid workbook with every tab, the naira format and the figures", async () => {
    const blob = await writeExcelFile(buildReportSheets(data), { worker: false }).toBlob();
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));

    const workbook = strFromU8(files["xl/workbook.xml"]);
    for (const name of ["Summary", "By Category", "By Product", "Price Changes", "Revenue by Day"]) {
      expect(workbook).toContain(`name="${name}"`);
    }

    expect(strFromU8(files["xl/styles.xml"])).toContain("₦");

    const sheetXml = Object.keys(files)
      .filter((path) => path.startsWith("xl/worksheets/sheet"))
      .map((path) => strFromU8(files[path]))
      .join("");
    expect(sheetXml).toContain("<v>12450000</v>");
  });
});
