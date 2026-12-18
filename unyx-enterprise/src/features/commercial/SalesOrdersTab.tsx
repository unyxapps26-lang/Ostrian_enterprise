import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  Ban,
  CheckCheck,
  ClipboardList,
  CreditCard,
  Eye,
  PackageCheck,
  Printer,
  Receipt,
  Search,
  Truck,
  Undo2,
} from "lucide-react"

import { useAuth } from "@/app/providers/auth-context"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useAllProductPackagings, useQuotes, useSetSalesOrderStatus } from "@/hooks/useErp"
import { useBranches, useCreateDeliveryOrder, useCustomers } from "@/hooks/useUnyxData"
import { formatDateBR, formatDateTimeBR } from "@/lib/format"
import { cn } from "@/lib/utils"
import { linkSalesOrderDelivery, type Quote, type SalesOrderStatus } from "@/services/erpApi"
import { useAppStore } from "@/store/useAppStore"
import type { Product } from "@/types/domain"

import { formatBRL, formatQty, todayKey } from "../erp/helpers"
import { cellClass, DataTable, Field, FormError, MetricGrid, Notice, rowClass, SectionCard, textareaClass } from "../erp/ui"
import {
  canCancel,
  canInvoice,
  isOrderOpen,
  ORDER_STATUS_LABEL,
  ORDER_STATUS_ORDER,
  packBreakdown,
  reservedByProduct,
} from "./salesOrders"

const STATUS_TONE: Record<SalesOrderStatus, string> = {
  awaiting_credit: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
  approved: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200",
  picking: "bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-200",
  checked: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-200",
  invoiced: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200",
  delivered: "bg-slate-100 text-slate-700 dark:bg-slate-700/60 dark:text-slate-200",
  cancelled: "bg-slate-100 text-slate-500 line-through dark:bg-slate-800 dark:text-slate-400",
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c)
}

function StatusBadge({ status }: { status: SalesOrderStatus }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", STATUS_TONE[status])}>{ORDER_STATUS_LABEL[status]}</span>
}

type NoteAction = { order: Quote; status: SalesOrderStatus; title: string; label: string; help: string }

