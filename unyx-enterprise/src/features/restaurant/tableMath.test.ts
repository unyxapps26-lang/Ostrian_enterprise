import { describe, expect, it } from "vitest"

import type { TableOrder, TableOrderItem } from "@/services/tablesApi"

import {
  billTotal,
  elapsedLabel,
  kitchenPending,
  minutesSince,
  minutesUntil,
  orderSubtotal,
  orderTitle,
  perPerson,
  serviceFee,
  tableState,
  unseenKitchenItems,
  waitTone,
  splitEvenly,
} from "./tableMath"

function item(partial: Partial<TableOrderItem>): TableOrderItem {
  return {
    id: "i",
    order_id: "o",
    product_id: "p",
    variant_id: null,
    product_name: "Prato",
    quantity: 1,
    unit_price: 10,
    notes: null,
    options: [],
    station: "kitchen",
    status: "pending",
    added_by_name: null,
    created_at: "2026-12-12T12:00:00Z",
    started_at: null,
    ready_at: null,
    delivered_at: null,
    cancel_reason: null,
    ...partial,
  }
}

function order(items: TableOrderItem[], status: TableOrder["status"] = "open"): TableOrder {
  return {
    id: "o",
    branch_id: "b",
    table_id: "t",
    code: 1,
    label: "Mesa 1",
    status,
    guests: 2,
    customer_name: null,
    opened_by_name: null,
    opened_at: "2026-12-12T12:00:00Z",
    closed_at: null,
    sale_id: null,
    service_fee_pct: null,
    table_order_items: items,
  }
}

describe("conta da comanda", () => {
  it("soma só os itens não cancelados", () => {
    const o = order([
      item({ quantity: 2, unit_price: 50 }),
      item({ quantity: 3, unit_price: 6, station: "none" }),
      item({ quantity: 1, unit_price: 99, status: "cancelled" }),
    ])
    expect(orderSubtotal(o)).toBe(118)
  })

  it("calcula taxa de serviço, desconto e divisão", () => {
    expect(serviceFee(118, 10)).toBe(11.8)
    expect(serviceFee(118, 0)).toBe(0)
    expect(billTotal(118, 10, 9.8)).toBe(120)
    expect(perPerson(100, 3)).toBe(33.34)
    expect(perPerson(100, 1)).toBe(100)
  })
})

describe("cozinha e mapa", () => {
  it("mostra o estado da mesa", () => {
    expect(tableState(undefined)).toBe("free")
    expect(tableState(order([item({})]))).toBe("occupied")
    expect(tableState(order([item({ status: "ready" })]))).toBe("ready")
    expect(tableState(order([item({ status: "ready" })], "bill_requested"))).toBe("bill")
  })

  it("só itens de cozinha/bar em andamento ficam na tela da cozinha", () => {
    expect(kitchenPending(item({ status: "preparing" }))).toBe(true)
    expect(kitchenPending(item({ status: "delivered" }))).toBe(false)
    expect(kitchenPending(item({ station: "none" }))).toBe(false)
  })

  it("formata tempo de espera", () => {
    expect(minutesSince("2026-12-12T12:00:00Z", Date.parse("2026-12-12T12:17:30Z"))).toBe(17)
    expect(elapsedLabel(17)).toBe("17 min")
    expect(elapsedLabel(75)).toBe("1h15")
    expect(waitTone(10)).toBe("")
    expect(waitTone(20)).toBe("warning")
    expect(waitTone(30)).toBe("danger")
  })
})

describe("impressão automática da cozinha", () => {
  it("só pega itens novos, aguardando e da estação da tela", () => {
    const orders = [
      order([
        item({ id: "a" }),
        item({ id: "b", station: "bar" }),
        item({ id: "c", status: "preparing" }),
        item({ id: "d", station: "none" }),
        item({ id: "e" }),
      ]),
      order([item({ id: "f", order_id: "o2" })]),
    ]
    const seen = new Set(["e", "f"])
    expect(unseenKitchenItems(orders, seen, "kitchen").map((g) => g.items.map((i) => i.id))).toEqual([["a"]])
    expect(unseenKitchenItems(orders, seen, "all").map((g) => g.items.map((i) => i.id))).toEqual([["a", "b"]])
    expect(unseenKitchenItems(orders, new Set(["a", "b", "e", "f"]), "all")).toEqual([])
  })
})

describe("orderTitle", () => {
  const base = { label: "Mesa 04", code: 12, customer_name: null, pickup_at: null }
  it("mesa usa o rótulo da mesa", () => {
    expect(orderTitle({ ...base, service_type: "table" })).toBe("Mesa 04")
  })
  it("balcão mostra a senha e o nome, se houver", () => {
    expect(orderTitle({ ...base, service_type: "counter" })).toBe("Senha 12")
    expect(orderTitle({ ...base, service_type: "counter", customer_name: "João" })).toBe("Senha 12 · João")
  })
  it("retirada mostra o cliente e o horário", () => {
    const pickupAt = new Date(2026, 11, 13, 19, 30).toISOString()
    expect(orderTitle({ ...base, service_type: "pickup", customer_name: "Maria", pickup_at: pickupAt })).toBe("Retirada · Maria 19:30")
  })
})

describe("minutesUntil", () => {
  it("é negativo quando o horário já passou", () => {
    const now = new Date(2026, 11, 13, 19, 40).getTime()
    expect(minutesUntil(new Date(2026, 11, 13, 19, 30).toISOString(), now)).toBe(-10)
    expect(minutesUntil(new Date(2026, 11, 13, 20, 0).toISOString(), now)).toBe(20)
  })
})

describe("splitEvenly", () => {
  it("divide sem sobrar centavo", () => {
    expect(splitEvenly(100, 3)).toEqual([33.34, 33.33, 33.33])
    expect(splitEvenly(92.4, 2)).toEqual([46.2, 46.2])
    expect(splitEvenly(10, 1)).toEqual([10])
  })
})
