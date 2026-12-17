import { useMemo, useState } from "react"
import type { FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useSaveRecipe } from "@/hooks/useRecipes"
import { useCreateProduct, useProductCategories } from "@/hooks/useUnyxData"
import { cn } from "@/lib/utils"
import type { Recipe } from "@/services/recipesApi"
import type { Product } from "@/types/domain"

import { parseDecimal } from "../erp/helpers"
import { EntityPicker, Field, FormError } from "../erp/ui"
import { RecipeLinesEditor } from "./RecipeLinesEditor"
import { draftCost, draftToItems, recipeDraftFrom, type RecipeDraft } from "./recipeDraft"
import { PriceAdvisor } from "./PriceAdvisor"

type DishMode = "existing" | "new"

/**
 * Cria ou edita a ficha técnica de um prato. A ficha pode nascer antes do prato ("Prato novo"):
 * monta os ingredientes, vê o custo, escolhe o preço pelo CMV e o prato é cadastrado junto.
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
  const createProduct = useCreateProduct()
  const categories = useProductCategories()
  const [mode, setMode] = useState<DishMode>("existing")
  const [productId, setProductId] = useState(recipe?.product_id ?? initialProductId ?? "")
  const [newName, setNewName] = useState("")
  const [newSection, setNewSection] = useState("")
  const [newPrice, setNewPrice] = useState("")
  const [draft, setDraft] = useState<RecipeDraft>(() => recipeDraftFrom(recipe))
  // Prato criado nesta janela: se a ficha falhar, tentar de novo não cadastra o prato duas vezes.
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const withRecipe = useMemo(() => new Set(recipes.map((r) => r.product_id)), [recipes])
  const usedAsIngredient = useMemo(
    () => new Set(recipes.flatMap((r) => r.recipe_items.map((item) => item.ingredient_id))),
    [recipes]
  )
  // Prato: item do cardápio ainda sem ficha e que não é ingrediente de outra.
  const dishOptions = products
    .filter((p) => p.menu_item !== false && !withRecipe.has(p.id) && !usedAsIngredient.has(p.id))
    .map((p) => ({ id: p.id, label: p.name, hint: p.category }))
  const sections = (categories.data ?? []).filter((c) => c.active !== false)

  const dish = mode === "existing" ? (productById.get(productId) ?? null) : null
  const cost = draftCost(draft, productById)
  const price = mode === "new" ? parseDecimal(newPrice) : Number(dish?.price ?? 0)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (mode === "existing" && !productId) return setError("Escolha o prato.")
    if (mode === "new" && !newName.trim()) return setError("Dê um nome ao prato novo.")
    if (mode === "new" && !(price > 0)) return setError("Informe o preço de venda do prato novo.")
    const parsed = draftToItems(draft, productById)
    if ("error" in parsed) return setError(parsed.error ?? null)
    try {
      let target = mode === "existing" ? productId : createdId
      if (!target) {
        const section = sections.find((c) => c.id === newSection)
        const product = await createProduct.mutateAsync({
          branch_id: null,
          category_id: section?.id ?? null,
          name: newName.trim(),
          description: null,
          barcode: null,
          sku: null,
          category: section?.name ?? null,
          brand: null,
          product_kind: "food",
          size_label: null,
          dosage: null,
          unit: "un",
          price,
          cost_price: Math.round(cost.portion * 100) / 100 || null,
          stock_quantity: 0,
          min_stock_quantity: 0,
          track_inventory: false,
          allow_fractional_quantity: false,
          perishable: false,
          prescription_required: false,
          controlled_substance: false,
          preparation_time_minutes: null,
          menu_item: true,
        })
        target = product.id
        setCreatedId(product.id)
      }
      await save.mutateAsync({
        productId: target,
        yieldPortions: parsed.yieldPortions!,
        instructions: draft.instructions,
        note: draft.note,
        items: parsed.items!,
      })
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar a ficha.")
    }
  }

  const pending = save.isPending || createProduct.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{recipe ? `Ficha técnica — ${dish?.name ?? ""}` : "Nova ficha técnica"}</DialogTitle>
          <DialogDescription className="sr-only">Ingredientes, rendimento, custo e preço do prato.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          {recipe ? (
            <Field label="Prato">
              <Input value={dish?.name ?? ""} readOnly />
            </Field>
          ) : (
            <div className="space-y-2">
              {!initialProductId ? (
                <div role="radiogroup" aria-label="Prato da ficha" className="inline-grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm">
                  {(
                    [
                      ["existing", "Prato já cadastrado"],
                      ["new", "Prato novo"],
                    ] as const
                  ).map(([key, text]) => (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={mode === key}
                      disabled={Boolean(createdId)}
                      onClick={() => setMode(key)}
                      className={cn(
                        "rounded-md px-3 py-1 font-medium",
                        mode === key ? "bg-[color:var(--bg-surface)] shadow-sm" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              ) : null}
              {mode === "existing" ? (
                <Field label="Prato">
                  <EntityPicker items={dishOptions} value={productId} onChange={setProductId} placeholder="Busque o prato do cardápio" />
                </Field>
              ) : (
                <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
                  <Field label="Nome do prato novo">
                    <Input placeholder="Ex.: Parmegiana da casa" value={newName} onChange={(e) => setNewName(e.target.value)} />
                  </Field>
                  <Field label="Seção do cardápio">
                    <Select
                      aria-label="Seção do cardápio"
                      value={newSection}
                      onValueChange={setNewSection}
                      options={[{ value: "", label: "Sem seção" }, ...sections.map((c) => ({ value: c.id, label: c.name }))]}
                    />
                  </Field>
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    Monte a ficha, veja o custo e escolha o preço. O prato entra no cardápio ao salvar; foto, descrição e
                    opções você completa depois no Cardápio.
                  </p>
                </div>
              )}
            </div>
          )}

          <RecipeLinesEditor
            draft={draft}
            onChange={setDraft}
            products={products}
            recipes={recipes}
            dishId={mode === "existing" ? productId || null : createdId}
            showNote={Boolean(recipe)}
          />

          <PriceAdvisor
            portionCost={cost.portion}
            price={Number.isFinite(price) ? price : 0}
            onUsePrice={mode === "new" ? (value) => setNewPrice(String(value).replace(".", ",")) : undefined}
            priceInput={
              mode === "new" ? (
                <Input aria-label="Preço de venda" inputMode="decimal" placeholder="0,00" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
              ) : undefined
            }
          />

          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Salvando..." : recipe ? `Salvar versão ${recipe.version + 1}` : mode === "new" ? "Salvar prato e ficha" : "Salvar ficha"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
