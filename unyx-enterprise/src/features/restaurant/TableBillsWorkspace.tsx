import { useEffect, useRef, useState, type FormEvent } from "react"
import { Armchair, CreditCard, LockKeyhole, Printer, Receipt, ReceiptText, Split, Users } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useCloseTableOrder, useOpenTableOrders } from "@/hooks/useTables"
import { cn } from "@/lib/utils"
import type { TableOrder } from "@/services/tablesApi"

import { PaymentLines, ShortcutKey } from "../pos/PaymentLines"
import { cashChange, paymentMethodLabel, paymentMethodOptions, paymentTotal, withPaymentMethod, type PaymentEntry } from "../pos/paymentMath"
import { formatBRL, parseDecimal } from "../erp/helpers"
import { FormError } from "../erp/ui"
import { printHtml } from "../frontstore/formPrint"
import { buildBillCheckHtml, buildBillReceiptHtml } from "./billPrint"
import { MoveItemsDialog } from "./MoveItemsDialog"
import { useBillStore } from "./useBillStore"
import { optionsLabel } from "./menuOptions"
import { activeItems, billTotal, elapsedLabel, minutesSince, orderSubtotal, orderTitle, perPerson, serviceFee, splitEvenly } from "./tableMath"

// Aba "Mesas" do PDV: o garçom pede a conta na mesa e ela aparece aqui para o caixa receber.
// Usa o caixa e o operador já liberados no PDV (sem pedir a senha de novo).

const darkInput = "border-gray-700 bg-gray-800 text-white placeholder:text-gray-500"

export interface PdvOperator {
  sessionId: string
  employeeId: string
  password: string
}

export function TableBillsWorkspace({
  branchId,
  operator,
  onUnlock,
  initialOrderId = null,
}: {
  branchId: string
  /** Já abre com esta comanda escolhida (ex.: "Cobrar" na aba Delivery). */
  initialOrderId?: string | null
  /** Caixa e operador liberados no PDV; null enquanto o PDV estiver bloqueado. */
  operator: PdvOperator | null
  onUnlock: () => void
}) {
  const orders = useOpenTableOrders(branchId || null)
  const [selectedId, setSelectedId] = useState<string | null>(initialOrderId)

  const list = (orders.data ?? []).filter((order) => activeItems(order).length > 0)
  const requested = list.filter((order) => order.status === "bill_requested")
  const others = list.filter((order) => order.status !== "bill_requested")
  const selected = list.find((order) => order.id === selectedId) ?? null

  const row = (order: TableOrder) => {
    const on = order.id === selectedId
    return (
      <button
        key={order.id}
        type="button"
        aria-pressed={on}
        onClick={() => setSelectedId(order.id)}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors",
          order.status === "bill_requested" ? "border-amber-600/60 bg-amber-900/25" : "border-gray-800 bg-gray-900",
          on ? "ring-2 ring-blue-500" : "hover:border-gray-600"
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="font-semibold">
            {orderTitle(order)} <span className="font-normal text-gray-400">· comanda {order.code}</span>
          </div>
          <div className="text-xs text-gray-400">
            {order.guests} {order.guests === 1 ? "pessoa" : "pessoas"} · aberta há {elapsedLabel(minutesSince(order.opened_at))}
            {order.opened_by_name ? ` · ${order.opened_by_name}` : ""}
          </div>
        </div>
        <span className="font-semibold tabular-nums">{formatBRL(orderSubtotal(order))}</span>
      </button>
    )
  }

  return (
    <div className="grid min-h-0 flex-1 bg-gray-950 text-white lg:grid-cols-[22rem_minmax(0,1fr)]">
      <aside className="min-h-0 space-y-3 overflow-y-auto border-b border-gray-800 p-3 lg:border-b-0 lg:border-r">
        {orders.isLoading ? (
          <p className="py-6 text-center text-sm text-gray-400">Carregando mesas...</p>
        ) : list.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-400">Nenhuma mesa com consumo em aberto.</p>
        ) : (
          <>
            <section className="space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-amber-300">Conta pedida</div>
              {requested.length === 0 ? <p className="text-sm text-gray-500">Nenhuma mesa pediu a conta ainda.</p> : requested.map(row)}
            </section>
            {others.length > 0 ? (
              <section className="space-y-1.5">
                <div className="text-xs font-semibold uppercase tracking-wide text-gray-400">Outras mesas abertas</div>
                {others.map(row)}
              </section>
            ) : null}
          </>
        )}
      </aside>

      <section className="min-h-0 overflow-y-auto p-4">
        {!selected ? (
          <div className="flex h-full min-h-60 flex-col items-center justify-center gap-2 text-center text-gray-400">
            <Armchair className="size-8" />
            <p className="text-sm">Escolha uma mesa ao lado para receber a conta.</p>
          </div>
        ) : !operator ? (
          <div className="flex h-full min-h-60 flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-gray-300">Libere o PDV com a senha do operador para receber a conta.</p>
            <Button type="button" className="bg-amber-500 text-gray-950 hover:bg-amber-400" onClick={onUnlock}>
              <LockKeyhole className="size-4" />
              Liberar PDV
            </Button>
          </div>
        ) : (
          <BillPanel
            key={selected.id}
            order={selected}
            orders={list}
            operator={operator}
            onSelect={setSelectedId}
            onDone={() => setSelectedId(null)}
          />
        )}
      </section>
    </div>
  )
}

