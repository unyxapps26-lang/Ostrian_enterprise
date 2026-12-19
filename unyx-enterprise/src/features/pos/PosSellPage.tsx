import { useEffect, useMemo, useRef, useState } from "react"
import type { FormEvent, KeyboardEvent } from "react"
import {
  AlertTriangle,
  Ban,
  ClipboardList,
  CreditCard,
  History,
  LockKeyhole,
  MapPin,
  Minus,
  Pause,
  Pencil,
  Pill,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  UserPlus,
  Utensils,
  X,
  Armchair,
  Bike,
  ChevronUp,
  LayoutGrid,
  Maximize2,
} from "lucide-react"
import { Link, useSearchParams } from "react-router-dom"

import { useAuth } from "@/app/providers/auth-context"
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
  useCompleteSale,
  useCreateCustomer,
  useCreateDeliveryOrder,
  useCreateFiscalDocument,
  useCashSessions,
  useCustomers,
  useEmployees,
  useOrganization,
  useProductVariants,
  useProducts,
  useVerifyPosOperator,
  useLogPosSaleCancellation,
} from "@/hooks/useUnyxData"
import {
  PrintableCoupon,
  type FiscalCouponPrintItem,
  type FiscalCouponPrintPayment,
} from "@/features/pos/FiscalDocumentsPage"
import { ProductionOrdersPage } from "@/features/pos/ProductionOrdersPage"
import { formatCurrency, formatDateTimeBR } from "@/lib/format"
import { canAccessUser } from "@/lib/permissions"
import { setSelectedCashSessionId as persistSelectedCashSessionId } from "@/lib/posSession"
import { creditProblem } from "@/lib/credit"
import { defaultSaleChannel, showsChannelChoice } from "@/lib/salesMode"
import { isPathInSegment } from "@/lib/segmentFeatures"
import { useAllProductPackagings, usePriceTables, useProductPrices, useQuote } from "@/hooks/useErp"
import { canInvoice, ORDER_STATUS_LABEL } from "@/features/commercial/salesOrders"
import { needsManagerAuthorization } from "@/services/unyxApi"
import { ManagerAuthorizationField } from "./ManagerAuthorizationField"
import {
  findPackByBarcode,
  priceSourceLabel,
  resolvePriceTable,
  wholesaleQuantityProblem,
  wholesaleUnitPrice,
  type PriceSource,
} from "./wholesalePricing"
import { GridPickerDialog } from "./GridPickerDialog"
import { hasGrid } from "./productGrid"
import { getCustomerCredit, posAttachCommercial } from "@/services/erpApi"
import { formatCep, lookupCep } from "@/services/viaCep"
import { PaymentLines, ShortcutKey } from "@/features/pos/PaymentLines"
import {
  cashChange,
  paymentMethodOptions,
  paymentTotal,
  withPaymentMethod,
  type PaymentEntry,
} from "@/features/pos/paymentMath"
import { CartDiscountField } from "@/features/pos/CartDiscountField"
import { cartDiscountAmount } from "@/features/pos/cartDiscount"
import { CustomerField } from "@/features/pos/CustomerField"
import { ProductOptionsDialog, type ProductOptions } from "@/features/pos/ProductOptionsDialog"
import { DeliveryWorkspace } from "@/features/restaurant/DeliveryWorkspace"
import { useHomeOrderAlerts } from "@/features/restaurant/useHomeOrderAlerts"
import { TableBillsWorkspace } from "@/features/restaurant/TableBillsWorkspace"
import { useOpenTableOrders } from "@/hooks/useTables"
import { useAppStore } from "@/store/useAppStore"
import type {
  BusinessSegment,
  CashSession,
  Customer,
  FiscalDocument,
  PaymentMethod,
  Product,
  ProductVariant,
} from "@/types/domain"
import { isSoldOutToday, todayInSaoPaulo } from "@/features/restaurant/menuView"
import { printCurrentPage } from "@/lib/desktop"

const textareaClass =
  "min-h-16 w-full rounded-lg border bg-white px-2.5 py-2 text-sm outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-[color:var(--bg-surface)]"

const heldSalesStorageKey = "unyx-pos-held-sales-v1"

const saleModeLabel: Record<BusinessSegment, string> = {
  retail_store: "Atacado / Varejo",
  supermarket: "Supermercado",
  restaurant: "Restaurante",
  pharmacy: "Farmacia",
  other: "Geral",
}

type DeliveryFormState = {
  customer_id: string
  customer_phone: string
  postal_code: string
  address_line: string
  address_number: string
  complement: string
  neighborhood: string
  city: string
  state: string
  reference: string
  courier_name: string
  delivery_fee: string
  estimated_delivery_at: string
  notes: string
}

type QuickCustomerForm = {
  name: string
  phone: string
  document: string
  postal_code: string
  address_line: string
  address_number: string
  complement: string
  neighborhood: string
  city: string
  state: string
  reference: string
}

type CartItem = {
  key: string
  product: Product
  variant: ProductVariant | null
  quantity: number
  unit_price: number
  base_price: number
  /** Preço do cadastro quando o item entrou; a tabela/embalagem é calculada a partir dele. */
  list_price?: number
  /** Preço digitado à mão: não é recalculado pela tabela (e pede autorização). */
  manual_price?: boolean
  /** De onde veio o preço automático (tabela de atacado, embalagem). */
  price_source?: PriceSource | null
  discount: number
  notes: string
  prescription_checked: boolean
  half_and_half?: {
    first: HalfAndHalfPart
    second: HalfAndHalfPart
  } | null
}

type SellableItem = {
  key: string
  product: Product
  variant: ProductVariant | null
  name: string
  barcode: string | null
  sku: string | null
  unit_price: number
  stock_quantity: number
  category: string
  segment: BusinessSegment | "all" | null
}

type HalfAndHalfPart = {
  key: string
  name: string
  product_id: string
  variant_id: string | null
  unit_price: number
}

type HeldSale = {
  id: string
  branch_id: string
  session_id: string | null
  label: string
  created_at: string
  customer_name: string
  selected_customer_id: string
  cart_discount: string
  sale_mode: BusinessSegment
  delivery_enabled: boolean
  delivery_form: DeliveryFormState
  cart: CartItem[]
}

// Liberação do operador sobrevive a recarregar a página, só nesta aba (sessionStorage some ao fechar a aba)
// e só para o mesmo caixa. Expira em 12h.
const OPERATOR_UNLOCK_KEY = "unyx.pos.operator-unlock"
const OPERATOR_UNLOCK_TTL = 12 * 60 * 60 * 1000
type OperatorUnlock = { sessionId: string; employeeId: string; password: string }

function loadOperatorUnlock(): OperatorUnlock | null {
  try {
    const raw = window.sessionStorage.getItem(OPERATOR_UNLOCK_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as OperatorUnlock & { at?: number }
    if (!value.sessionId || !value.employeeId || !value.password) return null
    if (!value.at || Date.now() - value.at > OPERATOR_UNLOCK_TTL) return null
    return { sessionId: value.sessionId, employeeId: value.employeeId, password: value.password }
  } catch {
    return null
  }
}

function saveOperatorUnlock(value: OperatorUnlock | null) {
  try {
    if (value) window.sessionStorage.setItem(OPERATOR_UNLOCK_KEY, JSON.stringify({ ...value, at: Date.now() }))
    else window.sessionStorage.removeItem(OPERATOR_UNLOCK_KEY)
  } catch {
    // sem storage: segue só em memória
  }
}

type PosWorkspace = "sale" | "production" | "tables" | "delivery"

function emptyDeliveryForm(): DeliveryFormState {
  return {
    customer_id: "",
    customer_phone: "",
    postal_code: "",
    address_line: "",
    address_number: "",
    complement: "",
    neighborhood: "",
    city: "",
    state: "",
    reference: "",
    courier_name: "",
    delivery_fee: "",
    estimated_delivery_at: "",
    notes: "",
  }
}

function emptyQuickCustomerForm(): QuickCustomerForm {
  return {
    name: "",
    phone: "",
    document: "",
    postal_code: "",
    address_line: "",
    address_number: "",
    complement: "",
    neighborhood: "",
    city: "",
    state: "",
    reference: "",
  }
}

function cartItemTotal(item: CartItem): number {
  return Math.max(0, item.quantity * item.unit_price - item.discount)
}

function cartSubtotal(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.quantity * item.unit_price, 0)
}

function cartDiscount(cart: CartItem[]): number {
  return cart.reduce((sum, item) => sum + item.discount, 0)
}

function cartTotal(cart: CartItem[]): number {
  return Math.max(0, cartSubtotal(cart) - cartDiscount(cart))
}

function cartItemName(item: CartItem) {
  if (item.half_and_half) {
    return `Meio a meio: ${item.half_and_half.first.name} / ${item.half_and_half.second.name}`
  }
  return item.variant ? `${item.product.name} - ${item.variant.name}` : item.product.name
}

function sellableName(product: Product, variant: ProductVariant | null) {
  return variant ? `${product.name} - ${variant.name}` : product.name
}

function productCategory(product: Product) {
  return product.product_categories?.name ?? product.category ?? "Sem categoria"
}

function productSegment(product: Product): BusinessSegment | "all" | null {
  return product.product_categories?.segment ?? "all"
}

function tracksInventory(product: Product) {
  return product.track_inventory ?? true
}

// Estoque pode ficar negativo (vende antes de lançar a compra): a quantidade não é limitada pelo saldo.
function normalizeQuantity(product: Product, _stock: number, value: number) {
  const min = product.allow_fractional_quantity ? 0.001 : 1
  return product.allow_fractional_quantity
    ? Math.max(min, Number(value) || min)
    : Math.max(1, Math.round(Number(value) || 1))
}

function itemHasPrescriptionRule(item: CartItem) {
  return item.product.prescription_required || item.product.controlled_substance
}

/** Grade com o preço do produto: a tabela do produto vale para todos os tamanhos e cores. */
function isGridLineAtProductPrice(item: CartItem) {
  return Boolean(item.variant && hasGrid(item.product) && Math.abs(Number(item.variant.price) - Number(item.product.price)) < 0.005)
}

/** Quantidade por produto com grade: faixa, mínimo e múltiplo contam a soma dos tamanhos e cores. */
function gridQuantities(items: CartItem[]) {
  const map = new Map<string, number>()
  for (const item of items) {
    if (item.variant && hasGrid(item.product)) map.set(item.product.id, (map.get(item.product.id) ?? 0) + item.quantity)
  }
  return map
}

/**
 * Aplica tabela/faixa/embalagem na linha. Fica de fora: meio a meio, variação com preço próprio e preço digitado à mão.
 * Grade no preço do produto entra, com a faixa pela soma das combinações (groupQuantity).
 */
function applyWholesalePrice(
  item: CartItem,
  table: Parameters<typeof wholesaleUnitPrice>[0]["table"],
  tiers: Parameters<typeof wholesaleUnitPrice>[0]["tiers"],
  packs: Parameters<typeof wholesaleUnitPrice>[0]["packs"],
  groupQuantity?: number
): CartItem {
  if (item.half_and_half || item.manual_price || (item.variant && !isGridLineAtProductPrice(item))) return item
  const listPrice = item.list_price ?? item.base_price
  const { price, source } = wholesaleUnitPrice({
    basePrice: listPrice,
    productId: item.product.id,
    quantity: groupQuantity ?? item.quantity,
    table,
    tiers,
    packs,
  })
  return { ...item, list_price: listPrice, unit_price: price, base_price: price, price_source: source }
}

function itemHasPriceChange(item: CartItem) {
  return Math.abs(item.unit_price - item.base_price) > 0.005
}

function isPizzaItem(item: SellableItem) {
  const text = [
    item.name,
    item.product.name,
    item.category,
    item.product.description,
    item.product.size_label,
  ]
    .filter(Boolean)
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()

  return text.includes("pizza") || text.includes("pizzaria")
}

function readHeldSales(): HeldSale[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(heldSalesStorageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as HeldSale[]) : []
  } catch {
    return []
  }
}

function writeHeldSales(sales: HeldSale[]) {
  if (typeof window === "undefined") return
  window.localStorage.setItem(heldSalesStorageKey, JSON.stringify(sales.slice(0, 30)))
}

const CANCEL_REASONS = ["Cliente desistiu", "Item errado", "Preço errado", "Venda duplicada", "Teste"]

// Venda em andamento: sobrevive a recarregar ou sair do PDV, separada por filial.
const currentSaleStorageKey = "unyx-pos-current-sale-v1"
type CurrentSaleDraft = {
  cart: CartItem[]
  customerName: string
  selectedCustomerId: string
  cartDiscount: string
}

function emptyCurrentSale(): CurrentSaleDraft {
  return { cart: [], customerName: "", selectedCustomerId: "", cartDiscount: "" }
}

function readCurrentSale(branchId: string): CurrentSaleDraft {
  if (typeof window === "undefined" || !branchId) return emptyCurrentSale()
  try {
    const raw = window.localStorage.getItem(`${currentSaleStorageKey}:${branchId}`)
    if (!raw) return emptyCurrentSale()
    const parsed = JSON.parse(raw) as Partial<CurrentSaleDraft>
    return {
      cart: Array.isArray(parsed.cart) ? parsed.cart : [],
      customerName: parsed.customerName ?? "",
      selectedCustomerId: parsed.selectedCustomerId ?? "",
      cartDiscount: parsed.cartDiscount ?? "",
    }
  } catch {
    return emptyCurrentSale()
  }
}

function writeCurrentSale(branchId: string, draft: CurrentSaleDraft) {
  if (typeof window === "undefined" || !branchId) return
  try {
    const key = `${currentSaleStorageKey}:${branchId}`
    const empty = draft.cart.length === 0 && !draft.customerName && !draft.selectedCustomerId && !draft.cartDiscount
    if (empty) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(draft))
  } catch {
    // sem storage: segue só em memória
  }
}

function heldSaleLabel(customerName: string, total: number) {
  const customer = customerName.trim() || "Cliente avulso"
  return `${customer} - ${formatCurrency(total)}`
}

function badgeForStock(item: SellableItem) {
  if (!tracksInventory(item.product)) return "Sem controle"
  if (item.stock_quantity <= 0) return "Sem estoque"
  if (item.stock_quantity <= (item.product.min_stock_quantity ?? 0)) return "Estoque baixo"
  return `${item.stock_quantity} ${item.product.unit}`
}

function formatQuantity(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")
}

function cashSessionTitle(session: CashSession) {
  return session.operational_posts?.name ?? "Caixa sem posto"
}

function cashSessionDescription(session: CashSession) {
  const operator = session.employees?.name ?? "Operador nao informado"
  return `${operator} - Aberto em ${formatDateTimeBR(session.opened_at)}`
}

