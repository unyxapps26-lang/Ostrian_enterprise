export type OrganizationStatus =
  | "active"
  | "inactive"
  | "trial"
  | "suspended"
  | "cancelled"

export type UserRole =
  | "owner"
  | "admin"
  | "branch_manager"
  | "supervisor"
  | "operator"
  | "employee"

export type BusinessSegment =
  | "retail_store"
  | "supermarket"
  | "restaurant"
  | "pharmacy"
  | "other"

export type ScheduleStatus =
  | "scheduled"
  | "working"
  | "on_break"
  | "returned"
  | "finished"
  | "absent"
  | "day_off"
  | "banked_hours"
  | "cancelled"

export type OperationalStatus =
  | "aguardando_evento"
  | "trabalhando"
  | "deve_sair"
  | "aguardando_sangria"
  | "troca_de_caixa"
  | "em_intervalo"
  | "voltou"
  | "pico"
  | "apoio_operacional"
  | "fechamento"
  | "folga"
  | "finalizado"
  | "alerta_critico"

export type AttendanceEventType =
  | "entrada_confirmada"
  | "atraso_detectado"
  | "falta_detectada"
  | "intervalo_solicitado"
  | "sangria_confirmada"
  | "troca_caixa_confirmada"
  | "intervalo_iniciado"
  | "retorno_confirmado"
  | "saida_confirmada"
  | "ocorrencia_registrada"

export type OperationalPostType =
  | "cashier"
  | "self_checkout"
  | "counter"
  | "service_desk"
  | "delivery"
  | "stock"
  | "kitchen"
  | "reception"
  | "other"

export type PostAllocationStatus =
  | "alocado"
  | "aguardando_troca"
  | "em_troca"
  | "finalizado"
  | "sem_cobertura"

export type OperationalBreakType =
  | "cafe_manha"
  | "cafe_tarde"
  | "intervalo"

export type OperationalBreakStatus =
  | "pendente"
  | "liberado"
  | "retornou"
  | "atrasado"
  | "cancelado"

export type CashMovementType =
  | "sangria_confirmada"
  | "abertura_caixa"
  | "fechamento_caixa"
  | "troco_reforco"

export type SubscriptionPlan = "starter" | "growth" | "enterprise"
export type SubscriptionStatus = "trial" | "active" | "past_due" | "cancelled"

export interface Organization {
  id: string
  name: string
  trade_name: string | null
  document: string | null
  segment: BusinessSegment
  status: OrganizationStatus
  plan: SubscriptionPlan
  created_at: string
  updated_at: string
  /** Só no Atacado/Varejo: como a loja vende (supabase/retail_setup.sql). */
  sales_mode?: SalesMode | null
  /** Pedido mínimo do pedido de venda em R$ (supabase/retail_security_fixes.sql). Vazio = sem mínimo. */
  min_sales_order_amount?: number | null
}

export type SalesMode = "retail" | "wholesale" | "both"

export interface OperationalSettings {
  id: string
  organization_id: string
  branch_id: string | null
  mode: BusinessSegment
  late_tolerance_minutes: number
  break_tolerance_minutes: number
  require_cashier_cash_count: boolean
  require_coverage_before_break: boolean
  block_break_on_peak_hours: boolean
  require_responsible_presence: boolean
  queue_attention_threshold?: number
  queue_critical_threshold?: number
  cash_count_alert_amount?: number
  coffee_break_enabled: boolean
  coffee_break_duration_minutes: number
  coffee_window_start: string | null
  coffee_window_end: string | null
  coffee_order: "inverse" | "same" | "none" | null
  /** Janelas de pico "HH:MM-HH:MM, ..." (supabase/operational_settings_peak.sql). */
  peak_windows?: string | null
  created_at: string
  updated_at: string
}

export interface OperationalBreakSettings {
  id: string
  organization_id: string
  branch_id: string
  coffee_duration_minutes: number
  coffee_interval_minutes: number
  lunch_stagger_minutes: number
  minimum_active_operators: number
  delay_tolerance_minutes: number
  created_at: string
  updated_at: string
}

