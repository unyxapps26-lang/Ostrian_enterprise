import { parseQuestion } from "@/features/frontstore/formQuestions"
import type { CashierDiscountRecord, DiscountReason } from "@/features/pos/cashierDiscount"
import type { CoinDepositRecord, CoinDepositStatus } from "@/features/pos/coinDeposit"
import {
  cleanItems,
  parseItems,
  type CustomerOrderInput,
  type CustomerOrderRecord,
  type CustomerOrderStatus,
} from "@/features/pos/customerOrder"
import {
  DEFAULT_COIN_RATES,
  sanitizeRates,
  type CoinExchangeRecord,
  type CoinExchangeResult,
  type CoinRates,
} from "@/features/pos/coinExchange"
import { supabase } from "@/lib/supabase"
import { fetchAllPages } from "@/lib/fetchAllPages"
import { getActionMeta } from "@/lib/status"
import { planConfig } from "@/lib/plans"
import type {
  CustomerClass,
  AttendanceEvent,
  AttendanceEventType,
  AuditLog,
  Branch,
  BusinessSegment,
  CashMovement,
  CashMovementType,
  CashSession,
  CashSessionStatus,
  ChecklistProcedure,
  ChecklistProcedureFrequency,
  ChecklistApprovalStatus,
  ChecklistRun,
  ChecklistRunItemResult,
  CommsPost,
  CommsPostComment,
  DashboardRow,
  Customer,
  CustomerStatus,
  DeliveryItem,
  DeliveryOrder,
  DeliveryPaymentStatus,
  DeliveryPriority,
  DeliverySource,
  DeliveryStatus,
  Employee,
  EmployeeWithRelations,
  FiscalDocument,
  FiscalDocumentType,
  Invitation,
  Module,
  OrganizationModule,
  OperationalPost,
  OperationalPostType,
  OperationalSettings,
  OperationalForm,
  OperationalFormResponse,
  OperationalNote,
  OperationalNoteStatus,
  OperationalBreak,
  OperationalBreakSettings,
  OperationalBreakType,
  OperationalQueueSeverity,
  OperationalQueueSignal,
  OperationalQueueStatus,
  OperationalQueueType,
  OperationalSupportPriority,
  OperationalStatus,
  OperationalStatusRecord,
  Organization,
  PaymentMethod,
  PosCashMovement,
  PosCashMovementType,
  PostAllocation,
  Product,
  ProductOptionGroup,
  ProductCategory,
  ProductCategorySegment,
  ProductKind,
  ProductVariant,
  ProductionOrder,
  ProductionOrderPriority,
  ProductionOrderStatus,
  Sale,
  SaleItem,
  SalesMode,
  SalePayment,
  Schedule,
  ScheduleStatus,
  ScheduleWithRelations,
  Sector,
  Subscription,
  SubscriptionPlan,
  TrainingItem,
  TrainingProgress,
  TrainingType,
  UserProfile,
} from "@/types/domain"

export interface BulkImportResult {
  created: number
  updated?: number
  skipped: number
  errors: string[]
}

const CHECKLIST_MANAGER_ROLES = new Set([
  "owner",
  "admin",
  "branch_manager",
  "supervisor",
])

export interface EmployeeImportInput {
  branch_id: string
  sector_id: string | null
  name: string
  role: string | null
  phone: string | null
  document: string | null
  notes: string | null
  pos_password?: string | null
}

export interface ScheduleImportInput {
  branch_id: string
  employee_id: string
  work_date: string
  start_time: string | null
  break_start: string | null
  break_end: string | null
  end_time: string | null
  status: ScheduleStatus
  notes: string | null
}

export interface OperationalPostInput {
  branch_id: string
  sector_id: string | null
  name: string
  type: OperationalPostType
  active?: boolean
}

export interface OperationalQueueInput {
  branch_id: string
  post_id?: string | null
  sector_id?: string | null
  queue_type: OperationalQueueType
  severity: OperationalQueueSeverity
  title: string
  customer_count?: number
  wait_minutes?: number
  required_posts?: number | null
  active_posts?: number | null
  notes?: string | null
}

export interface OperationalBreakReleaseInput {
  employee_id: string
  allocation_id: string
  post_id: string
  schedule_id?: string | null
  break_type: OperationalBreakType
  notes?: string | null
  /** Horário real da saída para o intervalo (ISO), quando o fiscal registra com atraso. */
  started_at?: string | null
}

function raise(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

function isMissingOperationalSettings(error: { code?: string; message: string } | null) {
  if (!error) return false
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.message.includes("operational_settings")
  )
}

function isMissingAllocationFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  const mentionsAllocationObject =
    message.includes("operational_posts") ||
    message.includes("post_allocations") ||
    message.includes("cash_movements") ||
    message.includes("allocate_post") ||
    message.includes("transfer_post_allocation") ||
    message.includes("finalize_post_allocation") ||
    message.includes("confirm_cash_movement") ||
    message.includes("create_operational_post") ||
    message.includes("update_operational_post_record") ||
    message.includes("setup_segment_defaults")

  return (
    mentionsAllocationObject &&
    (
      error.code === "42P01" ||
      error.code === "PGRST202" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function isMissingFiscalFlowFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  return (
    message.includes("operational_queue") &&
    (
      error.code === "42P01" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function allocationFeatureMessage() {
  return "Os recursos de postos operacionais ainda nao apareceram na API do Supabase. Rode o supabase/onboarding_first_access.sql atualizado no SQL Editor, aguarde alguns segundos e recarregue o app."
}

function isMissingOperationalBreakFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  const mentionsBreakObject =
    message.includes("operational_breaks") ||
    message.includes("operational_break_settings") ||
    message.includes("release_employee_break") ||
    message.includes("return_employee_break") ||
    message.includes("cancel_employee_break") ||
    message.includes("reschedule_employee_break") ||
    message.includes("register_employee_break_delay")

  return (
    mentionsBreakObject &&
    (
      error.code === "42P01" ||
      error.code === "PGRST202" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function operationalBreakFeatureMessage() {
  return "O modulo de liberacoes operacionais ainda nao apareceu na API do Supabase. Rode supabase/operational_breaks_setup.sql no SQL Editor, aguarde alguns segundos e recarregue o app."
}

function isMissingChecklistFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  const mentionsChecklist =
    message.includes("checklist_procedures") ||
    message.includes("checklist_runs")

  return (
    mentionsChecklist &&
    (
      error.code === "42P01" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function checklistFeatureMessage() {
  return "Modulo de checklists e procedimentos ainda nao instalado. Rode supabase/checklists_procedures.sql no SQL Editor do Supabase e recarregue o app."
}

function isMissingAiAgentSnapshotFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  return (
    message.includes("ai_agent_snapshots") &&
    (
      error.code === "42P01" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function isMissingAiAgentActionsFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  return (
    message.includes("ai_agent_actions") &&
    (
      error.code === "42P01" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function isMissingFrontStoreFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  const mentionsFrontStore =
    message.includes("operational_notes") ||
    message.includes("operational_forms") ||
    message.includes("operational_form_responses")

  return (
    mentionsFrontStore &&
    (
      error.code === "42P01" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function frontStoreFeatureMessage() {
  return "Modulos de apoio da frente de loja ainda nao instalados. Rode supabase/front_store_support_setup.sql no SQL Editor do Supabase e recarregue o app."
}

function isMissingProfileRpc(error: { code?: string; message: string } | null) {
  if (!error) return false
  return (
    error.code === "PGRST202" ||
    error.message.includes("update_current_user_profile")
  )
}

function isMissingPlanRpc(error: { code?: string; message: string } | null) {
  if (!error) return false
  return (
    error.code === "PGRST202" ||
    error.message.includes("update_organization_plan")
  )
}

function isMissingOperationalActionRpc(
  error: { code?: string; message: string } | null
) {
  if (!error) return false
  return (
    error.code === "PGRST202" ||
    error.message.includes("record_operational_action")
  )
}

function shouldFallbackOperationalAction(
  eventType: AttendanceEventType,
  error: { code?: string; message: string } | null
) {
  if (isMissingOperationalActionRpc(error)) return true

  return (
    eventType === "saida_confirmada" &&
    Boolean(error?.message.includes("Esta acao nao e permitida"))
  ) || (
    eventType === "falta_detectada" &&
    Boolean(error?.message.includes("Esta acao nao e permitida"))
  )
}

function isMissingBreakAlreadyDoneRpc(
  error: { code?: string; message: string } | null
) {
  if (!error) return false
  return (
    error.code === "PGRST202" ||
    error.message.includes("record_break_already_done")
  )
}

function isBreakAlreadyDoneMissingEntry(
  error: { message: string } | null
) {
  return Boolean(
    error?.message.includes(
      "Confirme a entrada antes de marcar o intervalo como feito"
    )
  )
}

function isUnsupportedFinalizedStatus(
  error: { code?: string; message: string } | null
) {
  if (!error) return false
  return (
    error.message.includes("finalizado") &&
    error.message.includes("operational_status_type")
  )
}

function scheduleStatusForEvent(
  eventType: AttendanceEventType
): ScheduleStatus | null {
  const map: Partial<Record<AttendanceEventType, ScheduleStatus>> = {
    entrada_confirmada: "working",
    falta_detectada: "absent",
    intervalo_iniciado: "on_break",
    retorno_confirmado: "returned",
    saida_confirmada: "finished",
  }

  return map[eventType] ?? null
}

async function createAuditLog(
  profile: UserProfile,
  input: {
    branch_id?: string | null
    action: string
    entity_type: string
    entity_id?: string | null
    old_value?: unknown
    new_value?: unknown
  }
) {
  const { error } = await supabase.from("audit_logs").insert({
    organization_id: profile.organization_id,
    branch_id: input.branch_id ?? null,
    user_id: profile.id,
    action: input.action,
    entity_type: input.entity_type,
    entity_id: input.entity_id ?? null,
    old_value: input.old_value ?? null,
    new_value: input.new_value ?? null,
  })

  raise(error)
}

async function createOperationalActionBlockedAudit(
  profile: UserProfile,
  input: {
    branch_id: string
    employee_id: string
    schedule_id: string
    event_type: AttendanceEventType | "intervalo_ja_feito"
    reason: string
    notes?: string | null
  }
) {
  try {
    await createAuditLog(profile, {
      branch_id: input.branch_id,
      action: "operational_action_blocked",
      entity_type: "operational_status",
      entity_id: input.schedule_id,
      old_value: null,
      new_value: {
        employee_id: input.employee_id,
        schedule_id: input.schedule_id,
        requested_event_type: input.event_type,
        reason: input.reason,
        notes: input.notes ?? null,
        blocked_at: new Date().toISOString(),
      },
    })
  } catch (error) {
    console.warn(
      "Nao foi possivel auditar acao operacional bloqueada:",
      error instanceof Error ? error.message : error
    )
  }
}

function normalizeText(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
}

function cleanDocument(value: string | null | undefined) {
  return (value ?? "").replace(/\D/g, "")
}

function cleanEmployeeDocument(value: string | null | undefined) {
  const raw = (value ?? "").trim()
  if (!raw || raw.includes("@")) return ""

  const digits = cleanDocument(raw)
  if (!digits) return ""

  if (digits.length !== 11 && digits.length !== 14) {
    throw new Error("CPF/documento do colaborador deve ter 11 ou 14 numeros.")
  }

  return digits
}

function scheduleClearsTimes(status: ScheduleStatus | undefined) {
  return status === "day_off" || status === "banked_hours"
}

function normalizeChecklistItems(items: string[]) {
  return Array.from(
    new Set(
      items
        .map((item) => item.trim())
        .filter(Boolean)
    )
  )
}

function normalizeChecklistItemResults(
  requiredItems: string[],
  checkedItems: string[],
  itemResults?: ChecklistRunItemResult[]
) {
  return requiredItems.map((item) => {
    const provided = itemResults?.find((result) => result.item === item)
    return {
      item,
      checked: checkedItems.includes(item),
      evidence: provided?.evidence?.trim() || null,
      occurrence: provided?.occurrence?.trim() || null,
    }
  })
}

function localDateKeyFrom(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function dueAtFromTime(dueTime: string | null | undefined, baseDate: Date) {
  if (!dueTime) return null
  const [hours, minutes] = dueTime.slice(0, 5).split(":").map(Number)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null
  const [year, month, day] = localDateKeyFrom(baseDate).split("-").map(Number)
  return new Date(year, month - 1, day, hours, minutes, 0, 0).toISOString()
}

function timeToMinutes(value: string | null | undefined) {
  if (!value) return null
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null
  return hours * 60 + minutes
}

function friendlyDatabaseError(error: { code?: string; message: string } | null) {
  if (!error) return null
  if (error.code === "23505" && error.message.includes("schedules")) {
    return "Este colaborador ja possui escala nesta data."
  }
  return error.message
}

async function validateBranchAndSector(
  profile: UserProfile,
  branchId: string,
  sectorId?: string | null
) {
  const { data: branch, error: branchError } = await supabase
    .from("branches")
    .select("id, organization_id, active")
    .eq("id", branchId)
    .maybeSingle()

  raise(branchError)

  if (!branch || branch.organization_id !== profile.organization_id) {
    throw new Error("Filial invalida para esta organizacao.")
  }

  if (!branch.active) {
    throw new Error("Nao e possivel usar uma filial inativa.")
  }

  if (!sectorId) return

  const { data: sector, error: sectorError } = await supabase
    .from("sectors")
    .select("id, organization_id, branch_id, active")
    .eq("id", sectorId)
    .maybeSingle()

  raise(sectorError)

  if (
    !sector ||
    sector.organization_id !== profile.organization_id ||
    sector.branch_id !== branchId
  ) {
    throw new Error("O setor selecionado nao pertence a filial informada.")
  }

  if (!sector.active) {
    throw new Error("Nao e possivel usar um setor inativo.")
  }
}

async function ensureEmployeeLimit(profile: UserProfile, extraActiveEmployees = 1) {
  const organization = await getOrganization(profile.organization_id)
  const subscription = await getSubscription(profile.organization_id)
  const effectivePlan = organization?.plan ?? subscription?.plan ?? "starter"
  const configuredLimit = planConfig[effectivePlan].maxEmployees
  const maxEmployees =
    configuredLimit === null
      ? 0
      : subscription?.plan === effectivePlan
        ? subscription.max_employees
        : configuredLimit

  if (!maxEmployees) return

  const { count, error } = await supabase
    .from("employees")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", profile.organization_id)
    .eq("active", true)

  raise(error)

  if ((count ?? 0) + extraActiveEmployees > maxEmployees) {
    throw new Error(
      `Limite do plano atingido: ${maxEmployees} colaboradores ativos.`
    )
  }
}

async function ensureBranchLimit(profile: UserProfile, extraActiveBranches = 1) {
  const organization = await getOrganization(profile.organization_id)
  const subscription = await getSubscription(profile.organization_id)
  const effectivePlan = organization?.plan ?? subscription?.plan ?? "starter"
  const configuredLimit = planConfig[effectivePlan].maxBranches
  const maxBranches =
    configuredLimit === null
      ? 0
      : subscription?.plan === effectivePlan
        ? subscription.max_branches
        : configuredLimit

  if (!maxBranches) return

  const { count, error } = await supabase
    .from("branches")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", profile.organization_id)
    .eq("active", true)

  raise(error)

  if ((count ?? 0) + extraActiveBranches > maxBranches) {
    throw new Error(`Limite do plano atingido: ${maxBranches} filiais ativas.`)
  }
}

async function ensureEmployeeDocumentIsUnique(
  profile: UserProfile,
  document: string | null | undefined,
  ignoreEmployeeId?: string
) {
  const cleaned = cleanDocument(document)
  if (!cleaned) return

  let query = supabase
    .from("employees")
    .select("id, document")
    .eq("organization_id", profile.organization_id)

  if (ignoreEmployeeId) query = query.neq("id", ignoreEmployeeId)

  const { data, error } = await query

  raise(error)

  if ((data ?? []).some((employee) => cleanDocument(employee.document) === cleaned)) {
    throw new Error("Ja existe um colaborador com este documento.")
  }
}

async function validateScheduleEmployee(
  profile: UserProfile,
  branchId: string,
  employeeId: string
) {
  await validateBranchAndSector(profile, branchId)

  const { data: employee, error } = await supabase
    .from("employees")
    .select("id, organization_id, branch_id, active")
    .eq("id", employeeId)
    .maybeSingle()

  raise(error)

  if (!employee || employee.organization_id !== profile.organization_id) {
    throw new Error("Colaborador invalido para esta organizacao.")
  }

  if (employee.branch_id !== branchId) {
    throw new Error("O colaborador selecionado nao pertence a filial da escala.")
  }

  if (!employee.active) {
    throw new Error("Nao e possivel escalar um colaborador inativo.")
  }
}

function normalizeScheduleInput<T extends Partial<ScheduleImportInput>>(input: T) {
  const normalized = { ...input }

  if (scheduleClearsTimes(normalized.status)) {
    normalized.start_time = null
    normalized.break_start = null
    normalized.break_end = null
    normalized.end_time = null
    return normalized
  }

  const orderedTimes = [
    ["entrada", normalized.start_time],
    ["saida para intervalo", normalized.break_start],
    ["retorno", normalized.break_end],
    ["saida final", normalized.end_time],
  ] as const

  let previous: number | null = null
  let previousLabel = ""

  for (const [label, value] of orderedTimes) {
    const minutes = timeToMinutes(value)
    if (minutes === null) continue

    if (previous !== null && minutes <= previous) {
      throw new Error(
        `Horario invalido: ${label} deve ser depois de ${previousLabel}.`
      )
    }

    previous = minutes
    previousLabel = label
  }

  return normalized
}

export async function getCurrentProfile() {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  raise(userError)
  if (!user) return null

  const { data, error } = await supabase
    .from("user_profiles")
    .select("*")
    .eq("auth_user_id", user.id)
    .maybeSingle()

  raise(error)
  return data as UserProfile | null
}

export interface OnboardingProfileInput {
  profileName: string
  organizationName: string
  tradeName: string | null
  document: string | null
  segment: BusinessSegment
  branchName: string
  city: string | null
  state: string | null
  address: string | null
}

export async function completeCurrentUserOnboarding(input: OnboardingProfileInput) {
  const { data, error } = await supabase.rpc("complete_current_user_onboarding", {
    p_profile_name: input.profileName,
    p_organization_name: input.organizationName,
    p_trade_name: input.tradeName,
    p_document: input.document,
    p_segment: input.segment,
    p_branch_name: input.branchName,
    p_city: input.city,
    p_state: input.state,
    p_address: input.address,
  })

  if (error) {
    const missingFunction =
      error.code === "PGRST202" ||
      error.message.includes("complete_current_user_onboarding")

    if (missingFunction) {
      throw new Error(
        "Onboarding ainda nao instalado no Supabase. Rode supabase/onboarding_first_access.sql no SQL Editor e tente novamente."
      )
    }

    throw new Error(error.message)
  }

  return data as string
}

/** Atacado/Varejo: grava como a loja vende; no atacado cria a tabela de preço "Atacado" se faltar. */
export async function setRetailSalesMode(mode: SalesMode) {
  const { error } = await supabase.rpc("set_retail_sales_mode", { p_mode: mode })
  if (error) throw new Error(error.message)
}

/** Pedido mínimo do pedido de venda (vazio ou 0 = sem mínimo). Conferido no banco ao virar pedido. */
export async function setMinSalesOrder(amount: number | null) {
  const { error } = await supabase.rpc("set_min_sales_order", { p_amount: amount ?? 0 })
  if (error) throw new Error(error.message)
}

export async function getOrganization(organizationId: string) {
  const { data, error } = await supabase
    .from("organizations")
    .select("*")
    .eq("id", organizationId)
    .maybeSingle()

  raise(error)
  return data as Organization | null
}

export async function updateOrganization(
  profile: UserProfile,
  input: {
    name: string
    trade_name: string | null
    document: string | null
  }
) {
  const { data: previous, error: previousError } = await supabase
    .from("organizations")
    .select("*")
    .eq("id", profile.organization_id)
    .maybeSingle()

  raise(previousError)

  const { data, error } = await supabase
    .from("organizations")
    .update(input)
    .eq("id", profile.organization_id)
    .select("*")
    .single()

  raise(error)

  await createAuditLog(profile, {
    action: "organization_updated",
    entity_type: "organizations",
    entity_id: data.id,
    old_value: previous,
    new_value: data,
  })

  return data as Organization
}

export async function updateOrganizationPlan(plan: SubscriptionPlan) {
  const { data, error } = await supabase
    .rpc("update_organization_plan", { p_plan: plan })

  if (isMissingPlanRpc(error)) {
    throw new Error(
      "Sistema de planos ainda nao instalado no Supabase. Rode supabase/onboarding_first_access.sql no SQL Editor e tente novamente."
    )
  }
  raise(error)

  return data as Organization
}

export async function updateCurrentUserProfile(
  profile: UserProfile,
  input: {
    name: string
    email: string
    branch_id: string | null
  }
) {
  const nextEmail = input.email.trim().toLowerCase()

  if (nextEmail !== profile.email.toLowerCase()) {
    const { error: authError } = await supabase.auth.updateUser({
      email: nextEmail,
    })

    raise(authError)
  }

  const { data, error } = await supabase.rpc("update_current_user_profile", {
    p_name: input.name.trim(),
    p_email: nextEmail,
    p_branch_id: input.branch_id,
  })

  if (isMissingProfileRpc(error)) {
    throw new Error(
      "Edicao de perfil ainda nao instalada no Supabase. Rode supabase/onboarding_first_access.sql no SQL Editor e tente novamente."
    )
  }

  raise(error)
  return data as UserProfile
}

export async function updateCurrentUserPassword(
  profile: UserProfile,
  password: string
) {
  const { error } = await supabase.auth.updateUser({ password })

  raise(error)

  await createAuditLog(profile, {
    action: "password_updated",
    entity_type: "user_profiles",
    entity_id: profile.id,
    old_value: null,
    new_value: { updated: true },
  })
}

export interface OperationalSettingsInput {
  branch_id: string | null
  mode: BusinessSegment
  late_tolerance_minutes: number
  break_tolerance_minutes: number
  require_cashier_cash_count: boolean
  require_coverage_before_break: boolean
  block_break_on_peak_hours: boolean
  require_responsible_presence: boolean
  queue_attention_threshold: number
  queue_critical_threshold: number
  cash_count_alert_amount: number
  coffee_break_enabled: boolean
  coffee_break_duration_minutes: number
  coffee_window_start: string | null
  coffee_window_end: string | null
  coffee_order: "inverse" | "same" | "none"
  peak_windows?: string | null
}

export async function getOperationalSettings(
  profile: UserProfile,
  branchId?: string | null
) {
  let query = supabase
    .from("operational_settings")
    .select("*")
    .eq("organization_id", profile.organization_id)

  if (branchId) {
    query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)
  } else {
    query = query.is("branch_id", null)
  }

  const { data, error } = await query

  if (isMissingOperationalSettings(error)) return null
  raise(error)

  const settings = (data ?? []) as OperationalSettings[]
  return (
    settings.find((item) => item.branch_id === branchId) ??
    settings.find((item) => item.branch_id === null) ??
    null
  )
}

export async function saveOperationalSettings(
  profile: UserProfile,
  input: OperationalSettingsInput
) {
  const branchId = input.branch_id ?? null
  let existingQuery = supabase
    .from("operational_settings")
    .select("*")
    .eq("organization_id", profile.organization_id)
    .limit(1)

  if (branchId) {
    existingQuery = existingQuery.eq("branch_id", branchId)
  } else {
    existingQuery = existingQuery.is("branch_id", null)
  }

  const { data: existing, error: existingError } = await existingQuery.maybeSingle()

  if (isMissingOperationalSettings(existingError)) {
    throw new Error(
      "Modos operacionais ainda nao instalados no Supabase. Rode supabase/onboarding_first_access.sql no SQL Editor e tente novamente."
    )
  }

  raise(existingError)

  const payload = {
    ...input,
    branch_id: branchId,
    organization_id: profile.organization_id,
  }

  const request = existing?.id
    ? supabase
        .from("operational_settings")
        .update(payload)
        .eq("id", existing.id)
        .select("*")
        .single()
    : supabase
        .from("operational_settings")
        .insert(payload)
        .select("*")
        .single()

  const { data, error } = await request

  if (isMissingOperationalSettings(error)) {
    throw new Error(
      "Modos operacionais ainda nao instalados no Supabase. Rode supabase/onboarding_first_access.sql no SQL Editor e tente novamente."
    )
  }

  raise(error)

  await createAuditLog(profile, {
    branch_id: branchId,
    action: existing?.id
      ? "operational_settings_updated"
      : "operational_settings_created",
    entity_type: "operational_settings",
    entity_id: data.id,
    old_value: existing ?? null,
    new_value: data,
  })

  return data as OperationalSettings
}

export async function listBranches(organizationId: string) {
  const { data, error } = await supabase
    .from("branches")
    .select("*")
    .eq("organization_id", organizationId)
    .order("name")

  raise(error)
  return (data ?? []) as Branch[]
}

export async function createBranch(
  profile: UserProfile,
  input: Pick<Branch, "name" | "city" | "state" | "address">
) {
  await ensureBranchLimit(profile)

  const { data, error } = await supabase
    .from("branches")
    .insert({
      ...input,
      organization_id: profile.organization_id,
    })
    .select("*")
    .single()

  raise(error)
  return data as Branch
}

export async function listSectors(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("sectors")
    .select("*, branches(name)")
    .order("name")

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as Sector[]
}

export async function createSector(
  profile: UserProfile,
  input: {
    branch_id: string
    name: string
    description: string | null
  }
) {
  const { data, error } = await supabase
    .from("sectors")
    .insert({
      ...input,
      organization_id: profile.organization_id,
    })
    .select("*, branches(name)")
    .single()

  raise(error)
  return data as Sector
}

export async function listEmployees(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("employees")
    .select("*, branches(name), sectors(name)")
    .order("active", { ascending: false })
    .order("name")

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as EmployeeWithRelations[]
}

export async function createEmployee(
  profile: UserProfile,
  input: EmployeeImportInput
) {
  const { pos_password, ...employeeInput } = input
  const payload = {
    ...employeeInput,
    name: employeeInput.name.trim(),
    role: employeeInput.role?.trim() || null,
    phone: employeeInput.phone?.trim() || null,
    document: cleanEmployeeDocument(employeeInput.document) || null,
    notes: employeeInput.notes?.trim() || null,
  }

  if (!payload.name) throw new Error("Informe o nome do colaborador.")

  await validateBranchAndSector(profile, payload.branch_id, payload.sector_id)
  await ensureEmployeeLimit(profile)
  await ensureEmployeeDocumentIsUnique(profile, payload.document)

  const { data, error } = await supabase
    .from("employees")
    .insert({
      ...payload,
      organization_id: profile.organization_id,
    })
    .select("*, branches(name), sectors(name)")
    .single()

  raise(error)

  if (pos_password?.trim()) {
    await setEmployeePosPassword(profile, data.id, pos_password)
  }

  await createAuditLog(profile, {
    branch_id: data.branch_id,
    action: "employee_created",
    entity_type: "employees",
    entity_id: data.id,
    old_value: null,
    new_value: data,
  })

  return data as EmployeeWithRelations
}

export async function updateEmployee(
  profile: UserProfile,
  employeeId: string,
  input: Partial<
    Pick<
      Employee,
      "active" | "branch_id" | "sector_id" | "name" | "role" | "phone" | "document" | "notes"
    >
  > & { pos_password?: string | null }
) {
  const { pos_password, ...employeeInput } = input
  const { data: previous, error: previousError } = await supabase
    .from("employees")
    .select("*")
    .eq("id", employeeId)
    .maybeSingle()

  raise(previousError)

  if (!previous || previous.organization_id !== profile.organization_id) {
    throw new Error("Colaborador nao encontrado.")
  }

  const payload = { ...employeeInput }

  if (typeof payload.name === "string") {
    payload.name = payload.name.trim()
    if (!payload.name) throw new Error("Informe o nome do colaborador.")
  }

  if (typeof payload.role === "string") payload.role = payload.role.trim() || null
  if (typeof payload.phone === "string") payload.phone = payload.phone.trim() || null
  if (typeof payload.notes === "string") payload.notes = payload.notes.trim() || null
  if (typeof payload.document === "string") {
    payload.document = cleanEmployeeDocument(payload.document) || null
  }

  const nextBranchId = payload.branch_id ?? previous.branch_id
  const nextSectorId =
    payload.sector_id === undefined ? previous.sector_id : payload.sector_id

  await validateBranchAndSector(profile, nextBranchId, nextSectorId)
  await ensureEmployeeDocumentIsUnique(profile, payload.document, employeeId)

  if (previous.active === false && payload.active === true) {
    await ensureEmployeeLimit(profile)
  }

  const { data, error } = await supabase
    .from("employees")
    .update(payload)
    .eq("id", employeeId)
    .select("*, branches(name), sectors(name)")
    .single()

  raise(error)

  if (pos_password?.trim()) {
    await setEmployeePosPassword(profile, data.id, pos_password)
  }

  await createAuditLog(profile, {
    branch_id: data.branch_id,
    action:
      payload.active === false
        ? "employee_deactivated"
        : payload.active === true
          ? "employee_activated"
          : "employee_updated",
    entity_type: "employees",
    entity_id: data.id,
    old_value: previous,
    new_value: data,
  })

  return data as EmployeeWithRelations
}

export async function deleteEmployees(
  profile: UserProfile,
  employeeIds: string[]
) {
  const ids = Array.from(new Set(employeeIds.filter(Boolean)))
  if (ids.length === 0) throw new Error("Selecione ao menos um colaborador.")

  const { data, error } = await supabase
    .from("employees")
    .delete()
    .eq("organization_id", profile.organization_id)
    .in("id", ids)
    .select("id")

  if (error) {
    if (error.code === "23503") {
      throw new Error(
        "Não foi possível excluir: há registros ligados a este colaborador (vendas, caixa ou outros). Use \"Desativar\" para tirá-lo das escalas."
      )
    }
    throw new Error(error.message)
  }

  const deleted = data?.length ?? 0
  if (deleted === 0) {
    throw new Error(
      "Nenhum colaborador foi excluído. Você não tem permissão para excluir colaboradores desta filial, ou a assinatura da empresa está bloqueada para alterações."
    )
  }
  if (deleted < ids.length) {
    throw new Error(
      `Só ${deleted} de ${ids.length} colaborador(es) foram excluídos. Os demais são de filiais que você não gerencia.`
    )
  }
}

export async function deactivateEmployees(
  profile: UserProfile,
  employeeIds: string[]
) {
  const ids = Array.from(new Set(employeeIds.filter(Boolean)))
  if (ids.length === 0) throw new Error("Selecione ao menos um colaborador.")

  const { data: previousRows, error: previousError } = await supabase
    .from("employees")
    .select("*")
    .in("id", ids)

  raise(previousError)

  const previousEmployees = (previousRows ?? []) as Employee[]
  const previousById = new Map(previousEmployees.map((employee) => [employee.id, employee]))
  const hasInvalidEmployee =
    previousEmployees.length !== ids.length ||
    previousEmployees.some(
      (employee) => employee.organization_id !== profile.organization_id
    )

  if (hasInvalidEmployee) {
    throw new Error("Um ou mais colaboradores nao foram encontrados.")
  }

  const activeIds = previousEmployees
    .filter((employee) => employee.active)
    .map((employee) => employee.id)

  if (activeIds.length === 0) return [] as EmployeeWithRelations[]

  const { data, error } = await supabase
    .from("employees")
    .update({ active: false })
    .eq("organization_id", profile.organization_id)
    .in("id", activeIds)
    .select("*, branches(name), sectors(name)")

  raise(error)

  for (const employee of data ?? []) {
    await createAuditLog(profile, {
      branch_id: employee.branch_id,
      action: "employee_deactivated",
      entity_type: "employees",
      entity_id: employee.id,
      old_value: previousById.get(employee.id),
      new_value: employee,
    })
  }

  return (data ?? []) as EmployeeWithRelations[]
}

export async function importEmployees(
  profile: UserProfile,
  rows: EmployeeImportInput[]
): Promise<BulkImportResult> {
  const errors: string[] = []

  const normalizedRows = rows
    .map((row, index) => {
      try {
        return {
          index,
          value: {
            ...row,
            name: row.name.trim(),
            role: row.role?.trim() || null,
            phone: row.phone?.trim() || null,
            document: cleanEmployeeDocument(row.document) || null,
            notes: row.notes?.trim() || null,
          },
        }
      } catch (error) {
        errors.push(
          `Linha ${index + 2}: ${
            error instanceof Error ? error.message : "documento invalido"
          }`
        )
        return null
      }
    })
    .filter((row): row is { index: number; value: EmployeeImportInput } => row !== null)
    .filter((row) => {
      if (!row.value.name) {
        errors.push(`Linha ${row.index + 2}: nome obrigatorio.`)
        return false
      }
      return true
    })

  if (normalizedRows.length === 0) {
    return { created: 0, skipped: rows.length, errors }
  }

  const { data: existing, error: existingError } = await supabase
    .from("employees")
    .select("id, branch_id, name, document")
    .eq("organization_id", profile.organization_id)

  raise(existingError)

  const existingDocuments = new Set(
    (existing ?? [])
      .map((employee) => cleanDocument(employee.document))
      .filter(Boolean)
  )
  const existingNameBranch = new Set(
    (existing ?? []).map(
      (employee) => `${employee.branch_id}:${normalizeText(employee.name)}`
    )
  )
  const seenDocuments = new Set<string>()
  const seenNameBranch = new Set<string>()
  const payload: Array<EmployeeImportInput & { organization_id: string }> = []

  for (const row of normalizedRows) {
    try {
      await validateBranchAndSector(
        profile,
        row.value.branch_id,
        row.value.sector_id
      )

      const document = cleanDocument(row.value.document)
      const nameBranchKey = `${row.value.branch_id}:${normalizeText(row.value.name)}`

      if (document && (existingDocuments.has(document) || seenDocuments.has(document))) {
        errors.push(`Linha ${row.index + 2}: documento ja cadastrado.`)
        continue
      }

      if (existingNameBranch.has(nameBranchKey) || seenNameBranch.has(nameBranchKey)) {
        errors.push(`Linha ${row.index + 2}: colaborador ja existe nesta filial.`)
        continue
      }

      if (document) seenDocuments.add(document)
      seenNameBranch.add(nameBranchKey)
      payload.push({
        ...row.value,
        document: document || null,
        organization_id: profile.organization_id,
      })
    } catch (error) {
      errors.push(
        `Linha ${row.index + 2}: ${
          error instanceof Error ? error.message : "registro invalido"
        }`
      )
    }
  }

  if (payload.length === 0) {
    return { created: 0, skipped: rows.length, errors }
  }

  await ensureEmployeeLimit(profile, payload.length)

  const { data, error } = await supabase
    .from("employees")
    .insert(payload)
    .select("*, branches(name), sectors(name)")

  raise(error)

  await createAuditLog(profile, {
    action: "employees_imported",
    entity_type: "employees",
    old_value: null,
    new_value: { created: data?.length ?? 0, skipped: rows.length - payload.length },
  })

  return {
    created: data?.length ?? 0,
    skipped: rows.length - payload.length,
    errors,
  }
}

export async function listSchedules(
  workDate: string,
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("schedules")
    .select("*, branches(name), employees(*, sectors(name))")
    .eq("work_date", workDate)
    .order("start_time", { nullsFirst: false })

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as ScheduleWithRelations[]
}

export async function listSchedulesRange(
  dateFrom: string,
  dateTo: string,
  branchId?: string | null,
  organizationId?: string | null
) {
  const build = () => {
    let query = supabase
      .from("schedules")
      .select("*, branches(name), employees(*, sectors(name))")
      .gte("work_date", dateFrom)
      .lte("work_date", dateTo)
      .order("work_date", { ascending: true })
      .order("start_time", { nullsFirst: false })
      .order("id", { ascending: true })

    if (organizationId) query = query.eq("organization_id", organizationId)
    if (branchId) query = query.eq("branch_id", branchId)
    return query
  }

  return fetchAllPages<ScheduleWithRelations>((from, to) => build().range(from, to))
}

export async function createSchedule(
  profile: UserProfile,
  input: ScheduleImportInput
) {
  await validateScheduleEmployee(profile, input.branch_id, input.employee_id)
  const normalizedInput = normalizeScheduleInput({
    ...input,
    notes: input.notes?.trim() || null,
  }) as ScheduleImportInput

  const { data, error } = await supabase
    .from("schedules")
    .insert({
      ...normalizedInput,
      organization_id: profile.organization_id,
    })
    .select("*, branches(name), employees(*, sectors(name))")
    .single()

  if (error) {
    throw new Error(friendlyDatabaseError(error) ?? error.message)
  }

  await createAuditLog(profile, {
    branch_id: data.branch_id,
    action: "schedule_created",
    entity_type: "schedules",
    entity_id: data.id,
    old_value: null,
    new_value: data,
  })

  return data as ScheduleWithRelations
}

export async function updateSchedule(
  profile: UserProfile,
  scheduleId: string,
  input: Partial<
    Pick<
      Schedule,
      "start_time" | "break_start" | "break_end" | "end_time" | "status" | "notes"
    >
  >
) {
  const { data: previous, error: previousError } = await supabase
    .from("schedules")
    .select("*")
    .eq("id", scheduleId)
    .maybeSingle()

  raise(previousError)

  if (!previous || previous.organization_id !== profile.organization_id) {
    throw new Error("Escala nao encontrada.")
  }

  const normalizedInput = normalizeScheduleInput({
    ...previous,
    ...input,
    notes: input.notes === undefined ? previous.notes : input.notes?.trim() || null,
  })

  const { data, error } = await supabase
    .from("schedules")
    .update({
      start_time: normalizedInput.start_time,
      break_start: normalizedInput.break_start,
      break_end: normalizedInput.break_end,
      end_time: normalizedInput.end_time,
      status: normalizedInput.status,
      notes: normalizedInput.notes,
    })
    .eq("id", scheduleId)
    .select("*, branches(name), employees(*, sectors(name))")
    .single()

  raise(error)

  await createAuditLog(profile, {
    branch_id: data.branch_id,
    action: "schedule_updated",
    entity_type: "schedules",
    entity_id: data.id,
    old_value: previous,
    new_value: data,
  })

  return data as ScheduleWithRelations
}

export async function deleteSchedule(profile: UserProfile, scheduleId: string) {
  const { data: previous, error: previousError } = await supabase
    .from("schedules")
    .select("*")
    .eq("id", scheduleId)
    .maybeSingle()

  raise(previousError)

  if (!previous || previous.organization_id !== profile.organization_id) {
    throw new Error("Escala nao encontrada.")
  }

  const { error } = await supabase
    .from("schedules")
    .delete()
    .eq("id", scheduleId)

  raise(error)

  await createAuditLog(profile, {
    branch_id: previous.branch_id,
    action: "schedule_deleted",
    entity_type: "schedules",
    entity_id: previous.id,
    old_value: previous,
    new_value: null,
  })
}

export async function deleteSchedulesBulk(
  profile: UserProfile,
  scheduleIds: string[]
) {
  const ids = Array.from(new Set(scheduleIds.filter(Boolean)))
  if (ids.length === 0) return

  const { error } = await supabase
    .from("schedules")
    .delete()
    .eq("organization_id", profile.organization_id)
    .in("id", ids)

  raise(error)
}

export async function listDashboardRows(
  workDate: string,
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("v_operational_dashboard")
    .select("*")
    .eq("work_date", workDate)
    .order("priority_level", { ascending: false })
    .order("delay_minutes", { ascending: false })

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as DashboardRow[]
}

export async function listOperationalStatuses(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("operational_status")
    .select("*, branches(name), employees(*, sectors(name)), schedules(work_date, start_time, break_start, break_end, end_time)")
    .order("priority_level", { ascending: false })
    .order("updated_at", { ascending: false })

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as OperationalStatusRecord[]
}

export async function listAttendanceEvents(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("attendance_events")
    .select("*, employees(name), branches(name)")
    .order("event_time", { ascending: false })
    .limit(60)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as AttendanceEvent[]
}

function dayRange(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number)
  return {
    start: new Date(year, month - 1, day).toISOString(),
    end: new Date(year, month - 1, day + 1).toISOString(),
  }
}

/** Eventos de presença de um colaborador no dia (chegada, intervalos, saída...). */
export async function listEmployeeDayEvents(employeeId: string, dateKey: string) {
  const { start, end } = dayRange(dateKey)
  const { data, error } = await supabase
    .from("attendance_events")
    .select("*")
    .eq("employee_id", employeeId)
    .gte("event_time", start)
    .lt("event_time", end)
    .order("event_time", { ascending: true })
    .limit(80)
  raise(error)
  return (data ?? []) as AttendanceEvent[]
}

/** Postos por onde o colaborador passou no dia (inclui alocações já encerradas). */
export async function listEmployeeDayAllocations(employeeId: string, dateKey: string) {
  const { start, end } = dayRange(dateKey)
  const { data, error } = await supabase
    .from("post_allocations")
    .select("*, operational_posts(name)")
    .eq("employee_id", employeeId)
    .gte("started_at", start)
    .lt("started_at", end)
    .order("started_at", { ascending: true })
    .limit(40)
  raise(error)
  return (data ?? []) as PostAllocation[]
}

export async function listOperationalPosts(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("operational_posts")
    .select("*, branches(name), sectors(name)")
    .order("active", { ascending: false })
    .order("name")

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  if (isMissingAllocationFeature(error)) return []
  raise(error)
  return (data ?? []) as OperationalPost[]
}

export async function createOperationalPost(
  _profile: UserProfile,
  input: OperationalPostInput
) {
  const name = input.name.trim()
  if (!name) throw new Error("Informe o nome do posto.")

  const { data: postId, error } = await supabase.rpc("create_operational_post", {
    p_branch_id: input.branch_id,
    p_name: name,
    p_type: input.type,
    p_sector_id: input.sector_id ?? null,
    p_active: input.active ?? true,
  })

  if (isMissingAllocationFeature(error)) throw new Error(allocationFeatureMessage())
  raise(error)

  const { data, error: fetchError } = await supabase
    .from("operational_posts")
    .select("*, branches(name), sectors(name)")
    .eq("id", postId as string)
    .single()

  if (fetchError) raise(fetchError)
  return data as OperationalPost
}

export async function updateOperationalPost(
  _profile: UserProfile,
  postId: string,
  input: Partial<Pick<OperationalPost, "name" | "type" | "sector_id" | "active">>
) {
  const { error } = await supabase.rpc("update_operational_post_record", {
    p_post_id:      postId,
    p_name:         input.name ?? null,
    p_type:         input.type ?? null,
    p_active:       input.active ?? null,
    p_sector_id:    input.sector_id !== undefined && input.sector_id !== null
                      ? input.sector_id
                      : null,
    p_clear_sector: input.sector_id === null,
  })

  if (isMissingAllocationFeature(error)) throw new Error(allocationFeatureMessage())
  raise(error)

  const { data, error: fetchError } = await supabase
    .from("operational_posts")
    .select("*, branches(name), sectors(name)")
    .eq("id", postId)
    .single()

  if (fetchError) raise(fetchError)
  return data as OperationalPost
}

export async function toggleOperationalPost(
  profile: UserProfile,
  postId: string,
  active: boolean
) {
  return updateOperationalPost(profile, postId, { active })
}

export async function listPostAllocations(
  branchId?: string | null,
  activeOnly = true,
  organizationId?: string | null
) {
  let query = supabase
    .from("post_allocations")
    .select(
      "*, operational_posts(*, branches(name), sectors(name)), employees(*, sectors(name)), schedules(work_date, start_time, break_start, break_end, end_time)"
    )
    .order("started_at", { ascending: false })
    .limit(activeOnly ? 200 : 500)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)
  if (activeOnly) {
    query = query
      .is("ended_at", null)
      .in("status", ["alocado", "aguardando_troca", "em_troca"])
  }

  const { data, error } = await query
  if (isMissingAllocationFeature(error)) return []
  raise(error)
  return (data ?? []) as PostAllocation[]
}

export async function listAllocationHistory(
  branchId?: string | null,
  organizationId?: string | null
) {
  return listPostAllocations(branchId, false, organizationId)
}

export async function listOperationalBreaks(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("operational_breaks")
    .select(
      "*, operational_posts(*, branches(name), sectors(name)), employees(*, sectors(name)), schedules(work_date, start_time, break_start, break_end, end_time)"
    )
    .order("planned_start", { ascending: false })
    .limit(300)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  if (isMissingOperationalBreakFeature(error)) return []
  raise(error)
  return (data ?? []) as OperationalBreak[]
}

export async function getOperationalBreakSettings(
  profile: UserProfile,
  branchId?: string | null
) {
  if (!branchId) return null

  const { data, error } = await supabase
    .from("operational_break_settings")
    .select("*")
    .eq("organization_id", profile.organization_id)
    .eq("branch_id", branchId)
    .maybeSingle()

  if (isMissingOperationalBreakFeature(error)) return null
  raise(error)

  if (data) return data as OperationalBreakSettings

  const { data: created, error: createError } = await supabase
    .from("operational_break_settings")
    .insert({
      organization_id: profile.organization_id,
      branch_id: branchId,
    })
    .select("*")
    .single()

  if (isMissingOperationalBreakFeature(createError)) return null
  raise(createError)
  return created as OperationalBreakSettings
}

export async function listCashMovements(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("cash_movements")
    .select("*, operational_posts(name, type), employees(name)")
    .order("confirmed_at", { ascending: false })
    .limit(300)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  if (isMissingAllocationFeature(error)) return []
  raise(error)
  return (data ?? []) as CashMovement[]
}

export async function listOperationalQueueSignals(
  branchId?: string | null,
  organizationId?: string | null,
  openOnly = true
) {
  let query = supabase
    .from("operational_queue")
    .select("*, operational_posts(name, type), sectors(name), user_profiles!created_by(name)")
    .order("severity", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(200)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)
  if (openOnly) query = query.in("status", ["open", "monitoring"])

  const { data, error } = await query
  if (isMissingFiscalFlowFeature(error)) return []
  raise(error)
  const severityOrder: Record<OperationalQueueSeverity, number> = {
    critical: 0,
    attention: 1,
    normal: 2,
  }
  return ((data ?? []) as OperationalQueueSignal[]).sort((left, right) => {
    const severityDiff = severityOrder[left.severity] - severityOrder[right.severity]
    if (severityDiff !== 0) return severityDiff
    return Date.parse(right.created_at) - Date.parse(left.created_at)
  })
}

export async function createOperationalQueueSignal(
  profile: UserProfile,
  input: OperationalQueueInput
) {
  const title = input.title.trim()
  if (!title) throw new Error("Informe o titulo do sinal operacional.")

  const { data, error } = await supabase
    .from("operational_queue")
    .insert({
      organization_id: profile.organization_id,
      branch_id: input.branch_id,
      post_id: input.post_id ?? null,
      sector_id: input.sector_id ?? null,
      created_by: profile.id,
      queue_type: input.queue_type,
      severity: input.severity,
      status: "open",
      title,
      customer_count: input.customer_count ?? 0,
      wait_minutes: input.wait_minutes ?? 0,
      required_posts: input.required_posts ?? 0,
      active_posts: input.active_posts ?? 0,
      notes: input.notes?.trim() || null,
    })
    .select("*, operational_posts(name, type), sectors(name), user_profiles!created_by(name)")
    .single()

  if (isMissingFiscalFlowFeature(error)) {
    throw new Error("Fluxo fiscal ainda nao instalado no Supabase. Rode supabase/operational_fiscal_flow_setup.sql.")
  }
  raise(error)
  return data as OperationalQueueSignal
}

export async function resolveOperationalQueueSignal(
  profile: UserProfile,
  signalId: string,
  status: OperationalQueueStatus = "resolved"
) {
  const { data, error } = await supabase
    .from("operational_queue")
    .update({
      status,
      resolved_by: profile.id,
      resolved_at: new Date().toISOString(),
    })
    .eq("id", signalId)
    .eq("organization_id", profile.organization_id)
    .select("*, operational_posts(name, type), sectors(name), user_profiles!created_by(name)")
    .single()

  if (isMissingFiscalFlowFeature(error)) {
    throw new Error("Fluxo fiscal ainda nao instalado no Supabase. Rode supabase/operational_fiscal_flow_setup.sql.")
  }
  raise(error)
  return data as OperationalQueueSignal
}

export async function setOperationalFlowStatus(
  profile: UserProfile,
  input: {
    branch_id: string
    employee_id: string
    schedule_id: string
    status: OperationalStatus
    priority_level: number
    notes: string
  }
) {
  const now = new Date().toISOString()
  const payload = {
    organization_id: profile.organization_id,
    branch_id: input.branch_id,
    employee_id: input.employee_id,
    schedule_id: input.schedule_id,
    current_status: input.status,
    priority_level: input.priority_level,
    delay_minutes: 0,
    status_reason: input.notes,
    updated_at: now,
  }

  const { data: status, error: statusError } = await supabase
    .from("operational_status")
    .upsert(payload, { onConflict: "employee_id,schedule_id" })
    .select("*")
    .single()

  if (statusError?.message.includes("operational_status_type")) {
    throw new Error("Novos status do fluxo fiscal ainda nao estao instalados no Supabase. Rode supabase/operational_fiscal_flow_setup.sql.")
  }
  raise(statusError)

  const { error: eventError } = await supabase.from("attendance_events").insert({
    organization_id: profile.organization_id,
    branch_id: input.branch_id,
    employee_id: input.employee_id,
    schedule_id: input.schedule_id,
    event_type: "ocorrencia_registrada",
    created_by: profile.id,
    notes: input.notes,
  })

  raise(eventError)
  return status as OperationalStatusRecord
}

async function setAllocationTimes(
  allocationId: string,
  patch: { started_at?: string; ended_at?: string }
) {
  const { error } = await supabase
    .from("post_allocations")
    .update(patch)
    .eq("id", allocationId)
  raise(error)
}

export async function allocatePost(input: {
  post_id: string
  employee_id: string
  schedule_id?: string | null
  notes?: string | null
  /** Início da contagem no posto (ISO); por padrão o app usa a entrada da escala. */
  started_at?: string | null
}) {
  const { data, error } = await supabase.rpc("allocate_post", {
    p_post_id: input.post_id,
    p_employee_id: input.employee_id,
    p_schedule_id: input.schedule_id ?? null,
    p_notes: input.notes ?? null,
  })

  if (isMissingAllocationFeature(error)) throw new Error(allocationFeatureMessage())
  raise(error)
  const allocation = data as PostAllocation
  if (input.started_at) {
    await setAllocationTimes(allocation.id, { started_at: input.started_at })
    return { ...allocation, started_at: input.started_at }
  }
  return allocation
}

/** Corrige o horário em que o colaborador entrou no posto; fica registrado na auditoria. */
export async function adjustPostAllocationStart(
  profile: UserProfile,
  input: { allocation_id: string; branch_id: string; started_at: string; previous_started_at: string }
) {
  await setAllocationTimes(input.allocation_id, { started_at: input.started_at })
  await createAuditLog(profile, {
    branch_id: input.branch_id,
    action: "post_allocation_start_adjusted",
    entity_type: "post_allocations",
    entity_id: input.allocation_id,
    old_value: { started_at: input.previous_started_at },
    new_value: { started_at: input.started_at },
  })
}

export async function transferPostAllocation(input: {
  allocation_id: string
  next_employee_id: string
  next_schedule_id?: string | null
  notes?: string | null
}) {
  const { data, error } = await supabase.rpc("transfer_post_allocation", {
    p_allocation_id: input.allocation_id,
    p_next_employee_id: input.next_employee_id,
    p_next_schedule_id: input.next_schedule_id ?? null,
    p_notes: input.notes ?? null,
  })

  if (isMissingAllocationFeature(error)) throw new Error(allocationFeatureMessage())
  raise(error)
  return data as PostAllocation
}

export async function finalizePostAllocation(input: {
  allocation_id: string
  notes?: string | null
  /** Horário real em que o colaborador saiu do posto (ISO), se já tiver saído antes. */
  ended_at?: string | null
}) {
  const { data, error } = await supabase.rpc("finalize_post_allocation", {
    p_allocation_id: input.allocation_id,
    p_notes: input.notes ?? null,
  })

  if (isMissingAllocationFeature(error)) throw new Error(allocationFeatureMessage())
  raise(error)
  if (input.ended_at) {
    await setAllocationTimes(input.allocation_id, { ended_at: input.ended_at })
    return { ...(data as PostAllocation), ended_at: input.ended_at }
  }
  return data as PostAllocation
}

export async function releaseEmployeeBreak(input: OperationalBreakReleaseInput) {
  const { data, error } = await supabase.rpc("release_employee_break", {
    p_employee_id: input.employee_id,
    p_allocation_id: input.allocation_id,
    p_post_id: input.post_id,
    p_schedule_id: input.schedule_id ?? null,
    p_break_type: input.break_type,
    p_notes: input.notes ?? null,
  })

  if (isMissingOperationalBreakFeature(error)) {
    throw new Error(operationalBreakFeatureMessage())
  }
  raise(error)
  const released = data as OperationalBreak
  if (input.started_at) {
    // Saída registrada depois do fato: o intervalo passa a contar do horário real.
    const duration = Math.max(
      Date.parse(released.planned_end) - Date.parse(released.planned_start),
      0
    )
    const startedMs = Date.parse(input.started_at)
    const patch = {
      planned_start: input.started_at,
      actual_start: input.started_at,
      planned_end: new Date(startedMs + duration).toISOString(),
    }
    const { error: updateError } = await supabase
      .from("operational_breaks")
      .update(patch)
      .eq("id", released.id)
    raise(updateError)
    return { ...released, ...patch }
  }
  return released
}

export async function returnEmployeeBreak(input: {
  break_id: string
  notes?: string | null
}) {
  const { data, error } = await supabase.rpc("return_employee_break", {
    p_break_id: input.break_id,
    p_notes: input.notes ?? null,
  })

  if (isMissingOperationalBreakFeature(error)) {
    throw new Error(operationalBreakFeatureMessage())
  }
  raise(error)
  return data as OperationalBreak
}

export async function cancelEmployeeBreak(input: {
  break_id: string
  notes?: string | null
}) {
  const { data, error } = await supabase.rpc("cancel_employee_break", {
    p_break_id: input.break_id,
    p_notes: input.notes ?? null,
  })

  if (isMissingOperationalBreakFeature(error)) {
    throw new Error(operationalBreakFeatureMessage())
  }
  raise(error)
  return data as OperationalBreak
}

export async function rescheduleEmployeeBreak(input: {
  break_id: string
  minutes?: number
  notes?: string | null
}) {
  const { data, error } = await supabase.rpc("reschedule_employee_break", {
    p_break_id: input.break_id,
    p_minutes: input.minutes ?? 10,
    p_notes: input.notes ?? null,
  })

  if (isMissingOperationalBreakFeature(error)) {
    throw new Error(operationalBreakFeatureMessage())
  }
  raise(error)
  return data as OperationalBreak
}

export async function registerEmployeeBreakDelay(input: {
  break_id: string
  notes?: string | null
}) {
  const { data, error } = await supabase.rpc("register_employee_break_delay", {
    p_break_id: input.break_id,
    p_notes: input.notes ?? null,
  })

  if (isMissingOperationalBreakFeature(error)) {
    throw new Error(operationalBreakFeatureMessage())
  }
  raise(error)
  return data as OperationalBreak
}

export async function confirmCashMovement(input: {
  allocation_id: string
  movement_type: CashMovementType
  notes?: string | null
}) {
  const { data, error } = await supabase.rpc("confirm_cash_movement", {
    p_allocation_id: input.allocation_id,
    p_movement_type: input.movement_type,
    p_notes: input.notes ?? null,
  })

  if (isMissingAllocationFeature(error)) throw new Error(allocationFeatureMessage())
  raise(error)
  return data as CashMovement
}

export async function setupSegmentDefaults(input: {
  branch_id: string
  sector_names: string[]
  post_definitions: Array<{ name: string; type: string; sector_name: string }>
}) {
  const { data, error } = await supabase.rpc("setup_segment_defaults", {
    p_branch_id:        input.branch_id,
    p_sector_names:     input.sector_names,
    p_post_definitions: input.post_definitions,
  })

  if (isMissingAllocationFeature(error)) throw new Error(allocationFeatureMessage())
  raise(error)
  return data as { sectors_created: number; posts_created: number }
}

export async function listCommsPosts(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("comms_posts")
    .select("*, user_profiles!author_id(name), branches(name), sectors(name)")
    .order("pinned", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(80)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as CommsPost[]
}

export async function createCommsPost(
  profile: UserProfile,
  input: {
    branch_id: string | null
    sector_id: string | null
    title: string
    content: string
    pinned: boolean
  }
) {
  const { data, error } = await supabase
    .from("comms_posts")
    .insert({
      ...input,
      organization_id: profile.organization_id,
      author_id: profile.id,
    })
    .select("*, user_profiles!author_id(name), branches(name), sectors(name)")
    .single()

  raise(error)
  return data as CommsPost
}

export async function markCommsPostRead(profile: UserProfile, postId: string) {
  const { data, error } = await supabase
    .from("comms_post_reads")
    .upsert(
      {
        post_id: postId,
        user_id: profile.id,
        read_at: new Date().toISOString(),
      },
      { onConflict: "post_id,user_id" }
    )
    .select("*")
    .single()

  raise(error)
  return data as { post_id: string; user_id: string; read_at: string }
}

export async function listCommsPostComments(postIds: string[]) {
  if (postIds.length === 0) return []

  const { data, error } = await supabase
    .from("comms_post_comments")
    .select("*, user_profiles!user_id(name)")
    .in("post_id", postIds)
    .order("created_at", { ascending: true })

  raise(error)
  return (data ?? []) as CommsPostComment[]
}

export async function createCommsPostComment(
  profile: UserProfile,
  postId: string,
  content: string
) {
  const { data, error } = await supabase
    .from("comms_post_comments")
    .insert({
      post_id: postId,
      user_id: profile.id,
      content,
    })
    .select("*, user_profiles!user_id(name)")
    .single()

  raise(error)
  return data as CommsPostComment
}

export async function listTrainingItems(organizationId?: string | null) {
  let query = supabase
    .from("training_items")
    .select("*")
    .eq("active", true)
    .order("created_at", { ascending: false })

  if (organizationId) query = query.eq("organization_id", organizationId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as TrainingItem[]
}

export async function createTrainingItem(
  profile: UserProfile,
  input: {
    title: string
    type: TrainingType
    content_url: string | null
    duration_minutes: number | null
  }
) {
  const { data, error } = await supabase
    .from("training_items")
    .insert({
      ...input,
      organization_id: profile.organization_id,
    })
    .select("*")
    .single()

  raise(error)
  return data as TrainingItem
}

export async function listTrainingProgress(profile: UserProfile) {
  const { data, error } = await supabase
    .from("training_progress")
    .select("*")
    .eq("user_id", profile.id)

  raise(error)
  return (data ?? []) as TrainingProgress[]
}

export async function setTrainingProgress(
  profile: UserProfile,
  trainingId: string,
  completed: boolean
) {
  const { data, error } = await supabase
    .from("training_progress")
    .upsert(
      {
        training_id: trainingId,
        user_id: profile.id,
        completed,
        completed_at: completed ? new Date().toISOString() : null,
      },
      { onConflict: "training_id,user_id" }
    )
    .select("*")
    .single()

  raise(error)
  return data as TrainingProgress
}

export interface ChecklistProcedureInput {
  branch_id: string | null
  sector_id: string | null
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
}

function normalizeChecklistProcedureInput(input: ChecklistProcedureInput) {
  const title = input.title.trim()
  const checklistItems = normalizeChecklistItems(input.checklist_items)
  const instructions = input.instructions?.trim() || null

  if (!title) throw new Error("Informe o titulo do cadastro.")
  if (checklistItems.length === 0 && !instructions) {
    throw new Error(
      "Adicione os itens do checklist ou descreva o passo a passo do procedimento."
    )
  }
  if (input.sector_id && !input.branch_id) {
    throw new Error("Selecione uma filial antes de escolher o setor.")
  }

  return { title, checklistItems, instructions }
}

async function getChecklistProcedureForMutation(
  profile: UserProfile,
  procedureId: string
) {
  const { data, error } = await supabase
    .from("checklist_procedures")
    .select("*")
    .eq("id", procedureId)
    .maybeSingle()

  if (isMissingChecklistFeature(error)) throw new Error(checklistFeatureMessage())
  raise(error)

  if (!data || data.organization_id !== profile.organization_id) {
    throw new Error("Procedimento nao encontrado.")
  }

  return data as ChecklistProcedure
}

export async function listChecklistProcedures(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("checklist_procedures")
    .select("*, branches(name), sectors(name), user_profiles!created_by(name)")
    .eq("active", true)
    .order("created_at", { ascending: false })

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)

  const { data, error } = await query
  if (isMissingChecklistFeature(error)) throw new Error(checklistFeatureMessage())
  raise(error)

  return (data ?? []) as ChecklistProcedure[]
}

export async function createChecklistProcedure(
  profile: UserProfile,
  input: ChecklistProcedureInput
) {
  const { title, checklistItems, instructions } =
    normalizeChecklistProcedureInput(input)

  if (input.branch_id) {
    await validateBranchAndSector(profile, input.branch_id, input.sector_id)
  }

  const { data, error } = await supabase
    .from("checklist_procedures")
    .insert({
      ...input,
      title,
      category: input.category?.trim() || null,
      owner_role: input.owner_role?.trim() || null,
      due_time: input.due_time || null,
      evidence_required: input.evidence_required,
      requires_approval: input.requires_approval,
      approval_role: input.approval_role?.trim() || null,
      instructions,
      checklist_items: checklistItems,
      organization_id: profile.organization_id,
      created_by: profile.id,
    })
    .select("*, branches(name), sectors(name), user_profiles!created_by(name)")
    .single()

  if (isMissingChecklistFeature(error)) throw new Error(checklistFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: input.branch_id,
    action: "checklist_procedure_created",
    entity_type: "checklist_procedures",
    entity_id: data.id,
    old_value: null,
    new_value: data,
  })

  return data as ChecklistProcedure
}

export async function updateChecklistProcedure(
  profile: UserProfile,
  procedureId: string,
  input: ChecklistProcedureInput
) {
  const previous = await getChecklistProcedureForMutation(profile, procedureId)
  const { title, checklistItems, instructions } =
    normalizeChecklistProcedureInput(input)

  if (input.branch_id) {
    await validateBranchAndSector(profile, input.branch_id, input.sector_id)
  }

  const { data, error } = await supabase
    .from("checklist_procedures")
    .update({
      branch_id: input.branch_id,
      sector_id: input.sector_id,
      title,
      category: input.category?.trim() || null,
      frequency: input.frequency,
      estimated_minutes: input.estimated_minutes,
      owner_role: input.owner_role?.trim() || null,
      due_time: input.due_time || null,
      evidence_required: input.evidence_required,
      requires_approval: input.requires_approval,
      approval_role: input.approval_role?.trim() || null,
      instructions,
      checklist_items: checklistItems,
      updated_at: new Date().toISOString(),
    })
    .eq("id", procedureId)
    .eq("organization_id", profile.organization_id)
    .select("*, branches(name), sectors(name), user_profiles!created_by(name)")
    .single()

  if (isMissingChecklistFeature(error)) throw new Error(checklistFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: input.branch_id,
    action: "checklist_procedure_updated",
    entity_type: "checklist_procedures",
    entity_id: data.id,
    old_value: previous,
    new_value: data,
  })

  return data as ChecklistProcedure
}

export async function deleteChecklistProcedure(
  profile: UserProfile,
  procedureId: string
) {
  const previous = await getChecklistProcedureForMutation(profile, procedureId)
  if (!previous.active) return previous

  const { data, error } = await supabase
    .from("checklist_procedures")
    .update({
      active: false,
      updated_at: new Date().toISOString(),
    })
    .eq("id", procedureId)
    .eq("organization_id", profile.organization_id)
    .select("*, branches(name), sectors(name), user_profiles!created_by(name)")
    .single()

  if (isMissingChecklistFeature(error)) throw new Error(checklistFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: previous.branch_id,
    action: "checklist_procedure_deleted",
    entity_type: "checklist_procedures",
    entity_id: previous.id,
    old_value: previous,
    new_value: data,
  })

  return data as ChecklistProcedure
}

export async function listChecklistRuns(
  branchId?: string | null,
  since?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("checklist_runs")
    .select("*, checklist_procedures(title, category, requires_approval, due_time), branches(name), user_profiles!user_id(name), approved_profile:approved_by(name)")
    .order("created_at", { ascending: false })
    .limit(120)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)
  if (since) query = query.gte("created_at", since)

  const { data, error } = await query
  if (isMissingChecklistFeature(error)) throw new Error(checklistFeatureMessage())
  raise(error)

  return (data ?? []) as ChecklistRun[]
}

export async function completeChecklistRun(
  profile: UserProfile,
  input: {
    procedure_id: string
    branch_id: string | null
    checked_items: string[]
    item_results?: ChecklistRunItemResult[]
    evidence_notes?: string | null
    occurrence_notes?: string | null
    notes: string | null
  }
) {
  const { data: procedure, error: procedureError } = await supabase
    .from("checklist_procedures")
    .select("id, organization_id, branch_id, active, checklist_items, due_time, evidence_required, requires_approval")
    .eq("id", input.procedure_id)
    .maybeSingle()

  if (isMissingChecklistFeature(procedureError)) {
    throw new Error(checklistFeatureMessage())
  }
  raise(procedureError)

  if (
    !procedure ||
    procedure.organization_id !== profile.organization_id ||
    !procedure.active
  ) {
    throw new Error("Procedimento invalido ou inativo.")
  }

  const requiredItems = normalizeChecklistItems(procedure.checklist_items ?? [])
  const checkedItems = normalizeChecklistItems(input.checked_items)

  if (requiredItems.length === 0) {
    throw new Error("Procedimentos sao documentos de consulta e nao possuem execucao.")
  }

  const missingItems = requiredItems.filter((item) => !checkedItems.includes(item))
  const itemResults = normalizeChecklistItemResults(
    requiredItems,
    checkedItems,
    input.item_results
  )

  if (missingItems.length > 0) {
    throw new Error("Conclua todos os itens antes de finalizar o checklist.")
  }

  const evidenceNotes = input.evidence_notes?.trim() || null
  const hasRequiredEvidence =
    !procedure.evidence_required ||
    Boolean(evidenceNotes) ||
    itemResults.every((result) => Boolean(result.evidence))

  if (!hasRequiredEvidence) {
    throw new Error("Informe uma evidencia geral ou por item antes de finalizar.")
  }

  const branchId = procedure.branch_id ?? input.branch_id ?? profile.branch_id ?? null
  const completedAt = new Date().toISOString()
  const occurrenceNotes =
    input.occurrence_notes?.trim() ||
    itemResults
      .filter((result) => result.occurrence)
      .map((result) => `${result.item}: ${result.occurrence}`)
      .join("\n") ||
    null

  const { data, error } = await supabase
    .from("checklist_runs")
    .insert({
      organization_id: profile.organization_id,
      procedure_id: input.procedure_id,
      branch_id: branchId,
      user_id: profile.id,
      status: "completed",
      checked_items: checkedItems,
      item_results: itemResults,
      notes: input.notes?.trim() || null,
      evidence_notes: evidenceNotes,
      occurrence_notes: occurrenceNotes,
      due_at: dueAtFromTime(procedure.due_time, new Date(completedAt)),
      approval_status: procedure.requires_approval ? "pending" : "not_required",
      started_at: completedAt,
      completed_at: completedAt,
    })
    .select("*, checklist_procedures(title, category, requires_approval, due_time), branches(name), user_profiles!user_id(name), approved_profile:approved_by(name)")
    .single()

  if (isMissingChecklistFeature(error)) throw new Error(checklistFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: branchId,
    action: "checklist_run_completed",
    entity_type: "checklist_runs",
    entity_id: data.id,
    old_value: null,
    new_value: data,
  })

  return data as ChecklistRun
}

export async function approveChecklistRun(
  profile: UserProfile,
  input: {
    run_id: string
    approval_status: Extract<ChecklistApprovalStatus, "approved" | "rejected">
    rejected_reason?: string | null
  }
) {
  if (!CHECKLIST_MANAGER_ROLES.has(profile.role)) {
    throw new Error("Apenas lideranca pode aprovar ou reprovar checklists.")
  }

  const { data: current, error: currentError } = await supabase
    .from("checklist_runs")
    .select("id, organization_id, branch_id, approval_status")
    .eq("id", input.run_id)
    .maybeSingle()

  if (isMissingChecklistFeature(currentError)) {
    throw new Error(checklistFeatureMessage())
  }
  raise(currentError)

  if (!current || current.organization_id !== profile.organization_id) {
    throw new Error("Execucao de checklist invalida.")
  }

  const now = new Date().toISOString()
  const payload = {
    approval_status: input.approval_status,
    approved_by: profile.id,
    approved_at: now,
    rejected_reason:
      input.approval_status === "rejected"
        ? input.rejected_reason?.trim() || "Reprovado pela lideranca."
        : null,
  }

  const { data, error } = await supabase
    .from("checklist_runs")
    .update(payload)
    .eq("id", input.run_id)
    .select("*, checklist_procedures(title, category, requires_approval, due_time), branches(name), user_profiles!user_id(name), approved_profile:approved_by(name)")
    .single()

  if (isMissingChecklistFeature(error)) throw new Error(checklistFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: current.branch_id,
    action:
      input.approval_status === "approved"
        ? "checklist_run_approved"
        : "checklist_run_rejected",
    entity_type: "checklist_runs",
    entity_id: data.id,
    old_value: current,
    new_value: data,
  })

  return data as ChecklistRun
}

export interface OperationalNoteInput {
  branch_id: string | null
  sector_id: string | null
  title: string
  content: string
  category: string | null
  priority: OperationalSupportPriority
  status?: OperationalNoteStatus
  due_at: string | null
  /** O que foi feito; gravado ao resolver. */
  resolution_note?: string | null
}

export interface OperationalFormInput {
  branch_id: string | null
  sector_id: string | null
  title: string
  description: string | null
  category: string | null
  questions: string[]
}

export interface OperationalFormResponseInput {
  form_id: string
  branch_id: string | null
  answers: Record<string, string>
  notes: string | null
}

export type AiAgentSeverity = "normal" | "medio" | "alto" | "critico"
export type AiAgentPriority = "baixa" | "media" | "alta"
export type AiAgentProvider = "openai" | "fallback" | "local"
export type AiAgentIntent = "analyze" | "resolve" | "act"
export type AiAgentActionTool = "generate_delay_report" | "allocate_post"
export type AiAgentActionMode =
  | "none"
  | "suggest"
  | "execute_with_confirmation"
  | "execute_auto"
export type AiAgentActionStatus =
  | "none"
  | "executed"
  | "pending_confirmation"
  | "blocked"
  | "failed"

export interface AiAgentRisk {
  title: string
  severity: AiAgentSeverity
  reason: string
  evidence: string
  action: string
  confidence: number
}

export interface AiAgentRecommendation {
  title: string
  description: string
  owner: string
  priority: AiAgentPriority
  requires_confirmation: boolean
}

export interface AiAgentNextAction {
  title: string
  description: string
  can_execute: boolean
  tool_name: string | null
}

export interface AiAgentActionArguments {
  branch_id: string | null
  post_id: string | null
  employee_id: string | null
  schedule_id: string | null
  notes: string | null
  period_days: number | null
}

export interface AiAgentActionRequest {
  tool_name: AiAgentActionTool
  arguments?: Partial<AiAgentActionArguments> | null
  confirmed?: boolean | null
}

export interface AiAgentActionPlan {
  mode: AiAgentActionMode
  tool_name: AiAgentActionTool | null
  title: string
  description: string
  confidence: number
  confirmation_required: boolean
  arguments: AiAgentActionArguments
  arguments_summary: string
}

export interface AiAgentActionResult {
  status: AiAgentActionStatus
  tool_name: AiAgentActionTool | null
  title: string
  message: string
  artifact_markdown: string
}

export interface AiAgentTarget {
  id?: string | null
  branch_id?: string | null
  title?: string | null
  severity?: AiAgentSeverity | null
  evidence?: string | null
  action?: string | null
}

export interface AiAgentResolutionNote {
  title: string
  content: string
  category: string
  priority: OperationalSupportPriority
  status: Extract<OperationalNoteStatus, "open" | "in_review">
}

export interface AiAgentResolution {
  status: "none" | "drafted"
  target_title: string
  severity: AiAgentSeverity
  diagnosis: string
  immediate_steps: string[]
  recommended_message: string
  preventive_actions: string[]
  confirmation_required: boolean
  apply_note: AiAgentResolutionNote
}

export interface AiAgentInsight {
  summary: string
  overall_severity: AiAgentSeverity
  risks: AiAgentRisk[]
  recommendations: AiAgentRecommendation[]
  next_action: AiAgentNextAction
  action_plan: AiAgentActionPlan
  action_result: AiAgentActionResult
  resolution: AiAgentResolution
  chat_answer: string
  tools_used: string[]
  provider?: AiAgentProvider
  model?: string
  warning?: string
}

export interface AiAgentInput {
  branch_id: string | null
  intent?: AiAgentIntent | null
  target?: AiAgentTarget | null
  question?: string | null
  action?: AiAgentActionRequest | null
}

export interface AiAgentSnapshot {
  id: string
  organization_id: string
  branch_id: string | null
  created_by: string | null
  intent: AiAgentIntent
  question: string | null
  target: AiAgentTarget | null
  result: AiAgentInsight
  provider: AiAgentProvider | null
  model: string | null
  action_tool: AiAgentActionTool | null
  action_status: AiAgentActionStatus | null
  created_at: string
}

export type AiAgentQueuedActionStatus =
  | "suggested"
  | "ready"
  | "pending_approval"
  | "executed"
  | "blocked"
  | "failed"
  | "dismissed"

export interface AiAgentQueuedAction {
  id: string
  organization_id: string
  branch_id: string | null
  snapshot_id: string | null
  created_by: string | null
  approved_by: string | null
  resolved_by: string | null
  intent: AiAgentIntent
  source: "agent" | "manual"
  status: AiAgentQueuedActionStatus
  mode: AiAgentActionMode
  tool_name: AiAgentActionTool | null
  title: string
  description: string
  reason: string | null
  confidence: number
  confirmation_required: boolean
  arguments: Partial<AiAgentActionArguments>
  target: AiAgentTarget | null
  context_snapshot: Record<string, unknown>
  action_result: Partial<AiAgentActionResult>
  approved_at: string | null
  resolved_at: string | null
  created_at: string
  updated_at: string
}

const operationalNoteBaseSelect =
  "*, branches(name), sectors(name), user_profiles!created_by(name)"
const operationalNoteFullSelect = `${operationalNoteBaseSelect}, resolver:user_profiles!resolved_by(name)`

// "Quem resolveu" e "solução" chegam com supabase/operational_notes_branch_scope.sql.
// Enquanto o banco não tiver as colunas, a tela segue funcionando sem elas.
let noteResolutionColumns = true

// O tipo fica o da consulta base: o parser de tipos do Supabase não lê o texto montado.
function noteSelect() {
  return (noteResolutionColumns
    ? operationalNoteFullSelect
    : operationalNoteBaseSelect) as typeof operationalNoteBaseSelect
}

function isMissingResolutionColumns(error: { message?: string } | null | undefined) {
  const message = error?.message ?? ""
  return /resolved_by|resolution_note|resolver/.test(message)
}

/** Repete a consulta sem as colunas de resolução se o banco ainda não as tiver. */
async function withNoteColumns<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (noteResolutionColumns && isMissingResolutionColumns(error as { message?: string })) {
      noteResolutionColumns = false
      return run()
    }
    throw error
  }
}

function raiseNote(error: { code?: string; message: string } | null) {
  if (isMissingFrontStoreFeature(error)) throw new Error(frontStoreFeatureMessage())
  raise(error)
}

const operationalFormSelect =
  "*, branches(name), sectors(name), user_profiles!created_by(name)"

const operationalFormResponseSelect =
  "*, operational_forms(title, category, questions, active), branches(name), user_profiles!user_id(name)"

async function validateOptionalScope(
  profile: UserProfile,
  branchId: string | null,
  sectorId?: string | null
) {
  if (sectorId && !branchId) {
    throw new Error("Selecione uma filial antes de escolher o setor.")
  }

  if (branchId) {
    await validateBranchAndSector(profile, branchId, sectorId)
  }
}

function normalizeOperationalQuestions(questions: string[]) {
  return normalizeChecklistItems(questions)
}

export const OPERATIONAL_NOTES_PAGE_SIZE = 160

// A anotação já foi gravada quando a auditoria roda: uma falha aqui não pode virar erro para o usuário
// (ele tentaria de novo e duplicaria a anotação).
async function createNoteAuditLog(
  profile: UserProfile,
  input: Parameters<typeof createAuditLog>[1]
) {
  try {
    await createAuditLog(profile, input)
  } catch (error) {
    console.warn("Falha ao registrar auditoria da anotação.", error)
  }
}

export async function listOperationalNotes(
  branchId?: string | null,
  status?: OperationalNoteStatus | "all",
  organizationId?: string | null,
  limit = OPERATIONAL_NOTES_PAGE_SIZE
) {
  return withNoteColumns(async () => {
    let query = supabase
      .from("operational_notes")
      .select(noteSelect())
      .eq("active", true)
      .order("created_at", { ascending: false })
      .limit(limit)

    if (organizationId) query = query.eq("organization_id", organizationId)
    if (branchId) query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)
    if (status && status !== "all") query = query.eq("status", status)

    const { data, error } = await query
    raiseNote(error)
    return (data ?? []) as unknown as OperationalNote[]
  })
}

/**
 * Quadro de anotações de uma filial: todas as não arquivadas, sem limite (pendência antiga
 * não pode sumir porque o quadro encheu). As arquivadas vêm por listOperationalNotes.
 */
export async function listNotesBoard(branchId: string, organizationId: string) {
  return withNoteColumns(async () => {
    try {
      return await fetchAllPages<OperationalNote>((from, to) =>
        supabase
          .from("operational_notes")
          .select(noteSelect())
          .eq("active", true)
          .eq("organization_id", organizationId)
          .neq("status", "archived")
          .or(`branch_id.is.null,branch_id.eq.${branchId}`)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to)
      )
    } catch (error) {
      if (isMissingFrontStoreFeature(error as { code?: string; message: string })) {
        throw new Error(frontStoreFeatureMessage(), { cause: error })
      }
      throw error
    }
  })
}

export async function createOperationalNote(
  profile: UserProfile,
  input: OperationalNoteInput
) {
  const title = input.title.trim()
  const content = input.content.trim()
  if (!title) throw new Error("Informe o título da anotação.")
  if (!content) throw new Error("Informe o conteúdo da anotação.")
  // Anotação é sempre de uma filial: o quadro de uma loja não mistura com o de outra.
  if (!input.branch_id) throw new Error("Escolha a filial da anotação.")

  await validateOptionalScope(profile, input.branch_id, input.sector_id)

  const { data, error } = await withNoteColumns(async () => {
    const result = await supabase
    .from("operational_notes")
    .insert({
      organization_id: profile.organization_id,
      branch_id: input.branch_id,
      sector_id: input.sector_id,
      created_by: profile.id,
      title,
      content,
      category: input.category?.trim() || null,
      priority: input.priority,
      status: input.status ?? "open",
      due_at: input.due_at || null,
    })
    .select(noteSelect())
    .single()
    if (isMissingResolutionColumns(result.error)) throw result.error
    return result
  })

  raiseNote(error)

  await createNoteAuditLog(profile, {
    branch_id: input.branch_id,
    action: "operational_note_created",
    entity_type: "operational_notes",
    entity_id: data.id,
    old_value: null,
    new_value: data,
  })

  return data as OperationalNote
}

export async function updateOperationalNote(
  profile: UserProfile,
  noteId: string,
  input: Partial<OperationalNoteInput & { active: boolean }>
) {
  const { data: previous, error: previousError } = await supabase
    .from("operational_notes")
    .select("*")
    .eq("id", noteId)
    .eq("organization_id", profile.organization_id)
    .maybeSingle()

  if (isMissingFrontStoreFeature(previousError)) throw new Error(frontStoreFeatureMessage())
  raise(previousError)
  if (!previous) throw new Error("Anotação não encontrada.")

  const branchId = input.branch_id === undefined ? previous.branch_id : input.branch_id
  const sectorId = input.sector_id === undefined ? previous.sector_id : input.sector_id
  await validateOptionalScope(profile, branchId, sectorId)

  const nextStatus = input.status ?? previous.status
  const payload = {
    branch_id: branchId,
    sector_id: sectorId,
    title: input.title === undefined ? previous.title : input.title.trim(),
    content: input.content === undefined ? previous.content : input.content.trim(),
    category:
      input.category === undefined
        ? previous.category
        : input.category?.trim() || null,
    priority: input.priority ?? previous.priority,
    status: nextStatus,
    due_at: input.due_at === undefined ? previous.due_at : input.due_at || null,
    active: input.active ?? previous.active,
    resolved_at:
      nextStatus === "resolved" && previous.status !== "resolved"
        ? new Date().toISOString()
        : nextStatus !== "resolved"
          ? null
          : previous.resolved_at,
  }

  if (!payload.title) throw new Error("Informe o título da anotação.")
  if (!payload.content) throw new Error("Informe o conteúdo da anotação.")

  // Quem resolveu e o que foi feito. Ao reabrir, a solução anterior fica só na auditoria.
  const becameResolved = nextStatus === "resolved" && previous.status !== "resolved"
  const resolution =
    nextStatus !== "resolved"
      ? { resolved_by: null, resolution_note: null }
      : {
          resolved_by: becameResolved ? profile.id : previous.resolved_by ?? null,
          resolution_note:
            input.resolution_note === undefined
              ? previous.resolution_note ?? null
              : input.resolution_note?.trim() || null,
        }

  const { data, error } = await withNoteColumns(async () => {
    const result = await supabase
      .from("operational_notes")
      .update(noteResolutionColumns ? { ...payload, ...resolution } : payload)
      .eq("id", noteId)
      .eq("organization_id", profile.organization_id)
      .select(noteSelect())
      .single()
    if (isMissingResolutionColumns(result.error)) throw result.error
    return result
  })

  raiseNote(error)

  await createNoteAuditLog(profile, {
    branch_id: data.branch_id,
    action: "operational_note_updated",
    entity_type: "operational_notes",
    entity_id: noteId,
    old_value: previous,
    new_value: data,
  })

  return data as OperationalNote
}

export async function deleteOperationalNote(profile: UserProfile, noteId: string) {
  const { data: previous, error: previousError } = await supabase
    .from("operational_notes")
    .select("*")
    .eq("id", noteId)
    .eq("organization_id", profile.organization_id)
    .maybeSingle()

  if (isMissingFrontStoreFeature(previousError)) throw new Error(frontStoreFeatureMessage())
  raise(previousError)
  if (!previous) throw new Error("Anotação não encontrada.")

  const { error } = await supabase
    .from("operational_notes")
    .delete()
    .eq("id", noteId)
    .eq("organization_id", profile.organization_id)

  if (isMissingFrontStoreFeature(error)) throw new Error(frontStoreFeatureMessage())
  raise(error)

  await createNoteAuditLog(profile, {
    branch_id: previous.branch_id,
    action: "operational_note_deleted",
    entity_type: "operational_notes",
    entity_id: noteId,
    old_value: previous,
    new_value: null,
  })
}

export async function listOperationalForms(
  branchId?: string | null,
  organizationId?: string | null
) {
  const build = () => {
    let query = supabase
      .from("operational_forms")
      .select(operationalFormSelect)
      .eq("active", true)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })

    if (organizationId) query = query.eq("organization_id", organizationId)
    if (branchId) query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)
    return query
  }

  try {
    return await fetchAllPages<OperationalForm>((from, to) => build().range(from, to))
  } catch (error) {
    if (isMissingFrontStoreFeature(error as { code?: string; message: string })) {
      throw new Error(frontStoreFeatureMessage(), { cause: error })
    }
    throw error
  }
}

