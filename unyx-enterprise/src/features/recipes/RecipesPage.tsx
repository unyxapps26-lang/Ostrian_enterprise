import { useMemo, useState } from "react"
import {
  AlertTriangle,
  BookOpenText,
  ChefHat,
  Factory,
  CircleDollarSign,
  History,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Trash2,
  UtensilsCrossed,
} from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useDeleteRecipe, useRecipeCmv, useRecipeConsumption, useRecipes, useRecipeVersions } from "@/hooks/useRecipes"
import { useProducts } from "@/hooks/useUnyxData"
import { formatDateTimeBR } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Recipe } from "@/services/recipesApi"
import { useAppStore } from "@/store/useAppStore"
import type { Product } from "@/types/domain"

import { addDaysKey, formatBRL, formatQty, todayKey, useRefresh } from "../erp/helpers"
import { cellClass, DataTable, MetricGrid, Notice, rowClass, SectionCard, ViewTabs } from "../erp/ui"
import { ProduceDialog } from "./ProduceDialog"
import { RecipeDialog } from "./RecipeDialog"
import { cmvTone, consumptionGapPct, dishMargin, recipeCost } from "./recipeMath"

type Tab = "recipes" | "consumption" | "cmv"

const toneText = {
  success: "text-emerald-700 dark:text-emerald-300",
  warning: "text-amber-700 dark:text-amber-300",
  danger: "text-red-700 dark:text-red-300",
  "": "",
} as const

function pct(value: number | null, digits = 1) {
  return value == null ? "-" : `${value.toFixed(digits).replace(".", ",")}%`
}

function portionCostOf(recipe: Recipe, productById: Map<string, Product>) {
  return recipeCost(
    recipe.recipe_items.map((item) => ({
      quantity: item.quantity,
      waste_pct: item.waste_pct,
      unit_cost: productById.get(item.ingredient_id)?.cost_price ?? null,
    })),
    recipe.yield_portions
  )
}

// ================================================================ fichas

