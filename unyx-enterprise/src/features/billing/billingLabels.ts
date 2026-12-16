import type {
  BillingPhase,
  BillingSubscriptionStatus,
  ModuleLevel,
  PaymentRequestStatus,
} from "@/services/billingApi"

export const moduleLabel: Record<string, string> = {
  unyx_ops: "Operação (Ops)",
  unyx_allocation: "Mapa de postos",
  unyx_checklists: "Checklists",
  unyx_control: "Cadastros e acessos",
  unyx_customers: "Clientes",
  unyx_deliveries: "Entregas",
  unyx_finance: "Financeiro",
  unyx_front_forms: "Formulários",
  unyx_front_notes: "Anotações",
  unyx_front_posters: "Cartazes",
  unyx_insight: "Relatórios e auditoria",
  unyx_pos: "PDV e caixa",
  unyx_production_orders: "Pedidos de produção",
  unyx_comms: "Comms",
  unyx_game: "Game",
  unyx_academy: "Academy",
  unyx_ai: "Ostrian AI",
}

export const moduleLevelLabel: Record<ModuleLevel, string> = {
  none: "Não incluso",
  basic: "Básico",
  full: "Completo",
  optional: "Opcional",
}

export const subscriptionStatusLabel: Record<BillingSubscriptionStatus, string> = {
  trial: "Teste grátis",
  active: "Ativo",
  past_due: "Pagamento em atraso",
  cancelled: "Cancelado",
  suspended: "Suspenso",
}

export const paymentStatusLabel: Record<PaymentRequestStatus, string> = {
  pending: "Aguardando pagamento",
  proof_sent: "Comprovante em conferência",
  approved: "Aprovado",
  rejected: "Recusado",
  cancelled: "Cancelado",
}

export function paymentStatusVariant(status: PaymentRequestStatus) {
  if (status === "approved") return "outline" as const
  if (status === "rejected") return "destructive" as const
  if (status === "cancelled") return "secondary" as const
  return "default" as const
}

export const phaseTone: Record<BillingPhase, string> = {
  ok: "",
  legacy: "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200",
  upcoming: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
  due: "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100",
  final_warning: "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200",
  blocked: "border-red-300 bg-red-50 text-red-900 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-100",
}

export function centsToBRL(cents: number | null | undefined) {
  if (cents == null) return "-"
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100)
}

export function limitText(used: number, limit: number | null) {
  return limit == null ? `${used} (sem limite)` : `${used} de ${limit}`
}
