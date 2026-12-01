export function paymentMatchesOrder(
  payment: { status?: string; external_reference?: string; transaction_amount?: number; currency_id?: string; live_mode?: boolean },
  order: { id: number; total_price: number; status: string },
  mode: string,
): boolean {
  const reference = String(payment.external_reference ?? '').trim();
  const amount = Number(payment.transaction_amount);
  const total = Number(order.total_price);
  return payment.status === 'approved'
    && /^\d+$/.test(reference)
    && reference === String(order.id)
    && Number.isFinite(amount) && amount > 0
    && Number.isFinite(total) && total > 0
    && Math.round(amount * 100) === Math.round(total * 100)
    && payment.currency_id === 'BRL'
    && payment.live_mode === (mode === 'production')
    && ['Pendente', 'Aguardando Pagamento', 'Aguardando Validação'].includes(order.status);
}
