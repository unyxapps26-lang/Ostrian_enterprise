import { useMemo, useRef, useState, type ReactNode } from "react"
import {
  AlertTriangle,
  BookOpenText,
  ChefHat,
  ChevronDown,
  ChevronUp,
  CircleSlash,
  Coffee,
  Eye,
  EyeOff,
  GlassWater,
  ImagePlus,
  Layers,
  MoreHorizontal,
  Package,
  Pencil,
  Pizza,
  Plus,
  Power,
  QrCode,
  Search,
  Trash2,
  UtensilsCrossed,
  Wheat,
} from "lucide-react"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useRecipes } from "@/hooks/useRecipes"
import { useOrganization, useUpdateProduct, useUpdateProductCategory } from "@/hooks/useUnyxData"
import { cn } from "@/lib/utils"
import { removeProductImage, uploadProductImage } from "@/services/productImages"
import type { Product, ProductCategory } from "@/types/domain"

import { formatBRL, parseDecimal } from "../erp/helpers"
import { MetricGrid, ViewTabs } from "../erp/ui"
import { RecipeDialog } from "../recipes/RecipeDialog"
import { MenuQrDialog } from "./MenuQrDialog"
import { PizzaPanel } from "./PizzaPanel"
import { buildMenuRows, groupBySection, marginTone, reorder, todayInSaoPaulo, type MenuRow } from "./menuView"

type Tab = "menu" | "pizzas" | "ingredients" | "sections"
type Filter = "all" | "no_recipe" | "sold_out" | "stock" | "offline" | "inactive"

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: "all", label: "Tudo" },
  { key: "no_recipe", label: "Sem ficha técnica" },
  { key: "sold_out", label: "Esgotados hoje" },
  { key: "stock", label: "Estoque baixo ou negativo" },
  { key: "offline", label: "Fora do cardápio digital" },
  { key: "inactive", label: "Inativos" },
]

const TONE_TEXT = {
  "": "",
  success: "text-emerald-700 dark:text-emerald-300",
  warning: "text-amber-700 dark:text-amber-300",
  danger: "text-red-600 dark:text-red-400",
} as const

function prepLabel(product: Product) {
  const station =
    product.menu_item === false
      ? null
      : product.prep_station === "bar"
        ? "Bar"
        : product.prep_station === "none"
          ? "Direto"
          : "Cozinha"
  if (!station) return "-"
  return product.preparation_time_minutes ? `${station} · ${product.preparation_time_minutes} min` : station
}

function KindIcon({ row }: { row: MenuRow }) {
  const Icon = row.kind === "ingredient" ? Wheat : row.kind === "drink" ? (row.product.prep_station === "bar" ? GlassWater : Coffee) : UtensilsCrossed
  const label = row.kind === "ingredient" ? "Insumo" : row.kind === "drink" ? "Bebida" : "Prato"
  return <Icon className="size-4 shrink-0 text-muted-foreground" aria-label={label} />
}

/**
 * Cardápio do restaurante: pratos e bebidas por seção, com margem pela ficha técnica,
 * esgotado hoje, preço na linha e ordem da comanda; insumos à parte.
 */
