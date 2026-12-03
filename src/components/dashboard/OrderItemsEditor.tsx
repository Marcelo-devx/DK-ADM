import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ProductCombobox, SelectableItem } from "@/components/dashboard/ProductCombobox";
import { Trash2, Plus, Package, Loader2, Save, RefreshCw, AlertTriangle } from "lucide-react";
import { showSuccess, showError } from "@/utils/toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";

interface OrderItem {
  id: number;
  order_id: number;
  item_id: number | null;
  item_type: string;
  quantity: number;
  price_at_purchase: number;
  name_at_purchase: string;
  image_url_at_purchase?: string | null;
  variant_id?: string | null;
}

interface EditableItem extends OrderItem {
  _originalQuantity: number; // to compute stock diff
  _originalPrice: number; // snapshot of last-saved price, used to detect pending changes
  _originalName: string; // snapshot of last-saved name, used to detect pending changes
}

interface NewItem {
  tempId: string;
  item_id: number | null;
  variant_id: string | null;
  item_type: string;
  quantity: number;
  price_at_purchase: number;
  name_at_purchase: string;
  selectedItem: SelectableItem | null;
  comboValue: string;
}

interface OrderItemsEditorProps {
  orderId: number;
  initialItems: OrderItem[];
  orderShippingCost: number;
  orderCouponDiscount: number;
  orderDonationAmount: number;
  onSaved: (newTotal: number) => void;
}

// ── Fetch price for a product/variant ──────────────────────────────────────
async function fetchItemPrice(item: SelectableItem): Promise<number> {
  const { data, error } = await supabase
    .from(item.variant_id ? "product_variants" : "products")
    .select("pix_price, price")
    .eq("id", item.variant_id ?? item.id)
    .single();
  if (error) throw new Error(`Não foi possível consultar o preço: ${error.message}`);
  return Number(data.pix_price ?? data.price ?? 0);
}

// ── Product search ─────────────────────────────────────────────────────────
const searchProducts = async (term: string): Promise<SelectableItem[]> => {
  const results: SelectableItem[] = [];

  // 1. Busca produtos pelo nome (ou todos se sem termo)
  let productQuery = supabase
    .from("admin_products")
    .select("id, name, stock_quantity, cost_price, price, pix_price")
    .eq("is_visible", true)
    .order("name", { ascending: true })
    .limit(40);

  if (term.trim()) {
    productQuery = productQuery.ilike("name", `%${term.trim()}%`);
  }

  const { data: products, error: prodError } = await productQuery;
  if (prodError || !products || products.length === 0) return results;

  const productIds = products.map((p: any) => p.id);
  const productMap = new Map(products.map((p: any) => [p.id, p]));

  // 2. Busca variantes desses produtos (incluindo flavor_id, volume_ml e nome do sabor)
  const { data: variants } = await supabase
    .from("admin_product_variants")
    .select("id, product_id, flavor_id, volume_ml, ohms, size, color, stock_quantity, cost_price, price, pix_price, flavors(name)")
    .in("product_id", productIds)
    .eq("is_active", true)
    .order("stock_quantity", { ascending: false });

  // 3. Agrupa variantes por produto
  const variantsByProduct = new Map<number, any[]>();
  if (variants) {
    for (const v of variants) {
      if (!variantsByProduct.has(v.product_id)) variantsByProduct.set(v.product_id, []);
      variantsByProduct.get(v.product_id)!.push(v);
    }
  }

  // 4. Monta lista: se produto tem variantes, lista cada variante; senão, lista o produto base
  for (const product of products) {
    const pvs = variantsByProduct.get(product.id);
    if (pvs && pvs.length > 0) {
      for (const v of pvs) {
        const flavorName = (v.flavors as any)?.name ?? null;
        const attrs = [
          flavorName,
          v.volume_ml ? `${v.volume_ml}ml` : null,
          v.color,
          v.ohms ? `${v.ohms}Ω` : null,
          v.size ? `Tam ${v.size}` : null,
        ]
          .filter((a) => a && String(a).trim() !== "")
          .join(" / ");
        const name = attrs ? `${product.name} — ${attrs}` : product.name;
        results.push({
          id: product.id,
          variant_id: v.id,
          name,
          stock_quantity: v.stock_quantity ?? 0,
          cost_price: v.cost_price ?? product.cost_price ?? null,
          is_variant: true,
          ohms: v.ohms,
          size: v.size,
          color: v.color,
        });
      }
    } else {
      results.push({
        id: product.id,
        variant_id: null,
        name: product.name,
        stock_quantity: product.stock_quantity ?? 0,
        cost_price: product.cost_price ?? null,
        is_variant: false,
      });
    }
  }

  return results;
};

