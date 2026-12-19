import { useMemo, useState } from "react"
import type { FormEvent } from "react"
import {
  AlertTriangle,
  Barcode,
  Boxes,
  Download,
  FileSpreadsheet,
  Grid3x3,
  Layers,
  Package,
  Pencil,
  Pill,
  Plus,
  Power,
  RefreshCw,
  Ruler,
  Search,
  Tags,
  Trash2,
  Utensils,
} from "lucide-react"

import { BentoGrid } from "@/components/bento/BentoGrid"
import { MetricCard } from "@/components/bento/MetricCard"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import {
  useBranches,
  useCreateProduct,
  useCreateProductCategory,
  useCreateProductVariant,
  useDeleteProduct,
  useDeleteProductCategory,
  useDeleteProductVariant,
  useImportProductCatalog,
  useProductCategories,
  useProducts,
  useProductVariants,
  useUpdateProduct,
  useUpdateProductCategory,
  useOrganization,
  useUpdateProductVariant,
} from "@/hooks/useUnyxData"
import { ProductExtrasPanel } from "@/features/pos/ProductExtrasPanel"
import { ProductGridDialog } from "@/features/pos/ProductGridDialog"
import { ProductPhotoButton } from "@/features/pos/ProductPhotoButton"
import { useAuth } from "@/app/providers/auth-context"
import { uploadProductImage } from "@/services/productImages"
import { toast } from "sonner"
import { hasGrid } from "@/features/pos/productGrid"
import { ProductXmlImportDialog } from "@/features/pos/ProductXmlImportDialog"
import { RestaurantMenuView } from "@/features/restaurant/RestaurantMenuView"
import { RestaurantItemWizard } from "@/features/restaurant/RestaurantItemWizard"
import { parsePizzaPrices, restaurantItemType, restaurantTypeDefaults } from "@/features/restaurant/restaurantProduct"
import type { WizardStep } from "@/features/restaurant/restaurantWizard"
import { ProductFiscalFields } from "./ProductFiscalFields"
import { emptyFiscalForm, fiscalFormFrom, fiscalFormToInput, type ProductFiscalForm } from "./productFiscal"
import { draftCost, draftToItems, emptyRecipeDraft, hasRecipe, recipeDraftFrom, type RecipeDraft } from "@/features/recipes/recipeDraft"
import { useDeleteRecipe, useRecipes, useSaveRecipe } from "@/hooks/useRecipes"
import { isPizzaFlavor } from "@/features/restaurant/pizzaMath"
import { usePizzaConfig } from "@/hooks/usePizza"
import { fromGroupDrafts, productGroups, toGroupDrafts, type OptionGroupDraft } from "@/features/restaurant/menuOptions"
import { formatCurrency } from "@/lib/format"
import { cellToText, getCell, normalizeColumn, parseSpreadsheet } from "@/lib/spreadsheet"
import { useAppStore } from "@/store/useAppStore"
import type {
  Branch,
  Product,
  ProductCategory,
  ProductCategorySegment,
  ProductKind,
  ProductVariant,
} from "@/types/domain"
import type {
  ProductCategoryInput,
  ProductCatalogImportInput,
  ProductInput,
  ProductVariantInput,
} from "@/services/unyxApi"

const textAreaClass =
  "min-h-20 w-full rounded-lg border bg-white px-2.5 py-2 text-sm outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-[color:var(--bg-surface)]"

const productKindLabel: Record<ProductKind, string> = {
  retail: "Varejo",
  food: "Alimento / preparo",
  medicine: "Medicamento",
  service: "Servico",
}

const productKindOptions: Array<{ value: ProductKind; label: string }> = [
  { value: "retail", label: productKindLabel.retail },
  { value: "food", label: productKindLabel.food },
  { value: "medicine", label: productKindLabel.medicine },
  { value: "service", label: productKindLabel.service },
]

const segmentLabel: Record<ProductCategorySegment, string> = {
  all: "Todos",
  supermarket: "Supermercado",
  retail_store: "Atacado / Varejo",
  restaurant: "Restaurante",
  pharmacy: "Farmacia",
  other: "Outro",
}

const segmentOptions: Array<{ value: ProductCategorySegment; label: string }> =
  [
    { value: "all", label: segmentLabel.all },
    { value: "supermarket", label: segmentLabel.supermarket },
    { value: "retail_store", label: segmentLabel.retail_store },
    { value: "restaurant", label: segmentLabel.restaurant },
    { value: "pharmacy", label: segmentLabel.pharmacy },
    { value: "other", label: segmentLabel.other },
  ]

const unitOptions = [
  ["un", "Unidade (un)"],
  ["kg", "Quilograma (kg)"],
  ["g", "Grama (g)"],
  ["L", "Litro (L)"],
  ["ml", "Mililitro (ml)"],
  ["cx", "Caixa (cx)"],
  ["pct", "Pacote (pct)"],
  ["dose", "Dose"],
  ["porcao", "Porcao"],
]

type ProductForm = {
  branch_id: string
  category_id: string
  name: string
  description: string
  barcode: string
  sku: string
  category: string
  brand: string
  product_kind: ProductKind
  size_label: string
  dosage: string
  unit: string
  price: string
  cost_price: string
  stock_quantity: string
  min_stock_quantity: string
  max_stock_quantity: string
  track_inventory: boolean
  allow_fractional_quantity: boolean
  perishable: boolean
  prescription_required: boolean
  controlled_substance: boolean
  preparation_time_minutes: string
  prep_station: "" | "kitchen" | "bar" | "none"
  option_groups: OptionGroupDraft[]
  /** Restaurante: falso = insumo (não vai para o cardápio). */
  menu_item: boolean
  /** Pizzaria: sabor com preço por tamanho (id do tamanho → texto). */
  is_pizza: boolean
  pizza_prices: Record<string, string>
  /** Era sabor de pizza ao abrir (para limpar os preços se virar prato comum). */
  had_pizza: boolean
  /** NCM, CFOP, CSOSN... (NFC-e). */
  fiscal: ProductFiscalForm
  active: boolean
}

type CategoryForm = {
  branch_id: string
  name: string
  description: string
  segment: ProductCategorySegment
  active: boolean
}

type VariantForm = {
  name: string
  barcode: string
  sku: string
  price: string
  cost_price: string
  stock_quantity: string
  sort_order: string
  active: boolean
}

function emptyProductForm(branchId?: string | null): ProductForm {
  return {
    branch_id: branchId ?? "",
    category_id: "",
    name: "",
    description: "",
    barcode: "",
    sku: "",
    category: "",
    brand: "",
    product_kind: "retail",
    size_label: "",
    dosage: "",
    unit: "un",
    price: "",
    cost_price: "",
    stock_quantity: "0",
    min_stock_quantity: "0",
    max_stock_quantity: "",
    track_inventory: true,
    allow_fractional_quantity: false,
    perishable: false,
    prescription_required: false,
    controlled_substance: false,
    preparation_time_minutes: "",
    prep_station: "",
    option_groups: [],
    menu_item: true,
    is_pizza: false,
    pizza_prices: {},
    had_pizza: false,
    fiscal: emptyFiscalForm(),
    active: true,
  }
}

function emptyCategoryForm(branchId?: string | null): CategoryForm {
  return {
    branch_id: branchId ?? "",
    name: "",
    description: "",
    segment: "all",
    active: true,
  }
}

function emptyVariantForm(product?: Product | null): VariantForm {
  return {
    name: "",
    barcode: "",
    sku: "",
    price: product ? String(product.price ?? 0) : "",
    cost_price:
      product?.cost_price != null ? String(product.cost_price) : "",
    stock_quantity: "0",
    sort_order: "0",
    active: true,
  }
}

function optionalMoney(value: string) {
  return value.trim() ? Math.max(0, Number(value) || 0) : null
}

function optionalMinutes(value: string) {
  return value.trim() ? Math.max(0, Math.round(Number(value) || 0)) : null
}