export function RestaurantMenuView({
  products,
  categories,
  onCreate,
  onEdit,
  onDelete,
  onToggleActive,
  sectionsPanel,
  ingredientsActions,
}: {
  products: Product[]
  categories: ProductCategory[]
  onCreate: (kind: "menu" | "ingredient" | "pizza") => void
  onEdit: (product: Product) => void
  onDelete: (product: Product) => void
  onToggleActive: (product: Product) => void
  /** Gestão das seções (categorias), a mesma do catálogo. */
  sectionsPanel: ReactNode
  /** Ações extras da aba Insumos (ex.: importar nota do fornecedor). */
  ingredientsActions?: ReactNode
}) {
  const { profile } = useAuth()
  const organization = useOrganization()
  const [qrOpen, setQrOpen] = useState(false)
  const recipes = useRecipes()
  const updateProduct = useUpdateProduct()
  const updateCategory = useUpdateProductCategory()
  const [tab, setTab] = useState<Tab>("menu")
  const [search, setSearch] = useState("")
  const [sectionFilter, setSectionFilter] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [recipeFor, setRecipeFor] = useState<Product | null>(null)
  const [photoFor, setPhotoFor] = useState<Product | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const today = todayInSaoPaulo()
  const recipeList = useMemo(() => recipes.data ?? [], [recipes.data])
  const rows = useMemo(() => buildMenuRows(products, categories, recipeList, today), [categories, products, recipeList, today])
  const menuRows = rows.filter((row) => row.kind !== "ingredient")
  const ingredientRows = rows.filter((row) => row.kind === "ingredient")
  const usedIn = useMemo(() => {
    const count = new Map<string, number>()
    for (const recipe of recipeList) for (const item of recipe.recipe_items) count.set(item.ingredient_id, (count.get(item.ingredient_id) ?? 0) + 1)
    return count
  }, [recipeList])

  const activeMenu = menuRows.filter((row) => row.product.active)
  const metrics = [
    { title: "Itens no cardápio", value: activeMenu.length, detail: "", icon: <UtensilsCrossed /> },
    {
      title: "Sem ficha técnica",
      value: activeMenu.filter((row) => row.needsRecipe).length,
      detail: "",
      icon: <BookOpenText />,
      tone: activeMenu.some((row) => row.needsRecipe) ? ("warning" as const) : ("" as const),
    },
    {
      title: "Esgotados hoje",
      value: activeMenu.filter((row) => row.soldOut).length,
      detail: "",
      icon: <CircleSlash />,
      tone: activeMenu.some((row) => row.soldOut) ? ("warning" as const) : ("" as const),
    },
    {
      title: "Insumos abaixo do mínimo",
      value: ingredientRows.filter((row) => row.product.active && row.stock.tone !== "").length,
      detail: "",
      icon: <Wheat />,
      tone: ingredientRows.some((row) => row.product.active && row.stock.tone !== "") ? ("danger" as const) : ("" as const),
    },
  ]

  const q = search.trim().toLowerCase()
  const matches = (row: MenuRow) => {
    if (q && !`${row.product.name} ${row.product.description ?? ""}`.toLowerCase().includes(q)) return false
    if (sectionFilter && row.section !== sectionFilter) return false
    if (filter === "inactive") return !row.product.active
    if (!row.product.active && filter !== "all") return false
    if (filter === "no_recipe") return row.needsRecipe
    if (filter === "sold_out") return row.soldOut
    if (filter === "stock") return row.stock.tone !== ""
    if (filter === "offline") return !isOnline(row, categories)
    return true
  }
  const visibleMenu = menuRows.filter(matches)
  const groups = groupBySection(visibleMenu, categories)
  const allGroups = groupBySection(menuRows, categories)
  const sections = allGroups.map((g) => g.section)
  // Seções que existem como categoria, na ordem do cardápio (para subir/descer).
  const orderedCategories = allGroups.map((g) => g.category).filter((c): c is ProductCategory => Boolean(c))

  async function setSoldOut(product: Product, soldOut: boolean) {
    await updateProduct.mutateAsync({ productId: product.id, values: { sold_out_on: soldOut ? today : null } })
    toast.info(soldOut ? `${product.name} saiu da comanda até amanhã.` : `${product.name} voltou para a comanda.`)
  }

  async function setShowOnline(product: Product, show: boolean) {
    await updateProduct.mutateAsync({ productId: product.id, values: { show_online: show } })
    toast.info(show ? `${product.name} voltou para o cardápio digital.` : `${product.name} saiu do cardápio digital (continua no salão).`)
  }

  async function setSectionOnline(category: ProductCategory, show: boolean) {
    await updateCategory.mutateAsync({ categoryId: category.id, values: { show_online: show } })
    toast.info(show ? `Seção ${category.name} voltou para o cardápio digital.` : `Seção ${category.name} saiu do cardápio digital.`)
  }

  async function moveItem(row: MenuRow, direction: -1 | 1) {
    const list = allGroups.find((g) => g.section === row.section)?.rows.map((r) => r.product) ?? []
    const changes = reorder(list, row.product.id, direction, (p) => p.menu_sort ?? 0)
    for (const change of changes) await updateProduct.mutateAsync({ productId: change.id, values: { menu_sort: change.sort } })
  }

  async function moveSection(category: ProductCategory, direction: -1 | 1) {
    const changes = reorder(orderedCategories, category.id, direction, (c) => c.sort_order ?? 0)
    for (const change of changes) await updateCategory.mutateAsync({ categoryId: change.id, values: { sort_order: change.sort } })
  }

  async function savePrice(product: Product, text: string) {
    const price = parseDecimal(text)
    if (!Number.isFinite(price) || price < 0) {
      toast.error("Preço inválido.")
      return false
    }
    if (Math.abs(price - Number(product.price)) < 0.005) return true
    await updateProduct.mutateAsync({ productId: product.id, values: { price } })
    return true
  }

  async function onPhotoChosen(file: File | undefined) {
    const product = photoFor
    if (!file || !product || !profile) return
    setUploading(true)
    try {
      const url = await uploadProductImage(profile.organization_id, product.id, file)
      await updateProduct.mutateAsync({ productId: product.id, values: { image_url: url } })
      await removeProductImage(product.image_url).catch(() => undefined)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setUploading(false)
      setPhotoFor(null)
    }
  }

  async function removePhoto(product: Product) {
    await updateProduct.mutateAsync({ productId: product.id, values: { image_url: null } })
    await removeProductImage(product.image_url).catch(() => undefined)
  }

  function choosePhoto(product: Product) {
    setPhotoFor(product)
    fileRef.current?.click()
  }

  const rowMenu = (row: MenuRow) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Mais ações de ${row.product.name}`}>
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {row.kind !== "ingredient" ? (
          <>
            <DropdownMenuItem onSelect={() => choosePhoto(row.product)}>
              <ImagePlus className="mr-2 size-3.5" />
              {row.product.image_url ? "Trocar foto" : "Adicionar foto"}
            </DropdownMenuItem>
            {row.product.image_url ? (
              <DropdownMenuItem onSelect={() => void removePhoto(row.product)}>
                <ImagePlus className="mr-2 size-3.5" />
                Tirar foto
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onSelect={() => void setShowOnline(row.product, row.product.show_online === false)}>
              {row.product.show_online === false ? <Eye className="mr-2 size-3.5" /> : <EyeOff className="mr-2 size-3.5" />}
              {row.product.show_online === false ? "Mostrar no cardápio digital" : "Ocultar do cardápio digital"}
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuItem onSelect={() => onToggleActive(row.product)}>
          <Power className="mr-2 size-3.5" />
          {row.product.active ? "Desativar" : "Ativar"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-red-700 focus:text-red-700 dark:text-red-300" onSelect={() => onDelete(row.product)}>
          <Trash2 className="mr-2 size-3.5" />
          Excluir
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <div className="space-y-4">
      <MetricGrid metrics={metrics} />

      <ViewTabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "menu", label: `Cardápio (${menuRows.length})`, icon: UtensilsCrossed },
          { key: "pizzas", label: "Pizzas", icon: Pizza },
          { key: "ingredients", label: `Insumos (${ingredientRows.length})`, icon: Package },
          { key: "sections", label: "Seções", icon: Layers },
        ]}
      />

      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        aria-label="Foto do prato"
        onChange={(e) => {
          void onPhotoChosen(e.target.files?.[0])
          e.target.value = ""
        }}
      />

      {tab === "sections" ? (
        sectionsPanel
      ) : tab === "pizzas" ? (
        <PizzaPanel flavors={products} onCreateFlavor={() => onCreate("pizza")} onEditFlavor={onEdit} />
      ) : tab === "ingredients" ? (
        <div className="space-y-3 rounded-xl border bg-white p-3 shadow-sm dark:bg-[color:var(--bg-surface)]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8" placeholder="Buscar insumo..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            {ingredientsActions}
            <Button type="button" onClick={() => onCreate("ingredient")}>
              <Plus className="size-4" />
              Novo insumo
            </Button>
          </div>
          {ingredientRows.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhum insumo cadastrado. Insumos são os ingredientes das fichas técnicas (pão, carne, queijo...).
            </p>
          ) : (
            <div className="divide-y rounded-lg border">
              {ingredientRows
                .filter((row) => !q || row.product.name.toLowerCase().includes(q))
                .sort((a, b) => a.product.name.localeCompare(b.product.name, "pt-BR"))
                .map((row) => (
                  <div key={row.product.id} className={cn("flex items-center gap-3 px-3 py-2 text-sm", !row.product.active && "opacity-60")}>
                    <Wheat className="size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{row.product.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {usedIn.get(row.product.id) ? `Em ${usedIn.get(row.product.id)} ficha(s) técnica(s)` : "Não usado em ficha técnica"}
                      </div>
                    </div>
                    <div className="w-32 text-right text-xs text-muted-foreground">
                      {row.product.cost_price != null ? `${formatBRL(Number(row.product.cost_price))} / ${row.product.unit}` : "Sem custo"}
                    </div>
                    <div className={cn("w-44 text-right text-xs font-medium", TONE_TEXT[row.stock.tone])}>{row.stock.label}</div>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Editar ${row.product.name}`} onClick={() => onEdit(row.product)}>
                      <Pencil className="size-4" />
                    </Button>
                    {rowMenu(row)}
                  </div>
                ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border bg-white p-3 shadow-sm dark:bg-[color:var(--bg-surface)]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-8" placeholder="Buscar prato ou bebida..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select
              aria-label="Seção"
              className="w-44"
              value={sectionFilter}
              onValueChange={setSectionFilter}
              options={[{ value: "", label: "Todas as seções" }, ...sections.map((s) => ({ value: s, label: s }))]}
            />
            <Button type="button" variant="outline" onClick={() => setQrOpen(true)} disabled={!profile}>
              <QrCode className="size-4" />
              Cardápio digital
            </Button>
          </div>
          <div className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <Button
                key={f.key}
                type="button"
                size="sm"
                variant={filter === f.key ? "default" : "outline"}
                aria-pressed={filter === f.key}
                className="h-7 rounded-full px-3 text-xs"
                onClick={() => setFilter(f.key)}
              >
                {f.label}
              </Button>
            ))}
          </div>

          {groups.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {menuRows.length === 0 ? "Cadastre os pratos e bebidas do cardápio." : "Nada encontrado com esses filtros."}
            </p>
          ) : (
            groups.map((group) => {
              const position = group.category ? orderedCategories.findIndex((c) => c.id === group.category?.id) : -1
              const fullSection = allGroups.find((g) => g.section === group.section)?.rows ?? []
              return (
                <section key={group.section} className="overflow-hidden rounded-lg border">
                  <header className="flex items-center gap-2 bg-muted/50 px-3 py-1.5">
                    <h3 className="flex-1 text-sm font-semibold">
                      {group.section} <span className="font-normal text-muted-foreground">· {group.rows.length}</span>
                      {group.category?.show_online === false ? (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                          Fora do cardápio digital
                        </span>
                      ) : null}
                    </h3>
                    {group.category ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs"
                        title="O cliente vê (ou não) esta seção no cardápio do QR Code; no salão nada muda"
                        onClick={() => void setSectionOnline(group.category as ProductCategory, group.category?.show_online === false)}
                      >
                        {group.category.show_online === false ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                        {group.category.show_online === false ? "Mostrar no digital" : "Ocultar do digital"}
                      </Button>
                    ) : null}
                    {group.category && position >= 0 ? (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Subir a seção ${group.section}`}
                          disabled={position === 0}
                          onClick={() => void moveSection(group.category as ProductCategory, -1)}
                        >
                          <ChevronUp className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Descer a seção ${group.section}`}
                          disabled={position === orderedCategories.length - 1}
                          onClick={() => void moveSection(group.category as ProductCategory, 1)}
                        >
                          <ChevronDown className="size-4" />
                        </Button>
                      </>
                    ) : null}
                  </header>
                  <div className="divide-y">
                    {group.rows.map((row) => {
                      const index = fullSection.findIndex((r) => r.product.id === row.product.id)
                      return (
                        <MenuLine
                          key={row.product.id}
                          row={row}
                          first={index <= 0}
                          last={index === fullSection.length - 1}
                          onMove={(direction) => void moveItem(row, direction)}
                          onSoldOut={(soldOut) => void setSoldOut(row.product, soldOut)}
                          onPrice={(text) => savePrice(row.product, text)}
                          onRecipe={() => setRecipeFor(row.product)}
                          onEdit={() => onEdit(row.product)}
                          onPhoto={() => choosePhoto(row.product)}
                          uploading={uploading && photoFor?.id === row.product.id}
                          menu={rowMenu(row)}
                          hiddenOnline={row.product.show_online === false}
                        />
                      )
                    })}
                  </div>
                </section>
              )
            })
          )}
        </div>
      )}

      {qrOpen && profile ? (
        <MenuQrDialog
          orgId={profile.organization_id}
          store={organization.data?.trade_name || organization.data?.name || "Cardápio"}
          onClose={() => setQrOpen(false)}
        />
      ) : null}

      {recipeFor ? (
        <RecipeDialog
          key={recipeFor.id}
          open
          onOpenChange={(open) => (!open ? setRecipeFor(null) : undefined)}
          recipe={recipeList.find((r) => r.product_id === recipeFor.id) ?? null}
          products={products}
          recipes={recipeList}
          initialProductId={recipeFor.id}
        />
      ) : null}
    </div>
  )
}

