"use client";

import * as React from "react";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";
import { downloadCsv } from "@/lib/csv";
import { exportExpensesCsv } from "@/features/expenses/actions";

export function ExpenseExportButton(filters: {
  q?: string;
  status?: string;
  category?: string;
  sortBy?: string;
  sortDir?: string;
}) {
  const [pending, startTransition] = React.useTransition();

  function handleExport() {
    startTransition(async () => {
      const csv = await exportExpensesCsv(filters);
      downloadCsv(`${BRAND.slug}-expenses-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    });
  }

  return (
    <Button variant="outline" onClick={handleExport} disabled={pending}>
      <Download />
      {pending ? "Exporting..." : "Export CSV"}
    </Button>
  );
}
