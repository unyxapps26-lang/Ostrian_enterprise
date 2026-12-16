import { escapeHtml } from "@/features/frontstore/formPrint"
import type { TableOrder, TableOrderItem } from "@/services/tablesApi"

import { optionsLabel } from "./menuOptions"
import { THERMAL_BASE_STYLES } from "./thermalPrint"
import { readDetails, paymentLine } from "./deliveryInfo"
import { activeItems, orderSubtotal, orderTitle } from "./tableMath"

// Impressões da conta do restaurante na bobina térmica de 80 mm:
// - conferência (pré-conta): o cliente confere antes de pagar; não é documento fiscal;
// - comprovante de pagamento: sai ao fechar a conta, com as formas de pagamento e o troco.

export interface BillStore {
  name: string
  document?: string | null
  branch?: string | null
}

export interface BillTotals {
  subtotal: number
  feePct: number
  fee: number
  discount: number
  total: number
  people: number
}

export interface BillPayment {
  label: string
  amount: number
}

type BillOrder = Pick<
  TableOrder,
  "label" | "code" | "guests" | "opened_at" | "opened_by_name" | "customer_name" | "service_type" | "pickup_at" | "table_order_items"
> &
  Partial<Pick<TableOrder, "delivery_address" | "customer_phone" | "delivery_details" | "delivery_payment" | "delivery_change_for" | "notes">>

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const qty = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, "").replace(".", ","))
const dateTime = (date: Date) =>
  date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
const time = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })

const styles = `${THERMAL_BASE_STYLES}
  .center { text-align: center; }
  .store { text-align: center; font-size: 18px; font-weight: 900; text-transform: uppercase; }
  .small { font-size: 12px; }
  .title { text-align: center; font-weight: 900; font-size: 14px; margin: 1mm 0 0; }
  .label { text-align: center; font-size: 26px; font-weight: 900; margin: 1mm 0 0.5mm; }
  .sep { border-top: 2px dashed #000; margin: 2mm 0; }
  .row { display: flex; justify-content: space-between; align-items: baseline; gap: 2mm; }
  .row > span:last-child { white-space: nowrap; }
  .item { padding: 0.8mm 0; font-size: 14px; }
  .item .sub { padding-left: 6mm; font-size: 12px; }
  .total { font-size: 20px; font-weight: 900; margin-top: 1mm; }
  .box { border: 2px solid #000; padding: 1.5mm; margin-top: 2mm; text-align: center; font-size: 14px; }
`

/** Junta itens iguais (mesmo prato, opções e preço) para a conta ficar curta. */
export function groupBillItems(items: TableOrderItem[]) {
  const groups = new Map<string, { name: string; options: string; quantity: number; unitPrice: number }>()
  for (const item of items) {
    const options = optionsLabel(item.options)
    const key = `${item.product_name}|${options}|${item.unit_price}`
    const current = groups.get(key)
    if (current) current.quantity += item.quantity
    else groups.set(key, { name: item.product_name, options, quantity: item.quantity, unitPrice: item.unit_price })
  }
  return [...groups.values()]
}

function header(store: BillStore) {
  return `<div class="store">${escapeHtml(store.name)}</div>
    ${store.branch ? `<div class="center small">${escapeHtml(store.branch)}</div>` : ""}
    ${store.document ? `<div class="center small">CNPJ/CPF: ${escapeHtml(store.document)}</div>` : ""}`
}

function orderInfo(order: BillOrder) {
  const lines = [
    `Comanda ${order.code}`,
    order.service_type === "table" ? `${order.guests} ${order.guests === 1 ? "pessoa" : "pessoas"}` : null,
    `Aberta ${time(order.opened_at)}`,
  ].filter(Boolean)
  const waiter = order.table_order_items.find((item) => item.added_by_name)?.added_by_name ?? order.opened_by_name
  return `<div class="label">${escapeHtml(orderTitle(order))}</div>
    <div class="center small">${lines.join(" · ")}</div>
    ${waiter ? `<div class="center small">Garçom: ${escapeHtml(waiter)}</div>` : ""}
    ${order.service_type === "delivery" ? deliveryBlock(order) : ""}`
}

function itemsBlock(order: BillOrder) {
  return groupBillItems(activeItems(order))
    .map(
      (item) => `<div class="item">
        <div class="row"><span>${qty(item.quantity)}x ${escapeHtml(item.name)}</span><span>${money(item.quantity * item.unitPrice)}</span></div>
        ${item.options ? `<div class="sub">${escapeHtml(item.options)}</div>` : ""}
        ${item.quantity !== 1 ? `<div class="sub">${qty(item.quantity)} x ${money(item.unitPrice)}</div>` : ""}
      </div>`
    )
    .join("")
}