export async function createOperationalForm(
  profile: UserProfile,
  input: OperationalFormInput
) {
  const title = input.title.trim()
  const questions = normalizeOperationalQuestions(input.questions)
  if (!title) throw new Error("Informe o título do formulário.")
  if (questions.length === 0) throw new Error("Adicione pelo menos uma pergunta.")

  await validateOptionalScope(profile, input.branch_id, input.sector_id)

  const { data, error } = await supabase
    .from("operational_forms")
    .insert({
      organization_id: profile.organization_id,
      branch_id: input.branch_id,
      sector_id: input.sector_id,
      created_by: profile.id,
      title,
      description: input.description?.trim() || null,
      category: input.category?.trim() || null,
      questions,
    })
    .select(operationalFormSelect)
    .single()

  if (isMissingFrontStoreFeature(error)) throw new Error(frontStoreFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: input.branch_id,
    action: "operational_form_created",
    entity_type: "operational_forms",
    entity_id: data.id,
    old_value: null,
    new_value: data,
  })

  return data as OperationalForm
}

export async function updateOperationalForm(
  profile: UserProfile,
  formId: string,
  input: Partial<OperationalFormInput & { active: boolean }>,
  /** Perguntas renomeadas (rótulo antigo -> novo): as respostas antigas acompanham. */
  renamedQuestions?: Record<string, string>
) {
  const { data: previous, error: previousError } = await supabase
    .from("operational_forms")
    .select("*")
    .eq("id", formId)
    .eq("organization_id", profile.organization_id)
    .maybeSingle()

  if (isMissingFrontStoreFeature(previousError)) throw new Error(frontStoreFeatureMessage())
  raise(previousError)
  if (!previous) throw new Error("Formulário não encontrado.")

  const branchId = input.branch_id === undefined ? previous.branch_id : input.branch_id
  const sectorId = input.sector_id === undefined ? previous.sector_id : input.sector_id
  await validateOptionalScope(profile, branchId, sectorId)

  const questions =
    input.questions === undefined
      ? previous.questions
      : normalizeOperationalQuestions(input.questions)

  const payload = {
    branch_id: branchId,
    sector_id: sectorId,
    title: input.title === undefined ? previous.title : input.title.trim(),
    description:
      input.description === undefined
        ? previous.description
        : input.description?.trim() || null,
    category:
      input.category === undefined
        ? previous.category
        : input.category?.trim() || null,
    questions,
    active: input.active ?? previous.active,
  }

  if (!payload.title) throw new Error("Informe o título do formulário.")
  if ((payload.questions ?? []).length === 0) {
    throw new Error("Adicione pelo menos uma pergunta.")
  }

  const { data, error } = await supabase
    .from("operational_forms")
    .update(payload)
    .eq("id", formId)
    .eq("organization_id", profile.organization_id)
    .select(operationalFormSelect)
    .single()

  if (isMissingFrontStoreFeature(error)) throw new Error(frontStoreFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: data.branch_id,
    action: payload.active ? "operational_form_updated" : "operational_form_deactivated",
    entity_type: "operational_forms",
    entity_id: formId,
    old_value: previous,
    new_value: data,
  })

  if (renamedQuestions && Object.keys(renamedQuestions).length > 0) {
    const { error: renameError } = await supabase.rpc("rename_operational_form_answers", {
      p_form_id: formId,
      p_renames: renamedQuestions,
    })
    if (renameError) {
      throw new Error(
        `Formulário salvo, mas as respostas antigas não acompanharam a pergunta renomeada: ${renameError.message}`
      )
    }
  }

  return data as OperationalForm
}

