import { useState } from "react"
import type { FormEvent } from "react"
import { Minus, Plus, ShoppingCart } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { formatCurrency } from "@/lib/format"

export type ProductOptions = {
  quantity: number
  discount: number
  notes: string
}

export type ProductOptionsTarget = {
  key: string
  name: string
  category: string
  unit: string
  unit_price: number
  allow_fractional_quantity: boolean
}

const SUGGESTED_NOTES = ["Sem cebola", "Sem sal", "Bem passado", "Ao ponto", "Mal passado", "Para viagem"]

// Escolhe quantidade, desconto e observação antes do produto entrar no carrinho.
export function ProductOptionsDialog({
  target,
  showNotes,
  onClose,
  onAdd,
}: {
  target: ProductOptionsTarget | null
  showNotes: boolean
  onClose: () => void
  onAdd: (options: ProductOptions) => void
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        {target ? <ProductOptionsForm key={target.key} target={target} showNotes={showNotes} onClose={onClose} onAdd={onAdd} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function ProductOptionsForm({
  target,
  showNotes,
  onClose,
  onAdd,
}: {
  target: ProductOptionsTarget
  showNotes: boolean
  onClose: () => void
  onAdd: (options: ProductOptions) => void
}) {
  const fractional = target.allow_fractional_quantity
  const step = fractional ? 0.001 : 1
  const [quantityText, setQuantityText] = useState("1")
  const [discountText, setDiscountText] = useState("")
  const [discountMode, setDiscountMode] = useState<"value" | "percent">("value")
  const [notes, setNotes] = useState("")

  const quantity = fractional
    ? Math.max(step, Number(quantityText.replace(",", ".")) || step)
    : Math.max(1, Math.round(Number(quantityText) || 1))
  const gross = quantity * target.unit_price
  const discountInput = Math.max(0, Number(discountText.replace(",", ".")) || 0)
  const discount = Math.min(gross, discountMode === "percent" ? (gross * Math.min(discountInput, 100)) / 100 : discountInput)
  const total = Math.max(0, gross - discount)

  function changeQuantity(delta: number) {
    const next = Math.max(fractional ? step : 1, quantity + delta)
    setQuantityText(String(fractional ? Number(next.toFixed(3)) : next))
  }

  function toggleNote(note: string) {
    const parts = notes
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
    const exists = parts.some((part) => part.toLowerCase() === note.toLowerCase())
    setNotes((exists ? parts.filter((part) => part.toLowerCase() !== note.toLowerCase()) : [...parts, note]).join(", "))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    onAdd({ quantity, discount: Math.round(discount * 100) / 100, notes: notes.trim() })
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{target.name}</DialogTitle>
        <div className="text-sm text-muted-foreground">
          {target.category} · {formatCurrency(target.unit_price)} / {target.unit}
        </div>
      </DialogHeader>

      <div className="space-y-1.5">
        <span className="text-sm font-medium">Quantidade</span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon" onClick={() => changeQuantity(-1)} aria-label="Diminuir quantidade">
            <Minus className="size-4" />
          </Button>
          <Input
            autoFocus
            type="number"
            min={fractional ? "0.001" : "1"}
            step={fractional ? "0.001" : "1"}
            className="w-24 text-center text-base font-semibold"
            value={quantityText}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setQuantityText(event.target.value)}
            aria-label="Quantidade"
          />
          <Button type="button" variant="outline" size="icon" onClick={() => changeQuantity(1)} aria-label="Aumentar quantidade">
            <Plus className="size-4" />
          </Button>
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="text-sm font-medium">Desconto</span>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border p-0.5 text-sm">
            {(["value", "percent"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDiscountMode(mode)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  discountMode === mode ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {mode === "value" ? "R$" : "%"}
              </button>
            ))}
          </div>
          <Input
            type="number"
            min="0"
            step="0.01"
            max={discountMode === "percent" ? "100" : undefined}
            className="w-32"
            placeholder={discountMode === "percent" ? "0 %" : "0,00"}
            value={discountText}
            onChange={(event) => setDiscountText(event.target.value)}
            aria-label="Desconto"
          />
          {discount > 0 ? <span className="text-sm text-muted-foreground">− {formatCurrency(discount)}</span> : null}
        </div>
      </div>

      {showNotes ? (
        <div className="space-y-1.5">
          <span className="text-sm font-medium">Observação</span>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_NOTES.map((note) => {
              const active = notes.toLowerCase().split(",").some((part) => part.trim() === note.toLowerCase())
              return (
                <button
                  key={note}
                  type="button"
                  onClick={() => toggleNote(note)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                  }`}
                >
                  {note}
                </button>
              )
            })}
          </div>
          <Input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Sem cebola, ponto da carne..." />
        </div>
      ) : null}

      <DialogFooter className="items-center sm:justify-between">
        <div className="text-lg font-black">{formatCurrency(total)}</div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit">
            <ShoppingCart className="size-4" />
            Adicionar
          </Button>
        </div>
      </DialogFooter>
    </form>
  )
}
