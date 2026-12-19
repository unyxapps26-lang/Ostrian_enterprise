import { useMemo, useState } from "react"
import { Grid3x3, PackagePlus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { Field, FormError, Notice } from "@/features/erp/ui"
import { useGridStockEntry, useSaveProductGrid } from "@/hooks/useErp"
import { cn } from "@/lib/utils"
import type { GridStockMode } from "@/services/erpApi"
import type { Product, ProductVariant } from "@/types/domain"

import {
  buildGridMatrix,
  COLOR_PRESETS,
  gridCellCount,
  hasGrid,
  MAX_GRID_CELLS,
  mergeGridList,
  parseGridList,
  SIZE_PRESETS,
} from "./productGrid"

type Tab = "setup" | "stock"

const MODE_LABEL: Record<GridStockMode, string> = {
  in: "Entrada (soma ao estoque)",
  out: "Saída (tira do estoque)",
  count: "Contagem (estoque contado)",
}

function qtyText(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/\.?0+$/, "").replace(".", ",")
}

function parseQty(text: string) {
  const value = Number(text.trim().replace(",", "."))
  return text.trim() === "" || Number.isNaN(value) ? null : value
}

/** Grade do produto: montar tamanhos e cores e lançar o estoque por combinação. */
export function ProductGridDialog({
  product,
  variants,
  initialTab,
  onClose,
}: {
  product: Product
  variants: ProductVariant[]
  initialTab?: Tab
  onClose: () => void
}) {
  const withGrid = hasGrid(product)
  const [tab, setTab] = useState<Tab>(initialTab ?? (withGrid ? "stock" : "setup"))
  const [sizesText, setSizesText] = useState((product.grid_sizes ?? []).join(", "))
  const [colorsText, setColorsText] = useState((product.grid_colors ?? []).join(", "))
  const [mode, setMode] = useState<GridStockMode>("in")
  const [values, setValues] = useState<Record<string, string>>({})
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  const saveGrid = useSaveProductGrid()
  const stockEntry = useGridStockEntry()

  const sizes = parseGridList(sizesText)
  const colors = parseGridList(colorsText)
  const cells = sizes.length || colors.length ? gridCellCount(sizes, colors) : 0
  const tooBig = cells > MAX_GRID_CELLS
  const removedSizes = (product.grid_sizes ?? []).filter((s) => !sizes.some((n) => n.toLowerCase() === s.toLowerCase()))
  const removedColors = (product.grid_colors ?? []).filter((c) => !colors.some((n) => n.toLowerCase() === c.toLowerCase()))

  const matrix = useMemo(() => buildGridMatrix(product, variants), [product, variants])
  const unit = product.unit || "un"

  const typedTotal = Object.values(values).reduce((sum, text) => sum + (parseQty(text) ?? 0), 0)
  const typedCount = Object.values(values).filter((text) => parseQty(text) != null).length

  async function submitSetup() {
    setError(null)
    if (!cells) return setError("Informe ao menos um tamanho ou uma cor.")
    if (tooBig) return setError(`A grade passa de ${MAX_GRID_CELLS} combinações. Divida em produtos menores.`)
    try {
      const result = await saveGrid.mutateAsync({ productId: product.id, sizes, colors })
      setValues({})
      setMode(result.previous_stock ? "in" : mode)
      setTab("stock")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar a grade.")
    }
  }

  async function submitStock() {
    setError(null)
    const entries = Object.entries(values)
      .map(([variant_id, text]) => ({ variant_id, quantity: parseQty(text) }))
      .filter((entry): entry is { variant_id: string; quantity: number } => entry.quantity != null)
    if (!entries.length) return setError("Digite a quantidade em pelo menos uma combinação.")
    if (mode !== "count" && entries.some((entry) => entry.quantity < 0)) return setError("Use números positivos; para tirar, escolha Saída.")
    if (!product.allow_fractional_quantity && entries.some((entry) => !Number.isInteger(entry.quantity))) {
      return setError(`Este produto não aceita fração de ${unit}.`)
    }
    try {
      await stockEntry.mutateAsync({ productId: product.id, mode, entries, reason: reason.trim() || null })
      setValues({})
      setReason("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível lançar o estoque.")
    }
  }

  const cellInput = (variant: ProductVariant | undefined, label: string) => {
    if (!variant) return <span className="text-xs text-muted-foreground">—</span>
    const stock = Number(variant.stock_quantity || 0)
    return (
      <div className={cn("space-y-0.5", variant.active ? "" : "opacity-60")}>
        <Input
          aria-label={`${MODE_LABEL[mode]}: ${label}`}
          className="h-8 w-16 px-1.5 text-center"
          inputMode="decimal"
          placeholder={mode === "count" ? qtyText(stock) : "0"}
          value={values[variant.id] ?? ""}
          onChange={(e) => setValues((current) => ({ ...current, [variant.id]: e.target.value }))}
        />
        <div className={cn("text-[11px]", stock < 0 ? "text-red-600 dark:text-red-400" : stock === 0 ? "text-muted-foreground" : "text-foreground")}>
          tem {qtyText(stock)}
        </div>
      </div>
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Grade de {product.name}</DialogTitle>
        </DialogHeader>

        <div className="flex gap-1 border-b pb-2">
          <Button type="button" size="sm" variant={tab === "setup" ? "default" : "ghost"} onClick={() => setTab("setup")}>
            <Grid3x3 className="size-4" />
            Tamanhos e cores
          </Button>
          <Button type="button" size="sm" variant={tab === "stock" ? "default" : "ghost"} onClick={() => setTab("stock")}>
            <PackagePlus className="size-4" />
            Estoque da grade
          </Button>
        </div>

        {tab === "setup" ? (
          <div className="space-y-4">
            <Field label="Tamanhos (separe por vírgula)">
              <Input value={sizesText} placeholder="P, M, G, GG" onChange={(e) => setSizesText(e.target.value)} />
            </Field>
            <div className="flex flex-wrap gap-1">
              {SIZE_PRESETS.map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  onClick={() => setSizesText(mergeGridList(sizes, preset.sizes).join(", "))}
                >
                  + {preset.label}
                </Button>
              ))}
            </div>
            <Field label="Cores (separe por vírgula)">
              <Input value={colorsText} placeholder="Preto, Branco, Azul" onChange={(e) => setColorsText(e.target.value)} />
            </Field>
            <div className="flex flex-wrap gap-1">
              {COLOR_PRESETS.filter((c) => !colors.some((n) => n.toLowerCase() === c.toLowerCase())).map((color) => (
                <Button
                  key={color}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  onClick={() => setColorsText(mergeGridList(colors, [color]).join(", "))}
                >
                  + {color}
                </Button>
              ))}
            </div>

            <p className={cn("text-sm", tooBig ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}>
              {cells
                ? `${sizes.length || 1} tamanho(s) × ${colors.length || 1} cor(es) = ${cells} combinação(ões).`
                : "Use só tamanhos, só cores ou os dois."}{" "}
              Cada combinação vira uma variante com código, preço e estoque próprios; o preço começa igual ao do produto e pode ser
              ajustado em Variações.
            </p>

            {!withGrid && Number(product.stock_quantity || 0) !== 0 ? (
              <Notice>
                O produto tem {qtyText(Number(product.stock_quantity))} {unit} sem tamanho/cor. Ao salvar, esse saldo é zerado (fica no
                histórico) e você distribui na aba Estoque da grade.
              </Notice>
            ) : null}
            {removedSizes.length || removedColors.length ? (
              <Notice>
                Vão sair da grade: {[...removedSizes, ...removedColors].join(", ")}. As combinações ficam inativas; o saldo delas continua
                contando até ser zerado.
              </Notice>
            ) : null}

            <FormError message={error} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Fechar
              </Button>
              <Button type="button" disabled={saveGrid.isPending} onClick={() => void submitSetup()}>
                {saveGrid.isPending ? "Salvando..." : withGrid ? "Salvar grade" : "Criar grade"}
              </Button>
            </DialogFooter>
          </div>
        ) : !withGrid ? (
          <div className="space-y-3">
            <Notice tone="success">Monte os tamanhos e cores primeiro; depois o estoque é lançado aqui, por combinação.</Notice>
            <DialogFooter>
              <Button type="button" onClick={() => setTab("setup")}>
                Montar a grade
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
              <Field label="Lançamento">
                <Select
                  value={mode}
                  onValueChange={(value) => setMode(value as GridStockMode)}
                  options={(Object.keys(MODE_LABEL) as GridStockMode[]).map((value) => ({ value, label: MODE_LABEL[value] }))}
                />
              </Field>
              <Field label="Motivo (opcional)">
                <Input value={reason} placeholder={mode === "count" ? "Inventário de dezembro" : "Nota 123, ajuste..."} onChange={(e) => setReason(e.target.value)} />
              </Field>
            </div>

            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-muted-foreground">
                    <th className="px-3 py-2 font-medium">{matrix.colors[0] ? "Cor × Tamanho" : ""}</th>
                    {matrix.sizes.map((size) => (
                      <th key={size || "-"} className="px-2 py-2 text-center font-medium">
                        {size || "Qtd."}
                      </th>
                    ))}
                    <th className="px-3 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {matrix.colors.map((color) => {
                    const rowTotal = matrix.sizes.reduce((sum, size) => sum + Number(matrix.cell(size, color)?.stock_quantity ?? 0), 0)
                    return (
                      <tr key={color || "-"} className="border-b last:border-0">
                        <td className="px-3 py-2 font-medium">{color || "—"}</td>
                        {matrix.sizes.map((size) => (
                          <td key={size || "-"} className="px-2 py-1.5 text-center">
                            <div className="flex justify-center">{cellInput(matrix.cell(size, color), [size, color].filter(Boolean).join(" / "))}</div>
                          </td>
                        ))}
                        <td className="px-3 py-2 text-right text-muted-foreground">{qtyText(rowTotal)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {matrix.leftovers.length ? (
              <div className="space-y-2">
                <Notice>Combinações fora da grade ainda com saldo. Zere com Saída ou Contagem 0:</Notice>
                <div className="flex flex-wrap gap-3">
                  {matrix.leftovers.map((variant) => (
                    <div key={variant.id} className="flex items-center gap-2 text-sm">
                      <span className="font-medium">{variant.name}</span>
                      {cellInput(variant, variant.name)}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <p className="text-sm text-muted-foreground">
              Estoque total: <strong>{qtyText(matrix.total)} {unit}</strong>
              {typedCount
                ? mode === "count"
                  ? ` · ${typedCount} combinação(ões) contada(s)`
                  : ` · ${mode === "in" ? "entrando" : "saindo"} ${qtyText(typedTotal)} ${unit}`
                : ""}
              . {mode === "count" ? "Deixe em branco o que não foi contado." : "Deixe em branco o que não muda."}
            </p>

            <FormError message={error} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Fechar
              </Button>
              <Button type="button" disabled={stockEntry.isPending} onClick={() => void submitStock()}>
                {stockEntry.isPending ? "Lançando..." : "Lançar no estoque"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