export async function listOperationalFormResponses(
  branchId?: string | null,
  organizationId?: string | null
) {
  // Totais, resumo por colaborador e "respostas hoje" precisam de todas as respostas,
  // não só da primeira página que o servidor devolve.
  const build = () => {
    let query = supabase
      .from("operational_form_responses")
      .select(operationalFormResponseSelect)
      .order("submitted_at", { ascending: false })
      .order("id", { ascending: true })

    if (organizationId) query = query.eq("organization_id", organizationId)
    if (branchId) query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)
    return query
  }

  try {
    return await fetchAllPages<OperationalFormResponse>((from, to) => build().range(from, to))
  } catch (error) {
    if (isMissingFrontStoreFeature(error as { code?: string; message: string })) {
      throw new Error(frontStoreFeatureMessage(), { cause: error })
    }
    throw error
  }
}

export async function submitOperationalFormResponse(
  profile: UserProfile,
  input: OperationalFormResponseInput
) {
  const { data: form, error: formError } = await supabase
    .from("operational_forms")
    .select("*")
    .eq("id", input.form_id)
    .eq("organization_id", profile.organization_id)
    .eq("active", true)
    .maybeSingle()

  if (isMissingFrontStoreFeature(formError)) throw new Error(frontStoreFeatureMessage())
  raise(formError)
  if (!form) throw new Error("Formulário não encontrado ou inativo.")

  // As respostas usam o rotulo da pergunta como chave (o sufixo "::tipo" fica de fora).
  const questions = normalizeOperationalQuestions(form.questions ?? []).map(parseQuestion)
  const answers = Object.fromEntries(
    questions.map((question) => [question.label, input.answers[question.label]?.trim() ?? ""])
  )
  const missingAnswers = questions.filter(
    (question) => question.required && !answers[question.label]
  )
  if (missingAnswers.length > 0) {
    throw new Error("Responda todas as perguntas antes de enviar.")
  }

  const branchId = form.branch_id ?? input.branch_id ?? profile.branch_id ?? null
  if (branchId) await validateBranchAndSector(profile, branchId)

  const { data, error } = await supabase
    .from("operational_form_responses")
    .insert({
      organization_id: profile.organization_id,
      form_id: input.form_id,
      branch_id: branchId,
      user_id: profile.id,
      answers,
      notes: input.notes?.trim() || null,
      submitted_at: new Date().toISOString(),
    })
    .select(operationalFormResponseSelect)
    .single()

  if (isMissingFrontStoreFeature(error)) throw new Error(frontStoreFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: branchId,
    action: "operational_form_submitted",
    entity_type: "operational_form_responses",
    entity_id: data.id,
    old_value: null,
    new_value: data,
  })

  return data as OperationalFormResponse
}

export async function runAiAgent(input: AiAgentInput) {
  const { data, error } = await supabase.functions.invoke<AiAgentInsight>("ai-agent", {
    body: input,
  })

  if (error) throw new Error(error.message)
  if (!data) throw new Error("O agente de IA nao retornou dados.")

  const maybeError = data as AiAgentInsight & { error?: string }
  if (maybeError.error) throw new Error(maybeError.error)

  return data
}

export async function getLatestAiAgentSnapshot(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("ai_agent_snapshots")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(1)

  if (organizationId) query = query.eq("organization_id", organizationId)
  query = branchId ? query.eq("branch_id", branchId) : query.is("branch_id", null)

  const { data, error } = await query
  if (isMissingAiAgentSnapshotFeature(error)) return null
  raise(error)

  return ((data ?? [])[0] ?? null) as AiAgentSnapshot | null
}

export async function listAiAgentQueuedActions(
  branchId?: string | null,
  organizationId?: string | null,
  openOnly = true
) {
  let query = supabase
    .from("ai_agent_actions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(80)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)
  if (openOnly) {
    query = query.in("status", [
      "suggested",
      "ready",
      "pending_approval",
      "blocked",
      "failed",
    ])
  }

  const { data, error } = await query
  if (isMissingAiAgentActionsFeature(error)) return []
  raise(error)

  return (data ?? []) as AiAgentQueuedAction[]
}

export async function updateAiAgentQueuedActionStatus(
  profile: UserProfile,
  actionId: string,
  status: AiAgentQueuedActionStatus
) {
  const now = new Date().toISOString()
  const payload: Record<string, unknown> = { status }

  if (status === "pending_approval") {
    payload.approved_by = profile.id
    payload.approved_at = now
  }

  if (["executed", "blocked", "failed", "dismissed"].includes(status)) {
    payload.resolved_by = profile.id
    payload.resolved_at = now
  }

  const { data, error } = await supabase
    .from("ai_agent_actions")
    .update(payload)
    .eq("id", actionId)
    .eq("organization_id", profile.organization_id)
    .select("*")
    .single()

  if (isMissingAiAgentActionsFeature(error)) {
    throw new Error("Fila de acoes da IA ainda nao instalada no Supabase. Rode supabase/ai_agent_actions_setup.sql.")
  }
  raise(error)

  await createAuditLog(profile, {
    branch_id: (data as AiAgentQueuedAction).branch_id,
    action: "ai_agent_action_status_updated",
    entity_type: "ai_agent_actions",
    entity_id: actionId,
    old_value: null,
    new_value: { status },
  })

  return data as AiAgentQueuedAction
}

export async function recordOperationalEvent(
  profile: UserProfile,
  input: {
    branch_id: string
    employee_id: string
    schedule_id: string
    event_type: AttendanceEventType
    delay_minutes?: number
    notes?: string | null
  }
) {
  const actionMeta = getActionMeta(input.event_type)
  const statusReason = input.notes || actionMeta?.label || "Evento operacional"
  const nextScheduleStatus = scheduleStatusForEvent(input.event_type)

  const { data: rpcEvent, error: rpcError } = await supabase.rpc(
    "record_operational_action",
    {
      p_branch_id: input.branch_id,
      p_employee_id: input.employee_id,
      p_schedule_id: input.schedule_id,
      p_event_type: input.event_type,
      p_delay_minutes: input.delay_minutes ?? null,
      p_notes: input.notes ?? null,
    }
  )

  if (!rpcError) return rpcEvent as AttendanceEvent
  if (!shouldFallbackOperationalAction(input.event_type, rpcError)) {
    await createOperationalActionBlockedAudit(profile, {
      branch_id: input.branch_id,
      employee_id: input.employee_id,
      schedule_id: input.schedule_id,
      event_type: input.event_type,
      reason: rpcError.message,
      notes: input.notes ?? null,
    })
    throw new Error(rpcError.message)
  }

  const { data: event, error: eventError } = await supabase
    .from("attendance_events")
    .insert({
      organization_id: profile.organization_id,
      branch_id: input.branch_id,
      employee_id: input.employee_id,
      schedule_id: input.schedule_id,
      event_type: input.event_type,
      created_by: profile.id,
      notes: input.notes ?? null,
    })
    .select("*")
    .single()

  raise(eventError)

  if (nextScheduleStatus) {
    const { error: scheduleError } = await supabase
      .from("schedules")
      .update({ status: nextScheduleStatus })
      .eq("id", input.schedule_id)
      .eq("organization_id", profile.organization_id)

    raise(scheduleError)
  }

  if (actionMeta) {
    const statusPayload = {
      organization_id: profile.organization_id,
      branch_id: input.branch_id,
      employee_id: input.employee_id,
      schedule_id: input.schedule_id,
      current_status: actionMeta.nextStatus,
      priority_level: actionMeta.priorityLevel,
      delay_minutes:
        input.delay_minutes ?? (input.event_type === "atraso_detectado" ? 10 : 0),
      status_reason: statusReason,
      updated_at: new Date().toISOString(),
    }
    const { error: statusError } = await supabase
      .from("operational_status")
      .upsert(statusPayload, { onConflict: "employee_id,schedule_id" })

    if (isUnsupportedFinalizedStatus(statusError)) {
      const { error: fallbackStatusError } = await supabase
        .from("operational_status")
        .upsert(
          { ...statusPayload, current_status: "folga" },
          { onConflict: "employee_id,schedule_id" }
        )

      raise(fallbackStatusError)
    } else {
      raise(statusError)
    }
  }

  const { error: auditError } = await supabase.from("audit_logs").insert({
    organization_id: profile.organization_id,
    branch_id: input.branch_id,
    user_id: profile.id,
    action: input.event_type,
    entity_type: "attendance_events",
    entity_id: (event as AttendanceEvent).id,
    old_value: null,
    new_value: event,
  })

  raise(auditError)
  return event as AttendanceEvent
}

// Status operacional sem escala vinculada (a escala foi apagada): nao ha como registrar
// evento, entao o status e encerrado diretamente e a acao fica na auditoria.
export async function closeOrphanOperationalStatus(
  profile: UserProfile,
  status: { id: string; branch_id: string; current_status: string }
) {
  const values = {
    priority_level: 0,
    delay_minutes: 0,
    status_reason: "Encerrado sem escala vinculada.",
    updated_at: new Date().toISOString(),
  }

  let { error } = await supabase
    .from("operational_status")
    .update({ ...values, current_status: "finalizado" })
    .eq("id", status.id)
    .eq("organization_id", profile.organization_id)
    .is("schedule_id", null)

  if (isUnsupportedFinalizedStatus(error)) {
    ;({ error } = await supabase
      .from("operational_status")
      .update({ ...values, current_status: "folga" })
      .eq("id", status.id)
      .eq("organization_id", profile.organization_id)
      .is("schedule_id", null))
  }
  raise(error)

  await createAuditLog(profile, {
    branch_id: status.branch_id,
    action: "status_encerrado_sem_escala",
    entity_type: "operational_status",
    entity_id: status.id,
    old_value: { current_status: status.current_status },
    new_value: { current_status: "finalizado" },
  })
}

async function recordBreakAlreadyDoneFallback(
  profile: UserProfile,
  input: {
    branch_id: string
    employee_id: string
    schedule_id: string
    notes?: string | null
  }
) {
  const { data: schedule, error: scheduleError } = await supabase
    .from("schedules")
    .select("id, organization_id, branch_id, employee_id, status")
    .eq("id", input.schedule_id)
    .eq("organization_id", profile.organization_id)
    .maybeSingle()

  raise(scheduleError)

  if (!schedule) throw new Error("Escala nao encontrada.")
  if (
    schedule.branch_id !== input.branch_id ||
    schedule.employee_id !== input.employee_id
  ) {
    throw new Error("Evento nao corresponde a escala informada.")
  }

  const { data: allocation, error: allocationError } = await supabase
    .from("post_allocations")
    .select("id")
    .eq("organization_id", profile.organization_id)
    .eq("branch_id", input.branch_id)
    .eq("employee_id", input.employee_id)
    .eq("schedule_id", input.schedule_id)
    .in("status", ["alocado", "aguardando_troca", "em_troca"])
    .limit(1)
    .maybeSingle()

  if (allocationError && !isMissingAllocationFeature(allocationError)) {
    raise(allocationError)
  }

  const scheduleStatus = schedule.status as ScheduleStatus
  const hasStarted =
    ["working", "on_break", "returned"].includes(scheduleStatus) ||
    Boolean(allocation)

  if (!hasStarted) {
    throw new Error(
      "Confirme a entrada antes de marcar o intervalo como feito."
    )
  }

  const notes =
    input.notes?.trim() || "Intervalo ja feito confirmado pelo gestor."

  const { data: previousStatus } = await supabase
    .from("operational_status")
    .select("*")
    .eq("employee_id", input.employee_id)
    .eq("schedule_id", input.schedule_id)
    .maybeSingle()

  const { data: event, error: eventError } = await supabase
    .from("attendance_events")
    .insert({
      organization_id: profile.organization_id,
      branch_id: input.branch_id,
      employee_id: input.employee_id,
      schedule_id: input.schedule_id,
      event_type: "retorno_confirmado",
      created_by: profile.id,
      notes,
    })
    .select("*")
    .single()

  raise(eventError)

  const { error: scheduleUpdateError } = await supabase
    .from("schedules")
    .update({ status: "returned" })
    .eq("id", input.schedule_id)
    .eq("organization_id", profile.organization_id)

  raise(scheduleUpdateError)

  const statusPayload = {
    organization_id: profile.organization_id,
    branch_id: input.branch_id,
    employee_id: input.employee_id,
    schedule_id: input.schedule_id,
    current_status: "voltou" as OperationalStatus,
    priority_level: 30,
    delay_minutes: 0,
    status_reason: notes,
    updated_at: new Date().toISOString(),
  }
  const { error: statusError } = await supabase
    .from("operational_status")
    .upsert(statusPayload, { onConflict: "employee_id,schedule_id" })

  raise(statusError)

  await createAuditLog(profile, {
    branch_id: input.branch_id,
    action: "intervalo_ja_feito",
    entity_type: "attendance_events",
    entity_id: (event as AttendanceEvent).id,
    old_value: previousStatus,
    new_value: event,
  })

  return event as AttendanceEvent
}

/** Intervalo de quem está sem posto; started_at = horário real da saída (null = agora). */
export async function startBreakWithoutPost(input: {
  schedule_id: string
  started_at?: string | null
  notes?: string | null
}) {
  const { data, error } = await supabase.rpc("start_break_without_post", {
    p_schedule_id: input.schedule_id,
    p_started_at: input.started_at ?? null,
    p_notes: input.notes ?? null,
  })

  if (error && (error.code === "PGRST202" || error.message.includes("start_break_without_post"))) {
    throw new Error(
      "O intervalo sem posto ainda nao esta instalado no Supabase. Rode supabase/break_without_post.sql e tente novamente."
    )
  }
  raise(error)
  return data as OperationalBreak
}

export async function recordBreakAlreadyDone(
  profile: UserProfile,
  input: {
    branch_id: string
    employee_id: string
    schedule_id: string
    notes?: string | null
  }
) {
  const { data, error } = await supabase.rpc("record_break_already_done", {
    p_branch_id: input.branch_id,
    p_employee_id: input.employee_id,
    p_schedule_id: input.schedule_id,
    p_notes: input.notes ?? null,
  })

  if (isMissingBreakAlreadyDoneRpc(error)) {
    throw new Error(
      "A acao 'intervalo ja feito' ainda nao esta instalada no Supabase. Rode supabase/break_already_done_rpc.sql e tente novamente."
    )
  }
  if (isBreakAlreadyDoneMissingEntry(error)) {
    return recordBreakAlreadyDoneFallback(profile, input)
  }
  if (error) {
    await createOperationalActionBlockedAudit(profile, {
      branch_id: input.branch_id,
      employee_id: input.employee_id,
      schedule_id: input.schedule_id,
      event_type: "intervalo_ja_feito",
      reason: error.message,
      notes: input.notes ?? null,
    })
  }
  raise(error)
  return data as AttendanceEvent
}

export interface ScaleReconciliationResult {
  arrivals: number
  breaks: number
  returns: number
  exits: number
}

export const EMPTY_RECONCILIATION: ScaleReconciliationResult = {
  arrivals: 0,
  breaks: 0,
  returns: 0,
  exits: 0,
}

function reconciliationNotInstalled(error: { code?: string; message: string } | null) {
  if (!error) return false
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    error.message.includes("reconcile_schedules_by_scale") ||
    error.message.includes("correct_schedule_attendance")
  )
}

