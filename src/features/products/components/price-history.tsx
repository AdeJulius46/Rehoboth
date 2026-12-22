import { format } from "date-fns";
import { Tag } from "lucide-react";

import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNaira } from "@/lib/currency";
import type { ProductPriceChangeRow } from "@/features/products/queries";

function PriceChange({ from, to }: { from: number; to: number }) {
  if (from === to) {
    return <span className="text-muted-foreground">{formatNaira(to)}</span>;
  }
  return (
    <span className="whitespace-nowrap">
      <span className="text-muted-foreground line-through">{formatNaira(from)}</span>{" "}
      <span className={to > from ? "font-medium text-danger" : "font-medium text-success"}>{formatNaira(to)}</span>
    </span>
  );
}

export function PriceHistory({ changes }: { changes: ProductPriceChangeRow[] }) {
  return (
    <Card className="p-0">
      <div className="p-5">
        {changes.length === 0 ? (
          <EmptyState
            icon={Tag}
            title="No price changes yet"
            description="Changes to this product's cost or selling price will be recorded here. Past sales keep the price they were sold at."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Cost Price</TableHead>
                <TableHead>Selling Price</TableHead>
                <TableHead>Changed By</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {changes.map((change) => (
                <TableRow key={change.id}>
                  <TableCell className="text-muted-foreground">{format(change.createdAt, "MMM d, yyyy, h:mm a")}</TableCell>
                  <TableCell>
                    <PriceChange from={change.oldCostPrice} to={change.newCostPrice} />
                  </TableCell>
                  <TableCell>
                    <PriceChange from={change.oldSellingPrice} to={change.newSellingPrice} />
                  </TableCell>
                  <TableCell>{change.changedByName ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </Card>
  );
}
