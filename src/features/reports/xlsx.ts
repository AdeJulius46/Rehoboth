import { format } from "date-fns";
import type { CellObject, Row } from "write-excel-file/browser";

import { BRAND } from "@/lib/brand";
import type { ReportCsvData } from "@/features/reports/csv";
import type { ProfitRow } from "@/features/reports/queries";

export type ReportSheet = {
  sheet: string;
  data: Row[];
  columns: { width: number }[];
  stickyRowsCount?: number;
};

/** Periods longer than this are summarised by month instead of by day. */
const MAX_DAILY_ROWS = 62;

// Excel number formats. Negative amounts and margins show in red.
const NAIRA = '"₦"#,##0.00;[Red]-"₦"#,##0.00';
const PERCENT = "0.0%;[Red]-0.0%";
const WHOLE = "#,##0";

const TITLE_COLOR = "#FF1400";
const HEADER_TEXT = "#FFFFFF";
const HEADER_FILL = "#1F2937";
const TOTAL_FILL = "#F3F4F6";
const BORDER = "#D1D5DB";

function header(labels: string[]): Row {
  return labels.map((value) => ({
    value,
    fontWeight: "bold",
    textColor: HEADER_TEXT,
    backgroundColor: HEADER_FILL,
    bottomBorderColor: HEADER_FILL,
    bottomBorderStyle: "thin",
  }));
}

function money(value: number, extra: Partial<CellObject> = {}): CellObject {
  return { value, type: Number, format: NAIRA, ...extra } as CellObject;
}

function whole(value: number, extra: Partial<CellObject> = {}): CellObject {
  return { value, type: Number, format: WHOLE, ...extra } as CellObject;
}

/** Margin as a fraction formatted as a percentage, or blank when there's no revenue. */
function margin(profit: number, revenue: number, extra: Partial<CellObject> = {}): CellObject | null {
  if (revenue <= 0) return null;
  return { value: profit / revenue, type: Number, format: PERCENT, ...extra } as CellObject;
}

function text(value: string, extra: Partial<CellObject> = {}): CellObject {
  return { value, type: String, ...extra } as CellObject;
}

const totalStyle: Partial<CellObject> = {
  fontWeight: "bold",
  backgroundColor: TOTAL_FILL,
  topBorderColor: BORDER,
  topBorderStyle: "thin",
};

function profitCells(row: ProfitRow, extra: Partial<CellObject> = {}): Row {
  return [
    whole(row.unitsSold, extra),
    money(row.revenue, extra),
    money(row.costOfGoods, extra),
    money(row.grossProfit, extra),
    margin(row.grossProfit, row.revenue, extra) ?? text("", extra),
  ];
}

function sumRows(rows: ProfitRow[]): ProfitRow {
  return rows.reduce(
    (total, row) => ({
      name: "TOTAL",
      unitsSold: total.unitsSold + row.unitsSold,
      revenue: total.revenue + row.revenue,
      costOfGoods: total.costOfGoods + row.costOfGoods,
      grossProfit: total.grossProfit + row.grossProfit,
    }),
    { name: "TOTAL", unitsSold: 0, revenue: 0, costOfGoods: 0, grossProfit: 0 },
  );
}