export interface Branch {
  id: string
  organization_id: string
  name: string
  city: string | null
  state: string | null
  address: string | null
  active: boolean
  created_at: string
  updated_at: string
}

export interface Sector {
  id: string
  organization_id: string
  branch_id: string
  name: string
  description: string | null
  active: boolean
  created_at: string
  updated_at: string
  branches?: Pick<Branch, "name"> | null
}

export interface UserProfile {
  id: string
  auth_user_id: string
  organization_id: string
  branch_id: string | null
  name: string
  email: string
  role: UserRole
  active: boolean
  custom_permissions: string[] | null
  /** Código de acesso do fiscal (login por código e senha); vazio nos usuários com e-mail. */
  login_code?: string | null
  /** Função do fiscal na loja (ex.: Fiscal de caixa). */
  job_title?: string | null
  created_at: string
  updated_at: string
  branches?: Pick<Branch, "name"> | null
}

export type InvitationStatus = "pending" | "accepted" | "cancelled" | "expired"

export interface Invitation {
  id: string
  organization_id: string
  email: string
  role: UserRole
  branch_id: string | null
  invited_by: string | null
  status: InvitationStatus
  token: string
  expires_at: string
  created_at: string
  branches?: Pick<Branch, "name"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
}

export interface Employee {
  id: string
  organization_id: string
  branch_id: string
  sector_id: string | null
  name: string
  role: string | null
  phone: string | null
  document: string | null
  active: boolean
  notes: string | null
  created_at: string
  updated_at: string
}

export interface EmployeeWithRelations extends Employee {
  branches?: Pick<Branch, "name"> | null
  sectors?: Pick<Sector, "name"> | null
}

export interface Schedule {
  id: string
  organization_id: string
  branch_id: string
  employee_id: string
  work_date: string
  start_time: string | null
  break_start: string | null
  break_end: string | null
  end_time: string | null
  status: ScheduleStatus
  notes: string | null
  created_at: string
  updated_at: string
}

export interface ScheduleWithRelations extends Schedule {
  branches?: Pick<Branch, "name"> | null
  employees?: EmployeeWithRelations | null
}

export interface OperationalStatusRecord {
  id: string
  organization_id: string
  branch_id: string
  employee_id: string
  schedule_id: string | null
  current_status: OperationalStatus
  priority_level: number
  delay_minutes: number
  status_reason: string | null
  updated_at: string
  branches?: Pick<Branch, "name"> | null
  employees?: EmployeeWithRelations | null
  schedules?: Pick<
    Schedule,
    "work_date" | "start_time" | "break_start" | "break_end" | "end_time"
  > | null
}

export interface DashboardRow {
  id: string
  organization_id: string
  branch_id: string
  branch_name: string
  employee_id: string
  employee_name: string
  employee_role: string | null
  sector_name: string | null
  work_date: string | null
  start_time: string | null
  break_start: string | null
  break_end: string | null
  end_time: string | null
  current_status: OperationalStatus
  priority_level: number
  delay_minutes: number
  status_reason: string | null
  updated_at: string
}

export type RecordSource = "manual" | "escala" | "retroativo"

export interface AttendanceEvent {
  id: string
  organization_id: string
  branch_id: string
  employee_id: string
  schedule_id: string | null
  event_type: AttendanceEventType
  event_time: string
  created_by: string | null
  notes: string | null
  /** Como o registro nasceu: na hora, conforme a escala ou informado depois na conferência. */
  source?: RecordSource
  created_at: string
  employees?: (Pick<Employee, "name"> & {
    sectors?: Pick<Sector, "name"> | null
  }) | null
  branches?: Pick<Branch, "name"> | null
}

export interface OperationalPost {
  id: string
  organization_id: string
  branch_id: string
  sector_id: string | null
  name: string
  type: OperationalPostType
  active: boolean
  created_at: string
  updated_at: string
  branches?: Pick<Branch, "name"> | null
  sectors?: Pick<Sector, "name"> | null
}

