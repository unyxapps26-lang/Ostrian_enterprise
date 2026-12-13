import { describe, expect, it } from "vitest"

import { cashChange, withPaymentMethod, withRemaining } from "./paymentMath"

describe("paymentMath", () => {
  it("first method takes the whole total", () => {
    expect(withPaymentMethod([], "pix", 92.4)).toEqual([{ method: "pix", amount: "92.40" }])
  })

  it("switching a single full payment swaps the method", () => {
    expect(withPaymentMethod([{ method: "pix", amount: "50.00" }], "cash", 50)).toEqual([{ method: "cash", amount: "50.00" }])
  })

  it("a partial payment adds a line with what is missing", () => {
    expect(withPaymentMethod([{ method: "pix", amount: "30" }], "cash", 50)).toEqual([
      { method: "pix", amount: "30" },
      { method: "cash", amount: "20.00" },
    ])
  })

  it("fills an empty line instead of adding one", () => {
    expect(withPaymentMethod([{ method: "pix", amount: "30" }, { method: "cash", amount: "" }], "debit_card", 50)[1]).toEqual({
      method: "debit_card",
      amount: "20.00",
    })
  })

  it("remaining and change", () => {
    expect(withRemaining([{ method: "pix", amount: "10" }, { method: "cash", amount: "" }], 1, 25)[1].amount).toBe("15.00")
    expect(cashChange([{ method: "cash", amount: "100" }], 92.4)).toBeCloseTo(7.6)
  })
})