const RECONCILIATION_NOT_INSTALLED =
  "A conferência conforme a escala ainda não está instalada no Supabase. Rode supabase/schedule_reconciliation.sql e tente novamente."

function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo"
  } catch {
    return "America/Sao_Paulo"
  }
}

/**
 * Confirma, no horário da escala, o que a escala previa e ninguém registrou (chegada, intervalo, retorno e
 * saída). `graceMinutes` só confirma o que passou há mais que isso.
 */
export async function reconcileSchedulesByScale(input: {
  branch_id: string
  date: string
  grace_minutes: number
}) {
  const { data, error } = await supabase.rpc("reconcile_schedules_by_scale", {
    p_branch_id: input.branch_id,
    p_date: input.date,
    p_grace_minutes: input.grace_minutes,
    p_timezone: browserTimeZone(),
  })
  if (reconciliationNotInstalled(error)) throw new Error(RECONCILIATION_NOT_INSTALLED)
  raise(error)
  const result = (data ?? {}) as Partial<ScaleReconciliationResult>
  return {
    arrivals: Number(result.arrivals ?? 0),
    breaks: Number(result.breaks ?? 0),
    returns: Number(result.returns ?? 0),
    exits: Number(result.exits ?? 0),
  } satisfies ScaleReconciliationResult
}

export interface ScheduleCorrectionInput {
  schedule_id: string
  outcome: "compareceu" | "faltou"
  /** "HH:MM"; vazio mantém o horário da escala (entrada) ou ignora (demais). */
  arrival?: string
  break_start?: string
  break_end?: string
  exit?: string
}

/** Troca o que foi presumido pela escala pelos horários reais informados depois. */
export async function correctScheduleAttendance(input: ScheduleCorrectionInput) {
  const { error } = await supabase.rpc("correct_schedule_attendance", {
    p_schedule_id: input.schedule_id,
    p_outcome: input.outcome,
    p_arrival: input.arrival || null,
    p_break_start: input.break_start || null,
    p_break_end: input.break_end || null,
    p_exit: input.exit || null,
    p_timezone: browserTimeZone(),
  })
  if (reconciliationNotInstalled(error)) throw new Error(RECONCILIATION_NOT_INSTALLED)
  raise(error)
}

/** Registros de presença e intervalos de um conjunto de escalas, para a tela de conferência. */
export async function listScheduleRecords(scheduleIds: string[]) {
  if (scheduleIds.length === 0) {
    return { events: [] as AttendanceEvent[], breaks: [] as OperationalBreak[] }
  }
  const [eventsResult, breaksResult] = await Promise.all([
    supabase
      .from("attendance_events")
      .select("*")
      .in("schedule_id", scheduleIds)
      .order("event_time", { ascending: true })
      .limit(1000),
    supabase
      .from("operational_breaks")
      .select("*")
      .in("schedule_id", scheduleIds)
      .order("planned_start", { ascending: true })
      .limit(500),
  ])
  raise(eventsResult.error)
  if (!isMissingOperationalBreakFeature(breaksResult.error)) raise(breaksResult.error)
  return {
    events: (eventsResult.data ?? []) as AttendanceEvent[],
    breaks: (breaksResult.error ? [] : breaksResult.data ?? []) as OperationalBreak[],
  }
}

export async function listAuditLogs(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(40)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as AuditLog[]
}

export async function listAllAuditLogs(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("audit_logs")
    .select("*, user_profiles!user_id(name)")
    .order("created_at", { ascending: false })
    .limit(500)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as AuditLog[]
}

export async function listReportEvents(
  branchId?: string | null,
  organizationId?: string | null,
  range?: { from: string; to: string }
) {
  const build = () => {
    let query = supabase
      .from("attendance_events")
      .select("*, employees(name, sectors(name)), branches(name)")
      .order("event_time", { ascending: false })
      .order("id", { ascending: true })

    if (organizationId) query = query.eq("organization_id", organizationId)
    if (branchId) query = query.eq("branch_id", branchId)
    if (range) {
      // Datas locais (AAAA-MM-DD): o dia inteiro no fuso de quem consulta.
      query = query
        .gte("event_time", new Date(`${range.from}T00:00:00`).toISOString())
        .lte("event_time", new Date(`${range.to}T23:59:59.999`).toISOString())
    }
    return query
  }

  // Sem período, mantém o recorte dos 1000 eventos mais recentes (IA e ranking).
  if (!range) {
    const { data, error } = await build().limit(1000)
    raise(error)
    return (data ?? []) as AttendanceEvent[]
  }

  return fetchAllPages<AttendanceEvent>((from, to) => build().range(from, to))
}

export async function listModules() {
  const { data, error } = await supabase
    .from("modules")
    .select("*")
    .eq("active", true)
    .order("name")

  raise(error)
  return (data ?? []) as Module[]
}

export async function listOrganizationModules(profile: UserProfile) {
  const { data, error } = await supabase
    .from("organization_modules")
    .select("*, modules(*)")
    .eq("organization_id", profile.organization_id)
    .order("created_at")

  raise(error)
  return (data ?? []) as OrganizationModule[]
}

export async function getSubscription(organizationId: string) {
  const { data, error } = await supabase
    .from("subscriptions")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle()

  raise(error)
  return data as Subscription | null
}

export async function updateBranch(
  branchId: string,
  input: Pick<Branch, "name" | "city" | "state" | "address">
) {
  const { data, error } = await supabase
    .from("branches")
    .update(input)
    .eq("id", branchId)
    .select("*")
    .single()

  raise(error)
  return data as Branch
}

export async function toggleBranchActive(
  profile: UserProfile,
  branchId: string,
  active: boolean
) {
  if (active) await ensureBranchLimit(profile)

  const { data, error } = await supabase
    .from("branches")
    .update({ active })
    .eq("id", branchId)
    .select("*")
    .single()

  raise(error)
  return data as Branch
}

export async function deleteEmptyBranch(branchId: string) {
  const { error } = await supabase.rpc("delete_empty_branch", { p_branch_id: branchId })
  raise(error)
}

export async function updateSector(
  sectorId: string,
  input: { name: string; description: string | null }
) {
  const { data, error } = await supabase
    .from("sectors")
    .update(input)
    .eq("id", sectorId)
    .select("*, branches(name)")
    .single()

  raise(error)
  return data as Sector
}

export async function toggleSectorActive(sectorId: string, active: boolean) {
  const { data, error } = await supabase
    .from("sectors")
    .update({ active })
    .eq("id", sectorId)
    .select("*, branches(name)")
    .single()

  raise(error)
  return data as Sector
}

export async function listUserProfiles(organizationId?: string | null) {
  let query = supabase
    .from("user_profiles")
    .select("*, branches(name)")
    .order("name")

  if (organizationId) query = query.eq("organization_id", organizationId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as UserProfile[]
}

export async function updateUserRole(
  profileId: string,
  role: UserProfile["role"],
  custom_permissions: string[] | null
) {
  const { data, error } = await supabase
    .from("user_profiles")
    .update({ role, custom_permissions })
    .eq("id", profileId)
    .select("*, branches(name)")
    .single()

  raise(error)
  return data as UserProfile
}

export async function setUserActive(profileId: string, active: boolean) {
  const { error } = await supabase.rpc("set_user_active", {
    p_profile_id: profileId,
    p_active: active,
  })
  raise(error)
}

export async function setUserBranch(profileId: string, branchId: string | null) {
  const { error } = await supabase.rpc("set_user_branch", {
    p_profile_id: profileId,
    p_branch_id: branchId,
  })
  raise(error)
}

export async function removeUserFromOrg(profileId: string) {
  const { error } = await supabase.rpc("remove_user_from_org", {
    p_profile_id: profileId,
  })
  raise(error)
}

export async function listInvitations(organizationId?: string | null) {
  let query = supabase
    .from("invitations")
    .select("*, branches(name), user_profiles!invited_by(name)")
    .order("created_at", { ascending: false })

  if (organizationId) query = query.eq("organization_id", organizationId)

  const { data, error } = await query
  raise(error)
  return (data ?? []) as Invitation[]
}

export async function createInvitation(input: {
  email: string
  role: UserProfile["role"]
  branch_id: string | null
}) {
  const { data, error } = await supabase.rpc("invite_user", {
    p_email: input.email,
    p_role: input.role,
    p_branch_id: input.branch_id,
  })
  raise(error)
  return data as string
}

export async function cancelInvitation(invitationId: string) {
  const { error } = await supabase.rpc("cancel_invitation", {
    p_invitation_id: invitationId,
  })
  raise(error)
}

// ── Ostrian POS ─────────────────────────────────────────────────────────────────

function isMissingPosFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  const mentionsPos =
    message.includes("product_categories") ||
    message.includes("product_variants") ||
    message.includes("cash_sessions") ||
    message.includes("employee_pos_credentials") ||
    message.includes("sale_items") ||
    message.includes("sale_payments") ||
    message.includes("pos_cash_movements") ||
    message.includes("sale_mode") ||
    message.includes("manager_authorization") ||
    message.includes("sales_customer_id") ||
    message.includes("pos_open_cash_session") ||
    message.includes("pos_set_operator_password") ||
    message.includes("pos_verify_operator") ||
    message.includes("pos_complete_sale") ||
    message.includes("pos_close_cash_session") ||
    message.includes("pos_create_cash_movement")
  return (
    mentionsPos &&
    (error.code === "42P01" ||
      error.code === "PGRST202" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("does not exist") ||
      message.includes("could not find") ||
      message.includes("schema cache"))
  )
}

function posFeatureMessage() {
  return "Ostrian POS ainda não instalado. Rode supabase/pos_setup.sql no SQL Editor e recarregue."
}

function isMissingDeliveryFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  const mentionsDelivery =
    message.includes("delivery_orders") ||
    message.includes("delivery")

  return (
    mentionsDelivery &&
    (
      error.code === "42P01" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function deliveryFeatureMessage() {
  return "Modulo de entregas ainda nao instalado ou desatualizado. Rode supabase/deliveries_setup.sql e supabase/customers_setup.sql no SQL Editor do Supabase e recarregue o app."
}

function isMissingCustomerFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  const mentionsCustomer =
    message.includes("customers") ||
    message.includes("customer_id") ||
    message.includes("customer")

  return (
    mentionsCustomer &&
    (
      error.code === "42P01" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function customerFeatureMessage() {
  return "Modulo de clientes ainda nao instalado. Rode supabase/customers_setup.sql no SQL Editor do Supabase e recarregue o app."
}

function isMissingFiscalFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  const mentionsFiscal =
    message.includes("fiscal_documents") ||
    message.includes("fiscal_document_counters") ||
    message.includes("fiscal_create_document_from_sale")

  return (
    mentionsFiscal &&
    (
      error.code === "42P01" ||
      error.code === "PGRST202" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function fiscalFeatureMessage() {
  return "Modulo fiscal ainda nao instalado. Rode supabase/fiscal_documents_setup.sql no SQL Editor do Supabase e recarregue o app."
}

function isMissingProductionFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  const mentionsProduction =
    message.includes("production_orders") ||
    message.includes("production_order_items")

  return (
    mentionsProduction &&
    (
      error.code === "42P01" ||
      error.code === "PGRST204" ||
      error.code === "PGRST205" ||
      message.includes("schema cache") ||
      message.includes("does not exist") ||
      message.includes("could not find")
    )
  )
}

function productionFeatureMessage() {
  return "Modulo de pedidos de producao ainda nao instalado. Rode supabase/production_orders_setup.sql no SQL Editor do Supabase e recarregue o app."
}

export interface CustomerInput {
  branch_id: string | null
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
}

export const CUSTOMER_COMMERCIAL_FIELDS = [
  "credit_limit",
  "customer_class",
  "payment_terms_days",
  "special_terms",
  "price_table_id",
  "billing_postal_code",
  "billing_address_line",
  "billing_address_number",
  "billing_neighborhood",
  "billing_city",
  "billing_state",
] as const

export interface ProductInput {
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
  track_inventory: boolean
  allow_fractional_quantity: boolean
  perishable: boolean
  prescription_required: boolean
  controlled_substance: boolean
  preparation_time_minutes: number | null
  prep_station?: "kitchen" | "bar" | "none" | null
  option_groups?: ProductOptionGroup[]
  menu_item?: boolean
  /** Pizzaria: preço do sabor por tamanho. Só vai no envio quando o item é (ou era) sabor de pizza. */
  pizza_prices?: Record<string, number> | null
  /** Restaurante: data (AAAA-MM-DD) em que o item está esgotado; some da comanda só nesse dia. */
  sold_out_on?: string | null
  /** Restaurante: ordem dentro da seção do cardápio. */
  menu_sort?: number
  /** Restaurante: foto do prato. */
  image_url?: string | null
  /** Restaurante: falso = fora do cardápio digital. */
  show_online?: boolean
  /** Dados fiscais (NFC-e). Só vão no envio quando o formulário os traz. */
  ncm?: string | null
  cest?: string | null
  cfop?: string | null
  tax_origin?: number | null
  icms_code?: string | null
  icms_rate?: number | null
  pis_cofins_cst?: string | null
}

export interface ProductCategoryInput {
  branch_id: string | null
  name: string
  description: string | null
  segment: ProductCategorySegment
  /** Ordem da seção no cardápio. */
  sort_order?: number
  /** Falso = seção fora do cardápio digital. */
  show_online?: boolean
}

export interface ProductVariantInput {
  product_id: string
  name: string
  barcode: string | null
  sku: string | null
  price: number
  cost_price: number | null
  stock_quantity: number
  sort_order: number
}

export interface ProductCatalogImportInput {
  branch_id: string | null
  segment: ProductCategorySegment
  category_name: string | null
  category_description: string | null
  name: string | null
  description: string | null
  barcode: string | null
  sku: string | null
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
  track_inventory: boolean
  allow_fractional_quantity: boolean
  perishable: boolean
  prescription_required: boolean
  controlled_substance: boolean
  preparation_time_minutes: number | null
  /** NCM vindo do XML da nota de compra. */
  ncm?: string | null
  active: boolean
  variant_name: string | null
  variant_barcode: string | null
  variant_sku: string | null
  variant_price: number | null
  variant_cost_price: number | null
  variant_stock_quantity: number | null
  variant_sort_order: number
  variant_active: boolean
  /** Restaurante: falso = insumo (fora do cardápio). */
  menu_item?: boolean
}

export interface ProductCatalogImportOptions {
  update_existing: boolean
}

export interface DeleteProductCategoryResult {
  deleted_products: number
}

export interface ProductionOrderInput {
  branch_id: string
  customer_id: string | null
  customer_name: string
  customer_phone: string | null
  priority: ProductionOrderPriority
  promised_at: string | null
  notes: string | null
  items: Array<{
    product_id: string | null
    variant_id: string | null
    product_name: string
    quantity: number
    notes: string | null
  }>
}

export interface DeliveryOrderInput {
  branch_id: string
  sale_id: string | null
  customer_id: string | null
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
  payment_status: DeliveryPaymentStatus
  scheduled_for: string | null
  estimated_delivery_at: string | null
  notes: string | null
  items: DeliveryItem[]
}

function normalizeDeliveryItems(items: DeliveryItem[]) {
  return items
    .map((item) => ({
      name: item.name.trim(),
      quantity: Math.max(1, Number(item.quantity) || 1),
      notes: item.notes?.trim() || null,
    }))
    .filter((item) => item.name)
}

function normalizeDeliveryPayload(input: DeliveryOrderInput) {
  const customerName = input.customer_name.trim()
  const addressLine = input.address_line.trim()
  const orderAmount = Math.max(0, Number(input.order_amount) || 0)
  const deliveryFee = Math.max(0, Number(input.delivery_fee) || 0)

  if (!input.branch_id) throw new Error("Selecione a filial da entrega.")
  if (!customerName) throw new Error("Informe o cliente da entrega.")
  if (!addressLine) throw new Error("Informe o endereco da entrega.")

  return {
    ...input,
    customer_id: input.customer_id || null,
    customer_name: customerName,
    customer_phone: input.customer_phone?.trim() || null,
    postal_code: onlyDigits(input.postal_code),
    address_line: addressLine,
    address_number: input.address_number?.trim() || null,
    complement: input.complement?.trim() || null,
    neighborhood: input.neighborhood?.trim() || null,
    city: input.city?.trim() || null,
    state: normalizeState(input.state),
    reference: input.reference?.trim() || null,
    courier_name: input.courier_name?.trim() || null,
    delivery_fee: deliveryFee,
    order_amount: orderAmount,
    total_amount: orderAmount + deliveryFee,
    notes: input.notes?.trim() || null,
    items: normalizeDeliveryItems(input.items),
  }
}

function deliveryStatusTimestampPatch(
  status: DeliveryStatus,
  previous?: DeliveryOrder | null
) {
  const now = new Date().toISOString()

  if (status === "out_for_delivery" && !previous?.dispatched_at) {
    return { dispatched_at: now, delivered_at: null, cancelled_at: null }
  }
  if (status === "delivered") {
    return {
      dispatched_at: previous?.dispatched_at ?? now,
      delivered_at: now,
      cancelled_at: null,
    }
  }
  if (status === "cancelled" || status === "failed") {
    return { cancelled_at: now }
  }
  return { delivered_at: null, cancelled_at: null }
}

function onlyDigits(value: string | null | undefined) {
  return value?.replace(/\D/g, "") || null
}

function normalizeState(value: string | null | undefined) {
  return value?.trim().toUpperCase().slice(0, 2) || null
}

function normalizeCustomerInput(input: CustomerInput) {
  const name = input.name.trim()
  if (!name) throw new Error("Informe o nome do cliente.")

  const email = input.email?.trim().toLowerCase() || null
  if (email && !email.includes("@")) {
    throw new Error("Informe um e-mail valido para o cliente.")
  }

  return {
    ...input,
    name,
    document: onlyDigits(input.document),
    phone: onlyDigits(input.phone),
    email,
    birth_date: input.birth_date || null,
    postal_code: onlyDigits(input.postal_code),
    address_line: input.address_line?.trim() || null,
    address_number: input.address_number?.trim() || null,
    complement: input.complement?.trim() || null,
    neighborhood: input.neighborhood?.trim() || null,
    city: input.city?.trim() || null,
    state: normalizeState(input.state),
    reference: input.reference?.trim() || null,
    notes: input.notes?.trim() || null,
    marketing_opt_in: Boolean(input.marketing_opt_in),
    ...normalizeCustomerCommercial(input),
  }
}

// Campos comerciais só entram no payload quando informados (telas antigas não os enviam).
function normalizeCustomerCommercial(input: Partial<CustomerInput>) {
  const out: Partial<CustomerInput> = {}
  if (input.credit_limit !== undefined) {
    const limit = Number(input.credit_limit)
    if (!Number.isFinite(limit) || limit < 0) throw new Error("Limite de crédito inválido.")
    out.credit_limit = Math.round(limit * 100) / 100
  }
  if (input.payment_terms_days !== undefined) {
    const days = input.payment_terms_days
    if (days != null && (!Number.isInteger(days) || days < 0)) throw new Error("Prazo de pagamento inválido.")
    out.payment_terms_days = days
  }
  if (input.customer_class !== undefined) out.customer_class = input.customer_class || null
  if (input.special_terms !== undefined) out.special_terms = input.special_terms?.trim() || null
  if (input.price_table_id !== undefined) out.price_table_id = input.price_table_id || null
  if (input.billing_postal_code !== undefined) out.billing_postal_code = onlyDigits(input.billing_postal_code)
  if (input.billing_address_line !== undefined) out.billing_address_line = input.billing_address_line?.trim() || null
  if (input.billing_address_number !== undefined) out.billing_address_number = input.billing_address_number?.trim() || null
  if (input.billing_neighborhood !== undefined) out.billing_neighborhood = input.billing_neighborhood?.trim() || null
  if (input.billing_city !== undefined) out.billing_city = input.billing_city?.trim() || null
  if (input.billing_state !== undefined) out.billing_state = normalizeState(input.billing_state)
  return out
}

export async function listCustomers(
  branchId?: string | null,
  options: { optional?: boolean } = {},
  organizationId?: string | null
) {
  let query = supabase
    .from("customers")
    .select("*, branches(name), user_profiles!created_by(name)")
    .order("customer_code", { ascending: true })
    .limit(1000)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)

  const { data, error } = await query
  if (isMissingCustomerFeature(error)) {
    if (options.optional) return []
    throw new Error(customerFeatureMessage())
  }
  raise(error)

  return (data ?? []) as Customer[]
}

async function getCustomerForMutation(profile: UserProfile, customerId: string) {
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .eq("id", customerId)
    .maybeSingle()

  if (isMissingCustomerFeature(error)) throw new Error(customerFeatureMessage())
  raise(error)

  if (!data || data.organization_id !== profile.organization_id) {
    throw new Error("Cliente nao encontrado.")
  }

  return data as Customer
}

export async function createCustomer(profile: UserProfile, input: CustomerInput) {
  const payload = normalizeCustomerInput(input)
  if (payload.branch_id) await validateBranchAndSector(profile, payload.branch_id)

  const { data, error } = await supabase
    .from("customers")
    .insert({
      ...payload,
      organization_id: profile.organization_id,
      created_by: profile.id,
    })
    .select("*, branches(name), user_profiles!created_by(name)")
    .single()

  if (isMissingCustomerFeature(error)) throw new Error(customerFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: payload.branch_id,
    action: "customer_created",
    entity_type: "customers",
    entity_id: data.id,
    old_value: null,
    new_value: data,
  })

  return data as Customer
}

export async function updateCustomer(
  profile: UserProfile,
  customerId: string,
  values: Partial<CustomerInput>
) {
  const previous = await getCustomerForMutation(profile, customerId)
  const merged = normalizeCustomerInput({
    branch_id: values.branch_id === undefined ? previous.branch_id : values.branch_id,
    name: values.name ?? previous.name,
    document: values.document === undefined ? previous.document : values.document,
    phone: values.phone === undefined ? previous.phone : values.phone,
    email: values.email === undefined ? previous.email : values.email,
    birth_date:
      values.birth_date === undefined ? previous.birth_date : values.birth_date,
    status: values.status ?? previous.status,
    postal_code:
      values.postal_code === undefined ? previous.postal_code : values.postal_code,
    address_line:
      values.address_line === undefined ? previous.address_line : values.address_line,
    address_number:
      values.address_number === undefined
        ? previous.address_number
        : values.address_number,
    complement:
      values.complement === undefined ? previous.complement : values.complement,
    neighborhood:
      values.neighborhood === undefined
        ? previous.neighborhood
        : values.neighborhood,
    city: values.city === undefined ? previous.city : values.city,
    state: values.state === undefined ? previous.state : values.state,
    reference:
      values.reference === undefined ? previous.reference : values.reference,
    notes: values.notes === undefined ? previous.notes : values.notes,
    marketing_opt_in:
      values.marketing_opt_in === undefined
        ? previous.marketing_opt_in
        : values.marketing_opt_in,
    ...Object.fromEntries(
      CUSTOMER_COMMERCIAL_FIELDS.filter((key) => values[key] !== undefined).map((key) => [key, values[key]])
    ),
  })

  if (merged.branch_id) await validateBranchAndSector(profile, merged.branch_id)

  const { data, error } = await supabase
    .from("customers")
    .update({ ...merged, updated_at: new Date().toISOString() })
    .eq("id", customerId)
    .eq("organization_id", profile.organization_id)
    .select("*, branches(name), user_profiles!created_by(name)")
    .single()

  if (isMissingCustomerFeature(error)) throw new Error(customerFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: data.branch_id,
    action: "customer_updated",
    entity_type: "customers",
    entity_id: data.id,
    old_value: previous,
    new_value: data,
  })

  return data as Customer
}

export async function deleteCustomer(profile: UserProfile, customerId: string) {
  const previous = await getCustomerForMutation(profile, customerId)

  const { error } = await supabase
    .from("customers")
    .delete()
    .eq("id", customerId)
    .eq("organization_id", profile.organization_id)

  if (isMissingCustomerFeature(error)) throw new Error(customerFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: previous.branch_id,
    action: "customer_deleted",
    entity_type: "customers",
    entity_id: previous.id,
    old_value: previous,
    new_value: null,
  })
}

async function validateDeliveryCustomer(
  profile: UserProfile,
  customerId: string | null | undefined,
  branchId: string
) {
  if (!customerId) return

  const { data: customer, error } = await supabase
    .from("customers")
    .select("id, organization_id, branch_id, status")
    .eq("id", customerId)
    .maybeSingle()

  if (isMissingCustomerFeature(error)) throw new Error(customerFeatureMessage())
  raise(error)

  if (
    !customer ||
    customer.organization_id !== profile.organization_id ||
    customer.status === "blocked"
  ) {
    throw new Error("Cliente invalido para esta entrega.")
  }

  if (customer.branch_id && customer.branch_id !== branchId) {
    throw new Error("O cliente selecionado pertence a outra filial.")
  }
}

async function validateProductCategory(
  profile: UserProfile,
  categoryId: string | null | undefined,
  branchId: string | null | undefined
) {
  if (!categoryId) return

  const { data: category, error } = await supabase
    .from("product_categories")
    .select("id, organization_id, branch_id, active")
    .eq("id", categoryId)
    .maybeSingle()

  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)

  if (
    !category ||
    category.organization_id !== profile.organization_id ||
    !category.active
  ) {
    throw new Error("Categoria invalida para este produto.")
  }

  if (category.branch_id && category.branch_id !== branchId) {
    throw new Error("A categoria selecionada pertence a outra filial.")
  }
}

