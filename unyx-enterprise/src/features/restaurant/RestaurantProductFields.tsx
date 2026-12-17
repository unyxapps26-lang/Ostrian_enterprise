import { GlassWater, Pizza, Power, UtensilsCrossed, Wheat } from "lucide-react"
import { Link } from "react-router-dom"

import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { usePizzaConfig } from "@/hooks/usePizza"
import { cn } from "@/lib/utils"
import type { Product } from "@/types/domain"

import { OptionGroupsEditor } from "./OptionGroupsEditor"
import { restaurantItemType, restaurantTypeDefaults, type RestaurantItemType, type RestaurantProductForm } from "./restaurantProduct"

// Cadastro de produto no segmento restaurante: só o que faz sentido para prato, bebida e insumo.
// Os campos de farmácia/varejo (dosagem, receita, controlado, SKU, marca) não aparecem.

const TYPES: Array<{ key: RestaurantItemType; label: string; hint: string; icon: typeof Wheat }> = [
  { key: "dish", label: "Prato ou drink", hint: "Preparado na casa. Os ingredientes saem do estoque pela ficha técnica.", icon: UtensilsCrossed },
  {
    key: "pizza",
    label: "Sabor de pizza",
    hint: "Preço por tamanho. Na comanda o garçom monta a pizza: tamanho, até N sabores (cobra a média) e borda.",
    icon: Pizza,
  },
  { key: "resale", label: "Bebida ou revenda", hint: "Vendido como chega (lata, água, sobremesa pronta). Controla estoque próprio.", icon: GlassWater },
  { key: "ingredient", label: "Insumo", hint: "Ingrediente comprado e usado nas fichas técnicas. Não aparece no cardápio.", icon: Wheat },
]

const INGREDIENT_UNITS = [
  ["kg", "Quilo (kg)"],
  ["g", "Grama (g)"],
  ["L", "Litro (L)"],
  ["ml", "Mililitro (ml)"],
  ["un", "Unidade (un)"],
  ["cx", "Caixa (cx)"],
  ["pct", "Pacote (pct)"],
] as const

const STATION_OPTIONS = [
  { value: "", label: "Automático" },
  { value: "kitchen", label: "Cozinha" },
  { value: "bar", label: "Bar" },
  { value: "none", label: "Direto (não passa pela cozinha)" },
]

const label = "space-y-1 text-sm"
const caption = "font-medium"
const checkbox = "flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"

