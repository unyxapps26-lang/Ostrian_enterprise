import { useState } from "react"
import { Link } from "react-router-dom"
import { AlertTriangle, Building2, FileClock, Hourglass, TrendingUp, UserPlus, Wallet } from "lucide-react"

import { StateBlock } from "@/components/shared/StateBlock"
import { DataTable, MetricGrid, SectionCard, cellClass, rowClass } from "@/features/erp/ui"
import { Pill } from "@/features/reports/reportKit"
import { usePlatformOverview } from "@/hooks/usePlatform"
import { formatDateBR } from "@/lib/format"
import type { OrgPhase } from "@/services/platformApi"

import { centsToBRL } from "../../billing/billingLabels"
import { RankBars } from "../platformUi"
import { deltaText, percent, phaseLabel, phaseTone, segmentLabel } from "../platformLabels"
import { OrganizationDetailDialog } from "./OrganizationDetailDialog"

const phaseOrder: OrgPhase[] = ["active", "trial", "overdue", "trial_expired", "suspended", "legacy", "cancelled", "no_subscription"]

export function OverviewTab() {
  const overview = usePlatformOverview()
  const [detailId, setDetailId] = useState<string | null>(null)

  if (overview.isLoading) return <StateBlock type="loading" title="Carregando visão geral" />
  if (overview.isError) return <StateBlock type="error" title="Erro ao carregar" description={overview.error.message} />
  const o = overview.data
  if (!o) return null

  const phases = o.phases ?? {}
  const pending = o.proofs_waiting + o.payments_pending

  return (
    <div className="space-y-4">
      <MetricGrid
        metrics={[
          {
            title: "Empresas clientes",
            value: o.clients_total,
            detail: "Sem contar a empresa interna da Ostrian",
            icon: <Building2 />,
          },
          {
            title: "Pagantes",
            value: phases.active ?? 0,
            detail: `${percent(phases.active ?? 0, o.clients_total)} das empresas`,
            icon: <TrendingUp />,
            tone: "success",
          },
          {
            title: "Em teste",
            value: phases.trial ?? 0,
            detail: `${o.trials_ending.length} terminam nos próximos 7 dias`,
            icon: <Hourglass />,
          },
          {
            title: "Receita mensal (MRR)",
            value: centsToBRL(o.mrr_cents),
            detail: "Soma das mensalidades das empresas pagantes",
            icon: <Wallet />,
          },
          {
            title: "Cadastros em 30 dias",
            value: o.signups_30d,
            detail: `${o.signups_7d} nos últimos 7 dias · ${deltaText(o.signups_30d, o.signups_prev_30d)}`,
            icon: <UserPlus />,
          },
          {
            title: "Recebido no mês",
            value: centsToBRL(o.revenue_month_cents),
            detail: deltaText(o.revenue_month_cents, o.revenue_prev_month_cents),
            icon: <Wallet />,
          },
          {
            title: "Comprovantes a conferir",
            value: o.proofs_waiting,
            detail: `${o.payments_pending} pagamento(s) gerado(s) aguardando o cliente`,
            icon: <FileClock />,
            tone: o.proofs_waiting > 0 ? "warning" : "",
          },
          {
            title: "Conversão de testes",
            value: percent(o.paid_clients, o.trials_ever),
            detail: `${o.paid_clients} de ${o.trials_ever} empresas que testaram já pagaram`,
            icon: <TrendingUp />,
          },
        ]}
      />

      {pending > 0 || o.attention.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">
          <AlertTriangle className="size-4 text-amber-700 dark:text-amber-300" />
          <span className="flex-1">
            {o.proofs_waiting > 0 ? `${o.proofs_waiting} comprovante(s) esperando conferência. ` : ""}
            {o.attention.length > 0 ? `${o.attention.length} empresa(s) com pagamento vencido ou suspensa.` : ""}
          </span>
          {o.proofs_waiting > 0 ? (
            <Link className="font-medium underline" to="/app/platform/comprovantes">
              Conferir agora
            </Link>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Empresas por situação">
          <RankBars
            rows={phaseOrder
              .filter((phase) => (phases[phase] ?? 0) > 0)
              .map((phase) => ({ label: phaseLabel[phase], value: phases[phase] ?? 0 }))}
            emptyText="Nenhuma empresa cliente ainda"
          />
        </SectionCard>

        <SectionCard title="Testes terminando (7 dias)">
          {o.trials_ending.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhum teste termina nos próximos 7 dias</p>
          ) : (
            <ul className="divide-y">
              {o.trials_ending.map((trial) => (
                <li key={trial.id} className="flex items-center gap-2 py-2 text-sm">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setDetailId(trial.id)}>
                    <div className="truncate font-medium hover:underline">{trial.name}</div>
                    <div className="truncate text-xs text-muted-foreground">{trial.owner_email ?? "—"}</div>
                  </button>
                  <Pill tone={trial.days_left <= 2 ? "danger" : "warning"}>
                    {trial.days_left <= 0 ? "Termina hoje" : `${trial.days_left} dia(s)`}
                  </Pill>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      {o.attention.length > 0 ? (
        <SectionCard title="Precisam de atenção">
          <DataTable head={["Empresa", "Situação", "Vencimento", "Exclusão prevista"]}>
            {o.attention.map((item) => (
              <tr key={item.id} className={rowClass}>
                <td className={cellClass}>
                  <button type="button" className="text-left" onClick={() => setDetailId(item.id)}>
                    <div className="font-medium hover:underline">{item.name}</div>
                    <div className="text-xs text-muted-foreground">{item.owner_email ?? "—"}</div>
                  </button>
                </td>
                <td className={cellClass}>
                  <Pill tone={phaseTone[item.phase]}>{phaseLabel[item.phase]}</Pill>
                </td>
                <td className={cellClass}>{formatDateBR(item.due_at)}</td>
                <td className={cellClass}>{formatDateBR(item.delete_at)}</td>
              </tr>
            ))}
          </DataTable>
        </SectionCard>
      ) : null}

      <SectionCard title="Últimos cadastros">
        {o.recent_signups.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Nenhum cadastro ainda</p>
        ) : (
          <DataTable head={["Empresa", "Ramo", "Cadastro", "Situação"]}>
            {o.recent_signups.map((signup) => (
              <tr key={signup.id} className={rowClass}>
                <td className={cellClass}>
                  <button type="button" className="text-left" onClick={() => setDetailId(signup.id)}>
                    <div className="font-medium hover:underline">{signup.name}</div>
                    <div className="text-xs text-muted-foreground">{signup.owner_email ?? "—"}</div>
                  </button>
                </td>
                <td className={cellClass}>{segmentLabel(signup.segment)}</td>
                <td className={cellClass}>{formatDateBR(signup.created_at)}</td>
                <td className={cellClass}>
                  <Pill tone={phaseTone[signup.phase]}>{phaseLabel[signup.phase]}</Pill>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </SectionCard>

      <OrganizationDetailDialog orgId={detailId} onClose={() => setDetailId(null)} />
    </div>
  )
}