async function getProductForMutation(profile: UserProfile, productId: string) {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("id", productId)
    .maybeSingle()

  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)

  if (!data || data.organization_id !== profile.organization_id) {
    throw new Error("Produto nao encontrado.")
  }

  return data as Product
}

function normalizeProductInput(input: ProductInput) {
  const name = input.name.trim()
  if (!name) throw new Error("Informe o nome do produto.")

  return {
    ...input,
    name,
    description: input.description?.trim() || null,
    barcode: input.barcode?.trim() || null,
    sku: input.sku?.trim() || null,
    category: input.category?.trim() || null,
    brand: input.brand?.trim() || null,
    size_label: input.size_label?.trim() || null,
    dosage: input.dosage?.trim() || null,
    unit: input.unit.trim() || "un",
    price: Math.max(0, Number(input.price) || 0),
    cost_price: input.cost_price == null ? null : Math.max(0, Number(input.cost_price) || 0),
    stock_quantity: Number(input.stock_quantity) || 0,
    min_stock_quantity: Math.max(0, Number(input.min_stock_quantity) || 0),
    preparation_time_minutes:
      input.preparation_time_minutes == null
        ? null
        : Math.max(0, Number(input.preparation_time_minutes) || 0),
    ...normalizeFiscalFields(input),
  }
}

/** Códigos fiscais só com dígitos; o banco confere o tamanho (fiscal_emission_setup.sql). */
function normalizeFiscalFields(input: Partial<ProductInput>) {
  const out: Partial<ProductInput> = {}
  const digits = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "") || null
  if (input.ncm !== undefined) out.ncm = digits(input.ncm)
  if (input.cest !== undefined) out.cest = digits(input.cest)
  if (input.cfop !== undefined) out.cfop = digits(input.cfop)
  if (input.icms_code !== undefined) out.icms_code = digits(input.icms_code)
  if (input.pis_cofins_cst !== undefined) out.pis_cofins_cst = digits(input.pis_cofins_cst)
  if (out.ncm && out.ncm.length !== 8) throw new Error("O NCM tem 8 dígitos.")
  if (out.cest && out.cest.length !== 7) throw new Error("O CEST tem 7 dígitos.")
  if (out.cfop && out.cfop.length !== 4) throw new Error("O CFOP tem 4 dígitos.")
  return out
}

function normalizeCategoryInput(input: ProductCategoryInput) {
  const name = input.name.trim()
  if (!name) throw new Error("Informe o nome da categoria.")

  return {
    ...input,
    name,
    description: input.description?.trim() || null,
  }
}

function normalizeVariantInput(input: ProductVariantInput) {
  const name = input.name.trim()
  if (!name) throw new Error("Informe o nome da variacao.")

  return {
    ...input,
    name,
    barcode: input.barcode?.trim() || null,
    sku: input.sku?.trim() || null,
    price: Math.max(0, Number(input.price) || 0),
    cost_price: input.cost_price == null ? null : Math.max(0, Number(input.cost_price) || 0),
    stock_quantity: Number(input.stock_quantity) || 0,
    sort_order: Number(input.sort_order) || 0,
  }
}

function normalizeCatalogKey(value: string | null | undefined) {
  return normalizeText(value)
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function branchCatalogScope(branchId: string | null | undefined) {
  return branchId || "global"
}

function categoryCatalogKey(
  branchId: string | null | undefined,
  segment: ProductCategorySegment,
  name: string
) {
  return `${branchCatalogScope(branchId)}:${segment}:${normalizeCatalogKey(name)}`
}

function scopedCatalogKey(branchId: string | null | undefined, value: string) {
  return `${branchCatalogScope(branchId)}:${normalizeCatalogKey(value)}`
}

function productNameCatalogKey(
  branchId: string | null | undefined,
  categoryName: string | null | undefined,
  productName: string
) {
  return `${branchCatalogScope(branchId)}:${normalizeCatalogKey(categoryName)}:${normalizeCatalogKey(productName)}`
}

function variantCatalogKey(value: string | null | undefined) {
  return normalizeCatalogKey(value)
}

export async function importProductCatalog(
  profile: UserProfile,
  rows: ProductCatalogImportInput[],
  options: ProductCatalogImportOptions
): Promise<BulkImportResult> {
  const errors: string[] = []
  let created = 0
  let updated = 0
  let skipped = 0

  if (rows.length === 0) {
    return { created, updated, skipped, errors }
  }

  const { data: existingCategories, error: categoriesError } = await supabase
    .from("product_categories")
    .select("*")
    .eq("organization_id", profile.organization_id)

  if (isMissingPosFeature(categoriesError)) throw new Error(posFeatureMessage())
  raise(categoriesError)

  const { data: existingProducts, error: productsError } = await supabase
    .from("products")
    .select("*")
    .eq("organization_id", profile.organization_id)

  if (isMissingPosFeature(productsError)) throw new Error(posFeatureMessage())
  raise(productsError)

  const { data: existingVariants, error: variantsError } = await supabase
    .from("product_variants")
    .select("*")
    .eq("organization_id", profile.organization_id)

  if (isMissingPosFeature(variantsError)) throw new Error(posFeatureMessage())
  raise(variantsError)

  const categoryByKey = new Map<string, ProductCategory>()
  const categoryNameById = new Map<string, string>()
  ;((existingCategories ?? []) as ProductCategory[]).forEach((category) => {
    categoryByKey.set(
      categoryCatalogKey(category.branch_id, category.segment, category.name),
      category
    )
    categoryNameById.set(category.id, category.name)
  })

  function findCategory(
    branchId: string | null,
    segment: ProductCategorySegment,
    name: string
  ) {
    return (
      categoryByKey.get(categoryCatalogKey(branchId, segment, name)) ??
      categoryByKey.get(categoryCatalogKey(null, segment, name)) ??
      categoryByKey.get(categoryCatalogKey(branchId, "all", name)) ??
      categoryByKey.get(categoryCatalogKey(null, "all", name)) ??
      null
    )
  }

  const productByBarcode = new Map<string, Product>()
  const productBySku = new Map<string, Product>()
  const productByBarcodeGlobal = new Map<string, Product>()
  const productBySkuGlobal = new Map<string, Product>()
  const productByName = new Map<string, Product>()

  function indexProduct(product: Product) {
    const categoryName = product.category_id
      ? categoryNameById.get(product.category_id) ?? product.category
      : product.category
    if (product.barcode) {
      productByBarcode.set(scopedCatalogKey(product.branch_id, product.barcode), product)
      productByBarcodeGlobal.set(variantCatalogKey(product.barcode), product)
    }
    if (product.sku) {
      productBySku.set(scopedCatalogKey(product.branch_id, product.sku), product)
      productBySkuGlobal.set(variantCatalogKey(product.sku), product)
    }
    productByName.set(
      productNameCatalogKey(product.branch_id, categoryName, product.name),
      product
    )
  }

  ;((existingProducts ?? []) as Product[]).forEach(indexProduct)

  function findProduct(row: ProductCatalogImportInput, categoryName: string | null) {
    if (row.barcode) {
      const barcodeKey = variantCatalogKey(row.barcode)
      const product =
        productByBarcode.get(scopedCatalogKey(row.branch_id, row.barcode)) ??
        productByBarcode.get(scopedCatalogKey(null, row.barcode)) ??
        productByBarcodeGlobal.get(barcodeKey)
      if (product) return product
    }

    if (row.sku) {
      const skuKey = variantCatalogKey(row.sku)
      const product =
        productBySku.get(scopedCatalogKey(row.branch_id, row.sku)) ??
        productBySku.get(scopedCatalogKey(null, row.sku)) ??
        productBySkuGlobal.get(skuKey)
      if (product) return product
    }

    if (!row.name) return null

    return (
      productByName.get(productNameCatalogKey(row.branch_id, categoryName, row.name)) ??
      productByName.get(productNameCatalogKey(null, categoryName, row.name)) ??
      null
    )
  }

  const variantsByProduct = new Map<string, ProductVariant[]>()
  ;((existingVariants ?? []) as ProductVariant[]).forEach((variant) => {
    const current = variantsByProduct.get(variant.product_id) ?? []
    current.push(variant)
    variantsByProduct.set(variant.product_id, current)
  })

  function findVariant(productId: string, row: ProductCatalogImportInput) {
    const productVariants = variantsByProduct.get(productId) ?? []

    if (row.variant_barcode) {
      const key = variantCatalogKey(row.variant_barcode)
      const variant = productVariants.find(
        (item) => variantCatalogKey(item.barcode) === key
      )
      if (variant) return variant
    }

    if (row.variant_sku) {
      const key = variantCatalogKey(row.variant_sku)
      const variant = productVariants.find(
        (item) => variantCatalogKey(item.sku) === key
      )
      if (variant) return variant
    }

    if (!row.variant_name) return null
    const nameKey = variantCatalogKey(row.variant_name)
    return (
      productVariants.find((item) => variantCatalogKey(item.name) === nameKey) ?? null
    )
  }

  function indexVariant(variant: ProductVariant) {
    const current = variantsByProduct.get(variant.product_id) ?? []
    const next = current.filter((item) => item.id !== variant.id)
    next.push(variant)
    variantsByProduct.set(variant.product_id, next)
  }

  for (const [index, row] of rows.entries()) {
    const lineNumber = index + 2

    try {
      const categoryName = row.category_name?.trim() || null
      const productName = row.name?.trim() || null
      const variantName = row.variant_name?.trim() || null

      if (!categoryName && !productName) {
        errors.push(`Linha ${lineNumber}: informe categoria ou produto.`)
        skipped += 1
        continue
      }

      if (row.branch_id) await validateBranchAndSector(profile, row.branch_id)

      let category: ProductCategory | null = null
      let categoryChanged = false

      if (categoryName) {
        category = findCategory(row.branch_id, row.segment, categoryName)

        if (category && !category.active && options.update_existing) {
          const { data, error } = await supabase
            .from("product_categories")
            .update({
              active: true,
              description: row.category_description?.trim() || category.description,
              updated_at: new Date().toISOString(),
            })
            .eq("id", category.id)
            .eq("organization_id", profile.organization_id)
            .select("*")
            .single()

          if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
          raise(error)
          category = data as ProductCategory
          categoryByKey.set(
            categoryCatalogKey(category.branch_id, category.segment, category.name),
            category
          )
          categoryNameById.set(category.id, category.name)
          categoryChanged = true
          updated += 1
        }

        if (!category) {
          const payload = normalizeCategoryInput({
            branch_id: row.branch_id,
            name: categoryName,
            description: row.category_description,
            segment: row.segment,
          })

          const { data, error } = await supabase
            .from("product_categories")
            .insert({
              ...payload,
              organization_id: profile.organization_id,
            })
            .select("*")
            .single()

          if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
          raise(error)

          category = data as ProductCategory
          categoryChanged = true
          categoryByKey.set(
            categoryCatalogKey(category.branch_id, category.segment, category.name),
            category
          )
          categoryNameById.set(category.id, category.name)
          created += 1
        }
      }

      if (!productName) {
        if (!categoryChanged) skipped += 1
        continue
      }

      const productPayload = normalizeProductInput({
        branch_id: row.branch_id,
        category_id: category?.id ?? null,
        name: productName,
        description: row.description,
        barcode: row.barcode,
        sku: row.sku,
        category: categoryName,
        brand: row.brand,
        product_kind: row.product_kind,
        size_label: row.size_label,
        dosage: row.dosage,
        unit: row.unit,
        price: row.price,
        cost_price: row.cost_price,
        stock_quantity: row.stock_quantity,
        min_stock_quantity: row.min_stock_quantity,
        track_inventory: row.track_inventory,
        allow_fractional_quantity: row.allow_fractional_quantity,
        perishable: row.perishable,
        prescription_required: row.prescription_required,
        controlled_substance: row.controlled_substance,
        preparation_time_minutes: row.preparation_time_minutes,
        ...(row.ncm ? { ncm: row.ncm } : {}),
        ...(row.menu_item !== undefined ? { menu_item: row.menu_item, prep_station: row.menu_item ? null : ("none" as const) } : {}),
      })

      const existingProduct = findProduct(row, categoryName)
      let product: Product

      if (existingProduct) {
        product = existingProduct

        if (options.update_existing) {
          const payload: Record<string, unknown> = {
            ...productPayload,
            active: row.active,
            updated_at: new Date().toISOString(),
          }

          if (!categoryName) {
            delete payload.category_id
            delete payload.category
          }

          const { data, error } = await supabase
            .from("products")
            .update(payload)
            .eq("id", existingProduct.id)
            .eq("organization_id", profile.organization_id)
            .select("*")
            .single()

          if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
          raise(error)

          product = data as Product
          indexProduct(product)
          updated += 1
        } else if (!variantName) {
          skipped += 1
        }
      } else {
        const { data, error } = await supabase
          .from("products")
          .insert({
            ...productPayload,
            active: row.active,
            organization_id: profile.organization_id,
          })
          .select("*")
          .single()

        if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
        raise(error)

        product = data as Product
        indexProduct(product)
        created += 1
      }

      if (!variantName) continue

      const existingVariant = findVariant(product.id, row)
      const variantPayload = normalizeVariantInput({
        product_id: product.id,
        name: variantName,
        barcode: row.variant_barcode,
        sku: row.variant_sku,
        price: row.variant_price ?? product.price,
        cost_price: row.variant_cost_price,
        stock_quantity: row.variant_stock_quantity ?? 0,
        sort_order: row.variant_sort_order,
      })

      if (existingVariant) {
        if (!options.update_existing) {
          skipped += 1
          continue
        }

        const { data, error } = await supabase
          .from("product_variants")
          .update({
            ...variantPayload,
            active: row.variant_active,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingVariant.id)
          .eq("organization_id", profile.organization_id)
          .select("*")
          .single()

        if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
        raise(error)

        indexVariant(data as ProductVariant)
        updated += 1
      } else {
        const { data, error } = await supabase
          .from("product_variants")
          .insert({
            ...variantPayload,
            active: row.variant_active,
            organization_id: profile.organization_id,
          })
          .select("*")
          .single()

        if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
        raise(error)

        indexVariant(data as ProductVariant)
        created += 1
      }
    } catch (error) {
      skipped += 1
      errors.push(
        `Linha ${lineNumber}: ${
          error instanceof Error ? error.message : "registro invalido"
        }`
      )
    }
  }

  if (created > 0 || updated > 0) {
    await createAuditLog(profile, {
      action: "product_catalog_imported",
      entity_type: "products",
      old_value: null,
      new_value: { created, updated, skipped },
    })
  }

  return { created, updated, skipped, errors }
}

export async function listProducts(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("products")
    .select("*")
    .order("active", { ascending: false })
    .order("name")
  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)
  const { data, error } = await query
  if (isMissingPosFeature(error)) return []
  raise(error)
  return (data ?? []) as Product[]
}

export async function listProductCategories(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("product_categories")
    .select("*")
    .order("active", { ascending: false })
    .order("name")

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.or(`branch_id.is.null,branch_id.eq.${branchId}`)

  const { data, error } = await query
  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)

  return (data ?? []) as ProductCategory[]
}

export async function createProductCategory(
  profile: UserProfile,
  input: ProductCategoryInput
) {
  const payload = normalizeCategoryInput(input)
  if (payload.branch_id) await validateBranchAndSector(profile, payload.branch_id)

  const { data, error } = await supabase
    .from("product_categories")
    .insert({
      ...payload,
      organization_id: profile.organization_id,
    })
    .select("*")
    .single()

  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)

  return data as ProductCategory
}

export async function updateProductCategory(
  profile: UserProfile,
  categoryId: string,
  input: Partial<ProductCategoryInput & { active: boolean }>
) {
  if (input.branch_id) await validateBranchAndSector(profile, input.branch_id)

  const payload = {
    ...input,
    name: input.name?.trim(),
    description: input.description === undefined ? undefined : input.description?.trim() || null,
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await supabase
    .from("product_categories")
    .update(payload)
    .eq("id", categoryId)
    .eq("organization_id", profile.organization_id)
    .select("*")
    .single()

  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)

  return data as ProductCategory
}

export async function deleteProductCategory(
  profile: UserProfile,
  categoryId: string,
  options: { deleteLinkedProducts?: boolean } = {}
): Promise<DeleteProductCategoryResult> {
  const { data: category, error: categoryError } = await supabase
    .from("product_categories")
    .select("*")
    .eq("id", categoryId)
    .eq("organization_id", profile.organization_id)
    .maybeSingle()

  if (isMissingPosFeature(categoryError)) throw new Error(posFeatureMessage())
  raise(categoryError)

  if (!category) throw new Error("Categoria nao encontrada.")

  const { data: linkedProducts, error: linkedError } = await supabase
    .from("products")
    .select("id")
    .eq("category_id", categoryId)
    .eq("organization_id", profile.organization_id)

  if (isMissingPosFeature(linkedError)) throw new Error(posFeatureMessage())
  raise(linkedError)

  const linkedProductIds = (linkedProducts ?? []).map((product) => product.id)

  if (linkedProductIds.length > 0 && options.deleteLinkedProducts) {
    const { error: productsError } = await supabase
      .from("products")
      .delete()
      .eq("organization_id", profile.organization_id)
      .in("id", linkedProductIds)

    if (isMissingPosFeature(productsError)) throw new Error(posFeatureMessage())
    raise(productsError)
  }

  const { error } = await supabase
    .from("product_categories")
    .delete()
    .eq("id", categoryId)
    .eq("organization_id", profile.organization_id)

  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: category.branch_id,
    action: options.deleteLinkedProducts
      ? "product_category_deleted_with_products"
      : "product_category_deleted",
    entity_type: "product_categories",
    entity_id: categoryId,
    old_value: category,
    new_value: {
      deleted_products: options.deleteLinkedProducts ? linkedProductIds.length : 0,
    },
  })

  return {
    deleted_products: options.deleteLinkedProducts ? linkedProductIds.length : 0,
  }
}

