"use server";

import { resolveReportRange, showsNetProfit } from "@/features/reports/period";
import { getPriceChanges, getProfitBreakdown, getReportStats, getSalesTrend } from "@/features/reports/queries";
import type { ReportCsvData } from "@/features/reports/csv";

/**
 * Everything the report CSV needs, gathered only when someone exports. The CSV
 * itself is built in the browser so dates and times come out in local time.
 */
export async function getReportExportData(params: { period?: string; from?: string; to?: string }): Promise<ReportCsvData> {
  const range = resolveReportRange(params);

  const [stats, trend, breakdown, priceChanges] = await Promise.all([
    getReportStats(range),
    getSalesTrend(range),
    getProfitBreakdown(range),
    getPriceChanges(range),
  ]);

  return {
    periodLabel: range.label,
    stats: showsNetProfit(range) ? stats : { ...stats, netProfit: undefined },
    trend,
    categories: breakdown.categories,
    products: breakdown.products,
    priceChanges,
  };
}
