// Planos, cobrança por PIX e administração da plataforma.
// Funções SQL em supabase/recovered_db_only_objects_2026-11.sql.

import { supabase } from "@/lib/supabase"
import type { SubscriptionPlan } from "@/types/domain"
import type { OrgPhase } from "./platformApi"

export const PAYMENT_PROOFS_BUCKET = "payment-proofs"

export type BillingPhase = "ok" | "upcoming" | "due" | "final_warning" | "blocked" | "legacy"
export type PaymentRequestStatus = "pending" | "proof_sent" | "approved" | "rejected" | "cancelled"
export type BillingSubscriptionStatus = "trial" | "active" | "past_due" | "cancelled" | "suspended"
export type ModuleLevel = "none" | "basic" | "full" | "optional"

export interface EntitlementModule {
  key: string
  level: ModuleLevel
  granted: boolean
  enabled: boolean
}

export interface Entitlements {
  plan: SubscriptionPlan | null
  status: BillingSubscriptionStatus | null
  enforced: boolean
  legacy: boolean
  legacy_until: string | null
  trial_ends_at: string | null
  due_at: string | null
  days_to_due: number | null
  trial_days_left: number | null
  trial_active?: boolean
  /** Teste nunca convertido: data em que a empresa será excluída. */
  delete_at?: string | null
  phase: BillingPhase | null
  pending_payment: PaymentRequestStatus | null
  proof_grace_until: string | null
  read_only: boolean
  limits: { branches: number | null; employees: number | null }
  usage: { branches: number; employees: number }
  modules: EntitlementModule[]
}

export interface PlanCatalogItem {
  plan: SubscriptionPlan
  label: string
  price_cents: number | null
  billing_cycle: string
  max_branches: number | null
  max_employees: number | null
  trial_days: number
}

export interface PlanModuleRow {
  plan: SubscriptionPlan
  module_key: string
  level: ModuleLevel
}

export interface PaymentRequest {
  id: string
  organization_id: string
  plan: SubscriptionPlan
  amount_cents: number
  period_days: number
  status: PaymentRequestStatus
  txid: string
  requested_by: string | null
  proof_path: string | null
  proof_sent_at: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  review_note: string | null
  created_at: string
}

export interface AdminPaymentRequest extends PaymentRequest {
  organization_name: string
  contact_name: string | null
  phone: string | null
  contact_email: string | null
}

export interface PaymentSettings {
  pix_key: string | null
  pix_name: string | null
  pix_city: string | null
  support_phone: string | null
}

export interface BillingProfile {
  organization_id: string
  contact_name: string | null
  phone: string | null
  email: string | null
  updated_at: string
}

export interface AdminOrganization {
  id: string
  name: string
  trade_name: string | null
  document: string | null
  segment: string | null
  created_at: string
  contact_name: string | null
  phone: string | null
  contact_email: string | null
  owner_name: string | null
  owner_email: string | null
  plan: SubscriptionPlan | null
  status: BillingSubscriptionStatus | null
  legacy_until: string | null
  due_at: string | null
  days_to_due: number | null
  proofs_waiting: number
  users: number
  /** Campos da suíte de administração (platform_admin_suite.sql). */
  trial_ends_at?: string | null
  branches?: number
  employees?: number
  internal?: boolean
  phase?: OrgPhase
  price_cents?: number | null
  last_seen_at?: string | null
  paid_ever?: boolean
  /** Data em que a rotina diária exclui a empresa; nula quando ela não será excluída (platform_admin_privacy_fixes.sql). */
  delete_at?: string | null
}