function BillPanel({
  order,
  orders,
  operator,
  onSelect,
  onDone,
}: {
  order: TableOrder
  orders: TableOrder[]
  operator: PdvOperator
  onSelect: (orderId: string) => void
  onDone: () => void
}) {
  const close = useCloseTableOrder()
  const store = useBillStore(order.branch_id)
  const subtotal = orderSubtotal(order)
  const items = activeItems(order)

  // Taxa de serviço só na mesa; balcão e retirada começam sem.
  const [feeText, setFeeText] = useState(order.service_type === "table" ? "10" : "0")
  const [discountText, setDiscountText] = useState("")
  const [people, setPeople] = useState(order.guests)
  const [payOpen, setPayOpen] = useState(false)
  const [payments, setPayments] = useState<PaymentEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [splitting, setSplitting] = useState(false)
  const firstAmountRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  const feePct = feeText.trim() === "" ? 0 : parseDecimal(feeText)
  const discount = discountText.trim() === "" ? 0 : parseDecimal(discountText)
  const fee = serviceFee(subtotal, Number.isFinite(feePct) ? feePct : 0)
  const total = billTotal(subtotal, Number.isFinite(feePct) ? feePct : 0, Number.isFinite(discount) ? discount : 0)
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0)
  const paid = Math.round(paymentTotal(payments) * 100) / 100
  const change = Math.round(cashChange(payments, total) * 100) / 100
  const remaining = Math.max(0, Math.round((total - paid) * 100) / 100)

  const totals = () => ({
    subtotal,
    feePct: Number.isFinite(feePct) ? feePct : 0,
    fee,
    discount: Number.isFinite(discount) ? discount : 0,
    total,
    people,
  })

  function printCheck() {
    printHtml(buildBillCheckHtml(order, totals(), store))
  }

  function openPay() {
    setError(null)
    if (!Number.isFinite(feePct) || feePct < 0 || feePct > 20) return setError("A taxa de serviço vai de 0 a 20%.")
    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal + fee) return setError("Desconto inválido.")
    setPayments(deliveryPreset(order, total))
    setPayOpen(true)
  }

  // Mesmos atalhos da venda: F1–F6 formas, F8 valor, F9 confirma.
  useEffect(() => {
    if (!payOpen) return
    function onKey(event: KeyboardEvent) {
      const option = paymentMethodOptions.find((o) => o.shortcut === event.key)
      if (option) {
        event.preventDefault()
        setPayments((current) => withPaymentMethod(current, option.value, total))
      } else if (event.key === "F8") {
        event.preventDefault()
        firstAmountRef.current?.focus()
        firstAmountRef.current?.select()
      } else if (event.key === "F9") {
        event.preventDefault()
        formRef.current?.requestSubmit()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [payOpen, total])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (payments.some((p) => !Number.isFinite(Number(p.amount)) || Number(p.amount) < 0)) return setError("Confira os valores dos pagamentos.")
    if (remaining > 0.005) return setError(`Pagamento insuficiente. Falta ${formatBRL(remaining)}.`)
    const cashPaid = payments.filter((p) => p.method === "cash").reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    if (change > 0 && cashPaid < change) return setError("Troco só em dinheiro: o valor pago passou do total.")
    let changeLeft = change
    const paidLines = payments
      .filter((p) => Number(p.amount) > 0)
      .map((p) => ({ label: paymentMethodLabel[p.method], amount: Number(p.amount) }))
    try {
      await close.mutateAsync({
        orderId: order.id,
        sessionId: operator.sessionId,
        operatorEmployeeId: operator.employeeId,
        operatorPassword: operator.password,
        serviceFeePct: feePct,
        discountAmount: discount,
        payments: payments
          .filter((p) => Number(p.amount) > 0)
          .map((p) => {
            const amount = Number(p.amount)
            const changeHere = p.method === "cash" ? Math.min(changeLeft, amount) : 0
            changeLeft -= changeHere
            return { method: p.method, amount, change_amount: Math.round(changeHere * 100) / 100 }
          }),
      })
      // Comprovante do pagamento sai na hora, com as formas e o troco.
      printHtml(buildBillReceiptHtml(order, totals(), paidLines, change, store))
      setPayOpen(false)
      onDone()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">
          {orderTitle(order)} <span className="text-sm font-normal text-gray-400">· comanda {order.code}</span>
        </h2>
        {order.status === "bill_requested" ? (
          <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300">Conta pedida</span>
        ) : null}
      </div>

      <div className="divide-y divide-gray-800 rounded-lg border border-gray-800 bg-gray-900 text-sm">
        {items.map((item) => (
          <div key={item.id} className="flex items-start gap-3 px-3 py-1.5">
            <span className="w-8 shrink-0 text-gray-400 tabular-nums">{item.quantity}×</span>
            <div className="min-w-0 flex-1">
              <div>{item.product_name}</div>
              {item.options.length > 0 ? <div className="text-xs text-gray-400">{optionsLabel(item.options)}</div> : null}
            </div>
            <span className="tabular-nums">{formatBRL(item.quantity * item.unit_price)}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2 text-sm">
        <label className="space-y-1">
          <span className="text-xs text-gray-400">Taxa de serviço (%)</span>
          <Input className={darkInput} inputMode="decimal" value={feeText} onChange={(e) => setFeeText(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-gray-400">Desconto (R$)</span>
          <Input className={darkInput} inputMode="decimal" placeholder="0,00" value={discountText} onChange={(e) => setDiscountText(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="text-xs text-gray-400">Dividir por</span>
          <Input
            className={darkInput}
            type="number"
            min={1}
            max={99}
            value={people}
            onChange={(e) => setPeople(Math.max(1, Number(e.target.value) || 1))}
          />
        </label>
      </div>

      <div className="space-y-1 rounded-lg border border-gray-800 bg-gray-900 p-3 text-sm">
        <div className="flex justify-between text-gray-300">
          <span>Consumo</span>
          <span>{formatBRL(subtotal)}</span>
        </div>
        <div className="flex justify-between text-gray-300">
          <span>Taxa de serviço</span>
          <span>{formatBRL(fee)}</span>
        </div>
        {discount > 0 ? (
          <div className="flex justify-between text-gray-300">
            <span>Desconto</span>
            <span>- {formatBRL(discount)}</span>
          </div>
        ) : null}
        <div className="flex justify-between border-t border-gray-800 pt-1 text-xl font-bold">
          <span>Total</span>
          <span>{formatBRL(total)}</span>
        </div>
        {people > 1 ? (
          <div className="flex justify-between text-gray-400">
            <span>Por pessoa ({people})</span>
            <span>{formatBRL(perPerson(total, people))}</span>
          </div>
        ) : null}
      </div>

      {!payOpen ? <FormError message={error} /> : null}
      <div className="flex flex-wrap justify-end gap-2">
        {items.length > 1 ? (
          <Button
            type="button"
            size="lg"
            variant="outline"
            className="mr-auto border-gray-700 bg-gray-900 text-white hover:bg-gray-800"
            onClick={() => setSplitting(true)}
            title="Separa itens numa conta à parte, para cada um pagar o seu"
          >
            <Split className="size-4" />
            Dividir por itens
          </Button>
        ) : null}
        <Button
          type="button"
          size="lg"
          variant="outline"
          className="border-gray-700 bg-gray-900 text-white hover:bg-gray-800"
          onClick={printCheck}
          title="Imprime a conta para o cliente conferir antes de pagar (não é documento fiscal)"
        >
          <Printer className="size-4" />
          Imprimir conferência
        </Button>
        <Button type="button" size="lg" className="bg-green-600 text-white hover:bg-green-500" onClick={openPay}>
          <Receipt className="size-4" />
          Receber {formatBRL(total)}
        </Button>
      </div>

      {splitting ? (
        <MoveItemsDialog
          order={order}
          orders={orders}
          mode="split"
          showValues
          onCancel={() => setSplitting(false)}
          onDone={(created) => {
            setSplitting(false)
            if (created) onSelect(created)
          }}
        />
      ) : null}

      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ReceiptText className="size-5" />
              Pagamento · {orderTitle(order)}
            </DialogTitle>
          </DialogHeader>
          <form ref={formRef} className="space-y-4" onSubmit={(event) => void submit(event)}>
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-xs text-muted-foreground">Itens</div>
                <div className="text-xl font-semibold">{totalUnits}</div>
              </div>
              <div className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-xs text-muted-foreground">Total</div>
                <div className="text-xl font-semibold">{formatBRL(total)}</div>
              </div>
              <div className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-xs text-muted-foreground">Falta</div>
                <div className={remaining > 0.005 ? "text-xl font-semibold text-red-600" : "text-xl font-semibold text-emerald-700 dark:text-emerald-300"}>
                  {formatBRL(remaining)}
                </div>
              </div>
            </div>

            {people > 1 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPayments(splitEvenly(total, people).map((amount) => ({ method: "pix", amount: amount.toFixed(2) })))}
              >
                <Users className="size-4" />
                Dividir em {people} pagamentos iguais
              </Button>
            ) : null}

            <PaymentLines payments={payments} onChange={setPayments} total={total} firstAmountRef={firstAmountRef} />

            <div className="rounded-lg border p-3 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Total pago</span>
                <span className={paid >= total ? "text-emerald-700 dark:text-emerald-300" : "text-red-600"}>{formatBRL(paid)}</span>
              </div>
              {change > 0 ? (
                <div className="flex justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                  <span>Troco</span>
                  <span>{formatBRL(change)}</span>
                </div>
              ) : null}
              {remaining > 0.005 ? (
                <div className="flex justify-between font-semibold text-red-600">
                  <span>Falta pagar</span>
                  <span>{formatBRL(remaining)}</span>
                </div>
              ) : null}
            </div>

            <FormError message={error} />

            <DialogFooter>
              <Button type="submit" disabled={close.isPending}>
                <CreditCard className="size-4" />
                {close.isPending ? "Fechando..." : "Confirmar pagamento"}
                <ShortcutKey>F9</ShortcutKey>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Delivery: já abre o pagamento na forma combinada com o cliente (dinheiro com o valor do troco). */
function deliveryPreset(order: TableOrder, total: number): PaymentEntry[] {
  if (order.service_type !== "delivery") return []
  const method = ({ cash: "cash", pix: "pix", credit: "credit_card", debit: "debit_card" } as const)[
    order.delivery_payment as "cash" | "pix" | "credit" | "debit"
  ]
  if (!method) return []
  if (method === "cash" && order.delivery_change_for && order.delivery_change_for > total) {
    return [{ method, amount: order.delivery_change_for.toFixed(2) }]
  }
  return withPaymentMethod([], method, total)
}