// ── Component ──────────────────────────────────────────────────────────────
export function OrderItemsEditor(props: OrderItemsEditorProps) {
  const { data, isLoading, error, refetch } = useQuery<OrderItem[], Error>({
    queryKey: ["orderItemsEditor", props.orderId],
    queryFn: async () => {
      const { data: rows, error: fetchError } = await supabase
        .from("order_items")
        .select("*")
        .eq("order_id", props.orderId)
        .order("id");
      if (fetchError) throw new Error(fetchError.message);
      return rows;
    },
    refetchOnWindowFocus: false,
  });

  if (isLoading) return <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando produtos do pedido…</div>;
  if (error) return (
    <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <p>Não foi possível carregar os produtos. Nenhuma alteração pode ser salva.</p>
      <Button variant="outline" size="sm" onClick={() => refetch()}>Tentar novamente</Button>
    </div>
  );

  return <LoadedOrderItemsEditor key={JSON.stringify(data)} {...props} initialItems={data ?? []} />;
}

function LoadedOrderItemsEditor({
  orderId,
  initialItems,
  orderShippingCost,
  orderCouponDiscount,
  orderDonationAmount,
  onSaved,
}: OrderItemsEditorProps) {
  const queryClient = useQueryClient();

  const [items, setItems] = useState<EditableItem[]>(
    initialItems.map((it) => ({
      ...it,
      _originalQuantity: it.quantity,
      _originalPrice: it.price_at_purchase,
      _originalName: it.name_at_purchase,
    }))
  );
  const [newItems, setNewItems] = useState<NewItem[]>([]);
  const [deletedIds, setDeletedIds] = useState<Set<number>>(new Set());
  const [isSaving, setIsSaving] = useState(false);
  const [loadingPriceTempId, setLoadingPriceTempId] = useState<string | null>(null);

  const fmt = (val: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(val);

  // ── Existing items ────────────────────────────────────────────────────────
  const updateItem = (id: number, field: "quantity" | "price_at_purchase" | "name_at_purchase", value: any) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, [field]: value } : it)));
  };

  const markForDeletion = (id: number) =>
    setDeletedIds((prev) => new Set([...prev, id]));

  const unmarkForDeletion = (id: number) =>
    setDeletedIds((prev) => { const n = new Set(prev); n.delete(id); return n; });

  // ── New items ─────────────────────────────────────────────────────────────
  const addNewItem = () => {
    setNewItems((prev) => [
      ...prev,
      {
        tempId: `new_${Date.now()}_${Math.random()}`,
        item_id: null,
        variant_id: null,
        item_type: "product",
        quantity: 1,
        price_at_purchase: 0,
        name_at_purchase: "",
        selectedItem: null,
        comboValue: "",
      },
    ]);
  };

  const updateNewItem = (tempId: string, field: string, value: any) =>
    setNewItems((prev) => prev.map((it) => (it.tempId === tempId ? { ...it, [field]: value } : it)));

  const handleNewItemSelect = async (tempId: string, comboValue: string, item: SelectableItem) => {
    // Optimistically set name and clear price while fetching
    setNewItems((prev) =>
      prev.map((it) =>
        it.tempId === tempId
          ? { ...it, comboValue, selectedItem: item, item_id: item.id, variant_id: item.variant_id ?? null, name_at_purchase: item.name, price_at_purchase: 0 }
          : it
      )
    );
    setLoadingPriceTempId(tempId);
    try {
      const price = await fetchItemPrice(item);
      setNewItems((prev) =>
        prev.map((it) => (it.tempId === tempId ? { ...it, price_at_purchase: price } : it))
      );
    } catch (error: any) {
      handleNewItemClear(tempId);
      showError(error.message || "Não foi possível carregar o produto.");
    } finally {
      setLoadingPriceTempId(null);
    }
  };

  const handleNewItemClear = (tempId: string) =>
    setNewItems((prev) =>
      prev.map((it) =>
        it.tempId === tempId
          ? { ...it, comboValue: "", selectedItem: null, item_id: null, variant_id: null, name_at_purchase: "", price_at_purchase: 0 }
          : it
      )
    );

  const removeNewItem = (tempId: string) =>
    setNewItems((prev) => prev.filter((it) => it.tempId !== tempId));

  // ── Computed totals ───────────────────────────────────────────────────────
  const activeItems = items.filter((it) => !deletedIds.has(it.id));
  const deletedItems = items.filter((it) => deletedIds.has(it.id));
  const validNewItems = newItems.filter((it) => it.item_id !== null && it.name_at_purchase);

  const itemsSubtotal =
    activeItems.reduce((acc, it) => acc + it.price_at_purchase * it.quantity, 0) +
    validNewItems.reduce((acc, it) => acc + it.price_at_purchase * it.quantity, 0);

  const newTotal = Math.max(0, itemsSubtotal - orderCouponDiscount) + orderShippingCost + orderDonationAmount;

  // ── Save ──────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (isSaving || loadingPriceTempId) return;
    if (newItems.length !== validNewItems.length) {
      showError("Selecione o produto de cada novo item ou remova a linha vazia antes de salvar.");
      return;
    }
    if (activeItems.length + validNewItems.length === 0) {
      showError("Adicione o produto substituto antes de remover o último item do pedido.");
      return;
    }
    setIsSaving(true);
    try {
      const expectedItems = items.map(it => ({
        id: it.id,
        item_id: it.item_id,
        item_type: it.item_type,
        variant_id: it.variant_id ?? null,
        quantity: it._originalQuantity,
        price_at_purchase: it._originalPrice,
        name_at_purchase: it._originalName,
      }));
      const desiredItems = [
        ...activeItems.map(it => ({
          id: it.id,
          item_id: it.item_id,
          item_type: it.item_type,
          variant_id: it.variant_id ?? null,
          quantity: it.quantity,
          price_at_purchase: it.price_at_purchase,
          name_at_purchase: it.name_at_purchase,
        })),
        ...validNewItems.map(it => ({
          id: null,
          item_id: it.item_id,
          item_type: it.item_type,
          variant_id: it.variant_id,
          quantity: it.quantity,
          price_at_purchase: it.price_at_purchase,
          name_at_purchase: it.name_at_purchase,
        })),
      ];
      const { data, error } = await supabase.rpc("admin_save_order_items", {
        p_order_id: orderId,
        p_expected_items: expectedItems,
        p_items: desiredItems,
      });
      if (error) throw new Error(error.message);
      const saved = data as { items: OrderItem[]; total: number };
      const savedTotal = Number(saved.total);
      setItems(saved.items.map(row => ({
        ...row,
        price_at_purchase: Number(row.price_at_purchase),
        _originalQuantity: row.quantity,
        _originalPrice: Number(row.price_at_purchase),
        _originalName: row.name_at_purchase,
      })));
      setNewItems([]);
      setDeletedIds(new Set());
      queryClient.setQueryData(["orderItemsEditor", orderId], saved.items);
      queryClient.invalidateQueries({ queryKey: ["ordersAdmin"] });
      queryClient.invalidateQueries({ queryKey: ["editedOrderIds"] });
      queryClient.invalidateQueries({ queryKey: ["orderItems", orderId] });
      onSaved(savedTotal);
      showSuccess(`Itens e total do pedido #${orderId} atualizados! Novo total: ${fmt(savedTotal)}`);
    } catch (err: any) {
      showError(err.message || "Erro ao salvar itens");
    } finally {
      setIsSaving(false);
    }
  };

  const hasChanges =
    deletedIds.size > 0 ||
    validNewItems.length > 0 ||
    items.some(
      (it) =>
        it.quantity !== it._originalQuantity ||
        it.price_at_purchase !== it._originalPrice ||
        it.name_at_purchase !== it._originalName
    );

  return (
    <fieldset disabled={isSaving || loadingPriceTempId !== null} className="space-y-4 min-w-0">
      {/* Active existing items */}
      {activeItems.length > 0 && (
        <div className="space-y-2">
          {activeItems.map((item) => (
            <div
              key={item.id}
              className="grid grid-cols-[1fr_76px_106px_34px] gap-2 items-start p-3 bg-gray-50 rounded-lg border border-gray-200"
            >
              {/* Name */}
              <div className="min-w-0 space-y-1">
                <Input
                  value={item.name_at_purchase}
                  onChange={(e) => updateItem(item.id, "name_at_purchase", e.target.value)}
                  className="h-8 text-sm font-medium"
                  placeholder="Nome do produto"
                />
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Badge variant="outline" className="text-[10px] h-4 px-1">{item.item_type}</Badge>
                  {item.variant_id && (
                    <span className="text-[10px] text-muted-foreground font-mono">
                      var: {String(item.variant_id).slice(0, 8)}…
                    </span>
                  )}
                </div>
              </div>

              {/* Qty */}
              <div className="space-y-0.5">
                <Label className="text-[10px] text-muted-foreground block">Qtd</Label>
                <Input
                  type="number"
                  min={1}
                  value={item.quantity}
                  onChange={(e) => updateItem(item.id, "quantity", parseInt(e.target.value) || 1)}
                  className="h-8 text-sm text-center"
                />
                {item.quantity !== item._originalQuantity && (
                  <p className="text-[10px] text-amber-600">
                    era {item._originalQuantity}
                  </p>
                )}
              </div>

              {/* Price */}
              <div className="space-y-0.5">
                <Label className="text-[10px] text-muted-foreground block">
                  Preço unit.
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={item.price_at_purchase}
                  onChange={(e) => updateItem(item.id, "price_at_purchase", parseFloat(e.target.value) || 0)}
                  className="h-8 text-sm"
                />
                <p className="text-[10px] text-muted-foreground">{fmt(item.price_at_purchase * item.quantity)}</p>
              </div>

              {/* Delete */}
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 mt-4 text-red-500 hover:bg-red-50 hover:text-red-700"
                onClick={() => markForDeletion(item.id)}
                title="Remover item (devolve estoque)"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Deleted items */}
      {deletedItems.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground font-medium flex items-center gap-1">
            <AlertTriangle className="h-3 w-3 text-amber-500" />
            Itens marcados para remoção (estoque será devolvido):
          </p>
          {deletedItems.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between p-2 bg-red-50 rounded-lg border border-red-200"
            >
              <div>
                <span className="text-sm line-through text-red-700">{item.name_at_purchase}</span>
                <span className="text-xs text-red-500 ml-2">× {item._originalQuantity}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-red-600 hover:text-red-800"
                onClick={() => unmarkForDeletion(item.id)}
              >
                Desfazer
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* New items */}
      {newItems.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs font-medium text-muted-foreground uppercase">Novos itens:</p>
          {newItems.map((newItem) => (
            <div
              key={newItem.tempId}
              className="p-3 bg-blue-50 rounded-lg border border-blue-200 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-blue-700">Novo produto</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-red-500 hover:bg-red-50"
                  onClick={() => removeNewItem(newItem.tempId)}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>

              <ProductCombobox
                value={newItem.comboValue}
                selectedItem={newItem.selectedItem}
                onSearch={searchProducts}
                onChange={(val, item) => handleNewItemSelect(newItem.tempId, val, item)}
                onClear={() => handleNewItemClear(newItem.tempId)}
                placeholder="Buscar produto..."
                allowWrap
              />

              {newItem.selectedItem && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-0.5">
                    <Label className="text-[10px] text-muted-foreground block">Quantidade</Label>
                    <Input
                      type="number"
                      min={1}
                      value={newItem.quantity}
                      onChange={(e) => updateNewItem(newItem.tempId, "quantity", parseInt(e.target.value) || 1)}
                      className="h-8 text-sm"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Estoque: {newItem.selectedItem.stock_quantity}
                    </p>
                  </div>
                  <div className="space-y-0.5">
                    <Label className="text-[10px] text-muted-foreground block flex items-center gap-1">
                      Preço unit.
                      {loadingPriceTempId === newItem.tempId && (
                        <RefreshCw className="h-3 w-3 animate-spin text-blue-500" />
                      )}
                    </Label>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      value={newItem.price_at_purchase}
                      onChange={(e) => updateNewItem(newItem.tempId, "price_at_purchase", parseFloat(e.target.value) || 0)}
                      className="h-8 text-sm"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      {fmt(newItem.price_at_purchase * newItem.quantity)}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Empty state */}
      {activeItems.length === 0 && newItems.length === 0 && (
        <div className="flex flex-col items-center justify-center py-6 text-muted-foreground gap-2">
          <Package className="h-8 w-8 opacity-30" />
          <p className="text-sm">Nenhum item no pedido</p>
        </div>
      )}

      {/* Summary */}
      {(activeItems.length > 0 || validNewItems.length > 0) && (
        <div className="bg-slate-100 rounded-lg p-3 space-y-1.5 text-sm border border-slate-200">
          <div className="flex justify-between text-muted-foreground">
            <span>Subtotal dos itens</span>
            <span>{fmt(itemsSubtotal)}</span>
          </div>
          {orderShippingCost > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <span>Frete</span>
              <span>+ {fmt(orderShippingCost)}</span>
            </div>
          )}
          {orderDonationAmount > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <span>Doação</span>
              <span>+ {fmt(orderDonationAmount)}</span>
            </div>
          )}
          {orderCouponDiscount > 0 && (
            <div className="flex justify-between text-green-700">
              <span>Desconto cupom</span>
              <span>- {fmt(orderCouponDiscount)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-base border-t pt-1.5 mt-1">
            <span>Novo total do pedido</span>
            <span className="text-primary">{fmt(newTotal)}</span>
          </div>
          <p className="text-[10px] text-muted-foreground">
            ✓ Total e estoque serão atualizados automaticamente ao salvar.
          </p>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2 pt-2 border-t">
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5 text-blue-600 border-blue-200 hover:bg-blue-50"
          onClick={addNewItem}
        >
          <Plus className="h-4 w-4" /> Adicionar produto
        </Button>
        <div className="flex-1" />
        <Button
          size="sm"
          onClick={handleSave}
          disabled={!hasChanges || isSaving || loadingPriceTempId !== null}
          className="gap-1.5"
        >
          {isSaving ? (
            <><Loader2 className="h-4 w-4 animate-spin" /> Salvando...</>
          ) : (
            <><Save className="h-4 w-4" /> Salvar Itens</>
          )}
        </Button>
      </div>
    </fieldset>
  );
}