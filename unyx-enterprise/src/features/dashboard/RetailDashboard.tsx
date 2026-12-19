// Painel da loja (Atacado/Varejo): vendas do período com comparação, atacado x varejo, margem,
// mais vendidos, vendedores e meta, clientes, estoque e grade, financeiro, pedidos e compras.
// Usa as mesmas buscas dos Relatórios e do ERP; as contas ficam em retailDashboardMath.ts.

import { useMemo, useState, type ReactNode } from "react"
import {
  AlertTriangle,
  BadgePercent,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Grid3x3,
  Landmark,
  Package,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  Tags,
  Target,
  Truck,
  Undo2,
  Users,
  Wallet,
} from "lucide-react"
import { Link } from "react-router-dom"
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

import { useAuth } from "@/app/providers/auth-context"
import { PageHeader } from "@/components/shared/PageHeader"
import { Button } from "@/components/ui/button"
import { EmptyLine, Panel } from "@/features/dashboard/DashboardPanel"
import {
  PERIOD_TABS,
  buildRetailDashboard,
  dashboardRange,
  delta,
  type PeriodKey,
  type RetailDashboardData,
  type StockRow,
} from "@/features/dashboard/retailDashboardMath"
import { MetricGrid, Notice, ViewTabs, type Metric } from "@/features/erp/ui"
import { localDateKey } from "@/features/operational/utils"
import { Pill } from "@/features/reports/reportKit"
import { useReportQuery } from "@/features/reports/useReportQuery"
import { usePayables, usePurchaseOrders, useQuotes, useSellerGoals } from "@/hooks/useErp"
import { formatCurrency, formatDateBR } from "@/lib/format"
import { canAccessUser, type PermissionKey } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import {
  listReportOpenReceivables,
  listReportProducts,
  listReportSaleReturns,
  listReportSales,
  listReportVariants,
} from "@/services/reportsApi"
import { useAppStore } from "@/store/useAppStore"

const money = (value: number) => formatCurrency(Number.isFinite(value) ? value : 0)
const pct = (value: number | null, digits = 1) => (value == null ? "—" : `${value.toFixed(digits).replace(".", ",")}%`)
const units = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function deltaText(current: number, previous: number, prevLabel: string) {
  const d = delta(current, previous)
  if (d == null) return `Sem base para comparar com ${prevLabel}`
  const sign = d > 0 ? "+" : ""
  return `${sign}${d.toFixed(0)}% em relação a ${prevLabel}`
}

function deltaTone(current: number, previous: number): Metric["tone"] {
  const d = delta(current, previous)
  if (d == null) return ""
  return d >= 0 ? "success" : "danger"
}

