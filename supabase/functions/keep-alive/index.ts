// @ts-nocheck
import { serve } from "https://deno.land/std@0.190.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

const CRITICAL_FUNCTIONS = [
  'mp-webhook',
  'create-mercadopago-pix',
  'create-mercadopago-preference',
  'update-order-status',
  'dispatch-webhook',
  'get-order-details',
  'n8n-receive-order',
  'n8n-webhook',
  'n8n-list-products',
  'n8n-list-clients',
  'notify-back-in-stock',
  'admin-list-users',
];
const EMAIL_FUNCTIONS = ['send-order-email'];

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function pingFunction(fnName: string) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${fnName}`, {
    method: 'GET',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
  });
  return { status: res.status, ok: res.status !== 404 && res.status < 500 };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method === 'GET') {
    return jsonResponse({ status: 'ok', timestamp: new Date().toISOString() });
  }
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  try {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SERVICE_ROLE_KEY) {
      throw new Error('Missing Supabase credentials');
    }

    const cronToken = req.headers.get('x-keep-alive-token');
    if (cronToken !== null) {
      if (cronToken.length !== 64) return jsonResponse({ error: 'Unauthorized' }, 401);
      const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      });
      const { data: valid, error } = await admin.rpc('verify_keep_alive_token', { p_token: cronToken });
      if (error) throw new Error('Failed to verify cron credential');
      if (valid !== true) return jsonResponse({ error: 'Unauthorized' }, 401);
    } else {
      const token = req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
      if (!token) return jsonResponse({ error: 'Unauthorized' }, 401);
      if (token !== SERVICE_ROLE_KEY) {
        const caller = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false },
        });
        const { data: userData, error: userError } = await caller.auth.getUser(token);
        if (userError || !userData.user) return jsonResponse({ error: 'Unauthorized' }, 401);
        const [roleResult, blockedResult] = await Promise.all([
          caller.rpc('get_my_role'),
          caller.rpc('is_account_blocked'),
        ]);
        if (roleResult.error || blockedResult.error || blockedResult.data !== false ||
            !['adm', 'gerente_geral', 'gerente', 'logistica'].includes(roleResult.data)) {
          return jsonResponse({ error: 'Forbidden' }, 403);
        }
      }
    }

    console.log('[keep-alive] Iniciando warm-up autorizado');
    const results: Record<string, string> = {};
    await Promise.allSettled(CRITICAL_FUNCTIONS.map(async (fnName) => {
      try {
        const { status, ok } = await pingFunction(fnName);
        results[fnName] = ok ? `warm(${status})` : `cold(${status})`;
        console.log(`[keep-alive] ${fnName} -> ${results[fnName]}`);
      } catch (err) {
        results[fnName] = 'error';
        console.error(`[keep-alive] ${fnName} -> erro: ${err.message}`);
      }
    }));

    for (const fnName of EMAIL_FUNCTIONS) {
      try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/${fnName}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          },
          body: JSON.stringify({ event_type: 'keep_alive_ping', order_id: 0 }),
        });
        results[fnName] = res.ok ? `warm(${res.status})` : `cold(${res.status})`;
        console.log(`[keep-alive] ${fnName} -> ${results[fnName]}`);
      } catch (err) {
        results[fnName] = 'error';
        console.error(`[keep-alive] ${fnName} -> erro: ${err.message}`);
      }
    }

    const warm = Object.values(results).filter((value) => value.startsWith('warm')).length;
    const cold = Object.keys(results).length - warm;
    console.log(`[keep-alive] Concluído: ${warm} warm, ${cold} cold`);
    return jsonResponse({ status: 'done', warm, cold, results, timestamp: new Date().toISOString() });
  } catch (error) {
    console.error('[keep-alive] Falha na execução:', error.message);
    return jsonResponse({ error: 'Não foi possível executar o warm-up.' }, 500);
  }
});
