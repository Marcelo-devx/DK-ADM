import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const FIXED_DOLLAR_RATE = 5.5;
export const formatCost = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface PriceCostSummaryProps {
  cost: number | null;
  marketRate?: number;
}

export function PriceCostSummary({ cost, marketRate }: PriceCostSummaryProps) {
  const adjustment = marketRate ? (marketRate / FIXED_DOLLAR_RATE - 1) * 100 : undefined;
  return (
    <div className="min-w-64 space-y-1.5 text-xs">
      <div className="flex justify-between gap-3"><span className="text-muted-foreground">Compra / custo base</span><span className="font-semibold">{cost != null ? formatCost(cost) : "Não cadastrado"}</span></div>
      <div className="flex justify-between gap-3 text-muted-foreground"><span>Dólar fixo: {formatCost(FIXED_DOLLAR_RATE)}</span><span>Mercado: {marketRate ? formatCost(marketRate) : "Indisponível"}</span></div>
      <div className="flex items-center justify-between gap-3">
        <Badge variant="outline" className={cn("whitespace-nowrap", adjustment != null && (adjustment > 0 ? "border-orange-200 bg-orange-50 text-orange-700" : adjustment < 0 ? "border-green-200 bg-green-50 text-green-700" : "bg-gray-50 text-gray-600"))}>
          {adjustment != null ? `${adjustment > 0 ? "+" : ""}${adjustment.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% cambial` : "Sem cotação"}
        </Badge>
        <span className="text-right"><span className="text-muted-foreground">Estimado: </span><strong>{cost != null && marketRate ? formatCost(cost * marketRate / FIXED_DOLLAR_RATE) : "—"}</strong></span>
      </div>
    </div>
  );
}
