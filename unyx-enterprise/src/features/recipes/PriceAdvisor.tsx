import { useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { formatBRL } from "../erp/helpers"
import { suggestedPrice } from "./recipeDraft"
import { cmvTone, dishMargin } from "./recipeMath"

const TARGETS = [25, 30, 35] as const

const toneText = {
  success: "text-emerald-700 dark:text-emerald-300",
  warning: "text-amber-700 dark:text-amber-300",
  danger: "text-red-700 dark:text-red-300",
  "": "",
} as const

const pct = (value: number | null) => (value == null ? "-" : `${value.toFixed(1).replace(".", ",")}%`)

/**
 * Custo da porção x preço de venda: CMV, margem e preço sugerido para o CMV alvo.
 * Com onUsePrice, o botão "Usar" preenche o preço.
 */
export function PriceAdvisor({
  portionCost,
  price,
  onUsePrice,
  priceInput,
  label = "Preço de venda",
}: {
  portionCost: number
  price: number
  onUsePrice?: (price: number) => void
  /** Campo de preço editável no lugar do valor fixo. */
  priceInput?: ReactNode
  label?: string
}) {
  const [target, setTarget] = useState<number>(30)
  const margin = dishMargin(price, portionCost)
  const suggestion = suggestedPrice(portionCost, target)

  return (
    <div className="space-y-2 rounded-lg border bg-[color:var(--bg-surface-soft)] p-3 text-sm" role="group" aria-label="Preço e CMV">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div>
          <div className="text-[11px] text-muted-foreground">Custo por porção</div>
          <div className="font-semibold tabular-nums">{formatBRL(portionCost)}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">{label}</div>
          {priceInput ?? <div className="font-semibold tabular-nums">{price > 0 ? formatBRL(price) : "-"}</div>}
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">CMV</div>
          <div className={cn("font-semibold tabular-nums", toneText[cmvTone(margin.cmvPct)])} aria-label="CMV">
            {pct(margin.cmvPct)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Margem por porção</div>
          <div className="font-semibold tabular-nums">{price > 0 ? formatBRL(margin.margin) : "-"}</div>
        </div>
      </div>
      {portionCost > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t pt-2 text-xs">
          <span className="text-muted-foreground">CMV alvo</span>
          {TARGETS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={target === value}
              onClick={() => setTarget(value)}
              className={cn(
                "rounded-full border px-2 py-0.5",
                target === value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
              )}
            >
              {value}%
            </button>
          ))}
          <span className="ml-1">
            Preço sugerido: <strong className="tabular-nums">{formatBRL(suggestion)}</strong>
          </span>
          {onUsePrice && suggestion ? (
            <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => onUsePrice(suggestion)}>
              Usar
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="border-t pt-2 text-xs text-muted-foreground">Com os ingredientes e seus custos, aparece o preço sugerido pelo CMV.</p>
      )}
    </div>
  )
}
