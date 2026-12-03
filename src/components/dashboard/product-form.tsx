import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "../ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "../ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "../ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CategoryForm } from "./category-form";
import { PlusCircle, Layers, Copy, RefreshCw, Loader2, ListChecks, CheckSquare, Link2 } from "lucide-react";
import { useEffect, useState, useMemo, useRef } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { showSuccess, showError } from "@/utils/toast";
import { ImageUploader } from "./ImageUploader";
import { Switch } from "../ui/switch";
import { ProductVariantManager } from "./ProductVariantManager";
import { Separator } from "../ui/separator";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { SearchableCombobox } from "./products/SearchableCombobox";

const formSchema = z.object({
  id: z.number().optional(),
  sku: z.string().optional(),
  name: z.string().min(2, "O nome é obrigatório."),
  description: z.string().optional(),
  price: z.coerce.number().min(0, "O preço deve ser zero ou positivo."),
  pix_price: z.coerce.number().min(0, "O preço Pix deve ser zero ou positivo.").optional(),
  cost_price: z.coerce.number().min(0, "O preço de custo não pode ser negativo.").optional(),
  stock_quantity: z.coerce.number().int().min(0, "O estoque não pode ser negativo."),
  category: z.string().optional(),
  brand: z.string().optional(),
  image_url: z.string().url("URL da imagem inválida.").optional().or(z.literal('')),
  is_visible: z.boolean().default(true),
});

type ProductFormValues = z.infer<typeof formSchema>;

interface ProductFormProps {
  onSubmit: (values: ProductFormValues, variantsToClone?: any[], subCategoryIds?: number[]) => void;
  isSubmitting: boolean;
  categories: { id: number; name: string }[];
  isLoadingCategories: boolean;
  subCategories: { id: number; name: string; category_id: number }[];
  isLoadingSubCategories: boolean;
  brands: { id: number; name: string }[];
  isLoadingBrands: boolean;
  initialData?: ProductFormValues & { is_visible?: boolean };
  existingProducts?: any[]; 
}

const generateRandomSku = () => {
  const randomStr = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `PROD-${randomStr}`;
};

