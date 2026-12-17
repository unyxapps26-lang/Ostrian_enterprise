import { useMemo, useState } from "react"
import { Clock, Hourglass, Trash2, UserCheck } from "lucide-react"

import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { DataTable, MetricGrid, SectionCard, ViewTabs, cellClass, rowClass } from "@/features/erp/ui"
import { Pill } from "@/features/reports/reportKit"
import { useAdminExtendTrial, useAdminOrganizations } from "@/hooks/useBilling"
import { formatDateBR } from "@/lib/format"
import type { AdminOrganization } from "@/services/billingApi"

import { PURGE_AFTER_DAYS, canExtendTrial, purgeDate, relativeTime, segmentLabel } from "../platformLabels"
import { OrganizationDetailDialog } from "./OrganizationDetailDialog"

const DAY = 86_400_000

type View = "trial" | "trial_expired"

function daysUntil(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return null
  return Math.ceil((new Date(iso).getTime() - now) / DAY)
}

export function TrialsTab() {
  const organizations = useAdminOrganizations(true)
  const extendTrial = useAdminExtendTrial()
  const [view, setView] = useState<View>("trial")
  const [detailId, setDetailId] = useState<string | null>(null)

  const all = useMemo(() => organizations.data ?? [], [organizations.data])
  const trials = useMemo(() => all.filter((org) => org.phase === "trial"), [all])
  const expired = useMemo(() => all.filter((org) => org.phase === "trial_expired"), [all])
  const toPurge = expired.filter((org) => purgeDate(org)).length
  const endingSoon = trials.filter((org) => (daysUntil(org.trial_ends_at) ?? 99) <= 7).length
  const neverUsed = trials.filter((org) => !org.last_seen_at).length
  const list = view === "trial" ? trials : expired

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

  if (organizations.isLoading) return <StateBlock type="loading" title="Carregando testes" />
  if (organizations.isError)
    return <StateBlock type="error" title="Erro ao carregar" description={organizations.error.message} />

  return (
    <div className="space-y-4">
      <MetricGrid
        metrics={[
          { title: "Em teste", value: trials.length, detail: "Empresas no período grátis", icon: <Hourglass /> },
          {
            title: "Terminam em 7 dias",
            value: endingSoon,
            detail: "Bom momento para entrar em contato",
            icon: <Clock />,
            tone: endingSoon > 0 ? "warning" : "",
          },
          {
            title: "Nunca usaram",
            value: neverUsed,
            detail: "Em teste e sem nenhum acesso registrado",
            icon: <UserCheck />,
          },
          {
            title: "Testes vencidos",
            value: expired.length,
            detail: `${toPurge} será(ão) excluído(s) ${PURGE_AFTER_DAYS} dias após o fim do teste`,
            icon: <Trash2 />,
            tone: toPurge > 0 ? "danger" : "",
          },
        ]}
      />

      <ViewTabs<View>
        tabs={[
          { key: "trial", label: "Em teste", badge: trials.length },
          { key: "trial_expired", label: "Teste vencido", badge: expired.length },
        ]}
        value={view}
        onChange={setView}
      />

      <SectionCard
        title={view === "trial" ? "Empresas em teste" : "Testes vencidos"}
        footer={
          view === "trial"
            ? "Ordenadas pelo fim do teste. “Estender teste” também adia a exclusão."
            : `Sem pagamento, a empresa é excluída ${PURGE_AFTER_DAYS} dias após o fim do teste (rotina diária às 03:00).`
        }
      >
        {list.length === 0 ? (
          <StateBlock title="Nada por aqui" description={view === "trial" ? "Nenhuma empresa em teste." : "Nenhum teste vencido."} />
        ) : (
          <DataTable head={["Empresa", "Ramo", "Fim do teste", "Exclusão", "Uso", { label: "", className: "w-1" }]}>
            {[...list]
              .sort((a, b) => (a.trial_ends_at ?? "").localeCompare(b.trial_ends_at ?? ""))
              .map((org) => {
                const left = daysUntil(org.trial_ends_at)
                const purgeAt = purgeDate(org)
                const purgeLeft = daysUntil(purgeAt)
                return (
                  <tr key={org.id} className={rowClass}>
                    <td className={cellClass}>
                      <button type="button" className="text-left" onClick={() => setDetailId(org.id)}>
                        <div className="font-medium hover:underline">{org.trade_name || org.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {org.owner_email ?? "—"}
                          {org.phone ? ` · ${org.phone}` : ""}
                        </div>
                      </button>
                    </td>
                    <td className={`${cellClass} text-xs`}>{segmentLabel(org.segment)}</td>
                    <td className={cellClass}>
                      <div className="text-xs">{formatDateBR(org.trial_ends_at)}</div>
                      {left != null ? (
                        <Pill tone={left < 0 ? "danger" : left <= 3 ? "warning" : "neutral"}>
                          {left < 0 ? `Venceu há ${-left} dia(s)` : left === 0 ? "Termina hoje" : `${left} dia(s)`}
                        </Pill>
                      ) : null}
                    </td>
                    <td className={`${cellClass} text-xs`}>
                      {purgeAt ? (
                        <span className={purgeLeft != null && purgeLeft <= 3 ? "text-red-700 dark:text-red-300" : "text-muted-foreground"}>
                          {formatDateBR(purgeAt)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground" title="Já pagou, tem comprovante em conferência ou está em transição">
                          Não será excluída
                        </span>
                      )}
                    </td>
                    <td className={`${cellClass} text-xs text-muted-foreground`}>
                      <div>{org.users} usuário(s) · {org.branches ?? 0} filial(is)</div>
                      <div>Último acesso: {relativeTime(org.last_seen_at)}</div>
                    </td>
                    <td className={cellClass}>
                      {canExtendTrial(org) ? (
                        <Button type="button" size="sm" variant="outline" disabled={extendTrial.isPending} onClick={() => askExtend(org)}>
                          Estender teste
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
          </DataTable>
        )}
      </SectionCard>

      <OrganizationDetailDialog orgId={detailId} onClose={() => setDetailId(null)} />
    </div>
  )
}
