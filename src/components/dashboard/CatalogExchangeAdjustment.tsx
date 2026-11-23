import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ArrowRight, Loader2, TrendingUp } from "lucide-react";
import { formatCost } from "@/components/dashboard/PriceCostSummary";
import { showError, showSuccess } from "@/utils/toast";
import { cn } from "@/lib/utils";

interface CatalogRow {
  id: string;
  type: "product" | "variant";
  name: string;
  cost_price: number | null;
  price: number;
  pix_price: number | null;
  has_variants: boolean;
}

interface CatalogPreview {
  baseRate: number;
  fingerprint: string;
  rows: CatalogRow[];
}

interface Props {
  baseRate?: number;
  marketRate?: number;
  disabled: boolean;
}

const parseRate = (value: string) => Number(value.replace(",", "."));
const amount = (value: number | null) => value == null ? "Não cadastrado" : formatCost(value);
const newAmount = (value: number | null, factor: number) => value == null ? "Não cadastrado" : formatCost(Math.round((value * factor + Number.EPSILON) * 100) / 100);

export function CatalogExchangeAdjustment({ baseRate, marketRate, disabled }: Props) {
  const queryClient = useQueryClient();
  const [baseInput, setBaseInput] = useState<string | null>(null);
  const [targetInput, setTargetInput] = useState("");
  const [preview, setPreview] = useState<CatalogPreview | null>(null);
  const [step, setStep] = useState(1);
  const [page, setPage] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [reviewRates, setReviewRates] = useState({ base: 0, target: 0 });
  const baseText = baseInput ?? (baseRate != null ? String(baseRate).replace(".", ",") : "");
  const base = parseRate(baseText);
  const target = parseRate(targetInput);
  const validRates = Number.isFinite(base) && Number.isFinite(target) && base > 0 && target > 0 && base <= 1000 && target <= 1000 && base !== target;
  const factor = reviewRates.target / reviewRates.base;
  const percent = (factor - 1) * 100;
  const rows = preview?.rows.filter(row => step === 1 || !row.has_variants) ?? [];
  const pageCount = Math.max(1, Math.ceil(rows.length / 15));

  const previewMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("preview_catalog_exchange_adjustment");
      if (error) throw error;
      return data as CatalogPreview;
    },
    onSuccess: (data) => {
      setReviewRates({ base, target });
      setPreview(data);
      setStep(1);
      setPage(0);
      setConfirmed(false);
    },
    onError: (error: Error) => showError(error.message),
  });

  const applyMutation = useMutation({
    mutationFn: async () => {
      if (!preview || !confirmed) throw new Error("Revise e confirme o reajuste.");
      const { data, error } = await supabase.rpc("apply_catalog_exchange_adjustment", {
        p_base_rate: reviewRates.base,
        p_target_rate: reviewRates.target,
        p_fingerprint: preview.fingerprint,
      });
      if (error) throw error;
      return data as { products: number; variants: number; baseRate: number };
    },
    onSuccess: async (data) => {
      setPreview(null);
      setBaseInput(null);
      setTargetInput("");
      setConfirmed(false);
      await queryClient.invalidateQueries();
      showSuccess(`Reajuste concluído: ${data.products} produtos e ${data.variants} variações. Nova base: ${formatCost(data.baseRate)}.`);
    },
    onError: async (error: Error) => {
      setPreview(null);
      setConfirmed(false);
      setBaseInput(null);
      setTargetInput("");
      await queryClient.invalidateQueries();
      showError(`${error.message} O ajuste é atômico. Confira a cotação base e os valores atualizados antes de gerar uma nova prévia.`);
    },
  });

  const changeStep = (next: number) => {
    setStep(next);
    setPage(0);
    setConfirmed(false);
  };

  return (
    <>
      <Card className="border-orange-200 bg-orange-50/30">
        <CardContent className="space-y-4 p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-orange-100 p-2 text-orange-600"><TrendingUp className="h-5 w-5" /></div>
            <div><p className="font-bold text-orange-900">Ajuste em Massa por Cotação</p><p className="text-xs text-orange-700">Reajuste custo, cartão e Pix na mesma proporção em todo o catálogo, incluindo variações.</p></div>
          </div>
          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="space-y-1.5 md:w-44">
              <Label htmlFor="exchange-base">Cotação base (R$)</Label>
              <Input id="exchange-base" inputMode="decimal" value={baseText} onChange={e => setBaseInput(e.target.value)} disabled={disabled || previewMutation.isPending} placeholder="5,50" />
            </div>
            <div className="space-y-1.5 md:w-44">
              <Label htmlFor="exchange-target">Nova cotação (R$)</Label>
              <Input id="exchange-target" inputMode="decimal" value={targetInput} onChange={e => setTargetInput(e.target.value)} disabled={disabled || previewMutation.isPending} placeholder="Ex.: 6,00" />
            </div>
            <Button variant="outline" disabled={!marketRate || disabled || previewMutation.isPending} onClick={() => setTargetInput(String(marketRate).replace(".", ","))}>Usar cotação consultada</Button>
            <Button className="bg-orange-600 hover:bg-orange-700" disabled={disabled || !validRates || previewMutation.isPending} onClick={() => previewMutation.mutate()}>
              {previewMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}Revisar custos
            </Button>
          </div>
          {validRates && <p className="text-sm font-medium">Variação a aplicar: {((target / base - 1) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}% em custo, cartão e Pix.</p>}
          <p className="text-xs text-muted-foreground">Etapas obrigatórias: cotação → custos → cartão e Pix → confirmação. Nada é salvo antes da confirmação final. A nova cotação será a base do próximo reajuste.</p>
          {disabled && <p className="text-xs text-muted-foreground">Aguardando carregar a cotação base e o catálogo.</p>}
        </CardContent>
      </Card>

      <Dialog open={preview != null} onOpenChange={open => { if (!open && !applyMutation.isPending) setPreview(null); }}>
        <DialogContent className="flex max-h-[90vh] max-w-5xl flex-col overflow-hidden" onEscapeKeyDown={event => { if (applyMutation.isPending) event.preventDefault(); }} onPointerDownOutside={event => { if (applyMutation.isPending) event.preventDefault(); }}>
          <DialogHeader>
            <DialogTitle>{step === 1 ? "Revisar novos custos" : step === 2 ? "Revisar cartão e Pix" : "Confirmar reajuste do catálogo"}</DialogTitle>
            <DialogDescription>Todo o catálogo será reajustado. Os valores abaixo são uma prévia; ainda não foram salvos.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            {["1. Cotação", "2. Custos", "3. Cartão e Pix", "4. Confirmar"].map((label, index) => <Badge key={label} variant={index === step ? "default" : "secondary"}>{label}</Badge>)}
          </div>
          <div className="rounded-lg border bg-orange-50 p-3 text-sm">
            {formatCost(reviewRates.base)} → {formatCost(reviewRates.target)} <strong className="ml-2">{percent > 0 ? "+" : ""}{percent.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%</strong>
            {preview && reviewRates.base !== preview.baseRate && <p className="mt-1 text-xs text-orange-800">Você informou uma base diferente da salva ({formatCost(preview.baseRate)}). O cálculo utilizará {formatCost(reviewRates.base)} como divisor dos valores atuais.</p>}
          </div>
          {step < 3 ? (
            <>
              <p className="text-xs text-muted-foreground">{step === 1 ? "Novo custo = custo atual × nova cotação ÷ cotação base. Custos não cadastrados continuarão sem valor." : "Cartão e Pix recebem o mesmo fator cambial. O desconto Pix atual é preservado, sujeito ao arredondamento de centavos. Produtos com variações terão os preços sincronizados pelas variações, sem reajuste duplicado."}</p>
              <div className="min-h-0 overflow-auto rounded-lg border">
                <Table>
                  <TableHeader><TableRow><TableHead>Produto / Variação</TableHead>{step === 1 ? <><TableHead>Custo atual</TableHead><TableHead>Novo custo</TableHead></> : <><TableHead>Cartão atual → novo</TableHead><TableHead>Pix atual → novo</TableHead></>}</TableRow></TableHeader>
                  <TableBody>{rows.slice(page * 15, (page + 1) * 15).map(row => <TableRow key={`${row.type}-${row.id}`}>
                    <TableCell className="min-w-48 text-xs"><span className={cn(row.type === "product" && "font-semibold")}>{row.name}</span>{row.has_variants && <span className="block text-muted-foreground">Produto com variações</span>}</TableCell>
                    {step === 1 ? <><TableCell className="whitespace-nowrap">{amount(row.cost_price)}</TableCell><TableCell className="whitespace-nowrap font-semibold">{newAmount(row.cost_price, factor)}</TableCell></> : <><TableCell className="whitespace-nowrap">{amount(row.price)} → <strong>{newAmount(row.price, factor)}</strong></TableCell><TableCell className="whitespace-nowrap">{amount(row.pix_price)} → <strong>{newAmount(row.pix_price, factor)}</strong></TableCell></>}
                  </TableRow>)}</TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs"><span>{rows.length} registros · Página {page + 1} de {pageCount}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button><Button size="sm" variant="outline" disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>Próxima</Button></div></div>
            </>
          ) : (
            <div className="space-y-4 overflow-auto">
              <div className="rounded-lg border p-4 text-sm space-y-2">
                <p><strong>{preview?.rows.filter(row => row.type === "product").length} produtos</strong> e <strong>{preview?.rows.filter(row => row.type === "variant").length} variações</strong> serão processados, inclusive itens fora da busca e inativos.</p>
                <p>Custo, cartão e Pix: <strong>{percent > 0 ? "+" : ""}{percent.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%</strong>.</p>
                <p>Nova cotação base salva: <strong>{formatCost(reviewRates.target)}</strong>.</p>
                <p className="text-muted-foreground">Valores serão arredondados para 2 casas decimais. Campos de custo ou Pix não cadastrados permanecem sem valor. Tudo será aplicado em uma única transação.</p>
              </div>
              <div className="flex items-start gap-2"><Checkbox id="confirm-exchange" checked={confirmed} disabled={applyMutation.isPending} onCheckedChange={value => setConfirmed(value === true)} /><Label htmlFor="confirm-exchange" className="leading-relaxed">Revisei os custos e os preços de cartão/Pix e autorizo o reajuste de todo o catálogo.</Label></div>
            </div>
          )}
          <div className="mt-auto flex flex-wrap justify-between gap-2 border-t pt-4">
            <Button variant="outline" disabled={applyMutation.isPending} onClick={() => step === 1 ? setPreview(null) : changeStep(step - 1)}>{step === 1 ? "Voltar à cotação" : "Voltar"}</Button>
            {step < 3 ? <Button onClick={() => changeStep(step + 1)}>{step === 1 ? "Revisar cartão e Pix" : "Ir para confirmação"}<ArrowRight className="ml-2 h-4 w-4" /></Button> : <Button className="bg-orange-600 hover:bg-orange-700" disabled={!confirmed || applyMutation.isPending} onClick={() => applyMutation.mutate()}>{applyMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmar e aplicar tudo</Button>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