export async function listProductVariants(organizationId?: string | null) {
  let query = supabase
    .from("product_variants")
    .select("*, products(name, branch_id, track_inventory)")
    .order("sort_order")
    .order("name")

  if (organizationId) query = query.eq("organization_id", organizationId)

  const { data, error } = await query
  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)

  return (data ?? []) as ProductVariant[]
}

export async function createProduct(profile: UserProfile, input: ProductInput) {
  const payload = normalizeProductInput(input)
  if (payload.branch_id) await validateBranchAndSector(profile, payload.branch_id)
  await validateProductCategory(profile, payload.category_id, payload.branch_id)

  const { data, error } = await supabase
    .from("products")
    .insert({ ...payload, organization_id: profile.organization_id })
    .select("*")
    .single()
  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)
  return data as Product
}

export async function updateProduct(
  profile: UserProfile,
  productId: string,
  input: Partial<ProductInput & { active: boolean }>
) {
  const previous = await getProductForMutation(profile, productId)
  const payload = {
    ...input,
    name: input.name?.trim(),
    description: input.description === undefined ? undefined : input.description?.trim() || null,
    barcode: input.barcode === undefined ? undefined : input.barcode?.trim() || null,
    sku: input.sku === undefined ? undefined : input.sku?.trim() || null,
    category: input.category === undefined ? undefined : input.category?.trim() || null,
    brand: input.brand === undefined ? undefined : input.brand?.trim() || null,
    size_label: input.size_label === undefined ? undefined : input.size_label?.trim() || null,
    dosage: input.dosage === undefined ? undefined : input.dosage?.trim() || null,
    ...normalizeFiscalFields(input),
    updated_at: new Date().toISOString(),
  }

  // Produto com grade: o saldo é a soma das combinações e só muda pela grade (o banco recusa).
  if ((previous.grid_sizes?.length ?? 0) + (previous.grid_colors?.length ?? 0) > 0) {
    delete (payload as { stock_quantity?: number }).stock_quantity
  }

  const nextBranchId = input.branch_id === undefined ? previous.branch_id : input.branch_id
  const nextCategoryId =
    input.category_id === undefined ? previous.category_id : input.category_id
  if (nextBranchId) await validateBranchAndSector(profile, nextBranchId)
  await validateProductCategory(profile, nextCategoryId, nextBranchId)

  const { data, error } = await supabase
    .from("products")
    .update(payload)
    .eq("id", productId)
    .select("*")
    .single()
  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)
  return data as Product
}

export async function deleteProduct(profile: UserProfile, productId: string) {
  await getProductForMutation(profile, productId)
  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", productId)
    .eq("organization_id", profile.organization_id)

  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)
}

export async function createProductVariant(
  profile: UserProfile,
  input: ProductVariantInput
) {
  const product = await getProductForMutation(profile, input.product_id)
  const payload = normalizeVariantInput(input)

  const { data, error } = await supabase
    .from("product_variants")
    .insert({
      ...payload,
      organization_id: product.organization_id,
    })
    .select("*")
    .single()

  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)

  return data as ProductVariant
}

export async function updateProductVariant(
  profile: UserProfile,
  variantId: string,
  input: Partial<ProductVariantInput & { active: boolean }>
) {
  const { data: previous, error: previousError } = await supabase
    .from("product_variants")
    .select("*")
    .eq("id", variantId)
    .maybeSingle()

  if (isMissingPosFeature(previousError)) throw new Error(posFeatureMessage())
  raise(previousError)

  if (!previous || previous.organization_id !== profile.organization_id) {
    throw new Error("Variacao nao encontrada.")
  }

  const nextProductId =
    input.product_id === undefined ? previous.product_id : input.product_id
  if (nextProductId !== previous.product_id) {
    await getProductForMutation(profile, nextProductId)
  }

  const payload = {
    ...input,
    name: input.name?.trim(),
    barcode: input.barcode === undefined ? undefined : input.barcode?.trim() || null,
    sku: input.sku === undefined ? undefined : input.sku?.trim() || null,
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await supabase
    .from("product_variants")
    .update(payload)
    .eq("id", variantId)
    .eq("organization_id", profile.organization_id)
    .select("*")
    .single()

  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)

  return data as ProductVariant
}

export async function deleteProductVariant(profile: UserProfile, variantId: string) {
  const { error } = await supabase
    .from("product_variants")
    .delete()
    .eq("id", variantId)
    .eq("organization_id", profile.organization_id)

  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)
}

const productionOrderSelect =
  "*, branches(name), customers(customer_code, name, phone), user_profiles!created_by(name), production_order_items(*)"

function productionOrderCode() {
  const now = new Date()
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("")
  const time = [
    String(now.getHours()).padStart(2, "0"),
    String(now.getMinutes()).padStart(2, "0"),
    String(now.getSeconds()).padStart(2, "0"),
  ].join("")
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase()
  return `PRD-${stamp}-${time}-${suffix}`
}

function normalizeProductionOrderInput(input: ProductionOrderInput) {
  const customerName = input.customer_name.trim()
  if (!input.branch_id) throw new Error("Selecione a filial do pedido.")
  if (!customerName) throw new Error("Informe o nome do cliente.")

  const items = input.items
    .map((item) => ({
      product_id: item.product_id || null,
      variant_id: item.variant_id || null,
      product_name: item.product_name.trim(),
      quantity: Math.max(1, Number(item.quantity) || 1),
      notes: item.notes?.trim() || null,
    }))
    .filter((item) => item.product_name)

  if (items.length === 0) throw new Error("Adicione pelo menos um item para producao.")

  return {
    branch_id: input.branch_id,
    customer_id: input.customer_id || null,
    customer_name: customerName,
    customer_phone: input.customer_phone?.trim() || null,
    priority: input.priority,
    promised_at: input.promised_at || null,
    notes: input.notes?.trim() || null,
    items,
  }
}

export async function listProductionOrders(
  branchId?: string | null,
  date?: string | null,
  status?: ProductionOrderStatus | "all",
  organizationId?: string | null
) {
  let query = supabase
    .from("production_orders")
    .select(productionOrderSelect)
    .order("created_at", { ascending: false })
    .limit(200)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)
  if (status && status !== "all") query = query.eq("status", status)
  if (date) {
    const startDate = new Date(`${date}T00:00:00`)
    const endDate = new Date(startDate)
    endDate.setDate(endDate.getDate() + 1)
    query = query.gte("created_at", startDate.toISOString()).lt("created_at", endDate.toISOString())
  }

  const { data, error } = await query
  if (isMissingProductionFeature(error)) throw new Error(productionFeatureMessage())
  raise(error)

  return (data ?? []) as ProductionOrder[]
}

export async function createProductionOrder(
  profile: UserProfile,
  input: ProductionOrderInput
) {
  const payload = normalizeProductionOrderInput(input)
  await validateBranchAndSector(profile, payload.branch_id)

  if (payload.customer_id) {
    await validateDeliveryCustomer(profile, payload.customer_id, payload.branch_id)
  }

  const { data: order, error } = await supabase
    .from("production_orders")
    .insert({
      organization_id: profile.organization_id,
      branch_id: payload.branch_id,
      order_code: productionOrderCode(),
      customer_id: payload.customer_id,
      customer_name: payload.customer_name,
      customer_phone: payload.customer_phone,
      priority: payload.priority,
      promised_at: payload.promised_at,
      notes: payload.notes,
      created_by: profile.id,
    })
    .select("*")
    .single()

  if (isMissingProductionFeature(error)) throw new Error(productionFeatureMessage())
  raise(error)

  const itemsPayload = payload.items.map((item, index) => ({
    ...item,
    production_order_id: order.id,
    organization_id: profile.organization_id,
    sort_order: index + 1,
  }))

  const { error: itemsError } = await supabase
    .from("production_order_items")
    .insert(itemsPayload)

  if (isMissingProductionFeature(itemsError)) throw new Error(productionFeatureMessage())
  raise(itemsError)

  await createAuditLog(profile, {
    branch_id: payload.branch_id,
    action: "production_order_created",
    entity_type: "production_orders",
    entity_id: order.id,
    old_value: null,
    new_value: { ...order, items: itemsPayload },
  })

  const { data: fullOrder, error: fetchError } = await supabase
    .from("production_orders")
    .select(productionOrderSelect)
    .eq("id", order.id)
    .single()

  if (isMissingProductionFeature(fetchError)) throw new Error(productionFeatureMessage())
  raise(fetchError)

  return fullOrder as ProductionOrder
}

export async function updateProductionOrderStatus(
  profile: UserProfile,
  orderId: string,
  status: ProductionOrderStatus
) {
  const { data: previous, error: previousError } = await supabase
    .from("production_orders")
    .select("*")
    .eq("id", orderId)
    .eq("organization_id", profile.organization_id)
    .maybeSingle()

  if (isMissingProductionFeature(previousError)) throw new Error(productionFeatureMessage())
  raise(previousError)
  if (!previous) throw new Error("Pedido de producao nao encontrado.")

  const { data, error } = await supabase
    .from("production_orders")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", orderId)
    .eq("organization_id", profile.organization_id)
    .select(productionOrderSelect)
    .single()

  if (isMissingProductionFeature(error)) throw new Error(productionFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: previous.branch_id,
    action: "production_order_updated",
    entity_type: "production_orders",
    entity_id: orderId,
    old_value: previous,
    new_value: data,
  })

  return data as ProductionOrder
}

export async function deleteProductionOrder(profile: UserProfile, orderId: string) {
  const { data: previous, error: previousError } = await supabase
    .from("production_orders")
    .select(productionOrderSelect)
    .eq("id", orderId)
    .eq("organization_id", profile.organization_id)
    .maybeSingle()

  if (isMissingProductionFeature(previousError)) throw new Error(productionFeatureMessage())
  raise(previousError)
  if (!previous) throw new Error("Pedido de producao nao encontrado.")

  const { error } = await supabase
    .from("production_orders")
    .delete()
    .eq("id", orderId)
    .eq("organization_id", profile.organization_id)

  if (isMissingProductionFeature(error)) throw new Error(productionFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: previous.branch_id,
    action: "production_order_deleted",
    entity_type: "production_orders",
    entity_id: orderId,
    old_value: previous,
    new_value: null,
  })
}

export async function setEmployeePosPassword(
  _profile: UserProfile,
  employeeId: string,
  password: string
) {
  const { error } = await supabase.rpc("pos_set_operator_password", {
    p_employee_id: employeeId,
    p_password: password,
    p_active: true,
  })
  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)
}

export async function verifyPosOperator(input: {
  session_id: string
  employee_id: string
  password: string
}) {
  const { data, error } = await supabase.rpc("pos_verify_operator", {
    p_session_id: input.session_id,
    p_employee_id: input.employee_id,
    p_password: input.password,
  })
  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)
  const operator = Array.isArray(data) ? data[0] ?? null : data
  // Senha errada volta sem linhas (o banco conta as tentativas e bloqueia na 5ª).
  if (!operator) throw new Error("Senha do PDV inválida.")
  return operator
}

export async function getCurrentCashSession(
  branchId: string,
  status: CashSessionStatus = "open"
) {
  const { data, error } = await supabase
    .from("cash_sessions")
    .select("*, operational_posts(name, type), user_profiles!user_profile_id(name), employees(name)")
    .eq("branch_id", branchId)
    .eq("status", status)
    .order("opened_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (isMissingPosFeature(error)) return null
  raise(error)
  return data as CashSession | null
}

export async function listCashSessions(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("cash_sessions")
    .select("*, operational_posts(name, type), user_profiles!user_profile_id(name), employees(name)")
    .order("opened_at", { ascending: false })
    .limit(50)
  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)
  const { data, error } = await query
  if (isMissingPosFeature(error)) return []
  raise(error)
  return (data ?? []) as CashSession[]
}

export async function openCashSession(input: {
  branch_id: string
  post_id: string | null
  employee_id: string | null
  initial_amount: number
  notes: string | null
}) {
  const { data, error } = await supabase.rpc("pos_open_cash_session", {
    p_branch_id:      input.branch_id,
    p_post_id:        input.post_id,
    p_employee_id:    input.employee_id,
    p_initial_amount: input.initial_amount,
    p_notes:          input.notes,
  })
  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)
  return data as string
}

export async function closeCashSession(input: {
  session_id: string
  final_amount: number
  notes: string | null
}) {
  const { error } = await supabase.rpc("pos_close_cash_session", {
    p_session_id:   input.session_id,
    p_final_amount: input.final_amount,
    p_notes:        input.notes,
  })
  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)
}

export interface CompleteSaleInput {
  branch_id: string
  session_id: string
  post_id: string | null
  operator_employee_id: string
  operator_password: string
  customer_id: string | null
  customer_name: string | null
  sale_mode: BusinessSegment
  manager_authorization: string | null
  /** Pedido de venda faturado por esta venda (Atacado/Varejo): o banco marca o pedido na mesma transação. */
  sales_order?: string | null
  discount_amount: number
  notes: string | null
  items: Array<{
    product_id: string | null
    variant_id: string | null
    product_name: string
    quantity: number
    unit_price: number
    discount_amount: number
    total_amount: number
  }>
  payments: Array<{
    method: PaymentMethod
    amount: number
    change_amount: number
  }>
}

// Venda em andamento cancelada no PDV (nunca foi gravada): fica o rastro de quem cancelou e por quê.
export async function logPosSaleCancellation(
  profile: UserProfile,
  input: {
    branch_id: string
    session_id: string | null
    operator_employee_id: string | null
    reason: string
    total: number
    items: { name: string; quantity: number; total: number }[]
  }
) {
  await createAuditLog(profile, {
    branch_id: input.branch_id,
    action: "pos_sale_cancelled",
    entity_type: "cash_sessions",
    entity_id: input.session_id,
    new_value: {
      reason: input.reason,
      amount: input.total,
      operator_employee_id: input.operator_employee_id,
      items: input.items.map((item) => `${item.quantity}× ${item.name} (${item.total.toFixed(2)})`),
    },
  })
}

export async function completeSale(input: CompleteSaleInput) {
  const { data, error } = await supabase.rpc("pos_complete_sale", {
    p_branch_id:       input.branch_id,
    p_session_id:      input.session_id,
    p_post_id:         input.post_id,
    p_operator_employee_id: input.operator_employee_id,
    p_operator_password: input.operator_password,
    p_customer_id:     input.customer_id,
    p_items:           input.items,
    p_payments:        input.payments,
    p_customer_name:   input.customer_name,
    p_sale_mode:       input.sale_mode,
    p_manager_authorization: input.manager_authorization,
    p_discount_amount: input.discount_amount,
    p_notes:           input.notes,
    p_sales_order:     input.sales_order ?? null,
  })
  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)
  return data as string
}

// ── Autorização do gerente no PDV (Atacado/Varejo) ─────────────────────────────
// O gerente marcado em Colaboradores digita a senha do PDV dele; o banco devolve uma liberação de uso único
// (10 min, só para aquele caixa) que vai em manager_authorization da venda.

export type PosAuthorizer = { employee_id: string; employee_name: string; branch_id: string | null }

export async function listPosAuthorizers(branchId: string | null) {
  const { data, error } = await supabase.rpc("pos_list_authorizers", { p_branch: branchId })
  raise(error)
  return (data ?? []) as PosAuthorizer[]
}

export async function setPosAuthorizer(employeeId: string, canAuthorize: boolean) {
  const { error } = await supabase.rpc("pos_set_authorizer", { p_employee: employeeId, p_can: canAuthorize })
  raise(error)
}

export async function authorizeAtPos(input: { session_id: string; employee_id: string; password: string; reason?: string | null }) {
  const { data, error } = await supabase.rpc("pos_authorize", {
    p_session: input.session_id,
    p_employee: input.employee_id,
    p_password: input.password,
    p_reason: input.reason ?? null,
  })
  raise(error)
  const result = (data ?? {}) as { token?: string; name?: string; error?: string }
  if (result.error || !result.token) throw new Error(result.error ?? "Não foi possível autorizar.")
  return { token: result.token, name: result.name ?? "" }
}

/** A venda foi recusada pelo banco por falta da autorização do gerente. */
export function needsManagerAuthorization(message: string | null | undefined) {
  return Boolean(message && /autoriza[çc][ãa]o do gerente/i.test(message))
}

export async function createPosCashMovement(input: {
  session_id: string
  movement_type: PosCashMovementType
  amount: number
  notes: string | null
}) {
  const { data, error } = await supabase.rpc("pos_create_cash_movement", {
    p_session_id:    input.session_id,
    p_movement_type: input.movement_type,
    p_amount:        input.amount,
    p_notes:         input.notes,
  })
  if (isMissingPosFeature(error)) throw new Error(posFeatureMessage())
  raise(error)
  return data as string
}

export async function listPosCashMovements(sessionId: string) {
  const { data, error } = await supabase
    .from("pos_cash_movements")
    .select("*, user_profiles!created_by(name)")
    .eq("cash_session_id", sessionId)
    .order("occurred_at", { ascending: false })
  if (isMissingPosFeature(error)) return []
  raise(error)
  return (data ?? []) as PosCashMovement[]
}

export async function listSales(
  branchId?: string | null,
  date?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("sales")
    .select("*, operational_posts(name, type), user_profiles!user_profile_id(name), customers(customer_code, name, phone)")
    .order("sold_at", { ascending: false })
    .limit(200)
  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)
  if (date) query = query.gte("sold_at", `${date}T00:00:00`).lte("sold_at", `${date}T23:59:59`)
  const { data, error } = await query
  if (isMissingPosFeature(error)) return []
  raise(error)
  return (data ?? []) as Sale[]
}

/** Totais das vendas entre dois instantes (ISO), para o resumo do dia no horário local. */
export async function listSaleTotalsBetween(branchId: string | null, fromIso: string, toIso: string, organizationId: string) {
  let query = supabase
    .from("sales")
    .select("total_amount, status, sold_at")
    .eq("organization_id", organizationId)
    .gte("sold_at", fromIso)
    .lt("sold_at", toIso)
    .limit(5000)
  if (branchId) query = query.eq("branch_id", branchId)
  const { data, error } = await query
  if (isMissingPosFeature(error)) return []
  raise(error)
  return (data ?? []) as Array<Pick<Sale, "total_amount" | "status" | "sold_at">>
}

export async function listSaleItems(saleId: string) {
  const { data, error } = await supabase
    .from("sale_items")
    .select("*")
    .eq("sale_id", saleId)
    .order("created_at")
  if (isMissingPosFeature(error)) return []
  raise(error)
  return (data ?? []) as SaleItem[]
}

export async function listSalePayments(saleId: string) {
  const { data, error } = await supabase
    .from("sale_payments")
    .select("*")
    .eq("sale_id", saleId)
    .order("created_at")
  if (isMissingPosFeature(error)) return []
  raise(error)
  return (data ?? []) as SalePayment[]
}

export async function listFiscalDocuments(
  branchId?: string | null,
  date?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("fiscal_documents")
    .select("*, branches(name), sales(id, customer_name, total_amount, sold_at), user_profiles!created_by(name)")
    .order("issued_at", { ascending: false })
    .limit(200)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)
  if (date) query = query.gte("issued_at", `${date}T00:00:00`).lte("issued_at", `${date}T23:59:59`)

  const { data, error } = await query
  if (isMissingFiscalFeature(error)) throw new Error(fiscalFeatureMessage())
  raise(error)
  return (data ?? []) as FiscalDocument[]
}

export async function createFiscalDocumentFromSale(input: {
  sale_id: string
  doc_type: FiscalDocumentType
  series: string
  notes: string | null
}) {
  const { data, error } = await supabase.rpc("fiscal_create_document_from_sale", {
    p_sale_id: input.sale_id,
    p_doc_type: input.doc_type,
    p_series: input.series || "1",
    p_notes: input.notes,
  })
  if (isMissingFiscalFeature(error)) throw new Error(fiscalFeatureMessage())
  raise(error)

  if (typeof data === "string") {
    const { data: document, error: fetchError } = await supabase
      .from("fiscal_documents")
      .select("*, branches(name), sales(id, customer_name, total_amount, sold_at), user_profiles!created_by(name)")
      .eq("id", data)
      .maybeSingle()

    if (isMissingFiscalFeature(fetchError)) throw new Error(fiscalFeatureMessage())
    raise(fetchError)
    if (!document) throw new Error("Documento fiscal nao encontrado apos geracao.")
    return document as FiscalDocument
  }

  return data as FiscalDocument
}

export async function cancelFiscalDocument(
  profile: UserProfile,
  documentId: string,
  reason: string | null
) {
  const { data: previous, error: previousError } = await supabase
    .from("fiscal_documents")
    .select("*")
    .eq("id", documentId)
    .eq("organization_id", profile.organization_id)
    .maybeSingle()

  if (isMissingFiscalFeature(previousError)) throw new Error(fiscalFeatureMessage())
  raise(previousError)

  if (!previous) throw new Error("Documento fiscal nao encontrado.")
  if (previous.status === "cancelled") throw new Error("Documento fiscal ja cancelado.")

  const notes = [previous.notes, reason ? `Cancelado localmente: ${reason}` : "Cancelado localmente"]
    .filter(Boolean)
    .join("\n")

  const { data, error } = await supabase
    .from("fiscal_documents")
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      notes,
    })
    .eq("id", documentId)
    .eq("organization_id", profile.organization_id)
    .select("*")
    .single()

  if (isMissingFiscalFeature(error)) throw new Error(fiscalFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: data.branch_id,
    action: "fiscal_document_cancelled",
    entity_type: "fiscal_documents",
    entity_id: data.id,
    old_value: previous,
    new_value: data,
  })

  return data as FiscalDocument
}

export async function listDeliveryOrders(
  branchId?: string | null,
  organizationId?: string | null
) {
  let query = supabase
    .from("delivery_orders")
    .select("*, branches(name), customers(name, phone), employees!assigned_employee_id(name), user_profiles!created_by(name)")
    .order("created_at", { ascending: false })
    .limit(300)

  if (organizationId) query = query.eq("organization_id", organizationId)
  if (branchId) query = query.eq("branch_id", branchId)

  const { data, error } = await query
  if (isMissingDeliveryFeature(error)) throw new Error(deliveryFeatureMessage())
  if (isMissingCustomerFeature(error)) throw new Error(customerFeatureMessage())
  raise(error)

  return (data ?? []) as DeliveryOrder[]
}

async function validateDeliveryReferences(
  profile: UserProfile,
  input: Pick<DeliveryOrderInput, "branch_id" | "sale_id" | "customer_id" | "assigned_employee_id">
) {
  await validateBranchAndSector(profile, input.branch_id)
  await validateDeliveryCustomer(profile, input.customer_id, input.branch_id)

  if (input.sale_id) {
    const { data: sale, error: saleError } = await supabase
      .from("sales")
      .select("id, organization_id, branch_id")
      .eq("id", input.sale_id)
      .maybeSingle()

    if (isMissingPosFeature(saleError)) throw new Error(posFeatureMessage())
    raise(saleError)

    if (
      !sale ||
      sale.organization_id !== profile.organization_id ||
      sale.branch_id !== input.branch_id
    ) {
      throw new Error("A venda selecionada nao pertence a filial da entrega.")
    }
  }

  if (input.assigned_employee_id) {
    const { data: employee, error: employeeError } = await supabase
      .from("employees")
      .select("id, organization_id, branch_id, active")
      .eq("id", input.assigned_employee_id)
      .maybeSingle()

    raise(employeeError)

    if (
      !employee ||
      employee.organization_id !== profile.organization_id ||
      employee.branch_id !== input.branch_id ||
      !employee.active
    ) {
      throw new Error("Entregador invalido para esta filial.")
    }
  }
}

export async function createDeliveryOrder(
  profile: UserProfile,
  input: DeliveryOrderInput
) {
  const payload = normalizeDeliveryPayload(input)
  await validateDeliveryReferences(profile, payload)

  const { data, error } = await supabase
    .from("delivery_orders")
    .insert({
      ...payload,
      organization_id: profile.organization_id,
      created_by: profile.id,
      ...deliveryStatusTimestampPatch(payload.status),
    })
    .select("*, branches(name), customers(name, phone), employees!assigned_employee_id(name), user_profiles!created_by(name)")
    .single()

  if (isMissingDeliveryFeature(error)) throw new Error(deliveryFeatureMessage())
  if (isMissingCustomerFeature(error)) throw new Error(customerFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: payload.branch_id,
    action: payload.source === "pos" ? "delivery_created_from_pos" : "delivery_created",
    entity_type: "delivery_orders",
    entity_id: data.id,
    old_value: null,
    new_value: data,
  })

  return data as DeliveryOrder
}

