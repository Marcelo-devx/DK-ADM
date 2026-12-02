// @ts-nocheck
import { serve } from "https://deno.land/std@0.190.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const FN = 'create-user'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  if (req.method === 'GET') {
    return new Response(JSON.stringify({ status: 'ok' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Método não permitido.' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Allow': 'GET, POST, OPTIONS' },
    })
  }

  try {
    const token = req.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
    if (!token) {
      console.warn(`[${FN}] Solicitação recusada: autenticação ausente.`)
      return new Response(JSON.stringify({ error: 'Autenticação necessária.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      serviceRoleKey,
      { auth: { persistSession: false } }
    )

    let actorId = 'service_role'
    if (!serviceRoleKey || token !== serviceRoleKey) {
      const { data: callerData, error: callerError } = await supabaseAdmin.auth.getUser(token)
      if (callerError || !callerData.user) {
        console.warn(`[${FN}] Solicitação recusada: sessão inválida.`)
        return new Response(JSON.stringify({ error: 'Sessão inválida ou expirada.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      actorId = callerData.user.id
      const { data: profile, error: profileError } = await supabaseAdmin
        .from('profiles')
        .select('role, is_blocked')
        .eq('id', actorId)
        .maybeSingle()
      const { data: blockedAccount, error: blockedError } = await supabaseAdmin
        .from('security_blocked_accounts')
        .select('user_id')
        .eq('user_id', actorId)
        .maybeSingle()

      if (profileError || blockedError) {
        console.error(`[${FN}] Falha ao verificar autorização.`, { actorId })
        return new Response(JSON.stringify({ error: 'Não foi possível verificar a autorização.' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      if (!profile || profile.is_blocked || blockedAccount ||
        !['adm', 'gerente_geral', 'gerente'].includes(profile.role)) {
        console.warn(`[${FN}] Solicitação recusada: usuário sem autorização.`, { actorId })
        return new Response(JSON.stringify({ error: 'Sem permissão para cadastrar clientes.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
    }

    const body = await req.json()
    const { email, password, first_name, last_name, cpf_cnpj, phone, gender } = body

    if (!email || !password) {
      return new Response(JSON.stringify({ error: 'email e password são obrigatórios' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    console.log(`[${FN}] Criação de usuário autorizada.`, { actorId })

    const { data: createdUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { first_name, last_name, phone, cpf_cnpj, gender },
    })

    if (createError) {
      console.error(`[${FN}] Erro ao criar usuário`, createError)
      return new Response(JSON.stringify({ error: createError.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const userId = createdUser?.user?.id
    if (!userId) {
      return new Response(JSON.stringify({ error: 'Falha ao obter ID do usuário' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { error: profileError } = await supabaseAdmin.from('profiles').upsert({
      id: userId,
      first_name: first_name || null,
      last_name: last_name || null,
      cpf_cnpj: cpf_cnpj || null,
      phone: phone || null,
      gender: gender || null,
      role: 'user',
      force_pix_on_next_purchase: true,
      is_credit_card_enabled: false,
    }, { onConflict: 'id' })

    if (profileError) {
      console.error(`[${FN}] Erro ao criar perfil`, profileError)
    }

    console.log(`[${FN}] Usuário criado com sucesso: ${userId}`)

    return new Response(JSON.stringify({ success: true, id: userId, email }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  } catch (error) {
    console.error(`[${FN}] Unexpected error:`, error?.message || String(error))
    return new Response(JSON.stringify({ error: error?.message || 'Erro interno' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
