import { describe, expect, it } from "vitest"

import { addressProblem, changeToBring, composeAddress, EMPTY_DETAILS, formatPhone, paymentLine, readDetails } from "./deliveryInfo"

describe("delivery completo", () => {
  it("formata o telefone enquanto digita", () => {
    expect(formatPhone("11")).toBe("(11")
    expect(formatPhone("1199999")).toBe("(11) 9999-9")
    expect(formatPhone("11999990000")).toBe("(11) 99999-0000")
    expect(formatPhone("1133330000")).toBe("(11) 3333-0000")
  })

  it("monta o endereço numa linha e cobra rua, número e bairro", () => {
    const d = { ...EMPTY_DETAILS, street: "Rua das Flores", number: "10", complement: "Apto 2", district: "Centro", city: "São Paulo" }
    expect(composeAddress(d)).toBe("Rua das Flores, 10 - Apto 2 - Centro - São Paulo")
    expect(addressProblem({ ...d, number: "" })).toBe("Informe o número (ou S/N).")
    expect(addressProblem(d)).toBeNull()
  })

  it("calcula o troco que o motoboy leva", () => {
    expect(changeToBring(100, 68)).toBe(32)
    expect(changeToBring(50, 68)).toBeNull()
    expect(paymentLine("cash", 100, 68)?.replace(/\s/g, " ")).toBe("Dinheiro · troco para R$ 100,00 (levar R$ 32,00)")
    expect(paymentLine("cash", null, 68)).toBe("Dinheiro · sem troco")
    expect(paymentLine("credit", null, 68)).toBe("Crédito · levar maquininha")
    expect(paymentLine(null, null, 68)).toBeNull()
  })

  it("lê o endereço salvo sem confiar no formato", () => {
    expect(readDetails(null)).toBeNull()
    expect(readDetails({ street: "Rua A", number: 5 })).toMatchObject({ street: "Rua A", number: "" })
  })
})
