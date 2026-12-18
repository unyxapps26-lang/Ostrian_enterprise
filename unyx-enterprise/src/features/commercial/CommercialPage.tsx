import { useMemo, useState } from "react"
import type { FormEvent } from "react"
import {
  Ban,
  BadgePercent,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Tags,
  Target,
  Trash2,
  Undo2,
  XCircle,
} from "lucide-react"

import { useAuth } from "@/app/providers/auth-context"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import {
  useCommissionRules,
  useConvertQuoteToOrder,
  useDeleteCommissionRule,
  useDeleteProductPrice,
  useDeleteQuote,
  useDeleteSellerGoal,
  useMonthSales,
  usePriceTables,
  useProductPrices,
  useQuotes,
  useRegisterSaleReturn,
  useSaleReturns,
  useSaveCommissionRule,
  useSavePriceTable,
  useSaveQuote,
  useSellerGoals,
  useSetQuoteStatus,
  useUpsertProductPrice,
  useUpsertSellerGoal,
} from "@/hooks/useErp"
import { useCustomers, useProducts, useSaleItems, useSales, useUserProfiles } from "@/hooks/useUnyxData"
import { formatDateBR, formatDateTimeBR } from "@/lib/format"
import { canAccessUser } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import type { PriceTable, ProductPrice, Quote, QuoteStatus, SaleReturn } from "@/services/erpApi"
import type { Product } from "@/types/domain"

import { addDaysKey, daysUntil, formatBRL, formatQty, parseDecimal, todayKey, useRefresh } from "../erp/helpers"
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
import { priceFor } from "./pricing"
import { SalesOrdersTab } from "./SalesOrdersTab"

type Tab = "quotes" | "orders" | "prices" | "returns" | "goals"

const quoteStatusLabel: Record<QuoteStatus, string> = {
  draft: "Rascunho",
  sent: "Enviado",
  approved: "Aprovado",
  rejected: "Recusado",
  expired: "Vencido",
}

const tableKindLabel: Record<PriceTable["kind"], string> = { retail: "Varejo", wholesale: "Atacado", custom: "Personalizada" }

const refundLabel: Record<SaleReturn["refund_method"], string> = {
  none: "Sem reembolso",
  cash: "Dinheiro",
  pix: "PIX",
  card: "Estorno no cartão",
  store_credit: "Crédito na loja",
}

function productItems(products: Product[]) {
  return products.map((p) => ({ id: p.id, label: p.name, hint: p.sku || p.barcode }))
}

/** Situação exibida: orçamento aberto com validade passada aparece como vencido. */
function effectiveStatus(q: Quote): QuoteStatus {
  if ((q.status === "draft" || q.status === "sent") && (daysUntil(q.valid_until) ?? 0) < 0) return "expired"
  return q.status
}

// ================================================================ orçamentos

type QuoteDraftItem = { key: number; productId: string; name: string; quantity: string; unitPrice: string }

