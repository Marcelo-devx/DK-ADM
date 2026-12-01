import { supabase } from '@/integrations/supabase/client';

export async function recordAdminAccess(
  resource: 'orders' | 'clients' | 'order_audit' | 'card_audit' | 'shipping_labels' | 'spoke_export',
  action: 'view' | 'export',
  details: Record<string, unknown>,
) {
  const { error } = await (supabase as any).rpc('log_admin_access', {
    p_resource: resource,
    p_action: action,
    p_details: details,
  });
  if (error) throw new Error('Não foi possível autorizar e registrar o acesso administrativo.');
}
