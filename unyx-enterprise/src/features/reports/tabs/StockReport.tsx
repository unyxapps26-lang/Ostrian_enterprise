import { useMemo } from "react"
import { AlertTriangle, Boxes, CalendarClock, PackageX, Warehouse } from "lucide-react"

import { MetricGrid } from "@/features/erp/ui"
import { label, stockKindLabel } from "@/features/reports/labels"
import { Pill, ReportState, ReportTable } from "@/features/reports/reportKit"
import { csvMoney, groupRows, money } from "@/features/reports/reportMath"
import { useReportQuery, type ReportPeriod } from "@/features/reports/useReportQuery"
import { localDateKey } from "@/features/operational/utils"
import { formatDateBR } from "@/lib/format"
import {
  listReportProducts,
  listReportSales,
  listReportStockLots,
  listReportStockMovements,
  listReportVariants,
} from "@/services/reportsApi"
import { GridReportSection } from "@/features/reports/tabs/GridReportSection"
import type { Product } from "@/types/domain"

const EXPIRY_WINDOW_DAYS = 30
// Saídas que contam para o giro: venda (baixa automática) e saída manual.
const OUTBOUND = new Set(["auto", "out"])

function qty(value: number, unit?: string | null) {
  const text = Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/\.?0+$/, "").replace(".", ",")
  return unit ? `${text} ${unit}` : text
}

type StockRow = Product & { level: "zero" | "low" | "high" | "ok"; value: number | null }

