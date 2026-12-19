import { useMemo } from "react"
import { Ban, Percent, Receipt, ShoppingCart, TrendingUp, Undo2 } from "lucide-react"

import { MetricGrid } from "@/features/erp/ui"
import { DailyBars } from "@/features/reports/DailyBars"
import { label, paymentMethodLabel, saleStatusLabel } from "@/features/reports/labels"
import { Pill, ReportState, ReportTable } from "@/features/reports/reportKit"
import { csvMoney, dayOf, groupRows, money, percent, fillDays, priceTableOf } from "@/features/reports/reportMath"
import { useReportQuery, type ReportPeriod } from "@/features/reports/useReportQuery"
import { formatDateTimeBR } from "@/lib/format"
import {
  listReportProducts,
  listReportSaleReturns,
  listReportSales,
  listReportVariants,
  type ReportSale,
} from "@/services/reportsApi"

const OK_SALE = "completed"

export default function SalesReport({ period }: { period: ReportPeriod }) {
  const sales = useReportQuery("sales", period, listReportSales)
  const products = useReportQuery("products", null, listReportProducts)
  const variants = useReportQuery("variants", null, listReportVariants)
  const returns = useReportQuery("sale-returns", period, listReportSaleReturns)

  return (
    <ReportState queries={[sales, products, variants, returns]}>
      {() => (
        <SalesContent
          period={period}
          sales={sales.data ?? []}
          products={products.data ?? []}
          variants={variants.data ?? []}
          returns={returns.data ?? []}
        />
      )}
    </ReportState>
  )
}

