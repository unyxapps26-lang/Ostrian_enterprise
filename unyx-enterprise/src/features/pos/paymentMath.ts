import type { PaymentMethod } from "@/types/domain"

// Linhas de pagamento do PDV: usadas na venda de balcão e no recebimento da conta da mesa.

export type PaymentEntry = {
  method: PaymentMethod
  amount: string
}

export const paymentMethodLabel: Record<PaymentMethod, string> = {
  cash: "Dinheiro",
  pix: "PIX",
  debit_card: "Cartão de débito",
  credit_card: "Cartão de crédito",
  voucher: "Vale / voucher",
  other: "Outro",
}

export const paymentMethodShortcut: Record<PaymentMethod, string> = {
  cash: "F1",
  pix: "F2",
  debit_card: "F3",
  credit_card: "F4",
  voucher: "F5",
  other: "F6",
}

export const paymentMethodOptions = (Object.keys(paymentMethodLabel) as PaymentMethod[]).map((method) => ({
  value: method,
  label: paymentMethodLabel[method],
  shortcut: paymentMethodShortcut[method],
}))

export function paymentTotal(payments: PaymentEntry[]): number {
  return payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0)
}

export function cashChange(payments: PaymentEntry[], total: number): number {
  return Math.max(0, paymentTotal(payments) - total)
}

/** Tocar numa forma de pagamento: a primeira leva o total; as seguintes levam o que falta. */
export function withPaymentMethod(current: PaymentEntry[], method: PaymentMethod, total: number): PaymentEntry[] {
  if (current.length === 0) return [{ method, amount: total.toFixed(2) }]

  const replaceableIndex = current.findIndex((payment) => !payment.amount || Number(payment.amount) <= 0)
  if (replaceableIndex >= 0) {
    const paidByOthers = current.reduce(
      (sum, payment, index) => sum + (index === replaceableIndex ? 0 : Number(payment.amount) || 0),
      0
    )
    const next = [...current]
    next[replaceableIndex] = { method, amount: Math.max(0, total - paidByOthers).toFixed(2) }
    return next
  }

  const singleFullPayment = current.length === 1 && Math.abs((Number(current[0].amount) || 0) - total) <= 0.005
  if (singleFullPayment) return [{ method, amount: total.toFixed(2) }]

  return [...current, { method, amount: Math.max(0, total - paymentTotal(current)).toFixed(2) }]
}

/** "Preencher restante" numa linha: total menos o que as outras linhas já cobrem. */
export function withRemaining(current: PaymentEntry[], index: number, total: number): PaymentEntry[] {
  const paidByOthers = current.reduce((sum, payment, idx) => sum + (idx === index ? 0 : Number(payment.amount) || 0), 0)
  return current.map((payment, idx) =>
    idx === index ? { ...payment, amount: Math.max(0, total - paidByOthers).toFixed(2) } : payment
  )
}
