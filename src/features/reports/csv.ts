import { format } from "date-fns";

import { BRAND } from "@/lib/brand";
import { toCsv, type CsvValue } from "@/lib/csv";
import type { ProfitRow } from "@/features/reports/queries";

export type ReportCsvData = {
  periodLabel: string;
  stats: {
    totalRevenue: number;
    totalOrders: number;
    costOfGoods: number;
    grossProfit: number;
    totalExpenses: number;
    /** Omitted for periods too short for net profit to be meaningful. */
    netProfit?: number;
  };
  /** Revenue per day across the period, as YYYY-MM-DD keys. */
  trend: { date: string; revenue: number }[];
  categories: ProfitRow[];
  products: (ProfitRow & { sku: string; category: string })[];
  priceChanges: {
    date: Date;
    product: string;
    sku: string;
    oldCostPrice: number;
    newCostPrice: number;
    oldSellingPrice: number;
    newSellingPrice: number;
    changedBy: string | null;
  }[];
};

/** Periods longer than this are summarised by month instead of by day. */
const MAX_DAILY_ROWS = 62;

/**
 * "1,309,912,657.00". Written with separators so the file is readable as text;
 * Excel and Google Sheets still read these as numbers, so sums keep working.
 */
function money(value: number) {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function margin(profit: number, revenue: number) {
  return revenue > 0 ? `${((profit / revenue) * 100).toFixed(1)}%` : "";
}

function parseDayKey(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function revenueOverTime(trend: ReportCsvData["trend"]) {
  if (trend.length <= MAX_DAILY_ROWS) {
    return {
      heading: "REVENUE BY DAY",
      unit: "Date",
      rows: trend.map((point) => ({ label: format(parseDayKey(point.date), "d MMM yyyy"), revenue: point.revenue })),
    };
  }

  const byMonth = new Map<string, number>();
  for (const point of trend) {
    const label = format(parseDayKey(point.date), "MMM yyyy");
    byMonth.set(label, (byMonth.get(label) ?? 0) + point.revenue);
  }
  return {
    heading: "REVENUE BY MONTH",
    unit: "Month",
    rows: [...byMonth.entries()].map(([label, revenue]) => ({ label, revenue })),
  };
}

function profitRow(row: ProfitRow): CsvValue[] {
  return [row.unitsSold, money(row.revenue), money(row.costOfGoods), money(row.grossProfit), margin(row.grossProfit, row.revenue)];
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

/**
 * The report as one CSV, one titled section after another, readable both in a
 * spreadsheet and as plain text. All amounts are in naira and come from what
 * was recorded on each sale when it was made, so changing a product's price
 * later never changes a figure in a past report.
 */
export function buildReportCsv(data: ReportCsvData, generatedAt = new Date()): string {
  const { stats } = data;
  const rows: CsvValue[][] = [];

  rows.push([`${BRAND.name} — Sales & Profit Report`]);
  rows.push(["Period", data.periodLabel]);
  rows.push(["Generated", format(generatedAt, "d MMM yyyy, h:mm a")]);
  rows.push(["Currency", "Nigerian Naira (NGN)"]);
  rows.push([]);

  rows.push(["SUMMARY"]);
  rows.push(["Total Revenue", money(stats.totalRevenue)]);
  rows.push(["Cost of Goods Sold", money(stats.costOfGoods)]);
  rows.push(["Gross Profit", money(stats.grossProfit)]);
  rows.push(["Gross Margin", margin(stats.grossProfit, stats.totalRevenue)]);
  rows.push(["Total Expenses", money(stats.totalExpenses)]);
  if (stats.netProfit !== undefined) {
    rows.push(["Net Profit", money(stats.netProfit)]);
    rows.push(["Net Margin", margin(stats.netProfit, stats.totalRevenue)]);
  }
  rows.push(["Total Orders", stats.totalOrders]);
  rows.push([]);

  rows.push(["SALES BY CATEGORY"]);
  rows.push(["Category", "Units Sold", "Revenue", "Cost of Goods", "Gross Profit", "Margin"]);
  for (const category of data.categories) {
    rows.push([category.name, ...profitRow(category)]);
  }
  rows.push(["TOTAL", ...profitRow(sumRows(data.categories))]);
  rows.push([]);

  rows.push(["SALES BY PRODUCT"]);
  rows.push(["Product", "SKU", "Category", "Units Sold", "Revenue", "Cost of Goods", "Gross Profit", "Margin"]);
  for (const product of data.products) {
    rows.push([product.name, product.sku, product.category, ...profitRow(product)]);
  }
  rows.push(["TOTAL", "", "", ...profitRow(sumRows(data.products))]);
  rows.push([]);

  rows.push(["PRICE CHANGES IN THIS PERIOD"]);
  if (data.priceChanges.length === 0) {
    rows.push(["No product prices were changed in this period."]);
  } else {
    rows.push(["Date", "Product", "SKU", "Old Cost", "New Cost", "Old Selling Price", "New Selling Price", "Changed By"]);
    for (const change of data.priceChanges) {
      rows.push([
        format(change.date, "d MMM yyyy, h:mm a"),
        change.product,
        change.sku,
        money(change.oldCostPrice),
        money(change.newCostPrice),
        money(change.oldSellingPrice),
        money(change.newSellingPrice),
        change.changedBy ?? "",
      ]);
    }
  }
  rows.push([]);

  const overTime = revenueOverTime(data.trend);
  rows.push([overTime.heading]);
  rows.push([overTime.unit, "Revenue"]);
  for (const row of overTime.rows) {
    rows.push([row.label, money(row.revenue)]);
  }
  rows.push(["TOTAL", money(overTime.rows.reduce((sum, row) => sum + row.revenue, 0))]);
  rows.push([]);

  rows.push([
    "Note",
    "Revenue and cost of goods use the prices recorded on each sale at the time it was made. Changing a product's price later does not change any figure in this report.",
  ]);

  return toCsv(rows);
}
