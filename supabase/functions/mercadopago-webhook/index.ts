import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { paymentMatchesOrder } from "../_shared/payment-validation.ts";
import { verifyMPSignature } from "../_shared/mp-signature.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async req => {
  const respond = (status: number, body: unknown) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method === 'GET') return respond(200, { status: 'ok' });
  if (req.method !== 'POST') return respond(405, { error: 'Método não permitido' });

  try {
    const url = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const topic = url.searchParams.get('topic') || url.searchParams.get('type') || body.type;
    if (topic && !['payment', 'test'].includes(topic)) return respond(200, { ignored: true });
    const paymentId = url.searchParams.get('data.id') || url.searchParams.get('id') || body.data?.id || body.id;
    if (!/^\d+$/.test(String(paymentId))) return respond(400, { error: 'Pagamento inválido' });
    const secret = Deno.env.get('MP_WEBHOOK_SECRET');
    if (secret && !await verifyMPSignature(req, secret)) return respond(401, { error: 'Assinatura inválida' });

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false },
    });
    const { data: settingsData, error: settingsError } = await admin.from('app_settings')
      .select('key, value').in('key', ['mercadopago_access_token', 'mercadopago_test_access_token', 'payment_mode']);
    if (settingsError) return respond(500, { error: 'Erro na configuração de pagamentos' });
    const settings = Object.fromEntries((settingsData ?? []).map(setting => [setting.key, setting.value]));
    const mode = settings.payment_mode === 'production' ? 'production' : 'test';
    const token = mode === 'production' ? settings.mercadopago_access_token : settings.mercadopago_test_access_token;
    if (!token) return respond(500, { error: 'Configuração de pagamento indisponível' });
    const response = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return respond(502, { error: 'Não foi possível verificar o pagamento' });
    const payment = await response.json();
    const reference = String(payment.external_reference ?? '').trim();
    if (payment.status !== 'approved' || !/^\d+$/.test(reference)) return respond(200, { ignored: true });
    const { data: order, error: orderError } = await admin.from('orders')
      .select('id, total_price, status').eq('id', reference).single();
    if (orderError || !order || !paymentMatchesOrder(payment, order, mode)) {
      console.warn('[mercadopago-webhook] Pagamento incompatível com pedido', { paymentId, orderId: reference });
      return respond(200, { ignored: true });
    }
    const method = payment.payment_type_id === 'credit_card' ? 'Cartão de Crédito'
      : payment.payment_type_id === 'debit_card' ? 'Cartão de Débito'
      : payment.payment_type_id === 'bank_transfer' ? 'Pix (MP)' : 'Mercado Pago';
    const { data: updated, error: updateError } = await admin.from('orders').update({
      status: 'Pago', payment_method: method, delivery_status: 'Aguardando Validação',
    }).eq('id', order.id).eq('status', order.status).eq('total_price', order.total_price).select('id').maybeSingle();
    if (updateError) {
      console.error('[mercadopago-webhook] Falha ao confirmar pedido', { orderId: order.id, error: updateError.message });
      return respond(500, { error: 'Falha ao confirmar pedido' });
    }
    console.info('[mercadopago-webhook] Pagamento verificado', { paymentId, orderId: order.id, updated: !!updated });
    return respond(200, { success: true, paymentId });
  } catch (error) {
    console.error('[mercadopago-webhook] Erro', { message: error instanceof Error ? error.message : String(error) });
    return respond(500, { error: 'Erro interno' });
  }
});
