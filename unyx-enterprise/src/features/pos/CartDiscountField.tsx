import { forwardRef } from "react"

import { isPercentDiscount } from "@/features/pos/cartDiscount"
import { cn } from "@/lib/utils"

export const CartDiscountField = forwardRef<
  HTMLInputElement,
  {
    value: string
    onChange: (value: string) => void
    inputClassName?: string
    autoFocus?: boolean
  }
>(function CartDiscountField({ value, onChange, inputClassName, autoFocus }, ref) {
  const percent = isPercentDiscount(value)
  const number = value.replace("%", "")

  return (
    <div className="flex items-center gap-1.5">
      <div className="inline-flex rounded-lg border p-0.5 text-xs">
        {[false, true].map((mode) => (
          <button
            key={String(mode)}
            type="button"
            onClick={() => onChange(number ? `${number}${mode ? "%" : ""}` : mode ? "%" : "")}
            className={cn(
              "rounded-md px-2 py-0.5 font-semibold transition-colors",
              percent === mode ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {mode ? "%" : "R$"}
          </button>
        ))}
      </div>
      <input
        ref={ref}
        autoFocus={autoFocus}
        type="number"
        step="0.01"
        min="0"
        max={percent ? "100" : undefined}
        placeholder={percent ? "0" : "0,00"}
        aria-label={percent ? "Desconto na venda (%)" : "Desconto na venda (R$)"}
        className={cn("h-8 w-24 rounded border px-2 text-sm outline-none focus:border-blue-500", inputClassName)}
        value={number}
        onFocus={(event) => event.target.select()}
        onChange={(event) => onChange(`${event.target.value}${percent ? "%" : ""}`)}
      />
    </div>
  )
})
