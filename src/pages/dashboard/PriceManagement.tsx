"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DollarSign, Save, Search, QrCode, CreditCard, ChevronDown, ChevronRight, Package, Percent, Zap, Loader2, Palette } from "lucide-react";
import { useState } from "react";
import { showSuccess, showError } from "@/utils/toast";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { sortVariantsBySpecification } from "@/utils/variantSort";
import { PriceCostSummary, formatCost } from "@/components/dashboard/PriceCostSummary";
import { CatalogExchangeAdjustment } from "@/components/dashboard/CatalogExchangeAdjustment";

const PriceManagementPage = () => {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedProducts, setExpandedProducts] = useState<Record<number, boolean>>({});
  const [bulkPercent, setBulkPercent] = useState<string>("10");

  const baseRateQuery = useQuery({
    queryKey: ["priceManagementBaseRate"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings").select("value").eq("key", "price_base_dollar_rate").single();
      if (error) throw error;
      const rate = Number(data.value);
      if (!Number.isFinite(rate) || rate <= 0) throw new Error("Cotação base inválida");
      return rate;
    },
  });

  const dollarQuery = useQuery({
    queryKey: ["priceManagementDollar"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("get-dollar-rate");
      if (error) throw error;
      if (!data || !Number.isFinite(data.rate) || data.rate <= 0 || !Number.isFinite(Date.parse(data.quotedAt))) {
        throw new Error("Cotação inválida");
      }
      return data as { rate: number; quotedAt: string; source: string };
    },
    staleTime: 60_000,
    refetchInterval: 300_000,
    retry: 1,
  });

  const { data: products, isLoading } = useQuery({
    queryKey: ["priceManagementProducts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_products")
        .select(`
          id, name, price, pix_price, cost_price, brand, category,
          product_variants:admin_product_variants(id, flavor_id, volume_ml, color, price, pix_price, cost_price, flavors(name))
        `)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  const updatePriceMutation = useMutation({
    mutationFn: async ({ id, type, field, value }: { id: any, type: 'product' | 'variant', field: 'price' | 'pix_price', value: number }) => {
      const table = type === 'product' ? 'products' : 'product_variants';
      const { error } = await supabase
        .from(table)
        .update({ [field]: value })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["priceManagementProducts"] });
      showSuccess("Preço atualizado!");
    },
    onError: (err: any) => showError(`Erro: ${err.message}`),
  });

  const bulkUpdateMutation = useMutation({
    mutationFn: async (percent: number) => {
        const { data: prods } = await supabase.from("products").select("id, price");
        const { data: vars } = await supabase.from("product_variants").select("id, price");

        const factor = 1 - (percent / 100);

        if (prods) {
            for (const p of prods) {
                const newPix = parseFloat((p.price * factor).toFixed(2));
                await supabase.from("products").update({ pix_price: newPix }).eq("id", p.id);
            }
        }

        if (vars) {
            for (const v of vars) {
                const newPix = parseFloat((v.price * factor).toFixed(2));
                await supabase.from("product_variants").update({ pix_price: newPix }).eq("id", v.id);
            }
        }
    },
    onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["priceManagementProducts"] });
        showSuccess("Desconto aplicado a todo o catálogo!");
    },
    onError: (err: any) => showError(err.message),
  });

  const handleBlur = (id: any, type: 'product' | 'variant', field: 'price' | 'pix_price', originalValue: number, newValue: string) => {
    const value = parseFloat(newValue.replace(',', '.'));
    if (isNaN(value) || value === originalValue) return;
    updatePriceMutation.mutate({ id, type, field, value });
  };

  const handlePercentBlur = (id: any, type: 'product' | 'variant', price: number, currentPixPrice: number, percentValue: string) => {
    const percent = parseFloat(percentValue.replace(',', '.'));
    if (isNaN(percent) || price <= 0) return;
    
    const newPixPrice = price * (1 - (percent / 100));
    if (newPixPrice.toFixed(2) === currentPixPrice?.toFixed(2)) return;

    updatePriceMutation.mutate({ id, type, field: 'pix_price', value: parseFloat(newPixPrice.toFixed(2)) });
  };

  const calculatePercent = (price: number, pixPrice: number | null) => {
    if (!price || !pixPrice || price <= 0) return "0";
    const diff = price - pixPrice;
    return ((diff / price) * 100).toFixed(0);
  };

  const filteredProducts = products?.filter(p => 
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    p.brand?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <DollarSign className="h-8 w-8 text-green-600" /> Gestão de Preços
          </h1>
          <p className="text-muted-foreground text-sm">Ajuste os valores de venda e descontos Pix.</p>
        </div>
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Buscar produto ou marca..." className="pl-10" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
        </div>
      </div>

      <Card className="border-blue-200 bg-blue-50/30">
        <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="font-semibold">Dólar base salvo: {baseRateQuery.data ? formatCost(baseRateQuery.data) : baseRateQuery.isPending ? "Carregando..." : "Indisponível"} <span className="mx-2 text-muted-foreground">·</span> Mercado: {dollarQuery.data ? formatCost(dollarQuery.data.rate) : dollarQuery.isPending ? "Consultando..." : "Indisponível"}</p>
            {dollarQuery.data && <p className="text-xs text-muted-foreground">{dollarQuery.data.source} · Cotação de {new Date(dollarQuery.data.quotedAt).toLocaleString("pt-BR")}</p>}
            {dollarQuery.isError && <p role="alert" className="text-xs text-red-600">Não foi possível atualizar a cotação.{dollarQuery.data ? " Exibindo a última consulta; confira a data acima." : " Tente novamente."}</p>}
            {baseRateQuery.isError && <p role="alert" className="text-xs text-red-600">Não foi possível carregar a cotação base. O reajuste exige acesso de administrador ou gerente geral. <Button size="sm" variant="ghost" onClick={() => baseRateQuery.refetch()}>Tentar novamente</Button></p>}
            <p className="text-xs text-muted-foreground">Custo estimado = custo base × dólar de mercado ÷ cotação base salva. A consulta não altera preços automaticamente; use o ajuste em massa para aplicar. Consulta automática a cada 5 minutos.</p>
          </div>
          <Button variant="outline" onClick={() => dollarQuery.refetch()} disabled={dollarQuery.isFetching} className="shrink-0">
            {dollarQuery.isFetching && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Atualizar cotação
          </Button>
        </CardContent>
      </Card>

      <CatalogExchangeAdjustment baseRate={baseRateQuery.data} marketRate={dollarQuery.data?.rate} disabled={!baseRateQuery.data || isLoading || bulkUpdateMutation.isPending || updatePriceMutation.isPending} />

      <Card className="border-orange-200 bg-orange-50/30">
          <CardContent className="p-4 flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                  <div className="p-2 bg-orange-100 rounded-lg text-orange-600"><Zap className="h-5 w-5" /></div>
                  <div><p className="font-bold text-orange-900">Desconto Pix em Massa</p><p className="text-xs text-orange-700">Defina o desconto Pix padrão para a loja inteira.</p></div>
              </div>
              <div className="flex items-center gap-3 w-full md:w-auto">
                  <div className="flex items-center gap-2 bg-white border rounded-lg px-3 py-1 shadow-sm"><Percent className="h-4 w-4 text-orange-500" /><Input type="number" value={bulkPercent} onChange={(e) => setBulkPercent(e.target.value)} className="w-16 border-none focus-visible:ring-0 h-8 font-bold p-0 text-center" /></div>
                  <Button onClick={() => { if(confirm(`Isso vai recalcular o preço Pix de TODOS os itens para ${bulkPercent}% de desconto?`)) bulkUpdateMutation.mutate(parseFloat(bulkPercent)); }} disabled={bulkUpdateMutation.isPending} className="bg-orange-600 hover:bg-orange-700 font-bold h-10 px-6">{bulkUpdateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Aplicar em Tudo</Button>
              </div>
          </CardContent>
      </Card>

      <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
        <Table>
          <TableHeader className="bg-gray-50">
            <TableRow>
              <TableHead className="w-10"></TableHead>
              <TableHead>Produto / Variação</TableHead>
              <TableHead className="min-w-72">Custo de compra / Câmbio</TableHead>
              <TableHead className="w-40">Preço Normal</TableHead>
              <TableHead className="w-32">Desconto %</TableHead>
              <TableHead className="w-40 text-green-600">Preço Pix</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? Array.from({ length: 5 }).map((_, i) => (<TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-10 w-full" /></TableCell></TableRow>)) :
             filteredProducts?.map((product) => {
              const hasVariants = product.product_variants && product.product_variants.length > 0;
              // Aplicar ordenação alfabética por especificação nas variações
              const sortedVariants = hasVariants ? sortVariantsBySpecification(product.product_variants) : [];
              return (
                <>
                  <TableRow key={product.id} className={cn(hasVariants && "bg-gray-50/30")}>
                    <TableCell>{hasVariants && <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setExpandedProducts(p => ({...p, [product.id]: !p[product.id]}))}>{expandedProducts[product.id] ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</Button>}</TableCell>
                    <TableCell><div className="flex flex-col"><span className="font-bold text-sm">{product.name}</span><span className="text-[10px] text-muted-foreground uppercase">{product.brand || 'Sem Marca'}</span></div></TableCell>
                    <TableCell>{hasVariants ? <span className="text-xs text-muted-foreground">Consulte o custo de cada variação abaixo.</span> : <PriceCostSummary cost={product.cost_price} baseRate={baseRateQuery.data} marketRate={dollarQuery.data?.rate} />}</TableCell>
                    <TableCell><div className="relative"><span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span><Input key={`price-${product.id}-${product.price}`} defaultValue={product.price?.toFixed(2)} onBlur={(e) => handleBlur(product.id, 'product', 'price', product.price, e.target.value)} className="pl-8 h-8 text-sm font-medium" disabled={hasVariants} /></div></TableCell>
                    <TableCell>{!hasVariants ? (<div className="relative"><Input key={`pct-${product.id}-${product.pix_price}`} defaultValue={calculatePercent(product.price, product.pix_price)} onBlur={(e) => handlePercentBlur(product.id, 'product', product.price, product.pix_price || 0, e.target.value)} className="pr-6 h-8 text-sm text-center font-bold text-orange-600" /><span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span></div>) : (<Badge variant="secondary" className="text-[9px] w-full justify-center">Variações</Badge>)}</TableCell>
                    <TableCell><div className="relative"><span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span><Input key={`pix-${product.id}-${product.pix_price}`} defaultValue={product.pix_price?.toFixed(2)} onBlur={(e) => handleBlur(product.id, 'product', 'pix_price', product.pix_price || 0, e.target.value)} className="pl-8 h-8 text-sm font-bold text-green-700 border-green-200 bg-green-50/30" disabled={hasVariants} /></div></TableCell>
                  </TableRow>
                  {expandedProducts[product.id] && hasVariants && sortedVariants.map((v: any) => (
                    <TableRow key={v.id} className="bg-white">
                      <TableCell></TableCell>
                      <TableCell className="pl-8"><div className="flex flex-wrap gap-2 text-xs text-muted-foreground items-center"><Package className="h-3 w-3" /><span className="font-bold">{v.flavors?.name || "Padrão"}</span>{v.color && <span className="flex items-center gap-1 opacity-70"><Palette className="w-2.5 h-2.5" /> {v.color}</span>}{v.volume_ml && <span className="opacity-70">{v.volume_ml}ml</span>}</div></TableCell>
                      <TableCell><PriceCostSummary cost={v.cost_price} baseRate={baseRateQuery.data} marketRate={dollarQuery.data?.rate} /></TableCell>
                      <TableCell><div className="relative"><span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">R$</span><Input key={`v-price-${v.id}-${v.price}`} defaultValue={v.price?.toFixed(2)} onBlur={(e) => handleBlur(v.id, 'variant', 'price', v.price, e.target.value)} className="pl-8 h-7 text-xs border-dashed" /></div></TableCell>
                      <TableCell><div className="relative"><Input key={`v-pct-${v.id}-${v.pix_price}`} defaultValue={calculatePercent(v.price, v.pix_price)} onBlur={(e) => handlePercentBlur(v.id, 'variant', v.price, v.pix_price || 0, e.target.value)} className="pr-5 h-7 text-xs text-center border-dashed text-orange-600" /><span className="absolute right-1 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">%</span></div></TableCell>
                      <TableCell><div className="relative"><span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">R$</span><Input key={`v-pix-${v.id}-${v.pix_price}`} defaultValue={v.pix_price?.toFixed(2)} onBlur={(e) => handleBlur(v.id, 'variant', 'pix_price', v.pix_price || 0, e.target.value)} className="pl-8 h-7 text-xs font-bold text-green-600 border-dashed border-green-100" /></div></TableCell>
                    </TableRow>
                  ))}
                </>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

export default PriceManagementPage;