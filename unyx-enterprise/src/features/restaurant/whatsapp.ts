// Mensagens de WhatsApp do pedido de casa, por link (wa.me): abre o WhatsApp com o texto pronto
// e a pessoa só toca em enviar. Sem custo e sem conta na Meta. Regras puras, sem tela.

import type { HomeOrderType, HomePayment } from "@/services/homeOrdersApi"

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** Número no formato do WhatsApp: só dígitos, com o 55 do Brasil. null se não der para usar. */
export function waNumber(phone: string | null | undefined) {
  const d = (phone ?? "").replace(/\D/g, "")
  if (d.length === 10 || d.length === 11) return `55${d}`
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d
  return null
}

/** Link que abre a conversa com o texto pronto (null se o telefone não serve). */
export function waLink(phone: string | null | undefined, text: string) {
  const n = waNumber(phone)
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null
}

export const PAYMENT_LABEL: Record<HomePayment, string> = {
  credit: "Cartão de crédito",
  debit: "Cartão de débito",
  cash: "Dinheiro",
  pix: "Pix",
}

/** "Cartão de crédito na entrega", "Pix (pago no pedido)", "Dinheiro na retirada · troco para R$ 100,00". */
export function paymentText(payment: HomePayment | null | undefined, type: HomeOrderType, changeFor?: number | null) {
  if (!payment) return "A combinar"
  if (payment === "pix") return "Pix (pago no pedido)"
  const when = type === "delivery" ? "na entrega" : "na retirada"
  const base = `${PAYMENT_LABEL[payment]} ${when}`
  if (payment === "cash") return changeFor ? `${base} · troco para ${brl(changeFor)}` : `${base} · sem troco`
  return base
}

export interface MessageOrder {
  code: number
  type: HomeOrderType
  store: string
  customerName: string
  items: Array<{ name: string; quantity: number; unit_price: number; notes?: string | null; option_names?: string[] }>
  fee: number
  total: number
  payment: HomePayment | null
  changeFor?: number | null
  address?: string | null
  reference?: string | null
  notes?: string | null
  trackUrl?: string | null
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name.trim()
const hhmm = (iso: string | Date) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })

function itemLines(order: MessageOrder) {
  return order.items.map((i) => {
    const options = i.option_names?.length ? ` (${i.option_names.join(", ")})` : ""
    const notes = i.notes ? `\n   _Obs.: ${i.notes}_` : ""
    return `${i.quantity}x ${i.name}${options} · ${brl(i.unit_price * i.quantity)}${notes}`
  })
}

/** Cliente → loja: o pedido completo, para a loja receber também no WhatsApp. */
export function orderToStoreMessage(order: MessageOrder) {
  const subtotal = order.total - order.fee
  const lines = [
    `*Novo pedido #${order.code}* · ${order.store}`,
    "",
    ...itemLines(order),
    "",
    `Subtotal: ${brl(subtotal)}`,
    ...(order.type === "delivery" ? [`Taxa de entrega: ${order.fee > 0 ? brl(order.fee) : "grátis"}`] : []),
    `*Total: ${brl(order.total)}*`,
    "",
    order.type === "delivery" ? `*Entrega:* ${order.address ?? ""}` : "*Retirada na loja*",
    ...(order.type === "delivery" && order.reference ? [`Referência: ${order.reference}`] : []),
    `*Pagamento:* ${paymentText(order.payment, order.type, order.changeFor)}`,
    ...(order.notes ? [`*Observação:* ${order.notes}`] : []),
    `*Nome:* ${order.customerName}`,
    ...(order.trackUrl ? ["", `Acompanhar: ${order.trackUrl}`] : []),
  ]
  return lines.join("\n")
}

/** Loja → cliente: recebemos o pedido (antes de aceitar). */
export function receivedMessage(order: Pick<MessageOrder, "code" | "store" | "customerName" | "total" | "payment" | "trackUrl">) {
  const pix = order.payment === "pix" ? `\n\nAssim que confirmarmos o Pix de ${brl(order.total)}, o pedido vai para a cozinha.` : ""
  const track = order.trackUrl ? `\n\nAcompanhe por aqui: ${order.trackUrl}` : ""
  return `Olá, ${firstName(order.customerName)}! Recebemos o seu pedido *#${order.code}* na ${order.store}. Já vamos confirmar.${pix}${track}`
}

/** Loja → cliente: pedido aceito, com a previsão. */
export function acceptedMessage(
  order: Pick<MessageOrder, "code" | "store" | "customerName" | "type" | "total" | "payment" | "trackUrl">,
  etaAt: string | Date
) {
  const when = order.type === "delivery" ? `Previsão de entrega: *${hhmm(etaAt)}*.` : `Pode retirar a partir das *${hhmm(etaAt)}*.`
  const pay = order.payment === "pix" ? "" : `\nTotal: ${brl(order.total)}.`
  const track = order.trackUrl ? `\n\nAcompanhe: ${order.trackUrl}` : ""
  return `✅ ${firstName(order.customerName)}, o seu pedido *#${order.code}* foi aceito e já está sendo preparado!\n${when}${pay}${track}\n\n${order.store}`
}

/** Loja → cliente: pedido recusado. */
export function rejectedMessage(order: Pick<MessageOrder, "code" | "store" | "customerName">, reason: string | null) {
  const why = reason ? `\nMotivo: ${reason}` : ""
  return `Olá, ${firstName(order.customerName)}. Infelizmente não conseguimos atender o seu pedido *#${order.code}* agora.${why}\n\nDesculpe o transtorno. ${order.store}`
}

/** Loja → cliente: saiu para entrega. */
export function dispatchedMessage(order: { code: number | null; store: string; customerName: string; total: number; paymentLine?: string | null }) {
  const code = order.code ? ` *#${order.code}*` : ""
  const pay = order.paymentLine ? `\nPagamento: ${order.paymentLine}` : ""
  return `🛵 ${firstName(order.customerName)}, o seu pedido${code} saiu para entrega!\nTotal: ${brl(order.total)}${pay}\n\n${order.store}`
}

/** Loja → cliente: pronto para retirar. */
export function readyForPickupMessage(order: { code: number | null; store: string; customerName: string }) {
  const code = order.code ? ` *#${order.code}*` : ""
  return `🛍️ ${firstName(order.customerName)}, o seu pedido${code} está pronto para retirar! Estamos te esperando.\n\n${order.store}`
}

/** Loja → cliente: conversa sobre um pedido (sem mensagem pronta para a situação). */
export function helloMessage(order: { code: number | null; store: string; customerName: string }) {
  const code = order.code ? ` *#${order.code}*` : ""
  return `Olá, ${firstName(order.customerName)}! Aqui é da ${order.store}, sobre o seu pedido${code}.`
}

/** Cliente → loja: comprovante do Pix (a imagem o cliente anexa na conversa). */
export function receiptMessage(order: { code: number | null; customerName: string; total: number }) {
  const code = order.code ? ` *#${order.code}*` : ""
  return `Olá! Segue o comprovante do Pix do pedido${code} (${brl(order.total)}), em nome de ${order.customerName.trim()}.`
}