export async function updateDeliveryOrder(
  profile: UserProfile,
  deliveryId: string,
  values: Partial<DeliveryOrderInput>
) {
  const { data: previous, error: previousError } = await supabase
    .from("delivery_orders")
    .select("*")
    .eq("id", deliveryId)
    .eq("organization_id", profile.organization_id)
    .maybeSingle()

  if (isMissingDeliveryFeature(previousError)) throw new Error(deliveryFeatureMessage())
  if (isMissingCustomerFeature(previousError)) throw new Error(customerFeatureMessage())
  raise(previousError)

  if (!previous) throw new Error("Entrega nao encontrada.")

  const merged = normalizeDeliveryPayload({
    branch_id: values.branch_id ?? previous.branch_id,
    sale_id: values.sale_id === undefined ? previous.sale_id : values.sale_id,
    customer_id:
      values.customer_id === undefined ? previous.customer_id : values.customer_id,
    assigned_employee_id:
      values.assigned_employee_id === undefined
        ? previous.assigned_employee_id
        : values.assigned_employee_id,
    source: values.source ?? previous.source,
    status: values.status ?? previous.status,
    priority: values.priority ?? previous.priority,
    customer_name: values.customer_name ?? previous.customer_name,
    customer_phone:
      values.customer_phone === undefined ? previous.customer_phone : values.customer_phone,
    postal_code:
      values.postal_code === undefined ? previous.postal_code : values.postal_code,
    address_line: values.address_line ?? previous.address_line,
    address_number:
      values.address_number === undefined
        ? previous.address_number
        : values.address_number,
    complement:
      values.complement === undefined ? previous.complement : values.complement,
    neighborhood:
      values.neighborhood === undefined ? previous.neighborhood : values.neighborhood,
    city: values.city === undefined ? previous.city : values.city,
    state: values.state === undefined ? previous.state : values.state,
    reference:
      values.reference === undefined ? previous.reference : values.reference,
    courier_name:
      values.courier_name === undefined ? previous.courier_name : values.courier_name,
    delivery_fee: values.delivery_fee ?? previous.delivery_fee,
    order_amount: values.order_amount ?? previous.order_amount,
    payment_status: values.payment_status ?? previous.payment_status,
    scheduled_for:
      values.scheduled_for === undefined ? previous.scheduled_for : values.scheduled_for,
    estimated_delivery_at:
      values.estimated_delivery_at === undefined
        ? previous.estimated_delivery_at
        : values.estimated_delivery_at,
    notes: values.notes === undefined ? previous.notes : values.notes,
    items: values.items ?? previous.items ?? [],
  })

  await validateDeliveryReferences(profile, merged)

  const { data, error } = await supabase
    .from("delivery_orders")
    .update({
      ...merged,
      ...deliveryStatusTimestampPatch(merged.status, previous as DeliveryOrder),
    })
    .eq("id", deliveryId)
    .eq("organization_id", profile.organization_id)
    .select("*, branches(name), customers(name, phone), employees!assigned_employee_id(name), user_profiles!created_by(name)")
    .single()

  if (isMissingDeliveryFeature(error)) throw new Error(deliveryFeatureMessage())
  if (isMissingCustomerFeature(error)) throw new Error(customerFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: data.branch_id,
    action: "delivery_updated",
    entity_type: "delivery_orders",
    entity_id: data.id,
    old_value: previous,
    new_value: data,
  })

  return data as DeliveryOrder
}

export async function deleteDeliveryOrder(profile: UserProfile, deliveryId: string) {
  const { data: previous, error: previousError } = await supabase
    .from("delivery_orders")
    .select("*")
    .eq("id", deliveryId)
    .eq("organization_id", profile.organization_id)
    .maybeSingle()

  if (isMissingDeliveryFeature(previousError)) throw new Error(deliveryFeatureMessage())
  raise(previousError)

  if (!previous) throw new Error("Entrega nao encontrada.")

  const { error } = await supabase
    .from("delivery_orders")
    .delete()
    .eq("id", deliveryId)
    .eq("organization_id", profile.organization_id)

  if (isMissingDeliveryFeature(error)) throw new Error(deliveryFeatureMessage())
  raise(error)

  await createAuditLog(profile, {
    branch_id: previous.branch_id,
    action: "delivery_deleted",
    entity_type: "delivery_orders",
    entity_id: previous.id,
    old_value: previous,
    new_value: null,
  })
}

export async function copySchedulesFromDate(
  profile: UserProfile,
  sourceDate: string,
  targetDate: string,
  branchId?: string | null
) {
  let sourceQuery = supabase
    .from("schedules")
    .select("*")
    .eq("work_date", sourceDate)
    .eq("organization_id", profile.organization_id)

  if (branchId) sourceQuery = sourceQuery.eq("branch_id", branchId)

  const { data: sourceSchedules, error: sourceError } = await sourceQuery

  raise(sourceError)
  if (!sourceSchedules?.length) return []

  const { data: existingSchedules, error: existingError } = await supabase
    .from("schedules")
    .select("employee_id, work_date")
    .eq("work_date", targetDate)
    .eq("organization_id", profile.organization_id)

  raise(existingError)

  const existingKeys = new Set(
    (existingSchedules ?? []).map(
      (schedule) => `${schedule.employee_id}:${schedule.work_date}`
    )
  )

  const newSchedules = sourceSchedules
    .filter((schedule) => !existingKeys.has(`${schedule.employee_id}:${targetDate}`))
    .map((schedule) => ({
      organization_id: schedule.organization_id,
      branch_id: schedule.branch_id,
      employee_id: schedule.employee_id,
      work_date: targetDate,
      start_time: scheduleClearsTimes(schedule.status as ScheduleStatus) ? null : schedule.start_time,
      break_start: scheduleClearsTimes(schedule.status as ScheduleStatus) ? null : schedule.break_start,
      break_end: scheduleClearsTimes(schedule.status as ScheduleStatus) ? null : schedule.break_end,
      end_time: scheduleClearsTimes(schedule.status as ScheduleStatus) ? null : schedule.end_time,
      status: schedule.status as ScheduleStatus,
      notes: schedule.notes,
    }))

  if (newSchedules.length === 0) return []

  const { data, error } = await supabase
    .from("schedules")
    .insert(newSchedules)
    .select("*, branches(name), employees(*, sectors(name))")

  raise(error)

  await createAuditLog(profile, {
    branch_id: branchId ?? null,
    action: "schedules_copied",
    entity_type: "schedules",
    old_value: { sourceDate, targetDate },
    new_value: {
      created: data?.length ?? 0,
      skipped: sourceSchedules.length - newSchedules.length,
    },
  })

  return (data ?? []) as ScheduleWithRelations[]
}

export async function importSchedules(
  profile: UserProfile,
  rows: ScheduleImportInput[]
): Promise<BulkImportResult> {
  const errors: string[] = []
  const normalizedRows: ScheduleImportInput[] = []
  const seen = new Set<string>()

  for (const [index, row] of rows.entries()) {
    try {
      await validateScheduleEmployee(profile, row.branch_id, row.employee_id)
      const normalized = normalizeScheduleInput({
        ...row,
        notes: row.notes?.trim() || null,
      }) as ScheduleImportInput
      const key = `${normalized.employee_id}:${normalized.work_date}`

      if (seen.has(key)) {
        errors.push(`Linha ${index + 2}: escala duplicada no arquivo.`)
        continue
      }

      seen.add(key)
      normalizedRows.push(normalized)
    } catch (error) {
      errors.push(
        `Linha ${index + 2}: ${
          error instanceof Error ? error.message : "registro invalido"
        }`
      )
    }
  }

  if (normalizedRows.length === 0) {
    return { created: 0, skipped: rows.length, errors }
  }

  const dates = Array.from(new Set(normalizedRows.map((row) => row.work_date)))
  const employeeIds = Array.from(new Set(normalizedRows.map((row) => row.employee_id)))

  const { data: existing, error: existingError } = await supabase
    .from("schedules")
    .select("employee_id, work_date")
    .eq("organization_id", profile.organization_id)
    .in("work_date", dates)
    .in("employee_id", employeeIds)

  raise(existingError)

  const existingKeys = new Set(
    (existing ?? []).map((schedule) => `${schedule.employee_id}:${schedule.work_date}`)
  )
  const payload = normalizedRows
    .filter((row, index) => {
      const exists = existingKeys.has(`${row.employee_id}:${row.work_date}`)
      if (exists) errors.push(`Linha ${index + 2}: colaborador ja possui escala nesta data.`)
      return !exists
    })
    .map((row) => ({
      ...row,
      organization_id: profile.organization_id,
    }))

  if (payload.length === 0) {
    return { created: 0, skipped: rows.length, errors }
  }

  const { data, error } = await supabase
    .from("schedules")
    .insert(payload)
    .select("*, branches(name), employees(*, sectors(name))")

  raise(error)

  await createAuditLog(profile, {
    action: "schedules_imported",
    entity_type: "schedules",
    old_value: null,
    new_value: { created: data?.length ?? 0, skipped: rows.length - payload.length },
  })

  return {
    created: data?.length ?? 0,
    skipped: rows.length - payload.length,
    errors,
  }
}

export interface ScheduleChangesResult {
  created: number
  updated: number
  errors: string[]
}

/** Cria as escalas novas e atualiza as que já existem, de uma vez só (usado pela escala do papel). */
export async function applyScheduleChanges(
  profile: UserProfile,
  input: {
    create: ScheduleImportInput[]
    update: Array<{
      id: string
      label: string
      values: Pick<ScheduleImportInput, "start_time" | "break_start" | "break_end" | "end_time" | "status" | "notes">
    }>
  }
): Promise<ScheduleChangesResult> {
  const errors: string[] = []
  let created = 0
  let updated = 0

  if (input.create.length > 0) {
    const result = await importSchedules(profile, input.create)
    created = result.created
    errors.push(...result.errors)
  }

  for (const item of input.update) {
    try {
      await updateSchedule(profile, item.id, item.values)
      updated += 1
    } catch (error) {
      errors.push(`${item.label}: ${error instanceof Error ? error.message : "não foi possível atualizar"}`)
    }
  }

  return { created, updated, errors }
}

// ---- Troca de moedas ----

function isMissingCoinFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  return error.message.toLowerCase().includes("coin_exchange")
}

function coinFeatureMessage() {
  return "A troca de moedas ainda não está instalada no banco. Rode o supabase/coin_exchanges.sql no SQL Editor do Supabase, aguarde alguns segundos e recarregue o app."
}

export async function getCoinRates(organizationId: string): Promise<CoinRates> {
  const { data, error } = await supabase
    .from("coin_exchange_settings" as never)
    .select("rates" as never)
    .eq("organization_id" as never, organizationId)
    .maybeSingle()
  if (isMissingCoinFeature(error)) return DEFAULT_COIN_RATES
  raise(error)
  return sanitizeRates((data as unknown as { rates?: unknown } | null)?.rates)
}

export async function saveCoinRates(profile: UserProfile, rates: CoinRates) {
  const { error } = await supabase.from("coin_exchange_settings" as never).upsert(
    {
      organization_id: profile.organization_id,
      rates: sanitizeRates(rates),
      updated_by: profile.id,
      updated_at: new Date().toISOString(),
    } as never,
    { onConflict: "organization_id" }
  )
  if (isMissingCoinFeature(error)) throw new Error(coinFeatureMessage())
  raise(error)
}

export async function listCoinExchanges(organizationId: string, dateKey: string) {
  const { start, end } = dayRange(dateKey)
  const { data, error } = await supabase
    .from("coin_exchanges" as never)
    .select("*, user_profiles(name)" as never)
    .eq("organization_id" as never, organizationId)
    .gte("created_at" as never, start)
    .lt("created_at" as never, end)
    .order("created_at" as never, { ascending: false })
    .limit(300)
  if (isMissingCoinFeature(error)) throw new Error(coinFeatureMessage())
  raise(error)
  return (data ?? []) as unknown as CoinExchangeRecord[]
}

export async function createCoinExchange(
  profile: UserProfile,
  input: {
    branch_id: string | null
    customer_name?: string | null
    customer_phone?: string | null
    deposit_id?: string | null
    fiscal_name?: string | null
    notes?: string | null
    result: CoinExchangeResult
  }
) {
  const { result } = input
  const { error } = await supabase.from("coin_exchanges" as never).insert({
    organization_id: profile.organization_id,
    branch_id: input.branch_id,
    created_by: profile.id,
    customer_name: input.customer_name?.trim() || null,
    customer_phone: input.customer_phone?.trim() || null,
    deposit_id: input.deposit_id ?? null,
    fiscal_name: input.fiscal_name?.trim() || null,
    notes: input.notes?.trim() || null,
    items: result.lines
      .filter((line) => line.quantity > 0)
      .map((line) => ({
        id: line.id,
        quantity: line.quantity,
        rate: line.rate,
        face_cents: line.faceCents,
        bonus_cents: line.bonusCents,
      })),
    coin_count: result.coinCount,
    face_cents: result.faceCents,
    bonus_cents: result.bonusCents,
    total_cents: result.totalCents,
  } as never)
  if (isMissingCoinFeature(error)) throw new Error(coinFeatureMessage())
  raise(error)
}

// ---- Moedas deixadas para troca ----

export async function listCoinDeposits(organizationId: string, onlyPending: boolean) {
  let query = supabase
    .from("coin_deposits" as never)
    .select("*, branches(name), user_profiles(name)" as never)
    .eq("organization_id" as never, organizationId)
    .order("left_at" as never, { ascending: false })
    .limit(200)
  if (onlyPending) query = query.eq("status" as never, "pendente")
  const { data, error } = await query
  if (isMissingCoinFeature(error)) throw new Error(coinFeatureMessage())
  raise(error)
  return (data ?? []) as unknown as CoinDepositRecord[]
}

export async function createCoinDeposit(
  profile: UserProfile,
  input: {
    id: string
    branch_id: string | null
    customer_name: string
    customer_phone?: string | null
    left_at: string
    estimated_cents: number
    fiscal_name?: string | null
    notes?: string | null
  }
) {
  const { data, error } = await supabase
    .from("coin_deposits" as never)
    .insert({
      id: input.id,
      organization_id: profile.organization_id,
      branch_id: input.branch_id,
      created_by: profile.id,
      customer_name: input.customer_name.trim(),
      customer_phone: input.customer_phone?.trim() || null,
      left_at: input.left_at,
      estimated_cents: input.estimated_cents,
      fiscal_name: input.fiscal_name?.trim() || null,
      notes: input.notes?.trim() || null,
    } as never)
    .select("*, branches(name), user_profiles(name)" as never)
    .single()
  if (isMissingCoinFeature(error)) throw new Error(coinFeatureMessage())
  raise(error)
  return data as unknown as CoinDepositRecord
}

export async function updateCoinDepositStatus(
  profile: UserProfile,
  input: { id: string; status: Exclude<CoinDepositStatus, "pendente"> }
) {
  const { error } = await supabase
    .from("coin_deposits" as never)
    .update({
      status: input.status,
      completed_at: input.status === "concluida" ? new Date().toISOString() : null,
    } as never)
    .eq("id" as never, input.id)
    .eq("organization_id" as never, profile.organization_id)
  if (isMissingCoinFeature(error)) throw new Error(coinFeatureMessage())
  raise(error)
}

// ---- Descontos no caixa ----

function isMissingDiscountFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  // Só vale para tabela/coluna que não existe; erros de permissão (RLS) mostram a mensagem real.
  return (
    ["PGRST205", "PGRST204", "42P01", "42703"].includes(error.code ?? "") ||
    message.includes("schema cache") ||
    (message.includes("cashier_discounts") && message.includes("does not exist"))
  )
}

function discountFeatureMessage() {
  return "Os descontos no caixa ainda não estão instalados (ou atualizados) no banco. Rode o supabase/cashier_discounts.sql no SQL Editor do Supabase, aguarde alguns segundos e recarregue o app."
}

export async function listCashierDiscounts(organizationId: string, dateKey: string) {
  const { start, end } = dayRange(dateKey)
  const { data, error } = await supabase
    .from("cashier_discounts" as never)
    .select("*, user_profiles!created_by(name)" as never)
    .eq("organization_id" as never, organizationId)
    .gte("created_at" as never, start)
    .lt("created_at" as never, end)
    .order("created_at" as never, { ascending: false })
    .limit(500)
  if (isMissingDiscountFeature(error)) throw new Error(discountFeatureMessage())
  raise(error)
  return (data ?? []) as unknown as CashierDiscountRecord[]
}

export async function createCashierDiscount(
  profile: UserProfile,
  input: {
    id: string
    branch_id: string | null
    product_id?: string | null
    product_name: string
    product_code?: string | null
    quantity: number
    system_price_cents: number
    sale_price_cents: number
    discount_cents: number
    reason: DiscountReason
    reason_description?: string | null
    fiscal_name?: string | null
    pdv?: string | null
    operator_name?: string | null
  }
) {
  const { data, error } = await supabase
    .from("cashier_discounts" as never)
    .insert({
      id: input.id,
      organization_id: profile.organization_id,
      branch_id: input.branch_id,
      created_by: profile.id,
      product_id: input.product_id ?? null,
      product_name: input.product_name.trim(),
      product_code: input.product_code?.trim() || null,
      quantity: input.quantity,
      system_price_cents: input.system_price_cents,
      sale_price_cents: input.sale_price_cents,
      discount_cents: input.discount_cents,
      reason: input.reason,
      reason_description: input.reason_description?.trim() || null,
      fiscal_name: input.fiscal_name?.trim() || null,
      pdv: input.pdv?.trim() || null,
      operator_name: input.operator_name?.trim() || null,
    } as never)
    .select("*, user_profiles!created_by(name)" as never)
    .single()
  if (isMissingDiscountFeature(error)) throw new Error(discountFeatureMessage())
  raise(error)
  return data as unknown as CashierDiscountRecord
}

/** Cancela um desconto (uma única vez): o registro fica no histórico, marcado como cancelado. */
export async function cancelCashierDiscount(
  profile: UserProfile,
  input: { id: string; reason: string }
) {
  const reason = input.reason.trim()
  if (reason.length < 3) throw new Error("Informe o motivo do cancelamento.")
  const { data, error } = await supabase
    .from("cashier_discounts" as never)
    .update({
      canceled_at: new Date().toISOString(),
      canceled_by: profile.id,
      canceled_by_name: profile.name,
      cancel_reason: reason,
    } as never)
    .eq("id" as never, input.id)
    .eq("organization_id" as never, profile.organization_id)
    .is("canceled_at" as never, null)
    .select("*, user_profiles!created_by(name)" as never)
  if (isMissingDiscountFeature(error)) throw new Error(discountFeatureMessage())
  raise(error)
  if (!data || (data as unknown[]).length === 0) {
    throw new Error("Este desconto já foi cancelado ou não foi encontrado. Atualize a lista.")
  }
  return (data as unknown as CashierDiscountRecord[])[0]
}

// ---- Encomendas de clientes ----

function isMissingOrderFeature(error: { code?: string; message: string } | null) {
  if (!error) return false
  const message = error.message.toLowerCase()
  return (
    ["PGRST205", "PGRST204", "42P01", "42703"].includes(error.code ?? "") ||
    message.includes("schema cache") ||
    (message.includes("customer_orders") && message.includes("does not exist"))
  )
}

function orderFeatureMessage() {
  return "As encomendas ainda não estão instaladas no banco. Rode o supabase/customer_orders.sql no SQL Editor do Supabase, aguarde alguns segundos e recarregue o app."
}

function toOrderRecord(row: unknown): CustomerOrderRecord {
  const record = row as CustomerOrderRecord
  return { ...record, items: parseItems(record.items), paid_cents: record.paid_cents ?? 0 }
}

/** Pedidos em andamento (qualquer data) e os das últimas semanas, mais os futuros. */
export async function listCustomerOrders(organizationId: string) {
  const since = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await supabase
    .from("customer_orders" as never)
    .select("*" as never)
    .eq("organization_id" as never, organizationId)
    .or(`pickup_at.gte.${since},status.in.(pendente,pronta)`)
    .order("pickup_at" as never, { ascending: true })
    .limit(500)
  if (isMissingOrderFeature(error)) throw new Error(orderFeatureMessage())
  raise(error)
  return ((data ?? []) as unknown[]).map(toOrderRecord)
}

function orderPayload(input: CustomerOrderInput) {
  return {
    branch_id: input.branch_id,
    customer_name: input.customer_name.trim(),
    customer_phone: input.customer_phone?.trim() || null,
    ordered_at: input.ordered_at,
    pickup_at: input.pickup_at,
    items: cleanItems(input.items),
    notes: input.notes?.trim() || null,
    total_cents: input.total_cents,
    paid_cents: input.paid_cents,
    attendant_name: input.attendant_name?.trim() || null,
  }
}

export async function createCustomerOrder(profile: UserProfile, input: CustomerOrderInput & { id: string }) {
  const { data, error } = await supabase
    .from("customer_orders" as never)
    .insert({
      id: input.id,
      organization_id: profile.organization_id,
      created_by: profile.id,
      ...orderPayload(input),
    } as never)
    .select("*" as never)
    .single()
  if (isMissingOrderFeature(error)) throw new Error(orderFeatureMessage())
  raise(error)
  return toOrderRecord(data)
}

export async function updateCustomerOrder(profile: UserProfile, input: CustomerOrderInput & { id: string }) {
  const { data, error } = await supabase
    .from("customer_orders" as never)
    .update(orderPayload(input) as never)
    .eq("id" as never, input.id)
    .eq("organization_id" as never, profile.organization_id)
    .select("*" as never)
    .single()
  if (isMissingOrderFeature(error)) throw new Error(orderFeatureMessage())
  raise(error)
  return toOrderRecord(data)
}

export async function updateCustomerOrderStatus(
  profile: UserProfile,
  input: { id: string; status: CustomerOrderStatus }
) {
  const { error } = await supabase
    .from("customer_orders" as never)
    .update({ status: input.status, status_at: new Date().toISOString() } as never)
    .eq("id" as never, input.id)
    .eq("organization_id" as never, profile.organization_id)
  if (isMissingOrderFeature(error)) throw new Error(orderFeatureMessage())
  raise(error)
}

// ---- Fiscais (acesso por código e senha) ----

/** Chama a Edge Function staff-admin e devolve a mensagem de erro que ela mandou. */
async function callStaffAdmin<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T & { error?: string }>("staff-admin", { body })
  if (error) {
    let message = error.message
    const context = (error as { context?: unknown }).context
    if (context instanceof Response) {
      try {
        const payload = (await context.json()) as { error?: string }
        if (payload?.error) message = payload.error
      } catch {
        // mantém a mensagem padrão
      }
    }
    throw new Error(message)
  }
  if (!data) throw new Error("A função de fiscais não respondeu.")
  if ((data as { error?: string }).error) throw new Error((data as { error: string }).error)
  return data as T
}

/** Código da loja usado no login dos fiscais (a função cria na primeira vez). */
export async function getStaffStoreCode() {
  const { prefix } = await callStaffAdmin<{ prefix: string }>({ action: "store" })
  return prefix
}

export async function createStaffMember(input: {
  name: string
  job_title: string
  login_code: string
  password: string
  branch_id: string | null
  permissions: string[]
}) {
  const { profile } = await callStaffAdmin<{ profile: UserProfile }>({ action: "create", ...input })
  return profile
}

export async function setStaffPassword(profileId: string, password: string) {
  await callStaffAdmin({ action: "set_password", profile_id: profileId, password })
}

export async function setStaffActive(profileId: string, active: boolean) {
  await callStaffAdmin({ action: "set_active", profile_id: profileId, active })
}

export async function removeStaffMember(profileId: string) {
  await callStaffAdmin({ action: "remove", profile_id: profileId })
}

/** Nome, função, filial e telas liberadas: o gerente (admin da loja) altera direto pelo perfil. */
export async function updateStaffProfile(
  profileId: string,
  input: { name: string; job_title: string; branch_id: string | null; permissions: string[] }
) {
  const { error } = await supabase
    .from("user_profiles")
    .update({
      name: input.name.trim(),
      job_title: input.job_title.trim() || null,
      branch_id: input.branch_id,
      custom_permissions: input.permissions,
    })
    .eq("id", profileId)
  raise(error)
}