export interface PostAllocation {
  id: string
  organization_id: string
  branch_id: string
  post_id: string
  employee_id: string
  schedule_id: string | null
  started_at: string
  ended_at: string | null
  status: PostAllocationStatus
  created_by: string | null
  ended_by: string | null
  notes: string | null
  created_at: string
  updated_at: string
  operational_posts?: OperationalPost | null
  employees?: EmployeeWithRelations | null
  schedules?: Pick<
    Schedule,
    "work_date" | "start_time" | "break_start" | "break_end" | "end_time"
  > | null
}

export interface OperationalBreak {
  id: string
  organization_id: string
  branch_id: string
  employee_id: string
  schedule_id: string | null
  post_id: string | null
  allocation_id: string | null
  break_type: OperationalBreakType
  planned_start: string
  planned_end: string
  actual_start: string | null
  actual_end: string | null
  status: OperationalBreakStatus
  released_by: string | null
  returned_by: string | null
  notes: string | null
  source?: RecordSource
  created_at: string
  updated_at: string
  operational_posts?: OperationalPost | null
  employees?: EmployeeWithRelations | null
  schedules?: Pick<
    Schedule,
    "work_date" | "start_time" | "break_start" | "break_end" | "end_time"
  > | null
}

export interface CashMovement {
  id: string
  organization_id: string
  branch_id: string
  post_id: string
  employee_id: string
  allocation_id: string | null
  movement_type: CashMovementType
  confirmed_at: string
  confirmed_by: string | null
  notes: string | null
  created_at: string
  operational_posts?: Pick<OperationalPost, "name" | "type"> | null
  employees?: Pick<Employee, "name"> | null
}

export interface CommsPost {
  id: string
  organization_id: string
  branch_id: string | null
  sector_id: string | null
  author_id: string | null
  title: string
  content: string
  pinned: boolean
  created_at: string
  updated_at: string
  user_profiles?: Pick<UserProfile, "name"> | null
  branches?: Pick<Branch, "name"> | null
  sectors?: Pick<Sector, "name"> | null
}

export interface CommsPostRead {
  post_id: string
  user_id: string
  read_at: string
}

export interface CommsPostComment {
  id: string
  post_id: string
  user_id: string | null
  content: string
  created_at: string
  updated_at: string
  user_profiles?: Pick<UserProfile, "name"> | null
}

export type TrainingType = "article" | "video" | "checklist" | "link"

export interface TrainingItem {
  id: string
  organization_id: string
  title: string
  type: TrainingType
  content_url: string | null
  duration_minutes: number | null
  active: boolean
  created_at: string
  updated_at: string
}

export interface TrainingProgress {
  training_id: string
  user_id: string
  completed: boolean
  completed_at: string | null
}

export type ChecklistProcedureFrequency =
  | "daily"
  | "weekly"
  | "monthly"
  | "on_demand"

export type ChecklistRunStatus = "in_progress" | "completed"
export type ChecklistApprovalStatus =
  | "not_required"
  | "pending"
  | "approved"
  | "rejected"

export interface ChecklistRunItemResult {
  item: string
  checked: boolean
  evidence: string | null
  occurrence: string | null
}

export interface ChecklistProcedure {
  id: string
  organization_id: string
  branch_id: string | null
  sector_id: string | null
  created_by: string | null
  title: string
  category: string | null
  frequency: ChecklistProcedureFrequency
  estimated_minutes: number | null
  owner_role: string | null
  due_time: string | null
  evidence_required: boolean
  requires_approval: boolean
  approval_role: string | null
  instructions: string | null
  checklist_items: string[]
  active: boolean
  created_at: string
  updated_at: string
  branches?: Pick<Branch, "name"> | null
  sectors?: Pick<Sector, "name"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
}

export interface ChecklistRun {
  id: string
  organization_id: string
  procedure_id: string
  branch_id: string | null
  user_id: string | null
  status: ChecklistRunStatus
  checked_items: string[]
  item_results: ChecklistRunItemResult[]
  notes: string | null
  evidence_notes: string | null
  occurrence_notes: string | null
  due_at: string | null
  approval_status: ChecklistApprovalStatus
  approved_by: string | null
  approved_at: string | null
  rejected_reason: string | null
  started_at: string
  completed_at: string | null
  created_at: string
  updated_at: string
  checklist_procedures?: Pick<
    ChecklistProcedure,
    "title" | "category" | "requires_approval" | "due_time"
  > | null
  branches?: Pick<Branch, "name"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
  approved_profile?: Pick<UserProfile, "name"> | null
}

