import { useMemo, useState } from "react"
import { PackagePlus, Plus, Trash2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useCreateProduct } from "@/hooks/useUnyxData"
import type { Recipe } from "@/services/recipesApi"
import type { Product } from "@/types/domain"

import { formatBRL, parseDecimal } from "../erp/helpers"
import { EntityPicker, Field, Notice, textareaClass } from "../erp/ui"
import { draftCost, lineQuantity, newRecipeLine, smallUnit, toggleSmall, type RecipeDraft, type RecipeLine } from "./recipeDraft"
import { lineCost } from "./recipeMath"

const UNITS = [
  ["kg", "kg"],
  ["g", "g"],
  ["L", "L"],
  ["ml", "ml"],
  ["un", "un"],
] as const

/**
 * Ingredientes da ficha (receita inteira), com custo de cada linha e da porção.
 * Insumo que ainda não existe é cadastrado ali mesmo, sem sair da ficha.
 */
export function RecipeLinesEditor({
  draft,
  onChange,
  products,
  recipes,
  dishId,
  yieldLabel = "Rende (porções)",
  yieldHint,
  showNote = false,
  isPreparation = false,
}: {
  /** A ficha é de um preparo: preparo não usa outro preparo. */
  isPreparation?: boolean
  draft: RecipeDraft
  onChange: (draft: RecipeDraft) => void
  products: Product[]
  recipes: Recipe[]
  /** O próprio prato (não pode ser ingrediente dele mesmo). */
  dishId: string | null
  yieldLabel?: string
  yieldHint?: string
  showNote?: boolean
}) {
  const [created, setCreated] = useState<Product[]>([])
  const [quickFor, setQuickFor] = useState<number | null>(null)
  const all = useMemo(() => {
    const ids = new Set(products.map((p) => p.id))
    return [...products, ...created.filter((p) => !ids.has(p.id))]
  }, [created, products])
  const productById = useMemo(() => new Map(all.map((p) => [p.id, p])), [all])
  const withRecipe = useMemo(() => new Set(recipes.map((r) => r.product_id)), [recipes])
  // Insumos primeiro (fora do cardápio), depois o resto. Preparo (insumo com ficha) entra em prato;
  // prato do cardápio com ficha nunca é ingrediente.
  const ingredientOptions = all
    .filter((p) => p.id !== dishId && p.active !== false)
    .filter((p) => !withRecipe.has(p.id) || (p.menu_item === false && !isPreparation))
    .sort((a, b) => Number(a.menu_item !== false) - Number(b.menu_item !== false) || a.name.localeCompare(b.name, "pt-BR"))
    .map((p) => ({ id: p.id, label: p.name, hint: withRecipe.has(p.id) ? `preparo · ${p.unit}` : p.unit }))
  const cost = draftCost(draft, productById)
  const hasIngredients = all.some((p) => p.menu_item === false && p.active !== false)

  /** "Insumo novo": usa a primeira linha vazia ou cria uma linha. */
  function openQuick() {
    const empty = draft.lines.find((line) => !line.ingredientId && !line.quantity.trim())
    if (empty) return setQuickFor(empty.key)
    const line = newRecipeLine()
    set({ lines: [...draft.lines, line] })
    setQuickFor(line.key)
  }

  const set = (patch: Partial<RecipeDraft>) => onChange({ ...draft, ...patch })
  const update = (key: number, patch: Partial<RecipeLine>) =>
    set({ lines: draft.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) })

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr] sm:items-end">
        <Field label={yieldLabel}>
          <Input aria-label={yieldLabel} inputMode="decimal" value={draft.yieldText} onChange={(e) => set({ yieldText: e.target.value })} />
        </Field>
        {yieldHint ? <p className="pb-2 text-xs text-muted-foreground">{yieldHint}</p> : null}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Ingredientes da receita inteira</span>
          <div className="flex gap-1.5">
            <Button type="button" size="sm" variant="outline" onClick={openQuick}>
              <PackagePlus className="size-3.5" />
              Insumo novo
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => set({ lines: [...draft.lines, newRecipeLine()] })}>
              <Plus className="size-3.5" />
              Linha
            </Button>
          </div>
        </div>
        <ol className="grid gap-1 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground sm:grid-cols-3">
          <li>
            <strong className="text-foreground">1.</strong> Em "Ingrediente", digite parte do nome e <strong>toque na sugestão</strong> da lista.
          </li>
          <li>
            <strong className="text-foreground">2.</strong> Informe a quantidade usada na receita. Insumo em kg/L: toque na unidade para digitar em g/ml.
          </li>
          <li>
            <strong className="text-foreground">3.</strong> Não está na lista? <strong>Insumo novo</strong> cadastra na hora (nome, unidade e custo).
          </li>
        </ol>
        {!hasIngredients ? (
          <Notice>
            Você ainda não tem insumos cadastrados (ingredientes como carne, queijo, farinha). Use <strong>Insumo novo</strong> aqui
            ou cadastre em Cardápio → Insumos.
          </Notice>
        ) : null}
        <div className="hidden grid-cols-[1fr_7rem_5rem_6rem_4rem] gap-2 px-1 text-[11px] text-muted-foreground sm:grid">
          <span>Ingrediente</span>
          <span>Quantidade</span>
          <span>Perda %</span>
          <span className="text-right">Custo</span>
          <span />
        </div>
        {draft.lines.map((line, index) => {
          const ingredient = productById.get(line.ingredientId) ?? null
          const quantity = lineQuantity(line, ingredient ?? undefined)
          const small = smallUnit(ingredient?.unit)
          const waste = line.waste.trim() ? parseDecimal(line.waste) : 0
          return (
            <div key={line.key} className="space-y-2">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_5rem_6rem_4rem] sm:items-center">
                <div className="col-span-2 sm:col-span-1">
                  <EntityPicker
                    items={ingredientOptions}
                    value={line.ingredientId}
                    onChange={(id) => update(line.key, { ingredientId: id })}
                    placeholder={`Ingrediente ${index + 1}: digite e escolha`}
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
                  {small ? (
                    <button
                      type="button"
                      className="absolute right-1 top-1/2 -translate-y-1/2 rounded border px-1 text-[11px] font-medium text-primary hover:bg-primary/10"
                      aria-label={`Trocar unidade do ingrediente ${index + 1}`}
                      title={`Digitar em ${line.small ? ingredient?.unit : small}`}
                      onClick={() => update(line.key, toggleSmall(line))}
                    >
                      {line.small ? small : ingredient?.unit}
                    </button>
                  ) : (
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                      {ingredient?.unit ?? ""}
                    </span>
                  )}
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
                <div className="flex justify-end">
                  {!line.ingredientId ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Cadastrar insumo novo na linha ${index + 1}`}
                      title="Insumo novo"
                      onClick={() => setQuickFor(quickFor === line.key ? null : line.key)}
                    >
                      <PackagePlus className="size-4" />
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remover ingrediente ${index + 1}`}
                    onClick={() => set({ lines: draft.lines.length > 1 ? draft.lines.filter((l) => l.key !== line.key) : [newRecipeLine()] })}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
              {quickFor === line.key ? (
                <QuickIngredient
                  onCancel={() => setQuickFor(null)}
                  onCreated={(product) => {
                    setCreated((prev) => [...prev, product])
                    update(line.key, { ingredientId: product.id })
                    setQuickFor(null)
                  }}
                />
              ) : null}
            </div>
          )
        })}
        <p className="text-xs text-muted-foreground">
          Perda %: o que se perde na limpeza, aparas e cocção (ex.: 20% na batata descascada). Entra no custo e na baixa do estoque.
          Linhas vazias são ignoradas.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-lg border bg-[color:var(--bg-surface-soft)] p-3 text-sm">
        <div>
          <div className="text-[11px] text-muted-foreground">Custo da receita</div>
          <div className="font-semibold tabular-nums">{formatBRL(cost.total)}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Custo por porção</div>
          <div className="font-semibold tabular-nums" aria-label="Custo por porção">
            {formatBRL(cost.portion)}
          </div>
        </div>
      </div>
      {cost.missingCosts > 0 ? (
        <Notice>
          {cost.missingCosts === 1 ? "1 ingrediente está" : `${cost.missingCosts} ingredientes estão`} sem custo cadastrado. O
          custo é atualizado ao receber compras com valor ou no cadastro do insumo.
        </Notice>
      ) : null}

      <Field label="Modo de preparo (opcional)">
        <textarea className={textareaClass} value={draft.instructions} onChange={(e) => set({ instructions: e.target.value })} />
      </Field>
      {showNote ? (
        <Field label="O que mudou nesta versão (opcional)">
          <Input value={draft.note} placeholder="Ex.: troca do fornecedor do queijo" onChange={(e) => set({ note: e.target.value })} />
        </Field>
      ) : null}
    </div>
  )
}

