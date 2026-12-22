import { db } from "@/lib/db";

const SORTABLE_FIELDS = ["name", "sku", "createdAt", "costPrice", "sellingPrice"] as const;
type SortableField = (typeof SORTABLE_FIELDS)[number];

function isSortableField(value: string | undefined): value is SortableField {
  return !!value && (SORTABLE_FIELDS as readonly string[]).includes(value);
}

export type ListProductsParams = {
  q?: string;
  status?: string;
  category?: string;
  sortBy?: string;
  sortDir?: string;
  page?: number;
  pageSize?: number;
};

function stockStatus(quantity: number, reorderLevel: number): "in_stock" | "low_stock" | "out_of_stock" {
  if (quantity <= 0) return "out_of_stock";
  if (quantity <= reorderLevel) return "low_stock";
  return "in_stock";
}

export async function listProducts(params: ListProductsParams) {
  const page = Math.max(params.page ?? 1, 1);
  const pageSize = Math.min(Math.max(params.pageSize ?? 25, 1), 100);

  const where = {
    ...(params.q
      ? {
          OR: [
            { name: { contains: params.q, mode: "insensitive" as const } },
            { sku: { contains: params.q, mode: "insensitive" as const } },
            { category: { contains: params.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(params.status === "ACTIVE" || params.status === "INACTIVE"
      ? { status: params.status as "ACTIVE" | "INACTIVE" }
      : {}),
    ...(params.category && params.category !== "all" ? { category: params.category } : {}),
  };

  const orderBy = isSortableField(params.sortBy)
    ? { [params.sortBy]: params.sortDir === "desc" ? ("desc" as const) : ("asc" as const) }
    : { createdAt: "desc" as const };

  // Low/out of stock depend on stock summed across warehouses, which a database
  // filter can't express, so those views load every match and filter/paginate here.
  const stockFilter = params.status === "LOW_STOCK" ? "low_stock" : params.status === "OUT_OF_STOCK" ? "out_of_stock" : null;
  const byStock = stockFilter !== null;

  const [products, dbTotal] = await Promise.all([
    db.product.findMany({
      where,
      orderBy,
      include: { stock: true },
      ...(byStock ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
    }),
    byStock ? Promise.resolve(0) : db.product.count({ where }),
  ]);

  const allRows = products.map((product) => {
    const { stock, ...rest } = product;
    const quantity = stock.reduce((sum, s) => sum + s.quantity, 0);
    return {
      ...rest,
      costPrice: Number(product.costPrice),
      sellingPrice: Number(product.sellingPrice),
      quantity,
      stockStatus: stockStatus(quantity, product.reorderLevel),
    };
  });

  const matching = byStock ? allRows.filter((row) => row.stockStatus === stockFilter) : allRows;
  const rows = byStock ? matching.slice((page - 1) * pageSize, page * pageSize) : matching;
  const totalItems = byStock ? matching.length : dbTotal;

  return { rows, totalItems, page, pageSize };
}

export type ProductListRow = Awaited<ReturnType<typeof listProducts>>["rows"][number];

export async function getProductStats() {
  const [total, active, products] = await Promise.all([
    db.product.count(),
    db.product.count({ where: { status: "ACTIVE" } }),
    db.product.findMany({ include: { stock: true } }),
  ]);

  let lowStock = 0;
  let outOfStock = 0;
  let totalValue = 0;

  for (const product of products) {
    const quantity = product.stock.reduce((sum, s) => sum + s.quantity, 0);
    totalValue += quantity * Number(product.costPrice);
    if (quantity <= 0) outOfStock += 1;
    else if (quantity <= product.reorderLevel) lowStock += 1;
  }

  return { total, active, lowStock, outOfStock, totalValue };
}

export async function getProductById(id: string) {
  const product = await db.product.findUnique({
    where: { id },
    include: { stock: { include: { warehouse: true } } },
  });
  if (!product) return null;

  const quantity = product.stock.reduce((sum, s) => sum + s.quantity, 0);
  return {
    ...product,
    costPrice: Number(product.costPrice),
    sellingPrice: Number(product.sellingPrice),
    quantity,
  };
}

export async function generateSku() {
  const prefix = "PRD-";
  const last = await db.product.findFirst({ orderBy: { sku: "desc" }, select: { sku: true } });
  const lastSeq = last ? parseInt(last.sku.slice(prefix.length), 10) : 0;
  return `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;
}

export async function getDefaultWarehouse() {
  return db.warehouse.findFirst({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } });
}

/** The most recent sale lines for this product, newest sale first. */
export async function getRecentProductSales(productId: string, take = 10) {
  const items = await db.saleItem.findMany({
    where: { productId },
    orderBy: { sale: { date: "desc" } },
    take,
    include: { sale: { select: { id: true, number: true, date: true, status: true, customer: { select: { name: true } } } } },
  });

  return items.map((item) => ({
    id: item.id,
    saleId: item.sale.id,
    saleNumber: item.sale.number,
    date: item.sale.date,
    status: item.sale.status,
    customerName: item.sale.customer.name,
    quantity: item.quantity,
    lineTotal: Number(item.lineTotal),
  }));
}

/** Every cost/selling price change for this product, newest first. */
export async function getProductPriceHistory(productId: string) {
  const changes = await db.productPriceChange.findMany({
    where: { productId },
    orderBy: { createdAt: "desc" },
    include: { changedBy: { select: { name: true } } },
  });

  return changes.map((change) => ({
    id: change.id,
    createdAt: change.createdAt,
    oldCostPrice: Number(change.oldCostPrice),
    newCostPrice: Number(change.newCostPrice),
    oldSellingPrice: Number(change.oldSellingPrice),
    newSellingPrice: Number(change.newSellingPrice),
    changedByName: change.changedBy?.name ?? null,
  }));
}

export type ProductPriceChangeRow = Awaited<ReturnType<typeof getProductPriceHistory>>[number];