export function PosSellPage({
  initialWorkspace = "sale",
}: {
  initialWorkspace?: PosWorkspace
} = {}) {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const posNavVisible = useAppStore((state) => state.posNavVisible)
  const setPosNavVisible = useAppStore((state) => state.setPosNavVisible)
  const cashSessions = useCashSessions(selectedBranchId ?? null)
  const organization = useOrganization()
  const products = useProducts()
  const productVariants = useProductVariants()
  const customers = useCustomers(undefined, { optional: true })
  const createCustomer = useCreateCustomer()
  const completeSale = useCompleteSale()
  const createDelivery = useCreateDeliveryOrder()
  const createFiscalDocument = useCreateFiscalDocument()
  const verifyOperator = useVerifyPosOperator()
  const logSaleCancellation = useLogPosSaleCancellation()

  const searchRef = useRef<HTMLInputElement>(null)
  const customerSelectRef = useRef<HTMLInputElement>(null)
  const cartDiscountRef = useRef<HTMLInputElement>(null)
  const payFormRef = useRef<HTMLFormElement>(null)
  const firstPaymentAmountRef = useRef<HTMLInputElement>(null)
  const shortcutHandlerRef = useRef<(event: globalThis.KeyboardEvent) => void>(
    () => undefined
  )
  const [selectedCashSessionIdOverride, setSelectedCashSessionIdOverride] = useState("")
  const openCashSessions = useMemo(
    () =>
      (cashSessions.data ?? []).filter(
        (cashSession) =>
          cashSession.status === "open" &&
          (!selectedBranchId || cashSession.branch_id === selectedBranchId)
      ),
    [cashSessions.data, selectedBranchId]
  )
  const selectedCashSessionId = useMemo(() => {
    if (
      selectedCashSessionIdOverride &&
      openCashSessions.some(
        (cashSession) => cashSession.id === selectedCashSessionIdOverride
      )
    ) {
      return selectedCashSessionIdOverride
    }

    return openCashSessions.length === 1 ? openCashSessions[0].id : ""
  }, [openCashSessions, selectedCashSessionIdOverride])
  const session =
    openCashSessions.find(
      (cashSession) => cashSession.id === selectedCashSessionId
    ) ?? null
  const branchId = selectedBranchId ?? session?.branch_id ?? ""
  const employees = useEmployees(branchId || null)
  const organizationMode = organization.data?.segment ?? "retail_store"

  const saleMode = organizationMode
  // Produção (padaria, cozinha) é só de alimentação: no Atacado/Varejo a aba não aparece.
  const canOpenProduction = Boolean(
    profile && canAccessUser(profile, "production_orders") && isPathInSegment(organizationMode, "/app/pos/production")
  )
  const salesMode = organization.data?.sales_mode ?? null
  const channelChoice = showsChannelChoice(organizationMode, salesMode)

  const [search, setSearch] = useState("")
  const [workspace, setWorkspace] = useState<PosWorkspace>(initialWorkspace)
  /** "Cobrar" na aba Delivery abre a aba Mesas já com o pedido escolhido. */
  const [chargeOrderId, setChargeOrderId] = useState<string | null>(null)
  const [productsExpanded, setProductsExpanded] = useState(true)
  const [categoryFilter, setCategoryFilter] = useState("all")
  const [draftBranchId, setDraftBranchId] = useState(selectedBranchId ?? "")
  const [initialDraft] = useState(() => readCurrentSale(selectedBranchId ?? ""))
  // Carrinho como foi montado; `cart` (abaixo) é ele com o preço de atacado aplicado.
  const [rawCart, setCart] = useState<CartItem[]>(initialDraft.cart)
  const [selectedCartItemKey, setSelectedCartItemKey] = useState("")
  const [customerName, setCustomerName] = useState(initialDraft.customerName)
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialDraft.selectedCustomerId)
  const [saleChannelChoice, setSaleChannel] = useState<"retail" | "wholesale" | null>(null)
  // Sem escolha no PDV, vale o modo de venda da loja (só atacado começa em Atacado).
  const saleChannel: "retail" | "wholesale" = channelChoice
    ? saleChannelChoice ?? defaultSaleChannel(organizationMode, salesMode)
    : defaultSaleChannel(organizationMode, salesMode)
  const [creditEnabled, setCreditEnabled] = useState(false)
  const [creditInstallments, setCreditInstallments] = useState("1")
  const [creditInterval, setCreditInterval] = useState("30")
  const [cartDiscount_, setCartDiscount_] = useState(initialDraft.cartDiscount)
  const [cartDiscountOpen, setCartDiscountOpen] = useState(false)

  // Trocou de filial: carrega a venda em andamento daquela filial (filiais nunca se misturam).
  if ((selectedBranchId ?? "") !== draftBranchId) {
    const draft = readCurrentSale(selectedBranchId ?? "")
    setDraftBranchId(selectedBranchId ?? "")
    setCart(draft.cart)
    setSelectedCartItemKey("")
    setCustomerName(draft.customerName)
    setSelectedCustomerId(draft.selectedCustomerId)
    setCartDiscount_(draft.cartDiscount)
  }

  useEffect(() => {
    writeCurrentSale(draftBranchId, { cart: rawCart, customerName, selectedCustomerId, cartDiscount: cartDiscount_ })
  }, [draftBranchId, rawCart, customerName, selectedCustomerId, cartDiscount_])
  const [managerAuthorization, setManagerAuthorization] = useState("")
  // Atacado/Varejo: quem autorizou (a liberação fica em managerAuthorization) e se o banco pediu o gerente.
  const [authorizedBy, setAuthorizedBy] = useState("")
  const [forcedAuthorization, setForcedAuthorization] = useState(false)
  const [prescriptionConfirmed, setPrescriptionConfirmed] = useState(false)
  const [payDialogOpen, setPayDialogOpen] = useState(false)
  const [cashSessionDialogOpen, setCashSessionDialogOpen] = useState(false)
  const [halfAndHalfDialogOpen, setHalfAndHalfDialogOpen] = useState(false)
  const [optionsItem, setOptionsItem] = useState<SellableItem | null>(null)
  // Grade (tamanho × cor): o card do produto abre a tabela de escolha.
  const [gridPickProductId, setGridPickProductId] = useState<string | null>(null)
  const [editingLine, setEditingLine] = useState<{ key: string; focus: "quantity" | "discount" } | null>(null)
  const [halfAndHalfFirstKey, setHalfAndHalfFirstKey] = useState("")
  const [halfAndHalfSecondKey, setHalfAndHalfSecondKey] = useState("")
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false)
  const [cartDialogOpen, setCartDialogOpen] = useState(false)
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false)
  const [autoPrintCoupon, setAutoPrintCoupon] = useState<{
    document: FiscalDocument
    items: FiscalCouponPrintItem[]
    payments: FiscalCouponPrintPayment[]
  } | null>(null)
  const [cancelReason, setCancelReason] = useState("")
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [payments, setPayments] = useState<PaymentEntry[]>([])
  const [deliveryEnabled, setDeliveryEnabled] = useState(false)
  const [deliveryCepLoading, setDeliveryCepLoading] = useState(false)
  const [quickCepLoading, setQuickCepLoading] = useState(false)
  const [deliveryForm, setDeliveryForm] = useState<DeliveryFormState>(() =>
    emptyDeliveryForm()
  )
  const [quickCustomerForm, setQuickCustomerForm] = useState<QuickCustomerForm>(() =>
    emptyQuickCustomerForm()
  )
  const [heldSales, setHeldSales] = useState<HeldSale[]>(() => readHeldSales())
  const [saleError, setSaleError] = useState<string | null>(null)
  const [savedOperator] = useState(loadOperatorUnlock)
  const [operatorUnlocked, setOperatorUnlocked] = useState(Boolean(savedOperator))
  const [operatorSessionId, setOperatorSessionId] = useState(savedOperator?.sessionId ?? "")
  const [operatorEmployeeId, setOperatorEmployeeId] = useState(savedOperator?.employeeId ?? "")
  const [operatorPassword, setOperatorPassword] = useState(savedOperator?.password ?? "")
  const [operatorError, setOperatorError] = useState<string | null>(null)
  const [operatorDialogDismissedSessionId, setOperatorDialogDismissedSessionId] =
    useState("")

  const allProducts = useMemo(
    () => (products.data ?? []).filter((product) => product.active),
    [products.data]
  )
  const activeVariants = useMemo(
    () => (productVariants.data ?? []).filter((variant) => variant.active),
    [productVariants.data]
  )

  // Pedido de venda aberto em Comercial › Pedidos › "Faturar no PDV" (?pedido=id): o carrinho vem do pedido,
  // com o preço combinado (não recalcula pela tabela), e a venda concluída marca o pedido como faturado.
  const [searchParams, setSearchParams] = useSearchParams()
  const orderParam = searchParams.get("pedido")
  const orderQuote = useQuote(orderParam)
  const [loadedOrderId, setLoadedOrderId] = useState<string | null>(null)
  const [billingOrder, setBillingOrder] = useState<{ id: string; number: number; creditReleased: number | null } | null>(null)
  const cartIsFromOrder = rawCart.length > 0 && rawCart.every((line) => line.key.startsWith("order:"))
  const orderBlockedBySale = Boolean(orderParam) && orderParam !== loadedOrderId && rawCart.length > 0 && !cartIsFromOrder
  if (orderParam && orderParam !== loadedOrderId && orderQuote.data && products.data && !orderBlockedBySale) {
    const order = orderQuote.data
    setLoadedOrderId(orderParam)
    if (!canInvoice(order.order_status)) {
      setSaleError(
        `O pedido ${order.number} não pode ser faturado: está em "${order.order_status ? ORDER_STATUS_LABEL[order.order_status] : "orçamento"}".`
      )
    } else {
      const productsById = new Map(products.data.map((product) => [product.id, product]))
      const missing: string[] = []
      const lines: CartItem[] = (order.quote_items ?? []).flatMap((item) => {
        const product = item.product_id ? productsById.get(item.product_id) : undefined
        if (!product) {
          missing.push(item.product_name)
          return []
        }
        const price = Number(item.unit_price)
        return [
          {
            key: `order:${item.id}`,
            product,
            variant: null,
            quantity: Number(item.quantity),
            unit_price: price,
            base_price: price,
            list_price: price,
            manual_price: true,
            discount: 0,
            notes: "",
            prescription_checked: false,
          },
        ]
      })
      setCart(lines)
      setSelectedCartItemKey("")
      setSelectedCustomerId(order.customer_id ?? "")
      setCustomerName(order.customers?.name ?? order.customer_name ?? "")
      setCartDiscount_(order.discount_amount ? String(order.discount_amount).replace(".", ",") : "")
      setCreditEnabled(order.order_payment === "credit")
      setBillingOrder({
        id: order.id,
        number: order.number,
        creditReleased: order.credit_released_at ? Number(order.credit_released_amount ?? 0) : null,
      })
      setSaleError(missing.length ? `Itens sem produto cadastrado ficaram fora: ${missing.join(", ")}.` : null)
    }
  }

  const customerOptions = useMemo(
    () =>
      (customers.data ?? []).filter(
        (customer) =>
          customer.status !== "blocked" &&
          (!branchId || !customer.branch_id || customer.branch_id === branchId)
      ),
    [branchId, customers.data]
  )

  // Atacado/Varejo (e supermercado): tabela do cliente ou do canal Atacado, faixas e embalagens.
  // O restaurante tem preço próprio (adicionais, pizza) e fica de fora.
  const wholesaleOn = organizationMode !== "restaurant"
  const priceTables = usePriceTables()
  const tableTiers = useProductPrices(null)
  const packagings = useAllProductPackagings()
  const customerTableId = (customers.data ?? []).find((customer) => customer.id === selectedCustomerId)?.price_table_id ?? null
  const saleTable = wholesaleOn ? resolvePriceTable(priceTables.data ?? [], customerTableId, saleChannel) : null
  // Venda de atacado: canal Atacado ou tabela de atacado do cliente. Aí valem mínimo e múltiplo do produto.
  const wholesaleSale = wholesaleOn && (saleChannel === "wholesale" || saleTable?.kind === "wholesale")
  const cart = useMemo(() => {
    if (!wholesaleOn) return rawCart
    const gridTotals = gridQuantities(rawCart)
    return rawCart.map((item) =>
      applyWholesalePrice(item, saleTable, tableTiers.data ?? [], packagings.data ?? [], item.variant ? gridTotals.get(item.product.id) : undefined)
    )
  }, [packagings.data, rawCart, saleTable, tableTiers.data, wholesaleOn])
  const cartGridTotals = useMemo(() => gridQuantities(cart), [cart])
  /** Quantidade que conta para mínimo/múltiplo: a soma da grade ou a da linha. */
  const lineRuleQuantity = (item: CartItem) =>
    item.variant && cartGridTotals.has(item.product.id) ? cartGridTotals.get(item.product.id)! : item.quantity

  const operatorOptions = useMemo(() => {
    const activeEmployees = (employees.data ?? []).filter(
      (employee) =>
        employee.active && (!branchId || employee.branch_id === branchId)
    )

    if (
      session?.employee_id &&
      !activeEmployees.some((employee) => employee.id === session.employee_id)
    ) {
      return [
        ...activeEmployees,
        {
          id: session.employee_id,
          name: session.employees?.name ?? "Operador do caixa",
          branch_id: session.branch_id,
          active: true,
        },
      ]
    }

    return activeEmployees
  }, [branchId, employees.data, session])

  const variantsByProduct = useMemo(() => {
    const grouped = new Map<string, ProductVariant[]>()
    activeVariants.forEach((variant) => {
      const current = grouped.get(variant.product_id) ?? []
      current.push(variant)
      grouped.set(variant.product_id, current)
    })
    return grouped
  }, [activeVariants])

  const sellableItems = useMemo<SellableItem[]>(() => {
    // Restaurante: o que foi marcado "Esgotado hoje" no Cardápio não aparece para vender.
    const today = todayInSaoPaulo()
    return allProducts.filter((product) => !isSoldOutToday(product, today)).flatMap((product): SellableItem[] => {
      const variants = variantsByProduct.get(product.id) ?? []
      if (variants.length > 0) {
        return variants.map((variant) => ({
          key: `${product.id}:${variant.id}`,
          product,
          variant,
          name: sellableName(product, variant),
          barcode: variant.barcode ?? product.barcode,
          sku: variant.sku ?? product.sku,
          unit_price: variant.price,
          stock_quantity: variant.stock_quantity,
          category: productCategory(product),
          segment: productSegment(product),
        }))
      }
      return [
        {
          key: `${product.id}:base`,
          product,
          variant: null,
          name: product.name,
          barcode: product.barcode,
          sku: product.sku,
          unit_price: product.price,
          stock_quantity: product.stock_quantity,
          category: productCategory(product),
          segment: productSegment(product),
        },
      ]
    })
  }, [allProducts, variantsByProduct])

  const categoryOptions = useMemo(() => {
    const categories = new Set<string>()
    sellableItems.forEach((item) => {
      const matchesMode =
        item.segment === "all" || !item.segment || item.segment === saleMode
      if (matchesMode) categories.add(item.category)
    })
    return Array.from(categories).sort((a, b) => a.localeCompare(b))
  }, [saleMode, sellableItems])

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    const seenGrid = new Set<string>()
    return sellableItems
      .filter((item) => {
        const matchesMode =
          item.segment === "all" || !item.segment || item.segment === saleMode
        const matchesCategory =
          categoryFilter === "all" || item.category === categoryFilter
        const searchText = [
          item.name,
          item.product.name,
          item.barcode,
          item.sku,
          item.category,
          item.product.brand,
          item.product.size_label,
          item.product.dosage,
          item.product.unit,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
        return matchesMode && matchesCategory && (!q || searchText.includes(q))
      })
      .filter((item) => {
        // Produto com grade aparece uma vez só; o tamanho e a cor são escolhidos na tabela.
        if (!item.variant || !hasGrid(item.product)) return true
        if (seenGrid.has(item.product.id)) return false
        seenGrid.add(item.product.id)
        return true
      })
      .slice(0, q ? 80 : 36)
  }, [categoryFilter, saleMode, search, sellableItems])

  const gridItemsByProduct = useMemo(() => {
    const map = new Map<string, SellableItem[]>()
    for (const item of sellableItems) {
      if (!item.variant || !hasGrid(item.product)) continue
      map.set(item.product.id, [...(map.get(item.product.id) ?? []), item])
    }
    return map
  }, [sellableItems])

  const halfAndHalfOptions = useMemo(() => {
    return sellableItems
      .filter((item) => {
        const matchesHalfAndHalfContext =
          saleMode === "restaurant"
            ? item.segment === "all" || !item.segment || item.segment === "restaurant"
            : isPizzaItem(item) &&
              (item.segment === "all" || !item.segment || item.segment === saleMode)
        const hasStock =
          !tracksInventory(item.product) || item.stock_quantity > 0
        return matchesHalfAndHalfContext && hasStock && item.unit_price > 0
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [saleMode, sellableItems])

  const canUseHalfAndHalf =
    (saleMode === "restaurant" || saleMode === "supermarket") &&
    halfAndHalfOptions.length >= 2

  const hasProductSearch = search.trim().length > 0
  const showProductList =
    productsExpanded || hasProductSearch || categoryFilter !== "all"

  const heldSalesForBranch = useMemo(
    () => heldSales.filter((sale) => sale.branch_id === branchId),
    [branchId, heldSales]
  )

  const extraDiscount = cartDiscountAmount(cartDiscount_, cartTotal(cart))
  const subtotal = cartSubtotal(cart)
  const itemDiscount = cartDiscount(cart)
  const discountTotal = itemDiscount + extraDiscount
  const deliveryFee = deliveryEnabled ? Number(deliveryForm.delivery_fee) || 0 : 0
  const finalTotal = Math.max(0, cartTotal(cart) - extraDiscount + deliveryFee)
  const totalPaid = paymentTotal(payments)
  const change = cashChange(payments, finalTotal)
  // Venda a prazo: o que os pagamentos não cobrem vira crediário do cliente.
  const creditAmount = creditEnabled ? Math.max(0, Math.round((finalTotal - totalPaid) * 100) / 100) : 0
  const remaining = Math.max(0, finalTotal - totalPaid - creditAmount)
  const discountRate = subtotal > 0 ? discountTotal / subtotal : 0
  const hasPriceOverride = cart.some(itemHasPriceChange)
  const requiresAuthorization = hasPriceOverride || discountRate > 0.1 || forcedAuthorization
  // No Atacado/Varejo a autorização é a senha do PDV do gerente, conferida no banco junto com preço e reserva.
  const managerMode: "password" | "name" = organizationMode === "retail_store" || organizationMode === "supermarket" ? "password" : "name"
  const authorizationProps = {
    mode: managerMode,
    value: managerAuthorization,
    onChange: setManagerAuthorization,
    authorizedBy,
    onAuthorized: (token: string, name: string) => {
      setManagerAuthorization(token)
      setAuthorizedBy(name)
    },
    sessionId: session?.id ?? null,
    branchId: branchId || null,
  }
  const requiresPrescription = cart.some(itemHasPrescriptionRule)
  const totalUnits = cart.reduce((sum, item) => sum + item.quantity, 0)
  const operatorReady = operatorUnlocked && operatorSessionId === session?.id
  const selectedOperatorEmployeeId =
    operatorSessionId === session?.id && operatorEmployeeId
      ? operatorEmployeeId
      : session?.employee_id ?? ""
  const operatorDialogOpen =
    Boolean(session?.id) &&
    !operatorReady &&
    operatorDialogDismissedSessionId !== session?.id
  const selectedCartItem =
    cart.find((item) => item.key === selectedCartItemKey) ?? cart.at(-1) ?? null
  const editingCartItem = editingLine ? cart.find((item) => item.key === editingLine.key) ?? null : null
  const isRestaurantPos = organizationMode === "restaurant"
  // No restaurante a aba "Produção" (encomendas da padaria) dá lugar ao Delivery: o pedido vira
  // comanda e vai para a tela Cozinha e a impressora.
  const productionWorkspace = canOpenProduction && !isRestaurantPos && workspace === "production"
  const tablesWorkspace = isRestaurantPos && workspace === "tables"
  const deliveryWorkspace = isRestaurantPos && (workspace === "delivery" || workspace === "production")
  const saleWorkspace = !productionWorkspace && !tablesWorkspace && !deliveryWorkspace
  const tableOrders = useOpenTableOrders(isRestaurantPos && branchId ? branchId : null)
  const billsRequested = (tableOrders.data ?? []).filter((order) => order.status === "bill_requested").length
  const deliveryCount = (tableOrders.data ?? []).filter((order) => order.service_type === "delivery" || order.service_type === "pickup").length
  // Pedido feito pelo cardápio de casa: avisa em qualquer aba e aparece no botão Delivery.
  const homePending = useHomeOrderAlerts(branchId ?? null, isRestaurantPos, () => setWorkspace("delivery"))

  function focusSearch() {
    window.setTimeout(() => searchRef.current?.focus(), 0)
  }

  function focusAndSelect(input: HTMLInputElement | null | undefined) {
    window.setTimeout(() => {
      input?.focus()
      input?.select()
    }, 0)
  }

  function queueCouponPrint(coupon: {
    document: FiscalDocument
    items: FiscalCouponPrintItem[]
    payments: FiscalCouponPrintPayment[]
  }) {
    setAutoPrintCoupon(coupon)

    const clearPrintedCoupon = () => {
      setAutoPrintCoupon(null)
      window.removeEventListener("afterprint", clearPrintedCoupon)
    }

    window.addEventListener("afterprint", clearPrintedCoupon)
    window.setTimeout(() => printCurrentPage(true), 150)
  }

  function chooseCashSession(cashSession: CashSession) {
    setSelectedCashSessionIdOverride(cashSession.id)
    persistSelectedCashSessionId(cashSession.branch_id, cashSession.id)
    setCashSessionDialogOpen(false)
    saveOperatorUnlock(null)
    setOperatorUnlocked(false)
    setOperatorSessionId("")
    setOperatorEmployeeId("")
    setOperatorPassword("")
    setOperatorError(null)
    setOperatorDialogDismissedSessionId("")
    setSaleError(null)
    focusSearch()
  }

  function openOperatorDialog() {
    setOperatorDialogDismissedSessionId("")
  }

  function closeOperatorDialog() {
    setOperatorDialogDismissedSessionId(session?.id ?? "")
    setOperatorPassword("")
    setOperatorError(null)
  }

  function handleOperatorBack() {
    closeOperatorDialog()
    if (openCashSessions.length > 1) {
      setCashSessionDialogOpen(true)
    }
  }

  async function handleOperatorUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!session) {
      setOperatorError("Abra um caixa antes de liberar o PDV.")
      return
    }
    if (!session.employee_id) {
      setOperatorError("Este caixa foi aberto sem operador vinculado.")
      return
    }
    if (!selectedOperatorEmployeeId) {
      setOperatorError("Selecione o colaborador para acessar o PDV.")
      return
    }
    if (selectedOperatorEmployeeId !== session.employee_id) {
      setOperatorError("Este caixa foi aberto para outro colaborador.")
      return
    }
    if (!operatorPassword.trim()) {
      setOperatorError("Informe a senha do operador.")
      return
    }

    setOperatorError(null)
    try {
      await verifyOperator.mutateAsync({
        session_id: session.id,
        employee_id: selectedOperatorEmployeeId,
        password: operatorPassword,
      })
      setOperatorUnlocked(true)
      setOperatorSessionId(session.id)
      setOperatorEmployeeId(selectedOperatorEmployeeId)
      saveOperatorUnlock({ sessionId: session.id, employeeId: selectedOperatorEmployeeId, password: operatorPassword })
      setOperatorDialogDismissedSessionId(session.id)
      focusSearch()
    } catch (error) {
      setOperatorError(error instanceof Error ? error.message : "Nao foi possivel liberar o PDV.")
    }
  }

  function setHeldSalesPersisted(next: HeldSale[]) {
    setHeldSales(next)
    writeHeldSales(next)
  }

  function resetCurrentSale() {
    if (billingOrder || orderParam) {
      setBillingOrder(null)
      setSearchParams({}, { replace: true })
    }
    setCartDialogOpen(false)
    setCart([])
    setSelectedCartItemKey("")
    setCustomerName("")
    setSelectedCustomerId("")
    setCartDiscount_("")
    setCartDiscountOpen(false)
    setManagerAuthorization("")
    setAuthorizedBy("")
    setForcedAuthorization(false)
    setPrescriptionConfirmed(false)
    setDeliveryEnabled(false)
    setDeliveryForm(emptyDeliveryForm())
    setPayments([])
    setSaleChannel(null)
    setCreditEnabled(false)
    setCreditInstallments("1")
    setCreditInterval("30")
    setSaleError(null)
    focusSearch()
  }

  function findCustomer(customerId: string) {
    return customerOptions.find((customer) => customer.id === customerId) ?? null
  }

  function applyCustomer(customer: Customer | null) {
    if (!customer) {
      setSelectedCustomerId("")
      setDeliveryForm((current) => ({ ...current, customer_id: "" }))
      return
    }

    setSelectedCustomerId(customer.id)
    setCustomerName(customer.name)
    setDeliveryForm((current) => ({
      ...current,
      customer_id: customer.id,
      customer_phone: customer.phone ?? current.customer_phone,
      postal_code: customer.postal_code ?? current.postal_code,
      address_line: customer.address_line ?? current.address_line,
      address_number: customer.address_number ?? current.address_number,
      complement: customer.complement ?? current.complement,
      neighborhood: customer.neighborhood ?? current.neighborhood,
      city: customer.city ?? current.city,
      state: customer.state ?? current.state,
      reference: customer.reference ?? current.reference,
    }))
  }

  function applyCustomerById(customerId: string) {
    applyCustomer(findCustomer(customerId))
  }

  function addToCart(item: SellableItem, options?: ProductOptions) {
    setSaleError(null)
    const quantity = options?.quantity ?? 1
    const discount = options?.discount ?? 0
    const notes = options?.notes ?? ""
    // Itens com observação viram uma linha própria (cada prato com seu pedido).
    const existingLine = notes
      ? null
      : cart.find((cartItem) => cartItem.key === item.key && !cartItem.notes.trim()) ?? null
    let lineKey = existingLine?.key ?? item.key
    for (let line = 2; !existingLine && cart.some((cartItem) => cartItem.key === lineKey); line += 1) {
      lineKey = `${item.key}#${line}`
    }

    setCart((current) => {
      const existing = current.findIndex((cartItem) => cartItem.key === lineKey)
      if (existing >= 0) {
        const updated = [...current]
        const nextQuantity = normalizeQuantity(
          updated[existing].product,
          item.stock_quantity,
          updated[existing].quantity + quantity
        )
        if (nextQuantity === updated[existing].quantity && tracksInventory(item.product)) {
          setSaleError("Quantidade limitada pelo estoque.")
        }
        updated[existing] = {
          ...updated[existing],
          quantity: nextQuantity,
          discount: updated[existing].discount + discount,
        }
        return updated
      }

      return [
        ...current,
        {
          key: lineKey,
          product: item.product,
          variant: item.variant,
          quantity: normalizeQuantity(item.product, item.stock_quantity, quantity),
          unit_price: item.unit_price,
          base_price: item.unit_price,
          list_price: item.unit_price,
          discount,
          notes,
          prescription_checked: false,
        },
      ]
    })
    setSelectedCartItemKey(lineKey)
    setSearch("")
    setProductsExpanded(false)
    focusSearch()
  }

  function halfPartFromItem(item: SellableItem): HalfAndHalfPart {
    return {
      key: item.key,
      name: item.name,
      product_id: item.product.id,
      variant_id: item.variant?.id ?? null,
      unit_price: item.unit_price,
    }
  }

  function openHalfAndHalfDialog() {
    setSaleError(null)
    if (saleMode !== "restaurant" && saleMode !== "supermarket") {
      setSaleError("Meio a meio esta disponivel para restaurante ou pizzas do supermercado.")
      return
    }
    if (halfAndHalfOptions.length < 2) {
      setSaleError("Cadastre pelo menos dois sabores/produtos de pizza.")
      return
    }

    setHalfAndHalfFirstKey(halfAndHalfOptions[0]?.key ?? "")
    setHalfAndHalfSecondKey(halfAndHalfOptions[1]?.key ?? "")
    setHalfAndHalfDialogOpen(true)
  }

  function addHalfAndHalfToCart() {
    const first = halfAndHalfOptions.find((item) => item.key === halfAndHalfFirstKey)
    const second = halfAndHalfOptions.find((item) => item.key === halfAndHalfSecondKey)

    if (!first || !second) {
      setSaleError("Selecione os dois sabores.")
      return
    }
    if (first.key === second.key) {
      setSaleError("Escolha dois sabores diferentes para o meio a meio.")
      return
    }

    const sortedKeys = [first.key, second.key].sort()
    const key = `half:${sortedKeys[0]}:${sortedKeys[1]}`
    const unitPrice = (first.unit_price + second.unit_price) / 2
    const itemNotes =
      `Meio a meio: ${first.name} / ${second.name}. ` +
      "Preco calculado pela soma das metades."

    setCart((current) => {
      const existing = current.findIndex((cartItem) => cartItem.key === key)
      if (existing >= 0) {
        const updated = [...current]
        updated[existing] = {
          ...updated[existing],
          quantity: updated[existing].quantity + 1,
        }
        return updated
      }

      return [
        ...current,
        {
          key,
          product: first.product,
          variant: first.variant,
          quantity: 1,
          unit_price: unitPrice,
          base_price: unitPrice,
          discount: 0,
          notes: itemNotes,
          prescription_checked: false,
          half_and_half: {
            first: halfPartFromItem(first),
            second: halfPartFromItem(second),
          },
        },
      ]
    })

    setSelectedCartItemKey(key)
    setHalfAndHalfDialogOpen(false)
    setSearch("")
    setProductsExpanded(false)
    focusSearch()
  }

  function updateQuantity(itemKey: string, delta: number) {
    setCart((current) =>
      current.map((item) => {
        if (item.key !== itemKey) return item
        if (item.half_and_half) {
          return {
            ...item,
            quantity: Math.max(1, Math.round(item.quantity + delta)),
          }
        }
        const stock = item.variant?.stock_quantity ?? item.product.stock_quantity
        return {
          ...item,
          quantity: normalizeQuantity(item.product, stock, item.quantity + delta),
        }
      })
    )
  }

  function updateQuantityValue(itemKey: string, value: string) {
    setCart((current) =>
      current.map((item) => {
        if (item.key !== itemKey) return item
        if (item.half_and_half) {
          return {
            ...item,
            quantity: Math.max(1, Math.round(Number(value) || 1)),
          }
        }
        const stock = item.variant?.stock_quantity ?? item.product.stock_quantity
        return {
          ...item,
          quantity: normalizeQuantity(item.product, stock, Number(value) || 0),
        }
      })
    )
  }

  function removeFromCart(itemKey: string) {
    const removedIndex = cart.findIndex((item) => item.key === itemKey)
    const nextCart = cart.filter((item) => item.key !== itemKey)
    setCart((current) => current.filter((item) => item.key !== itemKey))
    if (selectedCartItem?.key === itemKey) {
      const nextIndex = Math.min(Math.max(removedIndex, 0), nextCart.length - 1)
      setSelectedCartItemKey(nextCart[nextIndex]?.key ?? "")
    }
    focusSearch()
  }

  function selectCartItemByOffset(offset: number) {
    if (cart.length === 0) {
      setSaleError("Carrinho vazio.")
      focusSearch()
      return
    }

    const currentIndex = selectedCartItem
      ? cart.findIndex((item) => item.key === selectedCartItem.key)
      : cart.length - 1
    const baseIndex = currentIndex >= 0 ? currentIndex : cart.length - 1
    const nextIndex = (baseIndex + offset + cart.length) % cart.length
    setSelectedCartItemKey(cart[nextIndex].key)
    focusSearch()
  }

  function updateSelectedQuantity(delta: number) {
    if (!selectedCartItem) {
      setSaleError("Selecione ou adicione um item.")
      focusSearch()
      return
    }

    updateQuantity(selectedCartItem.key, delta)
    setSelectedCartItemKey(selectedCartItem.key)
    focusSearch()
  }

  function focusSelectedQuantity() {
    if (!selectedCartItem) {
      setSaleError("Adicione um item para alterar quantidade.")
      focusSearch()
      return
    }

    setSelectedCartItemKey(selectedCartItem.key)
    setEditingLine({ key: selectedCartItem.key, focus: "quantity" })
  }

  function focusSelectedDiscount() {
    if (selectedCartItem) {
      setSelectedCartItemKey(selectedCartItem.key)
      setEditingLine({ key: selectedCartItem.key, focus: "discount" })
      return
    }

    focusAndSelect(cartDiscountRef.current)
  }

  function removeSelectedCartItem() {
    if (!selectedCartItem) {
      setSaleError("Nenhum item selecionado para remover.")
      focusSearch()
      return
    }

    removeFromCart(selectedCartItem.key)
  }

  function updateItemPrice(itemKey: string, value: string) {
    setCart((current) =>
      current.map((item) =>
        item.key === itemKey
          ? { ...item, unit_price: Math.max(0, Number(value) || 0), manual_price: true }
          : item
      )
    )
  }

  function updateItemDiscount(itemKey: string, value: string) {
    setCart((current) =>
      current.map((item) =>
        item.key === itemKey
          ? { ...item, discount: Math.min(Math.max(0, Number(value) || 0), item.quantity * item.unit_price) }
          : item
      )
    )
  }

  function saveCartItem(itemKey: string, options: ProductOptions) {
    setCart((current) =>
      current.map((item) => {
        if (item.key !== itemKey) return item
        const stock = item.variant?.stock_quantity ?? item.product.stock_quantity
        const quantity = item.half_and_half
          ? Math.max(1, Math.round(options.quantity))
          : normalizeQuantity(item.product, stock, options.quantity)
        // Preço igual ao que o PDV mostrava (tabela/embalagem) continua automático.
        const shown = cart.find((line) => line.key === itemKey)?.unit_price ?? item.unit_price
        const manual = item.manual_price || Math.abs(options.unit_price - shown) > 0.005
        return {
          ...item,
          quantity,
          manual_price: manual,
          unit_price: options.unit_price,
          discount: Math.min(options.discount, quantity * options.unit_price),
          notes: options.notes,
        }
      })
    )
  }

  function updateItemNotes(itemKey: string, value: string) {
    setCart((current) =>
      current.map((item) => (item.key === itemKey ? { ...item, notes: value } : item))
    )
  }

  function togglePrescriptionCheck(itemKey: string, checked: boolean) {
    setCart((current) =>
      current.map((item) =>
        item.key === itemKey ? { ...item, prescription_checked: checked } : item
      )
    )
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return
    event.preventDefault()
    const q = search.trim().toLowerCase()
    const exact = q
      ? sellableItems.find(
          (item) =>
            item.barcode?.toLowerCase() === q ||
            item.sku?.toLowerCase() === q ||
            item.name.toLowerCase() === q
        )
      : null
    // Código da embalagem (caixa, fardo): lança as unidades dela do produto.
    const pack = exact ? null : findPackByBarcode(packagings.data ?? [], q)
    if (pack) {
      const packItem = sellableItems.find((item) => item.product.id === pack.product_id && !item.variant)
      if (packItem) {
        addToCart(packItem, { quantity: Number(pack.units), discount: 0, notes: "", unit_price: packItem.unit_price })
        return
      }
    }
    const target = exact ?? (filteredProducts.length === 1 ? filteredProducts[0] : null)
    if (!target) {
      setSaleError("Produto nao identificado para adicionar.")
      return
    }
    addToCart(target)
  }

  // Mínimo e múltiplo do atacado, conferidos ao abrir o pagamento e ao concluir (o canal muda na janela).
  const wholesaleProblems = wholesaleSale
    ? (() => {
        // Grade: mínimo e múltiplo valem para a soma dos tamanhos e cores do produto (uma mensagem por produto).
        const gridTotals = gridQuantities(cart)
        const seen = new Set<string>()
        return cart
          .filter((item) => !item.half_and_half)
          .map((item) => {
            const grid = gridTotals.get(item.product.id)
            if (grid != null && item.variant) {
              if (seen.has(item.product.id)) return null
              seen.add(item.product.id)
              const problem = wholesaleQuantityProblem(item.product, grid)
              return problem ? `${item.product.name} (soma da grade): ${problem}` : null
            }
            const problem = wholesaleQuantityProblem(item.product, item.quantity)
            return problem ? `${cartItemName(item)}: ${problem}` : null
          })
          .filter((line): line is string => line !== null)
      })()
    : []

  function openPayDialog() {
    setSaleError(null)
    if (cart.length === 0) {
      setSaleError("Adicione pelo menos um produto.")
      return
    }

    if (wholesaleProblems.length > 0) {
      setSaleError(`Ajuste a quantidade: ${wholesaleProblems.join(" · ")}.`)
      return
    }

    if (!session?.employee_id || !operatorReady) {
      setSaleError("Libere o PDV com a senha do operador do caixa.")
      openOperatorDialog()
      return
    }
    setPayments([])
    setPayDialogOpen(true)
    focusAndSelect(firstPaymentAmountRef.current)
  }

  function choosePaymentMethod(method: PaymentMethod) {
    setPayments((current) => withPaymentMethod(current, method, finalTotal))
  }

  async function fillDeliveryAddressFromCep() {
    setSaleError(null)
    setDeliveryCepLoading(true)
    try {
      const address = await lookupCep(deliveryForm.postal_code)
      setDeliveryForm((current) => ({
        ...current,
        postal_code: address.cep,
        address_line: address.logradouro || current.address_line,
        complement: current.complement || address.complemento || "",
        neighborhood: address.bairro || current.neighborhood,
        city: address.localidade || current.city,
        state: address.uf || current.state,
      }))
    } catch (error) {
      setSaleError(error instanceof Error ? error.message : "Nao foi possivel buscar o CEP.")
    } finally {
      setDeliveryCepLoading(false)
    }
  }

  async function fillQuickCustomerAddressFromCep() {
    setSaleError(null)
    setQuickCepLoading(true)
    try {
      const address = await lookupCep(quickCustomerForm.postal_code)
      setQuickCustomerForm((current) => ({
        ...current,
        postal_code: address.cep,
        address_line: address.logradouro || current.address_line,
        complement: current.complement || address.complemento || "",
        neighborhood: address.bairro || current.neighborhood,
        city: address.localidade || current.city,
        state: address.uf || current.state,
      }))
    } catch (error) {
      setSaleError(error instanceof Error ? error.message : "Nao foi possivel buscar o CEP.")
    } finally {
      setQuickCepLoading(false)
    }
  }

  async function handleQuickCustomerSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaleError(null)
    try {
      const customer = await createCustomer.mutateAsync({
        branch_id: branchId || null,
        name: quickCustomerForm.name.trim(),
        document: quickCustomerForm.document.trim() || null,
        phone: quickCustomerForm.phone.trim() || null,
        email: null,
        birth_date: null,
        status: "active",
        postal_code: quickCustomerForm.postal_code.trim() || null,
        address_line: quickCustomerForm.address_line.trim() || null,
        address_number: quickCustomerForm.address_number.trim() || null,
        complement: quickCustomerForm.complement.trim() || null,
        neighborhood: quickCustomerForm.neighborhood.trim() || null,
        city: quickCustomerForm.city.trim() || null,
        state: quickCustomerForm.state.trim() || null,
        reference: quickCustomerForm.reference.trim() || null,
        notes: "Criado pelo PDV",
        marketing_opt_in: false,
      })
      applyCustomer(customer)
      setQuickCustomerForm(emptyQuickCustomerForm())
      setQuickCustomerOpen(false)
    } catch (error) {
      setSaleError(error instanceof Error ? error.message : "Nao foi possivel criar o cliente.")
    }
  }

  function holdCurrentSale() {
    if (!branchId || cart.length === 0) {
      setSaleError("Adicione itens antes de colocar a venda em espera.")
      return
    }
    const nextIndex =
      heldSales.reduce((max, sale) => {
        const current = Number(sale.id.replace("held-", ""))
        return Number.isFinite(current) ? Math.max(max, current) : max
      }, 0) + 1
    const held: HeldSale = {
      id: `held-${nextIndex}`,
      branch_id: branchId,
      session_id: session?.id ?? null,
      label: heldSaleLabel(customerName, Math.max(0, cartTotal(cart) - extraDiscount)),
      created_at: new Date().toISOString(),
      customer_name: customerName,
      selected_customer_id: selectedCustomerId,
      cart_discount: cartDiscount_,
      sale_mode: saleMode,
      delivery_enabled: deliveryEnabled,
      delivery_form: deliveryForm,
      cart,
    }
    setHeldSalesPersisted([held, ...heldSales])
    resetCurrentSale()
  }

  function restoreHeldSale(held: HeldSale) {
    setCart(held.cart)
    setSelectedCartItemKey(held.cart.at(-1)?.key ?? "")
    setCustomerName(held.customer_name)
    setSelectedCustomerId(held.selected_customer_id)
    setCartDiscount_(held.cart_discount)
    setDeliveryEnabled(held.delivery_enabled)
    setDeliveryForm(held.delivery_form)
    setHeldSalesPersisted(heldSales.filter((sale) => sale.id !== held.id))
    setSaleError(null)
    focusSearch()
  }

  function restoreLatestHeldSale() {
    if (cart.length > 0) {
      setSaleError("Finalize, limpe ou coloque a venda atual em espera antes de recuperar outra.")
      focusSearch()
      return
    }

    const held = heldSalesForBranch[0]
    if (!held) {
      setSaleError("Nenhuma venda em espera para recuperar.")
      focusSearch()
      return
    }

    restoreHeldSale(held)
  }

  function removeHeldSale(heldId: string) {
    setHeldSalesPersisted(heldSales.filter((sale) => sale.id !== heldId))
  }

  async function confirmCancelCurrentSale() {
    const reason = cancelReason.trim()
    if (!reason) {
      setCancelError("Escolha ou escreva o motivo do cancelamento.")
      return
    }
    if (!profile || !branchId) {
      setCancelError("Sessão sem usuário ou filial: recarregue a página e tente de novo.")
      return
    }
    setCancelError(null)
    try {
      // Fica o rastro de quem cancelou, quanto e por quê (auditoria do caixa).
      await logSaleCancellation.mutateAsync({
        profile,
        branch_id: branchId,
        session_id: session?.id ?? null,
        operator_employee_id: selectedOperatorEmployeeId || null,
        reason,
        total: finalTotal,
        items: cart.map((item) => ({
          name: cartItemName(item),
          quantity: item.quantity,
          total: cartItemTotal(item),
        })),
      })
    } catch (error) {
      setCancelError(
        `Não foi possível registrar o cancelamento: ${error instanceof Error ? error.message : "erro desconhecido"}. Tente de novo.`
      )
      return
    }
    setCancelDialogOpen(false)
    setCancelReason("")
    resetCurrentSale()
  }

  function buildSaleNotes() {
    const notes: string[] = [`Modo: ${saleModeLabel[saleMode]}`]
    const itemNotes = cart
      .filter((item) => item.notes.trim())
      .map((item) => `${cartItemName(item)}: ${item.notes.trim()}`)
    if (itemNotes.length > 0) notes.push(`Itens: ${itemNotes.join(" | ")}`)
    if (saleTable) notes.push(`Tabela de preço: ${saleTable.name}`)
    if (requiresAuthorization) {
      notes.push(`Autorizacao: ${managerAuthorization.trim()}`)
    }
    if (requiresPrescription) {
      notes.push(`Receita/conferencia: ${prescriptionConfirmed ? "sim" : "nao"}`)
    }
    return notes.join("\n")
  }

  async function handleSaleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!session) return
    setSaleError(null)

    if (cart.length === 0) {
      setSaleError("Adicione pelo menos um produto.")
      return
    }

    if (wholesaleProblems.length > 0) {
      setSaleError(`Ajuste a quantidade: ${wholesaleProblems.join(" · ")}.`)
      return
    }

    if (!session.employee_id || !operatorReady) {
      setSaleError("Libere o PDV com a senha do operador do caixa.")
      openOperatorDialog()
      return
    }

    if (requiresAuthorization && managerAuthorization.trim().length < 3) {
      setSaleError(
        managerMode === "password"
          ? "Peça a autorização do gerente (senha do PDV dele) para o preço ou desconto."
          : "Informe a autorizacao para desconto ou alteracao de preco."
      )
      return
    }

    if (requiresPrescription && !prescriptionConfirmed) {
      setSaleError("Confirme a receita ou conferencia farmaceutica.")
      return
    }

    if (saleMode === "pharmacy" && requiresPrescription && !customerName.trim()) {
      setSaleError("Informe o cliente para venda com item controlado ou receita.")
      return
    }

    if (totalPaid + creditAmount < finalTotal - 0.005) {
      setSaleError(`Pagamento insuficiente. Falta ${formatCurrency(remaining)}.`)
      return
    }

    const saleCustomerId = selectedCustomerId || deliveryForm.customer_id || null
    if (creditAmount > 0) {
      if (!saleCustomerId) {
        setSaleError("Venda a prazo exige cliente cadastrado. Escolha o cliente.")
        return
      }
      // Pedido com crédito liberado pelo gerente: vale até o valor liberado (o banco confere o mesmo).
      const releasedForOrder =
        billingOrder?.creditReleased != null && creditAmount <= billingOrder.creditReleased + 0.005
      try {
        const problem = releasedForOrder ? null : creditProblem(await getCustomerCredit(saleCustomerId), creditAmount)
        if (problem) {
          setSaleError(problem)
          return
        }
      } catch (error) {
        setSaleError(error instanceof Error ? error.message : "Não foi possível consultar o crédito do cliente.")
        return
      }
    }

    if (deliveryEnabled && !deliveryForm.address_line.trim()) {
      setSaleError("Informe o endereco da entrega.")
      return
    }

    try {
      const saleItems = cart.map((item) => ({
        product_id: item.half_and_half ? null : item.product.id,
        variant_id: item.half_and_half ? null : item.variant?.id ?? null,
        product_name: cartItemName(item),
        quantity: item.quantity,
        unit_price: item.unit_price,
        discount_amount: item.discount,
        total_amount: cartItemTotal(item),
      }))
      const saleItemsWithDelivery = deliveryFee > 0
        ? [
            ...saleItems,
            {
              product_id: null,
              variant_id: null,
              product_name: "Taxa de entrega",
              quantity: 1,
              unit_price: deliveryFee,
              discount_amount: 0,
              total_amount: deliveryFee,
            },
          ]
        : saleItems
      const salePayments = payments
        .filter((payment) => Number(payment.amount) > 0)
        .map((payment) => ({
          method: payment.method,
          amount: Number(payment.amount),
          change_amount: payment.method === "cash" ? change : 0,
        }))
      const saleId = await completeSale.mutateAsync({
        branch_id: branchId,
        session_id: session.id,
        post_id: session.post_id ?? null,
        operator_employee_id: selectedOperatorEmployeeId,
        operator_password: operatorPassword,
        customer_id: selectedCustomerId || deliveryForm.customer_id || null,
        customer_name: customerName.trim() || null,
        sale_mode: saleMode,
        manager_authorization: requiresAuthorization
          ? managerAuthorization.trim()
          : null,
        discount_amount: discountTotal,
        notes: buildSaleNotes(),
        items: saleItemsWithDelivery,
        payments: salePayments,
        // O banco marca o pedido como faturado na mesma transação da venda.
        sales_order: billingOrder?.id ?? null,
      })

      let commercialWarning: string | null = null
      if (creditAmount > 0 || saleChannel !== "retail") {
        try {
          await posAttachCommercial({
            saleId,
            channel: saleChannel,
            credit: creditAmount,
            installments: Math.max(1, Number(creditInstallments) || 1),
            intervalDays: Math.max(1, Number(creditInterval) || 30),
          })
        } catch (error) {
          commercialWarning = `Venda finalizada, mas o crediário não foi lançado: ${
            error instanceof Error ? error.message : "erro desconhecido"
          }. Lance a conta em Financeiro > A receber.`
        }
      }

      if (deliveryEnabled) {
        await createDelivery.mutateAsync({
          branch_id: branchId,
          sale_id: saleId,
          customer_id: selectedCustomerId || deliveryForm.customer_id || null,
          assigned_employee_id: null,
          source: "pos",
          status: "pending",
          priority: "normal",
          customer_name: customerName.trim() || "Cliente PDV",
          customer_phone: deliveryForm.customer_phone.trim() || null,
          postal_code: deliveryForm.postal_code.trim() || null,
          address_line: deliveryForm.address_line.trim(),
          address_number: deliveryForm.address_number.trim() || null,
          complement: deliveryForm.complement.trim() || null,
          neighborhood: deliveryForm.neighborhood.trim() || null,
          city: deliveryForm.city.trim() || null,
          state: deliveryForm.state.trim() || null,
          reference: deliveryForm.reference.trim() || null,
          courier_name: deliveryForm.courier_name.trim() || null,
          delivery_fee: deliveryFee,
          order_amount: Math.max(0, cartTotal(cart) - extraDiscount),
          payment_status: "paid",
          scheduled_for: null,
          estimated_delivery_at: deliveryForm.estimated_delivery_at || null,
          notes: deliveryForm.notes.trim() || null,
          items: cart.map((item) => ({
            name: cartItemName(item),
            quantity: item.quantity,
            notes: item.notes.trim() || null,
          })),
        })
      }

      let postSaleWarning: string | null = null
      try {
        const document = await createFiscalDocument.mutateAsync({
          sale_id: saleId,
          doc_type: "internal_coupon",
          series: "1",
          notes: "Cupom interno gerado automaticamente ao finalizar a venda.",
        })
        queueCouponPrint({
          document,
          items: saleItemsWithDelivery.map((item, index) => ({
            id: `${saleId}-item-${index}`,
            // Cupom mostra de onde veio o preço de atacado ("Atacado a partir de 12", "Caixa c/ 12").
            product_name:
              index < cart.length && cart[index].price_source
                ? `${item.product_name} (${priceSourceLabel(cart[index].price_source)})`
                : item.product_name,
            quantity: item.quantity,
            unit_price: item.unit_price,
            total_amount: item.total_amount,
          })),
          payments: salePayments.map((payment, index) => ({
            id: `${saleId}-payment-${index}`,
            method: payment.method,
            amount: payment.amount,
            change_amount: payment.change_amount,
          })),
        })
      } catch (error) {
        postSaleWarning =
          error instanceof Error
            ? `Venda finalizada, mas nao foi possivel gerar o cupom automatico: ${error.message}`
            : "Venda finalizada, mas nao foi possivel gerar o cupom automatico."
      }

      setPayDialogOpen(false)
      resetCurrentSale()
      if (commercialWarning || postSaleWarning) {
        setSaleError([commercialWarning, postSaleWarning].filter(Boolean).join(" "))
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Nao foi possivel finalizar a venda."
      // O banco pediu o gerente (preço abaixo da tabela, desconto ou mercadoria reservada): mostra o campo.
      if (managerMode === "password" && needsManagerAuthorization(message)) {
        setForcedAuthorization(true)
        setManagerAuthorization("")
        setAuthorizedBy("")
      }
      setSaleError(message)
    }
  }

  useEffect(() => {
    shortcutHandlerRef.current = (event: globalThis.KeyboardEvent) => {
    if (!saleWorkspace) return

    function isEditableTarget(target: EventTarget | null) {
      if (!(target instanceof HTMLElement)) return false
      const tagName = target.tagName
      return (
        target.isContentEditable ||
        tagName === "INPUT" ||
        tagName === "TEXTAREA" ||
        tagName === "SELECT"
      )
    }

    function closeTopDialog() {
      if (cartDialogOpen && !payDialogOpen && !quickCustomerOpen && !cancelDialogOpen) {
        setCartDialogOpen(false)
        focusSearch()
        return true
      }
      if (payDialogOpen) {
        setPayDialogOpen(false)
        focusSearch()
        return true
      }
      if (quickCustomerOpen) {
        setQuickCustomerOpen(false)
        focusSearch()
        return true
      }
      if (cancelDialogOpen) {
        setCancelDialogOpen(false)
        focusSearch()
        return true
      }
      if (cashSessionDialogOpen) {
        setCashSessionDialogOpen(false)
        focusSearch()
        return true
      }
      if (optionsItem || editingLine) {
        setOptionsItem(null)
        setEditingLine(null)
        focusSearch()
        return true
      }
      if (halfAndHalfDialogOpen) {
        setHalfAndHalfDialogOpen(false)
        setSaleError(null)
        focusSearch()
        return true
      }
      if (operatorDialogOpen) {
        closeOperatorDialog()
        focusSearch()
        return true
      }
      return false
    }

    if (event.defaultPrevented || event.altKey || event.metaKey) return

    const target = event.target
    const editableTarget = isEditableTarget(target)
    const searchTarget = target === searchRef.current
    const key = event.key

    if (event.ctrlKey) {
      if (key.toLowerCase() !== "l") return
      event.preventDefault()
      setSearch("")
      setProductsExpanded(false)
      focusSearch()
      return
    }

    if (key === "Escape") {
      event.preventDefault()
      if (!closeTopDialog()) {
        setSearch("")
        setProductsExpanded(false)
        focusSearch()
      }
      return
    }

    if (payDialogOpen) {
      const paymentShortcut = paymentMethodOptions.find(
        (option) => option.shortcut === key
      )
      if (paymentShortcut) {
        event.preventDefault()
        choosePaymentMethod(paymentShortcut.value)
        return
      }
      if (key === "F8") {
        event.preventDefault()
        focusAndSelect(firstPaymentAmountRef.current)
        return
      }
      if (key === "F9") {
        event.preventDefault()
        payFormRef.current?.requestSubmit()
        return
      }
      return
    }

    // F1 abre e fecha o carrinho ampliado.
    if (key === "F1" && !payDialogOpen && !quickCustomerOpen && !cancelDialogOpen && !optionsItem && !editingLine) {
      event.preventDefault()
      setCartDialogOpen(!cartDialogOpen)
      return
    }

    if (cartDialogOpen && !quickCustomerOpen && !cancelDialogOpen && (key === "F8" || key === "F9")) {
      event.preventDefault()
      setCartDialogOpen(false)
      openPayDialog()
      return
    }

    if (
      cartDialogOpen ||
      quickCustomerOpen ||
      cancelDialogOpen ||
      cashSessionDialogOpen ||
      halfAndHalfDialogOpen ||
      optionsItem ||
      editingLine ||
      operatorDialogOpen
    ) {
      return
    }

    if ((key === "ArrowUp" || key === "ArrowDown") && (!editableTarget || searchTarget)) {
      event.preventDefault()
      selectCartItemByOffset(key === "ArrowDown" ? 1 : -1)
      return
    }

    if (event.code === "NumpadAdd" || (!editableTarget && key === "+")) {
      event.preventDefault()
      updateSelectedQuantity(1)
      return
    }

    if (event.code === "NumpadSubtract" || (!editableTarget && key === "-")) {
      event.preventDefault()
      updateSelectedQuantity(-1)
      return
    }

    if (editableTarget && !key.startsWith("F")) return

    switch (key) {
      case "F2":
        event.preventDefault()
        setProductsExpanded(true)
        focusSearch()
        break
      case "F3":
        event.preventDefault()
        customerSelectRef.current?.focus()
        break
      case "F4":
        event.preventDefault()
        focusSelectedQuantity()
        break
      case "F5":
        event.preventDefault()
        focusSelectedDiscount()
        break
      case "F6":
        event.preventDefault()
        holdCurrentSale()
        break
      case "F7":
        event.preventDefault()
        restoreLatestHeldSale()
        break
      case "F8":
        event.preventDefault()
        openPayDialog()
        break
      case "F9":
        event.preventDefault()
        openPayDialog()
        break
      case "F10":
        event.preventDefault()
        if (cart.length === 0) {
          setSaleError("Nenhuma venda em andamento para cancelar.")
          focusSearch()
          return
        }
        setCancelDialogOpen(true)
        break
      case "Delete":
        event.preventDefault()
        removeSelectedCartItem()
        break
    }
    }
  })

  useEffect(() => {
    const handlePosShortcut = (event: globalThis.KeyboardEvent) => {
      shortcutHandlerRef.current(event)
    }
    window.addEventListener("keydown", handlePosShortcut)
    return () => window.removeEventListener("keydown", handlePosShortcut)
  }, [])

  if (cashSessions.isLoading) {
    return (
      <main className="p-6">
        <StateBlock type="loading" title="Verificando caixa" />
      </main>
    )
  }

  if (!session && openCashSessions.length === 0) {
    return (
      <main className="pos-surface pos-viewport flex items-center justify-center bg-gray-950 p-6 text-white">
        <div className="w-full max-w-lg">
          <div className="mb-8 text-center">
            <div className="text-4xl font-black tracking-tight text-blue-300">PDV</div>
            <div className="mt-1 text-sm text-gray-500">Sistema operacional Ostrian</div>
          </div>
          <div className="rounded-2xl border border-gray-800 bg-gray-900 p-6 shadow-2xl">
            <h1 className="text-lg font-bold">Caixa necessário</h1>
            <p className="mt-2 text-sm text-gray-400">
              Nenhum caixa esta aberto para operar venda e produção neste posto.
            </p>
            {profile && canAccessUser(profile, "pos_cash") ? (
              <Button asChild className="mt-5 w-full bg-blue-600 text-white hover:bg-blue-500">
                <Link to="/app/pos/cash">
                  <Store className="size-4" />
                  Abrir caixa real
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </main>
    )
  }

  if (!session) {
    return (
      <main className="pos-surface flex h-[calc(100dvh-3.5rem)] items-center justify-center bg-gray-950 p-6 text-white">
        <div className="w-full max-w-xl">
          <div className="mb-8 text-center">
            <div className="text-4xl font-black tracking-tight text-blue-300">PDV</div>
            <div className="mt-1 text-sm text-gray-500">Selecione um caixa aberto</div>
          </div>
          <div className="rounded-2xl border border-gray-800 bg-gray-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center gap-2 text-lg font-bold">
              <Store className="size-5" />
              Caixas reais disponiveis
            </div>
            <div className="space-y-3">
              {openCashSessions.map((cashSession) => (
                <button
                  key={cashSession.id}
                  type="button"
                  onClick={() => chooseCashSession(cashSession)}
                  className="flex w-full items-center justify-between rounded-xl border border-gray-700 bg-gray-800 px-4 py-3 text-left transition-colors hover:border-blue-500 hover:bg-gray-700"
                >
                  <div>
                    <div className="font-bold">{cashSessionTitle(cashSession)}</div>
                    <div className="text-xs text-gray-400">
                      {cashSessionDescription(cashSession)}
                    </div>
                  </div>
                  <span className="rounded-md bg-green-900/50 px-2 py-1 text-xs font-bold text-green-300">
                    Aberto
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
    )
  }

  return (
    <>
      <div className="pos-surface pos-viewport flex min-h-[38rem] flex-col overflow-hidden bg-gray-950 text-white">
        <div className="grid grid-cols-1 items-center gap-1 border-b border-gray-800 bg-gray-900 px-3 py-1 md:grid-cols-[1fr_auto_1fr]">
          <div className="flex min-w-0 items-center gap-1">
            <span className="mr-1 hidden text-sm font-black tracking-tight text-blue-300 md:inline">PDV</span>
              <button
                type="button"
                onClick={() => setWorkspace("sale")}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold transition-colors ${
                  saleWorkspace ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <ShoppingCart className="size-4" />
                Venda
              </button>
            {isRestaurantPos ? (
                <button
                  type="button"
                  onClick={() => setWorkspace("delivery")}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold transition-colors ${
                    deliveryWorkspace ? "bg-sky-500 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Bike className="size-4" />
                  Delivery
                  {deliveryCount > 0 ? (
                    <span aria-label={`${deliveryCount} pedido(s) de delivery ou retirada`} className="rounded-full bg-sky-700 px-1.5 text-xs font-bold text-white">
                      {deliveryCount}
                    </span>
                  ) : null}
                  {homePending > 0 ? (
                    <span aria-label={`${homePending} pedido(s) online aguardando`} className="animate-pulse rounded-full bg-violet-500 px-1.5 text-xs font-bold text-white">
                      {homePending} novo{homePending > 1 ? "s" : ""}
                    </span>
                  ) : null}
                </button>
            ) : canOpenProduction ? (
                <button
                  type="button"
                  onClick={() => setWorkspace("production")}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold transition-colors ${
                    productionWorkspace ? "bg-orange-500 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <ClipboardList className="size-4" />
                  Produção
                </button>
            ) : null}
            {isRestaurantPos ? (
                <button
                  type="button"
                  onClick={() => {
                    setChargeOrderId(null)
                    setWorkspace("tables")
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold transition-colors ${
                    tablesWorkspace ? "bg-amber-500 text-gray-950" : "text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Armchair className="size-4" />
                  Mesas
                    {billsRequested > 0 ? (
                      <span aria-label={`${billsRequested} conta(s) pedida(s)`} className="rounded-full bg-red-500 px-1.5 text-xs font-bold text-white">
                        {billsRequested}
                      </span>
                    ) : null}
                </button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-gray-400">
            <button
              type="button"
              onClick={() => setCashSessionDialogOpen(true)}
              title={cashSessionDescription(session)}
              className="rounded-md bg-gray-800 px-2 py-0.5 font-semibold text-gray-200 transition-colors hover:bg-gray-700"
            >
              {cashSessionTitle(session)}
            </button>
            {!operatorReady && (
              <button
                type="button"
                onClick={openOperatorDialog}
                className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2 py-0.5 font-bold text-gray-950 transition-colors hover:bg-amber-400"
              >
                <LockKeyhole className="size-3" />
                Liberar PDV
              </button>
            )}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setPosNavVisible(!posNavVisible)}
              aria-pressed={posNavVisible}
              title={posNavVisible ? "Esconder o menu de módulos" : "Mostrar o menu de módulos"}
              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              {posNavVisible ? <ChevronUp className="size-3.5" /> : <LayoutGrid className="size-3.5" />}
              {posNavVisible ? "Esconder menu" : "Módulos"}
            </button>
          </div>
        </div>

        {deliveryWorkspace ? (
          <DeliveryWorkspace
            branchId={branchId ?? ""}
            onCharge={(orderId) => {
              setChargeOrderId(orderId)
              setWorkspace("tables")
            }}
          />
        ) : tablesWorkspace ? (
          <TableBillsWorkspace
            initialOrderId={chargeOrderId}
            branchId={branchId ?? ""}
            operator={
              operatorReady && session
                ? { sessionId: session.id, employeeId: selectedOperatorEmployeeId, password: operatorPassword }
                : null
            }
            onUnlock={openOperatorDialog}
          />
        ) : productionWorkspace ? (
          <ProductionOrdersPage embedded />
        ) : (
          <div className="min-h-0 flex-1">
            <div className="grid h-full xl:grid-cols-[minmax(0,1fr)_26rem] 2xl:grid-cols-[minmax(0,1fr)_30rem]">
          <div className="min-h-0">
            <Card className="flex min-h-[34rem] flex-col rounded-none border-0 bg-gray-950 text-white shadow-none xl:h-full">
              <CardHeader className="shrink-0 space-y-1.5 border-b border-gray-800 px-3 py-2">
                <div className="flex items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-gray-500" />
                    <Input
                      ref={searchRef}
                      aria-label="Buscar produto"
                      className="h-9 border-gray-700 bg-gray-800 pl-9 pr-10 text-sm text-white placeholder:text-gray-500"
                      placeholder="Buscar produto, código, SKU, categoria..."
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      onKeyDown={handleSearchKeyDown}
                      autoFocus
                    />
                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2">
                      <ShortcutKey>F2</ShortcutKey>
                    </span>
                  </div>
                  {canUseHalfAndHalf ? (
                    <Button
                      type="button"
                      size="sm"
                      className="bg-purple-700 text-white hover:bg-purple-600"
                      onClick={openHalfAndHalfDialog}
                    >
                      <Utensils className="size-4" />
                      Meio a meio
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="border-gray-700 bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white"
                    onClick={() => setProductsExpanded((current) => !current)}
                  >
                    {productsExpanded ? "Recolher" : "Mostrar"}
                  </Button>
                </div>
                <div className="flex gap-1 overflow-x-auto">
                  <Button
                    type="button"
                    size="sm"
                    variant={categoryFilter === "all" ? "default" : "outline"}
                    className={
                      categoryFilter === "all"
                        ? "bg-blue-600 text-white hover:bg-blue-500"
                        : "border-gray-700 bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white"
                    }
                    onClick={() => setCategoryFilter("all")}
                  >
                    Todas
                  </Button>
                  {categoryOptions.map((category) => (
                    <Button
                      key={category}
                      type="button"
                      size="sm"
                      variant={categoryFilter === category ? "default" : "outline"}
                      className={
                        categoryFilter === category
                          ? "bg-blue-600 text-white hover:bg-blue-500"
                          : "border-gray-700 bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white"
                      }
                      onClick={() => setCategoryFilter(category)}
                    >
                      {category}
                    </Button>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="flex min-h-0 flex-1 flex-col space-y-3 p-3">
                {billingOrder ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
                    <span>
                      Faturando o <strong>pedido nº {billingOrder.number}</strong>: confira e cobre. O preço é o combinado no pedido.
                    </span>
                    <Button type="button" size="sm" variant="outline" onClick={resetCurrentSale}>
                      Desistir
                    </Button>
                  </div>
                ) : orderBlockedBySale ? (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
                    Há uma venda em andamento. Finalize ou limpe o carrinho para abrir o pedido para faturar.
                  </div>
                ) : null}
                {saleError ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300">
                    {saleError}
                  </div>
                ) : null}
                {!showProductList ? (
                  <div className="rounded-lg border border-dashed border-gray-700 bg-gray-900 px-3 py-6 text-center text-sm text-gray-500">
                    Produtos recolhidos. Use a busca por código/nome ou clique em Mostrar.
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <StateBlock title="Nenhum produto encontrado" />
                ) : (
                  <div className="grid min-h-0 flex-1 content-start gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {filteredProducts.map((item) => {
                      const gridItems = item.variant && hasGrid(item.product) ? gridItemsByProduct.get(item.product.id) ?? [] : null
                      if (gridItems) {
                        const total = gridItems.reduce((sum, gridItem) => sum + Number(gridItem.stock_quantity), 0)
                        const prices = gridItems.map((gridItem) => gridItem.unit_price)
                        const minPrice = Math.min(...prices)
                        const empty = tracksInventory(item.product) && total <= 0
                        return (
                          <button
                            key={`${item.product.id}:grid`}
                            type="button"
                            className="min-h-32 rounded-xl border border-gray-800 bg-gray-900 p-3 text-left text-white transition-colors hover:border-blue-500 hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            onClick={() => setGridPickProductId(item.product.id)}
                          >
                            <PosProductPhoto url={item.product.image_url} />
                            <div className="line-clamp-2 text-sm font-semibold">{item.product.name}</div>
                            <div className="mt-1 text-xs text-gray-500">
                              {item.category} · grade {item.product.grid_sizes?.length || 1}×{item.product.grid_colors?.length || 1}
                            </div>
                            <div className="mt-3 flex items-end justify-between gap-2">
                              <div>
                                <div className="text-base font-black text-blue-300">
                                  {prices.some((price) => price !== minPrice) ? "a partir de " : ""}
                                  {formatCurrency(minPrice)}
                                </div>
                                <div className="text-xs text-gray-500">escolher tamanho e cor</div>
                              </div>
                              {tracksInventory(item.product) ? (
                                <Badge variant={empty ? "destructive" : "outline"}>{empty ? "Sem estoque" : `${total} ${item.product.unit}`}</Badge>
                              ) : null}
                            </div>
                          </button>
                        )
                      }
                      const stockBlocked = tracksInventory(item.product) && item.stock_quantity <= 0
                      const needsPrescription =
                        item.product.prescription_required || item.product.controlled_substance
                      return (
                        <button
                          key={item.key}
                          type="button"
                          className="min-h-32 rounded-xl border border-gray-800 bg-gray-900 p-3 text-left text-white transition-colors hover:border-blue-500 hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-55"
                          onClick={() => setOptionsItem(item)}
                        >
                          <PosProductPhoto url={item.product.image_url} />
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="line-clamp-2 text-sm font-semibold">
                                {item.name}
                              </div>
                              <div className="mt-1 text-xs text-gray-500">
                                {item.category}
                              </div>
                            </div>
                            {needsPrescription ? (
                              <Badge variant="destructive">
                                <Pill className="size-3" />
                                RX
                              </Badge>
                            ) : null}
                          </div>
                          <div className="mt-3 flex items-end justify-between gap-2">
                            <div>
                              <div className="text-base font-black text-blue-300">
                                {formatCurrency(item.unit_price)}
                              </div>
                              <div className="text-xs text-gray-500">
                                {item.product.unit}
                              </div>
                            </div>
                            <Badge variant={stockBlocked ? "destructive" : "outline"}>
                              {badgeForStock(item)}
                            </Badge>
                          </div>
                          {(item.barcode || item.sku) ? (
                            <div className="mt-2 truncate text-xs text-gray-500">
                              {item.barcode ?? item.sku}
                            </div>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="flex min-h-0 flex-col overflow-hidden border-l border-gray-800 bg-gray-900">
            <Card className="flex min-h-[30rem] flex-col overflow-hidden rounded-none border-0 bg-gray-900 text-white shadow-none xl:min-h-0 xl:flex-1">
              <CardHeader className="shrink-0 space-y-2 border-b border-gray-800 p-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <ShoppingCart className="size-5" />
                    Carrinho
                  </CardTitle>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary">
                      {cart.length} {cart.length === 1 ? "item" : "itens"}
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-gray-300 hover:bg-gray-800 hover:text-white"
                      onClick={() => setCartDialogOpen(true)}
                      title="Abrir o carrinho em tela grande (F1)"
                    >
                      <Maximize2 className="size-3.5" />
                      Ampliar
                      <ShortcutKey>F1</ShortcutKey>
                    </Button>
                  </div>
                </div>
                <CustomerField
                  ref={customerSelectRef}
                  customers={customerOptions}
                  selectedId={selectedCustomerId}
                  name={customerName}
                  onSelect={applyCustomerById}
                  onNameChange={setCustomerName}
                  onNewCustomer={() => setQuickCustomerOpen(true)}
                  shortcut={<ShortcutKey>F3</ShortcutKey>}
                  inputClassName="border-gray-700 bg-gray-800 text-white placeholder:text-gray-500"
                  buttonClassName="bg-gray-800 text-blue-300 hover:bg-gray-700 hover:text-blue-200"
                />
              </CardHeader>
              <CardContent className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2">
                {cart.length === 0 ? (
                  <div className="flex min-h-40 flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-gray-800 text-center text-gray-600">
                    <ShoppingCart className="mb-2 size-8" />
                    <div className="text-sm font-semibold">Carrinho vazio</div>
                    <div className="text-xs">Adicione produtos para iniciar.</div>
                  </div>
                ) : (
                  <>
                    <div className="min-h-24 flex-1 space-y-2 overflow-y-auto pr-1">
                      {cart.map((item) => {
                        const needsPrescription = itemHasPrescriptionRule(item)
                        const isSelected = selectedCartItem?.key === item.key
                        return (
                          <div
                            key={item.key}
                            tabIndex={0}
                            onClick={() => setSelectedCartItemKey(item.key)}
                            onFocus={() => setSelectedCartItemKey(item.key)}
                            className={`rounded-lg border p-2.5 outline-none transition-colors ${
                              isSelected
                                ? "border-blue-500 bg-gray-800 ring-2 ring-blue-500/30"
                                : "border-gray-800 bg-gray-800/80 focus:border-gray-600"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-baseline gap-1.5 text-sm font-semibold">
                                  <span className="shrink-0 text-blue-300">{formatQuantity(item.quantity)}×</span>
                                  <span className="truncate">{cartItemName(item)}</span>
                                </div>
                                <div className="mt-0.5 text-xs text-gray-400">
                                  {formatCurrency(item.unit_price)} cada
                                  {item.discount > 0 ? ` · desconto ${formatCurrency(item.discount)}` : ""}
                                </div>
                                {wholesaleSale && !item.half_and_half && wholesaleQuantityProblem(item.product, lineRuleQuantity(item)) ? (
                                  <div className="mt-0.5 text-xs font-medium text-amber-400">
                                    {item.variant && cartGridTotals.has(item.product.id) ? "Soma da grade: " : ""}
                                    {wholesaleQuantityProblem(item.product, lineRuleQuantity(item))}
                                  </div>
                                ) : null}
                                {item.price_source ? (
                                  <div className="mt-0.5 text-xs font-medium text-emerald-400">
                                    {priceSourceLabel(item.price_source)}
                                    {item.list_price && item.list_price > item.unit_price
                                      ? ` · de ${formatCurrency(item.list_price)}`
                                      : ""}
                                  </div>
                                ) : null}
                                {item.notes.trim() ? (
                                  <div className="mt-1 text-xs font-medium text-amber-400">Obs: {item.notes}</div>
                                ) : null}
                                {itemHasPriceChange(item) || item.half_and_half || needsPrescription ? (
                                  <div className="flex flex-wrap gap-1 pt-1">
                                    {itemHasPriceChange(item) ? (
                                      <Badge variant="destructive">
                                        <ShieldCheck className="size-3" />
                                        Preço
                                      </Badge>
                                    ) : null}
                                    {item.half_and_half ? <Badge variant="secondary">Meio a meio</Badge> : null}
                                    {needsPrescription ? (
                                      <Badge variant="destructive">
                                        <Pill className="size-3" />
                                        Receita
                                      </Badge>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                              <div className="flex shrink-0 flex-col items-end gap-1">
                                <span className="text-sm font-bold">{formatCurrency(cartItemTotal(item))}</span>
                                <div className="flex items-center">
                                  {isSelected ? <ShortcutKey>F4</ShortcutKey> : null}
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    onClick={() => {
                                      setSelectedCartItemKey(item.key)
                                      setEditingLine({ key: item.key, focus: "quantity" })
                                    }}
                                    aria-label="Editar item"
                                    title="Editar item (F4)"
                                  >
                                    <Pencil className="size-4" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    onClick={() => removeFromCart(item.key)}
                                    aria-label="Remover item"
                                    title="Remover item (Del)"
                                  >
                                    <X className="size-4" />
                                  </Button>
                                </div>
                              </div>
                            </div>
                            {needsPrescription ? (
                              <label className="mt-2 flex items-center gap-2 text-xs font-medium">
                                <input
                                  type="checkbox"
                                  checked={item.prescription_checked}
                                  onChange={(event) => togglePrescriptionCheck(item.key, event.target.checked)}
                                />
                                Receita/conferência do item
                              </label>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>

                    <div className="grid gap-2 border-t border-gray-800 pt-2">
                      {cartDiscountOpen || cartDiscount_ ? (
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="text-gray-400">Desconto na venda</span>
                          <div className="flex items-center gap-1">
                            <CartDiscountField
                              ref={cartDiscountRef}
                              autoFocus={cartDiscountOpen && !cartDiscount_}
                              value={cartDiscount_}
                              onChange={setCartDiscount_}
                              inputClassName="border-gray-700 bg-gray-800 text-white"
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Tirar desconto da venda"
                              title="Tirar desconto da venda"
                              onClick={() => {
                                setCartDiscount_("")
                                setCartDiscountOpen(false)
                              }}
                            >
                              <X className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="self-start text-sm font-medium text-blue-400 hover:underline"
                          onClick={() => setCartDiscountOpen(true)}
                        >
                          + Desconto na venda
                        </button>
                      )}
                      {requiresAuthorization ? <ManagerAuthorizationField {...authorizationProps} dark /> : null}
                    </div>

                    <div className="rounded-xl border border-gray-800 bg-gray-950 p-3 text-sm">
                      {discountTotal > 0 || deliveryFee > 0 ? (
                        <div className="mb-1 space-y-0.5 border-b border-gray-800 pb-2">
                          <div className="flex justify-between text-gray-400">
                            <span>Subtotal</span>
                            <span>{formatCurrency(subtotal)}</span>
                          </div>
                          {discountTotal > 0 ? (
                            <div className="flex justify-between text-red-600">
                              <span>Descontos</span>
                              <span>- {formatCurrency(discountTotal)}</span>
                            </div>
                          ) : null}
                          {deliveryFee > 0 ? (
                            <div className="flex justify-between text-gray-400">
                              <span>Taxa de entrega</span>
                              <span>{formatCurrency(deliveryFee)}</span>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      <div className="flex justify-between text-lg font-black">
                        <span>Total</span>
                        <span>{formatCurrency(finalTotal)}</span>
                      </div>
                    </div>

                    <div className="grid gap-2">
                      <Button
                        type="button"
                        className="h-12 justify-between bg-green-600 px-4 text-base font-bold text-white hover:bg-green-500"
                        onClick={openPayDialog}
                      >
                        <span className="inline-flex items-center gap-2">
                          <CreditCard className="size-5" />
                          Pagamento
                        </span>
                        <span className="inline-flex items-center gap-2">
                          {formatCurrency(finalTotal)}
                          <ShortcutKey>F8</ShortcutKey>
                        </span>
                      </Button>
                      <div className="grid grid-cols-2 gap-2">
                        <Button type="button" className="bg-gray-800 text-gray-100 hover:bg-gray-700" onClick={holdCurrentSale}>
                          <Pause className="size-4" />
                          Espera
                          <ShortcutKey>F6</ShortcutKey>
                        </Button>
                        <Button
                          type="button"
                          className="bg-gray-800 text-gray-100 hover:bg-gray-700"
                          onClick={() => setCancelDialogOpen(true)}
                        >
                          <Ban className="size-4" />
                          Cancelar
                          <ShortcutKey>F10</ShortcutKey>
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="shrink-0 rounded-none border-0 border-t border-gray-800 bg-gray-900 text-white shadow-none xl:max-h-40">
              <CardHeader className="p-3">
                <CardTitle className="flex items-center gap-2">
                  <History className="size-5" />
                  Em espera
                  <ShortcutKey>F7</ShortcutKey>
                  {heldSalesForBranch.length > 0 ? (
                    <Badge variant="secondary">{heldSalesForBranch.length}</Badge>
                  ) : null}
                </CardTitle>
              </CardHeader>
              {heldSalesForBranch.length > 0 ? (
                <CardContent className="px-3 pb-3 xl:min-h-0 xl:overflow-y-auto">
                  <div className="space-y-2">
                    {heldSalesForBranch.map((held) => (
                      <div
                        key={held.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-gray-800 bg-gray-800 p-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">
                            {held.label}
                          </div>
                          <div className="text-xs text-gray-500">
                            {new Date(held.created_at).toLocaleTimeString("pt-BR", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            type="button"
                            size="icon-sm"
                            className="bg-gray-700 text-blue-200 hover:bg-gray-600"
                            onClick={() => restoreHeldSale(held)}
                            aria-label="Retomar venda"
                          >
                            <RotateCcw className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
                            className="text-gray-400 hover:bg-gray-700 hover:text-white"
                            onClick={() => removeHeldSale(held.id)}
                            aria-label="Excluir venda em espera"
                          >
                            <X className="size-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              ) : null}
            </Card>
              </div>
            </div>
          </div>
          )}
        </div>

      <Dialog open={cashSessionDialogOpen} onOpenChange={setCashSessionDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Store className="size-5" />
              Escolher caixa do PDV
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {openCashSessions.map((cashSession) => (
              <button
                key={cashSession.id}
                type="button"
                onClick={() => chooseCashSession(cashSession)}
                className={`flex w-full items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors hover:border-slate-400 ${
                  cashSession.id === session.id
                    ? "border-slate-900 bg-slate-50"
                    : "bg-white"
                }`}
              >
                <div>
                  <div className="font-medium">{cashSessionTitle(cashSession)}</div>
                  <div className="text-xs text-muted-foreground">
                    {cashSessionDescription(cashSession)}
                  </div>
                </div>
                {cashSession.id === session.id ? (
                  <Badge variant="default">Selecionado</Badge>
                ) : (
                  <Badge variant="outline">Aberto</Badge>
                )}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {gridPickProductId && gridItemsByProduct.get(gridPickProductId)?.length ? (
        <GridPickerDialog
          product={gridItemsByProduct.get(gridPickProductId)![0].product}
          items={gridItemsByProduct.get(gridPickProductId)!}
          tracksStock={tracksInventory(gridItemsByProduct.get(gridPickProductId)![0].product)}
          inCart={(itemKey) => cart.filter((line) => line.key === itemKey || line.key.startsWith(`${itemKey}#`)).reduce((sum, line) => sum + line.quantity, 0)}
          onPick={(gridItem) => addToCart(gridItem)}
          onClose={() => {
            setGridPickProductId(null)
            focusSearch()
          }}
        />
      ) : null}

      <ProductOptionsDialog
        target={
          editingCartItem
            ? {
                key: `edit:${editingCartItem.key}`,
                name: cartItemName(editingCartItem),
                category: editingCartItem.product.category ?? "",
                unit: editingCartItem.product.unit,
                unit_price: editingCartItem.unit_price,
                allow_fractional_quantity:
                  !editingCartItem.half_and_half && editingCartItem.product.allow_fractional_quantity,
                initial: {
                  quantity: editingCartItem.quantity,
                  discount: editingCartItem.discount,
                  notes: editingCartItem.notes,
                },
                focus: editingLine?.focus,
              }
            : optionsItem
            ? {
                key: optionsItem.key,
                name: optionsItem.name,
                category: optionsItem.category,
                unit: optionsItem.product.unit,
                unit_price: optionsItem.unit_price,
                allow_fractional_quantity: optionsItem.product.allow_fractional_quantity,
              }
            : null
        }
        showNotes={saleMode === "restaurant"}
        onClose={() => {
          setOptionsItem(null)
          setEditingLine(null)
          focusSearch()
        }}
        onAdd={(options) => {
          if (editingCartItem) {
            saveCartItem(editingCartItem.key, options)
            setEditingLine(null)
            focusSearch()
            return
          }
          if (optionsItem) addToCart(optionsItem, options)
          setOptionsItem(null)
        }}
      />

      <Dialog
        open={halfAndHalfDialogOpen}
        onOpenChange={(open) => {
          setHalfAndHalfDialogOpen(open)
          if (!open) setSaleError(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Utensils className="size-5" />
              Pizza meio a meio
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg border bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
              Selecione dois sabores. O PDV calcula metade do valor de cada sabor
              e soma as duas metades.
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Primeiro sabor</span>
                <Select value={halfAndHalfFirstKey} onValueChange={(value) => setHalfAndHalfFirstKey(value)} options={[...halfAndHalfOptions.map((item) => ({ value: item.key, label: `${item.name} - ${formatCurrency(item.unit_price)}` }))]} />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Segundo sabor</span>
                <Select value={halfAndHalfSecondKey} onValueChange={(value) => setHalfAndHalfSecondKey(value)} options={[...halfAndHalfOptions.map((item) => ({ value: item.key, label: `${item.name} - ${formatCurrency(item.unit_price)}` }))]} />
              </label>
            </div>
            {saleError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300">
                {saleError}
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setHalfAndHalfDialogOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={addHalfAndHalfToCart}>
              Adicionar ao carrinho
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={operatorDialogOpen}
        onOpenChange={(open) => {
          if (open) {
            openOperatorDialog()
            return
          }
          closeOperatorDialog()
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LockKeyhole className="size-5" />
              Liberar PDV
            </DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => void handleOperatorUnlock(event)}>
            <div className="rounded-lg border bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              <div className="text-muted-foreground">Caixa aberto para</div>
              <div className="font-semibold">
                {session.employees?.name ?? "Caixa sem operador"}
              </div>
            </div>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Colaborador</span>
              <Select value={selectedOperatorEmployeeId} onValueChange={(value) => {
                  setOperatorSessionId(session.id)
                  setOperatorUnlocked(false)
                  setOperatorEmployeeId(value)
                  setOperatorPassword("")
                  setOperatorError(null)
                }} disabled={!session || employees.isLoading} options={[{ value: "", label: "Selecione o colaborador" }, ...operatorOptions.map((employee) => ({ value: employee.id, label: employee.name }))]} />
              <span className="block text-xs text-muted-foreground">
                Para liberar o PDV, selecione o mesmo colaborador responsavel pelo caixa.
              </span>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Senha do PDV</span>
              <Input
                autoFocus
                type="password"
                value={operatorSessionId === session.id ? operatorPassword : ""}
                onChange={(event) => {
                  setOperatorSessionId(session.id)
                  setOperatorUnlocked(false)
                  setOperatorPassword(event.target.value)
                }}
              />
            </label>
            {operatorError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300">
                {operatorError}
              </div>
            ) : null}
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleOperatorBack}
              >
                Voltar
              </Button>
              <Button
                type="submit"
                disabled={verifyOperator.isPending || !session.employee_id}
              >
                Liberar venda
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={cartDialogOpen} onOpenChange={setCartDialogOpen}>
        <DialogContent className="flex h-[88vh] max-w-6xl flex-col gap-3 sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShoppingCart className="size-5" />
              Carrinho
              <Badge variant="secondary">
                {cart.length} {cart.length === 1 ? "item" : "itens"}
              </Badge>
            </DialogTitle>
          </DialogHeader>
          <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-h-0 overflow-y-auto rounded-lg border">
              {cart.length === 0 ? (
                <div className="flex h-full min-h-40 flex-col items-center justify-center text-center text-muted-foreground">
                  <ShoppingCart className="mb-2 size-8" />
                  <div className="text-sm font-semibold">Carrinho vazio</div>
                  <div className="text-xs">Adicione produtos para iniciar.</div>
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs text-muted-foreground dark:bg-slate-800">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Produto</th>
                      <th className="px-2 py-2 text-center font-medium">Quantidade</th>
                      <th className="px-2 py-2 text-left font-medium">Preço un.</th>
                      <th className="px-2 py-2 text-left font-medium">Desconto R$</th>
                      <th className="px-2 py-2 text-right font-medium">Total</th>
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {cart.map((item) => {
                      const needsPrescription = itemHasPrescriptionRule(item)
                      const fractional = !item.half_and_half && item.product.allow_fractional_quantity
                      return (
                        <tr key={item.key} className="align-top">
                          <td className="px-3 py-2">
                            <div className="font-medium">{cartItemName(item)}</div>
                            <div className="flex flex-wrap gap-1 pt-1">
                              {itemHasPriceChange(item) ? (
                                <Badge variant="destructive">
                                  <ShieldCheck className="size-3" />
                                  Preço
                                </Badge>
                              ) : null}
                              {needsPrescription ? (
                                <Badge variant="destructive">
                                  <Pill className="size-3" />
                                  Receita
                                </Badge>
                              ) : null}
                            </div>
                            {saleMode === "restaurant" ? (
                              <Input
                                aria-label={`Observação de ${cartItemName(item)}`}
                                className="mt-1.5 h-8 text-xs"
                                value={item.notes}
                                onChange={(event) => updateItemNotes(item.key, event.target.value)}
                                placeholder="Observação: sem cebola, ponto da carne..."
                              />
                            ) : null}
                            {needsPrescription ? (
                              <label className="mt-1.5 flex items-center gap-2 text-xs font-medium">
                                <input
                                  type="checkbox"
                                  checked={item.prescription_checked}
                                  onChange={(event) => togglePrescriptionCheck(item.key, event.target.checked)}
                                />
                                Receita/conferência do item
                              </label>
                            ) : null}
                          </td>
                          <td className="px-2 py-2">
                            <div className="flex items-center justify-center gap-1">
                              <Button type="button" variant="outline" size="icon-sm" aria-label={`Menos ${cartItemName(item)}`} onClick={() => updateQuantity(item.key, -1)}>
                                <Minus className="size-3" />
                              </Button>
                              <input
                                type="number"
                                min={fractional ? "0.001" : "1"}
                                step={fractional ? "0.001" : "1"}
                                aria-label={`Quantidade de ${cartItemName(item)}`}
                                className="h-8 rounded-md border bg-background px-2 text-sm outline-none focus:border-ring w-20 text-center"
                                value={formatQuantity(item.quantity)}
                                onChange={(event) => updateQuantityValue(item.key, event.target.value)}
                              />
                              <Button type="button" variant="outline" size="icon-sm" aria-label={`Mais ${cartItemName(item)}`} onClick={() => updateQuantity(item.key, 1)}>
                                <Plus className="size-3" />
                              </Button>
                            </div>
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              aria-label={`Preço de ${cartItemName(item)}`}
                              className="h-8 rounded-md border bg-background px-2 text-sm outline-none focus:border-ring w-24"
                              value={item.unit_price}
                              onChange={(event) => updateItemPrice(item.key, event.target.value)}
                            />
                          </td>
                          <td className="px-2 py-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0,00"
                              aria-label={`Desconto de ${cartItemName(item)}`}
                              className="h-8 rounded-md border bg-background px-2 text-sm outline-none focus:border-ring w-24"
                              value={item.discount || ""}
                              onChange={(event) => updateItemDiscount(item.key, event.target.value)}
                            />
                          </td>
                          <td className="px-2 py-2 text-right font-semibold tabular-nums">{formatCurrency(cartItemTotal(item))}</td>
                          <td className="px-1 py-2">
                            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remover ${cartItemName(item)}`} onClick={() => removeFromCart(item.key)}>
                              <X className="size-4" />
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
              <CustomerField
                customers={customerOptions}
                selectedId={selectedCustomerId}
                name={customerName}
                onSelect={applyCustomerById}
                onNameChange={setCustomerName}
                onNewCustomer={() => setQuickCustomerOpen(true)}
                inputClassName="bg-[color:var(--bg-surface)]"
              />
              <div className="space-y-1 text-sm">
                <span className="font-medium">Desconto na venda</span>
                <CartDiscountField value={cartDiscount_} onChange={setCartDiscount_} />
              </div>
              {requiresAuthorization ? <ManagerAuthorizationField {...authorizationProps} /> : null}

              <div className="rounded-lg border p-3 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span>{formatCurrency(subtotal)}</span>
                </div>
                {discountTotal > 0 ? (
                  <div className="flex justify-between text-red-600">
                    <span>Descontos</span>
                    <span>- {formatCurrency(discountTotal)}</span>
                  </div>
                ) : null}
                {deliveryFee > 0 ? (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Taxa de entrega</span>
                    <span>{formatCurrency(deliveryFee)}</span>
                  </div>
                ) : null}
                <div className="mt-1 flex justify-between border-t pt-2 text-xl font-black">
                  <span>Total</span>
                  <span>{formatCurrency(finalTotal)}</span>
                </div>
              </div>

              {saleError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                  {saleError}
                </div>
              ) : null}

              <div className="mt-auto grid gap-2">
                <Button
                  type="button"
                  size="lg"
                  className="bg-green-600 text-white hover:bg-green-500"
                  onClick={() => {
                    setCartDialogOpen(false)
                    openPayDialog()
                  }}
                >
                  <CreditCard className="size-4" />
                  Pagamento
                  <ShortcutKey>F8</ShortcutKey>
                </Button>
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      holdCurrentSale()
                      setCartDialogOpen(false)
                    }}
                  >
                    <Pause className="size-4" />
                    Espera
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setCancelDialogOpen(true)}>
                    <Ban className="size-4" />
                    Cancelar
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={payDialogOpen} onOpenChange={setPayDialogOpen}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ReceiptText className="size-5" />
              Pagamento
            </DialogTitle>
          </DialogHeader>
          <form
            ref={payFormRef}
            className="space-y-4"
            onSubmit={(event) => void handleSaleSubmit(event)}
          >
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-xs text-muted-foreground">Itens</div>
                <div className="text-xl font-semibold">{formatQuantity(totalUnits)}</div>
              </div>
              <div className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-xs text-muted-foreground">Total</div>
                <div className="text-xl font-semibold">{formatCurrency(finalTotal)}</div>
              </div>
              <div className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-xs text-muted-foreground">Falta</div>
                <div className={remaining > 0.005 ? "text-xl font-semibold text-red-600" : "text-xl font-semibold text-emerald-700 dark:text-emerald-300"}>
                  {formatCurrency(remaining)}
                </div>
              </div>
            </div>

            {(requiresAuthorization || requiresPrescription) ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300">
                <div className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="size-4" />
                  Conferência necessaria
                </div>
                {requiresAuthorization ? <ManagerAuthorizationField {...authorizationProps} className="mt-2" /> : null}
                {requiresPrescription ? (
                  <label className="mt-2 flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={prescriptionConfirmed}
                      onChange={(event) =>
                        setPrescriptionConfirmed(event.target.checked)
                      }
                    />
                    Receita ou conferência farmaceutica confirmada
                  </label>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-3 rounded-lg border p-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={deliveryEnabled}
                  onChange={(event) => setDeliveryEnabled(event.target.checked)}
                />
                <MapPin className="size-4" />
                Gerar entrega
              </label>
              {deliveryEnabled ? (
                <div className="space-y-3 border-t pt-3">
                  <div className="grid gap-2 md:grid-cols-[1fr_150px]">
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Cliente da entrega</span>
                      <Select value={deliveryForm.customer_id || selectedCustomerId} onValueChange={(value) => applyCustomerById(value)} options={[{ value: "", label: "Cliente avulso" }, ...customerOptions.map((customer) => ({ value: customer.id, label: `${customer.customer_code} - ${customer.name}` }))]} />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Taxa</span>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={deliveryForm.delivery_fee}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            delivery_fee: event.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>
                  <div className="grid gap-2 md:grid-cols-[130px_1fr_auto]">
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">CEP</span>
                      <Input
                        value={formatCep(deliveryForm.postal_code)}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            postal_code: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Endereço</span>
                      <Input
                        required={deliveryEnabled}
                        value={deliveryForm.address_line}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            address_line: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <div className="flex items-end">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void fillDeliveryAddressFromCep()}
                        disabled={deliveryCepLoading}
                      >
                        <MapPin className="size-4" />
                        CEP
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-2 md:grid-cols-4">
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Número</span>
                      <Input
                        value={deliveryForm.address_number}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            address_number: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Compl.</span>
                      <Input
                        value={deliveryForm.complement}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            complement: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="space-y-1 text-sm md:col-span-2">
                      <span className="font-medium">Bairro</span>
                      <Input
                        value={deliveryForm.neighborhood}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            neighborhood: event.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>
                  <div className="grid gap-2 md:grid-cols-[1fr_80px_1fr]">
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Cidade</span>
                      <Input
                        value={deliveryForm.city}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            city: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">UF</span>
                      <Input
                        maxLength={2}
                        value={deliveryForm.state}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            state: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Telefone</span>
                      <Input
                        value={deliveryForm.customer_phone}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            customer_phone: event.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Referência</span>
                      <Input
                        value={deliveryForm.reference}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            reference: event.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="font-medium">Previsão</span>
                      <Input
                        type="datetime-local"
                        value={deliveryForm.estimated_delivery_at}
                        onChange={(event) =>
                          setDeliveryForm((current) => ({
                            ...current,
                            estimated_delivery_at: event.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Observações</span>
                    <textarea
                      className={textareaClass}
                      value={deliveryForm.notes}
                      onChange={(event) =>
                        setDeliveryForm((current) => ({
                          ...current,
                          notes: event.target.value,
                        }))
                      }
                    />
                  </label>
                </div>
              ) : null}
            </div>

            <PaymentLines
              payments={payments}
              onChange={setPayments}
              total={finalTotal}
              firstAmountRef={firstPaymentAmountRef}
            />

            <div className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {channelChoice ? (
                  <>
                    <span className="font-medium">Canal</span>
                    <Select
                      aria-label="Canal da venda"
                      className="w-36"
                      value={saleChannel}
                      onValueChange={(value) => setSaleChannel(value as "retail" | "wholesale")}
                      options={[
                        { value: "retail", label: "Varejo" },
                        { value: "wholesale", label: "Atacado" },
                      ]}
                    />
                  </>
                ) : saleChannel === "wholesale" ? (
                  <span className="font-medium">Venda de atacado</span>
                ) : null}
                {saleTable ? (
                  <span className="text-xs text-muted-foreground">
                    Tabela: <strong>{saleTable.name}</strong>
                    {customerTableId === saleTable.id ? " (do cliente)" : ""}
                  </span>
                ) : null}
                <label className="ml-auto flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={creditEnabled}
                    onChange={(event) => setCreditEnabled(event.target.checked)}
                  />
                  Restante a prazo (crediário)
                </label>
              </div>
              {creditEnabled ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="space-y-1">
                    <span className="text-xs text-muted-foreground">Parcelas</span>
                    <Input
                      type="number"
                      min={1}
                      max={24}
                      value={creditInstallments}
                      onChange={(event) => setCreditInstallments(event.target.value)}
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs text-muted-foreground">Intervalo (dias)</span>
                    <Input
                      type="number"
                      min={1}
                      value={creditInterval}
                      onChange={(event) => setCreditInterval(event.target.value)}
                    />
                  </label>
                  <div className="self-end text-xs text-muted-foreground">
                    {selectedCustomerId || deliveryForm.customer_id
                      ? "1º vencimento pelo prazo do cliente."
                      : "Escolha um cliente cadastrado."}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="rounded-lg border p-3 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Total pago</span>
                <span className={totalPaid >= finalTotal ? "text-emerald-700 dark:text-emerald-300" : "text-red-600"}>
                  {formatCurrency(totalPaid)}
                </span>
              </div>
              {change > 0 ? (
                <div className="flex justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                  <span>Troco</span>
                  <span>{formatCurrency(change)}</span>
                </div>
              ) : null}
              {creditAmount > 0 ? (
                <div className="flex justify-between font-semibold text-amber-700 dark:text-amber-300">
                  <span>A prazo ({Math.max(1, Number(creditInstallments) || 1)}x)</span>
                  <span>{formatCurrency(creditAmount)}</span>
                </div>
              ) : null}
              {remaining > 0.005 ? (
                <div className="flex justify-between font-semibold text-red-600">
                  <span>Falta pagar</span>
                  <span>{formatCurrency(remaining)}</span>
                </div>
              ) : null}
            </div>

            {saleError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:border-red-500/30 dark:text-red-300">
                {saleError}
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="submit"
                disabled={
                  completeSale.isPending ||
                  createDelivery.isPending ||
                  createFiscalDocument.isPending ||
                  totalPaid + creditAmount < finalTotal - 0.005
                }
              >
                <CreditCard className="size-4" />
                Confirmar venda
                <ShortcutKey>F9</ShortcutKey>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={quickCustomerOpen} onOpenChange={setQuickCustomerOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="size-5" />
              Cliente rápido
            </DialogTitle>
          </DialogHeader>
          <form className="space-y-3" onSubmit={(event) => void handleQuickCustomerSubmit(event)}>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Nome</span>
                <Input
                  required
                  value={quickCustomerForm.name}
                  onChange={(event) =>
                    setQuickCustomerForm((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Telefone</span>
                <Input
                  value={quickCustomerForm.phone}
                  onChange={(event) =>
                    setQuickCustomerForm((current) => ({
                      ...current,
                      phone: event.target.value,
                    }))
                  }
                />
              </label>
            </div>
            <div className="grid gap-3 md:grid-cols-[1fr_130px_auto]">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Documento</span>
                <Input
                  value={quickCustomerForm.document}
                  onChange={(event) =>
                    setQuickCustomerForm((current) => ({
                      ...current,
                      document: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">CEP</span>
                <Input
                  value={formatCep(quickCustomerForm.postal_code)}
                  onChange={(event) =>
                    setQuickCustomerForm((current) => ({
                      ...current,
                      postal_code: event.target.value,
                    }))
                  }
                />
              </label>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void fillQuickCustomerAddressFromCep()}
                  disabled={quickCepLoading}
                >
                  <MapPin className="size-4" />
                  CEP
                </Button>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-[1fr_110px_1fr]">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Endereço</span>
                <Input
                  value={quickCustomerForm.address_line}
                  onChange={(event) =>
                    setQuickCustomerForm((current) => ({
                      ...current,
                      address_line: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Número</span>
                <Input
                  value={quickCustomerForm.address_number}
                  onChange={(event) =>
                    setQuickCustomerForm((current) => ({
                      ...current,
                      address_number: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Complemento</span>
                <Input
                  value={quickCustomerForm.complement}
                  onChange={(event) =>
                    setQuickCustomerForm((current) => ({
                      ...current,
                      complement: event.target.value,
                    }))
                  }
                />
              </label>
            </div>
            <div className="grid gap-3 md:grid-cols-[1fr_1fr_80px]">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Bairro</span>
                <Input
                  value={quickCustomerForm.neighborhood}
                  onChange={(event) =>
                    setQuickCustomerForm((current) => ({
                      ...current,
                      neighborhood: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">Cidade</span>
                <Input
                  value={quickCustomerForm.city}
                  onChange={(event) =>
                    setQuickCustomerForm((current) => ({
                      ...current,
                      city: event.target.value,
                    }))
                  }
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium">UF</span>
                <Input
                  maxLength={2}
                  value={quickCustomerForm.state}
                  onChange={(event) =>
                    setQuickCustomerForm((current) => ({
                      ...current,
                      state: event.target.value,
                    }))
                  }
                />
              </label>
            </div>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Referência</span>
              <Input
                value={quickCustomerForm.reference}
                onChange={(event) =>
                  setQuickCustomerForm((current) => ({
                    ...current,
                    reference: event.target.value,
                  }))
                }
              />
            </label>
            <DialogFooter>
              <Button type="submit" disabled={createCustomer.isPending}>
                <UserPlus className="size-4" />
                Salvar cliente
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={cancelDialogOpen}
        onOpenChange={(open) => {
          setCancelDialogOpen(open)
          if (!open) setCancelError(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Ban className="size-5" />
              Cancelar a venda atual?
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="text-sm text-muted-foreground">
              {cart.length} {cart.length === 1 ? "item" : "itens"} · {formatCurrency(finalTotal)}. O cancelamento
              fica registrado com o motivo, no seu nome.
            </div>
            <div className="space-y-1.5 text-sm">
              <span className="font-medium">Motivo</span>
              <div className="flex flex-wrap gap-1.5">
                {CANCEL_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => {
                      setCancelReason(reason)
                      setCancelError(null)
                    }}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      cancelReason === reason ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <Input
                value={cancelReason}
                onChange={(event) => {
                  setCancelReason(event.target.value)
                  setCancelError(null)
                }}
                placeholder="Ou escreva o motivo"
              />
            </div>
            {cancelError ? (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                {cancelError}
              </div>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCancelDialogOpen(false)}
              >
                Voltar
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={logSaleCancellation.isPending}
                onClick={() => void confirmCancelCurrentSale()}
              >
                {logSaleCancellation.isPending ? "Registrando..." : "Cancelar venda"}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {autoPrintCoupon ? (
        <PrintableCoupon
          document={autoPrintCoupon.document}
          items={autoPrintCoupon.items}
          payments={autoPrintCoupon.payments}
        />
      ) : null}
    </>
  )
}

// Foto do produto no cartão do PDV: fundo branco e sem cortar a embalagem.
function PosProductPhoto({ url }: { url: string | null | undefined }) {
  if (!url) return null
  return (
    <div className="mb-2 flex h-24 items-center justify-center overflow-hidden rounded-lg bg-white">
      <img src={url} alt="" className="max-h-full max-w-full object-contain" loading="lazy" />
    </div>
  )
}
