import { CalendarClock, Landmark, TrendingUp, Wallet } from "lucide-react"

import { StateBlock } from "@/components/shared/StateBlock"
import { DataTable, MetricGrid, SectionCard, cellClass, rowClass } from "@/features/erp/ui"
import { Pill } from "@/features/reports/reportKit"
import { usePlatformFinance } from "@/hooks/usePlatform"
import { formatDateBR, formatDateTimeBR } from "@/lib/format"

import { centsToBRL, paymentStatusLabel } from "../../billing/billingLabels"
import { MonthlyBars } from "../platformUi"

export function FinanceTab() {
  const finance = usePlatformFinance()

  if (finance.isLoading) return <StateBlock type="loading" title="Carregando financeiro" />
  if (finance.isError) return <StateBlock type="error" title="Erro ao carregar" description={finance.error.message} />
  const f = finance.data
  if (!f) return null

  const overdueTotal = f.overdue.reduce((sum, item) => sum + (item.price_cents ?? 0), 0)

  return (
    <div className="space-y-4">
      <MetricGrid
        metrics={[
          {
            title: "Receita mensal (MRR)",
            value: centsToBRL(f.mrr_cents),
            detail: `${f.active_count} empresa(s) pagante(s)`,
            icon: <TrendingUp />,
          },
          f.revenue_12m_cents != null
            ? { title: "Recebido em 12 meses", value: centsToBRL(f.revenue_12m_cents), detail: "Pagamentos aprovados nos últimos 12 meses", icon: <Wallet /> }
            : { title: "Recebido no ano", value: centsToBRL(f.revenue_year_cents), detail: "Pagamentos aprovados desde 1º de janeiro", icon: <Wallet /> },
          { title: "Recebido desde o início", value: centsToBRL(f.revenue_total_cents), detail: "Todos os pagamentos aprovados", icon: <Landmark /> },
          {
            title: "Em atraso",
            value: centsToBRL(overdueTotal),
            detail: `${f.overdue.length} empresa(s) com mensalidade vencida`,
            icon: <CalendarClock />,
            tone: f.overdue.length > 0 ? "danger" : "",
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <MonthlyBars
          title="Recebido por mês"
          seriesName="Recebido"
          data={f.months.map((m) => ({ month: m.month, value: m.revenue_cents }))}
          format={(value) => centsToBRL(value)}
        />
        <MonthlyBars
          title="Novas empresas pagantes por mês"
          seriesName="Novas pagantes"
          data={f.months.map((m) => ({ month: m.month, value: m.new_paying }))}
          format={(value) => String(value)}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Vencimentos dos próximos 30 dias">
          {f.upcoming.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhum vencimento próximo</p>
          ) : (
            <DataTable head={["Empresa", "Plano", "Valor", "Vence em"]}>
              {f.upcoming.map((item) => (
                <tr key={item.id} className={rowClass}>
                  <td className={`${cellClass} font-medium`}>{item.name}</td>
                  <td className={`${cellClass} capitalize`}>{item.plan}</td>
                  <td className={cellClass}>{centsToBRL(item.price_cents)}</td>
                  <td className={cellClass}>{formatDateBR(item.due_at)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </SectionCard>

        <SectionCard title="Mensalidades vencidas">
          {f.overdue.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma mensalidade vencida</p>
          ) : (
            <DataTable head={["Empresa", "Plano", "Valor", "Atraso"]}>
              {f.overdue.map((item) => (
                <tr key={item.id} className={rowClass}>
                  <td className={`${cellClass} font-medium`}>{item.name}</td>
                  <td className={`${cellClass} capitalize`}>{item.plan}</td>
                  <td className={cellClass}>{centsToBRL(item.price_cents)}</td>
                  <td className={cellClass}>
                    <Pill tone="danger">{item.days_late} dia(s)</Pill>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Pagamentos em aberto">
          {f.open_requests.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhum pagamento em aberto</p>
          ) : (
            <DataTable head={["Empresa", "Valor", "Situação", "Gerado"]}>
              {f.open_requests.map((item) => (
                <tr key={item.id} className={rowClass}>
                  <td className={cellClass}>
                    <div className="font-medium">{item.name}</div>
                    <div className="text-xs capitalize text-muted-foreground">{item.plan}</div>
                  </td>
                  <td className={cellClass}>{centsToBRL(item.amount_cents)}</td>
                  <td className={cellClass}>
                    <Pill tone={item.status === "proof_sent" ? "warning" : "neutral"}>
                      {paymentStatusLabel[item.status as keyof typeof paymentStatusLabel] ?? item.status}
                    </Pill>
                  </td>
                  <td className={`${cellClass} text-xs text-muted-foreground`}>{formatDateTimeBR(item.created_at)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </SectionCard>

        <SectionCard title="Últimos pagamentos aprovados">
          {f.recent_payments.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhum pagamento aprovado ainda</p>
          ) : (
            <DataTable head={["Empresa", "Valor", "Período", "Aprovado em"]}>
              {f.recent_payments.map((item) => (
                <tr key={item.id} className={rowClass}>
                  <td className={cellClass}>
                    <div className="font-medium">{item.name}</div>
                    <div className="text-xs capitalize text-muted-foreground">{item.plan}</div>
                  </td>
                  <td className={cellClass}>{centsToBRL(item.amount_cents)}</td>
                  <td className={cellClass}>{item.period_days} dias</td>
                  <td className={`${cellClass} text-xs text-muted-foreground`}>{formatDateTimeBR(item.reviewed_at)}</td>
                </tr>
              ))}
            </DataTable>
          )}
        </SectionCard>
      </div>
    </div>
  )
}