function MenuLine({
  row,
  first,
  last,
  onMove,
  onSoldOut,
  onPrice,
  onRecipe,
  onEdit,
  onPhoto,
  uploading,
  menu,
  hiddenOnline,
}: {
  row: MenuRow
  first: boolean
  last: boolean
  onMove: (direction: -1 | 1) => void
  onSoldOut: (soldOut: boolean) => void
  onPrice: (text: string) => Promise<boolean>
  onRecipe: () => void
  onEdit: () => void
  onPhoto: () => void
  uploading: boolean
  menu: ReactNode
  hiddenOnline: boolean
}) {
  const { product } = row
  const [priceText, setPriceText] = useState<string | null>(null)

  async function commitPrice() {
    if (priceText == null) return
    if (await onPrice(priceText)) setPriceText(null)
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm md:flex-nowrap", !product.active && "opacity-60")}>
      <div className="flex flex-col">
        <Button type="button" variant="ghost" size="icon-xs" className="h-4" aria-label={`Subir ${product.name}`} disabled={first} onClick={() => onMove(-1)}>
          <ChevronUp className="size-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="icon-xs" className="h-4" aria-label={`Descer ${product.name}`} disabled={last} onClick={() => onMove(1)}>
          <ChevronDown className="size-3.5" />
        </Button>
      </div>
      <button
        type="button"
        onClick={onPhoto}
        aria-label={product.image_url ? `Trocar foto de ${product.name}` : `Adicionar foto de ${product.name}`}
        className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40 text-muted-foreground hover:border-primary"
      >
        {uploading ? (
          <span className="text-[10px]">...</span>
        ) : product.image_url ? (
          <img src={product.image_url} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          <KindIcon row={row} />
        )}
      </button>
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={cn("truncate font-medium", row.soldOut && "line-through decoration-2")}>{product.name}</span>
          {row.soldOut ? (
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-500/15 dark:text-red-300">
              Esgotado hoje
            </span>
          ) : null}
          {!product.active ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">Inativo</span> : null}
          {hiddenOnline ? (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
              title="Não aparece no cardápio do QR Code; o garçom continua lançando"
            >
              <EyeOff className="size-3" />
              Só no salão
            </span>
          ) : null}
          {row.optionCount > 0 ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
              {row.optionCount} {row.optionCount === 1 ? "opção" : "opções"}
            </span>
          ) : null}
        </div>
        {row.unitWarning ? (
          <div className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
            <AlertTriangle className="size-3" />
            {row.unitWarning}
          </div>
        ) : product.description ? (
          <div className="truncate text-xs text-muted-foreground">{product.description}</div>
        ) : null}
      </div>

      <div className="flex w-28 items-center gap-1 text-xs text-muted-foreground" title="Onde é preparado">
        {product.prep_station === "bar" ? <GlassWater className="size-3.5" /> : product.prep_station === "none" ? <Package className="size-3.5" /> : <ChefHat className="size-3.5" />}
        {prepLabel(product)}
      </div>

      <div className="w-24 text-right">
        {priceText == null ? (
          <button
            type="button"
            className="rounded px-1 font-semibold tabular-nums hover:bg-muted"
            title="Clique para mudar o preço"
            aria-label={`Preço de ${product.name}`}
            onClick={() => setPriceText(String(product.price).replace(".", ","))}
          >
            {formatBRL(Number(product.price))}
          </button>
        ) : (
          <Input
            autoFocus
            className="h-7 text-right"
            inputMode="decimal"
            aria-label={`Novo preço de ${product.name}`}
            value={priceText}
            onChange={(e) => setPriceText(e.target.value)}
            onBlur={() => void commitPrice()}
            onKeyDown={(e) => {
              if (e.key === "Enter") void commitPrice()
              if (e.key === "Escape") setPriceText(null)
            }}
          />
        )}
      </div>

      <div className="w-28 text-right text-xs">
        {row.marginPct != null ? (
          <span className={cn("font-semibold", TONE_TEXT[marginTone(row.marginPct)])} title={`Custo ${formatBRL(row.cost ?? 0)}${row.costSource === "recipe" ? " pela ficha técnica" : ""}`}>
            Margem {row.marginPct.toFixed(0)}%
          </span>
        ) : row.needsRecipe ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-red-600 dark:text-red-400" title="Prato sem ficha técnica: sem custo real e sem baixa dos ingredientes">
            <AlertTriangle className="size-3" />
            Sem ficha
          </span>
        ) : (
          <span className="text-muted-foreground">Sem custo</span>
        )}
      </div>

      <div className={cn("w-36 text-right text-xs", row.stock.tone ? cn("font-medium", TONE_TEXT[row.stock.tone]) : "text-muted-foreground")}>
        {row.stock.label}
      </div>

      <div className="flex items-center gap-1">
        <Button
          type="button"
          size="sm"
          variant={row.soldOut ? "default" : "outline"}
          className="h-7 px-2 text-xs"
          onClick={() => onSoldOut(!row.soldOut)}
          title={row.soldOut ? "Volta a aparecer na comanda" : "Tira da comanda só hoje; amanhã volta sozinho"}
        >
          <CircleSlash className="size-3.5" />
          {row.soldOut ? "Voltar" : "Esgotado hoje"}
        </Button>
        {row.kind !== "ingredient" && (row.product.product_kind === "food" || row.hasRecipe) ? (
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={onRecipe}>
            <BookOpenText className="size-3.5" />
            Ficha
          </Button>
        ) : null}
        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Editar ${product.name}`} onClick={onEdit}>
          <Pencil className="size-4" />
        </Button>
        {menu}
      </div>
    </div>
  )
}

/** O cliente vê o item no cardápio digital (item e seção não ocultos). */
function isOnline(row: MenuRow, categories: ProductCategory[]) {
  if (row.product.show_online === false) return false
  const category = categories.find((c) => c.id === row.product.category_id)
  return category?.show_online !== false
}
