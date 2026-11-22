import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface VipSearchResult {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  cpf_cnpj: string | null;
  is_vip: boolean;
  is_cop: boolean;
}

export type ClientBadgeType = 'none' | 'vip' | 'cop';

async function searchProfiles(searchTerm: string): Promise<VipSearchResult[]> {
  if (!searchTerm.trim()) return [];
  const pattern = `"%${searchTerm.trim().replace(/\\/g, '\\\\').replace(/"/g, '\\"')}%"`;

  const { data, error } = await supabase
    .from('profiles')
    .select('id, first_name, last_name, email, phone, cpf_cnpj, is_vip, is_cop')
    .or(
      `first_name.ilike.${pattern},last_name.ilike.${pattern},email.ilike.${pattern},cpf_cnpj.ilike.${pattern}`
    )
    .order('first_name', { ascending: true })
    .limit(20);

  if (error) throw new Error(error.message);
  return data ?? [];
}

async function fetchVipClients(): Promise<VipSearchResult[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, first_name, last_name, email, phone, cpf_cnpj, is_vip, is_cop')
    .or('is_vip.eq.true,is_cop.eq.true')
    .order('first_name', { ascending: true });

  if (error) throw new Error(error.message);
  return data ?? [];
}

export const useClientVip = (searchTerm: string) => {
  const queryClient = useQueryClient();

  const searchQuery = useQuery({
    queryKey: ['clientVipSearch', searchTerm],
    queryFn: () => searchProfiles(searchTerm),
    enabled: searchTerm.trim().length > 0,
  });

  const vipListQuery = useQuery({
    queryKey: ['clientVipList'],
    queryFn: fetchVipClients,
  });

  const setBadgeMutation = useMutation({
    mutationFn: async ({ userId, badge }: { userId: string; badge: ClientBadgeType }) => {
      const { error } = await supabase.rpc('set_client_badge', {
        target_user_id: userId,
        badge,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clientVipSearch'] });
      queryClient.invalidateQueries({ queryKey: ['clientVipList'] });
      queryClient.invalidateQueries({ queryKey: ['ordersAdmin'] });
      queryClient.invalidateQueries({ queryKey: ['orderCustomer'] });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
  });

  return { searchQuery, vipListQuery, setBadgeMutation };
};
