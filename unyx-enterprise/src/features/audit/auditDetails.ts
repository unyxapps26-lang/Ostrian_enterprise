// Transforma old_value/new_value da auditoria em linhas legíveis.

const IGNORED = new Set(["id", "organization_id", "created_at", "updated_at", "created_by", "user_profiles", "branches"])

const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  status: "Situação",
  role: "Papel",
  active: "Ativo",
  branch_id: "Filial",
  sector_id: "Setor",
  plan: "Plano",
  reason: "Motivo",
  note: "Observação",
  notes: "Observações",
  amount: "Valor",
  amount_cents: "Valor (centavos)",
  days: "Dias",
  module: "Módulo",
  granted: "Liberado",
  start_time: "Entrada",
  end_time: "Saída",
  break_start: "Início do intervalo",
  break_end: "Fim do intervalo",
  work_date: "Data",
  event_type: "Evento",
  requested_event: "Evento solicitado",
  credit_limit: "Limite de crédito",
  price: "Preço",
  email: "E-mail",
  phone: "Telefone",
}

export function fieldLabel(key: string) {
  return FIELD_LABELS[key] ?? key.replace(/_/g, " ")
}

export function formatValue(value: unknown): string {
  if (value == null || value === "") return "—"
  if (typeof value === "boolean") return value ? "Sim" : "Não"
  if (typeof value === "number") return value.toLocaleString("pt-BR")
  if (typeof value === "string") return value.length > 120 ? `${value.slice(0, 117)}...` : value
  if (Array.isArray(value)) return value.length ? value.map(formatValue).join(", ") : "—"
  const text = JSON.stringify(value)
  return text.length > 120 ? `${text.slice(0, 117)}...` : text
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

export interface AuditChange {
  field: string
  label: string
  before: string | null
  after: string
}

/**
 * Com antes e depois: só os campos que mudaram. Só depois (criação, ação): os campos
 * preenchidos. Ignora ids e datas técnicas.
 */
export function describeChanges(oldValue: unknown, newValue: unknown): AuditChange[] {
  const before = asRecord(oldValue)
  const after = asRecord(newValue)
  if (!after && !before) return []
  const keys = Array.from(new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])).filter(
    (key) => !IGNORED.has(key)
  )
  const changes: AuditChange[] = []
  for (const key of keys) {
    const a = after?.[key]
    const b = before?.[key]
    if (before && after) {
      if (JSON.stringify(a) === JSON.stringify(b)) continue
      changes.push({ field: key, label: fieldLabel(key), before: formatValue(b), after: formatValue(a) })
    } else if (after) {
      if (a == null || a === "") continue
      changes.push({ field: key, label: fieldLabel(key), before: null, after: formatValue(a) })
    } else {
      changes.push({ field: key, label: fieldLabel(key), before: formatValue(b), after: "—" })
    }
  }
  return changes
}

