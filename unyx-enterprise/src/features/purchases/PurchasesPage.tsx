import { useMemo, useState } from "react"
import type { FormEvent } from "react"
import {
  Ban,
  ClipboardList,
  FileText,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  Tags,
  Trash2,
  Truck,
} from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import {
  useCreatePurchaseOrder,
  useCreatePurchaseRequest,
  useCreateSupplierQuote,
  useDeleteSupplier,
  useDeleteSupplierQuote,
  useProductPackagings,
  usePurchaseOrders,
  usePurchaseRequests,
  useReceivePurchaseOrder,
  useSaveSupplier,
  useSetPurchaseOrderStatus,
  useSetPurchaseRequestStatus,
  useSupplierQuotes,
  useSuppliers,
  useWarehouses,
} from "@/hooks/useErp"
import { useProducts } from "@/hooks/useUnyxData"
import { Link } from "react-router-dom"
import { formatDateBR } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { PurchaseOrder, PurchaseOrderStatus, PurchaseRequest, Supplier } from "@/services/erpApi"
import type { Product } from "@/types/domain"

import { addDaysKey, daysUntil, formatBRL, formatQty, parseDecimal, useRefresh } from "../erp/helpers"
import { packUnits, toProductUnit } from "./purchasePack"
import {
  cellClass,
  DataTable,
  EntityPicker,
  Field,
  FormError,
  MetricGrid,
  Notice,
  rowClass,
  SectionCard,
  textareaClass,
  ViewTabs,
} from "../erp/ui"

type Tab = "orders" | "requests" | "quotes" | "suppliers"

const orderStatusLabel: Record<PurchaseOrderStatus, string> = {
  draft: "Rascunho",
  sent: "Enviado",
  partial: "Recebido em parte",
  received: "Recebido",
  cancelled: "Cancelado",
}

function orderStatusVariant(status: PurchaseOrderStatus) {
  if (status === "received") return "outline" as const
  if (status === "cancelled") return "secondary" as const
  if (status === "partial") return "default" as const
  return "secondary" as const
}

const requestStatusLabel: Record<PurchaseRequest["status"], string> = {
  open: "Aberta",
  ordered: "Pedida",
  cancelled: "Cancelada",
}

function productItems(products: Product[]) {
  return products.map((p) => ({ id: p.id, label: p.name, hint: p.sku || p.barcode }))
}

/** pack: "unit" | id da embalagem | "other"; per: quantas unidades vêm em cada embalagem. */
type DraftItem = { key: number; productId: string; quantity: string; unitCost: string; pack: string; per: string }

const UNIT_PACK = { pack: "unit", per: "1" }

/** "Comprado em": unidade do produto, embalagem cadastrada (Caixa 12 un) ou outra. */
function PackField({ product, item, onChange }: { product: Product | undefined; item: DraftItem; onChange: (patch: Partial<DraftItem>) => void }) {
  const packagings = useProductPackagings(product?.id ?? null)
  const unit = product?.unit ?? "un"
  const options = [
    { value: "unit", label: unit },
    ...(packagings.data ?? []).filter((p) => p.active && p.units > 1).map((p) => ({ value: p.id, label: `${p.name} (${formatQty(p.units)} ${unit})` })),
    { value: "other", label: "Outra embalagem" },
  ]
  return (
    <div className="flex gap-1">
      <Select
        aria-label="Comprado em"
        className="min-w-0 flex-1"
        value={item.pack}
        onValueChange={(value) => {
          if (value === "unit") return onChange(UNIT_PACK)
          if (value === "other") return onChange({ pack: "other", per: "" })
          const found = packagings.data?.find((p) => p.id === value)
          onChange({ pack: value, per: String(found?.units ?? 1) })
        }}
        options={options}
      />
      {item.pack === "other" ? (
        <Input
          aria-label={`Quantos ${unit} vêm em cada embalagem`}
          className="w-16"
          inputMode="decimal"
          placeholder={`${unit}/emb.`}
          value={item.per}
          onChange={(e) => onChange({ per: e.target.value })}
        />
      ) : null}
    </div>
  )
}

