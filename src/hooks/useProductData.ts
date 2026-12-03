import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { showSuccess, showError } from "@/utils/toast";

export interface ProductFilterVariant {
  flavors: { name: string } | { name: string }[] | null;
  volume_ml: number | null;
  color: string | null;
  ohms: number | null;
  size: string | null;
}

// Definição local se não estiver global
export interface ExtendedProduct {
  id: number;
  sku: string;
  name: string;
  description: string | null;
  price: number;
  pix_price: number | null;
  cost_price: number | null;
  stock_quantity: number;
  category: string | null;
  sub_category: string | null;
  sub_category_names?: string[]; // todas as sub-cats via tabela relacional
  brand: string | null;
  image_url: string | null;
  is_visible: boolean;
  variant_prices?: number[];
  variant_costs?: (number | null)[];
  variant_stock_total?: number;
  has_variants?: boolean;
  allocated_in_kits?: number;
  created_at: string;
  flavor_names?: string | null;
  variants?: ProductFilterVariant[];
}

export const useProductData = () => {
  const queryClient = useQueryClient();

  const fetchProducts = async () => {
    const { data, error } = await supabase
      .from("admin_products")
      .select(`
          *,
          variants:admin_product_variants(
              id,
              sku,
              price,
              pix_price,
              cost_price,
              stock_quantity,
              flavor_id,
              volume_ml,
              ohms,
              size,
              color,
              flavors (name)
          ),
          product_sub_categories(
              sub_category_id,
              sub_categories(name)
          ),
          promotion_items (
              quantity,
              promotions (
                  id,
                  name,
                  is_active,
                  stock_quantity
              )
          )
      `)
      .order("created_at", { ascending: false });
    
    if (error) throw new Error(error.message);
    
    return data.map((p: any) => {
      const variantsList = Array.isArray(p.variants) ? p.variants : [];
      const promotionItems = p.promotion_items || [];
      let allocated = 0;
      
      promotionItems.forEach((item: any) => {
          const promo = Array.isArray(item.promotions) ? item.promotions[0] : item.promotions;
          if (promo && promo.stock_quantity > 0) {
              allocated += (item.quantity * promo.stock_quantity);
          }
      });

      const variantStockTotal = variantsList.reduce((acc: number, v: any) => acc + (Number(v.stock_quantity) || 0), 0);

      const subCategoryNames: string[] = (p.product_sub_categories ?? [])
        .map((psc: any) => psc.sub_categories?.name)
        .filter(Boolean);

      return {
          ...p,
          variant_prices: variantsList.map((v: any) => v.price),
          variant_costs: variantsList.map((v: any) => v.cost_price),
          variant_stock_total: variantStockTotal,
          has_variants: variantsList.length > 0,
          allocated_in_kits: allocated,
          sub_category_names: subCategoryNames,
          variants: variantsList
      };
    }) as ExtendedProduct[];
  };

  const { data: products, isLoading: isLoadingProducts } = useQuery({
    queryKey: ["products"],
    queryFn: fetchProducts,
    refetchOnWindowFocus: false,
  });

  const { data: categories } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
        const { data, error } = await supabase.from("categories").select("id, name").order("name");
        if (error) throw error;
        return data;
    },
  });

  const { data: subCategories } = useQuery({
    queryKey: ["sub_categories"],
    queryFn: async () => {
        const { data, error } = await supabase.from("sub_categories").select("id, name, category_id").order("name");
        if (error) throw error;
        return data;
    },
    staleTime: 0,
  });

  const { data: brands, isLoading: isLoadingBrands } = useQuery({
    queryKey: ["brands"],
    queryFn: async () => {
        const { data, error } = await supabase.from("brands").select("id, name, image_url").order("name");
        if (error) throw error;
        return data;
    },
  });

  const addProductMutation = useMutation({
    mutationFn: async ({ productData, variants }: { productData: any, variants?: any[] }) => {
      // 1. Criar Produto Base
      const { data: newProduct, error } = await supabase
        .from("products")
        .insert([productData])
        .select("id")
        .single();
      
      if (error) throw new Error(error.message);

      // 2. Clonar Variações (se houver)
      if (variants && variants.length > 0 && newProduct) {
        const variantsToInsert = variants.map(v => ({
          product_id: newProduct.id,
          flavor_id: v.flavor_id,
          volume_ml: v.volume_ml,
          color: v.color,
          ohms: v.ohms,
          size: v.size,
          // Gera novo SKU para evitar colisão
          sku: `VAR-${Math.random().toString(36).substring(2, 10).toUpperCase()}`,
          price: v.price,
          pix_price: v.pix_price,
          cost_price: v.cost_price,
          stock_quantity: 0, // Começa zerado por segurança na clonagem
          is_active: true
        }));

        const { error: varError } = await supabase
          .from("product_variants")
          .insert(variantsToInsert);
        
        if (varError) throw new Error(`Produto criado, mas erro ao clonar variações: ${varError.message}`);
      }

      return newProduct;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      showSuccess("Produto adicionado com sucesso!");
    },
    onError: (error) => showError(error.message),
  });

  const updateProductMutation = useMutation({
    mutationFn: async ({ productId, values }: { productId: number; values: any; }) => {
      const { error } = await supabase.from("products").update(values).eq("id", productId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      showSuccess("Produto atualizado!");
    },
    onError: (error) => showError(error.message),
  });

  const activateAllMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("products")
        .update({ is_visible: true })
        .not("id", "is", null); // Filtro genérico para afetar todos
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      showSuccess("Todos os produtos foram ativados!");
    },
    onError: (err: any) => showError(err.message),
  });

  const zeroStockMutation = useMutation({
    mutationFn: async () => {
      const { error: variantsError } = await supabase
        .from("product_variants")
        .update({ stock_quantity: 0 })
        .not("id", "is", null);
      if (variantsError) throw variantsError;

      const { error: productsError } = await supabase
        .from("products")
        .update({ stock_quantity: 0 })
        .not("id", "is", null);
      if (productsError) throw productsError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      showSuccess("Estoque zerado com sucesso!");
    },
    onError: (err: any) => showError(err.message),
  });

  // UPDATED: Using RPC for safe deletion
  const deleteMutation = useMutation({
    mutationFn: async (productId: number) => {
      const { error } = await supabase.rpc("admin_delete_product", { p_product_id: productId });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      showSuccess("Produto removido com sucesso!");
    },
    onError: (error) => {
      showError(`Erro ao remover produto: ${error.message}`);
    },
  });

  const bulkInsertMutation = useMutation({
    mutationFn: async (products: any[]) => {
      const { data, error } = await supabase.functions.invoke("bulk-product-upsert", { body: { products } });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (error) => {
      showError(`Erro ao processar: ${error.message}`);
    },
  });

  return {
    products,
    categories,
    subCategories,
    brands,
    isLoadingProducts,
    isLoadingBrands,
    addProductMutation,
    updateProductMutation,
    activateAllMutation,
    zeroStockMutation,
    deleteMutation,
    bulkInsertMutation
  };
};