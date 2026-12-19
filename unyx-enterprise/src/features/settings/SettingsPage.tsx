import { Link, useSearchParams } from "react-router-dom"
import { useState } from "react"
import type { FormEvent, ReactNode } from "react"
import { Bot, Building, CheckCircle2, Circle, Coffee, CreditCard, FileText, Lock, RotateCcw, Settings2, ShieldAlert, Undo2 } from "lucide-react"

import { useAuth } from "@/app/providers/auth-context"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { centsToBRL, moduleLabel, subscriptionStatusLabel } from "@/features/billing/billingLabels"
import { parsePeakWindows } from "@/features/ops/breakRules"
import {
  getOperationalMode,
  getOperationalModeDefaults,
  operationalModeDescriptions,
  operationalModeNames,
  type OperationalMode,
} from "@/features/ops/modes/operationalModes"
import { useEntitlements, usePlanCatalog } from "@/hooks/useBilling"
import { useResetBranchOperationalSettings } from "@/hooks/useSettings"
import {
  useAllEmployees,
  useBranches,
  useOperationalSettings,
  useOrganization,
  useSaveOperationalSettings,
  useSetRetailSalesMode,
  useSetMinSalesOrder,
  useUpdateOrganization,
} from "@/hooks/useUnyxData"
import { documentError, formatDocument, onlyDigits } from "@/lib/document"
import { formatDateBR } from "@/lib/format"
import { SALES_MODE_OPTIONS } from "@/lib/salesMode"
import { cn } from "@/lib/utils"
import type { Branch, BusinessSegment, OperationalSettings, Organization, UserProfile } from "@/types/domain"

import { Field, FormError, SectionCard, ViewTabs } from "../erp/ui"
import { AtlasLinkPanel } from "./AtlasLinkPanel"
import { FiscalSettingsTab } from "./FiscalSettingsTab"

type Tab = "company" | "operation" | "fiscal" | "plan" | "atlas"

const segmentLabel: Record<BusinessSegment, string> = {
  retail_store: "Atacado / Varejo",
  supermarket: "Supermercado",
  restaurant: "Restaurante",
  pharmacy: "Farmácia",
  other: "Outro",
}

type RuleKey =
  | "require_cashier_cash_count"
  | "require_coverage_before_break"
  | "block_break_on_peak_hours"
  | "require_responsible_presence"

// Cada regra diz o que faz de verdade no app (Controle de PDV / Mapa de postos / Caixa).
const RULES: Array<{ key: RuleKey; label: string; effect: string }> = [
  {
    key: "require_cashier_cash_count",
    label: "Exigir sangria antes do intervalo do caixa",
    effect: "Ao liberar intervalo ou café de quem está num caixa, pede a confirmação da sangria e registra o evento.",
  },
  {
    key: "require_coverage_before_break",
    label: "Exigir cobertura antes do intervalo",
    effect: "Avisa quando não há ninguém livre em turno para cobrir o posto durante o intervalo.",
  },
  {
    key: "block_break_on_peak_hours",
    label: "Proteger intervalo em horário de pico",
    effect: "Avisa ao liberar intervalo dentro do horário de pico definido abaixo.",
  },
  {
    key: "require_responsible_presence",
    label: "Exigir responsável presente",
    effect: "Mostra alerta no Controle de PDV se ninguém com cargo de gerente, supervisor, encarregado ou responsável técnico estiver em turno.",
  },
]

type OpsForm = ReturnType<typeof getOperationalModeDefaults> & { mode: OperationalMode; peak_windows: string }

