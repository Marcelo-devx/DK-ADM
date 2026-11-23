import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
let cached: { rate: number; quotedAt: string; source: string } | null = null;
let cachedAt = 0;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Não autorizado" }, 401);
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return json({ error: "Não autorizado" }, 401);

  try {
    if (cached && Date.now() - cachedAt < 60_000) return json(cached);
    const response = await fetch("https://economia.awesomeapi.com.br/json/last/USD-BRL", {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Cotação indisponível (${response.status})`);
    const payload = await response.json();
    const rate = Number(payload.USDBRL?.ask);
    const timestamp = Number(payload.USDBRL?.timestamp);
    if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(timestamp) || timestamp <= 0) {
      throw new Error("Resposta de cotação inválida");
    }
    cached = { rate, quotedAt: new Date(timestamp * 1000).toISOString(), source: "AwesomeAPI · dólar comercial (venda)" };
    cachedAt = Date.now();
    console.info("[get-dollar-rate] Cotação consultada", { rate, quotedAt: cached.quotedAt });
    return json(cached);
  } catch (error) {
    console.error("[get-dollar-rate] Falha ao consultar cotação", error);
    return json({ error: "Não foi possível consultar o dólar de mercado. Tente novamente." }, 502);
  }
});