function raise(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

// ---------------------------------------------------------------- empresa

export async function getEntitlements() {
  const { data, error } = await supabase.rpc("org_entitlements")
  raise(error)
  return (data ?? null) as Entitlements | null
}

export async function listPlanCatalog() {
  const { data, error } = await supabase
    .from("plans")
    .select("plan, label, price_cents, billing_cycle, max_branches, max_employees, trial_days")
    .order("price_cents", { ascending: true, nullsFirst: false })
  raise(error)
  return (data ?? []) as PlanCatalogItem[]
}

export async function listPlanModules() {
  const { data, error } = await supabase.from("plan_modules").select("plan, module_key, level")
  raise(error)
  return (data ?? []) as PlanModuleRow[]
}

export async function listPaymentRequests() {
  const { data, error } = await supabase
    .from("payment_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(50)
  raise(error)
  return (data ?? []) as PaymentRequest[]
}

export async function getPaymentSettings() {
  const { data, error } = await supabase.rpc("get_payment_settings")
  raise(error)
  const row = Array.isArray(data) ? data[0] : data
  return (row ?? null) as PaymentSettings | null
}

export async function createPaymentRequest(plan: SubscriptionPlan) {
  const { data, error } = await supabase.rpc("create_payment_request", { p_plan: plan })
  raise(error)
  return data as PaymentRequest
}

const PROOF_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
}

export async function uploadPaymentProof(input: {
  organizationId: string
  requestId: string
  file: File
}) {
  const ext = PROOF_TYPES[input.file.type]
  if (!ext) throw new Error("Envie uma imagem (JPG, PNG, WEBP) ou um PDF.")
  if (input.file.size > 5 * 1024 * 1024) throw new Error("O arquivo passa de 5 MB.")

  const path = `${input.organizationId}/${input.requestId}-${Date.now()}.${ext}`
  const { error: uploadError } = await supabase.storage
    .from(PAYMENT_PROOFS_BUCKET)
    .upload(path, input.file, { contentType: input.file.type, upsert: false })
  raise(uploadError)

  const { data, error } = await supabase.rpc("attach_payment_proof", {
    p_id: input.requestId,
    p_path: path,
  })
  raise(error)
  return data as PaymentRequest
}

export async function getBillingProfile(organizationId: string) {
  const { data, error } = await supabase
    .from("org_billing_profile")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle()
  raise(error)
  return (data ?? null) as BillingProfile | null
}

export async function saveBillingProfile(input: {
  contact_name: string
  phone: string
  email: string
}) {
  const { error } = await supabase.rpc("save_billing_profile", {
    p_contact_name: input.contact_name,
    p_phone: input.phone,
    p_email: input.email,
  })
  raise(error)
}

export async function getProofSignedUrl(path: string) {
  const { data, error } = await supabase.storage
    .from(PAYMENT_PROOFS_BUCKET)
    .createSignedUrl(path, 300)
  raise(error)
  if (!data?.signedUrl) throw new Error("Não foi possível abrir o comprovante.")
  return data.signedUrl
}

// ---------------------------------------------------------------- plataforma

export async function isPlatformAdmin() {
  const { data, error } = await supabase.rpc("is_platform_admin")
  if (error) return false
  return Boolean(data)
}

export async function adminListOrganizations() {
  const { data, error } = await supabase.rpc("admin_list_organizations")
  raise(error)
  return (data ?? []) as AdminOrganization[]
}

export async function adminListPaymentRequests(status?: PaymentRequestStatus | null) {
  const { data, error } = await supabase.rpc("admin_list_payment_requests", {
    p_status: status ?? null,
  })
  raise(error)
  return (data ?? []) as AdminPaymentRequest[]
}

export async function adminApprovePayment(id: string, note?: string) {
  const { error } = await supabase.rpc("admin_approve_payment", { p_id: id, p_note: note || null })
  raise(error)
}

export async function adminRejectPayment(id: string, note?: string) {
  const { error } = await supabase.rpc("admin_reject_payment", { p_id: id, p_note: note || null })
  raise(error)
}

export async function adminSetPlanPrice(plan: SubscriptionPlan, priceCents: number) {
  const { error } = await supabase.rpc("admin_set_plan_price", {
    p_plan: plan,
    p_price_cents: priceCents,
  })
  raise(error)
}

export async function adminUpdatePaymentSettings(input: PaymentSettings) {
  const { error } = await supabase.rpc("admin_update_payment_settings", {
    p_pix_key: input.pix_key ?? "",
    p_pix_name: input.pix_name ?? "",
    p_pix_city: input.pix_city ?? "",
    p_support_phone: input.support_phone ?? "",
  })
  raise(error)
}

// Requer supabase/admin_tools_hardening.sql aplicado.
export async function adminExtendTrial(orgId: string, days: number, note?: string) {
  const { error } = await supabase.rpc("admin_extend_trial", { p_org: orgId, p_days: days, p_note: note || null })
  raise(error)
}

export async function adminListModuleGrants(orgId: string) {
  const { data, error } = await supabase.rpc("admin_list_module_grants", { p_org: orgId })
  raise(error)
  return (data ?? []) as Array<{ module_key: string; granted: boolean }>
}

export async function adminSetModuleGrant(orgId: string, moduleKey: string, granted: boolean, note?: string) {
  const { error } = await supabase.rpc("admin_set_module_grant", {
    p_org: orgId,
    p_module_key: moduleKey,
    p_granted: granted,
    p_note: note || null,
  })
  raise(error)
}

export interface DeletedOrganization {
  id: string
  organization_id: string
  name: string | null
  document: string | null
  owner_email: string | null
  plan: string | null
  trial_ended_at: string | null
  reason: string
  deleted_at: string
}

export async function adminListDeletedOrganizations() {
  const { data, error } = await supabase.rpc("admin_list_deleted_organizations")
  raise(error)
  return (data ?? []) as DeletedOrganization[]
}