export default function StockReport({ period }: { period: ReportPeriod }) {
  const products = useReportQuery("products", null, listReportProducts)
  const sales = useReportQuery("sales", period, listReportSales)
  const movements = useReportQuery("stock-movements", period, listReportStockMovements)
  const lots = useReportQuery("stock-lots", null, listReportStockLots)
  const variants = useReportQuery("variants", null, listReportVariants)

  const data = useMemo(() => {
    const tracked = (products.data ?? []).filter((product) => product.active && product.track_inventory)
    const rows: StockRow[] = tracked.map((product) => {
      const stock = Number(product.stock_quantity ?? 0)
      const min = product.min_stock_quantity == null ? null : Number(product.min_stock_quantity)
      const max = product.max_stock_quantity == null ? null : Number(product.max_stock_quantity)
      const level = stock <= 0 ? "zero" : min != null && stock < min ? "low" : max != null && max > 0 && stock > max ? "high" : "ok"
      const cost = product.cost_price == null ? null : Number(product.cost_price)
      return { ...product, level, value: cost == null ? null : Math.max(0, stock) * cost }
    })
    const attention = rows
      .filter((row) => row.level !== "ok")
      .sort((a, b) => ["zero", "low", "high"].indexOf(a.level) - ["zero", "low", "high"].indexOf(b.level) || a.name.localeCompare(b.name))
    const stockValue = rows.reduce((sum, row) => sum + (row.value ?? 0), 0)
    const withoutCost = rows.filter((row) => row.value == null).length

    // Vendido no período, por produto.
    const sold = new Map<string, number>()
    for (const sale of sales.data ?? []) {
      if (sale.status !== "completed") continue
      for (const item of sale.sale_items ?? []) {
        if (item.product_id) sold.set(item.product_id, (sold.get(item.product_id) ?? 0) + Number(item.quantity))
      }
    }
    const noSales = (products.data ?? [])
      .filter((product) => product.active && !sold.has(product.id))
      .map((product) => ({ ...product, value: product.cost_price == null ? null : Math.max(0, Number(product.stock_quantity ?? 0)) * Number(product.cost_price) }))
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))

    // Giro: saídas no período ÷ dias = consumo diário; cobertura = estoque ÷ consumo diário.
    const days = Math.max(1, Math.round((new Date(`${period.to}T12:00:00`).getTime() - new Date(`${period.from}T12:00:00`).getTime()) / 86_400_000) + 1)
    const productById = new Map((products.data ?? []).map((product) => [product.id, product]))
    const moves = movements.data ?? []
    const turnover = groupRows(
      moves.filter((move) => OUTBOUND.has(move.kind)),
      (move) => move.product_id,
      (move) => ({ productId: move.product_id, name: move.products?.name ?? productById.get(move.product_id)?.name ?? "Produto", unit: move.products?.unit ?? null, out: 0 }),
      (acc, move) => {
        acc.out += Math.abs(Number(move.quantity))
      }
    )
      .map((row) => {
        const stock = Number(productById.get(row.productId)?.stock_quantity ?? 0)
        const daily = row.out / days
        return { ...row, stock, daily, coverage: daily > 0 ? stock / daily : null }
      })
      .sort((a, b) => b.out - a.out)

    const byKind = groupRows(
      moves,
      (move) => move.kind,
      (move) => ({ kind: move.kind, count: 0, inQty: 0, outQty: 0 }),
      (acc, move) => {
        const value = Number(move.quantity)
        acc.count += 1
        if (value >= 0) acc.inQty += value
        else acc.outQty += -value
      }
    ).sort((a, b) => b.count - a.count)

    const today = localDateKey()
    const limit = new Date()
    limit.setDate(limit.getDate() + EXPIRY_WINDOW_DAYS)
    const limitKey = localDateKey(limit)
    const expiring = (lots.data ?? [])
      .filter((lot) => lot.expires_on && lot.expires_on <= limitKey)
      .map((lot) => ({ ...lot, expired: (lot.expires_on ?? "") < today }))
      .sort((a, b) => (a.expires_on ?? "").localeCompare(b.expires_on ?? ""))

    const special = (products.data ?? [])
      .filter((product) => product.active && (product.perishable || product.controlled_substance || product.prescription_required))
      .sort((a, b) => a.name.localeCompare(b.name))

    return { rows, attention, stockValue, withoutCost, noSales, turnover, byKind, expiring, special, days }
  }, [lots.data, movements.data, period.from, period.to, products.data, sales.data])

  const count = (level: StockRow["level"]) => data.attention.filter((row) => row.level === level).length

  return (
    <ReportState queries={[products, sales, movements, lots, variants]}>
      {() => (
        <div className="space-y-4">
          <MetricGrid
            metrics={[
              {
                title: "Valor em estoque",
                value: money(data.stockValue),
                detail: `Quantidade × custo de ${data.rows.length} produtos com controle de estoque${data.withoutCost ? ` (${data.withoutCost} sem custo)` : ""}`,
                icon: <Warehouse />,
              },
              { title: "Zerados", value: count("zero"), detail: "Estoque zero ou negativo", icon: <PackageX />, tone: count("zero") ? "danger" : "" },
              { title: "Abaixo do mínimo", value: count("low"), detail: "Abaixo do estoque mínimo do cadastro", icon: <AlertTriangle />, tone: count("low") ? "warning" : "" },
              { title: "Acima do máximo", value: count("high"), detail: "Acima do estoque máximo do cadastro", icon: <Boxes /> },
              {
                title: "Lotes vencendo",
                value: data.expiring.length,
                detail: `Vencidos ou vencendo nos próximos ${EXPIRY_WINDOW_DAYS} dias`,
                icon: <CalendarClock />,
                tone: data.expiring.some((lot) => lot.expired) ? "danger" : data.expiring.length ? "warning" : "",
              },
            ]}
          />

          <ReportTable
            title="Estoque fora do ideal"
            filename="estoque_fora_do_ideal"
            rows={data.attention}
            rowKey={(row) => row.id}
            empty="Todos os produtos estão entre o mínimo e o máximo"
            footer="Situação atual do cadastro (não depende do período)."
            columns={[
              {
                key: "level",
                label: "Situação",
                value: (row) => (row.level === "zero" ? "Zerado" : row.level === "low" ? "Abaixo do mínimo" : "Acima do máximo"),
                render: (row) => (
                  <Pill tone={row.level === "zero" ? "danger" : row.level === "low" ? "warning" : "neutral"}>
                    {row.level === "zero" ? "Zerado" : row.level === "low" ? "Abaixo do mínimo" : "Acima do máximo"}
                  </Pill>
                ),
              },
              { key: "name", label: "Produto", value: (row) => row.name },
              { key: "category", label: "Categoria", value: (row) => row.category ?? "—" },
              { key: "stock", label: "Estoque", align: "right", value: (row) => Number(row.stock_quantity ?? 0), render: (row) => qty(Number(row.stock_quantity ?? 0), row.unit) },
              { key: "min", label: "Mínimo", align: "right", value: (row) => row.min_stock_quantity ?? "" },
              { key: "max", label: "Máximo", align: "right", value: (row) => row.max_stock_quantity ?? "" },
              {
                key: "toBuy",
                label: "Repor até o mínimo",
                align: "right",
                value: (row) => (row.min_stock_quantity == null ? "" : Math.max(0, Number(row.min_stock_quantity) - Number(row.stock_quantity ?? 0))),
              },
            ]}
          />

          <ReportTable
            title="Giro de estoque"
            filename={`giro_estoque_${period.from}_${period.to}`}
            rows={data.turnover}
            rowKey={(row) => row.productId}
            empty="Nenhuma saída de estoque registrada no período"
            footer={`Saídas = baixas por venda e saídas manuais nos ${data.days} dias do período. Cobertura = quantos dias o estoque atual dura nesse ritmo.`}
            columns={[
              { key: "name", label: "Produto", value: (row) => row.name },
              { key: "out", label: "Saídas", align: "right", value: (row) => Number(row.out.toFixed(3)), render: (row) => qty(row.out, row.unit) },
              { key: "daily", label: "Média por dia", align: "right", value: (row) => Number(row.daily.toFixed(3)), render: (row) => qty(Number(row.daily.toFixed(2)), row.unit) },
              { key: "stock", label: "Estoque atual", align: "right", value: (row) => row.stock, render: (row) => qty(row.stock, row.unit) },
              {
                key: "coverage",
                label: "Cobertura",
                align: "right",
                value: (row) => (row.coverage == null ? "" : Math.round(row.coverage)),
                render: (row) =>
                  row.coverage == null ? "—" : (
                    <Pill tone={row.coverage < 7 ? "danger" : row.coverage < 15 ? "warning" : "neutral"}>{Math.round(row.coverage)} dias</Pill>
                  ),
              },
            ]}
          />

          <GridReportSection products={products.data ?? []} variants={variants.data ?? []} sales={sales.data ?? []} days={data.days} />

          <div className="grid gap-4 xl:grid-cols-2">
            <ReportTable
              title="Produtos sem venda no período"
              filename={`produtos_sem_venda_${period.from}_${period.to}`}
              rows={data.noSales}
              rowKey={(row) => row.id}
              empty="Todos os produtos ativos venderam no período"
              footer="Ordenados pelo valor parado em estoque."
              columns={[
                { key: "name", label: "Produto", value: (row) => row.name },
                { key: "stock", label: "Estoque", align: "right", value: (row) => Number(row.stock_quantity ?? 0), render: (row) => qty(Number(row.stock_quantity ?? 0), row.unit) },
                {
                  key: "value",
                  label: "Valor parado",
                  align: "right",
                  value: (row) => (row.value == null ? "" : csvMoney(row.value)),
                  render: (row) => (row.value == null ? "—" : money(row.value)),
                },
              ]}
            />
            <ReportTable
              title="Movimentações por tipo"
              filename={`movimentacoes_estoque_${period.from}_${period.to}`}
              rows={data.byKind}
              rowKey={(row) => row.kind}
              empty="Nenhuma movimentação no período"
              columns={[
                { key: "kind", label: "Tipo", value: (row) => label(stockKindLabel, row.kind) },
                { key: "count", label: "Lançamentos", align: "right", value: (row) => row.count },
                { key: "inQty", label: "Entrou", align: "right", value: (row) => Number(row.inQty.toFixed(3)) },
                { key: "outQty", label: "Saiu", align: "right", value: (row) => Number(row.outQty.toFixed(3)) },
              ]}
            />
          </div>

          <ReportTable
            title="Validade dos lotes"
            filename="lotes_vencendo"
            rows={data.expiring}
            rowKey={(row) => row.id}
            empty={`Nenhum lote vencido ou vencendo nos próximos ${EXPIRY_WINDOW_DAYS} dias`}
            columns={[
              { key: "expires_on", label: "Validade", value: (row) => formatDateBR(row.expires_on) },
              {
                key: "status",
                label: "Situação",
                value: (row) => (row.expired ? "Vencido" : "Vence em breve"),
                render: (row) => <Pill tone={row.expired ? "danger" : "warning"}>{row.expired ? "Vencido" : "Vence em breve"}</Pill>,
              },
              { key: "product", label: "Produto", value: (row) => row.products?.name ?? "—" },
              { key: "lot", label: "Lote", value: (row) => row.lot_code },
              { key: "warehouse", label: "Depósito", value: (row) => row.warehouses?.name ?? "—" },
              { key: "quantity", label: "Quantidade", align: "right", value: (row) => Number(row.quantity), render: (row) => qty(Number(row.quantity), row.products?.unit) },
            ]}
          />

          <ReportTable
            title="Perecíveis e controlados"
            filename="produtos_pereciveis_controlados"
            rows={data.special}
            rowKey={(row) => row.id}
            empty="Nenhum produto perecível ou controlado no cadastro"
            footer="Lista para conferência física."
            columns={[
              { key: "name", label: "Produto", value: (row) => row.name },
              {
                key: "flags",
                label: "Marcação",
                value: (row) =>
                  [row.perishable && "Perecível", row.controlled_substance && "Controlado", row.prescription_required && "Exige receita"].filter(Boolean).join(", "),
              },
              { key: "barcode", label: "Código", value: (row) => row.barcode ?? row.sku ?? "—" },
              { key: "stock", label: "Estoque", align: "right", value: (row) => Number(row.stock_quantity ?? 0), render: (row) => qty(Number(row.stock_quantity ?? 0), row.unit) },
            ]}
          />
        </div>
      )}
    </ReportState>
  )
}
