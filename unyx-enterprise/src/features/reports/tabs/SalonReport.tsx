import { useMemo } from "react"
import { Armchair, Ban, Clock, HandCoins, Receipt, Timer, UserRound, Users } from "lucide-react"

import { MetricGrid } from "@/features/erp/ui"
import { Pill, ReportState, ReportTable } from "@/features/reports/reportKit"
import { csvMoney, money, percent } from "@/features/reports/reportMath"
import { useReportQuery, type ReportPeriod } from "@/features/reports/useReportQuery"
import { displayName } from "@/features/restaurant/menuOptions"
import { buildSalonReport, LATE_MINUTES, minutesLabel } from "@/features/restaurant/salonReport"
import { formatDateTimeBR } from "@/lib/format"
import { listReportTableOrders } from "@/services/reportsApi"

const STATION = { kitchen: "Cozinha", bar: "Bar", none: "Direto" } as const

const csvMinutes = (value: number | null) => (value == null ? "" : Math.round(value))

export default function SalonReport({ period }: { period: ReportPeriod }) {
  const orders = useReportQuery("table-orders", period, listReportTableOrders)
  const report = useMemo(() => buildSalonReport(orders.data ?? []), [orders.data])

  return (
    <ReportState queries={[orders]}>
      {() => (
        <div className="space-y-4">
          <MetricGrid
            metrics={[
              { title: "Comandas fechadas", value: report.closed, detail: `${report.cancelledOrders} canceladas`, icon: <Armchair /> },
              { title: "Faturamento", value: money(report.revenue), detail: "Total cobrado nas comandas fechadas", icon: <Receipt /> },
              { title: "Ticket médio", value: money(report.ticket), detail: "Por comanda", icon: <HandCoins /> },
              { title: "Por pessoa", value: money(report.perGuest), detail: `${report.guests} pessoas atendidas`, icon: <Users /> },
              { title: "Taxa de serviço", value: money(report.fees), detail: "Soma da taxa nas comandas fechadas", icon: <UserRound /> },
              { title: "Permanência média", value: minutesLabel(report.stay), detail: "Da abertura ao fechamento da conta", icon: <Clock /> },
              {
                title: "Preparo médio (cozinha)",
                value: minutesLabel(report.stations.find((s) => s.station === "kitchen")?.total ?? null),
                detail: "Do pedido até ficar pronto",
                icon: <Timer />,
              },
              {
                title: "Itens cancelados",
                value: report.cancelledItems,
                detail: money(report.cancelledValue),
                icon: <Ban />,
                tone: report.cancelledItems ? "warning" : "",
              },
            ]}
          />

          <ReportTable
            title="Tempo de preparo"
            filename="preparo-por-estacao"
            rows={report.stations}
            rowKey={(row) => row.station}
            empty="Nenhum item marcado como pronto na cozinha ou no bar no período"
            columns={[
              { key: "station", label: "Onde", value: (row) => STATION[row.station] },
              { key: "count", label: "Itens prontos", value: (row) => row.count, align: "right" },
              { key: "wait", label: "Espera até iniciar", value: (row) => csvMinutes(row.wait), render: (row) => minutesLabel(row.wait), align: "right" },
              { key: "prep", label: "Preparo", value: (row) => csvMinutes(row.prep), render: (row) => minutesLabel(row.prep), align: "right" },
              { key: "total", label: "Pedido → pronto", value: (row) => csvMinutes(row.total), render: (row) => minutesLabel(row.total), align: "right" },
              {
                key: "late",
                label: `Acima de ${LATE_MINUTES} min`,
                value: (row) => row.late,
                render: (row) =>
                  row.late ? <Pill tone="warning">{`${row.late} (${percent(row.late, row.count)})`}</Pill> : "0",
                align: "right",
              },
            ]}
          />

          <ReportTable
            title="Garçons"
            filename="garcons"
            rows={report.waiters}
            rowKey={(row) => row.name}
            columns={[
              { key: "name", label: "Quem abriu a comanda", value: (row) => row.name },
              { key: "orders", label: "Comandas", value: (row) => row.orders, align: "right" },
              { key: "guests", label: "Pessoas", value: (row) => row.guests, align: "right" },
              { key: "revenue", label: "Faturamento", value: (row) => csvMoney(row.revenue), render: (row) => money(row.revenue), align: "right" },
              { key: "ticket", label: "Ticket médio", value: (row) => csvMoney(row.ticket), render: (row) => money(row.ticket), align: "right" },
              { key: "fees", label: "Taxa de serviço", value: (row) => csvMoney(row.fees), render: (row) => money(row.fees), align: "right" },
              {
                key: "cancelled",
                label: "Itens cancelados",
                value: (row) => row.cancelled,
                render: (row) => (row.cancelled ? <Pill tone="warning">{row.cancelled}</Pill> : "0"),
                align: "right",
              },
            ]}
          />

          <ReportTable
            title="Pratos e bebidas"
            filename="pratos"
            rows={report.dishes}
            rowKey={(row) => row.name}
            columns={[
              { key: "name", label: "Item", value: (row) => row.name },
              { key: "station", label: "Onde", value: (row) => STATION[row.station] },
              { key: "quantity", label: "Qtd.", value: (row) => row.quantity, align: "right" },
              { key: "revenue", label: "Valor", value: (row) => csvMoney(row.revenue), render: (row) => money(row.revenue), align: "right" },
              { key: "total", label: "Preparo médio", value: (row) => csvMinutes(row.total), render: (row) => minutesLabel(row.total), align: "right" },
              { key: "late", label: `Acima de ${LATE_MINUTES} min`, value: (row) => row.late, align: "right" },
            ]}
          />

          <ReportTable
            title="Movimento por horário"
            filename="movimento-por-horario"
            rows={report.hours}
            rowKey={(row) => String(row.hour)}
            columns={[
              { key: "hour", label: "Mesa aberta entre", value: (row) => `${String(row.hour).padStart(2, "0")}h e ${String(row.hour + 1).padStart(2, "0")}h` },
              { key: "orders", label: "Comandas", value: (row) => row.orders, align: "right" },
              { key: "guests", label: "Pessoas", value: (row) => row.guests, align: "right" },
              { key: "revenue", label: "Faturamento", value: (row) => csvMoney(row.revenue), render: (row) => money(row.revenue), align: "right" },
            ]}
          />

          <ReportTable
            title="Itens cancelados"
            filename="itens-cancelados"
            rows={report.cancellations}
            rowKey={(row) => row.id}
            empty="Nenhum item cancelado no período"
            columns={[
              { key: "when", label: "Lançado em", value: (row) => formatDateTimeBR(row.created_at) },
              { key: "order", label: "Comanda", value: (row) => (row.order ? `${row.order.label} #${row.order.code}` : "—") },
              { key: "item", label: "Item", value: (row) => `${row.quantity}× ${displayName(row.product_name, row.options)}` },
              { key: "value", label: "Valor", value: (row) => csvMoney(row.quantity * row.unit_price), render: (row) => money(row.quantity * row.unit_price), align: "right" },
              { key: "reason", label: "Motivo", value: (row) => row.cancel_reason ?? "" },
              { key: "by", label: "Lançado por", value: (row) => row.added_by_name ?? "" },
            ]}
          />
        </div>
      )}
    </ReportState>
  )
}
