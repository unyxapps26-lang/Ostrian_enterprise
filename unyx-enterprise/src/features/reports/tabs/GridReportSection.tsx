import { useMemo, useState } from "react"
import { Grid3x3, PackageX, Shirt, TrendingUp } from "lucide-react"

import { Select } from "@/components/ui/select"
import { MetricGrid } from "@/features/erp/ui"
import { buildGridReport, cellLabel, type GridAxisRow, type GridCell } from "@/features/reports/gridReport"
import { Pill, ReportTable } from "@/features/reports/reportKit"
import { csvMoney, money } from "@/features/reports/reportMath"
import { cn } from "@/lib/utils"
import type { Product, ProductVariant } from "@/types/domain"
import type { ReportSale } from "@/services/reportsApi"

function qty(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(".", ",")
}

function pct(value: number | null) {
  return value == null ? "—" : `${Math.round(value * 100)}%`
}

const axisColumns = (first: string) => [
  { key: "label", label: first, value: (row: GridAxisRow) => row.label },
  { key: "sold", label: "Vendido", align: "right" as const, value: (row: GridAxisRow) => qty(row.sold) },
  { key: "share", label: "% das vendas", align: "right" as const, value: (row: GridAxisRow) => pct(row.soldShare) },
  { key: "revenue", label: "Faturamento", align: "right" as const, value: (row: GridAxisRow) => csvMoney(row.revenue), render: (row: GridAxisRow) => money(row.revenue) },
  { key: "stock", label: "Estoque", align: "right" as const, value: (row: GridAxisRow) => qty(row.stock) },
  {
    key: "through",
    label: "Venda/estoque",
    align: "right" as const,
    value: (row: GridAxisRow) => pct(row.sellThrough),
    render: (row: GridAxisRow) =>
      row.sellThrough == null ? "—" : (
        <Pill tone={row.sellThrough >= 0.5 ? "success" : row.sellThrough < 0.15 ? "warning" : "neutral"}>{pct(row.sellThrough)}</Pill>
      ),
  },
]

const cellColumns = [
  { key: "product", label: "Produto", value: (cell: GridCell) => cell.product.name },
  { key: "combo", label: "Tamanho / cor", value: (cell: GridCell) => cellLabel(cell) },
  { key: "sold", label: "Vendido", align: "right" as const, value: (cell: GridCell) => qty(cell.sold) },
  { key: "stock", label: "Estoque", align: "right" as const, value: (cell: GridCell) => qty(cell.stock) },
]