function SalesContent({
  period,
  sales,
  products,
  variants,
  returns,
}: {
  period: ReportPeriod
  sales: ReportSale[]
  products: Awaited<ReturnType<typeof listReportProducts>>
  variants: Awaited<ReturnType<typeof listReportVariants>>
  returns: Awaited<ReturnType<typeof listReportSaleReturns>>
}) {
  const data = useMemo(() => {
    const done = sales.filter((sale) => sale.status === OK_SALE)
    const revenue = done.reduce((sum, sale) => sum + Number(sale.total_amount), 0)
    const discounts = done.reduce((sum, sale) => sum + Number(sale.discount_amount), 0)
    const cancelled = sales.filter((sale) => sale.status === "cancelled" || sale.status === "refunded")
    const returned = returns.reduce((sum, row) => sum + Number(row.refund_amount), 0)

    const perDay = new Map<string, number>()
    for (const sale of done) {
      const day = dayOf(sale.sold_at)
      perDay.set(day, (perDay.get(day) ?? 0) + Number(sale.total_amount))
    }

    const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0, total: 0 }))
    for (const sale of done) {
      const row = byHour[new Date(sale.sold_at).getHours()]
      row.count += 1
      row.total += Number(sale.total_amount)
    }

    const groupSales = (key: (sale: ReportSale) => string) =>
      groupRows(
        sales,
        key,
        (sale) => ({ name: key(sale), count: 0, total: 0, discounts: 0, cancelled: 0, cancelledAmount: 0, _id: sale.id }),
        (acc, sale) => {
          if (sale.status === OK_SALE) {
            acc.count += 1
            acc.total += Number(sale.total_amount)
            acc.discounts += Number(sale.discount_amount)
          } else if (sale.status === "cancelled" || sale.status === "refunded") {
            acc.cancelled += 1
            acc.cancelledAmount += Number(sale.total_amount)
          }
        }
      ).sort((a, b) => b.total - a.total)

    const byOperator = groupSales((sale) => sale.user_profiles?.name ?? "Sem operador")
    const byRegister = groupSales((sale) => sale.operational_posts?.name ?? "Sem caixa")

    const payments = groupRows(
      done.flatMap((sale) => (sale.sale_payments ?? []).filter((payment) => payment.status !== "cancelled")),
      (payment) => payment.method,
      (payment) => ({ method: payment.method, count: 0, amount: 0, change: 0 }),
      (acc, payment) => {
        acc.count += 1
        acc.amount += Number(payment.amount)
        acc.change += Number(payment.change_amount ?? 0)
      }
    ).sort((a, b) => b.amount - a.amount)
    const paymentsTotal = payments.reduce((sum, row) => sum + row.amount - row.change, 0)

    // Produtos: custo pela variante (se houver) ou pelo produto.
    const productById = new Map(products.map((product) => [product.id, product]))
    const variantById = new Map(variants.map((variant) => [variant.id, variant]))
    const items = groupRows(
      done.flatMap((sale) => sale.sale_items ?? []),
      (item) => `${item.product_id ?? item.product_name}|${item.variant_id ?? ""}`,
      (item) => {
        const product = item.product_id ? productById.get(item.product_id) : undefined
        const variant = item.variant_id ? variantById.get(item.variant_id) : undefined
        const unitCost = variant?.cost_price ?? product?.cost_price ?? null
        return {
          key: `${item.product_id ?? item.product_name}|${item.variant_id ?? ""}`,
          name: variant ? `${item.product_name} · ${variant.name}` : item.product_name,
          category: product?.category || "Sem categoria",
          unitCost: unitCost == null ? null : Number(unitCost),
          quantity: 0,
          revenue: 0,
          cost: 0,
          abc: "C" as "A" | "B" | "C",
        }
      },
      (acc, item) => {
        acc.quantity += Number(item.quantity)
        acc.revenue += Number(item.total_amount)
        if (acc.unitCost != null) acc.cost += acc.unitCost * Number(item.quantity)
      }
    ).sort((a, b) => b.revenue - a.revenue)
    const itemsRevenue = items.reduce((sum, item) => sum + item.revenue, 0)
    let cumulative = 0
    for (const item of items) {
      cumulative += item.revenue
      const share = itemsRevenue ? cumulative / itemsRevenue : 1
      item.abc = share <= 0.8 ? "A" : share <= 0.95 ? "B" : "C"
    }

    const categories = groupRows(
      items,
      (item) => item.category,
      (item) => ({ name: item.category, quantity: 0, revenue: 0, cost: 0, withoutCost: 0 }),
      (acc, item) => {
        acc.quantity += item.quantity
        acc.revenue += item.revenue
        acc.cost += item.cost
        if (item.unitCost == null) acc.withoutCost += 1
      }
    ).sort((a, b) => b.revenue - a.revenue)

    // Canal (varejo/atacado) e tabela de preço da venda, com custo e margem pelos itens.
    const saleCost = (sale: ReportSale) => {
      let cost = 0
      let missing = false
      for (const item of sale.sale_items ?? []) {
        const product = item.product_id ? productById.get(item.product_id) : undefined
        const variant = item.variant_id ? variantById.get(item.variant_id) : undefined
        const unitCost = variant?.cost_price ?? product?.cost_price ?? null
        if (unitCost == null) missing = true
        else cost += Number(unitCost) * Number(item.quantity)
      }
      return { cost, missing }
    }
    const groupMargin = (key: (sale: ReportSale) => string) =>
      groupRows(
        done,
        key,
        (sale) => ({ name: key(sale), count: 0, total: 0, discounts: 0, cost: 0, missingCost: 0, customers: new Set<string>() }),
        (acc, sale) => {
          const { cost, missing } = saleCost(sale)
          acc.count += 1
          acc.total += Number(sale.total_amount)
          acc.discounts += Number(sale.discount_amount)
          acc.cost += cost
          if (missing) acc.missingCost += 1
          if (sale.customer_id) acc.customers.add(sale.customer_id)
        }
      ).sort((a, b) => b.total - a.total)
    const byChannel = groupMargin((sale) => (sale.sale_channel === "wholesale" ? "Atacado" : "Varejo"))
    const byTable = groupMargin((sale) => priceTableOf(sale.notes) ?? "Preço de cadastro")
    const hasWholesale = done.some((sale) => sale.sale_channel === "wholesale")
    const hasTables = done.some((sale) => priceTableOf(sale.notes) != null)

    const exceptions = sales
      .filter((sale) => sale.status !== OK_SALE || Number(sale.discount_amount) > 0)
      .filter((sale) => sale.status !== "draft")
      .sort((a, b) => b.sold_at.localeCompare(a.sold_at))

    return {
      done,
      revenue,
      discounts,
      cancelled,
      returned,
      perDay,
      byHour: byHour.filter((row) => row.count > 0),
      byOperator,
      byRegister,
      payments,
      paymentsTotal,
      items,
      categories,
      exceptions,
      byChannel,
      byTable,
      hasWholesale,
      hasTables,
      missingCost: items.filter((item) => item.unitCost == null).length,
    }
  }, [products, returns, sales, variants])

  const ticket = data.done.length ? data.revenue / data.done.length : 0
  const groupColumns = (first: string) => [
    { key: "name", label: first, value: (row: (typeof data.byOperator)[number]) => row.name },
    { key: "count", label: "Vendas", align: "right" as const, value: (row: (typeof data.byOperator)[number]) => row.count },
    {
      key: "total",
      label: "Faturamento",
      align: "right" as const,
      value: (row: (typeof data.byOperator)[number]) => csvMoney(row.total),
      render: (row: (typeof data.byOperator)[number]) => money(row.total),
    },
    {
      key: "ticket",
      label: "Ticket médio",
      align: "right" as const,
      value: (row: (typeof data.byOperator)[number]) => csvMoney(row.count ? row.total / row.count : 0),
      render: (row: (typeof data.byOperator)[number]) => money(row.count ? row.total / row.count : 0),
    },
    {
      key: "discounts",
      label: "Descontos",
      align: "right" as const,
      value: (row: (typeof data.byOperator)[number]) => csvMoney(row.discounts),
      render: (row: (typeof data.byOperator)[number]) => money(row.discounts),
    },
    { key: "cancelled", label: "Cancelamentos", align: "right" as const, value: (row: (typeof data.byOperator)[number]) => row.cancelled },
  ]

  type MarginRow = (typeof data.byChannel)[number]
  const marginColumns = (first: string) => [
    { key: "name", label: first, value: (row: MarginRow) => row.name },
    { key: "count", label: "Vendas", align: "right" as const, value: (row: MarginRow) => row.count },
    { key: "customers", label: "Clientes", align: "right" as const, value: (row: MarginRow) => row.customers.size },
    { key: "total", label: "Faturamento", align: "right" as const, value: (row: MarginRow) => csvMoney(row.total), render: (row: MarginRow) => money(row.total) },
    { key: "share", label: "% fat.", align: "right" as const, value: (row: MarginRow) => percent(row.total, data.revenue) },
    {
      key: "ticket",
      label: "Ticket médio",
      align: "right" as const,
      value: (row: MarginRow) => csvMoney(row.count ? row.total / row.count : 0),
      render: (row: MarginRow) => money(row.count ? row.total / row.count : 0),
    },
    {
      key: "margin",
      label: "Margem",
      align: "right" as const,
      value: (row: MarginRow) => (row.total ? percent(row.total - row.cost, row.total) : ""),
      render: (row: MarginRow) => (
        <span title={row.missingCost ? `${row.missingCost} venda(s) com item sem custo` : undefined}>
          {row.total ? percent(row.total - row.cost, row.total) : "—"}
          {row.missingCost ? " *" : ""}
        </span>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <MetricGrid
        metrics={[
          { title: "Faturamento", value: money(data.revenue), detail: "Soma das vendas concluídas", icon: <TrendingUp /> },
          { title: "Vendas", value: data.done.length, detail: "Vendas concluídas", icon: <ShoppingCart /> },
          { title: "Ticket médio", value: money(ticket), detail: "Faturamento ÷ vendas", icon: <Receipt /> },
          { title: "Descontos", value: money(data.discounts), detail: "Descontos dados nas vendas concluídas", icon: <Percent /> },
          {
            title: "Cancelamentos",
            value: data.cancelled.length,
            detail: "Vendas canceladas ou estornadas",
            icon: <Ban />,
            tone: data.cancelled.length ? "warning" : "",
          },
          { title: "Devoluções e trocas", value: money(data.returned), detail: `${data.done.length ? percent(data.returned, data.revenue) : "—"} do faturamento`, icon: <Undo2 /> },
        ]}
      />

      <DailyBars
        title="Faturamento por dia"
        seriesName="Faturamento"
        data={fillDays(period.from, period.to, data.perDay)}
        format={(value) => money(value)}
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <ReportTable
          title="Vendas por operador (vendedor)"
          filename={`vendas_por_operador_${period.from}_${period.to}`}
          rows={data.byOperator}
          rowKey={(row) => row.name}
          columns={groupColumns("Operador")}
        />
        <ReportTable
          title="Vendas por caixa"
          filename={`vendas_por_caixa_${period.from}_${period.to}`}
          rows={data.byRegister}
          rowKey={(row) => row.name}
          columns={groupColumns("Caixa")}
        />
      </div>

      {data.hasWholesale || data.hasTables ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {data.hasWholesale ? (
            <ReportTable
              title="Vendas por canal"
              filename={`vendas_por_canal_${period.from}_${period.to}`}
              rows={data.byChannel}
              rowKey={(row) => row.name}
              footer="Margem = faturamento − custo dos itens (custo do cadastro)."
              columns={marginColumns("Canal")}
            />
          ) : null}
          {data.hasTables ? (
            <ReportTable
              title="Vendas e margem por tabela de preço"
              filename={`vendas_por_tabela_${period.from}_${period.to}`}
              rows={data.byTable}
              rowKey={(row) => row.name}
              footer="Tabela usada no PDV (do cliente ou do canal). Margem = faturamento − custo dos itens."
              columns={marginColumns("Tabela")}
            />
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <ReportTable
          title="Formas de pagamento"
          filename={`formas_pagamento_${period.from}_${period.to}`}
          rows={data.payments}
          rowKey={(row) => row.method}
          footer="Troco é o valor devolvido ao cliente; a participação usa o valor recebido menos o troco."
          columns={[
            { key: "method", label: "Forma", value: (row) => label(paymentMethodLabel, row.method) },
            { key: "count", label: "Pagamentos", align: "right", value: (row) => row.count },
            { key: "amount", label: "Recebido", align: "right", value: (row) => csvMoney(row.amount), render: (row) => money(row.amount) },
            { key: "change", label: "Troco", align: "right", value: (row) => csvMoney(row.change), render: (row) => money(row.change) },
            { key: "share", label: "Participação", align: "right", value: (row) => percent(row.amount - row.change, data.paymentsTotal) },
          ]}
        />
        <ReportTable
          title="Vendas por hora"
          filename={`vendas_por_hora_${period.from}_${period.to}`}
          rows={data.byHour}
          rowKey={(row) => String(row.hour)}
          pageSize={24}
          columns={[
            { key: "hour", label: "Hora", value: (row) => `${String(row.hour).padStart(2, "0")}h` },
            { key: "count", label: "Vendas", align: "right", value: (row) => row.count },
            { key: "total", label: "Faturamento", align: "right", value: (row) => csvMoney(row.total), render: (row) => money(row.total) },
            { key: "share", label: "% do dia", align: "right", value: (row) => percent(row.total, data.revenue) },
          ]}
        />
      </div>

      <ReportTable
        title="Produtos vendidos — curva ABC e margem"
        filename={`produtos_vendidos_${period.from}_${period.to}`}
        rows={data.items}
        rowKey={(row) => row.key}
        footer={
          <>
            Curva ABC: A = produtos que somam 80% do faturamento, B = os próximos 15%, C = o restante.
            {data.missingCost ? ` ${data.missingCost} produto(s) sem preço de custo no cadastro ficam sem margem.` : ""}
          </>
        }
        columns={[
          { key: "abc", label: "Curva", value: (row) => row.abc, render: (row) => <Pill tone={row.abc === "A" ? "success" : row.abc === "B" ? "warning" : "neutral"}>{row.abc}</Pill> },
          { key: "name", label: "Produto", value: (row) => row.name },
          { key: "category", label: "Categoria", value: (row) => row.category },
          { key: "quantity", label: "Qtd.", align: "right", value: (row) => Number(row.quantity.toFixed(3)) },
          { key: "revenue", label: "Faturamento", align: "right", value: (row) => csvMoney(row.revenue), render: (row) => money(row.revenue) },
          { key: "share", label: "% fat.", align: "right", value: (row) => percent(row.revenue, data.revenue) },
          {
            key: "cost",
            label: "Custo",
            align: "right",
            value: (row) => (row.unitCost == null ? "" : csvMoney(row.cost)),
            render: (row) => (row.unitCost == null ? "—" : money(row.cost)),
          },
          {
            key: "margin",
            label: "Margem",
            align: "right",
            value: (row) => (row.unitCost == null ? "" : csvMoney(row.revenue - row.cost)),
            render: (row) => (row.unitCost == null ? "—" : `${money(row.revenue - row.cost)} (${percent(row.revenue - row.cost, row.revenue)})`),
          },
        ]}
      />

      <ReportTable
        title="Margem por categoria"
        filename={`margem_categoria_${period.from}_${period.to}`}
        rows={data.categories}
        rowKey={(row) => row.name}
        columns={[
          { key: "name", label: "Categoria", value: (row) => row.name },
          { key: "quantity", label: "Qtd.", align: "right", value: (row) => Number(row.quantity.toFixed(3)) },
          { key: "revenue", label: "Faturamento", align: "right", value: (row) => csvMoney(row.revenue), render: (row) => money(row.revenue) },
          { key: "cost", label: "Custo", align: "right", value: (row) => csvMoney(row.cost), render: (row) => money(row.cost) },
          {
            key: "margin",
            label: "Margem",
            align: "right",
            value: (row) => csvMoney(row.revenue - row.cost),
            render: (row) => `${money(row.revenue - row.cost)} (${percent(row.revenue - row.cost, row.revenue)})`,
          },
          { key: "withoutCost", label: "Itens sem custo", align: "right", value: (row) => row.withoutCost },
        ]}
      />

      <ReportTable
        title="Cancelamentos e descontos"
        filename={`cancelamentos_descontos_${period.from}_${period.to}`}
        rows={data.exceptions}
        rowKey={(row) => row.id}
        empty="Nenhuma venda cancelada ou com desconto no período"
        columns={[
          { key: "sold_at", label: "Data", value: (row) => formatDateTimeBR(row.sold_at) },
          { key: "operator", label: "Operador", value: (row) => row.user_profiles?.name ?? "—" },
          { key: "register", label: "Caixa", value: (row) => row.operational_posts?.name ?? "—" },
          { key: "customer", label: "Cliente", value: (row) => row.customers?.name ?? row.customer_name ?? "—" },
          {
            key: "status",
            label: "Situação",
            value: (row) => label(saleStatusLabel, row.status),
            render: (row) => <Pill tone={row.status === OK_SALE ? "neutral" : "danger"}>{label(saleStatusLabel, row.status)}</Pill>,
          },
          { key: "total", label: "Valor", align: "right", value: (row) => csvMoney(Number(row.total_amount)), render: (row) => money(Number(row.total_amount)) },
          { key: "discount", label: "Desconto", align: "right", value: (row) => csvMoney(Number(row.discount_amount)), render: (row) => money(Number(row.discount_amount)) },
          { key: "authorization", label: "Autorizado por", value: (row) => row.manager_authorization ?? "—" },
        ]}
      />

      <ReportTable
        title="Devoluções e trocas"
        filename={`devolucoes_${period.from}_${period.to}`}
        rows={returns}
        rowKey={(row) => row.id}
        empty="Nenhuma devolução ou troca no período"
        columns={[
          { key: "created_at", label: "Data", value: (row) => formatDateTimeBR(row.created_at) },
          { key: "kind", label: "Tipo", value: (row) => (row.kind === "exchange" ? "Troca" : "Devolução") },
          { key: "customer", label: "Cliente", value: (row) => row.customers?.name ?? "—" },
          {
            key: "items",
            label: "Itens",
            value: (row) => (row.sale_return_items ?? []).map((item) => `${item.quantity}× ${item.product_name}`).join("; "),
          },
          { key: "reason", label: "Motivo", value: (row) => row.reason ?? "—" },
          { key: "refund_method", label: "Reembolso", value: (row) => label(paymentMethodLabel, row.refund_method) },
          { key: "refund_amount", label: "Valor", align: "right", value: (row) => csvMoney(Number(row.refund_amount)), render: (row) => money(Number(row.refund_amount)) },
          { key: "restocked", label: "Voltou ao estoque", value: (row) => (row.restocked ? "Sim" : "Não") },
        ]}
      />
    </div>
  )
}
