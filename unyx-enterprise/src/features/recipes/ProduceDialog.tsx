import { useMemo, useState } from "react"
import type { FormEvent } from "react"
import { Factory } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useProducePreparation } from "@/hooks/useRecipes"
import type { Recipe } from "@/services/recipesApi"
import type { Product } from "@/types/domain"

import { formatQty, parseDecimal } from "../erp/helpers"
import { Field, FormError } from "../erp/ui"
import { grossQuantity } from "./recipeMath"

/**
 * "Produzir lote" de um preparo (molho, massa): informa quanto ficou pronto; os ingredientes saem do
 * estoque na proporção da ficha e o lote entra no estoque do preparo.
 */
export function ProduceDialog({
  product,
  recipe,
  products,
  onClose,
}: {
  product: Product
  recipe: Recipe
  products: Product[]
  onClose: () => void
}) {
  const produce = useProducePreparation()
  const [quantity, setQuantity] = useState(String(recipe.yield_portions).replace(".", ","))
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const amount = parseDecimal(quantity)
  const ratio = amount > 0 ? amount / recipe.yield_portions : 0

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (!(amount > 0)) return setError(`Informe quanto ficou pronto, em ${product.unit}.`)
    try {
      await produce.mutateAsync({ productId: product.id, quantity: amount, note: note.trim() })
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Produzir {product.name}</DialogTitle>
          <DialogDescription>
            A ficha rende {formatQty(recipe.yield_portions)} {product.unit}. Estoque atual: {formatQty(Number(product.stock_quantity ?? 0))} {product.unit}.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => void submit(e)}>
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <Field label={`Ficou pronto (${product.unit})`}>
              <Input aria-label="Quantidade produzida" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </Field>
            <Field label="Observação (opcional)">
              <Input placeholder="Ex.: lote da manhã" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          <div className="rounded-lg border bg-[color:var(--bg-surface-soft)] p-2.5 text-sm">
            <div className="mb-1 text-xs font-medium text-muted-foreground">Sai do estoque</div>
            <ul className="space-y-0.5">
              {recipe.recipe_items.map((item) => {
                const ingredient = productById.get(item.ingredient_id)
                return (
                  <li key={item.id} className="flex justify-between gap-2">
                    <span>{ingredient?.name ?? "Insumo removido"}</span>
                    <span className="tabular-nums">
                      {formatQty(Math.round(grossQuantity(item.quantity, item.waste_pct) * ratio * 1000) / 1000)} {ingredient?.unit ?? ""}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={produce.isPending}>
              <Factory className="size-4" />
              {produce.isPending ? "Registrando..." : "Registrar produção"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
