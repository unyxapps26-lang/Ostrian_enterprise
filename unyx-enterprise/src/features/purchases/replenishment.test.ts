import { describe, expect, it } from "vitest"

import type { PurchaseOrder } from "@/services/erpApi"
import type { Product } from "@/types/domain"

import {
  buildReplenishment,
  groupBySupplier,
  lastPurchaseByProduct,
  onOrderByProduct,
  purchasePackByProduct,
} from "./replenishment"

function product(patch: Partial<Product>): Product {
  return {
    id: "p1",
    name: "Camiseta",
    unit: "un",
    active: true,
    track_inventory: true,
    stock_quantity: 0,
    min_stock_quantity: 0,
    max_stock_quantity: null,
    cost_price: 10,
    ...patch,
  } as Product
}

function order(patch: Partial<PurchaseOrder>): PurchaseOrder {
  return {
    id: "o1",
    number: 1,
    supplier_id: "s1",
    status: "sent",
    expected_date: null,
    total_amount: 0,
    notes: null,
    created_at: "2026-12-01T10:00:00Z",
    suppliers: { name: "Fornecedor A" },
    purchase_order_items: [],
    ...patch,
  } as PurchaseOrder
}

const base = {
  outByProduct: new Map<string, number>(),
  windowDays: 30,
  coverDays: 30,
  onOrder: new Map<string, number>(),
  packs: new Map<string, { units: number; name: string }>(),
  lastPurchase: new Map(),
}

describe("buildReplenishment", () => {
  it("refills up to the max when stock is at or below the minimum", () => {
    const rows = buildReplenishment({ ...base, products: [product({ stock_quantity: 5, min_stock_quantity: 5, max_stock_quantity: 20 })] })
    expect(rows).toHaveLength(1)
    expect(rows[0].suggested).toBe(15)
    expect(rows[0].reason).toBe("Abaixo do mínimo (5)")
  })

  it("counts what is already on order", () => {
    const rows = buildReplenishment({
      ...base,
      products: [product({ stock_quantity: 2, min_stock_quantity: 5, max_stock_quantity: 20 })],
      onOrder: new Map([["p1", 10]]),
    })
    expect(rows).toHaveLength(0)
  })

  it("uses 7 days of sales as the reorder point when there is no minimum", () => {
    // 60 saídas em 30 dias = 2/dia; ponto = 14; estoque 10 → repõe até 14 + 2×30 = 74.
    const rows = buildReplenishment({ ...base, products: [product({ stock_quantity: 10 })], outByProduct: new Map([["p1", 60]]) })
    expect(rows[0].suggested).toBe(64)
    expect(rows[0].reason).toBe("Menos de 7 dias de venda")
    expect(rows[0].coverage).toBe(5)
  })

  it("rounds up to the purchase packaging", () => {
    const rows = buildReplenishment({
      ...base,
      products: [product({ stock_quantity: 0, min_stock_quantity: 5, max_stock_quantity: 20 })],
      packs: new Map([["p1", { units: 12, name: "Caixa" }]]),
    })
    expect(rows[0].suggested).toBe(24)
    expect(rows[0].reason).toBe("Zerado")
  })

  it("skips products without stock control, without minimum and without sales", () => {
    const rows = buildReplenishment({
      ...base,
      products: [product({ id: "a", track_inventory: false, min_stock_quantity: 5 }), product({ id: "b" })],
    })
    expect(rows).toHaveLength(0)
  })

  it("keeps fractions for weight units and sorts zeroed first", () => {
    const rows = buildReplenishment({
      ...base,
      products: [
        product({ id: "kg", name: "Granel", unit: "kg", stock_quantity: 1, min_stock_quantity: 2.5, max_stock_quantity: 3.75 }),
        product({ id: "z", name: "Zerado", stock_quantity: 0, min_stock_quantity: 1, max_stock_quantity: 3 }),
      ],
    })
    expect(rows.map((r) => r.product.id)).toEqual(["z", "kg"])
    expect(rows[1].suggested).toBe(2.75)
  })
})

describe("purchase history helpers", () => {
  const orders = [
    order({ id: "old", status: "received", created_at: "2026-11-01T00:00:00Z", supplier_id: "s1", purchase_order_items: [{ id: "i1", product_id: "p1", product_name: "x", quantity: 10, unit_cost: 9, received_quantity: 10 }] as PurchaseOrder["purchase_order_items"] }),
    order({ id: "new", status: "partial", created_at: "2026-12-10T00:00:00Z", supplier_id: "s2", suppliers: { name: "B" }, purchase_order_items: [{ id: "i2", product_id: "p1", product_name: "x", quantity: 10, unit_cost: 8, received_quantity: 4 }] as PurchaseOrder["purchase_order_items"] }),
    order({ id: "cx", status: "cancelled", created_at: "2026-12-15T00:00:00Z", supplier_id: "s3", purchase_order_items: [{ id: "i3", product_id: "p1", product_name: "x", quantity: 99, unit_cost: 1, received_quantity: 0 }] as PurchaseOrder["purchase_order_items"] }),
  ]

  it("sums what is still to arrive from open orders", () => {
    expect(onOrderByProduct(orders).get("p1")).toBe(6)
  })

  it("takes the latest non-cancelled supplier and cost", () => {
    expect(lastPurchaseByProduct(orders).get("p1")).toMatchObject({ supplierId: "s2", supplierName: "B", unitCost: 8 })
  })

  it("picks the largest active packaging", () => {
    const packs = purchasePackByProduct([
      { id: "a", product_id: "p1", name: "Pacote", units: 6, barcode: null, price: null, active: true },
      { id: "b", product_id: "p1", name: "Caixa", units: 24, barcode: null, price: null, active: true },
      { id: "c", product_id: "p1", name: "Palete", units: 500, barcode: null, price: null, active: false },
    ])
    expect(packs.get("p1")).toEqual({ units: 24, name: "Caixa" })
  })

  it("groups chosen lines by supplier and drops lines without one", () => {
    const groups = groupBySupplier([{ supplierId: "s1" }, { supplierId: "" }, { supplierId: "s1" }, { supplierId: "s2" }])
    expect(groups.get("s1")).toHaveLength(2)
    expect(groups.size).toBe(2)
  })
})