/** Relatórios › Estoque: estoque e venda por tamanho e cor (só aparece se houver produto com grade). */
export function GridReportSection({
  products,
  variants,
  sales,
  days,
}: {
  products: Product[]
  variants: ProductVariant[]
  sales: ReportSale[]
  days: number
}) {
  const report = useMemo(() => buildGridReport({ products, variants, sales, days }), [days, products, sales, variants])
  const [productId, setProductId] = useState("")
  const selected = report.products.find((product) => product.id === productId) ?? report.products[0] ?? null

  if (!report.products.length) return null

  const productCells = selected ? report.cells.filter((cell) => cell.product.id === selected.id) : []
  const sizes = selected?.grid_sizes?.length ? selected.grid_sizes : [""]
  const colors = selected?.grid_colors?.length ? selected.grid_colors : [""]
  const findCell = (size: string, color: string) =>
    productCells.find((cell) => cell.size.toLowerCase() === size.toLowerCase() && cell.color.toLowerCase() === color.toLowerCase())
  const extraCells = productCells.filter(
    (cell) => !sizes.some((s) => s.toLowerCase() === cell.size.toLowerCase()) || !colors.some((c) => c.toLowerCase() === cell.color.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <h3 className="flex items-center gap-2 pt-2 text-base font-semibold">
        <Grid3x3 className="size-4" />
        Grade: tamanho e cor
      </h3>

      <MetricGrid
        metrics={[
          { title: "Peças vendidas", value: qty(report.totalSold), detail: "Produtos com grade, vendas concluídas no período", icon: <TrendingUp /> },
          { title: "Peças em estoque", value: qty(report.totalStock), detail: `${report.cells.length} combinações de ${report.products.length} produto(s)`, icon: <Shirt /> },
          {
            title: "Paradas",
            value: report.stuck.length,
            detail: "Combinações com estoque e nenhuma venda no período",
            icon: <Grid3x3 />,
            tone: report.stuck.length ? "warning" : "",
          },
          {
            title: "Acabaram vendendo",
            value: report.stockouts.length,
            detail: "Venderam no período e estão sem estoque",
            icon: <PackageX />,
            tone: report.stockouts.length ? "danger" : "",
          },
        ]}
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <ReportTable
          title="Por tamanho"
          filename="grade_por_tamanho"
          rows={report.bySize}
          rowKey={(row) => row.label}
          empty="Nenhum produto com tamanhos"
          footer="Venda/estoque = vendido ÷ (vendido + estoque atual). Alto: o tamanho gira; baixo: sobra."
          columns={axisColumns("Tamanho")}
        />
        <ReportTable
          title="Por cor"
          filename="grade_por_cor"
          rows={report.byColor}
          rowKey={(row) => row.label}
          empty="Nenhum produto com cores"
          columns={axisColumns("Cor")}
        />
      </div>

      {selected ? (
        <div className="rounded-lg border bg-[color:var(--bg-surface)] shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <div>
              <div className="font-semibold">Grade do produto</div>
              <div className="text-xs text-muted-foreground">Cada célula: vendido no período / estoque atual.</div>
            </div>
            <Select
              aria-label="Produto"
              className="w-64"
              value={selected.id}
              onValueChange={setProductId}
              options={report.products.map((product) => ({ value: product.id, label: product.name }))}
            />
          </div>
          <div className="overflow-x-auto p-3">
            <table className="text-sm">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="px-2 py-1 text-left font-medium">{colors[0] ? "Cor × Tamanho" : ""}</th>
                  {sizes.map((size) => (
                    <th key={size || "-"} className="px-2 py-1 text-center font-semibold text-foreground">
                      {size || "Qtd."}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {colors.map((color) => (
                  <tr key={color || "-"}>
                    <td className="px-2 py-1 font-medium">{color || "—"}</td>
                    {sizes.map((size) => {
                      const cell = findCell(size, color)
                      if (!cell) return <td key={size || "-"} className="px-2 py-1 text-center text-muted-foreground">—</td>
                      const out = cell.stock <= 0 && cell.sold > 0
                      const stuck = cell.stock > 0 && cell.sold === 0
                      return (
                        <td key={size || "-"} className="p-1">
                          <div
                            title={out ? "Vendeu e acabou" : stuck ? "Parada: tem estoque e não vendeu" : undefined}
                            className={cn(
                              "min-w-16 rounded-md border px-2 py-1 text-center",
                              out
                                ? "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
                                : stuck
                                  ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                                  : ""
                            )}
                          >
                            <span className="font-semibold">{qty(cell.sold)}</span>
                            <span className="text-muted-foreground"> / {qty(cell.stock)}</span>
                          </div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {extraCells.length ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Fora da grade atual: {extraCells.map((cell) => `${cellLabel(cell)} (${qty(cell.sold)} / ${qty(cell.stock)})`).join(", ")}
              </p>
            ) : null}
            <p className="mt-2 text-xs text-muted-foreground">
              <span className="font-medium text-red-700 dark:text-red-300">Vermelho</span>: vendeu e acabou (repor).{" "}
              <span className="font-medium text-amber-800 dark:text-amber-200">Amarelo</span>: tem estoque e não vendeu (promoção ou
              transferência).
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <ReportTable
          title="Acabaram vendendo"
          filename="grade_acabaram"
          rows={report.stockouts}
          rowKey={(cell) => cell.variant.id}
          empty="Nenhuma combinação vendida ficou sem estoque"
          footer="Venderam no período e estão zeradas: repor primeiro."
          columns={cellColumns}
        />
        <ReportTable
          title="Paradas no período"
          filename="grade_paradas"
          rows={report.stuck}
          rowKey={(cell) => cell.variant.id}
          empty="Todas as combinações com estoque venderam no período"
          footer="Com estoque e sem nenhuma venda. Ordenadas pela quantidade parada."
          columns={cellColumns}
        />
      </div>
    </div>
  )
}
