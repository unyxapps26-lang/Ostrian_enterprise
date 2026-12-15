import { escapeHtml } from "@/features/frontstore/formPrint"
import type { PrepStation, TableOrder, TableOrderItem } from "@/services/tablesApi"

import { optionsLabel } from "./menuOptions"
import { orderTitle } from "./tableMath"
import { THERMAL_BASE_STYLES } from "./thermalPrint"

// Ticket da cozinha para impressora térmica (bobina de 80 mm, altura livre). Letra grande,
// sem preço: só o que a cozinha precisa (mesa, quantidade, item, opções e observação).

export interface KitchenTicket {
  order: Pick<TableOrder, "label" | "code" | "guests" | "opened_by_name" | "customer_name" | "service_type" | "pickup_at" | "delivery_address">
  items: Array<Pick<TableOrderItem, "quantity" | "product_name" | "options" | "notes" | "station" | "added_by_name" | "created_at">>
  /** "NOVO PEDIDO" na impressão automática, "REIMPRESSÃO" no botão. */
  heading: string
}

const STATION_LABEL: Record<PrepStation, string> = { kitchen: "COZINHA", bar: "BAR", none: "" }

const qty = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/0+$/, "").replace(".", ","))

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })

const styles = `${THERMAL_BASE_STYLES}
  body { padding-bottom: 0; }
  .ticket { padding: 0 0 8mm; border-bottom: 2px dashed #000; page-break-after: always; break-after: page; }
  .ticket:last-child { page-break-after: auto; break-after: auto; }
  .heading { text-align: center; font-size: 13px; letter-spacing: 1px; }
  .label { text-align: center; font-size: 28px; font-weight: 900; margin: 1mm 0; }
  .meta { display: flex; justify-content: space-between; font-size: 13px; border-bottom: 2px solid #000; padding-bottom: 1mm; }
  .station { text-align: center; font-weight: 900; font-size: 14px; margin-top: 1.5mm; letter-spacing: 2px; }
  ul { list-style: none; margin: 1.5mm 0 0; padding: 0; }
  li { padding: 1.2mm 0; border-bottom: 1px dashed #000; }
  li:last-child { border-bottom: 0; }
  .item { font-size: 18px; font-weight: 900; }
  .opts { font-size: 14px; padding-left: 6mm; }
  .notes { font-size: 15px; font-weight: 900; padding-left: 5mm; text-transform: uppercase; }
  .address { font-size: 13px; text-align: center; margin-top: 1mm; }
  .takeaway { border: 2px solid #000; text-align: center; font-weight: 900; font-size: 16px; padding: 1mm; margin-top: 1mm; }
`

function ticketHtml(ticket: KitchenTicket) {
  const stations = [...new Set(ticket.items.map((item) => item.station))]
  const byStation = stations.map((station) => {
    const lines = ticket.items
      .filter((item) => item.station === station)
      .map((item) => {
        const opts = optionsLabel(item.options)
        return `<li><div class="item">${qty(item.quantity)}x ${escapeHtml(item.product_name)}</div>${
          opts ? `<div class="opts">${escapeHtml(opts)}</div>` : ""
        }${item.notes ? `<div class="notes">** ${escapeHtml(item.notes)} **</div>` : ""}</li>`
      })
      .join("")
    const title = stations.length > 1 && STATION_LABEL[station] ? `<div class="station">${STATION_LABEL[station]}</div>` : ""
    return `${title}<ul>${lines}</ul>`
  })
  const first = ticket.items.reduce((min, item) => (item.created_at < min ? item.created_at : min), ticket.items[0]?.created_at ?? new Date().toISOString())
  const waiter = ticket.items.find((item) => item.added_by_name)?.added_by_name ?? ticket.order.opened_by_name ?? ""
  const who =
    ticket.order.service_type === "table"
      ? [ticket.order.customer_name, `${ticket.order.guests} pess.`].filter(Boolean).join(" · ")
      : ticket.order.service_type === "pickup"
        ? "Para viagem"
        : ticket.order.service_type === "delivery"
          ? "Delivery"
          : "Balcão"
  return `<section class="ticket">
    <div class="heading">${escapeHtml(ticket.heading)}${stations.length === 1 && STATION_LABEL[stations[0]] ? ` · ${STATION_LABEL[stations[0]]}` : ""}</div>
    <div class="label">${escapeHtml(orderTitle(ticket.order))}</div>
    ${ticket.order.service_type === "pickup" ? `<div class="takeaway">PARA VIAGEM${ticket.order.pickup_at ? ` · RETIRA ${time(ticket.order.pickup_at)}` : ""}</div>` : ""}
    ${ticket.order.service_type === "delivery" ? `<div class="takeaway">DELIVERY${ticket.order.pickup_at ? ` · SAI ATÉ ${time(ticket.order.pickup_at)}` : ""}</div>${ticket.order.delivery_address ? `<div class="address">${escapeHtml(ticket.order.delivery_address)}</div>` : ""}` : ""}
    <div class="meta"><span>Comanda ${ticket.order.code} · ${escapeHtml(who)}</span><span>${time(first)}</span></div>
    ${waiter ? `<div class="meta"><span>Garçom: ${escapeHtml(waiter)}</span></div>` : ""}
    ${byStation.join("")}
  </section>`
}

/** Um documento com um ticket por comanda (cada um em sua "página" da bobina). */
export function buildKitchenTicketsHtml(tickets: KitchenTicket[]) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Pedido da cozinha</title><style>${styles}</style></head><body>${tickets
    .filter((ticket) => ticket.items.length > 0)
    .map(ticketHtml)
    .join("")}</body></html>`
}
