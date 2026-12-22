"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { productSchema } from "@/features/products/schema";
import { generateSku, getDefaultWarehouse } from "@/features/products/queries";

export type ActionResult = { success: true } | { success: false; error: string };

async function requireAdmin() {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") {
    return { session: null, error: "Only an administrator can do this." } as const;
  }
  return { session, error: null } as const;
}

function parseProductForm(formData: FormData) {
  return productSchema.safeParse({
    name: formData.get("name"),
    sku: formData.get("sku") || undefined,
    category: formData.get("category"),
    brand: formData.get("brand") || undefined,
    unit: formData.get("unit"),
    description: formData.get("description") || undefined,
    costPrice: formData.get("costPrice") || 0,
    sellingPrice: formData.get("sellingPrice") || 0,
    openingStock: formData.get("openingStock") || 0,
    reorderLevel: formData.get("reorderLevel") || 0,
    imageUrl: formData.get("imageUrl") || undefined,
  });
}

export async function createProduct(formData: FormData): Promise<ActionResult> {
  const { session, error } = await requireAdmin();
  if (!session) return { success: false, error };

  const sku = (formData.get("sku") as string) || (await generateSku());
  formData.set("sku", sku);
  const parsed = parseProductForm(formData);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }

  const existing = await db.product.findUnique({ where: { sku: parsed.data.sku } });
  if (existing) {
    return { success: false, error: "A product with this code already exists." };
  }

  const { openingStock, ...productData } = parsed.data;
  const defaultWarehouse = await getDefaultWarehouse();

  const product = await db.product.create({
    data: {
      ...productData,
      sku,
      ...(defaultWarehouse && openingStock > 0
        ? { stock: { create: { warehouseId: defaultWarehouse.id, quantity: openingStock } } }
        : {}),
    },
  });
  revalidatePath("/products");
  redirect(`/products/${product.id}`);
}

export async function updateProduct(id: string, formData: FormData): Promise<ActionResult> {
  const { session, error } = await requireAdmin();
  if (!session) return { success: false, error };

  const parsed = parseProductForm(formData);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }

  const existing = await db.product.findUnique({ where: { sku: parsed.data.sku } });
  if (existing && existing.id !== id) {
    return { success: false, error: "A product with this code already exists." };
  }

  const current = await db.product.findUnique({ where: { id }, select: { costPrice: true, sellingPrice: true } });
  if (!current) {
    return { success: false, error: "Product not found" };
  }

  const { openingStock: _openingStock, ...productData } = parsed.data;
  void _openingStock;

  const priceChanged =
    Number(current.costPrice) !== productData.costPrice || Number(current.sellingPrice) !== productData.sellingPrice;

  await db.$transaction(async (tx) => {
    await tx.product.update({ where: { id }, data: productData });
    if (priceChanged) {
      await tx.productPriceChange.create({
        data: {
          productId: id,
          oldCostPrice: current.costPrice,
          newCostPrice: productData.costPrice,
          oldSellingPrice: current.sellingPrice,
          newSellingPrice: productData.sellingPrice,
          changedById: session.user?.id,
        },
      });
    }
  });
  revalidatePath("/products");
  revalidatePath(`/products/${id}`);
  redirect(`/products/${id}`);
}

export async function deleteProduct(id: string): Promise<ActionResult> {
  const { session, error } = await requireAdmin();
  if (!session) return { success: false, error };

  await db.product.delete({ where: { id } });
  revalidatePath("/products");
  return { success: true };
}

export async function archiveProduct(id: string): Promise<ActionResult> {
  const { session, error } = await requireAdmin();
  if (!session) return { success: false, error };

  const product = await db.product.findUnique({ where: { id } });
  if (!product) {
    return { success: false, error: "Product not found" };
  }

  await db.product.update({
    where: { id },
    data: { status: product.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" },
  });
  revalidatePath("/products");
  revalidatePath(`/products/${id}`);
  return { success: true };
}