export type OperationalSupportPriority = "low" | "normal" | "high" | "urgent"
export type OperationalNoteStatus = "open" | "in_review" | "resolved" | "archived"

export interface OperationalNote {
  id: string
  organization_id: string
  branch_id: string | null
  sector_id: string | null
  created_by: string | null
  title: string
  content: string
  category: string | null
  priority: OperationalSupportPriority
  status: OperationalNoteStatus
  due_at: string | null
  resolved_at: string | null
  resolved_by?: string | null
  resolution_note?: string | null
  active: boolean
  created_at: string
  updated_at: string
  branches?: Pick<Branch, "name"> | null
  sectors?: Pick<Sector, "name"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
  resolver?: Pick<UserProfile, "name"> | null
}

export interface OperationalForm {
  id: string
  organization_id: string
  branch_id: string | null
  sector_id: string | null
  created_by: string | null
  title: string
  description: string | null
  category: string | null
  questions: string[]
  active: boolean
  created_at: string
  updated_at: string
  branches?: Pick<Branch, "name"> | null
  sectors?: Pick<Sector, "name"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
}

export interface OperationalFormResponse {
  id: string
  organization_id: string
  form_id: string
  branch_id: string | null
  user_id: string | null
  answers: Record<string, string>
  notes: string | null
  submitted_at: string
  created_at: string
  operational_forms?: Pick<OperationalForm, "title" | "category" | "questions" | "active"> | null
  branches?: Pick<Branch, "name"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
}

export interface AuditLog {
  id: string
  organization_id: string
  branch_id: string | null
  user_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  old_value: unknown
  new_value: unknown
  created_at: string
  user_profiles?: Pick<UserProfile, "name"> | null
}

export interface Module {
  id: string
  key: string
  name: string
  description: string | null
  active: boolean
  created_at: string
}

export type OperationalQueueType =
  | "checkout"
  | "service"
  | "delivery"
  | "self_checkout"
  | "support"
  | "closing"
  | "other"

export type OperationalQueueSeverity = "normal" | "attention" | "critical"
export type OperationalQueueStatus =
  | "open"
  | "monitoring"
  | "resolved"
  | "cancelled"

export interface OperationalQueueSignal {
  id: string
  organization_id: string
  branch_id: string
  post_id: string | null
  sector_id: string | null
  created_by: string | null
  resolved_by: string | null
  queue_type: OperationalQueueType
  severity: OperationalQueueSeverity
  status: OperationalQueueStatus
  title: string
  customer_count: number
  wait_minutes: number
  required_posts: number | null
  active_posts: number | null
  notes: string | null
  resolved_at: string | null
  created_at: string
  updated_at: string
  operational_posts?: Pick<OperationalPost, "name" | "type"> | null
  sectors?: Pick<Sector, "name"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
}

export interface OrganizationModule {
  id: string
  organization_id: string
  module_id: string
  enabled: boolean
  created_at: string
  modules?: Module | null
}

// ── Ostrian POS ──────────────────────────────────────────────────────────────────

export type CashSessionStatus = "open" | "closed" | "cancelled"
export type SaleStatus = "draft" | "completed" | "cancelled" | "refunded"
export type PaymentMethod = "cash" | "pix" | "debit_card" | "credit_card" | "voucher" | "other"
export type PaymentStatus = "pending" | "confirmed" | "cancelled"
export type FiscalDocumentType = "internal_coupon" | "nfce_draft" | "nfce" | "nfse"
export type FiscalDocumentStatus = "draft" | "ready_to_print" | "cancelled"
export type FiscalDocumentOperationMode =
  | "offline"
  | "sefaz_pending"
  | "sefaz_authorized"
  | "sefaz_rejected"
export type PosCashMovementType =
  | "sale_cash_in"
  | "cash_out"
  | "cash_in"
  | "sangria"
  | "change_reinforcement"
  | "adjustment"
