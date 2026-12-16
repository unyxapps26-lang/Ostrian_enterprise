// Delivery completo: endereço em campos, forma de pagamento e troco. Regras puras, sem tela.

export type DeliveryPayment = "cash" | "pix" | "credit" | "debit" | "paid"

export interface DeliveryDetails {
  cep: string
  street: string
  number: string
  complement: string
  district: string
  city: string
  reference: string
}

export const EMPTY_DETAILS: DeliveryDetails = { cep: "", street: "", number: "", complement: "", district: "", city: "", reference: "" }

export const DELIVERY_PAYMENTS: Array<{ value: DeliveryPayment; label: string; short: string }> = [
  { value: "cash", label: "Dinheiro", short: "Dinheiro" },
  { value: "pix", label: "Pix na entrega", short: "Pix" },
  { value: "credit", label: "Cartão de crédito (maquininha)", short: "Crédito" },
  { value: "debit", label: "Cartão de débito (maquininha)", short: "Débito" },
  { value: "paid", label: "Já pago", short: "Já pago" },
]

/** (11) 99999-0000 / (11) 3333-0000 enquanto digita. */
export function formatPhone(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ""
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

export const phoneDigits = (value: string) => value.replace(/\D/g, "")

/** Endereço numa linha (vai para a comanda, a impressão e o card): "Rua X, 10 - Apto 2 - Centro - São Paulo". */
export function composeAddress(d: DeliveryDetails) {
  const street = [d.street.trim(), d.number.trim()].filter(Boolean).join(", ")
  return [street, d.complement.trim(), d.district.trim(), d.city.trim()].filter(Boolean).join(" - ").slice(0, 300)
}

/** Primeiro campo que falta para o motoboy achar o endereço, ou null. */
export function addressProblem(d: DeliveryDetails) {
  if (!d.street.trim()) return "Informe a rua."
  if (!d.number.trim()) return "Informe o número (ou S/N)."
  if (!d.district.trim()) return "Informe o bairro."
  return null
}

export function paymentShort(payment: DeliveryPayment | null | undefined) {
  return DELIVERY_PAYMENTS.find((p) => p.value === payment)?.short ?? null
}

/** Troco que o motoboy leva (quanto o cliente vai pagar menos o total), ou null. */
export function changeToBring(changeFor: number | null | undefined, total: number) {
  if (changeFor == null || !Number.isFinite(changeFor)) return null
  const change = Math.round((changeFor - total) * 100) / 100
  return change > 0 ? change : null
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** "Dinheiro · troco para R$ 100,00 (levar R$ 32,00)" / "Crédito: levar maquininha" / "Já pago". */
export function paymentLine(payment: DeliveryPayment | null | undefined, changeFor: number | null | undefined, total: number) {
  if (!payment) return null
  if (payment === "cash") {
    if (changeFor == null) return "Dinheiro · sem troco"
    const change = changeToBring(changeFor, total)
    return `Dinheiro · troco para ${brl(changeFor)}${change ? ` (levar ${brl(change)})` : ""}`
  }
  if (payment === "credit" || payment === "debit") return `${paymentShort(payment)} · levar maquininha`
  if (payment === "pix") return "Pix na entrega"
  return "Já pago"
}

/** Lê o que veio do banco (jsonb) sem confiar no formato. */
export function readDetails(value: unknown): DeliveryDetails | null {
  if (!value || typeof value !== "object") return null
  const v = value as Record<string, unknown>
  const text = (k: keyof DeliveryDetails) => (typeof v[k] === "string" ? (v[k] as string) : "")
  return {
    cep: text("cep"),
    street: text("street"),
    number: text("number"),
    complement: text("complement"),
    district: text("district"),
    city: text("city"),
    reference: text("reference"),
  }
}