function QuotesTab({ products }: { products: Product[] }) {
  const quotes = useQuotes()
  const customers = useCustomers(null)
  const tables = usePriceTables()
  const allPrices = useProductPrices(null)
  const save = useSaveQuote()
  const setStatus = useSetQuoteStatus()
  const remove = useDeleteQuote()
  const convert = useConvertQuoteToOrder()
  const [converting, setConverting] = useState<Quote | null>(null)
  const [orderPayment, setOrderPayment] = useState<"cash" | "credit">("cash")

  const [filter, setFilter] = useState("open")
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Quote | null>(null)
  const [customerId, setCustomerId] = useState("")
  const [customerName, setCustomerName] = useState("")
  const [tableId, setTableId] = useState("")
  const [validUntil, setValidUntil] = useState(addDaysKey(7))
  const [discount, setDiscount] = useState("")
  const [notes, setNotes] = useState("")
  const [items, setItems] = useState<QuoteDraftItem[]>([])
  const [error, setError] = useState<string | null>(null)

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const list = useMemo(() => quotes.data ?? [], [quotes.data])
  const filtered = list.filter((q) => {
    const s = search.trim().toLowerCase()
    const status = effectiveStatus(q)
    const matchStatus = filter === "all" || (filter === "open" ? status === "draft" || status === "sent" : status === filter)
    const text = [String(q.number), q.customers?.name, q.customer_name].filter(Boolean).join(" ").toLowerCase()
    return matchStatus && (!s || text.includes(s))
  })

  const thisMonth = todayKey().slice(0, 7)
  const openQuotes = list.filter((q) => ["draft", "sent"].includes(effectiveStatus(q)))
  const approvedMonth = list.filter((q) => q.status === "approved" && q.created_at.startsWith(thisMonth))
  const decidedMonth = list.filter((q) => ["approved", "rejected"].includes(q.status) && q.created_at.startsWith(thisMonth))
  const conversion = decidedMonth.length ? Math.round((approvedMonth.length / decidedMonth.length) * 100) : null

  function unitPriceFor(productId: string, quantity: number, table: string) {
    const product = productById.get(productId)
    if (!product) return null
    return priceFor(product.price, allPrices.data ?? [], productId, table || null, quantity)
  }

  function openForm(q: Quote | null) {
    setEditing(q)
    setError(null)
    if (q) {
      setCustomerId(q.customer_id ?? "")
      setCustomerName(q.customer_id ? "" : q.customer_name ?? "")
      setTableId(q.price_table_id ?? "")
      setValidUntil(q.valid_until ?? "")
      setDiscount(q.discount_amount ? String(q.discount_amount).replace(".", ",") : "")
      setNotes(q.notes ?? "")
      setItems(
        (q.quote_items ?? []).map((i, index) => ({
          key: index,
          productId: i.product_id ?? "",
          name: i.product_id ? "" : i.product_name,
          quantity: String(i.quantity).replace(".", ","),
          unitPrice: String(i.unit_price).replace(".", ","),
        }))
      )
    } else {
      setCustomerId("")
      setCustomerName("")
      setTableId("")
      setValidUntil(addDaysKey(7))
      setDiscount("")
      setNotes("")
      setItems([{ key: 0, productId: "", name: "", quantity: "1", unitPrice: "" }])
    }
    setOpen(true)
  }

  function updateItem(key: number, patch: Partial<QuoteDraftItem>) {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)))
  }

  function applyTable(nextTable: string) {
    setTableId(nextTable)
    setItems((current) =>
      current.map((item) => {
        if (!item.productId) return item
        const price = unitPriceFor(item.productId, parseDecimal(item.quantity) || 1, nextTable)
        return price != null ? { ...item, unitPrice: price.toFixed(2).replace(".", ",") } : item
      })
    )
  }

  function chooseCustomer(id: string) {
    setCustomerId(id)
    const customer = (customers.data ?? []).find((c) => c.id === id) as { price_table_id?: string | null } | undefined
    if (customer?.price_table_id) applyTable(customer.price_table_id)
  }

  const subtotal = items.reduce((s, i) => {
    const q = parseDecimal(i.quantity)
    const p = parseDecimal(i.unitPrice)
    return s + (q > 0 && p >= 0 ? Math.round(q * p * 100) / 100 : 0)
  }, 0)
  const discountValue = parseDecimal(discount) || 0

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const parsed = items
      .filter((i) => i.productId || i.name.trim())
      .map((i) => ({
        product_id: i.productId || null,
        product_name: i.productId ? productById.get(i.productId)?.name ?? "Produto" : i.name.trim(),
        quantity: parseDecimal(i.quantity),
        unit_price: parseDecimal(i.unitPrice),
      }))
    if (!customerId && !customerName.trim()) return setError("Escolha um cliente ou informe o nome.")
    if (!parsed.length) return setError("Adicione ao menos um item.")
    if (parsed.some((i) => !(i.quantity > 0) || Number.isNaN(i.unit_price) || i.unit_price < 0)) return setError("Confira quantidade e preço dos itens.")
    if (discountValue < 0 || discountValue > subtotal) return setError("O desconto não pode passar do subtotal.")
    const customer = (customers.data ?? []).find((c) => c.id === customerId)
    try {
      await save.mutateAsync({
        id: editing?.id,
        branch_id: editing?.branch_id ?? null,
        customer_id: customerId || null,
        customer_name: customer?.name ?? (customerName.trim() || null),
        price_table_id: tableId || null,
        valid_until: validUntil || null,
        discount_amount: discountValue,
        notes: notes.trim() || null,
        items: parsed,
      })
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.")
    }
  }

  function printQuote(q: Quote) {
    const rows = (q.quote_items ?? [])
      .map((i) => `<tr><td>${escapeHtml(i.product_name)}</td><td style="text-align:right">${formatQty(i.quantity)}</td><td style="text-align:right">${formatBRL(i.unit_price)}</td><td style="text-align:right">${formatBRL(i.total_amount)}</td></tr>`)
      .join("")
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Orçamento ${q.number}</title>
<style>body{font-family:system-ui,sans-serif;margin:32px;color:#111}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border-bottom:1px solid #ddd;padding:6px;text-align:left}h1{font-size:20px}.t{text-align:right;margin-top:12px}</style></head>
<body><h1>Orçamento nº ${q.number}</h1><div>Cliente: <strong>${escapeHtml(q.customers?.name ?? q.customer_name ?? "-")}</strong></div>
<div>Emitido em ${formatDateBR(q.created_at)} · válido até ${formatDateBR(q.valid_until)}</div>
<table><thead><tr><th>Item</th><th style="text-align:right">Qtd.</th><th style="text-align:right">Unitário</th><th style="text-align:right">Total</th></tr></thead><tbody>${rows}</tbody></table>
<div class="t">Subtotal: ${formatBRL(q.subtotal)}</div>${q.discount_amount ? `<div class="t">Desconto: − ${formatBRL(q.discount_amount)}</div>` : ""}
<div class="t"><strong>Total: ${formatBRL(q.total_amount)}</strong></div>${q.notes ? `<p>${escapeHtml(q.notes)}</p>` : ""}
<script>window.onload=()=>window.print()</script></body></html>`
    const win = window.open("", "_blank")
    if (!win) return window.alert("Libere as janelas pop-up para imprimir.")
    win.document.write(html)
    win.document.close()
  }

  return (
    <div className="space-y-6">
      <MetricGrid
        metrics={[
          { title: "Em aberto", value: openQuotes.length, detail: "Rascunhos e enviados dentro da validade", icon: <FileSpreadsheet /> },
          { title: "Valor em aberto", value: formatBRL(openQuotes.reduce((s, q) => s + q.total_amount, 0)), detail: "Total dos orçamentos em aberto", icon: <Tags /> },
          { title: "Aprovados no mês", value: formatBRL(approvedMonth.reduce((s, q) => s + q.total_amount, 0)), detail: `${approvedMonth.length} orçamento(s)`, icon: <CheckCircle2 />, tone: "success" },
          { title: "Conversão no mês", value: conversion == null ? "-" : `${conversion}%`, detail: "Aprovados ÷ (aprovados + recusados)", icon: <Target /> },
        ]}
      />

      <Dialog open={Boolean(converting)} onOpenChange={(value) => !value && setConverting(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Virar pedido · orçamento nº {converting?.number}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              O pedido vai para separação e depois é faturado no PDV. Cliente: <strong>{converting?.customers?.name ?? converting?.customer_name ?? "-"}</strong> ·{" "}
              {formatBRL(converting?.total_amount ?? 0)}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {([
                ["cash", "Paga na hora", "Dinheiro, Pix ou cartão ao faturar."],
                ["credit", "A prazo", "Confere o limite e os vencidos do cliente; sem crédito, espera o gerente liberar."],
              ] as const).map(([value, label, help]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={orderPayment === value}
                  onClick={() => setOrderPayment(value)}
                  className={cn(
                    "rounded-lg border p-3 text-left transition",
                    orderPayment === value ? "border-[color:var(--primary)] bg-[color:var(--primary)]/10 ring-1 ring-[color:var(--primary)]" : "hover:border-[color:var(--primary)]/40"
                  )}
                >
                  <span className="block font-semibold">{label}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{help}</span>
                </button>
              ))}
            </div>
            {orderPayment === "credit" && !converting?.customer_id ? (
              <Notice>Pedido a prazo precisa de um cliente cadastrado. Edite o orçamento e escolha o cliente.</Notice>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConverting(null)}>
              Voltar
            </Button>
            <Button
              type="button"
              disabled={convert.isPending || (orderPayment === "credit" && !converting?.customer_id)}
              onClick={() => {
                if (!converting) return
                convert.mutate({ id: converting.id, payment: orderPayment }, { onSuccess: () => setConverting(null) })
              }}
            >
              {convert.isPending ? "Criando..." : "Criar pedido"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SectionCard
        title="Orçamentos"
        footer={`Exibindo ${filtered.length} de ${list.length} orçamento(s).`}
        actions={
          <>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="w-full pl-9 sm:w-52" placeholder="Número ou cliente" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select
              aria-label="Situação"
              className="w-40"
              value={filter}
              onValueChange={setFilter}
              options={[{ value: "open", label: "Em aberto" }, ...Object.entries(quoteStatusLabel).map(([value, label]) => ({ value, label })), { value: "all", label: "Todos" }]}
            />
            <Button type="button" onClick={() => openForm(null)}>
              <Plus className="size-4" />
              Novo orçamento
            </Button>
          </>
        }
      >
        {quotes.isLoading ? (
          <StateBlock type="loading" title="Carregando orçamentos" />
        ) : quotes.isError ? (
          <StateBlock type="error" title="Erro ao carregar" description={quotes.error.message} />
        ) : filtered.length === 0 ? (
          <StateBlock title="Nenhum orçamento" description={list.length ? "Ajuste os filtros." : "Monte orçamentos para clientes com a tabela de preço certa."} />
        ) : (
          <DataTable head={["Nº", "Cliente", "Itens", "Total", "Validade", "Situação", ""]}>
            {filtered.map((q) => {
              const status = effectiveStatus(q)
              const editable = q.status === "draft" || q.status === "sent"
              return (
                <tr key={q.id} className={rowClass}>
                  <td className={cn(cellClass, "font-semibold")}>{q.number}</td>
                  <td className={cellClass}>
                    <div className="font-medium">{q.customers?.name ?? q.customer_name ?? "-"}</div>
                    <div className="text-xs text-muted-foreground">{formatDateBR(q.created_at)}</div>
                  </td>
                  <td className={cn(cellClass, "text-xs text-muted-foreground")}>{q.quote_items?.length ?? 0} item(ns)</td>
                  <td className={cn(cellClass, "font-medium")}>{formatBRL(q.total_amount)}</td>
                  <td className={cellClass}>{formatDateBR(q.valid_until)}</td>
                  <td className={cellClass}>
                    <Badge variant={status === "approved" ? "outline" : status === "rejected" || status === "expired" ? "secondary" : "default"}>{quoteStatusLabel[status]}</Badge>
                  </td>
                  <td className={cellClass}>
                    <div className="flex justify-end gap-1">
                      {q.order_status ? (
                        <Badge variant="outline" title="Acompanhe na aba Pedidos">
                          Pedido nº {q.number}
                        </Badge>
                      ) : status !== "rejected" && status !== "expired" ? (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setOrderPayment("cash")
                            setConverting(q)
                          }}
                        >
                          <PackagePlus className="size-3.5" />
                          Virar pedido
                        </Button>
                      ) : null}
                      <Button type="button" size="sm" variant="outline" onClick={() => printQuote(q)}>
                        Imprimir
                      </Button>
                      {q.status === "draft" ? (
                        <Button type="button" size="icon-sm" variant="outline" aria-label="Marcar como enviado" title="Marcar como enviado" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: q.id, status: "sent" })}>
                          <Send className="size-3.5" />
                        </Button>
                      ) : null}
                      {editable ? (
                        <>
                          <Button type="button" size="icon-sm" aria-label="Aprovar" title="Aprovado pelo cliente" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: q.id, status: "approved" })}>
                            <CheckCircle2 className="size-3.5" />
                          </Button>
                          <Button type="button" size="icon-sm" variant="outline" aria-label="Recusar" title="Recusado pelo cliente" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: q.id, status: "rejected" })}>
                            <XCircle className="size-3.5" />
                          </Button>
                          <Button type="button" size="icon-sm" variant="outline" aria-label={`Editar orçamento ${q.number}`} onClick={() => openForm(q)}>
                            <Pencil className="size-3.5" />
                          </Button>
                        </>
                      ) : null}
                      {q.status === "draft" ? (
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="destructive"
                          aria-label="Excluir orçamento"
                          disabled={remove.isPending}
                          onClick={() => {
                            if (window.confirm(`Excluir o orçamento ${q.number}?`)) remove.mutate(q.id)
                          }}
                        >
                          <Trash2 className="size-3.5" />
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing ? `Editar orçamento ${editing.number}` : "Novo orçamento"}</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => void submit(e)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Cliente cadastrado">
                <EntityPicker
                  items={(customers.data ?? []).map((c) => ({ id: c.id, label: c.name, hint: c.customer_code }))}
                  value={customerId}
                  onChange={chooseCustomer}
                />
              </Field>
              <Field label="Ou nome do cliente">
                <Input disabled={Boolean(customerId)} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tabela de preço">
                <Select
                  value={tableId}
                  onValueChange={applyTable}
                  options={[{ value: "", label: "Preço do cadastro" }, ...(tables.data ?? []).filter((t) => t.active).map((t) => ({ value: t.id, label: t.name }))]}
                />
              </Field>
              <Field label="Válido até">
                <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
              </Field>
            </div>

            <div className="space-y-2">
              <div className="text-sm font-medium">Itens</div>
              {items.map((item) => (
                <div key={item.key} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_100px_120px_110px_auto] sm:items-end">
                  <Field label="Produto">
                    <EntityPicker
                      items={productItems(products)}
                      value={item.productId}
                      onChange={(id) => {
                        const price = id ? unitPriceFor(id, parseDecimal(item.quantity) || 1, tableId) : null
                        updateItem(item.key, { productId: id, unitPrice: price != null ? price.toFixed(2).replace(".", ",") : item.unitPrice })
                      }}
                    />
                  </Field>
                  <Field label="Qtd.">
                    <Input
                      inputMode="decimal"
                      value={item.quantity}
                      onChange={(e) => {
                        const quantity = e.target.value
                        const price = item.productId ? unitPriceFor(item.productId, parseDecimal(quantity) || 1, tableId) : null
                        updateItem(item.key, { quantity, ...(price != null ? { unitPrice: price.toFixed(2).replace(".", ",") } : {}) })
                      }}
                    />
                  </Field>
                  <Field label="Preço (R$)">
                    <Input inputMode="decimal" value={item.unitPrice} onChange={(e) => updateItem(item.key, { unitPrice: e.target.value })} />
                  </Field>
                  <div className="pb-2 text-right text-sm font-medium">
                    {formatBRL((parseDecimal(item.quantity) || 0) * (parseDecimal(item.unitPrice) || 0))}
                  </div>
                  <Button type="button" size="icon" variant="outline" aria-label="Remover item" onClick={() => setItems((c) => c.filter((i) => i.key !== item.key))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" size="sm" variant="outline" onClick={() => setItems((c) => [...c, { key: Date.now(), productId: "", name: "", quantity: "1", unitPrice: "" }])}>
                <Plus className="size-3.5" />
                Adicionar item
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
              <Field label="Observações">
                <textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
              <div className="space-y-2">
                <Field label="Desconto (R$)">
                  <Input inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} />
                </Field>
                <div className="text-right text-sm">
                  <div className="text-muted-foreground">Subtotal {formatBRL(subtotal)}</div>
                  <div className="text-base font-semibold">Total {formatBRL(Math.max(0, subtotal - discountValue))}</div>
                </div>
              </div>
            </div>
            <FormError message={error} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={save.isPending}>Salvar orçamento</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c)
}

// ================================================================ tabelas de preço

function PricesTab({ products, canEdit }: { products: Product[]; canEdit: boolean }) {
  const tables = usePriceTables()
  const saveTable = useSavePriceTable()
  const [tableId, setTableId] = useState("")
  const active = tableId || tables.data?.[0]?.id || ""
  const prices = useProductPrices(active || null)
  const upsert = useUpsertProductPrice()
  const remove = useDeleteProductPrice()

  const [tableOpen, setTableOpen] = useState(false)
  const [editingTable, setEditingTable] = useState<PriceTable | null>(null)
  const [tableForm, setTableForm] = useState({ name: "", kind: "custom" as PriceTable["kind"], active: true })
  const [form, setForm] = useState({ productId: "", minQty: "1", price: "" })
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")

  const list = (prices.data ?? []).filter((p) => {
    const s = search.trim().toLowerCase()
    return !s || (p.products?.name ?? "").toLowerCase().includes(s)
  })

  function openTable(t: PriceTable | null) {
    setEditingTable(t)
    setTableForm(t ? { name: t.name, kind: t.kind, active: t.active } : { name: "", kind: "custom", active: true })
    setTableOpen(true)
  }

  async function submitPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const price = parseDecimal(form.price)
    const minQty = parseDecimal(form.minQty || "1")
    if (!form.productId) return setError("Escolha o produto.")
    if (Number.isNaN(price) || price < 0) return setError("Informe o preço.")
    if (!(minQty > 0)) return setError("A quantidade mínima deve ser maior que zero.")
    try {
      await upsert.mutateAsync({ product_id: form.productId, price_table_id: active, min_quantity: minQty, price })
      setForm({ productId: "", minQty: "1", price: "" })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.")
    }
  }

  function margin(p: ProductPrice) {
    const product = products.find((x) => x.id === p.product_id)
    const cost = Number(product?.cost_price ?? 0)
    if (!cost || !p.price) return null
    return Math.round(((p.price - cost) / p.price) * 100)
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title="Tabelas de preço"
        footer="Use tabelas para atacado, revenda ou clientes especiais. A tabela padrão do cliente fica no cadastro dele."
        actions={
          canEdit ? (
            <Button type="button" onClick={() => openTable(null)}>
              <Plus className="size-4" />
              Nova tabela
            </Button>
          ) : null
        }
      >
        {tables.isLoading ? (
          <StateBlock type="loading" title="Carregando tabelas" />
        ) : (tables.data ?? []).length === 0 ? (
          <StateBlock title="Nenhuma tabela" description="Sem tabela, vale o preço do cadastro do produto." />
        ) : (
          <div className="flex flex-wrap gap-2">
            {(tables.data ?? []).map((t) => (
              <div key={t.id} className="flex items-center gap-1">
                <Button type="button" size="sm" variant={t.id === active ? "default" : "outline"} onClick={() => setTableId(t.id)}>
                  {t.name}
                  <span className="text-[10px] opacity-75">{tableKindLabel[t.kind]}</span>
                  {!t.active ? <span className="text-[10px] opacity-75">(inativa)</span> : null}
                </Button>
                {canEdit ? (
                  <Button type="button" size="icon-xs" variant="ghost" aria-label={`Editar ${t.name}`} onClick={() => openTable(t)}>
                    <Pencil className="size-3" />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {active ? (
        <SectionCard
          title="Preços da tabela"
          footer="Faixas por quantidade: o preço com a maior quantidade mínima atingida é usado."
          actions={
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="w-full pl-9 sm:w-56" placeholder="Buscar produto" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          }
        >
          {canEdit ? (
            <form className="mb-4 grid gap-3 md:grid-cols-[1fr_120px_140px_auto] md:items-end" onSubmit={(e) => void submitPrice(e)}>
              <Field label="Produto">
                <EntityPicker items={productItems(products)} value={form.productId} onChange={(id) => setForm((f) => ({ ...f, productId: id }))} />
              </Field>
              <Field label="A partir de (qtd.)">
                <Input inputMode="decimal" value={form.minQty} onChange={(e) => setForm((f) => ({ ...f, minQty: e.target.value }))} />
              </Field>
              <Field label="Preço (R$)">
                <Input inputMode="decimal" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
              </Field>
              <Button type="submit" disabled={upsert.isPending}>
                <Plus className="size-4" />
                Salvar preço
              </Button>
              <div className="md:col-span-4">
                <FormError message={error} />
              </div>
            </form>
          ) : null}
          {prices.isLoading ? (
            <StateBlock type="loading" title="Carregando preços" />
          ) : list.length === 0 ? (
            <StateBlock title="Nenhum preço nesta tabela" description="Produtos sem preço na tabela usam o preço do cadastro." />
          ) : (
            <DataTable head={["Produto", "A partir de", "Preço da tabela", "Preço do cadastro", "Margem", ""]}>
              {list.map((p) => {
                const m = margin(p)
                return (
                  <tr key={p.id} className={rowClass}>
                    <td className={cn(cellClass, "font-medium")}>{p.products?.name ?? "-"}</td>
                    <td className={cellClass}>{formatQty(p.min_quantity, p.products?.unit)}</td>
                    <td className={cn(cellClass, "font-semibold")}>{formatBRL(p.price)}</td>
                    <td className={cn(cellClass, "text-muted-foreground")}>{formatBRL(p.products?.price)}</td>
                    <td className={cn(cellClass, m != null && m < 10 ? "text-red-700 dark:text-red-300" : "")}>{m == null ? "-" : `${m}%`}</td>
                    <td className={cellClass}>
                      {canEdit ? (
                        <div className="flex justify-end">
                          <Button type="button" size="icon-sm" variant="destructive" aria-label="Remover preço" disabled={remove.isPending} onClick={() => remove.mutate(p.id)}>
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </DataTable>
          )}
        </SectionCard>
      ) : null}

      <Dialog open={tableOpen} onOpenChange={setTableOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingTable ? "Editar tabela" : "Nova tabela de preço"}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (!tableForm.name.trim()) return
              saveTable.mutate({ id: editingTable?.id, name: tableForm.name.trim(), kind: tableForm.kind, active: tableForm.active }, { onSuccess: () => setTableOpen(false) })
            }}
          >
            <Field label="Nome *">
              <Input value={tableForm.name} onChange={(e) => setTableForm((f) => ({ ...f, name: e.target.value }))} />
            </Field>
            <Field label="Tipo">
              <Select
                value={tableForm.kind}
                onValueChange={(v) => setTableForm((f) => ({ ...f, kind: v as PriceTable["kind"] }))}
                options={Object.entries(tableKindLabel).map(([value, label]) => ({ value, label }))}
              />
            </Field>
            <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <input type="checkbox" checked={tableForm.active} onChange={(e) => setTableForm((f) => ({ ...f, active: e.target.checked }))} />
              Ativa
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTableOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={saveTable.isPending || !tableForm.name.trim()}>Salvar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ================================================================ devoluções

function ReturnsTab() {
  const returns = useSaleReturns()
  const sales = useSales(null)
  const register = useRegisterSaleReturn()
  const [open, setOpen] = useState(false)
  const [saleId, setSaleId] = useState("")
  const saleItems = useSaleItems(saleId || null)
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [kind, setKind] = useState<SaleReturn["kind"]>("return")
  const [refund, setRefund] = useState<SaleReturn["refund_method"]>("cash")
  const [restock, setRestock] = useState(true)
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)

  const eligibleSales = (sales.data ?? []).filter((s) => s.status === "completed")
  const list = returns.data ?? []
  const thisMonth = todayKey().slice(0, 7)
  const monthReturns = list.filter((r) => r.created_at.startsWith(thisMonth))

  function openForm() {
    setSaleId("")
    setQuantities({})
    setKind("return")
    setRefund("cash")
    setRestock(true)
    setReason("")
    setError(null)
    setOpen(true)
  }

  const refundTotal = (saleItems.data ?? []).reduce((s, item) => {
    const q = parseDecimal(quantities[item.id] ?? "")
    return s + (q > 0 && item.quantity > 0 ? (item.total_amount / item.quantity) * q : 0)
  }, 0)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (!saleId) return setError("Escolha a venda.")
    const items = Object.entries(quantities)
      .map(([sale_item_id, value]) => ({ sale_item_id, quantity: parseDecimal(value) }))
      .filter((i) => i.quantity > 0)
    if (!items.length) return setError("Informe a quantidade devolvida de ao menos um item.")
    try {
      await register.mutateAsync({ saleId, items, reason: reason.trim() || null, refundMethod: kind === "exchange" ? "none" : refund, restock, kind })
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível registrar.")
    }
  }

  return (
    <div className="space-y-6">
      <MetricGrid
        metrics={[
          { title: "Devoluções no mês", value: monthReturns.filter((r) => r.kind === "return").length, detail: "Devoluções registradas neste mês", icon: <Undo2 /> },
          { title: "Trocas no mês", value: monthReturns.filter((r) => r.kind === "exchange").length, detail: "Trocas registradas neste mês", icon: <RefreshCw /> },
          { title: "Reembolsado no mês", value: formatBRL(monthReturns.reduce((s, r) => s + r.refund_amount, 0)), detail: "Valor devolvido ao cliente", icon: <Ban />, tone: "warning" },
        ]}
      />
      <SectionCard
        title="Devoluções e trocas"
        footer="A devolução volta o item ao estoque (se marcado) e, se tudo for devolvido, a venda passa a “estornada”."
        actions={
          <Button type="button" onClick={openForm}>
            <Plus className="size-4" />
            Nova devolução
          </Button>
        }
      >
        {returns.isLoading ? (
          <StateBlock type="loading" title="Carregando devoluções" />
        ) : returns.isError ? (
          <StateBlock type="error" title="Erro ao carregar" description={returns.error.message} />
        ) : list.length === 0 ? (
          <StateBlock title="Nenhuma devolução" description="Registre devoluções e trocas a partir das vendas concluídas." />
        ) : (
          <DataTable head={["Data", "Tipo", "Itens", "Reembolso", "Motivo"]}>
            {list.map((r) => (
              <tr key={r.id} className={rowClass}>
                <td className={cn(cellClass, "text-xs")}>{formatDateTimeBR(r.created_at)}</td>
                <td className={cellClass}>
                  <Badge variant={r.kind === "exchange" ? "secondary" : "default"}>{r.kind === "exchange" ? "Troca" : "Devolução"}</Badge>
                  {r.customers?.name ? <div className="text-xs text-muted-foreground">{r.customers.name}</div> : null}
                </td>
                <td className={cn(cellClass, "text-xs")}>
                  {(r.sale_return_items ?? []).map((i) => (
                    <div key={i.id}>
                      {formatQty(i.quantity)} × {i.product_name}
                    </div>
                  ))}
                </td>
                <td className={cellClass}>
                  <div className="font-medium">{formatBRL(r.refund_amount)}</div>
                  <div className="text-xs text-muted-foreground">{refundLabel[r.refund_method]}{r.restocked ? " · voltou ao estoque" : ""}</div>
                </td>
                <td className={cn(cellClass, "text-xs text-muted-foreground")}>{r.reason ?? "-"}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </SectionCard>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Nova devolução ou troca</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => void submit(e)}>
            <Field label="Venda *">
              <Select
                value={saleId}
                onValueChange={(v) => {
                  setSaleId(v)
                  setQuantities({})
                }}
                placeholder={eligibleSales.length ? "Escolha a venda" : "Nenhuma venda concluída recente"}
                options={eligibleSales.map((s) => ({
                  value: s.id,
                  label: `${formatDateTimeBR(s.sold_at)} · ${s.customers?.name ?? s.customer_name ?? "Consumidor"} · ${formatBRL(s.total_amount)}`,
                }))}
              />
            </Field>
            {saleId ? (
              saleItems.isLoading ? (
                <StateBlock type="loading" title="Carregando itens" />
              ) : (
                <DataTable head={["Item", "Vendido", "Devolver"]}>
                  {(saleItems.data ?? []).map((item) => (
                    <tr key={item.id} className={rowClass}>
                      <td className={cellClass}>
                        <div className="font-medium">{item.product_name}</div>
                        <div className="text-xs text-muted-foreground">{formatBRL(item.quantity ? item.total_amount / item.quantity : 0)} /un</div>
                      </td>
                      <td className={cellClass}>{formatQty(item.quantity)}</td>
                      <td className={cellClass}>
                        <Input className="w-24" inputMode="decimal" value={quantities[item.id] ?? ""} onChange={(e) => setQuantities((q) => ({ ...q, [item.id]: e.target.value }))} />
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tipo">
                <Select value={kind} onValueChange={(v) => setKind(v as SaleReturn["kind"])} options={[{ value: "return", label: "Devolução" }, { value: "exchange", label: "Troca" }]} />
              </Field>
              <Field label="Reembolso">
                <Select
                  value={kind === "exchange" ? "none" : refund}
                  onValueChange={(v) => setRefund(v as SaleReturn["refund_method"])}
                  options={Object.entries(refundLabel).map(([value, label]) => ({ value, label, disabled: kind === "exchange" && value !== "none" }))}
                />
              </Field>
            </div>
            <Field label="Motivo">
              <Input placeholder="Ex.: defeito, tamanho errado" value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
              Voltar os itens ao estoque (desmarque se o produto foi descartado)
            </label>
            {refundTotal > 0 ? (
              <Notice tone={kind === "exchange" || refund === "none" ? "success" : "warning"}>
                Valor dos itens: <strong>{formatBRL(refundTotal)}</strong>
                {kind === "exchange" || refund === "none" ? " (sem reembolso)" : ` a devolver em ${refundLabel[refund].toLowerCase()}`}.
              </Notice>
            ) : null}
            <FormError message={error} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={register.isPending}>Registrar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ================================================================ metas e comissões

function GoalsTab() {
  const [month, setMonth] = useState(`${todayKey().slice(0, 7)}-01`)
  const profiles = useUserProfiles()
  const goals = useSellerGoals(month)
  const sales = useMonthSales(month)
  const rules = useCommissionRules()
  const upsertGoal = useUpsertSellerGoal()
  const deleteGoal = useDeleteSellerGoal()
  const saveRule = useSaveCommissionRule()
  const deleteRule = useDeleteCommissionRule()
  const [goalInputs, setGoalInputs] = useState<Record<string, string>>({})
  const [defaultPercent, setDefaultPercent] = useState<string | null>(null)

  const months = useMemo(() => {
    const out: string[] = []
    const d = new Date(`${todayKey().slice(0, 7)}-01T12:00:00`)
    for (let i = 0; i < 12; i += 1) {
      out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`)
      d.setMonth(d.getMonth() - 1)
    }
    return out
  }, [])

  const soldBy = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of sales.data ?? []) {
      if (!s.user_profile_id) continue
      map.set(s.user_profile_id, (map.get(s.user_profile_id) ?? 0) + Number(s.total_amount))
    }
    return map
  }, [sales.data])

  const defaultRule = (rules.data ?? []).find((r) => r.profile_id == null)
  const ruleFor = (profileId: string) => (rules.data ?? []).find((r) => r.profile_id === profileId) ?? defaultRule ?? null
  const sellers = (profiles.data ?? []).filter((p) => p.active)
  const totalSold = Array.from(soldBy.values()).reduce((s, v) => s + v, 0)
  const totalGoal = (goals.data ?? []).reduce((s, g) => s + g.target_amount, 0)
  const totalCommission = sellers.reduce((s, p) => s + ((soldBy.get(p.id) ?? 0) * (ruleFor(p.id)?.percent ?? 0)) / 100, 0)

  function saveGoal(profileId: string) {
    const raw = goalInputs[profileId]
    if (raw == null) return
    const existing = (goals.data ?? []).find((g) => g.profile_id === profileId)
    if (!raw.trim()) {
      if (existing) deleteGoal.mutate(existing.id)
      return
    }
    const value = parseDecimal(raw)
    if (!(value > 0)) return window.alert("Meta inválida.")
    upsertGoal.mutate({ profile_id: profileId, month, target_amount: value })
  }

  function saveProfileRule(profileId: string | null, raw: string) {
    const existing = (rules.data ?? []).find((r) => r.profile_id === profileId)
    if (!raw.trim()) {
      if (existing) deleteRule.mutate(existing.id)
      return
    }
    const percent = parseDecimal(raw)
    if (Number.isNaN(percent) || percent < 0 || percent > 100) return window.alert("Use um percentual entre 0 e 100.")
    saveRule.mutate({ id: existing?.id, profile_id: profileId, percent })
  }

  return (
    <div className="space-y-6">
      <MetricGrid
        metrics={[
          { title: "Vendido no mês", value: formatBRL(totalSold), detail: "Vendas concluídas no PDV", icon: <Tags /> },
          { title: "Meta total", value: formatBRL(totalGoal), detail: "Soma das metas do mês", icon: <Target /> },
          { title: "Atingido", value: totalGoal ? `${Math.round((totalSold / totalGoal) * 100)}%` : "-", detail: "Vendido ÷ meta total", icon: <CheckCircle2 />, tone: totalGoal && totalSold >= totalGoal ? "success" : "" },
          { title: "Comissões", value: formatBRL(totalCommission), detail: "Estimativa pelo percentual de cada vendedor", icon: <BadgePercent /> },
        ]}
      />

      <SectionCard
        title="Metas e comissões por vendedor"
        footer="Vendas contam pelo usuário que finalizou no PDV. A comissão individual substitui a padrão. Deixe em branco e saia do campo para remover."
        actions={
          <>
            <Select
              aria-label="Mês"
              className="w-36"
              value={month}
              onValueChange={(v) => {
                setMonth(v)
                setGoalInputs({})
              }}
              options={months.map((m) => ({ value: m, label: `${m.slice(5, 7)}/${m.slice(0, 4)}` }))}
            />
            <div className="flex items-center gap-2 text-sm">
              <span className="whitespace-nowrap text-muted-foreground">Comissão padrão (%)</span>
              <Input
                className="w-20"
                inputMode="decimal"
                value={defaultPercent ?? (defaultRule ? String(defaultRule.percent).replace(".", ",") : "")}
                onChange={(e) => setDefaultPercent(e.target.value)}
                onBlur={() => {
                  if (defaultPercent != null) saveProfileRule(null, defaultPercent)
                  setDefaultPercent(null)
                }}
              />
            </div>
          </>
        }
      >
        {profiles.isLoading || goals.isLoading || sales.isLoading ? (
          <StateBlock type="loading" title="Carregando metas" />
        ) : sales.isError ? (
          <StateBlock type="error" title="Erro ao carregar vendas" description={sales.error.message} />
        ) : sellers.length === 0 ? (
          <StateBlock title="Nenhum usuário ativo" />
        ) : (
          <DataTable head={["Vendedor", "Vendido", "Meta (R$)", "Atingido", "Comissão (%)", "Comissão"]}>
            {sellers.map((p) => {
              const goal = (goals.data ?? []).find((g) => g.profile_id === p.id)
              const sold = soldBy.get(p.id) ?? 0
              const pct = goal ? Math.round((sold / goal.target_amount) * 100) : null
              const own = (rules.data ?? []).find((r) => r.profile_id === p.id)
              const rule = ruleFor(p.id)
              return (
                <tr key={p.id} className={rowClass}>
                  <td className={cellClass}>
                    <div className="font-medium">{p.name}</div>
                    <div className="text-xs text-muted-foreground">{p.job_title ?? p.role}</div>
                  </td>
                  <td className={cn(cellClass, "font-medium")}>{formatBRL(sold)}</td>
                  <td className={cellClass}>
                    <Input
                      className="w-28"
                      inputMode="decimal"
                      value={goalInputs[p.id] ?? (goal ? String(goal.target_amount).replace(".", ",") : "")}
                      onChange={(e) => setGoalInputs((g) => ({ ...g, [p.id]: e.target.value }))}
                      onBlur={() => saveGoal(p.id)}
                    />
                  </td>
                  <td className={cellClass}>
                    {pct == null ? (
                      <span className="text-muted-foreground">-</span>
                    ) : (
                      <div className="w-28">
                        <div className="text-xs font-medium">{pct}%</div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div className={cn("h-full rounded-full", pct >= 100 ? "bg-emerald-500" : pct >= 70 ? "bg-amber-500" : "bg-primary")} style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      </div>
                    )}
                  </td>
                  <td className={cellClass}>
                    <Input
                      key={`${p.id}-${own?.percent ?? "none"}`}
                      className="w-20"
                      inputMode="decimal"
                      placeholder={defaultRule ? String(defaultRule.percent).replace(".", ",") : ""}
                      defaultValue={own ? String(own.percent).replace(".", ",") : ""}
                      onBlur={(e) => {
                        const next = e.target.value
                        const current = own ? String(own.percent).replace(".", ",") : ""
                        if (next !== current) saveProfileRule(p.id, next)
                      }}
                    />
                  </td>
                  <td className={cellClass}>{rule ? formatBRL((sold * rule.percent) / 100) : "-"}</td>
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

export function CommercialPage() {
  const { profile } = useAuth()
  const products = useProducts(null)
  const [tab, setTab] = useState<Tab>("quotes")
  const refresh = useRefresh(["quotes", "price-tables", "product-prices", "sale-returns", "seller-goals", "commission-rules", "month-sales", "pos-sales"])
  const can = (perm: Parameters<typeof canAccessUser>[1]) => Boolean(profile && canAccessUser(profile, perm))
  const canGoals = can("reports")
  const canEditPrices = can("pos_products")

  const tabs = [
    { key: "quotes" as Tab, label: "Orçamentos", icon: FileSpreadsheet },
    { key: "orders" as Tab, label: "Pedidos", icon: ClipboardList },
    { key: "prices" as Tab, label: "Tabelas de preço", icon: Tags },
    { key: "returns" as Tab, label: "Devoluções", icon: Undo2 },
    ...(canGoals ? [{ key: "goals" as Tab, label: "Metas e comissões", icon: Target }] : []),
  ]
  const productList = (products.data ?? []).filter((p) => p.active !== false)

  return (
    <>
      <PageHeader
        large
        title="Comercial"
        description="Orçamentos, pedidos de venda, tabelas de preço por cliente e quantidade, devoluções e metas."
        action={
          <Button variant="outline" size="icon" type="button" aria-label="Atualizar" onClick={refresh}>
            <RefreshCw className="size-4" />
          </Button>
        }
      />
      <div className="space-y-6 p-6">
        <ViewTabs tabs={tabs} value={tab} onChange={setTab} />
        {products.isLoading ? (
          <StateBlock type="loading" title="Carregando produtos" />
        ) : products.isError ? (
          <StateBlock type="error" title="Erro ao carregar produtos" description={products.error.message} />
        ) : tab === "quotes" ? (
          <QuotesTab products={productList} />
        ) : tab === "orders" ? (
          <SalesOrdersTab products={productList} />
        ) : tab === "prices" ? (
          <PricesTab products={productList} canEdit={canEditPrices} />
        ) : tab === "returns" ? (
          <ReturnsTab />
        ) : (
          <GoalsTab />
        )}
      </div>
    </>
  )
}
