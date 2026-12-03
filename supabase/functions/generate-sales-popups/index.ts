// redeploy-2026-v2
import { serve } from "https://deno.land/std@0.190.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight request
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const token = req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
    if (!token) {
      console.warn('[generate-sales-popups] Requisição recusada: credencial ausente')
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Missing Supabase credentials')
    }

    if (token !== supabaseServiceKey) {
      const caller = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false },
      })
      const { data: userData, error: userError } = await caller.auth.getUser(token)
      if (userError || !userData.user) {
        console.warn('[generate-sales-popups] Requisição recusada: credencial inválida')
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      const { data: role, error: roleError } = await caller.rpc('get_my_role')
      const { data: blocked, error: blockedError } = await caller.rpc('is_account_blocked')
      if (roleError || blockedError || blocked !== false || !['adm', 'gerente_geral'].includes(role)) {
        console.warn('[generate-sales-popups] Requisição recusada: usuário sem autorização')
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
    }

    console.log('[generate-sales-popups] Iniciando geração autorizada')
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Chamar a função RPC para gerar os popups
    const { data, error } = await supabase.rpc('generate_sales_popups_from_yesterday')

    if (error) {
      console.error("[generate-sales-popups] Error:", error)
      throw error
    }

    console.log("[generate-sales-popups] Generated popups:", data)

    return new Response(
      JSON.stringify({ 
        success: true, 
        count: data,
        message: `${data} popups gerados com sucesso!`
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error("[generate-sales-popups] Fatal error:", error)
    
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error.message 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})
