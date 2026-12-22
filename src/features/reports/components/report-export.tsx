"use client";

import * as React from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BRAND } from "@/lib/brand";
import { downloadCsv } from "@/lib/csv";
import { buildReportCsv } from "@/features/reports/csv";
import { getReportExportData } from "@/features/reports/actions";

export function ReportExportButton(params: { period?: string; from?: string; to?: string }) {
  const [pending, startTransition] = React.useTransition();

  function fileName(extension: string) {
    return `${BRAND.slug}-report-${new Date().toISOString().slice(0, 10)}.${extension}`;
  }

  function exportAs(kind: "xlsx" | "csv") {
    startTransition(async () => {
      try {
        const data = await getReportExportData(params);
        if (kind === "csv") {
          downloadCsv(fileName("csv"), buildReportCsv(data));
          return;
        }
        // Loaded only when someone exports to Excel, so pages don't carry the library.
        const [{ default: writeExcelFile }, { buildReportSheets }] = await Promise.all([
          import("write-excel-file/browser"),
          import("@/features/reports/xlsx"),
        ]);
        await writeExcelFile(buildReportSheets(data), { fontFamily: "Calibri", fontSize: 11, worker: false }).toFile(
          fileName("xlsx"),
        );
      } catch {
        toast.error("Couldn't export the report. Please try again.");
      }
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" disabled={pending} />}>
        <Download />
        {pending ? "Exporting..." : "Export"}
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => exportAs("xlsx")}>
          <FileSpreadsheet />
          Excel (.xlsx)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => exportAs("csv")}>
          <FileText />
          CSV
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