function productFormToInput(
  form: ProductForm,
  categories: ProductCategory[],
  pizzaSizeNames: Record<string, string> = {}
): ProductInput {
  const selectedCategory = categories.find((category) => category.id === form.category_id)
  const options = fromGroupDrafts(form.is_pizza ? [] : form.option_groups)
  if ("error" in options) throw new Error(options.error)
  // Sabor de pizza: o preço "de lista" é o menor entre os tamanhos (aparece como "a partir de").
  let pizza: Pick<ProductInput, "pizza_prices" | "price"> | null = null
  if (form.is_pizza) {
    const parsed = parsePizzaPrices(form.pizza_prices, pizzaSizeNames)
    if ("error" in parsed) throw new Error(parsed.error)
    pizza = { pizza_prices: parsed.prices, price: Math.min(...Object.values(parsed.prices)) }
  }
  return {
    ...(form.is_pizza || form.had_pizza ? { pizza_prices: null } : {}),
    option_groups: options.groups,
    menu_item: form.menu_item,
    branch_id: form.branch_id || null,
    category_id: form.category_id || null,
    name: form.name.trim(),
    description: form.description.trim() || null,
    barcode: form.barcode.trim() || null,
    sku: form.sku.trim() || null,
    category: form.category.trim() || selectedCategory?.name || null,
    brand: form.brand.trim() || null,
    product_kind: form.product_kind,
    size_label: form.size_label.trim() || null,
    dosage: form.dosage.trim() || null,
    unit: form.unit.trim() || "un",
    price: Math.max(0, Number(form.price) || 0),
    cost_price: optionalMoney(form.cost_price),
    stock_quantity: Number(form.stock_quantity) || 0,
    min_stock_quantity: Math.max(0, Number(form.min_stock_quantity) || 0),
    max_stock_quantity: form.max_stock_quantity.trim() ? Math.max(0, Number(form.max_stock_quantity) || 0) : null,
    track_inventory: form.track_inventory,
    allow_fractional_quantity: form.allow_fractional_quantity,
    perishable: form.perishable,
    prescription_required: form.prescription_required,
    controlled_substance: form.controlled_substance,
    preparation_time_minutes: optionalMinutes(form.preparation_time_minutes),
    prep_station: form.prep_station || null,
    ...(pizza ?? {}),
  }
}

function categoryFormToInput(form: CategoryForm): ProductCategoryInput {
  return {
    branch_id: form.branch_id || null,
    name: form.name.trim(),
    description: form.description.trim() || null,
    segment: form.segment,
  }
}

function variantFormToInput(
  productId: string,
  form: VariantForm
): ProductVariantInput {
  return {
    product_id: productId,
    name: form.name.trim(),
    barcode: form.barcode.trim() || null,
    sku: form.sku.trim() || null,
    price: Math.max(0, Number(form.price) || 0),
    cost_price: optionalMoney(form.cost_price),
    stock_quantity: Number(form.stock_quantity) || 0,
    sort_order: Math.round(Number(form.sort_order) || 0),
  }
}

function productCategoryName(
  product: Product,
  categoriesById: Map<string, ProductCategory>
) {
  const structuredName = product.category_id
    ? categoriesById.get(product.category_id)?.name
    : null
  return (
    structuredName ??
    product.product_categories?.name ??
    product.category ??
    "Sem categoria"
  )
}

function branchName(branches: Branch[], branchId: string | null) {
  if (!branchId) return "Todas as filiais"
  return branches.find((branch) => branch.id === branchId)?.name ?? "Filial"
}

function isLowStock(product: Product) {
  if (!(product.track_inventory ?? true)) return false
  return product.active && product.stock_quantity <= (product.min_stock_quantity ?? 0)
}

function isOutOfStock(product: Product) {
  if (!(product.track_inventory ?? true)) return false
  return product.stock_quantity <= 0
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Rode supabase/pos_setup.sql no SQL Editor para ativar o modulo POS."
}

function normalizeLookup(value: string | null | undefined) {
  return normalizeColumn(value ?? "").replace(/_/g, " ")
}

function cellToNumber(value: unknown, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return value

  const text = cellToText(value).replace(/\s/g, "")
  if (!text) return fallback

  const decimalText = text.includes(",")
    ? text.replace(/\./g, "").replace(",", ".")
    : text
  const numericText = decimalText.replace(/[^\d.-]/g, "")
  const parsed = Number(numericText)

  return Number.isFinite(parsed) ? parsed : fallback
}

function optionalCellToNumber(value: unknown) {
  const text = cellToText(value)
  if (!text) return null
  return Math.max(0, cellToNumber(value, 0))
}

function cellToBoolean(value: unknown, fallback: boolean) {
  const text = normalizeLookup(cellToText(value))
  if (!text) return fallback

  if (["1", "sim", "s", "yes", "true", "ativo", "ativa"].includes(text)) {
    return true
  }

  if (["0", "nao", "n", "no", "false", "inativo", "inativa"].includes(text)) {
    return false
  }

  return fallback
}

function segmentFromText(
  value: string,
  fallback: ProductCategorySegment
): ProductCategorySegment {
  const text = normalizeLookup(value)
  if (!text) return fallback
  if (text.includes("super") || text.includes("mercado")) return "supermarket"
  if (text.includes("restaurante") || text.includes("lanchonete") || text.includes("food")) {
    return "restaurant"
  }
  if (text.includes("farmacia") || text.includes("drogaria") || text.includes("medic")) {
    return "pharmacy"
  }
  if (text.includes("varejo") || text.includes("atacado") || text.includes("loja")) {
    return "retail_store"
  }
  if (text.includes("todos") || text === "all") return "all"
  return "other"
}

function productKindFromText(value: string, fallback: ProductKind): ProductKind {
  const text = normalizeLookup(value)
  if (!text) return fallback
  if (text.includes("serv")) return "service"
  if (text.includes("med") || text.includes("farma")) return "medicine"
  if (text.includes("food") || text.includes("alimento") || text.includes("preparo")) {
    return "food"
  }
  return "retail"
}

function productKindFromSegment(segment: ProductCategorySegment): ProductKind {
  if (segment === "restaurant") return "food"
  if (segment === "pharmacy") return "medicine"
  return "retail"
}

function defaultFractionalByUnit(unit: string) {
  return ["kg", "g", "l", "ml"].includes(unit.trim().toLowerCase())
}

const catalogTemplateHeaders = [
  "filial",
  "setor",
  "categoria",
  "descricao_categoria",
  "produto",
  "descricao",
  "codigo_barras",
  "sku",
  "marca",
  "tipo_produto",
  "unidade",
  "preco",
  "custo",
  "estoque",
  "estoque_minimo",
  "controla_estoque",
  "fracionado",
  "perecivel",
  "receita",
  "controlado",
  "tempo_preparo",
  "tamanho",
  "preco_variacao",
  "sku_variacao",
  "codigo_barras_variacao",
  "estoque_variacao",
  "ativo",
]

function csvCell(value: string | number | null) {
  const text = String(value ?? "")
  return text.includes(";") || text.includes('"') || text.includes("\n")
    ? `"${text.replace(/"/g, '""')}"`
    : text
}

function downloadCatalogTemplate() {
  const examples = [
    [
      "Loja principal",
      "Supermercado",
      "Mercearia",
      "Produtos secos",
      "Arroz tipo 1 5kg",
      "Pacote 5kg",
      "7890000000010",
      "ARR-5KG",
      "Marca A",
      "Varejo",
      "un",
      "25,90",
      "18,00",
      "50",
      "5",
      "sim",
      "nao",
      "nao",
      "nao",
      "nao",
      "",
      "",
      "",
      "",
      "",
      "",
      "sim",
    ],
    [
      "Loja principal",
      "Restaurante",
      "Pizzas",
      "Cardapio",
      "Pizza margerita",
      "Molho, queijo e tomate",
      "",
      "PIZ-MARG",
      "",
      "Alimento",
      "un",
      "50,00",
      "22,00",
      "0",
      "0",
      "nao",
      "nao",
      "sim",
      "nao",
      "nao",
      "25",
      "Grande",
      "65,00",
      "PIZ-MARG-G",
      "",
      "0",
      "sim",
    ],
    [
      "Loja principal",
      "Farmacia",
      "Medicamentos",
      "Medicamentos controlados e comuns",
      "Dipirona 500mg",
      "Comprimido",
      "7890000000027",
      "DIP-500",
      "Marca Farma",
      "Medicamento",
      "cx",
      "12,50",
      "7,00",
      "30",
      "4",
      "sim",
      "nao",
      "nao",
      "nao",
      "nao",
      "",
      "",
      "",
      "",
      "",
      "",
      "sim",
    ],
  ]
  const csv = [catalogTemplateHeaders, ...examples]
    .map((row) => row.map(csvCell).join(";"))
    .join("\n")
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = "modelo_importacao_catalogo_pdv.csv"
  link.click()
  URL.revokeObjectURL(url)
}