/** Seletor de fornecedor com cadastro rápido ("Novo") sem sair da tela. */
function SupplierPicker({
  suppliers,
  value,
  onChange,
}: {
  suppliers: Supplier[]
  value: string
  onChange: (id: string) => void
}) {
  const save = useSaveSupplier()
  const [creating, setCreating] = useState(suppliers.length === 0)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [error, setError] = useState<string | null>(null)

  async function create() {
    setError(null)
    if (!name.trim()) return setError("Informe o nome do fornecedor.")
    try {
      const id = await save.mutateAsync({
        name: name.trim(),
        document: null,
        contact_name: null,
        phone: phone.trim() || null,
        email: null,
        notes: null,
        active: true,
      })
      onChange(id)
      setName("")
      setPhone("")
      setCreating(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível cadastrar.")
    }
  }

  if (creating) {
    return (
      <div className="space-y-2 rounded-lg border p-2">
        <div className="text-xs text-muted-foreground">
          {suppliers.length === 0 ? "Nenhum fornecedor ainda. Cadastre o primeiro:" : "Novo fornecedor:"}
        </div>
        <Input
          placeholder="Nome do fornecedor"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              void create()
            }
          }}
        />
        <Input placeholder="Telefone (opcional)" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          {suppliers.length > 0 ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => setCreating(false)}>
              Cancelar
            </Button>
          ) : null}
          <Button type="button" size="sm" disabled={save.isPending} onClick={() => void create()}>
            <Plus className="size-3.5" />
            Cadastrar e usar
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex gap-2">
      <Select
        className="flex-1"
        value={value}
        onValueChange={onChange}
        placeholder="Escolha"
        options={suppliers.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))}
      />
      <Button type="button" variant="outline" onClick={() => setCreating(true)}>
        <Plus className="size-4" />
        Novo
      </Button>
    </div>
  )
}

// ================================================================ pedidos