export function SalesOrdersTab({ products }: { products: Product[] }) {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const quotes = useQuotes()
  const customers = useCustomers(null)
  const packagings = useAllProductPackagings()
  const branches = useBranches()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const setStatus = useSetSalesOrderStatus()
  const createDelivery = useCreateDeliveryOrder()

  const [filter, setFilter] = useState("open")
  const [search, setSearch] = useState("")
  const [detail, setDetail] = useState<Quote | null>(null)
  const [noteAction, setNoteAction] = useState<NoteAction | null>(null)
  const [note, setNote] = useState("")
  const [noteError, setNoteError] = useState<string | null>(null)

  const canReleaseCredit = profile ? ["owner", "admin", "branch_manager"].includes(profile.role) : false
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])
  const orders = useMemo(() => (quotes.data ?? []).filter((q) => q.order_status), [quotes.data])
  const filtered = orders.filter((order) => {
    const status = order.order_status as SalesOrderStatus
    const matchStatus = filter === "all" || (filter === "open" ? isOrderOpen(status) : status === filter)
    const s = search.trim().toLowerCase()
    const text = [String(order.number), order.customers?.name, order.customer_name].filter(Boolean).join(" ").toLowerCase()
    return matchStatus && (!s || text.includes(s))
  })

  const count = (status: SalesOrderStatus) => orders.filter((o) => o.order_status === status).length
  const today = todayKey()
  const invoicedToday = orders.filter((o) => o.order_status === "invoiced" && (o.order_status_at ?? "").startsWith(today))

  function packsOf(productId: string | null) {
    return productId ? (packagings.data ?? []).filter((p) => p.product_id === productId) : []
  }

  function move(order: Quote, status: SalesOrderStatus) {
    setStatus.mutate({ id: order.id, status })
  }

  function askNote(action: NoteAction) {
    setNote("")
    setNoteError(null)
    setNoteAction(action)
  }

  async function submitNote() {
    if (!noteAction) return
    if (!note.trim()) return setNoteError("Escreva o motivo.")
    try {
      await setStatus.mutateAsync({ id: noteAction.order.id, status: noteAction.status, note: note.trim() })
      setNoteAction(null)
      setDetail(null)
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : "Não foi possível salvar.")
    }
  }

  function invoice(order: Quote) {
    navigate(`/app/pos/sell?pedido=${order.id}`)
  }

  async function sendToDelivery(order: Quote) {
    const customer = (customers.data ?? []).find((c) => c.id === order.customer_id)
    if (!customer?.address_line) {
      window.alert("O cliente não tem endereço no cadastro. Complete em Clientes e tente de novo.")
      return
    }
    const branchId = order.branch_id ?? selectedBranchId ?? branches.data?.[0]?.id ?? ""
    if (!branchId) return window.alert("Escolha a filial no topo da tela.")
    try {
      const delivery = await createDelivery.mutateAsync({
        branch_id: branchId,
        sale_id: order.sale_id ?? null,
        customer_id: customer.id,
        assigned_employee_id: null,
        source: "manual",
        status: "ready_for_dispatch",
        priority: "normal",
        customer_name: customer.name,
        customer_phone: customer.phone ?? null,
        postal_code: customer.postal_code ?? null,
        address_line: customer.address_line,
        address_number: customer.address_number ?? null,
        complement: customer.complement ?? null,
        neighborhood: customer.neighborhood ?? null,
        city: customer.city ?? null,
        state: customer.state ?? null,
        reference: customer.reference ?? null,
        courier_name: null,
        delivery_fee: 0,
        order_amount: Number(order.total_amount),
        payment_status: "paid",
        scheduled_for: null,
        estimated_delivery_at: null,
        notes: `Pedido de venda nº ${order.number}`,
        items: (order.quote_items ?? []).map((i) => ({ name: i.product_name, quantity: Number(i.quantity) })),
      })
      await linkSalesOrderDelivery({ id: order.id, deliveryId: delivery.id })
      await quotes.refetch()
    } catch {
      // o erro já aparece no aviso da criação da entrega
    }
  }

  function printPicking(order: Quote) {
    const reserved = reservedByProduct(orders, order.id)
    const rows = (order.quote_items ?? [])
      .map((i) => {
        const product = i.product_id ? productById.get(i.product_id) : undefined
        const unit = product?.unit ?? "un"
        const packs = packBreakdown(Number(i.quantity), unit, packsOf(i.product_id))
        const free = product ? Number(product.stock_quantity) - (reserved.get(product.id) ?? 0) : null
        return `<tr><td class="c">☐</td><td>${escapeHtml(i.product_name)}<div class="s">${escapeHtml(
          [product?.sku, product?.barcode].filter(Boolean).join(" · ")
        )}</div></td><td class="r"><strong>${formatQty(i.quantity, unit)}</strong>${packs ? `<div class="s">${escapeHtml(packs)}</div>` : ""}</td><td class="r">${
          free == null ? "-" : formatQty(free, unit)
        }</td><td class="r">______</td></tr>`
      })
      .join("")
    const customerName = order.customers?.name ?? order.customer_name ?? "-"
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Separação do pedido ${order.number}</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:12px}td,th{border-bottom:1px solid #ccc;padding:8px 6px;text-align:left;vertical-align:top}.r{text-align:right}.c{width:24px;font-size:18px}.s{font-size:11px;color:#555}h1{font-size:20px;margin:0}</style></head>
<body><h1>Separação · pedido nº ${order.number}</h1><div>Cliente: <strong>${escapeHtml(customerName)}</strong> · ${order.order_payment === "credit" ? "a prazo" : "pago na hora"}</div>
<div class="s">Impresso em ${formatDateTimeBR(new Date().toISOString())}. "Livre" = estoque menos o reservado em outros pedidos.</div>
<table><thead><tr><th></th><th>Produto</th><th class="r">Separar</th><th class="r">Livre</th><th class="r">Separado</th></tr></thead><tbody>${rows}</tbody></table>
${order.notes ? `<p>${escapeHtml(order.notes)}</p>` : ""}
<p style="margin-top:32px">Separado por: ____________________ &nbsp;&nbsp; Conferido por: ____________________</p>
<script>window.onload=()=>window.print()</script></body></html>`
    const win = window.open("", "_blank")
    if (!win) return window.alert("Libere as janelas pop-up para imprimir.")
    win.document.write(html)
    win.document.close()
  }

  function actions(order: Quote, inDialog = false) {
    const status = order.order_status as SalesOrderStatus
    const size = inDialog ? "sm" : "sm"
    return (
      <div className={cn("flex flex-wrap gap-1", inDialog ? "" : "justify-end")}>
        {status === "awaiting_credit" ? (
          canReleaseCredit ? (
            <Button
              type="button"
              size={size}
              onClick={() =>
                askNote({
                  order,
                  status: "approved",
                  title: `Liberar crédito do pedido ${order.number}`,
                  label: "Liberar crédito",
                  help: "Fica registrado no histórico do pedido quem liberou e por quê.",
                })
              }
            >
              <CreditCard className="size-3.5" />
              Liberar crédito
            </Button>
          ) : (
            <span className="self-center text-xs text-muted-foreground">Gerente libera o crédito</span>
          )
        ) : null}
        {status === "approved" ? (
          <Button type="button" size={size} variant="outline" disabled={setStatus.isPending} onClick={() => move(order, "picking")}>
            <ClipboardList className="size-3.5" />
            Separar
          </Button>
        ) : null}
        {status === "picking" ? (
          <>
            <Button type="button" size={size} variant="outline" disabled={setStatus.isPending} onClick={() => move(order, "checked")}>
              <CheckCheck className="size-3.5" />
              Conferido
            </Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Voltar para a separar" title="Voltar para a separar" disabled={setStatus.isPending} onClick={() => move(order, "approved")}>
              <Undo2 className="size-3.5" />
            </Button>
          </>
        ) : null}
        {status === "checked" ? (
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Voltar para separação" title="Voltar para separação" disabled={setStatus.isPending} onClick={() => move(order, "picking")}>
            <Undo2 className="size-3.5" />
          </Button>
        ) : null}
        {canInvoice(status) ? (
          <Button type="button" size={size} onClick={() => invoice(order)}>
            <Receipt className="size-3.5" />
            Faturar no PDV
          </Button>
        ) : null}
        {status === "invoiced" ? (
          <>
            {!order.delivery_id ? (
              <Button type="button" size={size} variant="outline" disabled={createDelivery.isPending} onClick={() => void sendToDelivery(order)}>
                <Truck className="size-3.5" />
                Enviar para entrega
              </Button>
            ) : null}
            <Button type="button" size={size} variant="outline" disabled={setStatus.isPending} onClick={() => move(order, "delivered")}>
              <PackageCheck className="size-3.5" />
              Entregue
            </Button>
          </>
        ) : null}
        {isOrderOpen(status) ? (
          <Button type="button" size="icon-sm" variant="outline" aria-label="Imprimir separação" title="Imprimir separação" onClick={() => printPicking(order)}>
            <Printer className="size-3.5" />
          </Button>
        ) : null}
        {canCancel(status) ? (
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label="Cancelar pedido"
            title="Cancelar pedido"
            onClick={() =>
              askNote({
                order,
                status: "cancelled",
                title: `Cancelar o pedido ${order.number}`,
                label: "Cancelar pedido",
                help: "A reserva da mercadoria é desfeita. O motivo fica no histórico.",
              })
            }
          >
            <Ban className="size-3.5" />
          </Button>
        ) : null}
        {!inDialog ? (
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Ver pedido ${order.number}`} onClick={() => setDetail(order)}>
            <Eye className="size-3.5" />
          </Button>
        ) : null}
      </div>
    )
  }

  const detailReserved = detail ? reservedByProduct(orders, detail.id) : new Map<string, number>()
  const liveDetail = detail ? orders.find((o) => o.id === detail.id) ?? detail : null

  return (
    <div className="space-y-6">
      <MetricGrid
        metrics={[
          { title: "Aguardando crédito", value: count("awaiting_credit"), detail: "Pedidos a prazo esperando o gerente liberar", icon: <CreditCard />, tone: count("awaiting_credit") > 0 ? "warning" : undefined },
          { title: "A separar", value: count("approved"), detail: "Liberados, esperando separação", icon: <ClipboardList /> },
          { title: "Em separação / conferidos", value: count("picking") + count("checked"), detail: "Prontos para faturar depois de conferidos", icon: <CheckCheck /> },
          { title: "Faturado hoje", value: formatBRL(invoicedToday.reduce((s, o) => s + Number(o.total_amount), 0)), detail: `${invoicedToday.length} pedido(s)`, icon: <Receipt />, tone: "success" },
        ]}
      />

      <SectionCard
        title="Pedidos de venda"
        footer={`Exibindo ${filtered.length} de ${orders.length} pedido(s). Para criar um pedido, abra um orçamento e use "Virar pedido".`}
        actions={
          <>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="w-full pl-9 sm:w-52" placeholder="Número ou cliente" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select
              aria-label="Etapa"
              className="w-44"
              value={filter}
              onValueChange={setFilter}
              options={[
                { value: "open", label: "Em andamento" },
                ...ORDER_STATUS_ORDER.map((value) => ({ value, label: ORDER_STATUS_LABEL[value] })),
                { value: "all", label: "Todos" },
              ]}
            />
          </>
        }
      >
        {quotes.isLoading ? (
          <StateBlock type="loading" title="Carregando pedidos" />
        ) : quotes.isError ? (
          <StateBlock type="error" title="Erro ao carregar" description={quotes.error.message} />
        ) : filtered.length === 0 ? (
          <StateBlock
            title="Nenhum pedido"
            description={orders.length ? "Ajuste os filtros." : "Aprove um orçamento e use \"Virar pedido\" para começar a separação e o faturamento."}
          />
        ) : (
          <DataTable head={["Nº", "Cliente", "Pagamento", "Total", "Etapa", ""]}>
            {filtered.map((order) => (
              <tr key={order.id} className={rowClass}>
                <td className={cn(cellClass, "font-semibold")}>{order.number}</td>
                <td className={cellClass}>
                  <div className="font-medium">{order.customers?.name ?? order.customer_name ?? "-"}</div>
                  <div className="text-xs text-muted-foreground">
                    {order.quote_items?.length ?? 0} item(ns) · pedido em {formatDateBR(order.ordered_at ?? order.created_at)}
                  </div>
                </td>
                <td className={cn(cellClass, "text-sm")}>{order.order_payment === "credit" ? "A prazo" : "Na hora"}</td>
                <td className={cn(cellClass, "font-medium")}>{formatBRL(order.total_amount)}</td>
                <td className={cellClass}>
                  <StatusBadge status={order.order_status as SalesOrderStatus} />
                  {order.delivery_id ? <Badge variant="outline" className="ml-1">Na entrega</Badge> : null}
                </td>
                <td className={cellClass}>{actions(order)}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </SectionCard>

      <Dialog open={Boolean(liveDetail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-w-2xl">
          {liveDetail ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  Pedido nº {liveDetail.number} · {liveDetail.customers?.name ?? liveDetail.customer_name ?? "-"}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={liveDetail.order_status as SalesOrderStatus} />
                  <span className="text-muted-foreground">
                    {liveDetail.order_payment === "credit" ? "A prazo" : "Pago na hora"} · total {formatBRL(liveDetail.total_amount)}
                  </span>
                </div>
                {liveDetail.order_status === "awaiting_credit" ? (
                  <Notice>
                    O crédito do cliente não cobre este pedido. {canReleaseCredit ? "Libere com o motivo ou cancele." : "Peça ao gerente para liberar."}
                  </Notice>
                ) : null}
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-muted-foreground dark:bg-slate-800">
                      <tr>
                        <th className="px-3 py-2 text-left">Produto</th>
                        <th className="px-3 py-2 text-right">Qtd.</th>
                        <th className="px-3 py-2 text-right" title="Estoque menos o reservado em outros pedidos abertos">Livre</th>
                        <th className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(liveDetail.quote_items ?? []).map((i) => {
                        const product = i.product_id ? productById.get(i.product_id) : undefined
                        const free = product ? Number(product.stock_quantity) - (detailReserved.get(product.id) ?? 0) : null
                        const short = free != null && isOrderOpen(liveDetail.order_status) && product?.track_inventory && free < Number(i.quantity)
                        const packs = packBreakdown(Number(i.quantity), product?.unit ?? "un", packsOf(i.product_id))
                        return (
                          <tr key={i.id} className="border-t">
                            <td className="px-3 py-2">
                              {i.product_name}
                              {packs ? <div className="text-xs text-muted-foreground">{packs}</div> : null}
                            </td>
                            <td className="px-3 py-2 text-right">{formatQty(i.quantity, product?.unit)}</td>
                            <td className={cn("px-3 py-2 text-right", short ? "font-semibold text-rose-600 dark:text-rose-300" : "text-muted-foreground")}>
                              {free == null ? "-" : formatQty(free, product?.unit)}
                            </td>
                            <td className="px-3 py-2 text-right">{formatBRL(i.total_amount)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                {(liveDetail.order_history ?? []).length > 0 ? (
                  <div>
                    <div className="mb-1 text-xs font-semibold text-muted-foreground">Histórico</div>
                    <ol className="space-y-1">
                      {[...(liveDetail.order_history ?? [])].reverse().map((h, index) => (
                        <li key={`${h.at}-${index}`} className="flex flex-wrap gap-x-2 text-xs">
                          <span className="text-muted-foreground">{formatDateTimeBR(h.at)}</span>
                          <span className="font-medium">{ORDER_STATUS_LABEL[h.status]}</span>
                          {h.by ? <span className="text-muted-foreground">por {h.by}</span> : null}
                          {h.note ? <span>· {h.note}</span> : null}
                        </li>
                      ))}
                    </ol>
                  </div>
                ) : null}
              </div>
              <DialogFooter>{actions(liveDetail, true)}</DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(noteAction)} onOpenChange={(open) => !open && setNoteAction(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{noteAction?.title}</DialogTitle>
          </DialogHeader>
          <Field label="Motivo *">
            <textarea className={textareaClass} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
          </Field>
          <p className="text-xs text-muted-foreground">{noteAction?.help}</p>
          <FormError message={noteError} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setNoteAction(null)}>
              Voltar
            </Button>
            <Button
              type="button"
              variant={noteAction?.status === "cancelled" ? "destructive" : "default"}
              disabled={setStatus.isPending}
              onClick={() => void submitNote()}
            >
              {noteAction?.label}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
