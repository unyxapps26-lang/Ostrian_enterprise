import { useState } from "react"
import type { ReactNode } from "react"

import { roleLabel } from "@/app/layout/navConfig"
import { useConfirmDialog } from "@/components/shared/ConfirmDialog"
import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Pill } from "@/features/reports/reportKit"
import { useAdminSetSegment, useOrganizationDetail } from "@/hooks/usePlatform"
import { SEGMENT_LABELS } from "@/lib/segmentConfig"
import { formatDateBR, formatDateTimeBR } from "@/lib/format"

import { centsToBRL, paymentStatusLabel } from "../../billing/billingLabels"
import { auditActionLabel, auditDetailText, phaseLabel, phaseTone, relativeTime, segmentLabel } from "../platformLabels"

function Info({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="truncate text-sm font-medium">{value}</div>
    </div>
  )
}

const segmentOptions = Object.entries(SEGMENT_LABELS).map(([value, label]) => ({ value, label }))

/** Só a equipe Ostrian troca o segmento (o cliente escolhe uma vez, no cadastro). */
function SegmentControl({ orgId, orgName, current }: { orgId: string; orgName: string; current: string | null }) {
  const setSegment = useAdminSetSegment()
  const { confirm, confirmDialog } = useConfirmDialog()
  const [value, setValue] = useState(current ?? "other")
  const [syncedFor, setSyncedFor] = useState(current)
  if (current !== syncedFor) {
    setSyncedFor(current)
    setValue(current ?? "other")
  }

  async function apply() {
    const ok = await confirm({
      title: "Trocar o segmento?",
      description: `${orgName} passa de ${segmentLabel(current)} para ${segmentLabel(value)}. O menu, as telas e as regras de operação mudam na hora para todos os usuários da empresa. Os dados já lançados continuam guardados.`,
      confirmLabel: "Trocar segmento",
    })
    if (ok) setSegment.mutate({ orgId, segment: value })
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed p-3 sm:flex-row sm:items-end">
      <div className="flex-1 space-y-1">
        <div className="text-[11px] text-muted-foreground">Segmento (só a equipe Ostrian pode trocar)</div>
        <Select aria-label="Segmento da empresa" value={value} onValueChange={setValue} options={segmentOptions} />
      </div>
      {value !== current ? (
        <Button type="button" size="sm" disabled={setSegment.isPending} onClick={() => void apply()}>
          Trocar segmento
        </Button>
      ) : null}
      {confirmDialog}
    </div>
  )
}

