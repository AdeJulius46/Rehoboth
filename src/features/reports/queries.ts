import { db } from "@/lib/db";
import { toDateKey, type ReportRange } from "@/features/reports/period";

/** Date filter for a report range. */
function rangeFilter(range: ReportRange) {
  return { gte: range.start, lt: range.end };
}

/**
 * Cost of the goods sold in the range, at the cost each line was recorded with
 * when it was sold — so changing a product's cost price later never shifts past
 * profit. A line saved during a deploy, before cost recording went live, has no
 * cost of its own and falls back to the product's cost price.
 */
async function getCostOfGoodsSold(range: ReportRange) {
  const items = await db.saleItem.findMany({
    where: { sale: { status: "COMPLETED", date: rangeFilter(range) } },
    select: { productId: true, quantity: true, unitCost: true },
  });

  // Only look products up for the rare line without its own cost.
  const missing = [...new Set(items.filter((item) => item.unitCost === null).map((item) => item.productId))];
  const fallback = missing.length
    ? new Map(
        (await db.product.findMany({ where: { id: { in: missing } }, select: { id: true, costPrice: true } })).map(
          (p) => [p.id, Number(p.costPrice)],
        ),
      )
    : new Map<string, number>();

  return items.reduce(
    (sum, item) => sum + item.quantity * (item.unitCost !== null ? Number(item.unitCost) : (fallback.get(item.productId) ?? 0)),
    0,
  );
}

export async function getDashboardStats(range: ReportRange) {
  const date = rangeFilter(range);

  const [revenueAgg, totalOrders, totalCustomers, totalAgents, totalStaff, totalProducts] = await Promise.all([
    db.sale.aggregate({ where: { status: "COMPLETED", date }, _sum: { total: true } }),
    db.sale.count({ where: { date } }),
    db.customer.count(),
    db.agent.count(),
    db.staff.count(),
    db.product.count(),
  ]);

  return {
    totalRevenue: Number(revenueAgg._sum.total ?? 0),
    totalOrders,
    totalCustomers,
    totalAgents,
    totalStaff,
    totalProducts,
  };
}

export async function getReportStats(range: ReportRange) {
  const date = rangeFilter(range);

  const [revenueAgg, totalOrders, expenseAgg, costOfGoods] = await Promise.all([
    db.sale.aggregate({ where: { status: "COMPLETED", date }, _sum: { total: true } }),
    // Every sale placed in the period, not just the completed ones.
    db.sale.count({ where: { date } }),
    db.expense.aggregate({ where: { date }, _sum: { amount: true } }),
    getCostOfGoodsSold(range),
  ]);

  const totalRevenue = Number(revenueAgg._sum.total ?? 0);
  const totalExpenses = Number(expenseAgg._sum.amount ?? 0);
  const grossProfit = totalRevenue - costOfGoods;

  return {
    totalRevenue,
    totalOrders,
    costOfGoods,
    grossProfit,
    totalExpenses,
    netProfit: grossProfit - totalExpenses,
  };
}

export async function getFinancialBreakdown(range: ReportRange) {
  const date = rangeFilter(range);

  const [revenueAgg, expenseAgg, costOfGoods] = await Promise.all([
    db.sale.aggregate({ where: { status: "COMPLETED", date }, _sum: { total: true } }),
    db.expense.aggregate({ where: { date }, _sum: { amount: true } }),
    getCostOfGoodsSold(range),
  ]);

  const totalRevenue = Number(revenueAgg._sum.total ?? 0);
  const totalExpenses = Number(expenseAgg._sum.amount ?? 0);
  const grossProfit = totalRevenue - costOfGoods;

  return {
    totalRevenue,
    costOfGoods,
    grossProfit,
    totalExpenses,
    netProfit: grossProfit - totalExpenses,
  };
}

export async function getSalesTrend(range: ReportRange) {
  const sales = await db.sale.findMany({
    where: { status: "COMPLETED", date: rangeFilter(range) },
    select: { date: true, total: true },
  });

  const byDay = new Map<string, number>();
  for (const d = new Date(range.start); d < range.end; d.setDate(d.getDate() + 1)) {
    byDay.set(toDateKey(d), 0);
  }
  for (const sale of sales) {
    const key = toDateKey(new Date(sale.date));
    if (byDay.has(key)) {
      byDay.set(key, (byDay.get(key) ?? 0) + Number(sale.total));
    }
  }

  return Array.from(byDay.entries()).map(([date, revenue]) => ({ date, revenue }));
}

