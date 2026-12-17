// Rótulos e contas das abas da administração da plataforma (funções puras, testadas).

import { SEGMENT_LABELS } from "@/lib/segmentConfig"
import type { BusinessSegment } from "@/types/domain"
import type {
  Announcement,
  LiveEventKind,
  OrgPhase,
  PlatformAuditEntry,
} from "@/services/platformApi"

import { centsToBRL, moduleLabel } from "../billing/billingLabels"

export type Tone = "danger" | "warning" | "success" | "neutral"

export const phaseLabel: Record<OrgPhase, string> = {
  internal: "Interna (Ostrian)",
  no_subscription: "Sem assinatura",
  legacy: "Transição",
  trial: "Em teste",
  trial_expired: "Teste vencido",
  cancelled: "Cancelada",
  suspended: "Suspensa",
  overdue: "Pagamento vencido",
  active: "Pagante",
}

export const phaseTone: Record<OrgPhase, Tone> = {
  internal: "neutral",
  no_subscription: "neutral",
  legacy: "neutral",
  trial: "warning",
  trial_expired: "danger",
  cancelled: "neutral",
  suspended: "danger",
  overdue: "danger",
  active: "success",
}

export function segmentLabel(segment: string | null | undefined) {
  if (!segment) return "Não informado"
  return SEGMENT_LABELS[segment as BusinessSegment] ?? segment
}

export const eventLabel: Record<LiveEventKind, string> = {
  signup: "Nova empresa cadastrada",
  payment_requested: "Pagamento gerado",
  proof_sent: "Comprovante enviado",
  payment_approved: "Pagamento aprovado",
  payment_rejected: "Pagamento recusado",
  org_deleted: "Teste excluído",
}

export const eventTone: Record<LiveEventKind, Tone> = {
  signup: "success",
  payment_requested: "neutral",
  proof_sent: "warning",
  payment_approved: "success",
  payment_rejected: "danger",
  org_deleted: "neutral",
}

const auditLabels: Record<string, string> = {
  payment_approved: "Pagamento aprovado",
  payment_rejected: "Pagamento recusado",
  admin_trial_extended: "Teste estendido",
  admin_module_grant: "Módulo liberado/retirado",
  plan_price_changed: "Preço de plano alterado",
  payment_settings_changed: "Dados do PIX alterados",
  announcement_insert: "Comunicado publicado",
  announcement_update: "Comunicado alterado",
  announcement_delete: "Comunicado excluído",
  organization_segment_changed: "Segmento da empresa trocado",
}

export function auditActionLabel(action: string) {
  return auditLabels[action] ?? action.replace(/^admin_/, "").replace(/_/g, " ")
}

const fieldLabels: Record<string, string> = {
  pix_key: "chave PIX",
  pix_name: "nome do recebedor",
  pix_city: "cidade",
  support_phone: "telefone do suporte",
}

/** Resumo legível dos detalhes de uma ação da equipe. */
export function auditDetailText(entry: Pick<PlatformAuditEntry, "action" | "details">) {
  const d = entry.details ?? {}
  const parts: string[] = []
  const str = (key: string) => (typeof d[key] === "string" && d[key] ? String(d[key]) : null)
  const num = (key: string) => (typeof d[key] === "number" ? Number(d[key]) : null)

  switch (entry.action) {
    case "payment_approved":
    case "payment_rejected": {
      const plan = str("plan")
      const amount = num("amount_cents")
      if (plan) parts.push(`plano ${plan}`)
      if (amount != null) parts.push(centsToBRL(amount))
      break
    }
    case "admin_trial_extended": {
      const days = num("days")
      if (days != null) parts.push(`+${days} dia(s)`)
      break
    }
    case "admin_module_grant": {
      const key = str("module_key") ?? str("module")
      if (key) parts.push(moduleLabel[key] ?? key)
      if (typeof d.granted === "boolean") parts.push(d.granted ? "liberado" : "retirado")
      break
    }
    case "plan_price_changed": {
      const plan = str("plan")
      if (plan) parts.push(`plano ${plan}`)
      parts.push(`${centsToBRL(num("from_cents"))} → ${centsToBRL(num("to_cents"))}`)
      break
    }
    case "organization_segment_changed": {
      parts.push(`${segmentLabel(str("from"))} → ${segmentLabel(str("to"))}`)
      break
    }
    case "payment_settings_changed": {
      const fields = Array.isArray(d.fields) ? (d.fields as unknown[]).map(String) : []
      const named = fields.map((f) => fieldLabels[f]).filter(Boolean)
      if (named.length) parts.push(named.join(", "))
      break
    }
    default: {
      const title = str("title")
      if (title) parts.push(`“${title}”`)
    }
  }

  const note = str("note")
  if (note) parts.push(`motivo: ${note}`)
  return parts.join(" · ")
}