/** Ficha completa de uma empresa cliente. */
export function OrganizationDetailDialog({ orgId, onClose }: { orgId: string | null; onClose: () => void }) {
  const detail = useOrganizationDetail(orgId)
  const data = detail.data
  const org = data?.organization

  return (
    <Dialog open={Boolean(orgId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{org ? org.trade_name || org.name : "Ficha da empresa"}</DialogTitle>
        </DialogHeader>
        {detail.isLoading ? (
          <StateBlock type="loading" title="Carregando ficha" />
        ) : detail.isError ? (
          <StateBlock type="error" title="Erro ao carregar" description={detail.error.message} />
        ) : !org || !data ? (
          <StateBlock title="Empresa não encontrada" />
        ) : (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={phaseTone[org.phase]}>{phaseLabel[org.phase]}</Pill>
              {org.paid_ever ? <Pill tone="success">Já pagou</Pill> : null}
              <span className="text-xs text-muted-foreground">Último acesso: {relativeTime(org.last_seen_at)}</span>
            </div>

            <SegmentControl orgId={org.id} orgName={org.trade_name || org.name} current={org.segment} />

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Info label="Documento" value={org.document ?? "—"} />
              <Info label="Cliente desde" value={formatDateBR(org.created_at)} />
              <Info label="Plano" value={<span className="capitalize">{org.plan ?? "—"}</span>} />
              <Info label="Mensalidade" value={centsToBRL(org.price_cents)} />
              <Info
                label={org.status === "trial" ? "Fim do teste" : "Vencimento"}
                value={formatDateBR(org.status === "trial" ? org.trial_ends_at : org.current_period_end)}
              />
              <Info label="Dono" value={org.owner_name ?? "—"} />
              <Info label="E-mail do dono" value={org.owner_email ?? "—"} />
              <Info label="Contato de cobrança" value={data.billing_profile?.contact_name ?? "—"} />
              <Info label="Telefone" value={data.billing_profile?.phone ?? "—"} />
              <Info label="E-mail de cobrança" value={data.billing_profile?.email ?? "—"} />
              <Info label="Transição até" value={formatDateBR(org.legacy_until)} />
              {data.delete_at ? (
                <Info
                  label="Exclusão prevista"
                  value={<span className="text-red-700 dark:text-red-300">{formatDateBR(data.delete_at)}</span>}
                />
              ) : null}
            </div>

            <div>
              <div className="mb-2 font-semibold">Uso</div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <Info label="Usuários" value={org.users} />
                <Info label="Filiais" value={org.branches} />
                <Info label="Funcionários" value={org.employees} />
                <Info label="Clientes cadastrados" value={data.usage.customers} />
                <Info label="Produtos" value={data.usage.products} />
              </div>
            </div>

            <div>
              <div className="mb-2 font-semibold">Responsáveis pela conta</div>
              <div className="divide-y rounded-lg border">
                {data.users
                  .filter((user) => user.role === "owner" || user.role === "admin")
                  .map((user) => (
                  <div key={`${user.email}-${user.name}`} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{user.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{user.email}</div>
                    </div>
                    <span className="text-xs text-muted-foreground">{roleLabel[user.role as keyof typeof roleLabel] ?? user.role}</span>
                    {!user.active ? <Pill tone="neutral">Inativo</Pill> : null}
                    <span className="w-24 text-right text-xs text-muted-foreground">{relativeTime(user.last_sign_in_at)}</span>
                  </div>
                ))}
              </div>
              <p className="pt-1 text-xs text-muted-foreground">
                {data.other_users != null
                  ? `Mais ${data.other_users} usuário(s) da equipe da empresa. `
                  : ""}
                Vendas, clientes e pessoas da empresa são dados dela e não aparecem para a equipe Ostrian.
              </p>
            </div>

            <div>
              <div className="mb-2 font-semibold">Filiais</div>
              <div className="flex flex-wrap gap-1.5">
                {data.branches.length === 0 ? <span className="text-xs text-muted-foreground">Nenhuma</span> : null}
                {data.branches.map((branch) => (
                  <Pill key={branch.name} tone={branch.active ? "neutral" : "warning"}>
                    {branch.name}
                    {branch.active ? "" : " (inativa)"}
                  </Pill>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 font-semibold">Pagamentos</div>
              {data.payments.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhum pagamento gerado.</p>
              ) : (
                <div className="divide-y rounded-lg border">
                  {data.payments.map((payment) => (
                    <div key={payment.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <span className="w-28 text-xs text-muted-foreground">{formatDateBR(payment.created_at)}</span>
                      <span className="flex-1 capitalize">
                        {payment.plan} · {payment.period_days} dias
                      </span>
                      <span className="font-medium">{centsToBRL(payment.amount_cents)}</span>
                      <span className="w-40 text-right text-xs text-muted-foreground">
                        {paymentStatusLabel[payment.status as keyof typeof paymentStatusLabel] ?? payment.status}
                        {payment.review_note ? ` · ${payment.review_note}` : ""}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {data.admin_actions.length > 0 ? (
              <div>
                <div className="mb-2 font-semibold">Ações da equipe Ostrian</div>
                <div className="divide-y rounded-lg border">
                  {data.admin_actions.map((action, index) => (
                    <div key={`${action.created_at}-${index}`} className="flex flex-wrap gap-2 px-3 py-2 text-xs">
                      <span className="w-32 text-muted-foreground">{formatDateTimeBR(action.created_at)}</span>
                      <span className="font-medium">{auditActionLabel(action.action)}</span>
                      <span className="text-muted-foreground">
                        {auditDetailText({ action: action.action, details: action.new_value })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