export type ProductKind = "retail" | "food" | "medicine" | "service"
export type ProductCategorySegment = BusinessSegment | "all"

export interface ProductCategory {
  id: string
  organization_id: string
  branch_id: string | null
  name: string
  description: string | null
  segment: ProductCategorySegment
  /** Ordem da seção no cardápio do restaurante. */
  sort_order?: number
  /** Restaurante: falso = a seção inteira fica fora do cardápio digital. */
  show_online?: boolean
  active: boolean
  created_at: string
  updated_at: string
}

export interface Product {
  id: string
  organization_id: string
  branch_id: string | null
  category_id: string | null
  name: string
  description: string | null
  barcode: string | null
  sku: string | null
  category: string | null
  brand: string | null
  product_kind: ProductKind
  size_label: string | null
  dosage: string | null
  unit: string
  price: number
  cost_price: number | null
  stock_quantity: number
  min_stock_quantity: number
  max_stock_quantity?: number | null
  /** Grade (tamanho × cor): ordem dos tamanhos e das cores. Preenchida = estoque por combinação. */
  grid_sizes?: string[] | null
  grid_colors?: string[] | null
  /** Atacado: quantidade mínima por venda de atacado (supabase/retail_wholesale_rules.sql). */
  wholesale_min_quantity?: number | null
  /** Atacado: só vende em múltiplos desta quantidade (6 = de 6 em 6). */
  wholesale_multiple?: number | null
  track_inventory: boolean
  allow_fractional_quantity: boolean
  perishable: boolean
  prescription_required: boolean
  controlled_substance: boolean
  preparation_time_minutes: number | null
  /** Restaurante: para onde o item vai na comanda. Vazio = alimento vai para a cozinha. */
  prep_station?: "kitchen" | "bar" | "none" | null
  /** Restaurante: grupos de opções do cardápio (ponto, tamanho, adicionais). */
  option_groups?: ProductOptionGroup[] | null
  /** Restaurante: falso = insumo (ingrediente), fora do cardápio. */
  menu_item?: boolean
  /** Pizzaria: preço do sabor em cada tamanho ({id do tamanho: preço}). Preenchido = é sabor de pizza. */
  pizza_prices?: Record<string, number> | null
  /** Restaurante: esgotado neste dia (AAAA-MM-DD); some da comanda só nesse dia. */
  sold_out_on?: string | null
  /** Restaurante: ordem dentro da seção do cardápio. */
  menu_sort?: number
  /** Restaurante: foto do prato. */
  image_url?: string | null
  /** Restaurante: falso = não aparece no cardápio digital (QR Code), só no salão. */
  show_online?: boolean
  /** Dados fiscais (supabase/fiscal_emission_setup.sql). */
  ncm?: string | null
  cest?: string | null
  cfop?: string | null
  tax_origin?: number | null
  icms_code?: string | null
  icms_rate?: number | null
  pis_cofins_cst?: string | null
  active: boolean
  created_at: string
  updated_at: string
  product_categories?: Pick<ProductCategory, "name" | "segment"> | null
}

/** Restaurante: opção do cardápio (ex.: Bacon, + R$ 4). */
export interface ProductOption {
  id: string
  name: string
  price: number
  /** Insumo que o adicional gasta (baixa no estoque ao fechar a conta) e quanto, na unidade do insumo. */
  ingredient_id?: string | null
  amount?: number | null
}

/** Restaurante: grupo de opções do produto (ponto da carne, tamanho, adicionais). */
export interface ProductOptionGroup {
  id: string
  name: string
  /** 0 = opcional; 1 = obrigatório escolher. */
  min: number
  max: number
  options: ProductOption[]
}

export interface ProductVariant {
  id: string
  organization_id: string
  product_id: string
  name: string
  barcode: string | null
  sku: string | null
  price: number
  cost_price: number | null
  stock_quantity: number
  active: boolean
  sort_order: number
  /** Combinação da grade (null = variante comum, ex.: sabor ou dose). */
  size?: string | null
  color?: string | null
  created_at: string
  updated_at: string
  products?: Pick<Product, "name" | "branch_id" | "track_inventory"> | null
}

