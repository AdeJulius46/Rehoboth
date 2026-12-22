"use client";

import * as React from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/brand";
import { downloadCsv } from "@/lib/csv";
import { buildReportCsv } from "@/features/reports/csv";
import { getReportExportData } from "@/features/reports/actions";

export function ReportExportButton(params: { period?: string; from?: string; to?: string }) {
  const [pending, startTransition] = React.useTransition();

  function handleExport() {
    startTransition(async () => {
      try {
        const data = await getReportExportData(params);
        downloadCsv(`${BRAND.slug}-report-${new Date().toISOString().slice(0, 10)}.csv`, buildReportCsv(data));
      } catch {
        toast.error("Couldn't export the report. Please try again.");
      }
    });
  }

  return (
    <Button variant="outline" onClick={handleExport} disabled={pending}>
      <Download />
      {pending ? "Exporting..." : "Export CSV"}
    </Button>
  );
}