function buildOpsForm(organization: Organization | null | undefined, settings: OperationalSettings | null | undefined): OpsForm {
  const mode = getOperationalMode(settings?.mode ?? organization?.segment)
  const d = getOperationalModeDefaults(mode)
  return {
    mode,
    late_tolerance_minutes: settings?.late_tolerance_minutes ?? d.late_tolerance_minutes,
    break_tolerance_minutes: settings?.break_tolerance_minutes ?? d.break_tolerance_minutes,
    require_cashier_cash_count: settings?.require_cashier_cash_count ?? d.require_cashier_cash_count,
    require_coverage_before_break: settings?.require_coverage_before_break ?? d.require_coverage_before_break,
    block_break_on_peak_hours: settings?.block_break_on_peak_hours ?? d.block_break_on_peak_hours,
    require_responsible_presence: settings?.require_responsible_presence ?? d.require_responsible_presence,
    queue_attention_threshold: settings?.queue_attention_threshold ?? d.queue_attention_threshold,
    queue_critical_threshold: settings?.queue_critical_threshold ?? d.queue_critical_threshold,
    cash_count_alert_amount: settings?.cash_count_alert_amount ?? d.cash_count_alert_amount,
    coffee_break_enabled: settings?.coffee_break_enabled ?? d.coffee_break_enabled,
    coffee_break_duration_minutes: settings?.coffee_break_duration_minutes ?? d.coffee_break_duration_minutes,
    coffee_window_start: settings?.coffee_window_start ?? d.coffee_window_start,
    coffee_window_end: settings?.coffee_window_end ?? d.coffee_window_end,
    coffee_order: (settings?.coffee_order ?? d.coffee_order) as OpsForm["coffee_order"],
    peak_windows: settings?.peak_windows ?? "",
  }
}

function canManage(profile: UserProfile | null) {
  return Boolean(profile && (profile.role === "owner" || profile.role === "admin"))
}

function ReadOnlyNotice() {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
      <Lock className="mt-0.5 size-4 shrink-0" />
      Somente proprietário ou administrador altera estas configurações.
    </div>
  )
}

/** Número que aceita apagar o campo sem virar 0 na hora. */
function NumberInput({ value, onChange, min, max, step, disabled }: { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; disabled?: boolean }) {
  const [text, setText] = useState(String(value))
  const [synced, setSynced] = useState(value)
  if (value !== synced) {
    setSynced(value)
    setText(String(value))
  }
  return (
    <Input
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const n = Number(e.target.value)
        if (e.target.value.trim() !== "" && Number.isFinite(n)) {
          setSynced(n)
          onChange(n)
        }
      }}
      onBlur={() => {
        if (text.trim() === "" || !Number.isFinite(Number(text))) setText(String(value))
      }}
    />
  )
}

// ================================================================ empresa

