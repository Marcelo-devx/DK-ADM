import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return respond(405, { error: "Método não permitido" });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return respond(401, { error: "Autenticação obrigatória" });
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } }, auth: { persistSession: false },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return respond(401, { error: "Token inválido" });
    const { data: profile, error: profileError } = await userClient.from("profiles")
      .select("role, is_blocked").eq("id", user.id).single();
    if (profileError || !profile || profile.is_blocked || !["adm", "gerente_geral", "gerente"].includes(profile.role)) {
      console.warn("[admin-cancel-order] Acesso negado", { userId: user.id });
      return respond(403, { error: "Sem permissão para cancelar pedidos" });
    }
    const { orderId, reason } = await req.json();
    if (!Number.isSafeInteger(Number(orderId)) || Number(orderId) <= 0 || (reason != null && typeof reason !== "string")) {
      return respond(400, { error: "Pedido ou motivo inválido" });
    }
    const { data: order, error: orderError } = await userClient.from("orders")
      .select("id, status").eq("id", orderId).single();
    if (orderError || !order) return respond(404, { error: "Pedido não encontrado" });
    if (order.status === "Cancelado") return respond(400, { error: "Pedido já está cancelado" });

    // Usa o JWT verificado na escrita para que a auditoria identifique o autor real.
    const { data: updated, error: updateError } = await userClient.from("orders")
      .update({ status: "Cancelado" }).eq("id", orderId).eq("status", order.status).select("id").maybeSingle();
    if (updateError) {
      console.error("[admin-cancel-order] Falha ao cancelar", { orderId, error: updateError.message });
      return respond(400, { error: "Não foi possível cancelar o pedido" });
    }
    if (!updated) return respond(409, { error: "O pedido mudou. Atualize a lista antes de cancelar." });

    const serviceClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    const { error: historyError } = await serviceClient.from("order_history").insert({
      order_id: orderId, field_name: "status", old_value: order.status, new_value: "Cancelado",
      changed_by: user.id, change_type: "cancel", reason: reason || "Cancelado pelo administrador",
    });
    if (historyError) console.error("[admin-cancel-order] Falha no histórico complementar", { orderId, error: historyError.message });
    console.info("[admin-cancel-order] Pedido cancelado", { orderId, userId: user.id });
    return respond(200, { success: true, orderId });
  } catch (error) {
    console.error("[admin-cancel-order] Erro", { message: error instanceof Error ? error.message : String(error) });
    return respond(500, { error: "Erro interno do servidor" });
  }
});
