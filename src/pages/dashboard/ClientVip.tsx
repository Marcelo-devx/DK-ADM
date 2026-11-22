"use client";

import { useState } from "react";
import { useClientVip, type ClientBadgeType, type VipSearchResult } from "@/hooks/useClientVip";
import { showSuccess, showError } from "@/utils/toast";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ClientBadge } from "@/components/dashboard/ClientBadge";
import { Crown, Search, User as UserIcon, Mail, Shield } from "lucide-react";

export default function ClientVip() {
  const [searchInput, setSearchInput] = useState("");
  const { searchQuery, vipListQuery, setBadgeMutation } = useClientVip(searchInput);
  const results = searchQuery.data || [];
  const clients = vipListQuery.data || [];

  const handleBadgeChange = async (userId: string, badge: ClientBadgeType, name: string) => {
    try {
      await setBadgeMutation.mutateAsync({ userId, badge });
      showSuccess(badge === "none" ? `Badge removida de ${name}.` : `${name} agora é um cliente ${badge.toUpperCase()}.`);
    } catch (error) {
      showError(error instanceof Error ? error.message : "Erro ao atualizar badge do cliente.");
    }
  };

  const renderClientRow = (client: VipSearchResult) => {
    const name = `${client.first_name || ""} ${client.last_name || ""}`.trim() || "Sem nome";
    const badge: ClientBadgeType = client.is_vip ? "vip" : client.is_cop ? "cop" : "none";
    const isPending = setBadgeMutation.isPending && setBadgeMutation.variables?.userId === client.id;

    return (
      <div key={client.id} className="flex items-center justify-between gap-3 bg-white rounded-lg border p-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 font-bold shrink-0">
            {client.first_name?.[0]?.toUpperCase() || <UserIcon className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <div className="font-medium flex flex-wrap items-center gap-2">
              <span className="truncate">{name}</span>
              {badge !== "none" && <ClientBadge badge={badge} />}
            </div>
            {client.email && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Mail className="h-3 w-3 shrink-0" />
                <span className="truncate">{client.email}</span>
              </div>
            )}
          </div>
        </div>
        <Select
          value={badge}
          disabled={setBadgeMutation.isPending}
          onValueChange={(value: ClientBadgeType) => handleBadgeChange(client.id, value, name)}
        >
          <SelectTrigger className="w-full sm:w-44" aria-label={`Badge de ${name}`}>
            {isPending ? <span>Salvando...</span> : <SelectValue />}
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sem badge</SelectItem>
            <SelectItem value="vip">VIP — com benefícios</SelectItem>
            <SelectItem value="cop">COP — sem benefícios</SelectItem>
          </SelectContent>
        </Select>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold flex items-center gap-2">
          <Crown className="h-6 w-6 sm:h-7 sm:w-7 text-amber-500 shrink-0" />
          Cliente VIP / COP
        </h1>
        <p className="text-sm text-muted-foreground mt-1">Escolha a badge de cada cliente já cadastrado: VIP, COP ou sem badge.</p>
        <div className="grid gap-3 sm:grid-cols-2 mt-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
            <ClientBadge badge="vip" />
            <p className="mt-2 text-amber-900">Mantém o benefício VIP: pode finalizar compras mesmo fora da área de entrega cadastrada.</p>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm">
            <ClientBadge badge="cop" />
            <p className="mt-2 text-blue-900">Apenas identificação azul nos pedidos. Não concede descontos, frete especial ou vantagens VIP.</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg border shadow-sm p-4 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar cliente por nome, email ou CPF..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="space-y-2">
          {searchQuery.isError ? (
            <p role="alert" className="text-sm text-red-600 py-4">Não foi possível buscar os clientes: {searchQuery.error.message}</p>
          ) : searchQuery.isLoading ? (
            Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)
          ) : searchInput.trim().length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Digite para buscar um cliente já cadastrado.</p>
          ) : results.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Nenhum cliente encontrado para essa busca.</p>
          ) : results.map(renderClientRow)}
        </div>
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold flex flex-wrap items-center gap-2">
          <Shield className="h-5 w-5 text-blue-600" />
          Clientes VIP / COP ativos ({clients.length})
        </h2>
        <p className="text-sm text-muted-foreground">
          {clients.filter((client) => client.is_vip).length} VIP · {clients.filter((client) => client.is_cop).length} COP
        </p>
        <div className="space-y-2">
          {vipListQuery.isError ? (
            <p role="alert" className="text-sm text-red-600 py-4">Não foi possível carregar os clientes: {vipListQuery.error.message}</p>
          ) : vipListQuery.isLoading ? (
            Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)
          ) : clients.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6 bg-white rounded-lg border">Nenhum cliente VIP ou COP cadastrado ainda.</p>
          ) : clients.map(renderClientRow)}
        </div>
      </div>
    </div>
  );
}
