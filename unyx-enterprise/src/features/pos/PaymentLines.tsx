import type { Ref } from "react"
import { Clock3, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import type { PaymentMethod } from "@/types/domain"

import { paymentMethodOptions, withPaymentMethod, withRemaining, type PaymentEntry } from "./paymentMath"

export function ShortcutKey({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-white px-1.5 font-mono text-[11px] font-semibold leading-none text-slate-900 shadow-sm dark:bg-[color:var(--bg-surface)] dark:text-slate-200">
      {children}
    </kbd>
  )
}

/** Formas de pagamento (com atalhos F1–F6) e as linhas de valor: a mesma peça na venda e na conta da mesa. */
export function PaymentLines({
  payments,
  onChange,
  total,
  firstAmountRef,
}: {
  payments: PaymentEntry[]
  onChange: (next: PaymentEntry[]) => void
  total: number
  firstAmountRef?: Ref<HTMLInputElement>
}) {
  const update = (index: number, patch: Partial<PaymentEntry>) =>
    onChange(payments.map((payment, idx) => (idx === index ? { ...payment, ...patch } : payment)))

  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1">
        {paymentMethodOptions.map((option) => (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onChange(withPaymentMethod(payments, option.value, total))}
          >
            {option.label}
            <ShortcutKey>{option.shortcut}</ShortcutKey>
          </Button>
        ))}
      </div>
      {payments.map((payment, index) => (
        <div key={index} className="grid grid-cols-[1fr_120px_auto_auto] gap-2">
          <Select
            aria-label={`Forma de pagamento ${index + 1}`}
            value={payment.method}
            onValueChange={(value) => update(index, { method: value as PaymentMethod })}
            options={paymentMethodOptions.map((option) => ({ value: option.value, label: option.label }))}
          />
          <Input
            ref={index === 0 ? firstAmountRef : undefined}
            aria-label={`Valor ${index + 1}`}
            type="number"
            step="0.01"
            min="0"
            placeholder="0,00"
            value={payment.amount}
            onChange={(event) => update(index, { amount: event.target.value })}
          />
          <Button
            type="button"
            size="icon"
            variant="outline"
            onClick={() => onChange(withRemaining(payments, index, total))}
            aria-label="Preencher restante"
          >
            <Clock3 className="size-4" />
          </Button>
          {payments.length > 1 ? (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => onChange(payments.filter((_, idx) => idx !== index))}
              aria-label="Remover pagamento"
            >
              <X className="size-4" />
            </Button>
          ) : (
            <span />
          )}
        </div>
      ))}
    </div>
  )
}
