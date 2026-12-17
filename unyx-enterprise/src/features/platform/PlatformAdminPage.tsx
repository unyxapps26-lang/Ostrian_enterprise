import { useMemo, useState } from "react"
import type { FormEvent, ReactNode } from "react"
import { Navigate, useNavigate, useParams } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import {
  Activity,
  BarChart3,
  Building2,
  Hourglass,
  LayoutDashboard,
  Megaphone,
  ScrollText,
  Wallet,
  type LucideIcon,
  CheckCircle2,
  ExternalLink,
  FileClock,
  RefreshCw,
  Search,
  Settings2,
  XCircle,
} from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  useAdminDeletedOrganizations,
  useAdminExtendTrial,
  useAdminModuleGrants,
  useAdminOrganizations,
  useAdminSetModuleGrant,
  useAdminPaymentRequests,
  useAdminReviewPayment,
  useAdminSetPlanPrice,
  useAdminUpdatePaymentSettings,
  useIsPlatformAdmin,
  usePaymentSettings,
  usePlanCatalog,
} from "@/hooks/useBilling"
import { formatDateBR, formatDateTimeBR } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Pill } from "@/features/reports/reportKit"
import type { OrgPhase } from "@/services/platformApi"
import {
  getProofSignedUrl,
  type AdminOrganization,
  type AdminPaymentRequest,
  type PaymentRequestStatus,
  type PlanCatalogItem,
} from "@/services/billingApi"

import {
  centsToBRL,
  moduleLabel,
  paymentStatusLabel,
  paymentStatusVariant,
  subscriptionStatusLabel,
} from "../billing/billingLabels"
import { PURGE_AFTER_DAYS, canExtendTrial, phaseLabel, phaseTone, purgeDate, relativeTime } from "./platformLabels"
import { AnnouncementsTab } from "./tabs/AnnouncementsTab"
import { AuditTab } from "./tabs/AuditTab"
import { FinanceTab } from "./tabs/FinanceTab"
import { LiveTab } from "./tabs/LiveTab"
import { OrganizationDetailDialog } from "./tabs/OrganizationDetailDialog"
import { OverviewTab } from "./tabs/OverviewTab"
import { ReportsTab } from "./tabs/ReportsTab"
import { TrialsTab } from "./tabs/TrialsTab"

const statusFilterOptions: Array<{ value: string; label: string }> = [
  { value: "proof_sent", label: paymentStatusLabel.proof_sent },
  { value: "pending", label: paymentStatusLabel.pending },
  { value: "approved", label: paymentStatusLabel.approved },
  { value: "rejected", label: paymentStatusLabel.rejected },
  { value: "", label: "Todos" },
]

function dueTone(days: number | null) {
  if (days == null) return "text-muted-foreground"
  if (days < 0) return "text-red-700 dark:text-red-300"
  if (days <= 7) return "text-amber-700 dark:text-amber-300"
  return "text-muted-foreground"
}

