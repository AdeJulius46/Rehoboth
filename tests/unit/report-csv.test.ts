import { describe, expect, it } from "vitest";

import { csvField, toCsv } from "@/lib/csv";
import { buildReportCsv, type ReportCsvData } from "@/features/reports/csv";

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
    {
      name: "Dangote Cement, 50kg",
      sku: "CEM-001",
      category: "Cement",
      unitsSold: 120,
      revenue: 900000,
      costOfGoods: 700000,
      grossProfit: 200000,
    },
    {
      name: 'Rod 12" heavy',
      sku: "ROD-012",
      category: "Cement",
      unitsSold: 30,
      revenue: 150000,
      costOfGoods: 100000,
      grossProfit: 50000,
    },
  ],
  priceChanges: [
    {
      date: new Date(2026, 8, 10, 14, 30),
      product: "Dangote Cement, 50kg",
      sku: "CEM-001",
      oldCostPrice: 5000,
      newCostPrice: 6000,
      oldSellingPrice: 7500,
      newSellingPrice: 8500,
      changedBy: "System Admin",
    },
  ],
};

describe("csvField", () => {
  it("leaves plain values alone", () => {
    expect(csvField("Cement")).toBe("Cement");
    expect(csvField(1250)).toBe("1250");
  });

  it("quotes values containing a comma", () => {
    expect(csvField("Dangote Cement, 50kg")).toBe('"Dangote Cement, 50kg"');
  });

  it("doubles embedded quotes", () => {
    expect(csvField('Rod 12" heavy')).toBe('"Rod 12"" heavy"');
  });

  it("renders null and undefined as empty", () => {
    expect(csvField(null)).toBe("");
    expect(csvField(undefined)).toBe("");
  });
});

describe("toCsv", () => {
  it("joins rows with CRLF", () => {
    expect(toCsv([["a", "b"], [1, 2]])).toBe("a,b\r\n1,2");
  });
});

describe("buildReportCsv", () => {
  const csv = buildReportCsv(data, new Date(2026, 8, 3, 16, 56));
  const lines = csv.split("\r\n");

  it("lays out every section in reading order", () => {
    const order = ["SUMMARY", "SALES BY CATEGORY", "SALES BY PRODUCT", "PRICE CHANGES IN THIS PERIOD", "REVENUE BY DAY"];
    const positions = order.map((heading) => lines.indexOf(heading));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("states the period and a readable generated time", () => {
    expect(lines).toContain("Period,This month (September 2026)");
    expect(lines).toContain('Generated,"3 Sep 2026, 4:56 PM"');
  });

  it("writes amounts with thousand separators and two decimals", () => {
    expect(lines).toContain('Total Revenue,"12,450,000.00"');
    expect(lines).toContain('Net Profit,"3,000,000.00"');
    expect(csv).not.toContain("₦");
  });

  it("adds gross and net margins to the summary", () => {
    expect(lines).toContain("Gross Margin,27.7%");
    expect(lines).toContain("Net Margin,24.1%");
  });

  it("shows cost and profit per product and escapes awkward names", () => {
    expect(lines).toContain('"Dangote Cement, 50kg",CEM-001,Cement,120,"900,000.00","700,000.00","200,000.00",22.2%');
    expect(lines).toContain('"Rod 12"" heavy",ROD-012,Cement,30,"150,000.00","100,000.00","50,000.00",33.3%');
  });

  it("totals the product table", () => {
    expect(lines).toContain('TOTAL,,,150,"1,050,000.00","800,000.00","250,000.00",23.8%');
  });

  it("lists price changes made in the period", () => {
    expect(lines).toContain(
      '"10 Sep 2026, 2:30 PM","Dangote Cement, 50kg",CEM-001,"5,000.00","6,000.00","7,500.00","8,500.00",System Admin',
    );
  });

  it("says so when no prices changed", () => {
    const quiet = buildReportCsv({ ...data, priceChanges: [] });
    expect(quiet).toContain("No product prices were changed in this period.");
  });

  it("keeps zero-revenue days in a short period", () => {
    expect(lines).toContain("6 Sep 2026,0.00");
  });

  it("rolls a long period up by month", () => {
    const trend = Array.from({ length: 90 }, (_, i) => {
      const d = new Date(2026, 0, 1 + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return { date: key, revenue: 1000 };
    });
    const long = buildReportCsv({ ...data, trend }).split("\r\n");
    expect(long).toContain("REVENUE BY MONTH");
    expect(long).toContain('Jan 2026,"31,000.00"');
    expect(long).toContain('Mar 2026,"31,000.00"');
    expect(long).not.toContain("REVENUE BY DAY");
  });

  it("leaves net profit out for periods too short to show it", () => {
    const short = buildReportCsv({ ...data, stats: { ...data.stats, netProfit: undefined } });
    expect(short).not.toContain("Net Profit");
    expect(short).not.toContain("Net Margin");
  });
});