function CompanyTab({ organization, disabled }: { organization: Organization; disabled: boolean }) {
  const update = useUpdateOrganization()
  const [form, setForm] = useState({
    name: organization.name,
    trade_name: organization.trade_name ?? "",
    document: formatDocument(organization.document),
  })
  const [error, setError] = useState<string | null>(null)
  const docChanged = onlyDigits(form.document) !== onlyDigits(organization.document)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (!form.name.trim()) return setError("Informe a razão social.")
    const docError = documentError(form.document)
    if (docError) return setError(docError)
    try {
      await update.mutateAsync({
        name: form.name.trim(),
        trade_name: form.trade_name.trim() || null,
        document: onlyDigits(form.document) || null,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.")
    }
  }

  return (
    <div className="space-y-4">
    <SectionCard title="Dados da empresa">
      <form className="space-y-4" onSubmit={(e) => void submit(e)}>
        {disabled ? <ReadOnlyNotice /> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Razão social *">
            <Input disabled={disabled} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label="Nome fantasia">
            <Input disabled={disabled} value={form.trade_name} onChange={(e) => setForm((f) => ({ ...f, trade_name: e.target.value }))} />
          </Field>
          <Field label="CNPJ ou CPF">
            <Input
              disabled={disabled}
              inputMode="numeric"
              placeholder="00.000.000/0000-00"
              value={form.document}
              onChange={(e) => setForm((f) => ({ ...f, document: e.target.value }))}
              onBlur={() => setForm((f) => ({ ...f, document: formatDocument(f.document) }))}
            />
          </Field>
          <Field label="Segmento">
            <Input disabled value={segmentLabel[organization.segment] ?? organization.segment} />
            <span className="block text-xs text-muted-foreground">
              Definido no cadastro e não pode ser alterado. Telas e módulos seguem este segmento.
            </span>
          </Field>
        </div>
        {docChanged && onlyDigits(form.document) ? (
          <p className="text-xs text-muted-foreground">
            O teste grátis vale uma vez por CNPJ/CPF: se este documento já foi usado em outra empresa, o teste desta conta é
            encerrado ao salvar.
          </p>
        ) : null}
        <FormError message={error} />
        <Button type="submit" disabled={disabled || update.isPending}>
          {update.isPending ? "Salvando..." : "Salvar dados da empresa"}
        </Button>
      </form>
    </SectionCard>
    {organization.segment === "retail_store" ? <SalesModeCard organization={organization} disabled={disabled} /> : null}
    </div>
  )
}

/** Atacado/Varejo: como a loja vende. Muda o PDV (canal Atacado) e cria a tabela "Atacado" quando precisa. */
function SalesModeCard({ organization, disabled }: { organization: Organization; disabled: boolean }) {
  const save = useSetRetailSalesMode()
  const current = organization.sales_mode ?? null
  return (
    <SectionCard title="Como a loja vende">
      <div className="space-y-3">
        {!current ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            Ainda não definido. Escolha uma opção para o PDV e as tabelas de preço ficarem do jeito da sua loja.
          </p>
        ) : null}
        <div className="grid gap-2 sm:grid-cols-3">
          {SALES_MODE_OPTIONS.map((option) => {
            const active = current === option.value
            return (
              <button
                key={option.value}
                type="button"
                disabled={disabled || save.isPending}
                aria-pressed={active}
                onClick={() => {
                  if (!active) save.mutate(option.value)
                }}
                className={cn(
                  "rounded-lg border p-3 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-60",
                  active
                    ? "border-[color:var(--primary)] bg-[color:var(--primary)]/10 ring-1 ring-[color:var(--primary)]"
                    : "border-[color:var(--border-soft)] hover:border-[color:var(--primary)]/40"
                )}
              >
                <span className="block font-semibold">{option.label}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{option.description}</span>
              </button>
            )
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {disabled
            ? "Só o proprietário muda o modo de venda."
            : "No atacado, o PDV passa a mostrar o canal Atacado e a tabela de preço \"Atacado\" é criada em Comercial › Tabelas de preço."}
        </p>
        <MinSalesOrderField organization={organization} disabled={disabled} />
      </div>
    </SectionCard>
  )
}

/** Pedido mínimo do pedido de venda: o orçamento abaixo dele não vira pedido (conferido no banco). */
function MinSalesOrderField({ organization, disabled }: { organization: Organization; disabled: boolean }) {
  const save = useSetMinSalesOrder()
  const saved = organization.min_sales_order_amount ?? null
  const [value, setValue] = useState(saved ? String(saved).replace(".", ",") : "")
  const parsed = Number(value.replace(/\./g, "").replace(",", ".")) || 0
  const changed = Math.abs(parsed - (saved ?? 0)) > 0.004
  return (
    <div className="flex flex-wrap items-end gap-2 border-t border-[color:var(--border-soft)] pt-3">
      <label className="space-y-1 text-sm">
        <span className="font-medium">Pedido mínimo (R$)</span>
        <Input
          className="w-36"
          inputMode="decimal"
          value={value}
          disabled={disabled}
          placeholder="Sem mínimo"
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      {changed && !disabled ? (
        <Button type="button" size="sm" disabled={save.isPending} onClick={() => save.mutate(parsed > 0 ? parsed : null)}>
          {save.isPending ? "Salvando..." : "Salvar"}
        </Button>
      ) : null}
      <p className="w-full text-xs text-muted-foreground">
        Orçamento abaixo deste valor não vira pedido de venda. Vazio = sem mínimo.
      </p>
    </div>
  )
}

// ================================================================ operação

function OperationEditor({
  branches,
  branchId,
  setBranchId,
  disabled,
  initial,
  hasOwnBranchSettings,
}: {
  branches: Branch[]
  branchId: string | null
  setBranchId: (id: string | null) => void
  disabled: boolean
  initial: OpsForm
  hasOwnBranchSettings: boolean
}) {
  const save = useSaveOperationalSettings()
  const resetBranch = useResetBranchOperationalSettings()
  const [form, setForm] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof OpsForm>(key: K, value: OpsForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const peakInvalid = parsePeakWindows(form.peak_windows) === null

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (peakInvalid) return setError("Horário de pico inválido. Use o formato 11:30-14:00, 18:00-20:00.")
    if (form.block_break_on_peak_hours && !form.peak_windows.trim()) {
      return setError("Defina o horário de pico ou desligue a regra de proteção do pico.")
    }
    if (form.coffee_break_enabled && form.coffee_window_start && form.coffee_window_end && form.coffee_window_end <= form.coffee_window_start) {
      return setError("A janela do café precisa terminar depois de começar.")
    }
    try {
      await save.mutateAsync({ branch_id: branchId, ...form, peak_windows: form.peak_windows.trim() || null })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.")
    }
  }

  function restoreDefaults() {
    if (!window.confirm(`Voltar todas as regras ao padrão do modo ${operationalModeNames[form.mode]}? (Só vale depois de salvar.)`)) return
    setForm({ mode: form.mode, ...getOperationalModeDefaults(form.mode), peak_windows: form.peak_windows })
  }

  return (
    <form className="space-y-6" onSubmit={(e) => void submit(e)}>
      {disabled ? <ReadOnlyNotice /> : null}

      <SectionCard
        title="Onde aplicar"
        actions={
          branchId && hasOwnBranchSettings && !disabled ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={resetBranch.isPending}
              onClick={() => {
                if (window.confirm("Apagar as regras próprias desta filial e voltar a usar o padrão da organização?")) {
                  resetBranch.mutate(branchId)
                }
              }}
            >
              <Undo2 className="size-3.5" />
              Usar padrão da organização
            </Button>
          ) : null
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Escopo">
            <Select
              aria-label="Escopo"
              value={branchId ?? ""}
              onValueChange={(value) => setBranchId(value || null)}
              options={[{ value: "", label: "Padrão da organização" }, ...branches.map((b) => ({ value: b.id, label: b.name }))]}
            />
          </Field>
          <Field label="Modo operacional">
            <Input disabled value={operationalModeNames[form.mode] ?? form.mode} />
            <span className="block text-xs text-muted-foreground">Segue o segmento da empresa.</span>
          </Field>
        </div>
        <p className="pt-2 text-xs text-muted-foreground">
          {branchId
            ? hasOwnBranchSettings
              ? "Esta filial tem regras próprias."
              : "Esta filial usa o padrão da organização. Salvar aqui cria regras próprias para ela."
            : "Vale para todas as filiais que não têm regras próprias."}{" "}
          {operationalModeDescriptions[form.mode]}
        </p>
      </SectionCard>

      <SectionCard title="Tolerâncias">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tolerância de atraso na entrada (min)">
            <NumberInput disabled={disabled} min={0} max={120} value={form.late_tolerance_minutes} onChange={(n) => set("late_tolerance_minutes", n)} />
          </Field>
          <Field label="Tolerância de atraso no retorno do intervalo (min)">
            <NumberInput disabled={disabled} min={0} max={120} value={form.break_tolerance_minutes} onChange={(n) => set("break_tolerance_minutes", n)} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Regras do intervalo e do turno">
        <div className="grid gap-2 sm:grid-cols-2">
          {RULES.map((rule) => (
            <label key={rule.key} className={cn("flex items-start gap-2 rounded-lg border p-3 text-sm", form[rule.key] && "border-primary/50")}>
              <input disabled={disabled} type="checkbox" className="mt-1" checked={Boolean(form[rule.key])} onChange={(e) => set(rule.key, e.target.checked)} />
              <span>
                <span className="font-medium">{rule.label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{rule.effect}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="grid gap-3 pt-4 sm:grid-cols-2">
          <Field label="Horário de pico">
            <Input
              disabled={disabled}
              placeholder="11:30-14:00, 18:00-20:00"
              value={form.peak_windows}
              onChange={(e) => set("peak_windows", e.target.value)}
              aria-invalid={peakInvalid}
            />
          </Field>
          <Field label="Alerta de sangria no caixa (R$)">
            <NumberInput disabled={disabled} min={0} step={50} value={form.cash_count_alert_amount} onChange={(n) => set("cash_count_alert_amount", n)} />
          </Field>
        </div>
        <p className="pt-1 text-xs text-muted-foreground">
          Pico: uma ou mais janelas separadas por vírgula. Sangria: o Caixa avisa quando o saldo esperado passa desse valor (0 desliga).
        </p>
      </SectionCard>

      <SectionCard title="Café">
        <label className="flex items-center gap-2 text-sm">
          <input disabled={disabled} type="checkbox" checked={form.coffee_break_enabled} onChange={(e) => set("coffee_break_enabled", e.target.checked)} />
          <Coffee className="size-4" />
          Controlar o café no Controle de PDV
        </label>
        {form.coffee_break_enabled ? (
          <div className="grid gap-3 pt-3 sm:grid-cols-3">
            <Field label="Duração (min)">
              <NumberInput disabled={disabled} min={1} max={60} value={form.coffee_break_duration_minutes} onChange={(n) => set("coffee_break_duration_minutes", n)} />
            </Field>
            <Field label="Janela: início">
              <Input disabled={disabled} type="time" value={form.coffee_window_start ?? ""} onChange={(e) => set("coffee_window_start", e.target.value)} />
            </Field>
            <Field label="Janela: fim">
              <Input disabled={disabled} type="time" value={form.coffee_window_end ?? ""} onChange={(e) => set("coffee_window_end", e.target.value)} />
            </Field>
          </div>
        ) : null}
      </SectionCard>

      <FormError message={error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={disabled || save.isPending}>
          {save.isPending ? "Salvando..." : "Salvar regras"}
        </Button>
        <Button type="button" variant="outline" disabled={disabled} onClick={restoreDefaults}>
          <RotateCcw className="size-4" />
          Restaurar padrão do modo
        </Button>
      </div>
    </form>
  )
}

function OperationTab({ branches, organization, disabled }: { branches: Branch[]; organization: Organization | null | undefined; disabled: boolean }) {
  const [branchId, setBranchId] = useState<string | null>(null)
  const settings = useOperationalSettings(branchId)
  const hasOwnBranchSettings = Boolean(branchId && settings.data?.branch_id === branchId)

  if (settings.isLoading) return <StateBlock type="loading" title="Carregando regras" />
  const initial = buildOpsForm(organization, settings.data)
  return (
    <OperationEditor
      key={`${branchId ?? "org"}:${settings.data?.updated_at ?? initial.mode}`}
      branches={branches}
      branchId={branchId}
      setBranchId={setBranchId}
      disabled={disabled}
      initial={initial}
      hasOwnBranchSettings={hasOwnBranchSettings}
    />
  )
}

// ================================================================ plano

function PlanTab() {
  const entitlements = useEntitlements()
  const catalog = usePlanCatalog()
  const ent = entitlements.data

  if (entitlements.isLoading) return <StateBlock type="loading" title="Carregando plano" />
  if (!ent?.plan) return <StateBlock title="Nenhuma assinatura encontrada" />

  const plan = catalog.data?.find((p) => p.plan === ent.plan)
  const usage = (used: number, limit: number | null) => (limit == null ? `${used} (sem limite)` : `${used} de ${limit}`)

  return (
    <div className="space-y-6">
      <SectionCard
        title="Resumo do plano"
        actions={
          <Button asChild size="sm">
            <Link to="/app/billing">
              <CreditCard className="size-4" />
              Plano e cobrança
            </Link>
          </Button>
        }
      >
        <div className="grid gap-3 text-sm sm:grid-cols-4">
          <div>
            <div className="text-xs text-muted-foreground">Plano</div>
            <div className="font-semibold">
              {plan?.label ?? ent.plan} {ent.trial_active ? <Badge variant="outline">Teste com tudo liberado</Badge> : null}
            </div>
            {plan?.price_cents ? <div className="text-xs text-muted-foreground">{centsToBRL(plan.price_cents)}/mês</div> : null}
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Situação</div>
            <div className="font-semibold">{ent.status ? subscriptionStatusLabel[ent.status] : "-"}</div>
            <div className="text-xs text-muted-foreground">{ent.due_at ? `Vence em ${formatDateBR(ent.due_at)}` : ""}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Filiais</div>
            <div className="font-semibold">{usage(ent.usage.branches, ent.limits.branches)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Colaboradores ativos</div>
            <div className="font-semibold">{usage(ent.usage.employees, ent.limits.employees)}</div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Módulos" footer={ent.enforced ? "Módulos fora do plano aparecem com cadeado no menu." : "A cobrança está desligada: todos os módulos estão liberados."}>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {ent.modules.map((m) => (
            <div key={m.key} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
              <span>{moduleLabel[m.key] ?? m.key}</span>
              {m.enabled ? (
                <Badge variant="outline">{m.granted ? "Liberado pelo suporte" : "Incluído"}</Badge>
              ) : (
                <Badge variant="secondary">
                  <Lock className="size-3" />
                  Fora do plano
                </Badge>
              )}
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  )
}

// ================================================================ página

function Step({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      {done ? <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-300" /> : <Circle className="size-4 text-muted-foreground" />}
      <span className={done ? "text-muted-foreground line-through" : ""}>{children}</span>
    </li>
  )
}

export function SettingsPage() {
  const { profile } = useAuth()
  const organization = useOrganization()
  const branches = useBranches()
  const employees = useAllEmployees()
  const orgSettings = useOperationalSettings(null)
  const [searchParams] = useSearchParams()
  const initialTab = searchParams.get("aba")
  const [tab, setTab] = useState<Tab>(
    initialTab === "operation" || initialTab === "fiscal" || initialTab === "plan" || initialTab === "atlas" ? initialTab : "company"
  )
  const disabled = !canManage(profile)

  const steps = [
    { done: Boolean(organization.data?.document), label: <>Informe o CNPJ/CPF na aba Empresa</> },
    { done: (branches.data ?? []).some((b) => b.active), label: <><Link className="underline" to="/app/branches">Cadastre a primeira filial</Link></> },
    { done: (employees.data ?? []).some((e) => e.active), label: <><Link className="underline" to="/app/employees">Cadastre os colaboradores</Link></> },
    { done: Boolean(orgSettings.data?.id), label: <>Revise e salve as regras na aba Operação</> },
  ]
  const pending = steps.filter((s) => !s.done).length

  return (
    <>
      <PageHeader large title="Configurações" description="Dados da empresa, regras da operação e resumo do plano." />
      <div className="space-y-6 p-6">
        {pending > 0 && !organization.isLoading && !branches.isLoading && !employees.isLoading ? (
          <SectionCard title={`Primeiros passos (${steps.length - pending} de ${steps.length})`}>
            <ul className="grid gap-2 sm:grid-cols-2">
              {steps.map((s, i) => (
                <Step key={i} done={s.done}>
                  {s.label}
                </Step>
              ))}
            </ul>
          </SectionCard>
        ) : null}

        <ViewTabs
          tabs={[
            { key: "company", label: "Empresa", icon: Building },
            { key: "operation", label: "Operação", icon: Settings2 },
            { key: "fiscal", label: "Fiscal", icon: FileText },
            { key: "plan", label: "Plano", icon: CreditCard },
            { key: "atlas", label: "Atlas", icon: Bot },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === "company" ? (
          organization.isLoading ? (
            <StateBlock type="loading" title="Carregando empresa" />
          ) : organization.isError ? (
            <StateBlock type="error" title="Erro ao carregar a empresa" description={organization.error.message} />
          ) : organization.data ? (
            <CompanyTab key={organization.data.updated_at} organization={organization.data} disabled={disabled} />
          ) : (
            <StateBlock title="Empresa não encontrada" />
          )
        ) : tab === "operation" ? (
          <OperationTab branches={branches.data ?? []} organization={organization.data} disabled={disabled} />
        ) : tab === "fiscal" ? (
          <FiscalSettingsTab branches={branches.data ?? []} organization={organization.data} disabled={disabled} />
        ) : tab === "atlas" ? (
          <AtlasLinkPanel />
        ) : (
          <PlanTab />
        )}

        {disabled ? null : (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldAlert className="size-3.5" />
            Seus dados pessoais e senha ficam em Meu perfil, no menu do seu nome.
          </p>
        )}
      </div>
    </>
  )
}