/** Barra horizontal simples: rótulo, valor e participação no total. */
function ShareBars({ rows, total, color = "bg-[color:var(--primary)]" }: { rows: Array<{ key: string; label: ReactNode; value: number; right?: ReactNode }>; total: number; color?: string }) {
  return (
    <ul className="space-y-2">
      {rows.map((row) => {
        const share = total ? (row.value / total) * 100 : 0
        return (
          <li key={row.key} className="text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-medium text-[color:var(--text-primary)]">{row.label}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {row.right ?? money(row.value)} · {pct(share, 0)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className={cn("h-full rounded-full", color)} style={{ width: `${Math.min(share, 100)}%` }} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function MiniTable({ head, children }: { head: Array<{ label: string; right?: boolean }>; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            {head.map((h) => (
              <th key={h.label} className={cn("whitespace-nowrap px-2 py-1.5 font-medium", h.right && "text-right")}>
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

const td = "px-2 py-1.5"
const tdRight = "whitespace-nowrap px-2 py-1.5 text-right tabular-nums"

// ---------------------------------------------------------------- blocos

function SalesChart({ data, isToday }: { data: RetailDashboardData; isToday: boolean }) {
  const hasWholesale = data.series.some((row) => row.wholesale > 0)
  if (!data.series.some((row) => row.retail || row.wholesale)) return <EmptyLine>Nenhuma venda no período.</EmptyLine>
  return (
    <div className="h-60">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data.series} margin={{ left: 4, right: 4, top: 4 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-soft, #e2e8f0)" />
          <XAxis
            dataKey="label"
            tickFormatter={(value: string) => (isToday ? value : formatDateBR(value).slice(0, 5))}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "currentColor" }}
            minTickGap={12}
          />
          <YAxis
            tickFormatter={(value: number) => (value >= 1000 ? `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)} mil` : String(value))}
            tickLine={false}
            axisLine={false}
            width={52}
            tick={{ fontSize: 11, fill: "currentColor" }}
          />
          <Tooltip
            cursor={{ fill: "rgba(148,163,184,0.15)" }}
            labelFormatter={(value) => (isToday ? String(value) : formatDateBR(String(value)))}
            formatter={(value, name) => [money(Number(value)), String(name)]}
            contentStyle={{ fontSize: 12, borderRadius: 8 }}
          />
          {hasWholesale ? <Legend wrapperStyle={{ fontSize: 11 }} /> : null}
          <Bar dataKey="retail" name="Varejo" stackId="v" fill="#2563eb" maxBarSize={28} />
          {hasWholesale ? <Bar dataKey="wholesale" name="Atacado" stackId="v" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={28} /> : null}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function AttentionList({ data }: { data: RetailDashboardData }) {
  if (data.attention.length === 0) {
    return (
      <p className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="size-4" /> Nada pendente: crédito, estoque, compras e contas em dia.
      </p>
    )
  }
  return (
    <ul className="space-y-1.5">
      {data.attention.map((item) => (
        <li key={item.key}>
          <Link
            to={item.to}
            className={cn(
              "flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800",
              item.tone === "danger" ? "border-red-200 dark:border-red-500/30" : "border-amber-200 dark:border-amber-500/30"
            )}
          >
            <AlertTriangle className={cn("mt-0.5 size-3.5 shrink-0", item.tone === "danger" ? "text-red-600" : "text-amber-600")} />
            <span className="text-[color:var(--text-primary)]">{item.text}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function ChannelTable({ data }: { data: RetailDashboardData }) {
  const total = data.totals.revenue
  return (
    <MiniTable head={[{ label: "Canal" }, { label: "Faturado", right: true }, { label: "Vendas", right: true }, { label: "Ticket", right: true }, { label: "Margem", right: true }]}>
      {data.channels.map((row) => (
        <tr key={row.channel} className="border-b last:border-0">
          <td className={td}>
            <span className="font-medium">{row.label}</span>{" "}
            <span className="text-muted-foreground">{pct(total ? (row.revenue / total) * 100 : null, 0)}</span>
          </td>
          <td className={tdRight}>{money(row.revenue)}</td>
          <td className={tdRight}>{row.count}</td>
          <td className={tdRight}>{row.count ? money(row.ticket) : "—"}</td>
          <td className={tdRight}>{pct(row.margin)}</td>
        </tr>
      ))}
    </MiniTable>
  )
}

function SellersBlock({ data }: { data: RetailDashboardData }) {
  if (data.sellers.length === 0) return <EmptyLine>Nenhuma venda no período.</EmptyLine>
  return (
    <div className="space-y-3">
      {data.monthGoal > 0 ? (
        <div className="rounded-lg border p-2.5 text-xs">
          <div className="flex justify-between">
            <span className="font-medium">Meta da loja no mês</span>
            <span className="tabular-nums">
              {money(data.monthRevenue)} de {money(data.monthGoal)}
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className={cn("h-full rounded-full", data.monthRevenue >= data.monthGoal ? "bg-emerald-500" : "bg-[color:var(--primary)]")}
              style={{ width: `${Math.min((data.monthRevenue / data.monthGoal) * 100, 100)}%` }}
            />
          </div>
        </div>
      ) : null}
      <MiniTable head={[{ label: "Vendedor" }, { label: "No período", right: true }, { label: "Vendas", right: true }, { label: "Meta do mês", right: true }]}>
        {data.sellers.slice(0, 8).map((row) => (
          <tr key={row.id} className="border-b last:border-0">
            <td className={cn(td, "font-medium")}>{row.name}</td>
            <td className={tdRight}>{money(row.revenue)}</td>
            <td className={tdRight}>{row.count}</td>
            <td className={tdRight}>{row.goal ? pct((row.month / row.goal) * 100, 0) : "—"}</td>
          </tr>
        ))}
      </MiniTable>
    </div>
  )
}

function TopProducts({ data }: { data: RetailDashboardData }) {
  if (data.topProducts.length === 0) return <EmptyLine>Nenhum item vendido no período.</EmptyLine>
  return (
    <MiniTable head={[{ label: "Produto" }, { label: "Qtd.", right: true }, { label: "Faturado", right: true }, { label: "Margem", right: true }]}>
      {data.topProducts.slice(0, 10).map((row, index) => (
        <tr key={row.key} className="border-b last:border-0">
          <td className={td}>
            <span className="mr-1.5 text-muted-foreground">{index + 1}.</span>
            <span className="font-medium">{row.name}</span>
          </td>
          <td className={tdRight}>{units(row.units)}</td>
          <td className={tdRight}>{money(row.revenue)}</td>
          <td className={tdRight}>{pct(row.margin, 0)}</td>
        </tr>
      ))}
    </MiniTable>
  )
}

function TopCustomers({ data }: { data: RetailDashboardData }) {
  if (data.topCustomers.length === 0) return <EmptyLine>Nenhuma venda com cliente identificado no período.</EmptyLine>
  return (
    <MiniTable head={[{ label: "Cliente" }, { label: "Compras", right: true }, { label: "Total", right: true }, { label: "Última", right: true }]}>
      {data.topCustomers.slice(0, 8).map((row) => (
        <tr key={row.id} className="border-b last:border-0">
          <td className={td}>
            <span className="font-medium">{row.name}</span> {row.wholesale ? <Pill tone="neutral">Atacado</Pill> : null}
          </td>
          <td className={tdRight}>{row.count}</td>
          <td className={tdRight}>{money(row.revenue)}</td>
          <td className={tdRight}>{formatDateBR(localDateKey(new Date(row.last))).slice(0, 5)}</td>
        </tr>
      ))}
    </MiniTable>
  )
}

function StockList({ title, rows, render, empty }: { title: string; rows: StockRow[]; render: (row: StockRow) => ReactNode; empty: string }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {title} {rows.length ? `(${rows.length})` : ""}
      </p>
      {rows.length === 0 ? (
        <EmptyLine>{empty}</EmptyLine>
      ) : (
        <ul className="space-y-0.5 text-xs">
          {rows.slice(0, 5).map((row) => (
            <li key={row.id} className="flex justify-between gap-2">
              <span className="truncate">{row.name}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{render(row)}</span>
            </li>
          ))}
          {rows.length > 5 ? <li className="text-muted-foreground">e mais {rows.length - 5}</li> : null}
        </ul>
      )}
    </div>
  )
}

function StockBlock({ data, seeCost }: { data: RetailDashboardData; seeCost: boolean }) {
  const { stock } = data
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 text-xs">
        {seeCost ? (
          <div className="rounded-lg border p-2">
            <p className="text-muted-foreground">Estoque a custo</p>
            <p className="text-sm font-semibold tabular-nums">{money(stock.cost)}</p>
          </div>
        ) : null}
        <div className="rounded-lg border p-2">
          <p className="text-muted-foreground">Estoque a preço de venda</p>
          <p className="text-sm font-semibold tabular-nums">{money(stock.retail)}</p>
        </div>
        <div className={cn("rounded-lg border p-2", !seeCost && "col-span-1")}>
          <p className="text-muted-foreground">Peças em estoque</p>
          <p className="text-sm font-semibold tabular-nums">{units(stock.units)}</p>
        </div>
        <div className="rounded-lg border p-2">
          <p className="text-muted-foreground">Produtos ativos</p>
          <p className="text-sm font-semibold tabular-nums">{stock.products}</p>
        </div>
      </div>
      <StockList
        title="Zerados"
        rows={stock.zeroed}
        empty="Nenhum produto zerado."
        render={(row) => (row.perDay > 0 ? `vende ${units(row.perDay)}/dia` : "sem venda em 30 dias")}
      />
      <StockList
        title="Acabando"
        rows={stock.ending}
        empty="Nada acabando nos próximos 10 dias."
        render={(row) => `${units(row.stock)} un · ${row.coverDays != null ? `${Math.floor(row.coverDays)} dias` : `mín. ${units(row.minStock)}`}`}
      />
      <StockList title="Parados (sem venda em 30 dias)" rows={stock.stuck} empty="Todos os produtos com estoque venderam." render={(row) => `${units(row.stock)} un`} />
    </div>
  )
}

function GridOutBlock({ data }: { data: RetailDashboardData }) {
  const rows = data.stock.gridOut
  if (rows.length === 0) return <EmptyLine>Nenhum tamanho ou cor que vende está esgotado.</EmptyLine>
  return (
    <MiniTable head={[{ label: "Produto" }, { label: "Tamanho / cor" }, { label: "Vendeu em 30 dias", right: true }]}>
      {rows.slice(0, 8).map((row) => (
        <tr key={row.id} className="border-b last:border-0">
          <td className={cn(td, "font-medium")}>{row.name}</td>
          <td className={td}>{row.cell}</td>
          <td className={tdRight}>{units(row.sold)}</td>
        </tr>
      ))}
    </MiniTable>
  )
}

function FinanceBlock({ data }: { data: RetailDashboardData }) {
  const f = data.finance
  const box = (label: string, value: number, tone?: "danger" | "warning", detail?: string) => (
    <div className={cn("rounded-lg border p-2", tone === "danger" && value > 0 && "border-red-200 dark:border-red-500/30", tone === "warning" && value > 0 && "border-amber-200 dark:border-amber-500/30")}>
      <p className="text-muted-foreground">{label}</p>
      <p className={cn("text-sm font-semibold tabular-nums", tone === "danger" && value > 0 && "text-red-700 dark:text-red-300")}>{money(value)}</p>
      {detail ? <p className="text-[11px] text-muted-foreground">{detail}</p> : null}
    </div>
  )
  return (
    <div className="space-y-3 text-xs">
      <div>
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">A receber (crediário)</p>
        <div className="grid grid-cols-3 gap-2">
          {box("Em aberto", f.receivableOpen)}
          {box("Vencido", f.receivableOverdue, "danger", f.receivableOverdueCount ? plural(f.receivableOverdueCount, "parcela", "parcelas") : undefined)}
          {box("Próx. 7 dias", f.receivableSoon, "warning")}
        </div>
        {f.debtors.length ? (
          <ul className="mt-1.5 space-y-0.5">
            {f.debtors.slice(0, 3).map((d) => (
              <li key={d.name} className="flex justify-between gap-2">
                <span className="truncate">{d.name}</span>
                <span className="shrink-0 tabular-nums text-red-700 dark:text-red-300">
                  {money(d.amount)} · desde {formatDateBR(d.oldest).slice(0, 5)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div>
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">A pagar</p>
        <div className="grid grid-cols-3 gap-2">
          {box("Em aberto", f.payableOpen)}
          {box("Vencido", f.payableOverdue, "danger", f.payableOverdueCount ? plural(f.payableOverdueCount, "conta", "contas") : undefined)}
          {box("Próx. 7 dias", f.payableSoon, "warning")}
        </div>
        {f.payableSoonList.length ? (
          <ul className="mt-1.5 space-y-0.5">
            {f.payableSoonList.slice(0, 4).map((p) => (
              <li key={p.id} className="flex justify-between gap-2">
                <span className="truncate">{p.suppliers?.name ?? p.description}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {money(Number(p.amount))} · {formatDateBR(p.due_date).slice(0, 5)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}

function OrdersBlock({ data }: { data: RetailDashboardData }) {
  const o = data.orders
  return (
    <div className="space-y-3 text-xs">
      <ul className="space-y-1">
        {o.stages.map((stage) => (
          <li key={stage.status} className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5">
            <span className="font-medium">{stage.label}</span>
            <span className="tabular-nums text-muted-foreground">
              {stage.count ? `${stage.count} · ${money(stage.value)}` : "—"}
            </span>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border p-2">
          <p className="text-muted-foreground">Orçamentos em aberto</p>
          <p className="text-sm font-semibold tabular-nums">{o.quotesOpen ? `${o.quotesOpen} · ${money(o.quotesOpenValue)}` : "—"}</p>
        </div>
        <div className="rounded-lg border p-2">
          <p className="text-muted-foreground">Viraram pedido no período</p>
          <p className="text-sm font-semibold tabular-nums">{o.periodQuotes ? `${o.converted} de ${o.periodQuotes}` : "—"}</p>
        </div>
      </div>
    </div>
  )
}

function PurchasesBlock({ data }: { data: RetailDashboardData }) {
  const p = data.purchases
  const row = (po: RetailDashboardData["purchases"]["late"][number], late: boolean) => (
    <li key={po.id} className="flex justify-between gap-2">
      <span className="truncate">
        Nº {po.number} · {po.suppliers?.name ?? "Fornecedor"}
      </span>
      <span className={cn("shrink-0 tabular-nums", late ? "text-red-700 dark:text-red-300" : "text-muted-foreground")}>
        {po.expected_date ? `${late ? "era " : ""}${formatDateBR(po.expected_date).slice(0, 5)}` : "sem data"}
      </span>
    </li>
  )
  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border p-2">
          <p className="text-muted-foreground">A chegar</p>
          <p className="text-sm font-semibold tabular-nums">{p.open ? `${p.open} · ${money(p.openValue)}` : "—"}</p>
        </div>
        <div className="rounded-lg border p-2">
          <p className="text-muted-foreground">Rascunhos</p>
          <p className="text-sm font-semibold tabular-nums">{p.drafts || "—"}</p>
        </div>
      </div>
      {p.late.length || p.next.length ? (
        <ul className="space-y-0.5">
          {p.late.map((po) => row(po, true))}
          {p.next.slice(0, Math.max(0, 5 - p.late.length)).map((po) => row(po, false))}
        </ul>
      ) : (
        <EmptyLine>Nenhuma compra enviada ao fornecedor.</EmptyLine>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- tela

export function RetailDashboard() {
  const { profile } = useAuth()
  const branchId = useAppStore((state) => state.selectedBranchId)
  const [periodKey, setPeriodKey] = useState<PeriodKey>("7d")
  const today = localDateKey(new Date())
  const range = useMemo(() => dashboardRange(periodKey, today), [periodKey, today])

  const can = (perm: PermissionKey) => (profile ? canAccessUser(profile, perm) : false)
  const seeMoney = can("reports") || can("pos_sales")
  const seeFinance = can("reports")

  const sales = useReportQuery("dashboard-sales", { from: range.loadFrom, to: range.to }, listReportSales, { enabled: seeMoney })
  const products = useReportQuery("products", null, listReportProducts)
  const variants = useReportQuery("variants", null, listReportVariants)
  const returns = useReportQuery("sale-returns", { from: range.from, to: range.to }, listReportSaleReturns, { enabled: seeMoney })
  const receivables = useReportQuery("open-receivables", null, listReportOpenReceivables, { enabled: seeFinance })
  const payables = usePayables()
  const quotes = useQuotes()
  const purchaseOrders = usePurchaseOrders()
  const goals = useSellerGoals(range.monthStart)

  const data = useMemo(
    () =>
      buildRetailDashboard({
        range,
        today,
        sales: sales.data ?? [],
        products: products.data ?? [],
        variants: variants.data ?? [],
        openReceivables: seeFinance ? receivables.data ?? [] : [],
        payables: seeFinance ? payables.data ?? [] : [],
        quotes: quotes.data ?? [],
        purchaseOrders: purchaseOrders.data ?? [],
        returns: returns.data ?? [],
        goals: goals.data ?? [],
        branchId: branchId ?? null,
      }),
    [range, today, sales.data, products.data, variants.data, receivables.data, payables.data, quotes.data, purchaseOrders.data, returns.data, goals.data, branchId, seeFinance]
  )

  if (!profile) return null
  const loading = sales.isLoading || products.isLoading
  const failed = [sales, products, variants, quotes].find((q) => q.isError)
  const dash = (value: ReactNode) => (loading ? "…" : value)
  const { totals, previous } = data

  function refresh() {
    void Promise.all([sales.refetch(), products.refetch(), variants.refetch(), returns.refetch(), receivables.refetch(), payables.refetch(), quotes.refetch(), purchaseOrders.refetch(), goals.refetch()])
  }

  const metrics: Metric[] = seeMoney
    ? [
        { title: "Faturamento", value: dash(money(totals.revenue)), detail: deltaText(totals.revenue, previous.revenue, range.prevLabel), icon: <Wallet />, tone: deltaTone(totals.revenue, previous.revenue) },
        { title: "Vendas", value: dash(totals.count), detail: deltaText(totals.count, previous.count, range.prevLabel), icon: <ReceiptText />, tone: deltaTone(totals.count, previous.count) },
        { title: "Ticket médio", value: dash(totals.count ? money(totals.ticket) : "—"), detail: deltaText(totals.ticket, previous.ticket, range.prevLabel), icon: <ShoppingBag /> },
        {
          title: "Lucro bruto",
          value: dash(data.margin == null ? "—" : `${money(data.profit)} · ${pct(data.margin)}`),
          detail:
            data.marginCoverage < 0.999 && totals.revenue
              ? `Margem de ${pct(data.marginCoverage * 100, 0)} das vendas: há itens sem custo no cadastro`
              : "Venda menos o custo das peças vendidas",
          icon: <BadgePercent />,
        },
        { title: "Atacado", value: dash(pct(totals.revenue ? (totals.wholesale / totals.revenue) * 100 : null, 0)), detail: `${money(totals.wholesale)} vendidos no atacado ${range.label}`, icon: <Boxes /> },
        { title: "Peças vendidas", value: dash(units(totals.units)), detail: `${totals.count ? units(totals.units / totals.count) : 0} peças por venda · descontos de ${money(totals.discounts)}`, icon: <Package /> },
        ...(seeFinance
          ? [{
              title: "A receber vencido",
              value: dash(money(data.finance.receivableOverdue)),
              detail: `${money(data.finance.receivableOpen)} em aberto no crediário`,
              icon: <CreditCard />,
              tone: data.finance.receivableOverdue > 0 ? ("danger" as const) : ("" as const),
            }]
          : []),
        { title: "Pedidos em aberto", value: dash(data.orders.openCount), detail: `${money(data.orders.openValue)} entre crédito, separação e faturamento`, icon: <ClipboardList />, tone: data.orders.stages[0].count ? "warning" : "" },
      ]
    : [
        { title: "Pedidos em aberto", value: data.orders.openCount, detail: "Entre crédito, separação e faturamento", icon: <ClipboardList /> },
        { title: "Produtos zerados", value: data.stock.zeroed.length, detail: "Sem estoque agora", icon: <Package /> },
        { title: "Acabando", value: data.stock.ending.length, detail: "Acabam em até 10 dias", icon: <Boxes /> },
        { title: "Compras a chegar", value: data.purchases.open, detail: `${data.purchases.late.length} atrasadas`, icon: <Truck /> },
      ]

  return (
    <>
      <PageHeader
        large
        title="Painel da loja"
        description={`Vendas, atacado e varejo, estoque, pedidos e contas: ${range.label}, comparado com ${range.prevLabel}.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ViewTabs tabs={PERIOD_TABS} value={periodKey} onChange={setPeriodKey} />
            <Button type="button" variant="outline" size="sm" onClick={refresh}>
              <RefreshCw className="size-3.5" />
              Atualizar
            </Button>
          </div>
        }
      />

      <div className="space-y-3 p-4 sm:p-6">
        {failed ? <Notice tone="danger">Não foi possível carregar parte do painel: {failed.error?.message}</Notice> : null}

        <MetricGrid metrics={metrics} />

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          {seeMoney ? (
            <Panel
              title={periodKey === "today" ? "Vendas por hora" : "Vendas por dia"}
              icon={BarChart3}
              hint={totals.count ? `${money(totals.revenue)} em ${plural(totals.count, "venda", "vendas")}` : undefined}
              link={{ to: "/app/reports", label: "Relatórios" }}
            >
              {loading ? <EmptyLine>Carregando…</EmptyLine> : <SalesChart data={data} isToday={periodKey === "today"} />}
            </Panel>
          ) : null}
          <Panel title="Precisa de atenção" icon={AlertTriangle} hint={data.attention.length ? String(data.attention.length) : undefined}>
            {loading ? <EmptyLine>Carregando…</EmptyLine> : <AttentionList data={data} />}
          </Panel>
        </div>

        {seeMoney ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <Panel title="Atacado x Varejo" icon={Boxes} link={{ to: "/app/reports", label: "Detalhe" }}>
              {loading ? <EmptyLine>Carregando…</EmptyLine> : <ChannelTable data={data} />}
            </Panel>
            <Panel title="Formas de pagamento" icon={CreditCard}>
              {data.payments.length === 0 ? (
                <EmptyLine>Nenhum pagamento no período.</EmptyLine>
              ) : (
                <ShareBars rows={data.payments.map((p) => ({ key: p.method, label: p.label, value: p.amount }))} total={totals.revenue} />
              )}
            </Panel>
            <Panel title="Vendedores" icon={Target} link={{ to: "/app/commercial", label: "Metas" }}>
              <SellersBlock data={data} />
            </Panel>
          </div>
        ) : null}

        {seeMoney ? (
          <div className="grid gap-3 lg:grid-cols-2">
            <Panel title="Mais vendidos" icon={Tags} hint={range.label} link={{ to: "/app/reports", label: "Curva ABC" }}>
              <TopProducts data={data} />
            </Panel>
            <div className="grid gap-3">
              <Panel title="Categorias" icon={Package}>
                {data.categories.length === 0 ? (
                  <EmptyLine>Nenhum item vendido no período.</EmptyLine>
                ) : (
                  <ShareBars rows={data.categories.slice(0, 6).map((c) => ({ key: c.name, label: c.name, value: c.revenue }))} total={data.categories.reduce((s, c) => s + c.revenue, 0)} color="bg-emerald-500" />
                )}
              </Panel>
              <Panel
                title="Clientes que mais compraram"
                icon={Users}
                hint={totals.revenue ? `${pct(data.identifiedShare * 100, 0)} das vendas com cliente` : undefined}
                link={{ to: "/app/customers", label: "Clientes" }}
              >
                <TopCustomers data={data} />
              </Panel>
            </div>
          </div>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Panel title="Estoque" icon={Package} link={{ to: "/app/purchases", label: "Reposição" }}>
            {products.isLoading ? <EmptyLine>Carregando…</EmptyLine> : <StockBlock data={data} seeCost={seeMoney} />}
          </Panel>
          <div className="grid content-start gap-3">
            <Panel title="Grade esgotada" icon={Grid3x3} hint="tamanhos e cores que vendiam" link={{ to: "/app/pos/products", label: "Produtos" }}>
              <GridOutBlock data={data} />
            </Panel>
            <Panel title="Pedidos de venda" icon={ClipboardList} link={{ to: "/app/commercial", label: "Abrir pedidos" }}>
              <OrdersBlock data={data} />
            </Panel>
          </div>
          <div className="grid content-start gap-3">
            {seeFinance ? (
              <Panel title="Contas" icon={Landmark} link={{ to: "/app/finance", label: "Financeiro" }}>
                <FinanceBlock data={data} />
              </Panel>
            ) : null}
            <Panel title="Compras" icon={Truck} link={{ to: "/app/purchases", label: "Compras" }}>
              <PurchasesBlock data={data} />
            </Panel>
            {seeMoney ? (
              <Panel title="Devoluções e trocas" icon={Undo2} hint={range.label}>
                {data.returns.count === 0 ? (
                  <EmptyLine>Nenhuma devolução no período.</EmptyLine>
                ) : (
                  <p className="text-xs">
                    {plural(data.returns.count, "devolução", "devoluções")} ({plural(data.returns.exchanges, "troca", "trocas")}) · {money(data.returns.refunded)} devolvidos ao cliente ·{" "}
                    {pct(totals.revenue ? (data.returns.refunded / totals.revenue) * 100 : null)} do faturamento
                  </p>
                )}
              </Panel>
            ) : null}
          </div>
        </div>
      </div>
    </>
  )
}
