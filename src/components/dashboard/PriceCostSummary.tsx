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
  const purchaseValue = cost != null ? cost / FIXED_DOLLAR_RATE : null;
  return (
    <div className="min-w-64 space-y-1.5 text-xs">
      <div className="flex justify-between gap-3"><span className="text-muted-foreground">Custo base (R$)</span><span className="font-semibold">{cost != null ? formatCost(cost) : "Não cadastrado"}</span></div>
      <div className="flex justify-between gap-3 text-muted-foreground"><span>Dólar fixo: {formatCost(FIXED_DOLLAR_RATE)}</span><span>Mercado: {marketRate ? formatCost(marketRate) : "Indisponível"}</span></div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="outline" className="whitespace-nowrap border-blue-200 bg-blue-50 text-blue-700" title="Valor de compra em dólares = custo base em reais ÷ dólar prefixado de R$ 5,50">
          Compra: {purchaseValue != null ? `US$ ${purchaseValue.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "Não cadastrada"}
        </Badge>
        {adjustment != null && <Badge variant="outline" className={cn("whitespace-nowrap", adjustment > 0 ? "border-orange-200 bg-orange-50 text-orange-700" : adjustment < 0 ? "border-green-200 bg-green-50 text-green-700" : "bg-gray-50 text-gray-600")}>
          {`${adjustment > 0 ? "+" : ""}${adjustment.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}% cambial`}
        </Badge>}
      </div>
      <div className="text-right"><span className="text-muted-foreground">Custo estimado (R$): </span><strong>{purchaseValue != null && marketRate ? formatCost(purchaseValue * marketRate) : "—"}</strong></div>
    </div>
  );
}