export async function getSalesByCategory(range: ReportRange) {
  const date = rangeFilter(range);

  const items = await db.saleItem.findMany({
    where: { sale: { status: "COMPLETED", date } },
    select: { lineTotal: true, product: { select: { category: true } } },
  });

  const byCategory = new Map<string, number>();
  for (const item of items) {
    const key = item.product.category;
    byCategory.set(key, (byCategory.get(key) ?? 0) + Number(item.lineTotal));
  }

  return Array.from(byCategory.entries())
    .map(([category, value]) => ({ category, value }))
    .sort((a, b) => b.value - a.value);
}

export async function getTopSellingProducts(limit: number, range: ReportRange) {
  const date = rangeFilter(range);

  const grouped = await db.saleItem.groupBy({
    by: ["productId"],
    where: { sale: { status: "COMPLETED", date } },
    _sum: { quantity: true, lineTotal: true },
  });

  const totalRevenue = grouped.reduce((sum, g) => sum + Number(g._sum.lineTotal ?? 0), 0);
  const sorted = grouped
    .map((g) => ({
      productId: g.productId,
      unitsSold: g._sum.quantity ?? 0,
      totalSales: Number(g._sum.lineTotal ?? 0),
    }))
    .sort((a, b) => b.totalSales - a.totalSales)
    .slice(0, limit);

  const products = await db.product.findMany({
    where: { id: { in: sorted.map((s) => s.productId) } },
    select: { id: true, name: true },
  });
  const nameById = new Map(products.map((p) => [p.id, p.name]));

  return sorted.map((row) => ({
    ...row,
    name: nameById.get(row.productId) ?? "Unknown product",
    percentage: totalRevenue > 0 ? Math.round((row.totalSales / totalRevenue) * 1000) / 10 : 0,
  }));
}

export async function getRecentSales(limit: number, range: ReportRange) {
  const sales = await db.sale.findMany({
    where: { date: rangeFilter(range) },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { customer: true },
  });

  return sales.map((sale) => ({
    id: sale.id,
    number: sale.number,
    customerName: sale.customer.name,
    total: Number(sale.total),
    status: sale.status,
  }));
}

/**
 * The stock rows at or below their product's reorder level, lowest first. The
 * comparison runs in the database (Prisma can't compare two columns), so only
 * `limit` rows come back however large the inventory gets.
 */
export async function getLowStockAlerts(limit = 5) {
  const rows = await db.$queryRaw<{ id: string; productId: string; name: string; quantity: number }[]>`
    SELECT s."id", p."id" AS "productId", p."name", s."quantity"
    FROM "Stock" s
    JOIN "Product" p ON p."id" = s."productId"
    WHERE s."quantity" <= p."reorderLevel"
    ORDER BY s."quantity" ASC, p."name" ASC
    LIMIT ${limit}
  `;

  return rows.map((row) => ({
    ...row,
    status: row.quantity === 0 ? ("out" as const) : ("low" as const),
  }));
}

/** Stock totals counted in the database rather than by loading every stock row. */
export async function getWarehouseStockSummary() {
  const [row] = await db.$queryRaw<{ totalItems: bigint; lowStockItems: number; outOfStockItems: number }[]>`
    SELECT
      COALESCE(SUM(s."quantity"), 0)::bigint AS "totalItems",
      (COUNT(*) FILTER (WHERE s."quantity" > 0 AND s."quantity" <= p."reorderLevel"))::int AS "lowStockItems",
      (COUNT(*) FILTER (WHERE s."quantity" = 0))::int AS "outOfStockItems"
    FROM "Stock" s
    JOIN "Product" p ON p."id" = s."productId"
  `;

  return {
    totalItems: Number(row.totalItems),
    lowStockItems: row.lowStockItems,
    outOfStockItems: row.outOfStockItems,
  };
}

type RecentActivityItem = { icon: "sale" | "payment" | "product" | "customer"; text: string; date: Date };