function OrdersTab({ products, suppliers }: { products: Product[]; suppliers: Supplier[] }) {
  const orders = usePurchaseOrders()
  const requests = usePurchaseRequests()
  const quotes = useSupplierQuotes()
  const warehouses = useWarehouses()
  const createOrder = useCreatePurchaseOrder()
  const setStatus = useSetPurchaseOrderStatus()
  const receive = useReceivePurchaseOrder()

  const [filter, setFilter] = useState("active")
  const [search, setSearch] = useState("")

  const [createOpen, setCreateOpen] = useState(false)
  const [supplierId, setSupplierId] = useState("")
  const [expectedDate, setExpectedDate] = useState("")
  const [notes, setNotes] = useState("")
  const [items, setItems] = useState<DraftItem[]>([])
  const [requestIds, setRequestIds] = useState<string[]>([])
  const [createError, setCreateError] = useState<string | null>(null)

  const [receiving, setReceiving] = useState<PurchaseOrder | null>(null)
  const [recv, setRecv] = useState<Record<string, { quantity: string; lot: string; expires: string }>>({})
  const [recvWarehouse, setRecvWarehouse] = useState("")
  const [recvDue, setRecvDue] = useState(addDaysKey(30))
  const [recvInstallments, setRecvInstallments] = useState("1")
  const [recvError, setRecvError] = useState<string | null>(null)

  const list = useMemo(() => orders.data ?? [], [orders.data])
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const openRequests = (requests.data ?? []).filter((r) => r.status === "open")

  /** Melhor cotação válida do fornecedor escolhido para o produto. */
  function quotedCost(productId: string) {
    const valid = (quotes.data ?? []).filter(
      (q) => q.product_id === productId && q.supplier_id === supplierId && (daysUntil(q.valid_until) ?? 0) >= 0
    )
    return valid.sort((a, b) => a.unit_cost - b.unit_cost)[0]?.unit_cost ?? null
  }

  const filtered = list.filter((o) => {
    const q = search.trim().toLowerCase()
    const text = [String(o.number), o.suppliers?.name, o.notes].filter(Boolean).join(" ").toLowerCase()
    const status = filter === "all" || (filter === "active" ? ["draft", "sent", "partial"].includes(o.status) : o.status === filter)
    return status && (!q || text.includes(q))
  })

  const draftCount = list.filter((o) => o.status === "draft").length
  const waiting = list.filter((o) => o.status === "sent" || o.status === "partial")
  const waitingValue = waiting.reduce((s, o) => s + o.total_amount, 0)
  const late = waiting.filter((o) => (daysUntil(o.expected_date) ?? 0) < 0).length

  function openCreate(fromRequests = false) {
    setSupplierId("")
    setExpectedDate("")
    setNotes("")
    setCreateError(null)
    if (fromRequests) {
      const selected = openRequests.filter((r) => r.product_id)
      setItems(selected.map((r, i) => ({ key: i, productId: r.product_id!, quantity: String(r.quantity).replace(".", ","), unitCost: "", ...UNIT_PACK })))
      setRequestIds(selected.map((r) => r.id))
    } else {
      setItems([{ key: 0, productId: "", quantity: "", unitCost: "", ...UNIT_PACK }])
      setRequestIds([])
    }
    setCreateOpen(true)
  }

  function updateItem(key: number, patch: Partial<DraftItem>) {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)))
  }

  const draftTotal = items.reduce((s, item) => {
    const q = parseDecimal(item.quantity)
    const c = parseDecimal(item.unitCost)
    return s + (Number.isNaN(q) || Number.isNaN(c) ? 0 : q * c)
  }, 0)

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreateError(null)
    if (!supplierId) return setCreateError("Escolha o fornecedor.")
    const chosen = items.filter((item) => item.productId)
    const noPer = chosen.find((item) => Number.isNaN(packUnits(item.per)))
    if (noPer) return setCreateError(`Informe quantos ${productById.get(noPer.productId)?.unit ?? "un"} vêm em cada embalagem de ${productById.get(noPer.productId)?.name ?? "produto"}.`)
    const parsed = chosen.map((item) => {
      const converted = toProductUnit(parseDecimal(item.quantity), parseDecimal(item.unitCost), packUnits(item.per))
      return {
        product_id: item.productId,
        product_name: productById.get(item.productId)?.name ?? "Produto",
        quantity: converted.quantity,
        unit_cost: converted.unitCost,
      }
    })
    if (!parsed.length) return setCreateError("Adicione ao menos um produto.")
    if (parsed.some((i) => !(i.quantity > 0) || Number.isNaN(i.unit_cost) || i.unit_cost < 0)) {
      return setCreateError("Confira quantidade e custo de cada item.")
    }
    try {
      await createOrder.mutateAsync({ supplierId, expectedDate: expectedDate || null, notes: notes.trim() || null, items: parsed, requestIds })
      setCreateOpen(false)
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Não foi possível criar o pedido.")
    }
  }

  function openReceive(order: PurchaseOrder) {
    const initial: Record<string, { quantity: string; lot: string; expires: string }> = {}
    for (const item of order.purchase_order_items ?? []) {
      const rest = item.quantity - item.received_quantity
      initial[item.id] = { quantity: rest > 0 ? String(rest).replace(".", ",") : "", lot: "", expires: "" }
    }
    setRecv(initial)
    setRecvWarehouse("")
    setRecvDue(addDaysKey(30))
    setRecvInstallments("1")
    setRecvError(null)
    setReceiving(order)
  }

  async function submitReceive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!receiving) return
    setRecvError(null)
    const payload = Object.entries(recv)
      .map(([item_id, v]) => ({ item_id, quantity: parseDecimal(v.quantity), lot_code: v.lot.trim() || undefined, expires_on: v.expires || undefined }))
      .filter((i) => i.quantity > 0)
    if (!payload.length) return setRecvError("Informe a quantidade recebida de ao menos um item.")
    try {
      await receive.mutateAsync({
        orderId: receiving.id,
        items: payload,
        warehouseId: recvWarehouse || null,
        firstDue: recvDue || null,
        installments: Math.max(1, Number(recvInstallments) || 1),
      })
      setReceiving(null)
    } catch (error) {
      setRecvError(error instanceof Error ? error.message : "Não foi possível receber.")
    }
  }

  const recvValue = receiving
    ? (receiving.purchase_order_items ?? []).reduce((s, item) => {
        const q = parseDecimal(recv[item.id]?.quantity ?? "")
        return s + (q > 0 ? q * item.unit_cost : 0)
      }, 0)
    : 0

  return (
    <div className="space-y-6">
      <MetricGrid
        metrics={[
          { title: "Rascunhos", value: draftCount, detail: "Pedidos ainda não enviados", icon: <FileText /> },
          { title: "Aguardando entrega", value: waiting.length, detail: "Enviados ou recebidos em parte", icon: <Truck /> },
          { title: "Valor a receber", value: formatBRL(waitingValue), detail: "Total dos pedidos aguardando", icon: <ShoppingBag /> },
          { title: "Atrasados", value: late, detail: "Previsão de entrega já passou", icon: <Ban />, tone: late > 0 ? "danger" : "" },
        ]}
      />

      <SectionCard
        title="Pedidos de compra"
        footer={`Exibindo ${filtered.length} de ${list.length} pedido(s). Ao receber, o estoque entra e as parcelas vão para o contas a pagar.`}
        actions={
          <>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="w-full pl-9 sm:w-52" placeholder="Número ou fornecedor" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select
              aria-label="Situação"
              className="w-44"
              value={filter}
              onValueChange={setFilter}
              options={[{ value: "active", label: "Em andamento" }, ...Object.entries(orderStatusLabel).map(([value, label]) => ({ value, label })), { value: "all", label: "Todos" }]}
            />
            {openRequests.some((r) => r.product_id) ? (
              <Button type="button" variant="outline" onClick={() => openCreate(true)}>
                <ClipboardList className="size-4" />
                Pedir solicitações ({openRequests.filter((r) => r.product_id).length})
              </Button>
            ) : null}
            <Button type="button" onClick={() => openCreate()}>
              <Plus className="size-4" />
              Novo pedido
            </Button>
          </>
        }
      >
        {orders.isLoading ? (
          <StateBlock type="loading" title="Carregando pedidos" />
        ) : orders.isError ? (
          <StateBlock type="error" title="Erro ao carregar" description={orders.error.message} />
        ) : filtered.length === 0 ? (
          <StateBlock title="Nenhum pedido" description={list.length ? "Ajuste os filtros." : suppliers.length ? "Crie o primeiro pedido de compra." : "Cadastre um fornecedor na aba Fornecedores."} />
        ) : (
          <DataTable head={["Nº", "Fornecedor", "Itens", "Total", "Previsão", "Situação", ""]}>
            {filtered.map((o) => {
              const itemsList = o.purchase_order_items ?? []
              const lateDays = o.status === "sent" || o.status === "partial" ? daysUntil(o.expected_date) : null
              return (
                <tr key={o.id} className={rowClass}>
                  <td className={cn(cellClass, "font-semibold")}>{o.number}</td>
                  <td className={cellClass}>
                    <div className="font-medium">{o.suppliers?.name ?? "-"}</div>
                    <div className="text-xs text-muted-foreground">{formatDateBR(o.created_at)}</div>
                  </td>
                  <td className={cn(cellClass, "text-xs text-muted-foreground")}>
                    {itemsList.slice(0, 3).map((i) => (
                      <div key={i.id}>
                        {i.product_name}: {formatQty(i.received_quantity)}/{formatQty(i.quantity)}
                      </div>
                    ))}
                    {itemsList.length > 3 ? <div>+{itemsList.length - 3} item(ns)</div> : null}
                  </td>
                  <td className={cn(cellClass, "font-medium")}>{formatBRL(o.total_amount)}</td>
                  <td className={cellClass}>
                    <div>{formatDateBR(o.expected_date)}</div>
                    {lateDays != null && lateDays < 0 ? <Badge variant="destructive">Atrasado {-lateDays} dia(s)</Badge> : null}
                  </td>
                  <td className={cellClass}>
                    <Badge variant={orderStatusVariant(o.status)}>{orderStatusLabel[o.status]}</Badge>
                  </td>
                  <td className={cellClass}>
                    <div className="flex justify-end gap-1">
                      {o.status === "draft" ? (
                        <Button type="button" size="sm" variant="outline" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: o.id, status: "sent" })}>
                          <Send className="size-3.5" />
                          Enviado
                        </Button>
                      ) : null}
                      {["draft", "sent", "partial"].includes(o.status) ? (
                        <Button type="button" size="sm" onClick={() => openReceive(o)}>
                          <PackageCheck className="size-3.5" />
                          Receber
                        </Button>
                      ) : null}
                      {o.status === "draft" || o.status === "sent" ? (
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          aria-label="Cancelar pedido"
                          disabled={setStatus.isPending}
                          onClick={() => {
                            if (window.confirm(`Cancelar o pedido ${o.number}?`)) setStatus.mutate({ id: o.id, status: "cancelled" })
                          }}
                        >
                          <Ban className="size-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              )
            })}
          </DataTable>
        )}
      </SectionCard>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Novo pedido de compra</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => void submitCreate(e)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Fornecedor *">
                <SupplierPicker suppliers={suppliers} value={supplierId} onChange={setSupplierId} />
              </Field>
              <Field label="Previsão de entrega">
                <Input type="date" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
              </Field>
            </div>

            {products.length === 0 ? (
              <Notice>
                Nenhum produto cadastrado. Cadastre os produtos em{" "}
                <Link to="/app/pos/products" className="font-semibold underline underline-offset-2">
                  Produtos
                </Link>{" "}
                para montar o pedido.
              </Notice>
            ) : null}
            <div className="space-y-2">
              <div className="text-sm font-medium">Itens</div>
              {items.map((item) => {
                const quoted = item.productId && supplierId ? quotedCost(item.productId) : null
                const product = productById.get(item.productId)
                const per = packUnits(item.per)
                const inPack = item.pack !== "unit" && per > 1
                const q = parseDecimal(item.quantity)
                const c = parseDecimal(item.unitCost)
                const converted = inPack && q > 0 && c >= 0 ? toProductUnit(q, c, per) : null
                return (
                  <div key={item.key} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_150px_90px_120px_auto] sm:items-end">
                    <Field label="Produto">
                      <EntityPicker
                        items={productItems(products)}
                        value={item.productId}
                        onChange={(id) => {
                          const cost = id ? (supplierId ? quotedCost(id) : null) ?? productById.get(id)?.cost_price ?? null : null
                          updateItem(item.key, { productId: id, unitCost: item.unitCost || (cost != null ? String(cost).replace(".", ",") : ""), ...UNIT_PACK })
                        }}
                      />
                    </Field>
                    <Field label="Comprado em">
                      <PackField product={product} item={item} onChange={(patch) => updateItem(item.key, patch)} />
                    </Field>
                    <Field label="Quantidade">
                      <Input inputMode="decimal" value={item.quantity} onChange={(e) => updateItem(item.key, { quantity: e.target.value })} />
                    </Field>
                    <Field label={inPack ? "Custo da embalagem" : quoted != null ? `Custo (cotado ${formatBRL(quoted)})` : "Custo unitário"}>
                      <Input inputMode="decimal" value={item.unitCost} onChange={(e) => updateItem(item.key, { unitCost: e.target.value })} />
                    </Field>
                    <Button type="button" size="icon" variant="outline" aria-label="Remover item" onClick={() => setItems((c) => c.filter((i) => i.key !== item.key))}>
                      <Trash2 className="size-4" />
                    </Button>
                    {converted ? (
                      <p className="text-xs text-muted-foreground sm:col-span-5">
                        Entra no estoque: {formatQty(converted.quantity)} {product?.unit ?? "un"} a R$ {converted.unitCost.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} cada
                      </p>
                    ) : null}
                  </div>
                )
              })}
              <Button type="button" variant="outline" size="sm" onClick={() => setItems((c) => [...c, { key: Date.now(), productId: "", quantity: "", unitCost: "", ...UNIT_PACK }])}>
                <Plus className="size-3.5" />
                Adicionar item
              </Button>
            </div>

            <Field label="Observações">
              <textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            {requestIds.length ? <p className="text-xs text-muted-foreground">{requestIds.length} solicitação(ões) serão marcadas como pedidas.</p> : null}
            <div className="text-right text-sm">
              Total: <strong>{formatBRL(draftTotal)}</strong>
            </div>
            <FormError message={createError} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={createOrder.isPending}>Criar pedido</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(receiving)} onOpenChange={(open) => !open && setReceiving(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Receber pedido {receiving?.number}</DialogTitle>
          </DialogHeader>
          {receiving ? (
            <form className="space-y-4" onSubmit={(e) => void submitReceive(e)}>
              <DataTable head={["Produto", "Pedido / recebido", "Chegou agora", "Lote", "Validade"]}>
                {(receiving.purchase_order_items ?? []).map((item) => {
                  const done = item.received_quantity >= item.quantity
                  const value = recv[item.id] ?? { quantity: "", lot: "", expires: "" }
                  const setValue = (patch: Partial<typeof value>) => setRecv((r) => ({ ...r, [item.id]: { ...value, ...patch } }))
                  return (
                    <tr key={item.id} className={rowClass}>
                      <td className={cn(cellClass, "font-medium")}>
                        {item.product_name}
                        <div className="text-xs text-muted-foreground">{formatBRL(item.unit_cost)} /un</div>
                      </td>
                      <td className={cellClass}>{formatQty(item.quantity)} / {formatQty(item.received_quantity)}</td>
                      <td className={cellClass}>
                        <Input className="w-24" inputMode="decimal" disabled={done} value={value.quantity} onChange={(e) => setValue({ quantity: e.target.value })} />
                      </td>
                      <td className={cellClass}>
                        <Input className="w-28" disabled={done} value={value.lot} onChange={(e) => setValue({ lot: e.target.value })} />
                      </td>
                      <td className={cellClass}>
                        <Input type="date" className="w-36" disabled={done} value={value.expires} onChange={(e) => setValue({ expires: e.target.value })} />
                      </td>
                    </tr>
                  )
                })}
              </DataTable>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Depósito">
                  <Select
                    value={recvWarehouse}
                    onValueChange={setRecvWarehouse}
                    options={[{ value: "", label: "Padrão" }, ...(warehouses.data ?? []).filter((w) => w.active).map((w) => ({ value: w.id, label: w.name }))]}
                  />
                </Field>
                <Field label="1º vencimento">
                  <Input type="date" value={recvDue} onChange={(e) => setRecvDue(e.target.value)} />
                </Field>
                <Field label="Parcelas (a cada 30 dias)">
                  <Input type="number" min={1} max={24} value={recvInstallments} onChange={(e) => setRecvInstallments(e.target.value)} />
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">
                Valor deste recebimento: <strong>{formatBRL(recvValue)}</strong>. Ele entra no estoque, atualiza o custo dos produtos e gera as parcelas no contas a pagar.
              </p>
              <FormError message={recvError} />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setReceiving(null)}>Cancelar</Button>
                <Button type="submit" disabled={receive.isPending}>Confirmar recebimento</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ================================================================ solicitações

function RequestsTab({ products }: { products: Product[] }) {
  const requests = usePurchaseRequests()
  const create = useCreatePurchaseRequest()
  const setStatus = useSetPurchaseRequestStatus()
  const [form, setForm] = useState({ productId: "", name: "", quantity: "", notes: "" })
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState("open")

  const productById = new Map(products.map((p) => [p.id, p]))
  const list = (requests.data ?? []).filter((r) => filter === "all" || r.status === filter)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const quantity = parseDecimal(form.quantity)
    const name = form.productId ? productById.get(form.productId)?.name ?? "" : form.name.trim()
    if (!name) return setError("Escolha o produto ou descreva o item.")
    if (!(quantity > 0)) return setError("Informe a quantidade.")
    try {
      await create.mutateAsync({ product_id: form.productId || null, product_name: name, quantity, notes: form.notes.trim() || null })
      setForm({ productId: "", name: "", quantity: "", notes: "" })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível registrar.")
    }
  }

  return (
    <div className="space-y-6">
      <SectionCard title="Nova solicitação">
        <form className="grid gap-3 md:grid-cols-[1fr_1fr_120px_1fr_auto] md:items-end" onSubmit={(e) => void submit(e)}>
          <Field label="Produto cadastrado">
            <EntityPicker items={productItems(products)} value={form.productId} onChange={(id) => setForm((f) => ({ ...f, productId: id }))} />
          </Field>
          <Field label="Ou descreva o item">
            <Input disabled={Boolean(form.productId)} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label="Quantidade *">
            <Input inputMode="decimal" value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} />
          </Field>
          <Field label="Observação">
            <Input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          </Field>
          <Button type="submit" disabled={create.isPending}>
            <Plus className="size-4" />
            Solicitar
          </Button>
        </form>
        <div className="pt-3">
          <FormError message={error} />
        </div>
      </SectionCard>

      <SectionCard
        title="Solicitações de compra"
        footer="Solicitações com produto cadastrado podem virar pedido pelo botão “Pedir solicitações” na aba Pedidos."
        actions={
          <Select
            aria-label="Situação"
            className="w-40"
            value={filter}
            onValueChange={setFilter}
            options={[...Object.entries(requestStatusLabel).map(([value, label]) => ({ value, label })), { value: "all", label: "Todas" }]}
          />
        }
      >
        {requests.isLoading ? (
          <StateBlock type="loading" title="Carregando solicitações" />
        ) : requests.isError ? (
          <StateBlock type="error" title="Erro ao carregar" description={requests.error.message} />
        ) : list.length === 0 ? (
          <StateBlock title="Nenhuma solicitação" description="A equipe registra aqui o que está faltando." />
        ) : (
          <DataTable head={["Data", "Item", "Quantidade", "Observação", "Situação", ""]}>
            {list.map((r) => (
              <tr key={r.id} className={rowClass}>
                <td className={cellClass}>{formatDateBR(r.created_at)}</td>
                <td className={cn(cellClass, "font-medium")}>
                  {r.product_name}
                  {!r.product_id ? <div className="text-xs text-muted-foreground">Sem cadastro</div> : null}
                </td>
                <td className={cellClass}>{formatQty(r.quantity, r.product_id ? productById.get(r.product_id)?.unit : null)}</td>
                <td className={cn(cellClass, "text-xs text-muted-foreground")}>{r.notes ?? "-"}</td>
                <td className={cellClass}>
                  <Badge variant={r.status === "open" ? "default" : "secondary"}>{requestStatusLabel[r.status]}</Badge>
                </td>
                <td className={cellClass}>
                  {r.status === "open" ? (
                    <div className="flex justify-end gap-1">
                      <Button type="button" size="sm" variant="outline" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: r.id, status: "ordered" })}>
                        Marcar pedida
                      </Button>
                      <Button type="button" size="icon-sm" variant="outline" aria-label="Cancelar solicitação" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: r.id, status: "cancelled" })}>
                        <Ban className="size-3.5" />
                      </Button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </SectionCard>
    </div>
  )
}

// ================================================================ cotações

function QuotesTab({ products, suppliers }: { products: Product[]; suppliers: Supplier[] }) {
  const quotes = useSupplierQuotes()
  const create = useCreateSupplierQuote()
  const remove = useDeleteSupplierQuote()
  const [form, setForm] = useState({ productId: "", supplierId: "", unitCost: "", minQty: "1", validUntil: addDaysKey(30), notes: "" })
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")

  const list = useMemo(() => quotes.data ?? [], [quotes.data])
  const best = useMemo(() => {
    const map = new Map<string, number>()
    for (const q of list) {
      if ((daysUntil(q.valid_until) ?? 0) < 0) continue
      const current = map.get(q.product_id)
      if (current == null || q.unit_cost < current) map.set(q.product_id, q.unit_cost)
    }
    return map
  }, [list])

  const filtered = list.filter((q) => {
    const s = search.trim().toLowerCase()
    return !s || [q.products?.name, q.suppliers?.name].filter(Boolean).join(" ").toLowerCase().includes(s)
  })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const unitCost = parseDecimal(form.unitCost)
    const minQty = parseDecimal(form.minQty || "1")
    if (!form.productId || !form.supplierId) return setError("Escolha o produto e o fornecedor.")
    if (!(unitCost > 0)) return setError("Informe o custo unitário.")
    try {
      await create.mutateAsync({
        product_id: form.productId,
        supplier_id: form.supplierId,
        unit_cost: unitCost,
        min_quantity: minQty > 0 ? minQty : 1,
        valid_until: form.validUntil || null,
        notes: form.notes.trim() || null,
      })
      setForm((f) => ({ ...f, productId: "", unitCost: "", notes: "" }))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível registrar.")
    }
  }

  return (
    <div className="space-y-6">
      <SectionCard title="Registrar cotação">
        <form className="grid gap-3 md:grid-cols-[1fr_180px_120px_100px_150px_auto] md:items-end" onSubmit={(e) => void submit(e)}>
          <Field label="Produto *">
            <EntityPicker items={productItems(products)} value={form.productId} onChange={(id) => setForm((f) => ({ ...f, productId: id }))} />
          </Field>
          <Field label="Fornecedor *">
            <SupplierPicker suppliers={suppliers} value={form.supplierId} onChange={(v) => setForm((f) => ({ ...f, supplierId: v }))} />
          </Field>
          <Field label="Custo (R$) *">
            <Input inputMode="decimal" value={form.unitCost} onChange={(e) => setForm((f) => ({ ...f, unitCost: e.target.value }))} />
          </Field>
          <Field label="Qtd. mín.">
            <Input inputMode="decimal" value={form.minQty} onChange={(e) => setForm((f) => ({ ...f, minQty: e.target.value }))} />
          </Field>
          <Field label="Válida até">
            <Input type="date" value={form.validUntil} onChange={(e) => setForm((f) => ({ ...f, validUntil: e.target.value }))} />
          </Field>
          <Button type="submit" disabled={create.isPending}>
            <Plus className="size-4" />
            Registrar
          </Button>
        </form>
        <div className="pt-3">
          <FormError message={error} />
        </div>
      </SectionCard>

      <SectionCard
        title="Cotações"
        footer="A menor cotação válida de cada produto aparece marcada e é sugerida no pedido de compra."
        actions={
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="w-full pl-9 sm:w-60" placeholder="Produto ou fornecedor" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        }
      >
        {quotes.isLoading ? (
          <StateBlock type="loading" title="Carregando cotações" />
        ) : quotes.isError ? (
          <StateBlock type="error" title="Erro ao carregar" description={quotes.error.message} />
        ) : filtered.length === 0 ? (
          <StateBlock title="Nenhuma cotação" description="Registre os preços que os fornecedores passaram para comparar." />
        ) : (
          <DataTable head={["Produto", "Fornecedor", "Custo", "Qtd. mín.", "Validade", ""]}>
            {filtered.map((q) => {
              const expired = (daysUntil(q.valid_until) ?? 0) < 0
              const isBest = !expired && best.get(q.product_id) === q.unit_cost
              return (
                <tr key={q.id} className={cn(rowClass, expired && "opacity-60")}>
                  <td className={cn(cellClass, "font-medium")}>{q.products?.name ?? "-"}</td>
                  <td className={cellClass}>{q.suppliers?.name ?? "-"}</td>
                  <td className={cellClass}>
                    <span className="font-medium">{formatBRL(q.unit_cost)}</span> {isBest ? <Badge variant="outline">Melhor</Badge> : null}
                  </td>
                  <td className={cellClass}>{formatQty(q.min_quantity)}</td>
                  <td className={cellClass}>
                    {formatDateBR(q.valid_until)} {expired ? <Badge variant="secondary">Vencida</Badge> : null}
                  </td>
                  <td className={cellClass}>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="destructive"
                        aria-label="Excluir cotação"
                        disabled={remove.isPending}
                        onClick={() => {
                          if (window.confirm("Excluir esta cotação?")) remove.mutate(q.id)
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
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

// ================================================================ fornecedores

const emptySupplier = { name: "", document: "", contact_name: "", phone: "", email: "", notes: "", active: true }

function SuppliersTab({ suppliers, loading }: { suppliers: Supplier[]; loading: boolean }) {
  const save = useSaveSupplier()
  const remove = useDeleteSupplier()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [form, setForm] = useState(emptySupplier)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")

  const filtered = suppliers.filter((s) => {
    const q = search.trim().toLowerCase()
    return !q || [s.name, s.document, s.contact_name, s.phone, s.email].filter(Boolean).join(" ").toLowerCase().includes(q)
  })

  function openForm(s: Supplier | null) {
    setEditing(s)
    setForm(
      s
        ? { name: s.name, document: s.document ?? "", contact_name: s.contact_name ?? "", phone: s.phone ?? "", email: s.email ?? "", notes: s.notes ?? "", active: s.active }
        : emptySupplier
    )
    setError(null)
    setOpen(true)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form.name.trim()) return setError("Informe o nome.")
    try {
      await save.mutateAsync({
        id: editing?.id,
        name: form.name.trim(),
        document: form.document.trim() || null,
        contact_name: form.contact_name.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        notes: form.notes.trim() || null,
        active: form.active,
      })
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.")
    }
  }

  async function handleDelete(s: Supplier) {
    if (!window.confirm(`Excluir o fornecedor ${s.name}?`)) return
    try {
      await remove.mutateAsync(s.id)
    } catch {
      window.alert("Este fornecedor tem pedidos ou cotações. Marque-o como inativo em vez de excluir.")
    }
  }

  return (
    <SectionCard
      title="Fornecedores"
      footer={`Exibindo ${filtered.length} de ${suppliers.length} fornecedor(es).`}
      actions={
        <>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="w-full pl-9 sm:w-60" placeholder="Nome, CNPJ, contato" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Button type="button" onClick={() => openForm(null)}>
            <Plus className="size-4" />
            Novo fornecedor
          </Button>
        </>
      }
    >
      {loading ? (
        <StateBlock type="loading" title="Carregando fornecedores" />
      ) : filtered.length === 0 ? (
        <StateBlock title="Nenhum fornecedor" description={suppliers.length ? "Ajuste a busca." : "Cadastre fornecedores para fazer cotações e pedidos."} />
      ) : (
        <DataTable head={["Fornecedor", "Contato", "Situação", ""]}>
          {filtered.map((s) => (
            <tr key={s.id} className={rowClass}>
              <td className={cellClass}>
                <div className="font-medium">{s.name}</div>
                <div className="text-xs text-muted-foreground">{s.document ?? "Sem documento"}</div>
              </td>
              <td className={cn(cellClass, "text-xs")}>
                <div>{s.contact_name ?? "-"}</div>
                <div className="text-muted-foreground">{[s.phone, s.email].filter(Boolean).join(" · ")}</div>
              </td>
              <td className={cellClass}>
                <Badge variant={s.active ? "outline" : "secondary"}>{s.active ? "Ativo" : "Inativo"}</Badge>
              </td>
              <td className={cellClass}>
                <div className="flex justify-end gap-1">
                  <Button type="button" size="icon-sm" variant="outline" aria-label={`Editar ${s.name}`} onClick={() => openForm(s)}>
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button type="button" size="icon-sm" variant="destructive" aria-label={`Excluir ${s.name}`} disabled={remove.isPending} onClick={() => void handleDelete(s)}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </DataTable>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar fornecedor" : "Novo fornecedor"}</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => void submit(e)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome *">
                <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </Field>
              <Field label="CNPJ / CPF">
                <Input value={form.document} onChange={(e) => setForm((f) => ({ ...f, document: e.target.value }))} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Contato">
                <Input value={form.contact_name} onChange={(e) => setForm((f) => ({ ...f, contact_name: e.target.value }))} />
              </Field>
              <Field label="Telefone">
                <Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
              </Field>
              <Field label="E-mail">
                <Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
              </Field>
            </div>
            <Field label="Observações">
              <textarea className={textareaClass} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </Field>
            <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
              Ativo
            </label>
            <FormError message={error} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={save.isPending}>Salvar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </SectionCard>
  )
}

// ================================================================ página

export function PurchasesPage() {
  const products = useProducts(null)
  const suppliers = useSuppliers()
  const requests = usePurchaseRequests()
  const [tab, setTab] = useState<Tab>("orders")
  const refresh = useRefresh(["purchase-orders", "purchase-requests", "supplier-quotes", "suppliers", "pos-products"])

  const productList = (products.data ?? []).filter((p) => p.active !== false)
  const supplierList = suppliers.data ?? []
  const openRequests = (requests.data ?? []).filter((r) => r.status === "open").length

  return (
    <>
      <PageHeader
        large
        title="Compras"
        description="Pedidos de compra com recebimento no estoque, solicitações, cotações e fornecedores."
        action={
          <Button variant="outline" size="icon" type="button" aria-label="Atualizar" onClick={refresh}>
            <RefreshCw className="size-4" />
          </Button>
        }
      />
      <div className="space-y-6 p-6">
        <ViewTabs
          tabs={[
            { key: "orders", label: "Pedidos", icon: ShoppingBag },
            { key: "requests", label: "Solicitações", icon: ClipboardList, badge: openRequests },
            { key: "quotes", label: "Cotações", icon: Tags },
            { key: "suppliers", label: "Fornecedores", icon: Truck },
          ]}
          value={tab}
          onChange={setTab}
        />
        {products.isLoading ? (
          <StateBlock type="loading" title="Carregando produtos" />
        ) : products.isError ? (
          <StateBlock type="error" title="Erro ao carregar produtos" description={products.error.message} />
        ) : suppliers.isError ? (
          <StateBlock type="error" title="Erro ao carregar fornecedores" description={suppliers.error.message} />
        ) : tab === "orders" ? (
          <OrdersTab products={productList} suppliers={supplierList} />
        ) : tab === "requests" ? (
          <RequestsTab products={productList} />
        ) : tab === "quotes" ? (
          <QuotesTab products={productList} suppliers={supplierList} />
        ) : (
          <SuppliersTab suppliers={supplierList} loading={suppliers.isLoading} />
        )}
      </div>
    </>
  )
}