function ProductsImportDialog({
  branches,
  selectedBranchId,
}: {
  branches: Branch[]
  selectedBranchId: string | null
}) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<ProductCatalogImportInput[]>([])
  const [errors, setErrors] = useState<string[]>([])
  const [fileName, setFileName] = useState("")
  const [defaultBranchId, setDefaultBranchId] = useState(selectedBranchId ?? "")
  const [defaultSegment, setDefaultSegment] =
    useState<ProductCategorySegment>("all")
  const [updateExisting, setUpdateExisting] = useState(true)
  const importCatalog = useImportProductCatalog()

  const activeBranches = useMemo(
    () => branches.filter((branch) => branch.active),
    [branches]
  )

  const preview = useMemo(() => {
    const categories = new Set(
      rows
        .filter((row) => row.category_name)
        .map((row) =>
          [
            row.branch_id ?? "global",
            row.segment,
            normalizeLookup(row.category_name ?? ""),
          ].join(":")
        )
    )

    return {
      categories: categories.size,
      products: rows.filter((row) => row.name).length,
      variants: rows.filter((row) => row.variant_name).length,
    }
  }, [rows])

  function openDialog() {
    setDefaultBranchId(selectedBranchId ?? "")
    setOpen(true)
  }

  async function handleFile(file: File | null) {
    setRows([])
    setErrors([])
    setFileName(file?.name ?? "")

    if (!file) return

    try {
      const parsed = await parseSpreadsheet(file)
      const branchByName = new Map(
        activeBranches.map((branch) => [normalizeLookup(branch.name), branch.id])
      )
      const fallbackBranchId = defaultBranchId || null
      const nextRows: ProductCatalogImportInput[] = []
      const nextErrors: string[] = []

      parsed.forEach((row, index) => {
        const lineNumber = index + 2
        const branchName = cellToText(getCell(row, ["filial", "loja", "unidade"]))
        const branchId = branchName
          ? branchByName.get(normalizeLookup(branchName)) ?? ""
          : fallbackBranchId

        if (branchName && !branchId) {
          nextErrors.push(`Linha ${lineNumber}: filial "${branchName}" nao encontrada.`)
          return
        }

        const segment = segmentFromText(
          cellToText(getCell(row, ["setor", "segmento", "tipo_setor"])),
          defaultSegment
        )
        const categoryName = cellToText(
          getCell(row, ["categoria", "grupo", "departamento"])
        )
        const productName = cellToText(
          getCell(row, ["produto", "nome", "nome_produto", "descricao_produto"])
        )
        const variantName = cellToText(
          getCell(row, ["variacao", "variante", "tamanho", "sabor", "dose"])
        )

        if (!categoryName && !productName) {
          nextErrors.push(`Linha ${lineNumber}: informe categoria ou produto.`)
          return
        }

        if (variantName && !productName) {
          nextErrors.push(`Linha ${lineNumber}: variacao precisa de um produto.`)
          return
        }

        const unit = cellToText(getCell(row, ["unidade", "un"])) || "un"
        const kindFallback = productKindFromSegment(segment)
        const productKind = productKindFromText(
          cellToText(getCell(row, ["tipo_produto", "natureza", "classe"])),
          kindFallback
        )
        const active = cellToBoolean(getCell(row, ["ativo", "status"]), true)
        const trackInventory = cellToBoolean(
          getCell(row, ["controla_estoque", "estoque_controlado"]),
          productKind !== "service"
        )
        const allowFractional = cellToBoolean(
          getCell(row, ["fracionado", "permite_fracionado"]),
          defaultFractionalByUnit(unit)
        )

        nextRows.push({
          branch_id: branchId || null,
          segment,
          category_name: categoryName || null,
          category_description:
            cellToText(getCell(row, ["descricao_categoria", "desc_categoria"])) ||
            null,
          name: productName || null,
          description:
            cellToText(getCell(row, ["descricao", "descricao_produto", "obs"])) ||
            null,
          barcode:
            cellToText(getCell(row, ["codigo_barras", "codigo", "ean", "gtin"])) ||
            null,
          sku: cellToText(getCell(row, ["sku", "referencia"])) || null,
          brand: cellToText(getCell(row, ["marca", "fabricante"])) || null,
          product_kind: productKind,
          size_label:
            cellToText(getCell(row, ["tamanho_produto", "embalagem"])) || null,
          dosage: cellToText(getCell(row, ["dosagem", "concentracao"])) || null,
          unit,
          price: Math.max(0, cellToNumber(getCell(row, ["preco", "valor"]), 0)),
          cost_price: optionalCellToNumber(getCell(row, ["custo", "preco_custo"])),
          stock_quantity: Math.max(
            0,
            cellToNumber(getCell(row, ["estoque", "quantidade"]), 0)
          ),
          min_stock_quantity: Math.max(
            0,
            cellToNumber(getCell(row, ["estoque_minimo", "minimo"]), 0)
          ),
          track_inventory: trackInventory,
          allow_fractional_quantity: allowFractional,
          perishable: cellToBoolean(getCell(row, ["perecivel"]), false),
          prescription_required: cellToBoolean(
            getCell(row, ["receita", "exige_receita"]),
            false
          ),
          controlled_substance: cellToBoolean(
            getCell(row, ["controlado", "substancia_controlada"]),
            false
          ),
          preparation_time_minutes: optionalCellToNumber(
            getCell(row, ["tempo_preparo", "preparo_minutos"])
          ),
          active,
          variant_name: variantName || null,
          variant_barcode:
            cellToText(
              getCell(row, [
                "codigo_barras_variacao",
                "codigo_variacao",
                "ean_variacao",
              ])
            ) || null,
          variant_sku:
            cellToText(getCell(row, ["sku_variacao", "referencia_variacao"])) ||
            null,
          variant_price: optionalCellToNumber(
            getCell(row, ["preco_variacao", "valor_variacao"])
          ),
          variant_cost_price: optionalCellToNumber(
            getCell(row, ["custo_variacao", "preco_custo_variacao"])
          ),
          variant_stock_quantity: optionalCellToNumber(
            getCell(row, ["estoque_variacao", "quantidade_variacao"])
          ),
          variant_sort_order: Math.round(
            cellToNumber(getCell(row, ["ordem_variacao", "ordem"]), 0)
          ),
          variant_active: cellToBoolean(
            getCell(row, ["ativo_variacao", "variacao_ativa"]),
            active
          ),
        })
      })

      setRows(nextRows)
      setErrors(nextErrors)
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "Nao foi possivel ler a planilha."])
    }
  }

  async function handleImport() {
    const result = await importCatalog.mutateAsync({
      rows,
      options: { update_existing: updateExisting },
    })
    setErrors(result.errors)

    if (result.created > 0 || (result.updated ?? 0) > 0) {
      setRows([])
      setFileName("")
      if (result.errors.length === 0) setOpen(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" type="button" onClick={openDialog}>
        <FileSpreadsheet className="size-4" />
        Importar
      </Button>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Importar catálogo por setor</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-lg border bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
            A planilha pode misturar supermercado, restaurante, farmacia, varejo e
            geral. Categorias são criadas automaticamente por setor e filial. Use
            .xlsx ou .csv.
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="font-medium">Filial padrão</span>
              <Select value={defaultBranchId} onValueChange={(value) => setDefaultBranchId(value)} options={[{ value: "", label: "Todas as filiais" }, ...activeBranches.map((branch) => ({ value: branch.id, label: branch.name }))]} />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Setor padrão</span>
              <Select value={defaultSegment} onValueChange={(value) => setDefaultSegment(value as ProductCategorySegment)} options={[...segmentOptions.map((option) => ({ value: option.value, label: option.label }))]} />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={downloadCatalogTemplate}
            >
              <Download className="size-4" />
              Baixar modelo
            </Button>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={updateExisting}
                onChange={(event) => setUpdateExisting(event.target.checked)}
              />
              Atualizar produtos e variações existentes
            </label>
          </div>

          <Input
            type="file"
            accept=".xlsx,.csv"
            onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
          />

          {fileName ? (
            <div className="grid gap-2 rounded-lg border bg-white p-3 text-sm sm:grid-cols-4 dark:bg-[color:var(--bg-surface)]">
              <div>
                <div className="text-xs text-muted-foreground">Arquivo</div>
                <div className="font-medium">{fileName}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Categorias</div>
                <div className="font-medium">{preview.categories}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Produtos</div>
                <div className="font-medium">{preview.products}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Variações</div>
                <div className="font-medium">{preview.variants}</div>
              </div>
            </div>
          ) : null}

          <div className="rounded-lg border bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
            Colunas aceitas: filial, setor, categoria, produto, codigo_barras,
            sku, marca, tipo_produto, unidade, preço, custo, estoque,
            estoque_minimo, tamanho/variação, preco_variacao, sku_variacao e
            codigo_barras_variacao.
          </div>

          {errors.length > 0 ? (
            <div className="max-h-44 overflow-auto rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300">
              {errors.slice(0, 14).map((error) => (
                <div key={error}>{error}</div>
              ))}
              {errors.length > 14 ? <div>...mais {errors.length - 14}</div> : null}
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            disabled={rows.length === 0 || importCatalog.isPending}
            onClick={() => void handleImport()}
          >
            {importCatalog.isPending ? "Importando..." : "Importar catalogo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PosProductsPage() {
  const organizationSegment = useOrganization().data?.segment
  const isRestaurant = organizationSegment === "restaurant"
  // Atacado/Varejo: sem campos de farmácia (dosagem, receita, controlado) e de cozinha (tempo de preparo).
  const isRetail = organizationSegment === "retail_store"
  const pizzaConfig = usePizzaConfig()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const branches = useBranches()
  const products = useProducts()
  const categories = useProductCategories()
  const variants = useProductVariants()
  const createProduct = useCreateProduct()
  const updateProduct = useUpdateProduct()
  const deleteProduct = useDeleteProduct()
  const createCategory = useCreateProductCategory()
  const updateCategory = useUpdateProductCategory()
  const deleteCategory = useDeleteProductCategory()
  const createVariant = useCreateProductVariant()
  const updateVariant = useUpdateProductVariant()
  const deleteVariant = useDeleteProductVariant()
  const recipes = useRecipes()
  const saveRecipe = useSaveRecipe()
  // Cadastro do prato em etapas: ficha técnica montada junto (salva depois do produto).
  const [wizardStep, setWizardStep] = useState<WizardStep>("item")
  const [recipeDraft, setRecipeDraft] = useState<RecipeDraft>(emptyRecipeDraft)
  const [recipeTouched, setRecipeTouched] = useState(false)
  const [withRecipe, setWithRecipe] = useState(true)
  const deleteRecipe = useDeleteRecipe()

  const [activeView, setActiveView] = useState<"products" | "categories">("products")
  const [productDialogOpen, setProductDialogOpen] = useState(false)
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false)
  const [variantDialogOpen, setVariantDialogOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  // Foto escolhida antes de criar o produto; vai depois que ele existe.
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null)
  const { profile } = useAuth()
  const [editingCategory, setEditingCategory] = useState<ProductCategory | null>(null)
  const [variantProduct, setVariantProduct] = useState<Product | null>(null)
  const [editingVariant, setEditingVariant] = useState<ProductVariant | null>(null)
  const [productForm, setProductForm] = useState<ProductForm>(
    emptyProductForm(selectedBranchId)
  )
  const [categoryForm, setCategoryForm] = useState<CategoryForm>(
    emptyCategoryForm(selectedBranchId)
  )
  const [variantForm, setVariantForm] = useState<VariantForm>(emptyVariantForm())
  const [formError, setFormError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [categoryFilter, setCategoryFilter] = useState("")
  const [kindFilter, setKindFilter] = useState("")
  const [stockFilter, setStockFilter] = useState("all")

  const allProducts = useMemo(() => products.data ?? [], [products.data])
  const allCategories = useMemo(() => categories.data ?? [], [categories.data])
  const allVariants = useMemo(() => variants.data ?? [], [variants.data])
  // Grade (tamanho × cor): o produto é lido da lista, para a janela acompanhar o que acabou de salvar.
  const [grid, setGrid] = useState<{ productId: string; tab?: "setup" | "stock" } | null>(null)
  const gridProduct = grid ? allProducts.find((product) => product.id === grid.productId) ?? null : null
  const allBranches = useMemo(() => branches.data ?? [], [branches.data])

  const categoriesById = useMemo(() => {
    return new Map(allCategories.map((category) => [category.id, category]))
  }, [allCategories])

  const variantsByProduct = useMemo(() => {
    const grouped = new Map<string, ProductVariant[]>()
    allVariants.forEach((variant) => {
      const current = grouped.get(variant.product_id) ?? []
      current.push(variant)
      grouped.set(variant.product_id, current)
    })
    return grouped
  }, [allVariants])

  const categoryNames = useMemo(() => {
    const names = new Set<string>()
    allCategories.forEach((category) => names.add(category.name))
    allProducts.forEach((product) =>
      names.add(productCategoryName(product, categoriesById))
    )
    names.delete("Sem categoria")
    return Array.from(names).sort((a, b) => a.localeCompare(b))
  }, [allCategories, allProducts, categoriesById])

  const compatibleCategories = allCategories.filter((category) => {
    const branchMatches =
      !category.branch_id ||
      (Boolean(productForm.branch_id) && category.branch_id === productForm.branch_id)
    return branchMatches && (category.active || category.id === productForm.category_id)
  })

  const activeProducts = allProducts.filter((product) => product.active)
  const lowStockProducts = allProducts.filter(isLowStock)
  const loadError = products.error ?? categories.error ?? variants.error
  const isLoading = products.isLoading || categories.isLoading || variants.isLoading

  const filteredProducts = allProducts.filter((product) => {
    const categoryName = productCategoryName(product, categoriesById)
    const searchText = [
      product.name,
      product.barcode,
      product.sku,
      product.brand,
      product.description,
      categoryName,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
    const q = search.trim().toLowerCase()
    const matchesSearch = !q || searchText.includes(q)
    const matchesCategory = !categoryFilter || categoryName === categoryFilter
    const matchesKind = !kindFilter || product.product_kind === kindFilter
    const matchesStock =
      stockFilter === "all" ||
      (stockFilter === "low" && isLowStock(product)) ||
      (stockFilter === "out" && isOutOfStock(product)) ||
      (stockFilter === "inactive" && !product.active)
    return matchesSearch && matchesCategory && matchesKind && matchesStock
  })

  const selectedProductVariants = variantProduct
    ? variantsByProduct.get(variantProduct.id) ?? []
    : []

  function refetchAll() {
    void Promise.all([
      products.refetch(),
      categories.refetch(),
      variants.refetch(),
    ])
  }

  function setProductField<K extends keyof ProductForm>(
    key: K,
    value: ProductForm[K]
  ) {
    setProductForm((prev) => ({ ...prev, [key]: value }))
  }

  function setCategoryField<K extends keyof CategoryForm>(
    key: K,
    value: CategoryForm[K]
  ) {
    setCategoryForm((prev) => ({ ...prev, [key]: value }))
  }

  function setVariantField<K extends keyof VariantForm>(
    key: K,
    value: VariantForm[K]
  ) {
    setVariantForm((prev) => ({ ...prev, [key]: value }))
  }

  function handleProductBranchChange(branchId: string) {
    setProductForm((prev) => {
      const selectedCategory = prev.category_id
        ? categoriesById.get(prev.category_id)
        : null
      const categoryStillValid =
        !selectedCategory?.branch_id || selectedCategory.branch_id === branchId
      return {
        ...prev,
        branch_id: branchId,
        category_id: categoryStillValid ? prev.category_id : "",
      }
    })
  }

  function openCreateProduct() {
    setEditingProduct(null)
    setPendingPhoto(null)
    setFormError(null)
    const empty = emptyProductForm(selectedBranchId)
    // Restaurante começa em "Prato ou drink".
    setProductForm(isRestaurant ? { ...empty, ...restaurantTypeDefaults("dish") } : empty)
    resetRecipeDraft(null)
    setProductDialogOpen(true)
  }

  function openCreateRestaurantItem(kind: "menu" | "ingredient" | "pizza") {
    setEditingProduct(null)
    setFormError(null)
    setProductForm({
      ...emptyProductForm(selectedBranchId),
      ...restaurantTypeDefaults(kind === "menu" ? "dish" : kind),
    })
    resetRecipeDraft(null)
    setProductDialogOpen(true)
  }

  function resetRecipeDraft(productId: string | null) {
    setWizardStep("item")
    setRecipeTouched(false)
    setWithRecipe(true)
    setRecipeDraft(recipeDraftFrom(productId ? (recipes.data ?? []).find((r) => r.product_id === productId) : null))
  }

  function openEditProduct(product: Product) {
    resetRecipeDraft(product.id)
    setEditingProduct(product)
    setPendingPhoto(null)
    setFormError(null)
    setProductForm({
      branch_id: product.branch_id ?? "",
      category_id: product.category_id ?? "",
      name: product.name,
      description: product.description ?? "",
      barcode: product.barcode ?? "",
      sku: product.sku ?? "",
      category: product.category ?? "",
      brand: product.brand ?? "",
      product_kind: product.product_kind ?? "retail",
      size_label: product.size_label ?? "",
      dosage: product.dosage ?? "",
      unit: product.unit,
      price: String(product.price),
      cost_price: product.cost_price != null ? String(product.cost_price) : "",
      stock_quantity: String(product.stock_quantity ?? 0),
      min_stock_quantity: String(product.min_stock_quantity ?? 0),
      max_stock_quantity: product.max_stock_quantity != null ? String(product.max_stock_quantity) : "",
      track_inventory: product.track_inventory ?? true,
      allow_fractional_quantity: product.allow_fractional_quantity ?? false,
      perishable: product.perishable ?? false,
      prescription_required: product.prescription_required ?? false,
      controlled_substance: product.controlled_substance ?? false,
      preparation_time_minutes:
        product.preparation_time_minutes != null
          ? String(product.preparation_time_minutes)
          : "",
      prep_station: product.prep_station ?? "",
      option_groups: toGroupDrafts(productGroups(product)),
      menu_item: product.menu_item ?? true,
      is_pizza: isPizzaFlavor(product),
      had_pizza: isPizzaFlavor(product),
      pizza_prices: Object.fromEntries(
        Object.entries(product.pizza_prices ?? {}).map(([sizeId, price]) => [sizeId, String(price).replace(".", ",")])
      ),
      fiscal: fiscalFormFrom(product),
      active: product.active,
    })
    setProductDialogOpen(true)
  }

  function openCreateCategory() {
    setEditingCategory(null)
    setFormError(null)
    setCategoryForm(emptyCategoryForm(selectedBranchId))
    setCategoryDialogOpen(true)
  }

  function openEditCategory(category: ProductCategory) {
    setEditingCategory(category)
    setFormError(null)
    setCategoryForm({
      branch_id: category.branch_id ?? "",
      name: category.name,
      description: category.description ?? "",
      segment: category.segment,
      active: category.active,
    })
    setCategoryDialogOpen(true)
  }

  function openVariants(product: Product) {
    setVariantProduct(product)
    setEditingVariant(null)
    setVariantForm(emptyVariantForm(product))
    setFormError(null)
    setVariantDialogOpen(true)
  }

  function openEditVariant(variant: ProductVariant) {
    setEditingVariant(variant)
    setFormError(null)
    setVariantForm({
      name: variant.name,
      barcode: variant.barcode ?? "",
      sku: variant.sku ?? "",
      price: String(variant.price),
      cost_price: variant.cost_price != null ? String(variant.cost_price) : "",
      stock_quantity: String(variant.stock_quantity),
      sort_order: String(variant.sort_order),
      active: variant.active,
    })
  }

  async function handleProductSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    // Prato / sabor de pizza: confere cada etapa antes de gravar e leva para a etapa com problema.
    const itemType = isRestaurant ? restaurantItemType(productForm) : null
    const withSteps = itemType === "dish" || itemType === "pizza"
    const recipeToSave = withSteps && withRecipe && recipeTouched && hasRecipe(recipeDraft)
    const hadRecipe = Boolean(editingProduct && (recipes.data ?? []).some((r) => r.product_id === editingProduct.id))
    const byId = new Map(allProducts.map((p) => [p.id, p]))
    const checkedRecipe = recipeToSave ? draftToItems(recipeDraft, byId) : null
    // Ficha sem nenhuma linha usável: é opcional, o item salva sem ela.
    const parsedRecipe = checkedRecipe?.empty ? null : checkedRecipe
    if (withSteps) {
      if (!productForm.name.trim()) {
        setWizardStep("item")
        return setFormError("Dê um nome ao item.")
      }
      if (parsedRecipe?.error) {
        setWizardStep("recipe")
        return setFormError(parsedRecipe.error ?? null)
      }
      if (itemType === "dish" && !(Number(productForm.price) > 0)) {
        setWizardStep("sale")
        return setFormError("Informe o preço de venda.")
      }
    }
    try {
      let input: ProductInput
      try {
        input = productFormToInput(
          productForm,
          allCategories,
          Object.fromEntries((pizzaConfig.data?.sizes ?? []).map((s) => [s.id, s.name]))
        )
        input = { ...input, ...fiscalFormToInput(productForm.fiscal, editingProduct) }
      } catch (error) {
        if (withSteps) setWizardStep("sale")
        throw error
      }
      // Com ficha, o custo do prato é o da ficha (o banco mantém atualizado depois).
      if (withSteps && withRecipe && hasRecipe(recipeDraft)) {
        const portion = draftCost(recipeDraft, byId).portion
        if (portion > 0) input = { ...input, cost_price: Math.round(portion * 100) / 100 }
      }
      let productId = editingProduct?.id ?? null
      if (editingProduct) {
        await updateProduct.mutateAsync({
          productId: editingProduct.id,
          values: { ...input, active: productForm.active },
        })
      } else {
        const created = await createProduct.mutateAsync(input)
        productId = created.id
        // Se a ficha falhar, tentar de novo atualiza o item em vez de cadastrar outro.
        setEditingProduct(created)
        if (pendingPhoto && profile) {
          try {
            const url = await uploadProductImage(profile.organization_id, created.id, pendingPhoto)
            await updateProduct.mutateAsync({ productId: created.id, values: { image_url: url } })
          } catch (photoError) {
            toast.error(`Produto criado, mas a foto não foi: ${(photoError as Error).message}`)
          }
          setPendingPhoto(null)
        }
      }
      if (withSteps && !withRecipe && hadRecipe && productId) await deleteRecipe.mutateAsync(productId)
      if (parsedRecipe?.items && productId) {
        await saveRecipe.mutateAsync({
          productId,
          yieldPortions: parsedRecipe.yieldPortions!,
          instructions: recipeDraft.instructions,
          note: recipeDraft.note,
          items: parsedRecipe.items!,
        })
      }
      setProductDialogOpen(false)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Nao foi possivel salvar.")
    }
  }

  async function handleCategorySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    try {
      const input = categoryFormToInput(categoryForm)
      if (editingCategory) {
        await updateCategory.mutateAsync({
          categoryId: editingCategory.id,
          values: { ...input, active: categoryForm.active },
        })
      } else {
        await createCategory.mutateAsync(input)
      }
      setCategoryDialogOpen(false)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Nao foi possivel salvar.")
    }
  }

  async function handleVariantSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!variantProduct) return
    setFormError(null)
    try {
      const input = variantFormToInput(variantProduct.id, variantForm)
      if (editingVariant) {
        await updateVariant.mutateAsync({
          variantId: editingVariant.id,
          values: { ...input, active: variantForm.active },
        })
      } else {
        await createVariant.mutateAsync(input)
      }
      setEditingVariant(null)
      setVariantForm(emptyVariantForm(variantProduct))
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Nao foi possivel salvar.")
    }
  }

  async function toggleProductActive(product: Product) {
    await updateProduct.mutateAsync({
      productId: product.id,
      values: { active: !product.active },
    })
  }

  async function toggleCategoryActive(category: ProductCategory) {
    await updateCategory.mutateAsync({
      categoryId: category.id,
      values: { active: !category.active },
    })
  }

  async function toggleVariantActive(variant: ProductVariant) {
    await updateVariant.mutateAsync({
      variantId: variant.id,
      values: { active: !variant.active },
    })
  }

  async function handleDeleteProduct(product: Product) {
    if (!window.confirm(`Excluir o produto ${product.name}?`)) return
    await deleteProduct.mutateAsync(product.id)
  }

  async function handleDeleteCategory(category: ProductCategory) {
    const linkedProducts = allProducts.filter(
      (product) => product.category_id === category.id
    )

    if (linkedProducts.length === 0) {
      if (!window.confirm(`Excluir a categoria ${category.name}?`)) return
      await deleteCategory.mutateAsync({ categoryId: category.id })
      return
    }

    const deleteLinkedProducts = window.confirm(
      `A categoria ${category.name} possui ${linkedProducts.length} produto(s) vinculado(s).\n\nOK: excluir a categoria e todos os produtos vinculados.\nCancelar: manter os produtos e excluir somente a categoria.`
    )

    if (!deleteLinkedProducts) {
      const onlyCategory = window.confirm(
        `Excluir somente a categoria ${category.name} e manter os produtos sem categoria estruturada?`
      )
      if (!onlyCategory) return
    }

    await deleteCategory.mutateAsync({
      categoryId: category.id,
      deleteLinkedProducts,
    })
  }

  async function handleDeleteVariant(variant: ProductVariant) {
    if (!window.confirm(`Excluir a variacao ${variant.name}?`)) return
    await deleteVariant.mutateAsync(variant.id)
  }

  const categoriesCard = (
              <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
                <CardHeader>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <CardTitle>{isRestaurant ? "Seções do cardápio" : "Categorias do catálogo"}</CardTitle>
                    <Button type="button" onClick={openCreateCategory}>
                      <Plus className="size-4" />
                      Nova categoria
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {allCategories.length === 0 ? (
                    <StateBlock
                      title="Nenhuma categoria cadastrada"
                      description="Crie categorias para organizar supermercados, restaurantes, farmacias e varejo."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="px-4 py-3 font-medium">Categoria</th>
                            <th className="px-4 py-3 font-medium">Segmento</th>
                            <th className="px-4 py-3 font-medium">Filial</th>
                            <th className="px-4 py-3 font-medium">Status</th>
                            <th className="px-4 py-3" />
                          </tr>
                        </thead>
                        <tbody>
                          {allCategories.map((category) => (
                            <tr
                              key={category.id}
                              className="border-b last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <td className="px-4 py-3">
                                <div className="font-medium">{category.name}</div>
                                {category.description ? (
                                  <div className="text-xs text-muted-foreground">
                                    {category.description}
                                  </div>
                                ) : null}
                              </td>
                              <td className="px-4 py-3">
                                {segmentLabel[category.segment] ?? category.segment}
                              </td>
                              <td className="px-4 py-3 text-muted-foreground">
                                {branchName(allBranches, category.branch_id)}
                              </td>
                              <td className="px-4 py-3">
                                <Badge
                                  variant={category.active ? "outline" : "secondary"}
                                >
                                  {category.active ? "Ativa" : "Inativa"}
                                </Badge>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex justify-end gap-1">
                                  <Button
                                    variant="outline"
                                    size="icon"
                                    type="button"
                                    onClick={() => openEditCategory(category)}
                                    aria-label={`Editar ${category.name}`}
                                  >
                                    <Pencil className="size-4" />
                                  </Button>
                                  <Button
                                    variant="outline"
                                    size="icon"
                                    type="button"
                                    onClick={() => void toggleCategoryActive(category)}
                                    aria-label={
                                      category.active ? "Desativar" : "Ativar"
                                    }
                                  >
                                    <Power className="size-4" />
                                  </Button>
                                  <Button
                                    variant="destructive"
                                    size="icon"
                                    type="button"
                                    onClick={() => void handleDeleteCategory(category)}
                                    aria-label={`Excluir ${category.name}`}
                                  >
                                    <Trash2 className="size-4" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
  )

  return (
    <>
      <PageHeader
        large
        title={isRestaurant ? "Cardápio" : "Catálogo PDV"}
        description={
          isRestaurant
            ? "Pratos, bebidas e insumos: preço, margem pela ficha técnica, preparo e o que acabou hoje."
            : "Produtos, categorias, tamanhos e regras comerciais por segmento."
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              type="button"
              onClick={refetchAll}
              aria-label="Atualizar catálogo"
            >
              <RefreshCw className="size-4" />
            </Button>
            <ProductsImportDialog
              branches={allBranches}
              selectedBranchId={selectedBranchId}
            />
            {isRestaurant ? null : <ProductXmlImportDialog products={allProducts} branchId={selectedBranchId ?? null} />}
            <Button variant="outline" type="button" onClick={openCreateCategory}>
              <Tags className="size-4" />
              {isRestaurant ? "Nova seção" : "Nova categoria"}
            </Button>
            <Button type="button" onClick={isRestaurant ? () => openCreateRestaurantItem("menu") : openCreateProduct}>
              <Plus className="size-4" />
              {isRestaurant ? "Novo item" : "Novo produto"}
            </Button>
          </div>
        }
      />

      <div className="space-y-6 p-6">
        {isLoading ? (
          <StateBlock type="loading" title="Carregando catálogo" />
        ) : loadError ? (
          <StateBlock
            type="error"
            title="Erro ao carregar catálogo"
            description={errorMessage(loadError)}
          />
        ) : (
          <>
            {isRestaurant ? (
              <RestaurantMenuView
                products={allProducts}
                categories={allCategories}
                onCreate={openCreateRestaurantItem}
                onEdit={openEditProduct}
                onDelete={(product) => void handleDeleteProduct(product)}
                onToggleActive={(product) => void toggleProductActive(product)}
                sectionsPanel={categoriesCard}
                ingredientsActions={<ProductXmlImportDialog products={allProducts} branchId={selectedBranchId ?? null} asIngredients />}
              />
            ) : (
            <>
            <BentoGrid>
              <MetricCard
                title="Produtos"
                value={allProducts.length}
                detail={`${activeProducts.length} ativos no PDV`}
                icon={<Package className="size-5" />}
              />
              <MetricCard
                title="Categorias"
                value={allCategories.length}
                detail="Estruturadas por segmento"
                icon={<Tags className="size-5" />}
              />
              <MetricCard
                title="Variações"
                value={allVariants.length}
                detail="Tamanhos, sabores, doses e SKUs"
                icon={<Ruler className="size-5" />}
              />
              <MetricCard
                title="Alertas"
                value={lowStockProducts.length}
                detail="Produtos com estoque baixo"
                icon={<AlertTriangle className="size-5" />}
              />
            </BentoGrid>

            <div className="mx-auto flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg border bg-[color:var(--bg-surface)] p-1 shadow-sm">
              <Button
                type="button"
                variant={activeView === "products" ? "default" : "ghost"}
                size="sm"
                className="h-8 shrink-0 rounded-md px-3 text-xs"
                onClick={() => setActiveView("products")}
              >
                <Package className="size-3.5" />
                Produtos
              </Button>
              <Button
                type="button"
                variant={activeView === "categories" ? "default" : "ghost"}
                size="sm"
                className="h-8 shrink-0 rounded-md px-3 text-xs"
                onClick={() => setActiveView("categories")}
              >
                <Layers className="size-3.5" />
                Categorias
              </Button>
            </div>

            {activeView === "products" ? (
              <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
                <CardHeader>
                  <CardTitle>Produtos cadastrados</CardTitle>
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <div className="relative min-w-56 flex-1">
                      <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        className="w-full pl-8"
                        placeholder="Buscar nome, código, marca..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <Select
                      aria-label="Categoria"
                      className="w-44"
                      value={categoryFilter}
                      onValueChange={setCategoryFilter}
                      options={[
                        { value: "", label: "Todas as categorias" },
                        ...categoryNames.map((category) => ({ value: category, label: category })),
                      ]}
                    />
                    <Select
                      aria-label="Tipo"
                      className="w-40"
                      value={kindFilter}
                      onValueChange={setKindFilter}
                      options={[
                        { value: "", label: "Todos os tipos" },
                        ...productKindOptions.map((option) => ({ value: option.value, label: option.label })),
                      ]}
                    />
                    <Select
                      aria-label="Estoque"
                      className="w-40"
                      value={stockFilter}
                      onValueChange={setStockFilter}
                      options={[
                        { value: "all", label: "Todo o estoque" },
                        { value: "low", label: "Estoque baixo" },
                        { value: "out", label: "Sem estoque" },
                        { value: "inactive", label: "Inativos" },
                      ]}
                    />
                    {search || categoryFilter || kindFilter || stockFilter !== "all" ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSearch("")
                          setCategoryFilter("")
                          setKindFilter("")
                          setStockFilter("all")
                        }}
                      >
                        Limpar filtros
                      </Button>
                    ) : null}
                  </div>
                  <div className="pt-1 text-xs text-muted-foreground">
                    Exibindo {filteredProducts.length} de {allProducts.length} produto(s).
                  </div>
                </CardHeader>
                <CardContent>
                  {filteredProducts.length === 0 ? (
                    <StateBlock
                      title="Nenhum produto encontrado"
                      description={
                        allProducts.length === 0
                          ? "Cadastre produtos para vender no PDV."
                          : "Ajuste os filtros para visualizar mais itens."
                      }
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b text-left text-muted-foreground">
                            <th className="px-4 py-3 font-medium">Produto</th>
                            <th className="px-4 py-3 font-medium">Segmento</th>
                            <th className="px-4 py-3 font-medium">Preço</th>
                            <th className="px-4 py-3 font-medium">Estoque</th>
                            <th className="px-4 py-3 font-medium">Regras</th>
                            <th className="px-4 py-3 font-medium">Status</th>
                            <th className="px-4 py-3" />
                          </tr>
                        </thead>
                        <tbody>
                          {filteredProducts.map((product) => {
                            const productVariants =
                              variantsByProduct.get(product.id) ?? []
                            const categoryName = productCategoryName(
                              product,
                              categoriesById
                            )
                            return (
                              <tr
                                key={product.id}
                                className="border-b last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-3">
                                  <ProductPhotoButton productId={product.id} productName={product.name} imageUrl={product.image_url} />
                                  <div className="min-w-0">
                                  <div className="font-medium">{product.name}</div>
                                  <div className="mt-1 flex flex-wrap gap-1 text-xs text-muted-foreground">
                                    {product.barcode ? (
                                      <span className="inline-flex items-center gap-1">
                                        <Barcode className="size-3" />
                                        {product.barcode}
                                      </span>
                                    ) : null}
                                    {product.sku ? <span>SKU {product.sku}</span> : null}
                                    {product.brand ? <span>{product.brand}</span> : null}
                                  </div>
                                  </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex flex-wrap gap-1">
                                    <Badge variant="outline">{categoryName}</Badge>
                                    <Badge variant="secondary">
                                      {productKindLabel[product.product_kind] ??
                                        product.product_kind}
                                    </Badge>
                                    {product.size_label ? (
                                      <Badge variant="outline">{product.size_label}</Badge>
                                    ) : null}
                                  </div>
                                  <div className="mt-1 text-xs text-muted-foreground">
                                    {branchName(allBranches, product.branch_id)}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-medium">
                                    {formatCurrency(product.price)}
                                  </div>
                                  <div className="text-xs text-muted-foreground">
                                    Custo{" "}
                                    {product.cost_price != null
                                      ? formatCurrency(product.cost_price)
                                      : "-"}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  {product.track_inventory ?? true ? (
                                    <div>
                                      <div
                                        className={
                                          isLowStock(product)
                                            ? "font-semibold text-amber-700 dark:text-amber-300"
                                            : "font-medium"
                                        }
                                      >
                                        {product.stock_quantity} {product.unit}
                                      </div>
                                      <div className="text-xs text-muted-foreground">
                                        {hasGrid(product) ? "Soma da grade · " : ""}Min. {product.min_stock_quantity ?? 0}
                                      </div>
                                    </div>
                                  ) : (
                                    <Badge variant="secondary">Não controla</Badge>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex flex-wrap gap-1">
                                    {product.allow_fractional_quantity ? (
                                      <Badge variant="outline">Fracionado</Badge>
                                    ) : null}
                                    {product.perishable ? (
                                      <Badge variant="outline">Perecivel</Badge>
                                    ) : null}
                                    {product.prescription_required ? (
                                      <Badge variant="outline">Receita</Badge>
                                    ) : null}
                                    {product.controlled_substance ? (
                                      <Badge variant="outline">Controlado</Badge>
                                    ) : null}
                                    {product.preparation_time_minutes ? (
                                      <Badge variant="outline">
                                        {product.preparation_time_minutes} min
                                      </Badge>
                                    ) : null}
                                    {hasGrid(product) ? (
                                      <Badge variant="secondary">
                                        Grade {(product.grid_sizes?.length || 1) * (product.grid_colors?.length || 1)}
                                      </Badge>
                                    ) : productVariants.length > 0 ? (
                                      <Badge variant="secondary">
                                        {productVariants.length} var.
                                      </Badge>
                                    ) : null}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <Badge
                                    variant={product.active ? "outline" : "secondary"}
                                  >
                                    {product.active ? "Ativo" : "Inativo"}
                                  </Badge>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex justify-end gap-1">
                                    {isRetail || hasGrid(product) ? (
                                      <Button
                                        variant="outline"
                                        size="icon"
                                        type="button"
                                        onClick={() => setGrid({ productId: product.id })}
                                        aria-label={`Grade de tamanho e cor de ${product.name}`}
                                        title="Grade de tamanho e cor"
                                      >
                                        <Grid3x3 className="size-4" />
                                      </Button>
                                    ) : null}
                                    <Button
                                      variant="outline"
                                      size="icon"
                                      type="button"
                                      onClick={() => openVariants(product)}
                                      aria-label={`Variacoes de ${product.name}`}
                                    >
                                      <Ruler className="size-4" />
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="icon"
                                      type="button"
                                      onClick={() => openEditProduct(product)}
                                      aria-label={`Editar ${product.name}`}
                                    >
                                      <Pencil className="size-4" />
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="icon"
                                      type="button"
                                      onClick={() => void toggleProductActive(product)}
                                      aria-label={
                                        product.active ? "Desativar" : "Ativar"
                                      }
                                    >
                                      <Power className="size-4" />
                                    </Button>
                                    <Button
                                      variant="destructive"
                                      size="icon"
                                      type="button"
                                      onClick={() => void handleDeleteProduct(product)}
                                      aria-label={`Excluir ${product.name}`}
                                    >
                                      <Trash2 className="size-4" />
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : (
              categoriesCard
            )}
            </>
            )}
          </>
        )}
      </div>

      <Dialog open={productDialogOpen} onOpenChange={setProductDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {editingProduct ? "Editar produto" : "Cadastrar produto"}
            </DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => void handleProductSubmit(e)}>
            {isRestaurant ? (
              <RestaurantItemWizard
                form={productForm}
                patch={(values) => setProductForm((prev) => ({ ...prev, ...values }))}
                categories={compatibleCategories}
                branches={allBranches}
                onBranchChange={handleProductBranchChange}
                editing={Boolean(editingProduct)}
                products={allProducts}
                recipes={recipes.data ?? []}
                draft={recipeDraft}
                onDraftChange={(next) => {
                  setRecipeDraft(next)
                  setRecipeTouched(true)
                }}
                step={wizardStep}
                onStep={setWizardStep}
                dishId={editingProduct?.id ?? null}
                withRecipe={withRecipe}
                onWithRecipe={setWithRecipe}
                hadRecipe={Boolean(editingProduct && (recipes.data ?? []).some((r) => r.product_id === editingProduct.id))}
              />
            ) : (
            <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-start gap-3 sm:col-span-2">
                <ProductPhotoButton
                  key={editingProduct?.id ?? "novo"}
                  size="lg"
                  productId={editingProduct?.id ?? null}
                  productName={productForm.name || "produto"}
                  imageUrl={editingProduct?.image_url}
                  onChanged={(url) => setEditingProduct((prev) => (prev ? { ...prev, image_url: url } : prev))}
                  onPendingFile={setPendingPhoto}
                />
                <label className="flex-1 space-y-1 text-sm">
                  <span className="font-medium">Nome *</span>
                  <Input
                    required
                    value={productForm.name}
                    onChange={(e) => setProductField("name", e.target.value)}
                  />
                  <span className="block text-xs text-muted-foreground">A foto aparece no catálogo e no PDV. Clique no quadro para pôr ou trocar.</span>
                </label>
              </div>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Filial</span>
                <Select value={productForm.branch_id} onValueChange={(value) => handleProductBranchChange(value)} options={[{ value: "", label: "Todas as filiais" }, ...allBranches.map((branch) => ({ value: branch.id, label: branch.name }))]} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Tipo</span>
                <Select value={productForm.product_kind} onValueChange={(value) => setProductField("product_kind", value as ProductKind)} options={[...productKindOptions.map((option) => ({ value: option.value, label: option.label }))]} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Categoria estruturada</span>
                <Select value={productForm.category_id} onValueChange={(value) => setProductField("category_id", value)} options={[{ value: "", label: "Sem categoria" }, ...compatibleCategories.map((category) => ({ value: category.id, label: category.name }))]} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Categoria livre</span>
                <Input
                  value={productForm.category}
                  onChange={(e) => setProductField("category", e.target.value)}
                />
              </label>
              <label className="space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Descrição</span>
                <textarea
                  className={textAreaClass}
                  value={productForm.description}
                  onChange={(e) => setProductField("description", e.target.value)}
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Código de barras</span>
                <Input
                  value={productForm.barcode}
                  onChange={(e) => setProductField("barcode", e.target.value)}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">SKU</span>
                <Input
                  value={productForm.sku}
                  onChange={(e) => setProductField("sku", e.target.value)}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">{isRetail ? "Marca" : "Marca / laboratorio"}</span>
                <Input
                  value={productForm.brand}
                  onChange={(e) => setProductField("brand", e.target.value)}
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Unidade</span>
                <Select value={productForm.unit} onValueChange={(value) => setProductField("unit", value)} options={[...unitOptions.map(([value, label]) => ({ value: value, label: label }))]} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Tamanho / embalagem</span>
                <Input
                  placeholder="500g, P, G, 30cp..."
                  value={productForm.size_label}
                  onChange={(e) => setProductField("size_label", e.target.value)}
                />
              </label>
              {isRetail ? null : (
                <>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Dosagem</span>
                <Input
                  placeholder="500mg, 20ml..."
                  value={productForm.dosage}
                  onChange={(e) => setProductField("dosage", e.target.value)}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Preparo (min)</span>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={productForm.preparation_time_minutes}
                  onChange={(e) =>
                    setProductField("preparation_time_minutes", e.target.value)
                  }
                />
              </label>
                </>
              )}
              {isRestaurant ? (
                <label className="space-y-1 text-sm">
                  <span className="font-medium">Preparo em</span>
                  <Select
                    aria-label="Preparo em"
                    value={productForm.prep_station}
                    onValueChange={(value) => setProductField("prep_station", value as ProductForm["prep_station"])}
                    options={[
                      { value: "", label: "Automático (comida vai para a cozinha)" },
                      { value: "kitchen", label: "Cozinha" },
                      { value: "bar", label: "Bar" },
                      { value: "none", label: "Direto (não passa pela cozinha)" },
                    ]}
                  />
                </label>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Preço de venda *</span>
                <Input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={productForm.price}
                  onChange={(e) => setProductField("price", e.target.value)}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Custo</span>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={productForm.cost_price}
                  onChange={(e) => setProductField("cost_price", e.target.value)}
                />
              </label>
              {editingProduct && hasGrid(editingProduct) ? (
                <div className="space-y-1 text-sm">
                  <span className="font-medium">Estoque</span>
                  <div className="flex h-9 items-center justify-between gap-2 rounded-md border px-2">
                    <span>
                      {editingProduct.stock_quantity} {editingProduct.unit}
                    </span>
                    <button
                      type="button"
                      className="text-xs font-semibold text-primary underline-offset-2 hover:underline"
                      onClick={() => setGrid({ productId: editingProduct.id, tab: "stock" })}
                    >
                      Lançar pela grade
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">Soma dos tamanhos e cores.</p>
                </div>
              ) : (
                <label className="space-y-1 text-sm">
                  <span className="font-medium">Estoque</span>
                  <Input
                    type="number"
                    step={productForm.allow_fractional_quantity ? "0.001" : "1"}
                    value={productForm.stock_quantity}
                    onChange={(e) => setProductField("stock_quantity", e.target.value)}
                  />
                </label>
              )}
              <label className="space-y-1 text-sm">
                <span className="font-medium">Estoque mínimo</span>
                <Input
                  type="number"
                  min="0"
                  step={productForm.allow_fractional_quantity ? "0.001" : "1"}
                  value={productForm.min_stock_quantity}
                  onChange={(e) =>
                    setProductField("min_stock_quantity", e.target.value)
                  }
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Estoque máximo</span>
                <Input
                  type="number"
                  min="0"
                  placeholder="Sem limite"
                  step={productForm.allow_fractional_quantity ? "0.001" : "1"}
                  value={productForm.max_stock_quantity}
                  onChange={(e) =>
                    setProductField("max_stock_quantity", e.target.value)
                  }
                />
              </label>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={productForm.track_inventory}
                  onChange={(e) =>
                    setProductField("track_inventory", e.target.checked)
                  }
                />
                <Boxes className="size-4 text-muted-foreground" />
                Controla estoque
              </label>
              <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={productForm.allow_fractional_quantity}
                  onChange={(e) =>
                    setProductField("allow_fractional_quantity", e.target.checked)
                  }
                />
                <Ruler className="size-4 text-muted-foreground" />
                Quantidade fracionada
              </label>
              <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={productForm.perishable}
                  onChange={(e) => setProductField("perishable", e.target.checked)}
                />
                <Utensils className="size-4 text-muted-foreground" />
                Perecivel
              </label>
              {isRetail ? null : (
                <>
              <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={productForm.prescription_required}
                  onChange={(e) =>
                    setProductField("prescription_required", e.target.checked)
                  }
                />
                <Pill className="size-4 text-muted-foreground" />
                Exige receita
              </label>
              <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={productForm.controlled_substance}
                  onChange={(e) =>
                    setProductField("controlled_substance", e.target.checked)
                  }
                />
                <AlertTriangle className="size-4 text-muted-foreground" />
                Controlado
              </label>
                </>
              )}
              {editingProduct ? (
                <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    checked={productForm.active}
                    onChange={(e) => setProductField("active", e.target.checked)}
                  />
                  <Power className="size-4 text-muted-foreground" />
                  Ativo
                </label>
              ) : null}
            </div>

            </>
            )}

            {!isRestaurant || (productForm.menu_item && wizardStep === "item") ? (
              <ProductFiscalFields
                form={productForm.fiscal}
                onChange={(patch) => setProductForm((prev) => ({ ...prev, fiscal: { ...prev.fiscal, ...patch } }))}
              />
            ) : null}

            {formError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300">
                {formError}
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="submit"
                disabled={createProduct.isPending || updateProduct.isPending || saveRecipe.isPending}
              >
                {editingProduct ? "Salvar produto" : "Criar produto"}
              </Button>
            </DialogFooter>
          </form>
          {editingProduct ? <ProductExtrasPanel product={editingProduct} canSeeCosts /> : null}
        </DialogContent>
      </Dialog>

      <Dialog open={categoryDialogOpen} onOpenChange={setCategoryDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingCategory ? "Editar categoria" : "Criar categoria"}
            </DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => void handleCategorySubmit(e)}>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Nome *</span>
              <Input
                required
                value={categoryForm.name}
                onChange={(e) => setCategoryField("name", e.target.value)}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Segmento</span>
                <Select value={categoryForm.segment} onValueChange={(value) => setCategoryField("segment", value as ProductCategorySegment)} options={[...segmentOptions.map((option) => ({ value: option.value, label: option.label }))]} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Filial</span>
                <Select value={categoryForm.branch_id} onValueChange={(value) => setCategoryField("branch_id", value)} options={[{ value: "", label: "Todas as filiais" }, ...allBranches.map((branch) => ({ value: branch.id, label: branch.name }))]} />
              </label>
            </div>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Descrição</span>
              <textarea
                className={textAreaClass}
                value={categoryForm.description}
                onChange={(e) => setCategoryField("description", e.target.value)}
              />
            </label>
            {editingCategory ? (
              <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={categoryForm.active}
                  onChange={(e) => setCategoryField("active", e.target.checked)}
                />
                Ativa
              </label>
            ) : null}
            {formError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300">
                {formError}
              </div>
            ) : null}
            <DialogFooter>
              <Button
                type="submit"
                disabled={createCategory.isPending || updateCategory.isPending}
              >
                {editingCategory ? "Salvar categoria" : "Criar categoria"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={variantDialogOpen}
        onOpenChange={(open) => {
          setVariantDialogOpen(open)
          if (!open) {
            setVariantProduct(null)
            setEditingVariant(null)
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              Variacoes {variantProduct ? `- ${variantProduct.name}` : ""}
            </DialogTitle>
          </DialogHeader>
          {variantProduct ? (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
              <div className="space-y-2">
                {selectedProductVariants.length === 0 ? (
                  <StateBlock title="Nenhuma variação cadastrada" />
                ) : (
                  selectedProductVariants.map((variant) => (
                    <div
                      key={variant.id}
                      className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{variant.name}</span>
                          <Badge variant={variant.active ? "outline" : "secondary"}>
                            {variant.active ? "Ativa" : "Inativa"}
                          </Badge>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
                          <span>{formatCurrency(variant.price)}</span>
                          <span>Estoque {variant.stock_quantity}</span>
                          {variant.barcode ? <span>{variant.barcode}</span> : null}
                          {variant.sku ? <span>SKU {variant.sku}</span> : null}
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <Button
                          variant="outline"
                          size="icon"
                          type="button"
                          onClick={() => openEditVariant(variant)}
                          aria-label={`Editar ${variant.name}`}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          type="button"
                          onClick={() => void toggleVariantActive(variant)}
                          aria-label={variant.active ? "Desativar" : "Ativar"}
                        >
                          <Power className="size-4" />
                        </Button>
                        <Button
                          variant="destructive"
                          size="icon"
                          type="button"
                          onClick={() => void handleDeleteVariant(variant)}
                          aria-label={`Excluir ${variant.name}`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form className="space-y-3" onSubmit={(e) => void handleVariantSubmit(e)}>
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium">
                    {editingVariant ? "Editar variacao" : "Nova variacao"}
                  </div>
                  {editingVariant ? (
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={() => {
                        setEditingVariant(null)
                        setVariantForm(emptyVariantForm(variantProduct))
                      }}
                    >
                      Limpar
                    </Button>
                  ) : null}
                </div>
                <label className="space-y-1 text-sm">
                  <span className="font-medium">Nome *</span>
                  <Input
                    required
                    placeholder="Pequena, 500g, sabor..."
                    value={variantForm.name}
                    onChange={(e) => setVariantField("name", e.target.value)}
                  />
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Código</span>
                    <Input
                      value={variantForm.barcode}
                      onChange={(e) => setVariantField("barcode", e.target.value)}
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">SKU</span>
                    <Input
                      value={variantForm.sku}
                      onChange={(e) => setVariantField("sku", e.target.value)}
                    />
                  </label>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Preço *</span>
                    <Input
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      value={variantForm.price}
                      onChange={(e) => setVariantField("price", e.target.value)}
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Custo</span>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={variantForm.cost_price}
                      onChange={(e) => setVariantField("cost_price", e.target.value)}
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Estoque</span>
                    <Input
                      type="number"
                      step="0.001"
                      value={variantForm.stock_quantity}
                      onChange={(e) =>
                        setVariantField("stock_quantity", e.target.value)
                      }
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Ordem</span>
                    <Input
                      type="number"
                      step="1"
                      value={variantForm.sort_order}
                      onChange={(e) => setVariantField("sort_order", e.target.value)}
                    />
                  </label>
                </div>
                {editingVariant ? (
                  <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={variantForm.active}
                      onChange={(e) => setVariantField("active", e.target.checked)}
                    />
                    Ativa
                  </label>
                ) : null}
                {formError ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300">
                    {formError}
                  </div>
                ) : null}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={createVariant.isPending || updateVariant.isPending}
                >
                  {editingVariant ? "Salvar variacao" : "Criar variacao"}
                </Button>
              </form>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
      {gridProduct ? (
        <ProductGridDialog
          key={gridProduct.id}
          product={gridProduct}
          variants={allVariants}
          initialTab={grid?.tab}
          onClose={() => setGrid(null)}
        />
      ) : null}
    </>
  )
}