export interface CashSession {
  id: string
  organization_id: string
  branch_id: string
  post_id: string | null
  user_profile_id: string | null
  employee_id: string | null
  opened_at: string
  closed_at: string | null
  initial_amount: number
  expected_amount: number
  final_amount: number | null
  difference_amount: number | null
  status: CashSessionStatus
  notes: string | null
  created_at: string
  updated_at: string
  operational_posts?: Pick<OperationalPost, "name" | "type"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
  employees?: Pick<Employee, "name"> | null
}

export interface Sale {
  id: string
  organization_id: string
  branch_id: string
  cash_session_id: string | null
  post_id: string | null
  user_profile_id: string | null
  employee_id: string | null
  customer_id: string | null
  customer_name: string | null
  sale_mode: BusinessSegment | null
  /** Canal comercial gravado depois da venda (pos_attach_commercial): varejo ou atacado. */
  sale_channel?: "retail" | "wholesale" | null
  subtotal: number
  discount_amount: number
  total_amount: number
  status: SaleStatus
  sold_at: string
  cancelled_at: string | null
  manager_authorization: string | null
  notes: string | null
  created_at: string
  updated_at: string
  operational_posts?: Pick<OperationalPost, "name" | "type"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
  customers?: Pick<Customer, "customer_code" | "name" | "phone"> | null
}

export interface SaleItem {
  id: string
  organization_id: string
  sale_id: string
  product_id: string | null
  variant_id: string | null
  product_name: string
  quantity: number
  unit_price: number
  discount_amount: number
  total_amount: number
  created_at: string
}

export interface SalePayment {
  id: string
  organization_id: string
  sale_id: string
  method: PaymentMethod
  amount: number
  change_amount: number
  status: PaymentStatus
  paid_at: string
  notes: string | null
  created_at: string
}

export type FiscalEnvironment = "homologacao" | "producao"
export type FiscalProvider = "none" | "enotas" | "focusnfe" | "plugnotas" | "nuvemfiscal"
export type FiscalTaxRegime = "simples" | "simples_excesso" | "normal" | "mei"

/** Emitente fiscal de uma filial (só proprietário/administrador lê: tem o CSC). */
export interface FiscalSettings {
  id: string
  organization_id: string
  branch_id: string
  cnpj: string | null
  state_registration: string | null
  municipal_registration: string | null
  legal_name: string | null
  trade_name: string | null
  tax_regime: FiscalTaxRegime
  postal_code: string | null
  street: string | null
  street_number: string | null
  district: string | null
  city: string | null
  state: string | null
  ibge_city_code: string | null
  phone: string | null
  environment: FiscalEnvironment
  nfce_series: number
  nfce_next_number: number
  csc_id: string | null
  csc_token: string | null
  default_cfop: string
  provider: FiscalProvider
  provider_company_id: string | null
  certificate_expires_at: string | null
  created_at: string
  updated_at: string
}

export interface FiscalDocument {
  id: string
  organization_id: string
  branch_id: string
  sale_id: string
  created_by: string | null
  doc_type: FiscalDocumentType
  status: FiscalDocumentStatus
  operation_mode: FiscalDocumentOperationMode
  series: string
  number: number
  fiscal_key: string
  sefaz_protocol: string | null
  sefaz_authorized_at: string | null
  sefaz_rejection_reason: string | null
  /** Notas de verdade (supabase/fiscal_emission_setup.sql). */
  environment?: FiscalEnvironment | null
  access_key?: string | null
  provider?: FiscalProvider | null
  gateway_id?: string | null
  gateway_status?: string | null
  danfe_url?: string | null
  xml_url?: string | null
  issuer_snapshot: Record<string, unknown>
  customer_snapshot: Record<string, unknown>
  totals_snapshot: Record<string, unknown>
  notes: string | null
  issued_at: string
  cancelled_at: string | null
  created_at: string
  updated_at: string
  branches?: Pick<Branch, "name"> | null
  sales?: Pick<Sale, "id" | "customer_name" | "total_amount" | "sold_at"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
}