/** Motivo ou observação registrada na ação, quando houver. */
export function auditReason(newValue: unknown): string | null {
  const record = asRecord(newValue)
  if (!record) return null
  for (const key of ["reason", "note", "review_note", "notes", "status_reason"]) {
    const value = record[key]
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return null
}

export const actionLabels: Record<string, string> = {
  // Onboarding
  bootstrap_first_access: "Primeiro acesso",
  complete_onboarding: "Configuração inicial",
  // Colaboradores
  create_employee: "Cadastro de colaborador",
  update_employee: "Edição de colaborador",
  deactivate_employee: "Desativação de colaborador",
  activate_employee: "Reativação de colaborador",
  delete_employee: "Exclusão de colaborador",
  import_employees: "Importação de colaboradores",
  // Escalas
  create_schedule: "Criação de escala",
  update_schedule: "Edição de escala",
  delete_schedule: "Exclusão de escala",
  delete_schedules_bulk: "Exclusão em lote de escalas",
  import_schedules: "Importação de escalas",
  copy_schedules: "Cópia de escalas",
  schedule_reconciled_by_scale: "Conferência automática pela escala",
  schedule_attendance_corrected: "Correção retroativa de horários",
  // Eventos operacionais
  record_event: "Registro de evento operacional",
  entrada_confirmada: "Entrada confirmada",
  atraso_detectado: "Atraso detectado",
  falta_detectada: "Falta detectada",
  intervalo_solicitado: "Intervalo solicitado",
  intervalo_iniciado: "Intervalo iniciado",
  retorno_confirmado: "Retorno confirmado",
  saida_confirmada: "Saída confirmada",
  ocorrencia_registrada: "Ocorrência registrada",
  operational_action_blocked: "Ação operacional bloqueada",
  ai_agent_action_status_updated: "Status de ação da IA atualizado",
  // Alocação
  operational_post_created: "Criação de posto operacional",
  operational_post_updated: "Atualização de posto operacional",
  post_allocated: "Alocação de posto",
  post_allocation_transferred: "Transferência de alocação",
  post_allocation_finalized: "Finalização de alocação",
  // Caixa / sangria
  pos_sale_cancelled: "Venda cancelada no PDV",
  sangria_confirmada: "Sangria confirmada",
  abertura_caixa: "Abertura de caixa",
  fechamento_caixa: "Fechamento de caixa",
  troco_reforco: "Reforço de troco",
  troca_caixa_confirmada: "Troca de caixa confirmada",
  // Filiais e setores
  create_branch: "Criação de filial",
  update_branch: "Edição de filial",
  toggle_branch: "Ativação / desativação de filial",
  create_sector: "Criação de setor",
  update_sector: "Edição de setor",
  toggle_sector: "Ativação / desativação de setor",
  // PDV e produtos
  product_catalog_imported: "Importação de catálogo PDV",
  product_category_deleted: "Exclusão de categoria PDV",
  product_category_deleted_with_products: "Exclusão de categoria e produtos PDV",
  production_order_created: "Pedido de produção criado",
  production_order_updated: "Pedido de produção atualizado",
  production_order_deleted: "Pedido de produção excluído",
  // Clientes
  customer_created: "Cadastro de cliente",
  customer_updated: "Edição de cliente",
  customer_deleted: "Exclusão de cliente",
  // Frente de loja
  operational_note_created: "Anotação criada",
  operational_note_updated: "Anotação atualizada",
  operational_note_deleted: "Anotação excluída",
  operational_form_created: "Formulário criado",
  operational_form_updated: "Formulário atualizado",
  operational_form_deleted: "Formulário excluído",
  operational_form_deactivated: "Formulário desativado",
  operational_form_submitted: "Formulário respondido",
  // Configurações e plano
  update_settings: "Atualização de configurações",
  update_organization: "Atualização da empresa",
  organization_updated: "Atualização da empresa",
  organization_plan_updated: "Atualização de plano",
  payment_approved: "Pagamento aprovado",
  admin_trial_extended: "Teste estendido pelo suporte",
  admin_module_grant: "Módulo liberado pelo suporte",
  // Comunicados
  create_post: "Publicação de comunicado",
  update_post: "Edição de comunicado",
  delete_post: "Exclusão de comunicado",
  // Usuários
  invite_user: "Convite de usuário",
  cancel_invitation: "Cancelamento de convite",
  update_user_role: "Alteração de permissão",
  current_user_profile_updated: "Atualização de perfil",
  set_user_active: "Ativação / desativação de usuário",
  set_user_branch: "Alteração de filial do usuário",
  remove_user: "Remoção de usuário",
}

export const entityLabels: Record<string, string> = {
  employee: "Colaborador",
  employees: "Colaborador",
  schedule: "Escala",
  schedules: "Escala",
  branch: "Filial",
  branches: "Filial",
  sector: "Setor",
  sectors: "Setor",
  attendance_event: "Evento de presença",
  attendance_events: "Evento de presença",
  operational_setting: "Configuração operacional",
  operational_settings: "Configuração operacional",
  operational_posts: "Posto operacional",
  post_allocations: "Alocação de posto",
  cash_movements: "Movimento de caixa",
  comms_post: "Comunicado",
  comms_posts: "Comunicado",
  operational_notes: "Anotação operacional",
  operational_forms: "Formulário operacional",
  operational_form_responses: "Resposta de formulário",
  ai_agent_actions: "Ação da IA",
  customers: "Cliente",
  payment_requests: "Pagamento do plano",
  subscriptions: "Assinatura",
  organization_modules: "Módulo da empresa",
  user: "Usuário",
  user_profiles: "Perfil de usuário",
  organization: "Empresa",
  organizations: "Empresa",
  invitation: "Convite",
  invitations: "Convite",
}

export function labelFor(map: Record<string, string>, key: string) {
  if (map[key]) return map[key]
  return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}