function RecipesTab({ products, recipes }: { products: Product[]; recipes: Recipe[] }) {
  const remove = useDeleteRecipe()
  const [search, setSearch] = useState("")
  const [editing, setEditing] = useState<{ recipe: Recipe | null } | null>(null)
  const [history, setHistory] = useState<Recipe | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [producing, setProducing] = useState<{ product: Product; recipe: Recipe } | null>(null)

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const rows = useMemo(
    () =>
      recipes
        .map((recipe) => {
          const product = productById.get(recipe.product_id)
          const cost = portionCostOf(recipe, productById)
          const margin = dishMargin(Number(product?.price ?? 0), cost.portion)
          return { recipe, product, cost, margin }
        })
        .filter((row) => !search.trim() || (row.product?.name ?? "").toLowerCase().includes(search.trim().toLowerCase()))
        .sort((a, b) => (a.product?.name ?? "").localeCompare(b.product?.name ?? "", "pt-BR")),
    [productById, recipes, search]
  )

  const usedAsIngredient = new Set(recipes.flatMap((r) => r.recipe_items.map((i) => i.ingredient_id)))
  const withRecipe = new Set(recipes.map((r) => r.product_id))
  const dishesWithout = products.filter(
    (p) => p.product_kind === "food" && Number(p.price) > 0 && !withRecipe.has(p.id) && !usedAsIngredient.has(p.id)
  ).length
  const cmvValues = rows.map((row) => row.margin.cmvPct).filter((v): v is number => v != null)
  const avgCmv = cmvValues.length ? cmvValues.reduce((s, v) => s + v, 0) / cmvValues.length : null
  const missing = rows.filter((row) => row.cost.missingCosts > 0).length

  return (
    <div className="space-y-4">
      <MetricGrid
        metrics={[
          { title: "Pratos com ficha", value: recipes.length, detail: "Fichas técnicas ativas", icon: <BookOpenText /> },
          {
            title: "Pratos sem ficha",
            value: dishesWithout,
            detail: "Itens de alimentação com preço e sem ficha técnica",
            icon: <UtensilsCrossed />,
            tone: dishesWithout > 0 ? "warning" : "",
          },
          { title: "CMV médio dos pratos", value: pct(avgCmv), detail: "Custo da porção sobre o preço", icon: <Percent />, tone: cmvTone(avgCmv) },
          {
            title: "Fichas com custo faltando",
            value: missing,
            detail: "Algum ingrediente sem custo cadastrado",
            icon: <AlertTriangle />,
            tone: missing > 0 ? "danger" : "",
          },
        ]}
      />
      <SectionCard
        title="Fichas técnicas"
        actions={
          <>
            <label className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8 sm:w-56" placeholder="Buscar prato" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <Button type="button" onClick={() => setEditing({ recipe: null })}>
              <Plus className="size-4" />
              Nova ficha
            </Button>
          </>
        }
        footer="Cada venda de prato com ficha dá baixa nos ingredientes controlados em estoque, já contando a perda."
      >
        {rows.length === 0 ? (
          <StateBlock
            type="empty"
            title={recipes.length === 0 ? "Nenhuma ficha técnica ainda" : "Nenhum prato encontrado"}
            description={
              recipes.length === 0
                ? "Cadastre os ingredientes como produtos (com unidade e custo) e monte a ficha de cada prato."
                : "Tente outro nome."
            }
          />
        ) : (
          <DataTable
            head={[
              "Prato",
              "Rende",
              "Ingredientes",
              { label: "Custo/porção", className: "text-right" },
              { label: "Preço", className: "text-right" },
              { label: "CMV", className: "text-right" },
              { label: "Margem", className: "text-right" },
              "Versão",
              { label: "", className: "w-28" },
            ]}
          >
            {rows.map(({ recipe, product, cost, margin }) => (
              <tr key={recipe.id} className={rowClass}>
                <td className={cn(cellClass, "font-medium")}>
                  {product?.name ?? "Produto removido"}
                  {product?.menu_item === false ? (
                    <Badge variant="outline" className="ml-2 text-[10px]">
                      preparo
                    </Badge>
                  ) : null}
                  {cost.missingCosts > 0 ? (
                    <Badge variant="secondary" className="ml-2 text-[10px]">
                      custo faltando
                    </Badge>
                  ) : null}
                </td>
                <td className={cellClass}>
                  {formatQty(recipe.yield_portions)} {product?.menu_item === false ? product.unit : "porç."}
                </td>
                <td className={cellClass}>{recipe.recipe_items.length}</td>
                <td className={cn(cellClass, "text-right tabular-nums")}>{formatBRL(cost.portion)}</td>
                <td className={cn(cellClass, "text-right tabular-nums")}>
                  {product?.menu_item === false ? "-" : formatBRL(Number(product?.price ?? 0))}
                </td>
                <td className={cn(cellClass, "text-right tabular-nums font-medium", toneText[cmvTone(margin.cmvPct)])}>
                  {pct(margin.cmvPct)}
                </td>
                <td className={cn(cellClass, "text-right tabular-nums")}>{Number(product?.price ?? 0) > 0 ? formatBRL(margin.margin) : "-"}</td>
                <td className={cellClass}>v{recipe.version}</td>
                <td className={cn(cellClass, "text-right")}>
                  {confirmDelete === recipe.product_id ? (
                    <div className="flex justify-end gap-1">
                      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>
                        Não
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => remove.mutate(recipe.product_id, { onSettled: () => setConfirmDelete(null) })}
                      >
                        Excluir
                      </Button>
                    </div>
                  ) : (
                    <div className="flex justify-end gap-1">
                      {product?.menu_item === false ? (
                        <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => setProducing({ product, recipe })}>
                          <Factory className="size-3.5" />
                          Produzir
                        </Button>
                      ) : null}
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Editar ficha de ${product?.name ?? ""}`} onClick={() => setEditing({ recipe })}>
                        <Pencil className="size-4" />
                      </Button>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Histórico de ${product?.name ?? ""}`} onClick={() => setHistory(recipe)}>
                        <History className="size-4" />
                      </Button>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Excluir ficha de ${product?.name ?? ""}`} onClick={() => setConfirmDelete(recipe.product_id)}>
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </SectionCard>

      {editing ? (
        <RecipeDialog
          key={editing.recipe?.id ?? "new"}
          open
          onOpenChange={(open) => (!open ? setEditing(null) : undefined)}
          recipe={editing.recipe}
          products={products}
          recipes={recipes}
        />
      ) : null}
      {producing ? (
        <ProduceDialog
          product={producing.product}
          recipe={producing.recipe}
          products={products}
          onClose={() => setProducing(null)}
        />
      ) : null}
      {history ? (
        <HistoryDialog recipe={history} name={productById.get(history.product_id)?.name ?? ""} onClose={() => setHistory(null)} />
      ) : null}
    </div>
  )
}

function HistoryDialog({ recipe, name, onClose }: { recipe: Recipe; name: string; onClose: () => void }) {
  const versions = useRecipeVersions(recipe.id)
  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Histórico — {name}</DialogTitle>
        </DialogHeader>
        {versions.isLoading ? (
          <StateBlock type="loading" title="Carregando versões" />
        ) : versions.isError ? (
          <StateBlock type="error" title="Erro ao carregar" description={versions.error.message} />
        ) : (
          <ol className="space-y-3">
            {(versions.data ?? []).map((version) => (
              <li key={version.id} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">Versão {version.version}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTimeBR(version.changed_at)}
                    {version.changed_by_name ? ` · ${version.changed_by_name}` : ""}
                  </span>
                </div>
                {version.note ? <p className="mt-1 text-xs">“{version.note}”</p> : null}
                <p className="mt-1 text-xs text-muted-foreground">
                  Rende {formatQty(Number(version.yield_portions))} porç. ·{" "}
                  {version.items
                    .map((item) => `${item.name} ${formatQty(Number(item.quantity), item.unit)}${Number(item.waste_pct) > 0 ? ` (+${item.waste_pct}%)` : ""}`)
                    .join(" · ")}
                </p>
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ================================================================ período

function PeriodFilter({
  from,
  to,
  onChange,
}: {
  from: string
  to: string
  onChange: (from: string, to: string) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {[
        { label: "7 dias", days: 6 },
        { label: "30 dias", days: 29 },
      ].map((preset) => (
        <Button
          key={preset.label}
          type="button"
          size="sm"
          variant={from === addDaysKey(-preset.days) && to === todayKey() ? "default" : "outline"}
          onClick={() => onChange(addDaysKey(-preset.days), todayKey())}
        >
          {preset.label}
        </Button>
      ))}
      <Input type="date" aria-label="De" className="w-40" value={from} onChange={(e) => onChange(e.target.value, to)} />
      <Input type="date" aria-label="Até" className="w-40" value={to} onChange={(e) => onChange(from, e.target.value)} />
    </div>
  )
}

// ================================================================ consumo previsto x real

function ConsumptionTab({ from, to, setPeriod }: { from: string; to: string; setPeriod: (f: string, t: string) => void }) {
  const consumption = useRecipeConsumption(from, to)
  const rows = consumption.data ?? []
  const value = (qty: number, cost: number | null) => qty * (cost ?? 0)
  const plannedValue = rows.reduce((s, r) => s + value(r.planned, r.unit_cost), 0)
  const actualValue = rows.reduce((s, r) => s + value(r.actual, r.unit_cost), 0)
  const lossValue = rows.reduce((s, r) => s + value(r.losses + Math.max(r.inventory_gap, 0), r.unit_cost), 0)
  const gap = consumptionGapPct(plannedValue, actualValue)

  return (
    <div className="space-y-4">
      <MetricGrid
        metrics={[
          { title: "Consumo previsto", value: formatBRL(plannedValue), detail: "Pelas fichas técnicas dos pratos vendidos", icon: <ChefHat /> },
          { title: "Consumo real", value: formatBRL(actualValue), detail: "Previsto + perdas registradas + faltas no inventário", icon: <Scale /> },
          { title: "Perdas e faltas", value: formatBRL(lossValue), detail: "Descartes, quebras e diferenças de contagem", icon: <AlertTriangle />, tone: lossValue > 0 ? "warning" : "" },
          {
            title: "Diferença",
            value: pct(gap),
            detail: "Quanto o real passou do previsto",
            icon: <Percent />,
            tone: gap == null ? "" : gap <= 5 ? "success" : gap <= 15 ? "warning" : "danger",
          },
        ]}
      />
      <SectionCard
        title="Consumo previsto x real por ingrediente"
        actions={<PeriodFilter from={from} to={to} onChange={setPeriod} />}
        footer="Registre descartes como saída no Estoque e faça inventários: é isso que mostra onde o consumo real foge da ficha."
      >
        {consumption.isLoading ? (
          <StateBlock type="loading" title="Calculando consumo" />
        ) : consumption.isError ? (
          <StateBlock type="error" title="Erro ao calcular" description={consumption.error.message} />
        ) : rows.length === 0 ? (
          <StateBlock type="empty" title="Sem ingredientes em fichas" description="Monte as fichas técnicas para comparar o consumo." />
        ) : (
          <DataTable
            head={[
              "Ingrediente",
              { label: "Previsto", className: "text-right" },
              { label: "Perdas", className: "text-right" },
              { label: "Falta no inventário", className: "text-right" },
              { label: "Real", className: "text-right" },
              { label: "Diferença", className: "text-right" },
            ]}
          >
            {rows.map((row) => {
              const rowGap = consumptionGapPct(row.planned, row.actual)
              return (
                <tr key={row.product_id} className={rowClass}>
                  <td className={cn(cellClass, "font-medium")}>{row.product_name}</td>
                  <td className={cn(cellClass, "text-right tabular-nums")}>{formatQty(row.planned, row.unit)}</td>
                  <td className={cn(cellClass, "text-right tabular-nums")}>{formatQty(row.losses, row.unit)}</td>
                  <td className={cn(cellClass, "text-right tabular-nums")}>
                    {row.inventory_gap > 0 ? formatQty(row.inventory_gap, row.unit) : row.inventory_gap < 0 ? `sobra ${formatQty(-row.inventory_gap, row.unit)}` : "-"}
                  </td>
                  <td className={cn(cellClass, "text-right tabular-nums font-medium")}>{formatQty(row.actual, row.unit)}</td>
                  <td
                    className={cn(
                      cellClass,
                      "text-right tabular-nums",
                      rowGap == null ? "" : rowGap <= 5 ? toneText.success : rowGap <= 15 ? toneText.warning : toneText.danger
                    )}
                  >
                    {pct(rowGap)}
                  </td>
                </tr>
              )
            })}
          </DataTable>
        )}
      </SectionCard>
    </div>
  )
}

// ================================================================ CMV

function CmvTab({ from, to, setPeriod }: { from: string; to: string; setPeriod: (f: string, t: string) => void }) {
  const branchId = useAppStore((state) => state.selectedBranchId)
  const cmv = useRecipeCmv(from, to, branchId ?? null)
  const data = cmv.data
  const cmvPct = data && data.recipe_revenue > 0 ? (data.theoretical_cost / data.recipe_revenue) * 100 : null
  const ticket = data && data.orders > 0 ? data.revenue / data.orders : null
  const coverage = data && data.revenue > 0 ? (data.recipe_revenue / data.revenue) * 100 : null

  return (
    <div className="space-y-4">
      <MetricGrid
        metrics={[
          { title: "Faturamento", value: formatBRL(data?.revenue ?? 0), detail: "Vendas concluídas no período", icon: <CircleDollarSign /> },
          { title: "Ticket médio", value: ticket == null ? "-" : formatBRL(ticket), detail: `${data?.orders ?? 0} venda(s)`, icon: <UtensilsCrossed /> },
          { title: "CMV teórico", value: pct(cmvPct), detail: `${formatBRL(data?.theoretical_cost ?? 0)} de custo sobre os pratos com ficha`, icon: <Percent />, tone: cmvTone(cmvPct) },
          {
            title: "Vendas com ficha",
            value: pct(coverage, 0),
            detail: "Parte do faturamento que tem ficha técnica",
            icon: <BookOpenText />,
            tone: coverage != null && coverage < 70 ? "warning" : "",
          },
        ]}
      />
      {coverage != null && coverage < 70 ? (
        <Notice>Menos de 70% do faturamento tem ficha técnica: o CMV mostrado vale só para esses pratos.</Notice>
      ) : null}
      <SectionCard title="Resultado por prato" actions={<PeriodFilter from={from} to={to} onChange={setPeriod} />} footer="Custo pelas fichas atuais e pelo custo atual dos ingredientes.">
        {cmv.isLoading ? (
          <StateBlock type="loading" title="Calculando" />
        ) : cmv.isError ? (
          <StateBlock type="error" title="Erro ao calcular" description={cmv.error.message} />
        ) : !data || data.dishes.length === 0 ? (
          <StateBlock type="empty" title="Nenhum prato com ficha vendido no período" />
        ) : (
          <DataTable
            head={[
              "Prato",
              { label: "Vendidos", className: "text-right" },
              { label: "Faturamento", className: "text-right" },
              { label: "Custo", className: "text-right" },
              { label: "CMV", className: "text-right" },
              { label: "Margem", className: "text-right" },
            ]}
          >
            {data.dishes.map((dish) => {
              const dishCmv = dish.revenue > 0 ? (dish.cost / dish.revenue) * 100 : null
              return (
                <tr key={dish.product_id} className={rowClass}>
                  <td className={cn(cellClass, "font-medium")}>{dish.name}</td>
                  <td className={cn(cellClass, "text-right tabular-nums")}>{formatQty(dish.qty)}</td>
                  <td className={cn(cellClass, "text-right tabular-nums")}>{formatBRL(dish.revenue)}</td>
                  <td className={cn(cellClass, "text-right tabular-nums")}>{formatBRL(dish.cost)}</td>
                  <td className={cn(cellClass, "text-right tabular-nums font-medium", toneText[cmvTone(dishCmv)])}>{pct(dishCmv)}</td>
                  <td className={cn(cellClass, "text-right tabular-nums")}>{formatBRL(dish.revenue - dish.cost)}</td>
                </tr>
              )
            })}
          </DataTable>
        )}
      </SectionCard>
    </div>
  )
}

// ================================================================ página

export function RecipesPage() {
  const products = useProducts(null)
  const recipes = useRecipes()
  const [tab, setTab] = useState<Tab>("recipes")
  const [from, setFrom] = useState(addDaysKey(-29))
  const [to, setTo] = useState(todayKey())
  const refresh = useRefresh(["recipes", "pos-products"])
  const setPeriod = (f: string, t: string) => {
    setFrom(f)
    setTo(t)
  }

  return (
    <>
      <PageHeader
        large
        title="Fichas técnicas"
        description="Receita e custo de cada prato, baixa automática dos ingredientes, consumo previsto x real e CMV."
        action={
          <Button variant="outline" size="icon" type="button" aria-label="Atualizar" onClick={refresh}>
            <RefreshCw className="size-4" />
          </Button>
        }
      />
      <div className="space-y-6 p-6">
        <ViewTabs
          tabs={[
            { key: "recipes", label: "Fichas", icon: BookOpenText },
            { key: "consumption", label: "Previsto x real", icon: Scale },
            { key: "cmv", label: "CMV e margem", icon: Percent },
          ]}
          value={tab}
          onChange={setTab}
        />
        {products.isLoading || recipes.isLoading ? (
          <StateBlock type="loading" title="Carregando fichas" />
        ) : products.isError ? (
          <StateBlock type="error" title="Erro ao carregar produtos" description={products.error.message} />
        ) : recipes.isError ? (
          <StateBlock type="error" title="Erro ao carregar fichas" description={recipes.error.message} />
        ) : tab === "recipes" ? (
          <RecipesTab products={(products.data ?? []).filter((p) => p.active !== false)} recipes={recipes.data ?? []} />
        ) : tab === "consumption" ? (
          <ConsumptionTab from={from} to={to} setPeriod={setPeriod} />
        ) : (
          <CmvTab from={from} to={to} setPeriod={setPeriod} />
        )}
      </div>
    </>
  )
}