export type ProductionOrderStatus =
  | "pending"
  | "in_production"
  | "ready"
  | "delivered"
  | "cancelled"

export type ProductionOrderPriority = "normal" | "high" | "urgent"

export interface ProductionOrderItem {
  id: string
  organization_id: string
  production_order_id: string
  product_id: string | null
  variant_id: string | null
  product_name: string
  quantity: number
  notes: string | null
  sort_order: number
  created_at: string
}

export interface ProductionOrder {
  id: string
  organization_id: string
  branch_id: string
  order_code: string
  customer_id: string | null
  customer_name: string
  customer_phone: string | null
  status: ProductionOrderStatus
  priority: ProductionOrderPriority
  ordered_at: string
  promised_at: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  branches?: Pick<Branch, "name"> | null
  customers?: Pick<Customer, "customer_code" | "name" | "phone"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
  production_order_items?: ProductionOrderItem[] | null
}

export type CustomerStatus = "active" | "inactive" | "blocked"

export interface Customer {
  id: string
  organization_id: string
  branch_id: string | null
  customer_code: string
  name: string
  document: string | null
  phone: string | null
  email: string | null
  birth_date: string | null
  status: CustomerStatus
  postal_code: string | null
  address_line: string | null
  address_number: string | null
  complement: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  reference: string | null
  notes: string | null
  marketing_opt_in: boolean
  // Dados comerciais (crediário, tabela de preço e cobrança).
  credit_limit?: number
  customer_class?: CustomerClass | null
  payment_terms_days?: number | null
  special_terms?: string | null
  price_table_id?: string | null
  billing_postal_code?: string | null
  billing_address_line?: string | null
  billing_address_number?: string | null
  billing_neighborhood?: string | null
  billing_city?: string | null
  billing_state?: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  branches?: Pick<Branch, "name"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
}

export type CustomerClass = "A" | "B" | "C"

export type DeliverySource = "manual" | "pos" | "restaurant"
export type DeliveryStatus =
  | "pending"
  | "preparing"
  | "ready_for_dispatch"
  | "out_for_delivery"
  | "delivered"
  | "failed"
  | "cancelled"
export type DeliveryPriority = "normal" | "urgent"
export type DeliveryPaymentStatus = "pending" | "paid" | "collect_on_delivery"

export interface DeliveryItem {
  name: string
  quantity: number
  notes?: string | null
}

export interface DeliveryOrder {
  id: string
  organization_id: string
  branch_id: string
  sale_id: string | null
  customer_id: string | null
  created_by: string | null
  assigned_employee_id: string | null
  source: DeliverySource
  status: DeliveryStatus
  priority: DeliveryPriority
  customer_name: string
  customer_phone: string | null
  postal_code: string | null
  address_line: string
  address_number: string | null
  complement: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  reference: string | null
  courier_name: string | null
  delivery_fee: number
  order_amount: number
  total_amount: number
  payment_status: DeliveryPaymentStatus
  scheduled_for: string | null
  estimated_delivery_at: string | null
  dispatched_at: string | null
  delivered_at: string | null
  cancelled_at: string | null
  notes: string | null
  items: DeliveryItem[]
  created_at: string
  updated_at: string
  branches?: Pick<Branch, "name"> | null
  sales?: Pick<Sale, "id" | "customer_name" | "total_amount" | "sold_at"> | null
  employees?: Pick<Employee, "name"> | null
  user_profiles?: Pick<UserProfile, "name"> | null
  customers?: Pick<Customer, "name" | "phone"> | null
}

export interface PosCashMovement {
  id: string
  organization_id: string
  branch_id: string
  cash_session_id: string
  post_id: string | null
  movement_type: PosCashMovementType
  amount: number
  created_by: string | null
  occurred_at: string
  notes: string | null
  created_at: string
  user_profiles?: Pick<UserProfile, "name"> | null
}

export interface Subscription {
  id: string
  organization_id: string
  plan: SubscriptionPlan
  status: SubscriptionStatus
  max_branches: number
  max_employees: number
  trial_ends_at: string | null
  current_period_start: string | null
  current_period_end: string | null
  created_at: string
  updated_at: string
}