export const ProductForm = ({
  onSubmit,
  isSubmitting,
  categories,
  isLoadingCategories,
  subCategories,
  isLoadingSubCategories,
  brands,
  isLoadingBrands,
  initialData,
  existingProducts = [],
}: ProductFormProps) => {
  const queryClient = useQueryClient();
  const [selectedSubIds, setSelectedSubIds] = useState<number[]>([]);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [variantsToClone, setVariantsToClone] = useState<any[]>([]);
  const [isCloning, setIsCloning] = useState(false);
  const [selectedCloneLabel, setSelectedCloneLabel] = useState("");
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: initialData || {
      sku: generateRandomSku(),
      name: "",
      description: "",
      price: 0,
      pix_price: 0,
      cost_price: 0,
      stock_quantity: 0,
      category: "",
      brand: "",
      image_url: "",
      is_visible: true,
    },
  });

  const selectedCategoryName = form.watch("category");
  const productId = initialData?.id;

  const currentPrice = form.watch("price");
  const currentPixPrice = form.watch("pix_price");
  const currentCostPrice = form.watch("cost_price");

  // Definição da variável hasVariants através de useQuery
  const { data: variants } = useQuery({
    queryKey: ["productVariants", productId],
    queryFn: async () => {
      if (!productId) return [];
      const { data } = await supabase.from("product_variants").select("id").eq("product_id", productId);
      return data || [];
    },
    enabled: !!productId,
  });

  const hasVariants = !!(variants && variants.length > 0);

  // Busca as subcategorias já vinculadas ao produto
  const { data: linkedSubs } = useQuery({
    queryKey: ["linkedSubCategories", productId],
    queryFn: async () => {
      if (!productId) return [];
      const { data } = await supabase.from("product_sub_categories").select("sub_category_id").eq("product_id", productId);
      return data?.map(d => d.sub_category_id) || [];
    },
    enabled: !!productId,
  });

  useEffect(() => {
    if (linkedSubs) setSelectedSubIds(linkedSubs);
  }, [linkedSubs]);

  const prevProductId = useRef(initialData?.id);
  useEffect(() => {
    if (initialData && initialData.id !== prevProductId.current) {
      prevProductId.current = initialData.id;
      form.reset(initialData);
    } else if (initialData && prevProductId.current === undefined) {
      prevProductId.current = initialData.id;
      form.reset(initialData);
    }
  }, [initialData?.id]);

  // Filtra subcategorias com base no nome da categoria selecionada (Case Insensitive e Trim)
  const filteredSubCategories = useMemo(() => {
    if (!selectedCategoryName || !categories.length || !subCategories.length) return [];
    
    const normalizedSelected = selectedCategoryName.toLowerCase().replace(/\s/g, '');
    const cat = categories.find(c => c.name.toLowerCase().replace(/\s/g, '') === normalizedSelected);
    
    if (!cat) return [];
    return subCategories.filter(sc => sc.category_id === cat.id);
  }, [selectedCategoryName, categories, subCategories]);

  const addCategoryMutation = useMutation({
    mutationFn: async (newCategory: { name: string }) => {
      const { error } = await supabase.from("categories").insert([newCategory]).select();
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      showSuccess("Categoria adicionada!");
      setIsCategoryModalOpen(false);
    },
    onError: (error) => showError(error.message),
  });

  const handleSubToggle = (id: number) => {
    setSelectedSubIds(prev => {
      const safePrev = Array.isArray(prev) ? prev : [];
      if (safePrev.includes(id)) {
        return safePrev.filter(sid => sid !== id);
      }
      return [...safePrev, id];
    });
  };

  const handleRegenerateSku = () => {
    form.setValue("sku", generateRandomSku());
  };

  const handleInsertLink = () => {
    const textarea = descriptionRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const currentValue = form.getValues("description") || "";

    if (start === end) {
      showError("Selecione um trecho do texto para transformar em link.");
      return;
    }

    const selectedText = currentValue.substring(start, end);
    const url = window.prompt("Cole o link de destino (ex: https://exemplo.com):", "https://");
    if (!url) return;

    const newValue = `${currentValue.substring(0, start)}[${selectedText}](${url})${currentValue.substring(end)}`;
    form.setValue("description", newValue, { shouldDirty: true });

    setTimeout(() => textarea.focus(), 0);
  };

  const handleCloneProduct = async (productIdStr: string) => {
    setIsCloning(true);
    const productToClone = existingProducts.find(p => String(p.id) === productIdStr);
    
    if (productToClone) {
        const { data: fullVariants } = await supabase
            .from("admin_product_variants")
            .select("*")
            .eq("product_id", productIdStr);
        
        if (fullVariants && fullVariants.length > 0) {
            setVariantsToClone(fullVariants);
        } else {
            setVariantsToClone([]);
        }

        const { id, created_at, updated_at, variants: v, variant_prices, variant_costs, ...cloneData } = productToClone;
        
        form.reset({
            ...cloneData,
            name: `${cloneData.name} (Cópia)`,
            sku: generateRandomSku(), 
            stock_quantity: 0, 
            is_visible: cloneData.is_visible ?? true,
        });
        
        showSuccess(`Dados copiados! ${fullVariants?.length || 0} variações incluídas.`);
    }
    setIsCloning(false);
  };

  return (
    <div className="space-y-4 md:space-y-6">
      {!initialData && existingProducts.length > 0 && (
        <div className="bg-primary/5 p-3 md:p-4 rounded-xl border border-primary/10 flex flex-col sm:flex-row items-center gap-3 md:gap-4 animate-in fade-in slide-in-from-top-4 duration-500">
            <div className="flex items-center gap-3 w-full sm:w-auto">
                <div className="bg-primary/10 p-2 rounded-lg text-primary shrink-0">
                    {isCloning ? <Loader2 className="h-5 w-5 animate-spin" /> : <Copy className="h-5 w-5" />}
                </div>
                <div>
                    <p className="text-sm font-bold text-primary">Clonar Produto Existente</p>
                    <p className="text-[10px] text-muted-foreground uppercase font-medium">Os dados e variações serão copiados</p>
                </div>
            </div>
            <div className="flex-1 w-full">
                <SearchableCombobox
                    options={existingProducts.map(p => ({
                        value: String(p.id),
                        label: `${p.name}${p.brand ? ` (${p.brand})` : ''}`,
                    }))}
                    displayLabel={selectedCloneLabel}
                    onSelect={(val, label) => {
                        setSelectedCloneLabel(label);
                        handleCloneProduct(val);
                    }}
                    placeholder="Selecione um produto para copiar..."
                    searchPlaceholder="Pesquisar produto..."
                    emptyMessage="Nenhum produto encontrado."
                    disabled={isCloning}
                    className="bg-white"
                />
            </div>
        </div>
      )}

      {variantsToClone.length > 0 && !initialData && (
          <div className="bg-blue-50 border border-blue-100 p-3 rounded-lg flex items-center gap-2 text-sm text-blue-700">
              <Layers className="h-4 w-4 shrink-0" />
              <span>Este produto será criado com <strong>{variantsToClone.length} variações</strong> copiadas (estoque zerado).</span>
          </div>
      )}

      <Form {...form}>
        <form onSubmit={form.handleSubmit((values) => onSubmit(values, variantsToClone, selectedSubIds))} className="space-y-4 md:space-y-6">

          {/* Nome + SKU */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
              <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                  <FormItem>
                  <FormLabel className="text-xs font-bold uppercase text-gray-500">Nome Principal</FormLabel>
                  <FormControl><Input placeholder="Ex: Juice Zomo" {...field} className="h-11" /></FormControl>
                  <FormMessage />
                  </FormItem>
              )}
              />
              <FormField
                control={form.control}
                name="sku"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-bold uppercase text-gray-500">SKU</FormLabel>
                    <div className="flex gap-2">
                      <FormControl>
                        <Input placeholder="Gerado Automático" {...field} className="h-11" />
                      </FormControl>
                      <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" onClick={handleRegenerateSku} title="Gerar novo código">
                        <RefreshCw className="h-4 w-4" />
                      </Button>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
          </div>

          {/* Marca + Categoria */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
              <FormField
              control={form.control}
              name="brand"
              render={({ field }) => (
                  <FormItem>
                  <FormLabel className="text-xs font-bold uppercase text-gray-500">Marca</FormLabel>
                  <FormControl>
                    <SearchableCombobox
                        options={[
                            { value: "__none", label: "Sem Marca" },
                            ...brands.map((brand) => ({ value: brand.name, label: brand.name })),
                        ]}
                        value={field.value || "__none"}
                        onSelect={(val) => field.onChange(val === '__none' ? '' : val)}
                        placeholder="Selecione"
                        searchPlaceholder="Pesquisar marca..."
                        emptyMessage="Nenhuma marca encontrada."
                        disabled={isLoadingBrands}
                    />
                  </FormControl>
                  <FormMessage />
                  </FormItem>
              )}
              />
              
              <FormField
                control={form.control}
                name="category"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-bold uppercase text-gray-500">Categoria Principal</FormLabel>
                    <div className="flex items-center gap-2">
                      <Select onValueChange={(value) => { field.onChange(value === '__none' ? '' : value); }} value={field.value} disabled={isLoadingCategories}>
                          <FormControl><SelectTrigger className="h-11"><SelectValue placeholder="Selecione" /></SelectTrigger></FormControl>
                        <SelectContent>
                            <SelectItem value="__none">Sem Categoria</SelectItem>
                            {categories.map((c) => (<SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>))}
                        </SelectContent>
                      </Select>
                      <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" onClick={() => setIsCategoryModalOpen(true)}><PlusCircle className="h-4 w-4" /></Button>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
          </div>

          {/* Sub-categorias */}
          <div className="space-y-3 bg-slate-50 p-3 md:p-4 rounded-xl border">
            <Label className="flex items-center gap-2 text-primary font-bold text-sm">
                <ListChecks className="w-4 h-4" /> Sub-categorias vinculadas
            </Label>
            {!selectedCategoryName ? (
                <p className="text-xs text-muted-foreground italic">Selecione uma categoria principal primeiro.</p>
            ) : filteredSubCategories.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                    Nenhuma subcategoria para "{selectedCategoryName}".
                </p>
            ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {filteredSubCategories.map(sc => {
                        const isSelected = selectedSubIds.includes(sc.id);
                        return (
                            <div 
                                key={sc.id} 
                                className={`flex items-center space-x-2 p-2.5 rounded-lg border shadow-sm transition-all cursor-pointer ${isSelected ? 'bg-primary/5 border-primary' : 'bg-white hover:border-primary/50'}`}
                                onClick={(e) => { e.preventDefault(); handleSubToggle(sc.id); }}
                            >
                                <div className={`w-4 h-4 flex items-center justify-center rounded border shrink-0 ${isSelected ? 'bg-primary border-primary text-white' : 'border-gray-300 bg-white'}`}>
                                    {isSelected && <CheckSquare className="w-3 h-3" />}
                                </div>
                                <span className={`text-xs font-medium select-none leading-tight ${isSelected ? 'text-primary' : 'text-gray-700'}`}>
                                    {sc.name}
                                </span>
                            </div>
                        )
                    })}
                </div>
            )}
          </div>

          {/* Descrição */}
          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center justify-between">
                  <FormLabel className="text-xs font-bold uppercase text-gray-500">Descrição Curta</FormLabel>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                    onClick={handleInsertLink}
                  >
                    <Link2 className="h-3.5 w-3.5" /> Criar Link
                  </Button>
                </div>
                <FormControl>
                  <Textarea
                    placeholder="Detalhes gerais..."
                    {...field}
                    ref={(el) => {
                      field.ref(el);
                      descriptionRef.current = el;
                    }}
                    className="resize-y min-h-[180px]"
                    rows={8}
                  />
                </FormControl>
                <p className="text-[10px] text-muted-foreground">
                  Dica: selecione um trecho do texto e clique em "Criar Link" para transformá-lo em um link clicável (fica azul para o cliente).
                </p>
                <FormMessage />
              </FormItem>
            )}
          />

          <Separator />

          {/* Valores */}
          <div className="bg-gray-50 p-3 md:p-4 rounded-xl border space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase text-gray-500">Valores Padrão / Base</p>
                {(hasVariants || variantsToClone.length > 0) && (
                    <Badge variant="secondary" className="text-[10px]">Padrão para novas variações</Badge>
                )}
              </div>
              {/* Grid 2x2 no mobile, 4 colunas no desktop */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <FormField
                      control={form.control}
                      name="price"
                      render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-bold text-gray-600">💳 Venda</FormLabel>
                        <FormControl><Input type="number" step="0.01" {...field} className="h-11 font-bold" /></FormControl>
                      </FormItem>
                      )}
                  />
                  <FormField
                      control={form.control}
                      name="pix_price"
                      render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-bold text-green-600">⚡ Pix</FormLabel>
                        <FormControl><Input type="number" step="0.01" {...field} className="h-11 font-bold text-green-700" /></FormControl>
                      </FormItem>
                      )}
                  />
                  <FormField
                      control={form.control}
                      name="cost_price"
                      render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-bold text-gray-600">📦 Custo</FormLabel>
                        <FormControl><Input type="number" step="0.01" {...field} className="h-11" /></FormControl>
                      </FormItem>
                      )}
                  />
                  <FormField
                      control={form.control}
                      name="stock_quantity"
                      render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs font-bold text-gray-600">🏷 Estoque</FormLabel>
                        <FormControl>
                            <Input 
                                type="number" 
                                {...field} 
                                disabled={hasVariants} 
                                className={`h-11 ${hasVariants ? "bg-gray-100 opacity-50" : ""}`}
                            />
                        </FormControl>
                        {hasVariants && <span className="text-[10px] text-muted-foreground">Por variação</span>}
                      </FormItem>
                      )}
                  />
              </div>
          </div>

          {/* Variações */}
          <div className="border-t pt-4 md:pt-6">
              <h4 className="text-sm font-bold flex items-center gap-2 mb-3 md:mb-4 text-primary">
                <Layers className="w-4 h-4" /> Configurações de Variações
              </h4>
              
              {!initialData ? (
                  <div className="p-4 bg-gray-50 border rounded-lg text-center text-sm text-muted-foreground">
                      {variantsToClone.length > 0 
                        ? "As variações do produto original serão copiadas ao salvar." 
                        : "Salve o produto primeiro para gerenciar variações manualmente."}
                  </div>
              ) : (
                  <ProductVariantManager 
                    productId={productId} 
                    basePrice={currentPrice}
                    basePixPrice={currentPixPrice || 0}
                    baseCostPrice={currentCostPrice || 0}
                  />
              )}
          </div>

          {/* Imagem */}
          <FormField
            control={form.control}
            name="image_url"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs font-bold uppercase text-gray-500">Imagem Principal</FormLabel>
                <ImageUploader key={`img-${initialData?.id ?? 'new'}`} onUploadSuccess={(url) => field.onChange(url)} initialUrl={field.value} />
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Visibilidade */}
          <FormField
            control={form.control}
            name="is_visible"
            render={({ field }) => (
              <FormItem className="flex flex-row items-center justify-between rounded-xl border p-4 shadow-sm bg-white">
                <div>
                  <FormLabel className="text-sm font-bold">Produto Visível no Site</FormLabel>
                  <p className="text-xs text-muted-foreground mt-0.5">Aparece no catálogo para clientes</p>
                </div>
                <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
              </FormItem>
            )}
          />

          {/* Botão salvar — sticky no mobile */}
          <div className="sticky bottom-0 bg-white pt-3 pb-2 -mx-4 px-4 md:static md:mx-0 md:px-0 md:pb-0 md:pt-0 border-t md:border-none">
            <Button type="submit" disabled={isSubmitting} className="w-full h-12 text-base font-bold rounded-xl shadow-md">
              {isSubmitting ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Salvando...</>
              ) : (
                initialData ? "✅ Atualizar Cadastro" : "✅ Criar Produto"
              )}
            </Button>
          </div>
        </form>
      </Form>

      <Dialog open={isCategoryModalOpen} onOpenChange={setIsCategoryModalOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nova Categoria</DialogTitle></DialogHeader>
          <CategoryForm 
            onSubmit={(v) => addCategoryMutation.mutate({ name: v.name })} 
            isSubmitting={addCategoryMutation.isPending} 
          />
        </DialogContent>
      </Dialog>
    </div>
  );
};