export function RestaurantProductFields({
  form,
  patch,
  categories,
  branches,
  onBranchChange,
  editing,
  section = "all",
  recipeCost = null,
  ingredients = [],
}: {
  /** Insumos para o "Gasta" dos adicionais. */
  ingredients?: Product[]
  /** "item": tipo, nome, seção e descrição; "sale": preço, preparo e opções; "all": tudo (insumo e revenda). */
  section?: "all" | "item" | "sale"
  /** Custo pela ficha técnica montada (prato: por porção; pizza: pizza inteira no tamanho de fator 1). */
  recipeCost?: number | null
  form: RestaurantProductForm
  patch: (values: Partial<RestaurantProductForm>) => void
  categories: Array<{ id: string; name: string }>
  branches: Array<{ id: string; name: string }>
  onBranchChange: (branchId: string) => void
  editing: boolean
}) {
  const type = restaurantItemType(form)
  const pizza = usePizzaConfig()
  const pizzaSizes = pizza.data?.sizes ?? []
  // "Sabor de pizza" só aparece depois que a pizzaria tem tamanhos (aba Pizzas do Cardápio).
  const types = TYPES.filter((t) => t.key !== "pizza" || pizzaSizes.length > 0 || type === "pizza")
  const current = TYPES.find((t) => t.key === type) ?? TYPES[0]
  const byWeight = type === "dish" && form.unit === "kg"
  const unitLabel = INGREDIENT_UNITS.find(([value]) => value === form.unit)?.[0] ?? form.unit

  const priceField = (
    <label className={label}>
      <span className={caption}>{byWeight ? "Preço por kg *" : "Preço de venda *"}</span>
      <Input required type="number" min="0" step="0.01" value={form.price} onChange={(e) => patch({ price: e.target.value })} />
    </label>
  )
  const stationField = (
    <label className={label}>
      <span className={caption}>Preparo em</span>
      <Select
        aria-label="Preparo em"
        value={form.prep_station}
        onValueChange={(value) => patch({ prep_station: value as RestaurantProductForm["prep_station"] })}
        options={STATION_OPTIONS.map((option) =>
          option.value === ""
            ? { ...option, label: type === "dish" || type === "pizza" ? "Automático (cozinha)" : "Automático (direto)" }
            : option
        )}
      />
    </label>
  )

  const showItem = section !== "sale"
  const showSale = section !== "item"
  const costFromRecipe = recipeCost != null && recipeCost > 0

  return (
    <div className="space-y-4">
      {showItem ? (
      <>
      <div className="space-y-1.5">
        <div role="radiogroup" aria-label="Tipo de item" className={cn("grid gap-2", types.length > 3 ? "grid-cols-2 sm:grid-cols-4" : "sm:grid-cols-3")}>
          {types.map((t) => {
            const Icon = t.icon
            const on = t.key === type
            return (
              <button
                key={t.key}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => !on && patch(restaurantTypeDefaults(t.key))}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-medium transition-colors",
                  on ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary" : "hover:bg-slate-50 dark:hover:bg-slate-800"
                )}
              >
                <Icon className="size-4 shrink-0" />
                {t.label}
              </button>
            )
          })}
        </div>
        <p className="text-xs text-muted-foreground">{current.hint}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className={cn(label, "sm:col-span-2")}>
          <span className={caption}>Nome *</span>
          <Input
            required
            placeholder={
              type === "ingredient"
                ? "Ex.: Carne moída, Queijo muçarela"
                : type === "pizza"
                  ? "Ex.: Calabresa, Marguerita, Quatro queijos"
                  : type === "dish"
                    ? "Ex.: X-Burguer, Caipirinha"
                    : "Ex.: Refrigerante lata"
            }
            value={form.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <label className={label}>
          <span className={caption}>{type === "ingredient" ? "Grupo" : "Seção do cardápio"}</span>
          {categories.length > 0 ? (
            <Select
              value={form.category_id}
              onValueChange={(value) => patch({ category_id: value })}
              options={[{ value: "", label: "Sem seção" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
            />
          ) : (
            <Input
              placeholder={type === "ingredient" ? "Ex.: Carnes, Hortifrúti" : "Ex.: Lanches, Bebidas, Sobremesas"}
              value={form.category}
              onChange={(e) => patch({ category: e.target.value })}
            />
          )}
        </label>
        {branches.length > 1 ? (
          <label className={label}>
            <span className={caption}>Filial</span>
            <Select
              value={form.branch_id}
              onValueChange={onBranchChange}
              options={[{ value: "", label: "Todas as filiais" }, ...branches.map((b) => ({ value: b.id, label: b.name }))]}
            />
          </label>
        ) : null}
        {type !== "ingredient" ? (
          <label className={cn(label, "sm:col-span-2")}>
            <span className={caption}>Descrição no cardápio</span>
            <textarea
              className="min-h-16 w-full rounded-lg border bg-white px-2.5 py-2 text-sm outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-[color:var(--bg-surface)]"
              placeholder="Ingredientes, acompanhamentos, tamanho da porção..."
              value={form.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </label>
        ) : null}
      </div>
      </>
      ) : null}

      {showSale && type === "dish" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            {priceField}
            {costFromRecipe ? (
              <label className={label}>
                <span className={caption}>Custo (pela ficha)</span>
                <Input readOnly value={recipeCost.toFixed(2).replace(".", ",")} title="Calculado pela ficha técnica" />
              </label>
            ) : (
              <label className={label}>
                <span className={caption}>Custo</span>
                <Input type="number" min="0" step="0.01" placeholder="Pela ficha técnica" value={form.cost_price} onChange={(e) => patch({ cost_price: e.target.value })} />
              </label>
            )}
            <label className={label}>
              <span className={caption}>Porção</span>
              <Input placeholder="300 g, serve 2..." value={form.size_label} onChange={(e) => patch({ size_label: e.target.value })} />
            </label>
            <label className={label}>
              <span className={caption}>Tempo de preparo (min)</span>
              <Input type="number" min="0" step="1" value={form.preparation_time_minutes} onChange={(e) => patch({ preparation_time_minutes: e.target.value })} />
            </label>
            {stationField}
            <label className={cn(checkbox, "self-end sm:col-span-2")}>
              <input
                type="checkbox"
                checked={byWeight}
                onChange={(e) => patch(e.target.checked ? { unit: "kg", allow_fractional_quantity: true } : { unit: "un", allow_fractional_quantity: false })}
              />
              Vendido por quilo (self-service)
            </label>
          </div>
          <p className="text-xs text-muted-foreground">
            O estoque dos ingredientes baixa a cada venda pela{" "}
            <Link to="/app/recipes" className="font-medium text-primary underline-offset-2 hover:underline">
              ficha técnica
            </Link>
            , que também calcula o custo do prato.
          </p>
        </>
      ) : null}

      {showSale && type === "pizza" ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Preço de venda deste sabor em cada tamanho (R$) *</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {pizzaSizes.map((size) => (
                <label key={size.id} className="space-y-1 rounded-lg border p-2 text-sm">
                  <span className="flex items-baseline justify-between gap-1">
                    <span className="font-medium">{size.name}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {size.slices} fatias{size.max_flavors > 1 ? ` · até ${size.max_flavors} sabores` : ""}
                    </span>
                  </span>
                  <span className="relative block">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
                    <Input
                      aria-label={`Preço ${size.name}`}
                      className="pl-8"
                      inputMode="decimal"
                      placeholder="0,00"
                      value={form.pizza_prices[size.id] ?? ""}
                      onChange={(e) => patch({ pizza_prices: { ...form.pizza_prices, [size.id]: e.target.value } })}
                    />
                  </span>
                  {!form.pizza_prices[size.id]?.trim() ? (
                    <span className="block text-[11px] text-muted-foreground">vazio = não vende neste tamanho</span>
                  ) : null}
                  {costFromRecipe ? <PizzaSizeCost cost={recipeCost * size.recipe_factor} price={form.pizza_prices[size.id]} /> : null}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Ex.: Calabresa Broto R$ 25,00, Média R$ 40,00, Grande R$ 55,00. No meio a meio a comanda cobra a média dos sabores no
              tamanho escolhido. Deixe vazio o tamanho em que este sabor não é feito.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className={label}>
              <span className={caption}>Tempo de preparo (min)</span>
              <Input type="number" min="0" step="1" value={form.preparation_time_minutes} onChange={(e) => patch({ preparation_time_minutes: e.target.value })} />
            </label>
            {stationField}
          </div>
          <p className="text-xs text-muted-foreground">
            A{" "}
            <Link to="/app/recipes" className="font-medium text-primary underline-offset-2 hover:underline">
              ficha técnica
            </Link>{" "}
            do sabor é a da pizza inteira no tamanho de fator 1 (veja a aba Pizzas). Os outros tamanhos usam o fator.
          </p>
        </div>
      ) : null}

      {showSale && type === "resale" ? (
        <div className="grid gap-3 sm:grid-cols-4">
          {priceField}
          <label className={label}>
            <span className={caption}>Custo</span>
            <Input type="number" min="0" step="0.01" value={form.cost_price} onChange={(e) => patch({ cost_price: e.target.value })} />
          </label>
          <label className={label}>
            <span className={caption}>Código de barras</span>
            <Input value={form.barcode} onChange={(e) => patch({ barcode: e.target.value })} />
          </label>
          {stationField}
          <label className={label}>
            <span className={caption}>Estoque</span>
            <Input type="number" step="1" value={form.stock_quantity} onChange={(e) => patch({ stock_quantity: e.target.value })} />
          </label>
          <label className={label}>
            <span className={caption}>Avisar abaixo de</span>
            <Input type="number" min="0" step="1" value={form.min_stock_quantity} onChange={(e) => patch({ min_stock_quantity: e.target.value })} />
          </label>
          <label className={cn(checkbox, "self-end sm:col-span-2")}>
            <input type="checkbox" checked={form.track_inventory} onChange={(e) => patch({ track_inventory: e.target.checked })} />
            Controlar estoque deste item
          </label>
        </div>
      ) : null}

      {showSale && type === "ingredient" ? (
        <div className="grid gap-3 sm:grid-cols-4">
          <label className={label}>
            <span className={caption}>Unidade de medida</span>
            <Select
              value={form.unit}
              onValueChange={(value) => patch({ unit: value, allow_fractional_quantity: value !== "un" && value !== "cx" && value !== "pct" })}
              options={INGREDIENT_UNITS.map(([value, text]) => ({ value, label: text }))}
            />
          </label>
          <label className={label}>
            <span className={caption}>Custo por {unitLabel}</span>
            <Input type="number" min="0" step="0.01" value={form.cost_price} onChange={(e) => patch({ cost_price: e.target.value })} />
          </label>
          <label className={label}>
            <span className={caption}>Estoque ({unitLabel})</span>
            <Input type="number" step="0.001" value={form.stock_quantity} onChange={(e) => patch({ stock_quantity: e.target.value })} />
          </label>
          <label className={label}>
            <span className={caption}>Avisar abaixo de ({unitLabel})</span>
            <Input type="number" min="0" step="0.001" value={form.min_stock_quantity} onChange={(e) => patch({ min_stock_quantity: e.target.value })} />
          </label>
          <label className={label}>
            <span className={caption}>Código de barras</span>
            <Input value={form.barcode} onChange={(e) => patch({ barcode: e.target.value })} />
          </label>
          <label className={label}>
            <span className={caption}>Marca</span>
            <Input value={form.brand} onChange={(e) => patch({ brand: e.target.value })} />
          </label>
          <label className={cn(checkbox, "self-end")}>
            <input type="checkbox" checked={form.perishable} onChange={(e) => patch({ perishable: e.target.checked })} />
            Perecível
          </label>
        </div>
      ) : null}

      {showItem && editing ? (
        <label className={cn(checkbox, "w-fit")}>
          <input type="checkbox" checked={form.active} onChange={(e) => patch({ active: e.target.checked })} />
          <Power className="size-4 text-muted-foreground" />
          Ativo
        </label>
      ) : null}

      {showSale && type !== "ingredient" && type !== "pizza" ? (
        <OptionGroupsEditor value={form.option_groups} onChange={(next) => patch({ option_groups: next })} ingredients={ingredients} />
      ) : null}
    </div>
  )
}

/** Custo e CMV do tamanho (custo da ficha x fator do tamanho). */
function PizzaSizeCost({ cost, price }: { cost: number; price: string | undefined }) {
  const value = price?.trim() ? Number(price.replace(",", ".")) : NaN
  const cmv = value > 0 ? (cost / value) * 100 : null
  return (
    <span className="block text-[11px] text-muted-foreground">
      custo R$ {cost.toFixed(2).replace(".", ",")}
      {cmv != null ? (
        <span className={cn("font-medium", cmv <= 30 ? "text-emerald-700 dark:text-emerald-300" : cmv <= 40 ? "text-amber-700 dark:text-amber-300" : "text-red-700 dark:text-red-300")}>
          {` · CMV ${cmv.toFixed(0)}%`}
        </span>
      ) : null}
    </span>
  )
}