const monthNames = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]

/** "2026-12" → "dez/26" */
export function monthLabel(month: string) {
  const [year, m] = month.split("-")
  const index = Number(m) - 1
  if (!year || !Number.isInteger(index) || index < 0 || index > 11) return month
  return `${monthNames[index]}/${year.slice(2)}`
}

/** Percentual inteiro; "—" quando não há base. */
export function percent(part: number, total: number) {
  if (!total) return "—"
  return `${Math.round((part / total) * 100)}%`
}

/** Variação em relação ao período anterior, para o detalhe dos cartões. */
export function deltaText(current: number, previous: number, unit = "") {
  if (!previous && !current) return "Sem movimento nos dois períodos"
  if (!previous) return `Antes: 0${unit}`
  const diff = Math.round(((current - previous) / previous) * 100)
  if (diff === 0) return "Igual ao período anterior"
  return `${diff > 0 ? "+" : ""}${diff}% em relação ao período anterior`
}

/** "agora", "há 5 min", "há 3 h", "há 2 dias" */
export function relativeTime(iso: string | null | undefined, now: Date = new Date()) {
  if (!iso) return "—"
  const seconds = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000))
  if (seconds < 60) return "agora"
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `há ${hours} h`
  const days = Math.round(hours / 24)
  return `há ${days} dia${days === 1 ? "" : "s"}`
}

export type AnnouncementState = "live" | "scheduled" | "ended" | "paused"

export function announcementState(
  a: Pick<Announcement, "active" | "starts_at" | "ends_at">,
  now: Date = new Date()
): AnnouncementState {
  if (!a.active) return "paused"
  if (new Date(a.starts_at).getTime() > now.getTime()) return "scheduled"
  if (a.ends_at && new Date(a.ends_at).getTime() <= now.getTime()) return "ended"
  return "live"
}

export const announcementStateLabel: Record<AnnouncementState, string> = {
  live: "No ar",
  scheduled: "Agendado",
  ended: "Encerrado",
  paused: "Pausado",
}

export const announcementStateTone: Record<AnnouncementState, Tone> = {
  live: "success",
  scheduled: "warning",
  ended: "neutral",
  paused: "neutral",
}

export const announcementLevelLabel: Record<Announcement["level"], string> = {
  info: "Informação",
  warning: "Atenção",
  critical: "Urgente",
}

export const announcementAudienceLabel: Record<Announcement["audience"], string> = {
  all: "Todos os usuários",
  admins: "Só donos e administradores",
}

/** Comunicados que um cliente ainda não dispensou. Urgentes não podem ser dispensados. */
export function visibleAnnouncements(list: Announcement[], dismissed: string[], now: Date = new Date()) {
  return list.filter(
    (a) => announcementState(a, now) === "live" && (a.level === "critical" || !dismissed.includes(a.id))
  )
}

/** ISO → valor de <input type="datetime-local"> no fuso do navegador. */
export function toLocalInput(iso: string | null | undefined) {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Valor de <input type="datetime-local"> → ISO; vazio vira null. */
export function fromLocalInput(value: string) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/** Teste não convertido é excluído 14 dias depois do fim (rotina diária). */
export const PURGE_AFTER_DAYS = 14

/**
 * Data em que a rotina diária exclui a empresa, ou null quando ela não será excluída
 * (já pagou, comprovante em conferência, plano de transição, cobrança desligada).
 * O banco calcula (delete_at); sem platform_admin_privacy_fixes.sql aplicado, estima pelo fim do teste.
 */
export function purgeDate(org: { delete_at?: string | null; status?: string | null; trial_ends_at?: string | null }) {
  if (org.delete_at !== undefined) return org.delete_at
  if (org.status !== "trial" || !org.trial_ends_at) return null
  return new Date(new Date(org.trial_ends_at).getTime() + PURGE_AFTER_DAYS * 86_400_000).toISOString()
}

/** "Estender teste" só vale para empresa em teste grátis (vigente ou vencido). */
export function canExtendTrial(org: { status?: string | null; internal?: boolean }) {
  return org.status === "trial" && !org.internal
}