export async function getRecentActivity(limit = 5): Promise<RecentActivityItem[]> {
  const [sales, payments, products, customers] = await Promise.all([
    db.sale.findMany({ orderBy: { createdAt: "desc" }, take: limit, include: { customer: true } }),
    db.payment.findMany({ orderBy: { createdAt: "desc" }, take: limit, where: { status: "COMPLETED" } }),
    db.product.findMany({ orderBy: { createdAt: "desc" }, take: limit }),
    db.customer.findMany({ orderBy: { createdAt: "desc" }, take: limit }),
  ]);

  const items: RecentActivityItem[] = [
    ...sales.map((s) => ({
      icon: "sale" as const,
      text: `New sale recorded for ${s.customer.name}`,
      date: s.createdAt,
    })),
    ...payments.map((p) => ({
      icon: "payment" as const,
      text: `Payment of ${Number(p.amount).toLocaleString("en-NG", { style: "currency", currency: "NGN" })} received`,
      date: p.createdAt,
    })),
    ...products.map((p) => ({
      icon: "product" as const,
      text: `New product "${p.name}" added`,
      date: p.createdAt,
    })),
    ...customers.map((c) => ({
      icon: "customer" as const,
      text: `New customer registered: ${c.name}`,
      date: c.createdAt,
    })),
  ];

  return items.sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, limit);
}

export type ProfitRow = {
  name: string;
  unitsSold: number;
  revenue: number;
  costOfGoods: number;
  grossProfit: number;
};

/**
 * Units, revenue, cost and profit for every product sold in the range, plus the
 * same rolled up by category. Revenue and cost both come from what was recorded
 * on each sale line when it was made, so later price changes don't move them.
 */
export async function getProfitBreakdown(range: ReportRange) {
  const items = await db.saleItem.findMany({
    where: { sale: { status: "COMPLETED", date: rangeFilter(range) } },
    select: {
      productId: true,
      quantity: true,
      lineTotal: true,
      unitCost: true,
      product: { select: { name: true, sku: true, category: true, costPrice: true } },
    },
  });

  const byProduct = new Map<string, ProfitRow & { sku: string; category: string }>();
  const byCategory = new Map<string, ProfitRow>();

  for (const item of items) {
    const revenue = Number(item.lineTotal);
    const cost = item.quantity * Number(item.unitCost ?? item.product.costPrice);

    const product = byProduct.get(item.productId) ?? {
      name: item.product.name,
      sku: item.product.sku,
      category: item.product.category,
      unitsSold: 0,
      revenue: 0,
      costOfGoods: 0,
      grossProfit: 0,
    };
    product.unitsSold += item.quantity;
    product.revenue += revenue;
    product.costOfGoods += cost;
    product.grossProfit += revenue - cost;
    byProduct.set(item.productId, product);

    const category = byCategory.get(item.product.category) ?? {
      name: item.product.category,
      unitsSold: 0,
      revenue: 0,
      costOfGoods: 0,
      grossProfit: 0,
    };
    category.unitsSold += item.quantity;
    category.revenue += revenue;
    category.costOfGoods += cost;
    category.grossProfit += revenue - cost;
    byCategory.set(item.product.category, category);
  }

  const byRevenue = (a: ProfitRow, b: ProfitRow) => b.revenue - a.revenue;
  return {
    products: [...byProduct.values()].sort(byRevenue),
    categories: [...byCategory.values()].sort(byRevenue),
  };
}

/** Every cost/selling price change made in the range, oldest first. */
export async function getPriceChanges(range: ReportRange) {
  const changes = await db.productPriceChange.findMany({
    where: { createdAt: rangeFilter(range) },
    orderBy: { createdAt: "asc" },
    include: {
      product: { select: { name: true, sku: true } },
      changedBy: { select: { name: true } },
    },
  });

  return changes.map((change) => ({
    date: change.createdAt,
    product: change.product.name,
    sku: change.product.sku,
    oldCostPrice: Number(change.oldCostPrice),
    newCostPrice: Number(change.newCostPrice),
    oldSellingPrice: Number(change.oldSellingPrice),
    newSellingPrice: Number(change.newSellingPrice),
    changedBy: change.changedBy?.name ?? null,
  }));
}
