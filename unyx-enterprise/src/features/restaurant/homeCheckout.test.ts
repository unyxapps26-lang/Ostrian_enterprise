import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { PublicHome } from "@/services/homeOrdersApi"

import { EMPTY_DETAILS } from "./deliveryInfo"
import {
  addressSummary,
  checkoutProblem,
  deliveryFee,
  hasProfile,
  loadHomeOrders,
  loadProfile,
  paymentOptions,
  rememberHomeOrder,
  saveProfile,
  upsertAddress,
  type CheckoutState,
} from "./homeCheckout"

// Os testes rodam sem navegador: um localStorage de mentira, só na memória.
const memory = new Map<string, string>()
const fakeWindow = {
  localStorage: {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    clear: () => memory.clear(),
  },
}

const home: PublicHome = {
  branch_id: "b1",
  open: true,
  paused: false,
  delivery: true,
  pickup: true,
  delivery_fee: 6,
  free_delivery_over: null,
  zones: [],
  min_order: 20,
  delivery_eta: 45,
  pickup_eta: 20,
  payments: { card: true, cash: true, pix: true },
  pix: { key: "+5511999990000", type: "phone", name: "Loja", city: "Sao Paulo" },
  whatsapp: "5511999990000",
  hours: [],
  notice: null,
}

const filled: CheckoutState = {
  type: "delivery",
  customer: { name: "Maria", phone: "(11) 98888-7777", address: { ...EMPTY_DETAILS, street: "Rua A", number: "10", district: "Centro" } },
  payment: "credit",
  changeFor: null,
}

describe("homeCheckout", () => {
  it("taxa única, por bairro e grátis acima de um valor", () => {
    expect(deliveryFee(home, "Qualquer", 30)).toBe(6)
    const zoned = { ...home, zones: [{ name: "São João", fee: 4 }] }
    expect(deliveryFee(zoned, "sao joao", 30)).toBe(4)
    expect(deliveryFee(zoned, "Outro", 30)).toBeNull()
    expect(deliveryFee({ ...home, free_delivery_over: 50 }, "x", 60)).toBe(0)
  })

  it("aponta o primeiro problema", () => {
    expect(checkoutProblem(home, filled, 30)).toBeNull()
    expect(checkoutProblem({ ...home, open: false }, filled, 30)).toMatch(/fechada/)
    expect(checkoutProblem(home, filled, 10)).toMatch(/mínimo/)
    expect(checkoutProblem(home, { ...filled, customer: { ...filled.customer, phone: "9999" } }, 30)).toMatch(/WhatsApp/)
    expect(checkoutProblem(home, { ...filled, customer: { ...filled.customer, address: EMPTY_DETAILS } }, 30)).toMatch(/rua/)
    expect(checkoutProblem(home, { ...filled, payment: null }, 30)).toMatch(/pagamento/)
    expect(checkoutProblem(home, { ...filled, payment: "cash", changeFor: 20 }, 30)).toMatch(/troco/)
    expect(checkoutProblem({ ...home, zones: [{ name: "Centro", fee: 3 }] }, { ...filled, customer: { ...filled.customer, address: { ...filled.customer.address, district: "Longe" } } }, 30)).toMatch(/não entrega/)
  })

  it("retirada não pede endereço", () => {
    expect(checkoutProblem(home, { ...filled, type: "pickup", customer: { ...filled.customer, address: EMPTY_DETAILS } }, 30)).toBeNull()
  })

  it("mostra só as formas que a loja aceita", () => {
    expect(paymentOptions(home, "pickup").map((p) => p.value)).toEqual(["pix", "credit", "debit", "cash"])
    expect(paymentOptions({ ...home, payments: { card: true, cash: false, pix: false } }, "delivery").map((p) => p.value)).toEqual(["credit", "debit"])
  })

  describe("meu cadastro", () => {
    beforeEach(() => {
      vi.stubGlobal("window", fakeWindow)
      memory.clear()
    })
    afterEach(() => vi.unstubAllGlobals())
    it("guarda nome, WhatsApp e endereços, sem repetir o mesmo endereço", () => {
      const a = { ...EMPTY_DETAILS, street: "Rua A", number: "10", district: "Centro" }
      let profile = { ...loadProfile(), name: "Maria", phone: "11988887777" }
      expect(hasProfile(profile)).toBe(true)
      const first = upsertAddress(profile, a)
      profile = first.profile
      expect(profile.addresses[0].label).toBe("Casa")
      profile = upsertAddress(profile, { ...a, street: "rua a", district: "Centro Novo" }).profile
      expect(profile.addresses).toHaveLength(1)
      expect(profile.addresses[0].address.district).toBe("Centro Novo")
      profile = upsertAddress(profile, { ...a, number: "99" }, "Trabalho").profile
      expect(profile.addresses.map((x) => x.label)).toEqual(["Trabalho", "Casa"])
      saveProfile(profile)
      expect(loadProfile()).toEqual(profile)
      expect(addressSummary(a)).toBe("Rua A, 10 - Centro")
    })
  })

  describe("pedidos guardados", () => {
    beforeEach(() => {
      vi.stubGlobal("window", fakeWindow)
      memory.clear()
    })
    afterEach(() => vi.unstubAllGlobals())
    it("guarda e esquece depois de 2 dias", () => {
      rememberHomeOrder("org", "a", 1_000)
      rememberHomeOrder("org", "b", 2_000)
      expect(loadHomeOrders("org", 3_000).map((o) => o.id)).toEqual(["a", "b"])
      expect(loadHomeOrders("org", 2 * 86_400_000 + 1_500)).toEqual([{ id: "b", at: 2_000 }])
    })
  })
})
