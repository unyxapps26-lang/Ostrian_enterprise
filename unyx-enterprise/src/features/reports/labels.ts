// Nomes em português dos códigos gravados no banco, usados nos relatórios.

export const paymentMethodLabel: Record<string, string> = {
  cash: "Dinheiro",
  pix: "Pix",
  debit_card: "Cartão de débito",
  credit_card: "Cartão de crédito",
  voucher: "Vale",
  transfer: "Transferência",
  card: "Cartão",
  store_credit: "Crédito na loja",
  none: "Sem reembolso",
  other: "Outro",
}

export const saleStatusLabel: Record<string, string> = {
  draft: "Rascunho",
  completed: "Concluída",
  cancelled: "Cancelada",
  refunded: "Estornada",
}

export const posMovementLabel: Record<string, string> = {
  sale_cash_in: "Venda em dinheiro",
  cash_out: "Retirada",
  cash_in: "Entrada",
  sangria: "Sangria",
  change_reinforcement: "Reforço de troco",
  adjustment: "Ajuste",
}

export const floorMovementLabel: Record<string, string> = {
  sangria_confirmada: "Sangria (fiscal)",
  abertura_caixa: "Abertura de caixa",
  fechamento_caixa: "Fechamento de caixa",
  troco_reforco: "Reforço de troco (fiscal)",
}

export const fiscalTypeLabel: Record<string, string> = {
  internal_coupon: "Cupom interno",
  nfce_draft: "Rascunho NFC-e",
  nfce: "NFC-e",
  nfse: "NFS-e",
}

export const fiscalStatusLabel: Record<string, string> = {
  draft: "Rascunho",
  ready_to_print: "Pronto para impressão",
  cancelled: "Cancelado",
}

export const fiscalModeLabel: Record<string, string> = {
  offline: "Contingência / offline",
  sefaz_pending: "Aguardando SEFAZ",
  sefaz_authorized: "Autorizada",
  sefaz_rejected: "Rejeitada",
}

export const deliveryStatusLabel: Record<string, string> = {
  pending: "Pendente",
  preparing: "Preparando",
  ready_for_dispatch: "Pronto para sair",
  out_for_delivery: "Em rota",
  delivered: "Entregue",
  failed: "Falhou",
  cancelled: "Cancelada",
}

export const productionStatusLabel: Record<string, string> = {
  pending: "Pendente",
  in_production: "Em produção",
  ready: "Pronto",
  delivered: "Entregue",
  cancelled: "Cancelado",
}

export const priorityLabel: Record<string, string> = {
  normal: "Normal",
  high: "Alta",
  urgent: "Urgente",
}

export const breakTypeLabel: Record<string, string> = {
  cafe_manha: "Café manhã",
  cafe_tarde: "Café tarde",
  intervalo: "Intervalo",
}

export const stockKindLabel: Record<string, string> = {
  opening: "Saldo inicial",
  in: "Entrada",
  out: "Saída",
  adjust: "Ajuste",
  inventory: "Inventário",
  transfer_in: "Transferência (entrada)",
  transfer_out: "Transferência (saída)",
  return: "Devolução",
  auto: "Baixa por venda",
}

export const purchaseStatusLabel: Record<string, string> = {
  draft: "Rascunho",
  sent: "Enviado",
  partial: "Recebido em parte",
  received: "Recebido",
  cancelled: "Cancelado",
}

export function label(map: Record<string, string>, code: string | null | undefined) {
  if (!code) return "—"
  return map[code] ?? code
}