function PaymentsTab() {
  const [status, setStatus] = useState<string>("proof_sent")
  const payments = useAdminPaymentRequests(true, (status || null) as PaymentRequestStatus | null)
  const review = useAdminReviewPayment()
  const [opening, setOpening] = useState<string | null>(null)

  async function openProof(request: AdminPaymentRequest) {
    if (!request.proof_path) return
    setOpening(request.id)
    try {
      const url = await getProofSignedUrl(request.proof_path)
      window.open(url, "_blank", "noopener,noreferrer")
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Não foi possível abrir o comprovante.")
    } finally {
      setOpening(null)
    }
  }

  function decide(request: AdminPaymentRequest, approve: boolean) {
    const question = approve
      ? `Aprovar ${centsToBRL(request.amount_cents)} de ${request.organization_name}? O plano é liberado por ${request.period_days} dias.\n\nObservação (opcional):`
      : `Recusar o pagamento de ${request.organization_name}?\n\nMotivo (aparece para a empresa):`
    const note = window.prompt(question, "")
    if (note === null) return
    review.mutate({ id: request.id, approve, note: note.trim() || undefined })
  }

  const list = payments.data ?? []

  return (
    <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Pagamentos</CardTitle>
          <Select
            aria-label="Filtrar por situação"
            className="w-56"
            value={status}
            onValueChange={setStatus}
            options={statusFilterOptions}
          />
        </div>
      </CardHeader>
      <CardContent>
        {payments.isLoading ? (
          <StateBlock type="loading" title="Carregando pagamentos" />
        ) : payments.isError ? (
          <StateBlock type="error" title="Erro ao carregar pagamentos" description={payments.error.message} />
        ) : list.length === 0 ? (
          <StateBlock title="Nada por aqui" description="Nenhum pagamento nesta situação." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="px-4 py-3 font-medium">Empresa</th>
                  <th className="px-4 py-3 font-medium">Plano</th>
                  <th className="px-4 py-3 font-medium">Valor</th>
                  <th className="px-4 py-3 font-medium">Situação</th>
                  <th className="px-4 py-3 font-medium">Datas</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {list.map((request) => {
                  const open = request.status === "pending" || request.status === "proof_sent"
                  return (
                    <tr key={request.id} className="border-b last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800">
                      <td className="px-4 py-3">
                        <div className="font-medium">{request.organization_name}</div>
                        <div className="text-xs text-muted-foreground">
                          {[request.contact_name, request.phone, request.contact_email].filter(Boolean).join(" · ") ||
                            "Sem contato de cobrança"}
                        </div>
                      </td>
                      <td className="px-4 py-3 capitalize">{request.plan}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{centsToBRL(request.amount_cents)}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">{request.txid}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={paymentStatusVariant(request.status)}>{paymentStatusLabel[request.status]}</Badge>
                        {request.review_note ? (
                          <div className="mt-1 text-xs text-muted-foreground">{request.review_note}</div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <div>Gerado: {formatDateTimeBR(request.created_at)}</div>
                        {request.proof_sent_at ? <div>Comprovante: {formatDateTimeBR(request.proof_sent_at)}</div> : null}
                        {request.reviewed_at ? <div>Conferido: {formatDateTimeBR(request.reviewed_at)}</div> : null}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          {request.proof_path ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={opening === request.id}
                              onClick={() => void openProof(request)}
                            >
                              <ExternalLink className="size-3.5" />
                              Comprovante
                            </Button>
                          ) : null}
                          {open ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                disabled={review.isPending}
                                onClick={() => decide(request, true)}
                              >
                                <CheckCircle2 className="size-3.5" />
                                Aprovar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={review.isPending}
                                onClick={() => decide(request, false)}
                              >
                                <XCircle className="size-3.5" />
                                Recusar
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ModuleGrantsDialog({ org, onClose }: { org: AdminOrganization | null; onClose: () => void }) {
  const grants = useAdminModuleGrants(org?.id ?? null)
  const setGrant = useAdminSetModuleGrant()

  return (
    <Dialog open={Boolean(org)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Liberar módulos · {org?.trade_name || org?.name}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Libera o módulo para esta empresa além do que o plano dá (cortesia, negociação, suporte). Fica registrado na auditoria.
        </p>
        {grants.isLoading ? (
          <StateBlock type="loading" title="Carregando módulos" />
        ) : grants.isError ? (
          <StateBlock
            type="error"
            title="Não foi possível carregar"
            description={`${grants.error.message}. Confira se supabase/admin_tools_hardening.sql foi aplicado.`}
          />
        ) : (
          <div className="divide-y rounded-lg border">
            {(grants.data ?? []).map((g) => (
              <label key={g.module_key} className="flex items-center gap-3 px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={g.granted}
                  disabled={setGrant.isPending || !org}
                  onChange={(event) =>
                    org && setGrant.mutate({ orgId: org.id, moduleKey: g.module_key, granted: event.target.checked })
                  }
                />
                <span className="flex-1">{moduleLabel[g.module_key] ?? g.module_key}</span>
                {g.granted ? <Badge variant="outline">Liberado</Badge> : null}
              </label>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function OrganizationsTab() {
  const organizations = useAdminOrganizations(true)
  const extendTrial = useAdminExtendTrial()
  const [search, setSearch] = useState("")
  const [grantsFor, setGrantsFor] = useState<AdminOrganization | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [phase, setPhase] = useState("")

  function askExtend(org: AdminOrganization) {
    const raw = window.prompt(`Estender o teste de ${org.trade_name || org.name} por quantos dias?`, "7")
    if (raw === null) return
    const days = Number(raw)
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      window.alert("Informe um número de 1 a 365.")
      return
    }
    const note = window.prompt("Motivo (fica na auditoria):", "") ?? undefined
    extendTrial.mutate({ orgId: org.id, days, note: note?.trim() || undefined })
  }

  const list = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (organizations.data ?? []).filter((org) =>
      phase && org.phase !== phase
        ? false
        : !q
        ? true
        : [org.name, org.trade_name, org.document, org.owner_name, org.owner_email, org.contact_email, org.phone]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(q)
    )
  }, [organizations.data, search, phase])

  const phaseOptions = useMemo(() => {
    const counts = new Map<OrgPhase, number>()
    for (const org of organizations.data ?? []) if (org.phase) counts.set(org.phase, (counts.get(org.phase) ?? 0) + 1)
    return [
      { value: "", label: "Todas as situações" },
      ...[...counts.entries()].map(([value, n]) => ({ value, label: `${phaseLabel[value]} (${n})` })),
    ]
  }, [organizations.data])

  return (
    <>
    <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Empresas</CardTitle>
          <div className="flex flex-col gap-2 sm:flex-row">
          <Select aria-label="Filtrar por situação" className="w-56" value={phase} onValueChange={setPhase} options={phaseOptions} />
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="w-full pl-9 sm:w-72"
              placeholder="Nome, CNPJ, dono, e-mail..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          </div>
        </div>
        <div className="pt-2 text-xs text-muted-foreground">
          Ordenadas pelo vencimento mais próximo. Exibindo {list.length} de {organizations.data?.length ?? 0}.
        </div>
      </CardHeader>
      <CardContent>
        {organizations.isLoading ? (
          <StateBlock type="loading" title="Carregando empresas" />
        ) : organizations.isError ? (
          <StateBlock type="error" title="Erro ao carregar empresas" description={organizations.error.message} />
        ) : list.length === 0 ? (
          <StateBlock title="Nenhuma empresa encontrada" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="px-4 py-3 font-medium">Empresa</th>
                  <th className="px-4 py-3 font-medium">Responsável</th>
                  <th className="px-4 py-3 font-medium">Plano</th>
                  <th className="px-4 py-3 font-medium">Vencimento</th>
                  <th className="px-4 py-3 font-medium">Exclusão</th>
                  <th className="px-4 py-3 font-medium">Uso</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {list.map((org) => (
                  <tr key={org.id} className="border-b last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800">
                    <td className="px-4 py-3">
                      <button type="button" className="text-left" onClick={() => setDetailId(org.id)}>
                        <div className="font-medium hover:underline">{org.trade_name || org.name}</div>
                      </button>
                      <div className="text-xs text-muted-foreground">
                        {org.document ?? "Sem documento"} · desde {formatDateBR(org.created_at)}
                      </div>
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {org.phase ? <Pill tone={phaseTone[org.phase]}>{phaseLabel[org.phase]}</Pill> : null}
                        <span className="text-[11px] text-muted-foreground">Último acesso: {relativeTime(org.last_seen_at)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium">{org.contact_name ?? org.owner_name ?? "-"}</div>
                      <div className="text-muted-foreground">
                        {[org.phone, org.contact_email ?? org.owner_email].filter(Boolean).join(" · ") || "-"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="capitalize">{org.plan ?? "-"}</div>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {org.status ? <Badge variant="secondary">{subscriptionStatusLabel[org.status]}</Badge> : null}
                        {org.legacy_until ? <Badge variant="outline">Transição até {formatDateBR(org.legacy_until)}</Badge> : null}
                        {org.proofs_waiting > 0 ? <Badge>{org.proofs_waiting} comprovante(s)</Badge> : null}
                      </div>
                    </td>
                    <td className={cn("px-4 py-3 text-xs", dueTone(org.days_to_due))}>
                      <div>{formatDateBR(org.due_at)}</div>
                      {org.days_to_due != null ? (
                        <div>{org.days_to_due < 0 ? `Venceu há ${-org.days_to_due} dia(s)` : `Em ${org.days_to_due} dia(s)`}</div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {(() => {
                        const at = purgeDate(org)
                        if (!at) return <span className="text-muted-foreground">—</span>
                        const soon = new Date(at).getTime() - Date.now() < 3 * 86400000
                        return (
                          <span className={soon ? "text-red-700 dark:text-red-300" : "text-muted-foreground"}>{formatDateBR(at)}</span>
                        )
                      })()}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div>{org.users} usuário(s)</div>
                      <div className="text-muted-foreground">{org.branches ?? 0} filial(is) · {org.employees ?? 0} func.</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button type="button" size="sm" variant="outline" onClick={() => setDetailId(org.id)}>
                          Ficha
                        </Button>
                        {canExtendTrial(org) ? (
                          <Button type="button" size="sm" variant="outline" disabled={extendTrial.isPending} onClick={() => askExtend(org)}>
                            Estender teste
                          </Button>
                        ) : null}
                        <Button type="button" size="sm" variant="outline" onClick={() => setGrantsFor(org)}>
                          Módulos
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ModuleGrantsDialog org={grantsFor} onClose={() => setGrantsFor(null)} />
        <OrganizationDetailDialog orgId={detailId} onClose={() => setDetailId(null)} />
        <p className="pt-3 text-xs text-muted-foreground">
          Teste não convertido é excluído {PURGE_AFTER_DAYS} dias após o fim do teste (rotina diária às 03:00). “Estender teste” adia a exclusão.
        </p>
      </CardContent>
    </Card>
    <DeletedOrganizationsCard />
    </>
  )
}

function DeletedOrganizationsCard() {
  const deleted = useAdminDeletedOrganizations(true)
  const list = deleted.data ?? []
  return (
    <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
      <CardHeader>
        <CardTitle>Empresas excluídas</CardTitle>
      </CardHeader>
      <CardContent>
        {deleted.isLoading ? (
          <StateBlock type="loading" title="Carregando" />
        ) : deleted.isError ? (
          <StateBlock type="error" title="Erro ao carregar" description={deleted.error.message} />
        ) : list.length === 0 ? (
          <StateBlock title="Nenhuma empresa excluída" description="Testes não convertidos aparecem aqui depois da exclusão." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="px-4 py-3 font-medium">Empresa</th>
                  <th className="px-4 py-3 font-medium">Dono</th>
                  <th className="px-4 py-3 font-medium">Fim do teste</th>
                  <th className="px-4 py-3 font-medium">Excluída em</th>
                </tr>
              </thead>
              <tbody>
                {list.map((d) => (
                  <tr key={d.id} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      <div className="font-medium">{d.name ?? "-"}</div>
                      <div className="text-xs text-muted-foreground">{d.document ?? "Sem documento"}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{d.owner_email ?? "-"}</td>
                    <td className="px-4 py-3 text-xs">{formatDateBR(d.trial_ended_at)}</td>
                    <td className="px-4 py-3 text-xs">{formatDateTimeBR(d.deleted_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function PlanPriceRow({ plan }: { plan: PlanCatalogItem }) {
  const setPrice = useAdminSetPlanPrice()
  const [value, setValue] = useState(plan.price_cents != null ? (plan.price_cents / 100).toFixed(2).replace(".", ",") : "")

  function save() {
    const cents = Math.round(Number(value.replace(/\./g, "").replace(",", ".")) * 100)
    if (!Number.isFinite(cents) || cents <= 0) {
      window.alert("Informe um preço maior que zero.")
      return
    }
    setPrice.mutate({ plan: plan.plan, priceCents: cents })
  }

  return (
    <div className="grid items-end gap-2 sm:grid-cols-[1fr_160px_auto]">
      <div className="text-sm">
        <div className="font-medium">{plan.label}</div>
        <div className="text-xs text-muted-foreground">Atual: {centsToBRL(plan.price_cents)} /mês</div>
      </div>
      <label className="space-y-1 text-sm">
        <span className="text-xs text-muted-foreground">Novo preço (R$)</span>
        <Input inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
      <Button type="button" variant="outline" disabled={setPrice.isPending} onClick={save}>
        Salvar
      </Button>
    </div>
  )
}

function SettingsTab() {
  const catalog = usePlanCatalog()
  const settings = usePaymentSettings()
  const updateSettings = useAdminUpdatePaymentSettings()
  const [form, setForm] = useState({ pix_key: "", pix_name: "", pix_city: "", support_phone: "" })
  const [loaded, setLoaded] = useState(false)

  if (!loaded && settings.isSuccess) {
    setLoaded(true)
    setForm({
      pix_key: settings.data?.pix_key ?? "",
      pix_name: settings.data?.pix_name ?? "",
      pix_city: settings.data?.pix_city ?? "",
      support_phone: settings.data?.support_phone ?? "",
    })
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    updateSettings.mutate(form)
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
        <CardHeader>
          <CardTitle>Preço dos planos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {catalog.isLoading ? (
            <StateBlock type="loading" title="Carregando planos" />
          ) : catalog.isError ? (
            <StateBlock type="error" title="Erro ao carregar planos" description={catalog.error.message} />
          ) : (
            (catalog.data ?? []).map((plan) => <PlanPriceRow key={plan.plan} plan={plan} />)
          )}
          <p className="text-xs text-muted-foreground">
            O novo preço vale para os próximos pagamentos gerados. Pagamentos em aberto mantêm o valor original.
          </p>
        </CardContent>
      </Card>

      <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
        <CardHeader>
          <CardTitle>Recebimento por PIX</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="space-y-3" onSubmit={handleSubmit}>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Chave PIX</span>
              <Input
                value={form.pix_key}
                onChange={(event) => setForm((current) => ({ ...current, pix_key: event.target.value }))}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Nome do recebedor</span>
                <Input
                  maxLength={25}
                  value={form.pix_name}
                  onChange={(event) => setForm((current) => ({ ...current, pix_name: event.target.value }))}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Cidade</span>
                <Input
                  maxLength={15}
                  value={form.pix_city}
                  onChange={(event) => setForm((current) => ({ ...current, pix_city: event.target.value }))}
                />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Telefone do suporte</span>
              <Input
                value={form.support_phone}
                onChange={(event) => setForm((current) => ({ ...current, support_phone: event.target.value }))}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              Nome e cidade entram no código PIX sem acento (limite de 25 e 15 letras).
            </p>
            <div className="flex justify-end">
              <Button type="submit" disabled={updateSettings.isPending || settings.isLoading}>
                {updateSettings.isPending ? "Salvando..." : "Salvar dados do PIX"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

const tabs: Array<{ slug: string; label: string; icon: LucideIcon; render: () => ReactNode }> = [
  { slug: "", label: "Visão geral", icon: LayoutDashboard, render: () => <OverviewTab /> },
  { slug: "tempo-real", label: "Tempo real", icon: Activity, render: () => <LiveTab /> },
  { slug: "empresas", label: "Empresas", icon: Building2, render: () => <OrganizationsTab /> },
  { slug: "testes", label: "Testes grátis", icon: Hourglass, render: () => <TrialsTab /> },
  { slug: "financeiro", label: "Financeiro", icon: Wallet, render: () => <FinanceTab /> },
  { slug: "comprovantes", label: "Comprovantes", icon: FileClock, render: () => <PaymentsTab /> },
  { slug: "relatorios", label: "Relatórios", icon: BarChart3, render: () => <ReportsTab /> },
  { slug: "auditoria", label: "Auditoria", icon: ScrollText, render: () => <AuditTab /> },
  { slug: "comunicados", label: "Comunicados", icon: Megaphone, render: () => <AnnouncementsTab /> },
  { slug: "configuracoes", label: "Preços e PIX", icon: Settings2, render: () => <SettingsTab /> },
]

export function PlatformAdminPage() {
  const platformAdmin = useIsPlatformAdmin()
  const { tab: slug = "" } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const payments = useAdminPaymentRequests(Boolean(platformAdmin.data), "proof_sent")
  const waiting = payments.data?.length ?? 0
  const current = tabs.find((t) => t.slug === slug)

  if (platformAdmin.isLoading) {
    return (
      <div className="p-6">
        <StateBlock type="loading" title="Verificando acesso" />
      </div>
    )
  }

  if (!platformAdmin.data) {
    return (
      <>
        <PageHeader large title="Admin da plataforma" />
        <div className="p-6">
          <StateBlock title="Acesso restrito" description="Esta área é exclusiva da equipe Ostrian." />
        </div>
      </>
    )
  }

  if (!current) return <Navigate to="/app/platform" replace />

  function refresh() {
    void queryClient.invalidateQueries({
      predicate: (query) => {
        const key = String(query.queryKey[0] ?? "")
        return key.startsWith("platform-") || key.startsWith("admin-")
      },
    })
  }

  return (
    <>
      <PageHeader
        large
        title="Admin da plataforma"
        description="Clientes, testes, receita, comprovantes, comunicados e auditoria da Ostrian."
        action={
          <Button variant="outline" size="icon" type="button" aria-label="Atualizar" onClick={refresh}>
            <RefreshCw className="size-4" />
          </Button>
        }
      />

      <div className="space-y-6 p-6">
        <nav
          aria-label="Seções da administração"
          className="mx-auto flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg border bg-[color:var(--bg-surface)] p-1 shadow-sm"
        >
          {tabs.map(({ slug: tabSlug, label, icon: Icon }) => {
            const active = tabSlug === current.slug
            return (
              <Button
                key={tabSlug || "index"}
                type="button"
                size="sm"
                variant={active ? "default" : "ghost"}
                aria-current={active ? "page" : undefined}
                className="h-8 shrink-0 rounded-md px-3 text-xs"
                onClick={() => void navigate(tabSlug ? `/app/platform/${tabSlug}` : "/app/platform")}
              >
                <Icon className="size-3.5" />
                {label}
                {tabSlug === "comprovantes" && waiting > 0 ? (
                  <span className="rounded-full bg-red-500 px-1.5 text-[10px] font-semibold text-white">{waiting}</span>
                ) : null}
              </Button>
            )
          })}
        </nav>

        {current.render()}
      </div>
    </>
  )
}