/** Cadastro rápido de insumo dentro da ficha: nome, unidade e custo por unidade. */
function QuickIngredient({ onCreated, onCancel }: { onCreated: (product: Product) => void; onCancel: () => void }) {
  const create = useCreateProduct()
  const [name, setName] = useState("")
  const [unit, setUnit] = useState("kg")
  const [cost, setCost] = useState("")
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setError(null)
    if (!name.trim()) return setError("Dê um nome ao insumo.")
    const value = cost.trim() ? parseDecimal(cost) : null
    if (value != null && !(value >= 0)) return setError("Custo inválido.")
    try {
      const product = await create.mutateAsync({
        branch_id: null,
        category_id: null,
        name: name.trim(),
        description: null,
        barcode: null,
        sku: null,
        category: null,
        brand: null,
        product_kind: "retail",
        size_label: null,
        dosage: null,
        unit,
        price: 0,
        cost_price: value,
        stock_quantity: 0,
        min_stock_quantity: 0,
        track_inventory: true,
        allow_fractional_quantity: unit !== "un",
        perishable: false,
        prescription_required: false,
        controlled_substance: false,
        preparation_time_minutes: null,
        prep_station: "none",
        menu_item: false,
      })
      onCreated(product)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-dashed border-primary/50 bg-primary/5 p-2.5" role="group" aria-label="Insumo novo">
      <div className="flex items-center justify-between text-xs font-medium">
        <span>Insumo novo (vai para Cardápio → Insumos)</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Fechar insumo novo" onClick={onCancel}>
          <X className="size-4" />
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_6rem_9rem_auto] sm:items-center">
        <Input aria-label="Nome do insumo" placeholder="Ex.: Queijo muçarela" value={name} onChange={(e) => setName(e.target.value)} />
        <Select aria-label="Unidade do insumo" value={unit} onValueChange={setUnit} options={UNITS.map(([value, text]) => ({ value, label: text }))} />
        <Input aria-label="Custo por unidade" inputMode="decimal" placeholder={`R$ por ${unit}`} value={cost} onChange={(e) => setCost(e.target.value)} />
        <Button type="button" size="sm" onClick={() => void save()} disabled={create.isPending}>
          {create.isPending ? "Salvando..." : "Cadastrar"}
        </Button>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </div>
  )
}