function totalsBlock(totals: BillTotals, showPerPerson: boolean) {
  return `<div class="row"><span>Consumo</span><span>${money(totals.subtotal)}</span></div>
    ${totals.fee > 0 ? `<div class="row"><span>Taxa de serviço (${String(totals.feePct).replace(".", ",")}%)</span><span>${money(totals.fee)}</span></div>` : ""}
    ${totals.discount > 0 ? `<div class="row"><span>Desconto</span><span>- ${money(totals.discount)}</span></div>` : ""}
    <div class="row total"><span>TOTAL</span><span>${money(totals.total)}</span></div>
    ${showPerPerson && totals.people > 1 ? `<div class="row"><span>Por pessoa (${totals.people})</span><span>${money(Math.ceil((totals.total / totals.people) * 100) / 100)}</span></div>` : ""}`
}

function documentHtml(title: string, body: string) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${styles}</style></head><body>${body}</body></html>`
}

/** Conta de conferência (pré-conta): leva à mesa para o cliente conferir antes de pagar. */
export function buildBillCheckHtml(order: BillOrder, totals: BillTotals, store: BillStore, now = new Date()) {
  return documentHtml(
    "Conferência de conta",
    `${header(store)}
    <div class="sep"></div>
    <div class="title">CONFERÊNCIA DE CONTA</div>
    <div class="center muted">Não é documento fiscal</div>
    ${orderInfo(order)}
    <div class="sep"></div>
    ${itemsBlock(order)}
    <div class="sep"></div>
    ${totalsBlock(totals, true)}
    ${totals.feePct > 0 ? `<div class="center small">A taxa de serviço é opcional.</div>` : ""}
    <div class="box">Confira os itens e chame o garçom para pagar</div>
    <div class="sep"></div>
    <div class="center muted">Impresso em ${dateTime(now)}</div>`
  )
}

/** Comprovante do pagamento final, ao fechar a conta. */
export function buildBillReceiptHtml(
  order: BillOrder,
  totals: BillTotals,
  payments: BillPayment[],
  change: number,
  store: BillStore,
  extra: { operator?: string | null; now?: Date } = {}
) {
  const now = extra.now ?? new Date()
  const paid = payments.reduce((sum, payment) => sum + payment.amount, 0)
  return documentHtml(
    "Comprovante de pagamento",
    `${header(store)}
    <div class="sep"></div>
    <div class="title">COMPROVANTE DE PAGAMENTO</div>
    <div class="center muted">Cupom não fiscal</div>
    ${orderInfo(order)}
    <div class="sep"></div>
    ${itemsBlock(order)}
    <div class="sep"></div>
    ${totalsBlock(totals, false)}
    <div class="sep"></div>
    <div>PAGAMENTO</div>
    ${payments.map((payment) => `<div class="row"><span>${escapeHtml(payment.label)}</span><span>${money(payment.amount)}</span></div>`).join("")}
    <div class="row"><span>Total pago</span><span>${money(paid)}</span></div>
    ${change > 0 ? `<div class="row total"><span>TROCO</span><span>${money(change)}</span></div>` : ""}
    <div class="sep"></div>
    ${extra.operator ? `<div class="center small">Caixa: ${escapeHtml(extra.operator)}</div>` : ""}
    <div class="center small">${dateTime(now)}</div>
    <div class="center" style="margin-top:2mm;font-size:15px">Obrigado e volte sempre!</div>`
  )
}

/** Para o motoboy: endereço, referência, telefone, pagamento/troco e observação. */
function deliveryBlock(order: BillOrder) {
  const details = readDetails(order.delivery_details)
  const pay = paymentLine(order.delivery_payment, order.delivery_change_for, orderSubtotal(order))
  return [
    order.delivery_address ? `<div class="center small">Entrega: ${escapeHtml(order.delivery_address)}</div>` : "",
    details?.cep ? `<div class="center small">CEP ${escapeHtml(details.cep)}</div>` : "",
    details?.reference ? `<div class="center small">Ref.: ${escapeHtml(details.reference)}</div>` : "",
    order.customer_phone ? `<div class="center small">Tel.: ${escapeHtml(order.customer_phone)}</div>` : "",
    pay ? `<div class="center"><b>PAGAMENTO: ${escapeHtml(pay.toUpperCase())}</b></div>` : "",
    order.notes ? `<div class="center small">Obs.: ${escapeHtml(order.notes)}</div>` : "",
  ].join("")
}
