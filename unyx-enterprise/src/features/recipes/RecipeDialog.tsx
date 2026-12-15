import { useMemo, useState } from "react"
import type { FormEvent } from "react"
import { Plus, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useSaveRecipe } from "@/hooks/useRecipes"
import type { Recipe } from "@/services/recipesApi"
import type { Product } from "@/types/domain"

import { formatBRL, parseDecimal } from "../erp/helpers"
import { EntityPicker, Field, FormError, Notice, textareaClass } from "../erp/ui"
import { dishMargin, lineCost, recipeCost } from "./recipeMath"

interface DraftLine {
  key: number
  ingredientId: string
  quantity: string
  waste: string
}

const decimalText = (value: number) => String(value).replace(".", ",")

let lineSeq = 0
const newLine = (ingredientId = "", quantity = "", waste = "0"): DraftLine => ({
  key: ++lineSeq,
  ingredientId,
  quantity,
  waste,
})

/**
 * Cria ou edita a ficha técnica de um prato: rendimento, ingredientes com quantidade e perda,
 * modo de preparo e o que mudou (vai para o histórico de versões).
 */
export function RecipeDialog({
  open,
  onOpenChange,
  recipe,
  products,
  recipes,
  initialProductId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  recipe: Recipe | null
  products: Product[]
  recipes: Recipe[]
  /** Nova ficha já com o prato escolhido (vindo do Cardápio). */
  initialProductId?: string
}) {
  const save = useSaveRecipe()
  const [productId, setProductId] = useState(recipe?.product_id ?? initialProductId ?? "")
  const [yieldText, setYieldText] = useState(recipe ? decimalText(recipe.yield_portions) : "1")
  const [instructions, setInstructions] = useState(recipe?.instructions ?? "")
  const [note, setNote] = useState("")
  const [lines, setLines] = useState<DraftLine[]>(() =>
    recipe && recipe.recipe_items.length > 0
      ? recipe.recipe_items.map((item) =>
          newLine(item.ingredient_id, decimalText(item.quantity), decimalText(item.waste_pct))
        )
      : [newLine()]
  )
  const [error, setError] = useState<string | null>(null)

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const withRecipe = useMemo(() => new Set(recipes.map((r) => r.product_id)), [recipes])
  const usedAsIngredient = useMemo(
    () => new Set(recipes.flatMap((r) => r.recipe_items.map((item) => item.ingredient_id))),
    [recipes]
  )

  // Prato: ainda sem ficha e que não é ingrediente de outra. Ingrediente: qualquer item sem ficha própria.
  const dishOptions = products
    .filter((p) => !withRecipe.has(p.id) && !usedAsIngredient.has(p.id))
    .map((p) => ({ id: p.id, label: p.name, hint: p.category }))
  const ingredientOptions = products
    .filter((p) => p.id !== productId && !withRecipe.has(p.id))
    .map((p) => ({ id: p.id, label: p.name, hint: p.unit }))

  const dish = productById.get(productId) ?? null
  const yieldPortions = parseDecimal(yieldText)
  const parsed = lines.map((line) => {
    const ingredient = productById.get(line.ingredientId) ?? null
    return {
      line,
      ingredient,
      quantity: parseDecimal(line.quantity),
      waste: line.waste.trim() ? parseDecimal(line.waste) : 0,
    }
  })
  const cost = recipeCost(
    parsed
      .filter((row) => row.ingredient && row.quantity > 0)
      .map((row) => ({ quantity: row.quantity, waste_pct: row.waste || 0, unit_cost: row.ingredient!.cost_price })),
    yieldPortions > 0 ? yieldPortions : 0
  )
  const margin = dish ? dishMargin(Number(dish.price ?? 0), cost.portion) : null

  function update(key: number, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (!productId) return setError("Escolha o prato.")
    if (!(yieldPortions > 0)) return setError("Informe quantas porções a receita rende.")
    const filled = parsed.filter((row) => row.line.ingredientId || row.line.quantity.trim())
    if (filled.length === 0) return setError("Inclua ao menos um ingrediente.")
    for (const row of filled) {
      if (!row.ingredient) return setError("Escolha o ingrediente de cada linha.")
      if (!(row.quantity > 0)) return setError(`Informe a quantidade de ${row.ingredient.name}.`)
      if (Number.isNaN(row.waste) || row.waste < 0 || row.waste > 90) {
        return setError(`A perda de ${row.ingredient.name} deve ficar entre 0 e 90%.`)
      }
    }
    try {
      await save.mutateAsync({
        productId,
        yieldPortions,
        instructions,
        note,
        items: filled.map((row) => ({ ingredient_id: row.ingredient!.id, quantity: row.quantity, waste_pct: row.waste })),
      })
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar a ficha.")
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{recipe ? `Ficha técnica — ${dish?.name ?? ""}` : "Nova ficha técnica"}</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            {recipe ? (
              <Field label="Prato">
                <Input value={dish?.name ?? ""} readOnly />
              </Field>
            ) : (
              <Field label="Prato">
                <EntityPicker
                  items={dishOptions}
                  value={productId}
                  onChange={setProductId}
                  placeholder="Busque o prato do cardápio"
                />
              </Field>
            )}
            <Field label="Rende (porções)">
              <Input inputMode="decimal" value={yieldText} onChange={(e) => setYieldText(e.target.value)} />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Ingredientes da receita inteira</span>
              <Button type="button" size="sm" variant="outline" onClick={() => setLines((c) => [...c, newLine()])}>
                <Plus className="size-3.5" />
                Ingrediente
              </Button>
            </div>
            <div className="hidden grid-cols-[1fr_7rem_5rem_6rem_2rem] gap-2 px-1 text-[11px] text-muted-foreground sm:grid">
              <span>Ingrediente</span>
              <span>Quantidade</span>
              <span>Perda %</span>
              <span className="text-right">Custo</span>
              <span />
            </div>
            {parsed.map(({ line, ingredient, quantity, waste }, index) => (
              <div key={line.key} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_5rem_6rem_2rem] sm:items-center">
                <div className="col-span-2 sm:col-span-1">
                  <EntityPicker
                    items={ingredientOptions}
                    value={line.ingredientId}
                    onChange={(id) => update(line.key, { ingredientId: id })}
                    placeholder={`Ingrediente ${index + 1}`}
                  />
                </div>
                <label className="relative">
                  <Input
                    aria-label={`Quantidade do ingrediente ${index + 1}`}
                    inputMode="decimal"
                    value={line.quantity}
                    className="pr-9"
                    onChange={(e) => update(line.key, { quantity: e.target.value })}
                  />
                  <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                    {ingredient?.unit ?? ""}
                  </span>
                </label>
                <Input
                  aria-label={`Perda do ingrediente ${index + 1}`}
                  inputMode="decimal"
                  value={line.waste}
                  onChange={(e) => update(line.key, { waste: e.target.value })}
                />
                <span className="text-right text-sm tabular-nums" title="Quantidade com perda x custo do ingrediente">
                  {ingredient && quantity > 0
                    ? ingredient.cost_price
                      ? formatBRL(lineCost({ quantity, waste_pct: waste || 0, unit_cost: ingredient.cost_price }))
                      : "sem custo"
                    : "-"}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remover ingrediente ${index + 1}`}
                  onClick={() => setLines((c) => (c.length > 1 ? c.filter((l) => l.key !== line.key) : [newLine()]))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              A quantidade é para a receita inteira, na unidade do ingrediente (ex.: 0,150 kg). A perda cobre
              limpeza, aparas e cocção, e entra no custo e na baixa do estoque.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-lg border bg-[color:var(--bg-surface-soft)] p-3 text-sm sm:grid-cols-4">
            <div>
              <div className="text-[11px] text-muted-foreground">Custo da receita</div>
              <div className="font-semibold tabular-nums">{formatBRL(cost.total)}</div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Custo por porção</div>
              <div className="font-semibold tabular-nums">{formatBRL(cost.portion)}</div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">Preço de venda</div>
              <div className="font-semibold tabular-nums">{dish ? formatBRL(Number(dish.price ?? 0)) : "-"}</div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">CMV / margem</div>
              <div className="font-semibold tabular-nums">
                {margin?.cmvPct != null ? `${margin.cmvPct.toFixed(1).replace(".", ",")}% · ${formatBRL(margin.margin)}` : "-"}
              </div>
            </div>
          </div>
          {cost.missingCosts > 0 ? (
            <Notice>
              {cost.missingCosts === 1 ? "1 ingrediente está" : `${cost.missingCosts} ingredientes estão`} sem custo
              cadastrado. O custo é atualizado ao receber compras com valor ou no cadastro do produto.
            </Notice>
          ) : null}

          <Field label="Modo de preparo (opcional)">
            <textarea className={textareaClass} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
          </Field>
          {recipe ? (
            <Field label="O que mudou nesta versão (opcional)">
              <Input value={note} placeholder="Ex.: troca do fornecedor do queijo" onChange={(e) => setNote(e.target.value)} />
            </Field>
          ) : null}

          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Salvando..." : recipe ? `Salvar versão ${recipe.version + 1}` : "Salvar ficha"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
