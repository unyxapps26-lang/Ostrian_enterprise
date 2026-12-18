import { describe, expect, it } from "vitest"

import { acceptedMessage, orderToStoreMessage, paymentText, receivedMessage, waLink, waNumber } from "./whatsapp"

const order = {
  code: 12,
  type: "delivery" as const,
  store: "Pizzaria Boa",
  customerName: "Maria Souza",
  items: [
    { name: "Hot Dog", quantity: 2, unit_price: 22, option_names: ["Sem cebola"], notes: "bem quente" },
    { name: "Refrigerante", quantity: 1, unit_price: 8 },
  ],
  fee: 5,
  total: 57,
  payment: "cash" as const,
  changeFor: 100,
  address: "Rua A, 10 - Centro",
  reference: "Portão azul",
  notes: "Interfone quebrado",
  trackUrl: "https://loja/cardapio/x?pedido=y",
}

describe("whatsapp", () => {
  it("põe o 55 e recusa número sem DDD", () => {
    expect(waNumber("(11) 99999-0000")).toBe("5511999990000")
    expect(waNumber("5511999990000")).toBe("5511999990000")
    expect(waNumber("99990000")).toBeNull()
    expect(waLink("999", "oi")).toBeNull()
  })

  it("monta o link com o texto", () => {
    expect(waLink("11999990000", "Olá, tudo bem?")).toBe("https://wa.me/5511999990000?text=Ol%C3%A1%2C%20tudo%20bem%3F")
  })

  it("pedido completo para a loja", () => {
    const text = orderToStoreMessage(order)
    expect(text).toContain("*Novo pedido #12* · Pizzaria Boa")
    expect(text).toContain("2x Hot Dog (Sem cebola) · R$ 44,00")
    expect(text).toContain("_Obs.: bem quente_")
    expect(text).toContain("Taxa de entrega: R$ 5,00")
    expect(text).toContain("*Total: R$ 57,00*")
    expect(text).toContain("*Entrega:* Rua A, 10 - Centro")
    expect(text).toContain("Referência: Portão azul")
    expect(text).toContain("Dinheiro na entrega · troco para R$ 100,00")
    expect(text).toContain("Acompanhar: https://loja/cardapio/x?pedido=y")
  })

  it("retirada não fala de taxa nem endereço", () => {
    const text = orderToStoreMessage({ ...order, type: "pickup", fee: 0, total: 52, payment: "credit" })
    expect(text).not.toContain("Taxa de entrega")
    expect(text).toContain("*Retirada na loja*")
    expect(text).toContain("Cartão de crédito na retirada")
  })

  it("confirmações para o cliente", () => {
    expect(receivedMessage({ ...order, payment: "pix" })).toContain("Assim que confirmarmos o Pix")
    const accepted = acceptedMessage(order, "2026-12-18T22:45:00Z")
    expect(accepted).toContain("Maria, o seu pedido *#12* foi aceito")
    expect(accepted).toContain("Previsão de entrega: *19:45*")
  })

  it("texto do pagamento", () => {
    expect(paymentText("pix", "delivery")).toBe("Pix (pago no pedido)")
    expect(paymentText("debit", "pickup")).toBe("Cartão de débito na retirada")
    expect(paymentText("cash", "delivery", null)).toBe("Dinheiro na entrega · sem troco")
  })
})
