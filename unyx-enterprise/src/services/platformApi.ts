// Administração da plataforma (equipe Ostrian): visão geral, tempo real, financeiro, relatórios,
// auditoria e comunicados. Funções SQL em supabase/platform_admin_suite.sql (só is_platform_admin).

import { supabase } from "@/lib/supabase"

function raise(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

async function rpc<T>(name: string, args?: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(name, args ?? {})
  raise(error)
  return data as T
}

export type OrgPhase =
  | "internal"
  | "no_subscription"
  | "legacy"
  | "trial"
  | "trial_expired"
  | "cancelled"
  | "suspended"
  | "overdue"
  | "active"

export interface PlatformOverview {
  generated_at: string
  clients_total: number
  phases: Partial<Record<OrgPhase, number>>
  mrr_cents: number
  signups_7d: number
  signups_30d: number
  signups_prev_30d: number
  revenue_month_cents: number
  revenue_prev_month_cents: number
  proofs_waiting: number
  payments_pending: number
  paid_clients: number
  trials_ever: number
  trials_ending: Array<{ id: string; name: string; owner_email: string | null; trial_ends_at: string; days_left: number }>
  attention: Array<{
    id: string
    name: string
    owner_email: string | null
    phase: OrgPhase
    due_at: string | null
    delete_at: string | null
  }>
  recent_signups: Array<{
    id: string
    name: string
    owner_email: string | null
    segment: string | null
    created_at: string
    phase: OrgPhase
  }>
}

export type LiveEventKind =
  | "signup"
  | "payment_requested"
  | "proof_sent"
  | "payment_approved"
  | "payment_rejected"
  | "org_deleted"

export interface PlatformLive {
  generated_at: string
  users_15m: number
  users_60m: number
  users_24h: number
  orgs_60m: number
  /** Ausente até aplicar supabase/platform_admin_privacy_fixes.sql. */
  orgs_24h?: number
  active_orgs: Array<{
    id: string
    name: string
    users_online: number
    last_seen_at: string
  }>
  events: Array<{ at: string; kind: LiveEventKind; organization: string | null; amount_cents: number | null }>
}

export interface OrganizationDetail {
  organization: {
    id: string
    name: string
    trade_name: string | null
    document: string | null
    segment: string | null
    created_at: string
    plan: string | null
    status: string | null
    trial_ends_at: string | null
    current_period_end: string | null
    legacy_until: string | null
    internal: boolean
    phase: OrgPhase
    price_cents: number | null
    owner_name: string | null
    owner_email: string | null
    users: number
    branches: number
    employees: number
    last_seen_at: string | null
    paid_ever: boolean
  } | null
  /** Data em que a rotina diária exclui a empresa; nula quando ela não será excluída. */
  delete_at?: string | null
  billing_profile: { contact_name: string | null; phone: string | null; email: string | null } | null
  /** Só os responsáveis pela conta (dono e administradores). */
  users: Array<{ name: string; email: string; role: string; active: boolean; staff: boolean; last_sign_in_at: string | null }>
  /** Demais usuários ativos da empresa, só a contagem. */
  other_users?: number
  branches: Array<{ name: string; active: boolean }>
  usage: { customers: number; products: number }
  payments: Array<{
    id: string
    plan: string
    amount_cents: number
    period_days: number
    status: string
    created_at: string
    proof_sent_at: string | null
    reviewed_at: string | null
    review_note: string | null
  }>
  admin_actions: Array<{ action: string; new_value: Record<string, unknown> | null; created_at: string }>
}

export interface MonthPoint {
  month: string
}

export interface PlatformFinance {
  generated_at: string
  mrr_cents: number
  active_count: number
  revenue_year_cents: number
  /** Últimos 12 meses corridos. Ausente até aplicar supabase/platform_admin_privacy_fixes.sql. */
  revenue_12m_cents?: number
  revenue_total_cents: number
  months: Array<MonthPoint & { revenue_cents: number; payments: number; new_paying: number }>
  upcoming: Array<{ id: string; name: string; plan: string; price_cents: number | null; due_at: string }>
  overdue: Array<{ id: string; name: string; plan: string; price_cents: number | null; due_at: string; days_late: number }>
  open_requests: Array<{
    id: string
    name: string
    plan: string
    amount_cents: number
    status: string
    created_at: string
    proof_sent_at: string | null
  }>
  recent_payments: Array<{ id: string; name: string; plan: string; amount_cents: number; period_days: number; reviewed_at: string }>
}

export interface PlatformReports {
  generated_at: string
  clients_total: number
  months: Array<MonthPoint & { signups: number; conversions: number; deletions: number }>
  phases: Partial<Record<OrgPhase, number>>
  plans: Record<string, number>
  segments: Record<string, number>
  funnel: { trials_ever: number; in_trial: number; converted: number; expired: number }
  module_usage: Array<{ label: string; organizations: number }>
}

export interface PlatformAuditEntry {
  created_at: string
  action: string
  organization: string | null
  details: Record<string, unknown> | null
  actor_email: string | null
}

export type AnnouncementLevel = "info" | "warning" | "critical"
export type AnnouncementAudience = "all" | "admins"

export interface Announcement {
  id: string
  title: string
  body: string
  level: AnnouncementLevel
  audience: AnnouncementAudience
  starts_at: string
  ends_at: string | null
  active: boolean
  created_at: string
  updated_at: string
}

export type AnnouncementInput = Pick<Announcement, "title" | "body" | "level" | "audience" | "starts_at" | "ends_at" | "active">

export const getPlatformOverview = () => rpc<PlatformOverview>("admin_platform_overview")
export const getPlatformLive = () => rpc<PlatformLive>("admin_platform_live")
export const getPlatformFinance = () => rpc<PlatformFinance>("admin_platform_finance")
export const getPlatformReports = () => rpc<PlatformReports>("admin_platform_reports")
export const getPlatformAudit = (limit = 300) => rpc<PlatformAuditEntry[]>("admin_platform_audit", { p_limit: limit })
export const getOrganizationDetail = (orgId: string) => rpc<OrganizationDetail>("admin_organization_detail", { p_org: orgId })

/** Para a equipe Ostrian: todos os comunicados. Para os clientes: só os que estão no ar (a política filtra). */
export async function listAnnouncements() {
  const { data, error } = await supabase
    .from("platform_announcements")
    .select("*")
    .order("starts_at", { ascending: false })
  raise(error)
  return (data ?? []) as Announcement[]
}

export async function saveAnnouncement(input: AnnouncementInput & { id?: string }) {
  const { id, ...values } = input
  const query = id
    ? supabase.from("platform_announcements").update(values).eq("id", id)
    : supabase.from("platform_announcements").insert(values)
  const { error } = await query
  raise(error)
}

export async function deleteAnnouncement(id: string) {
  const { error } = await supabase.from("platform_announcements").delete().eq("id", id)
  raise(error)
}

/** Só a equipe Ostrian: corrige o segmento de uma empresa (fica na auditoria). */
export async function setOrganizationSegment(orgId: string, segment: string, note?: string) {
  const { error } = await supabase.rpc("admin_set_organization_segment", {
    p_org: orgId,
    p_segment: segment,
    p_note: note ?? null,
  })
  raise(error)
}
