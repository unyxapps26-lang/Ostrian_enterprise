import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { formatCurrency } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Product, ProductVariant } from "@/types/domain"

import { buildGridMatrix } from "./productGrid"

type GridItem = { key: string; variant: ProductVariant | null; unit_price: number; stock_quantity: number }

/** PDV: escolhe tamanho e cor numa tabela. Cada toque põe 1 no carrinho; o número mostra quanto já foi. */
export function GridPickerDialog<T extends GridItem>({
  product,
  items,
  tracksStock,
  inCart,
  onPick,
  onClose,
}: {
  product: Product
  items: T[]
  tracksStock: boolean
  inCart: (itemKey: string) => number
  onPick: (item: T) => void
  onClose: () => void
}) {
  const variants = items.map((item) => item.variant).filter((v): v is ProductVariant => Boolean(v))
  const matrix = buildGridMatrix(product, variants)
  const itemByVariant = new Map(items.filter((item) => item.variant).map((item) => [item.variant!.id, item]))
  const prices = items.map((item) => item.unit_price)
  const samePrice = prices.every((price) => price === prices[0])

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {product.name}
            {samePrice && prices.length ? <span className="ml-2 text-base font-normal text-muted-foreground">{formatCurrency(prices[0])}</span> : null}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">Toque no tamanho e cor para pôr no carrinho. Cada toque soma 1.</p>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="px-3 py-2 text-left font-medium">{matrix.colors[0] ? "Cor × Tamanho" : ""}</th>
                {matrix.sizes.map((size) => (
                  <th key={size || "-"} className="px-1 py-2 text-center font-semibold text-foreground">
                    {size || "Qtd."}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.colors.map((color) => (
                <tr key={color || "-"} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{color || "—"}</td>
                  {matrix.sizes.map((size) => {
                    const variant = matrix.cell(size, color)
                    const item = variant ? itemByVariant.get(variant.id) : undefined
                    if (!item) {
                      return (
                        <td key={size || "-"} className="px-1 py-1.5 text-center text-xs text-muted-foreground">
                          —
                        </td>
                      )
                    }
                    const stock = Number(item.stock_quantity)
                    const empty = tracksStock && stock <= 0
                    const count = inCart(item.key)
                    const label = [size, color].filter(Boolean).join(" / ")
                    return (
                      <td key={size || "-"} className="px-1 py-1.5 text-center">
                        <button
                          type="button"
                          aria-label={`Adicionar ${label}`}
                          className={cn(
                            "relative min-h-12 w-full min-w-14 rounded-lg border px-1 py-1 text-xs transition-colors hover:border-primary hover:bg-primary/10 focus:outline-none focus:ring-2 focus:ring-primary",
                            empty ? "border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300" : "",
                            count ? "border-primary bg-primary/10" : ""
                          )}
                          onClick={() => onPick(item)}
                        >
                          <div className="font-semibold">{tracksStock ? (empty ? "sem estoque" : `${stock} disp.`) : label}</div>
                          {!samePrice ? <div className="text-muted-foreground">{formatCurrency(item.unit_price)}</div> : null}
                          {count ? (
                            <span className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                              {count}
                            </span>
                          ) : null}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Concluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