function parseDayKey(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function summarySheet(data: ReportCsvData, generatedAt: Date): ReportSheet {
  const { stats } = data;
  const rows: Row[] = [
    [text(BRAND.name, { fontWeight: "bold", fontSize: 16, textColor: TITLE_COLOR, columnSpan: 2 }), null],
    [text("Sales & Profit Report", { fontWeight: "bold", fontSize: 12, columnSpan: 2 }), null],
    [text("Period", { textColor: "#6B7280" }), text(data.periodLabel)],
    [text("Generated", { textColor: "#6B7280" }), text(format(generatedAt, "d MMM yyyy, h:mm a"))],
    [],
    header(["Summary", "Amount"]),
    [text("Total Revenue"), money(stats.totalRevenue)],
    [text("Cost of Goods Sold"), money(stats.costOfGoods)],
    [text("Gross Profit", { fontWeight: "bold" }), money(stats.grossProfit, { fontWeight: "bold" })],
    [text("Gross Margin"), margin(stats.grossProfit, stats.totalRevenue)],
    [text("Total Expenses"), money(stats.totalExpenses)],
  ];

  if (stats.netProfit !== undefined) {
    rows.push(
      [text("Net Profit", totalStyle), money(stats.netProfit, totalStyle)],
      [text("Net Margin"), margin(stats.netProfit, stats.totalRevenue)],
    );
  }

  rows.push(
    [text("Total Orders"), whole(stats.totalOrders)],
    [],
    [
      text(
        "Revenue and cost of goods use the prices recorded on each sale at the time it was made. " +
          "Changing a product's price later does not change any figure in this report.",
        { fontStyle: "italic", textColor: "#6B7280", wrap: true, columnSpan: 2, height: 45, alignVertical: "top" },
      ),
      null,
    ],
  );

  return { sheet: "Summary", data: rows, columns: [{ width: 30 }, { width: 34 }] };
}

function categorySheet(data: ReportCsvData): ReportSheet {
  return {
    sheet: "By Category",
    stickyRowsCount: 1,
    columns: [{ width: 26 }, { width: 12 }, { width: 20 }, { width: 20 }, { width: 20 }, { width: 10 }],
    data: [
      header(["Category", "Units Sold", "Revenue", "Cost of Goods", "Gross Profit", "Margin"]),
      ...data.categories.map((row) => [text(row.name), ...profitCells(row)]),
      [text("TOTAL", totalStyle), ...profitCells(sumRows(data.categories), totalStyle)],
    ],
  };
}

function productSheet(data: ReportCsvData): ReportSheet {
  return {
    sheet: "By Product",
    stickyRowsCount: 1,
    columns: [
      { width: 34 },
      { width: 14 },
      { width: 18 },
      { width: 12 },
      { width: 20 },
      { width: 20 },
      { width: 20 },
      { width: 10 },
    ],
    data: [
      header(["Product", "SKU", "Category", "Units Sold", "Revenue", "Cost of Goods", "Gross Profit", "Margin"]),
      ...data.products.map((row) => [text(row.name), text(row.sku), text(row.category), ...profitCells(row)]),
      [
        text("TOTAL", totalStyle),
        text("", totalStyle),
        text("", totalStyle),
        ...profitCells(sumRows(data.products), totalStyle),
      ],
    ],
  };
}

function priceChangeSheet(data: ReportCsvData): ReportSheet {
  const columns = [
    { width: 22 },
    { width: 32 },
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
    { width: 18 },
    { width: 20 },
  ];
  const head = header([
    "Date",
    "Product",
    "SKU",
    "Old Cost",
    "New Cost",
    "Old Selling Price",
    "New Selling Price",
    "Changed By",
  ]);

  if (data.priceChanges.length === 0) {
    return {
      sheet: "Price Changes",
      columns,
      data: [
        head,
        [text("No product prices were changed in this period.", { fontStyle: "italic", textColor: "#6B7280", columnSpan: 8 })],
      ],
    };
  }

  return {
    sheet: "Price Changes",
    stickyRowsCount: 1,
    columns,
    data: [
      head,
      ...data.priceChanges.map((change) => [
        text(format(change.date, "d MMM yyyy, h:mm a")),
        text(change.product),
        text(change.sku),
        money(change.oldCostPrice),
        money(change.newCostPrice),
        money(change.oldSellingPrice),
        money(change.newSellingPrice),
        text(change.changedBy ?? ""),
      ]),
    ],
  };
}

function revenueSheet(data: ReportCsvData): ReportSheet {
  const daily = data.trend.length <= MAX_DAILY_ROWS;
  let rows: { label: string; revenue: number }[];

  if (daily) {
    rows = data.trend.map((point) => ({ label: format(parseDayKey(point.date), "d MMM yyyy"), revenue: point.revenue }));
  } else {
    const byMonth = new Map<string, number>();
    for (const point of data.trend) {
      const label = format(parseDayKey(point.date), "MMM yyyy");
      byMonth.set(label, (byMonth.get(label) ?? 0) + point.revenue);
    }
    rows = [...byMonth.entries()].map(([label, revenue]) => ({ label, revenue }));
  }

  return {
    sheet: daily ? "Revenue by Day" : "Revenue by Month",
    stickyRowsCount: 1,
    columns: [{ width: 18 }, { width: 22 }],
    data: [
      header([daily ? "Date" : "Month", "Revenue"]),
      ...rows.map((row) => [text(row.label), money(row.revenue)]),
      [text("TOTAL", totalStyle), money(rows.reduce((sum, row) => sum + row.revenue, 0), totalStyle)],
    ],
  };
}

/**
 * The report as an Excel workbook, one tab per section. Every amount is a real
 * number with a naira format, so the file looks finished on opening but can
 * still be sorted, filtered and summed.
 */
export function buildReportSheets(data: ReportCsvData, generatedAt = new Date()): ReportSheet[] {
  return [summarySheet(data, generatedAt), categorySheet(data), productSheet(data), priceChangeSheet(data), revenueSheet(data)];
}
