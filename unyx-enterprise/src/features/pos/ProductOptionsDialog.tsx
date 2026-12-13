import { useState } from "react"
import type { FormEvent } from "react"
import { Check, Minus, Plus, ShoppingCart } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { formatCurrency } from "@/lib/format"

export type ProductOptions = {
  quantity: number
  discount: number
  notes: string
  unit_price: number
}

export type ProductOptionsTarget = {
  key: string
  name: string
  category: string
  unit: string
  unit_price: number
  allow_fractional_quantity: boolean
  /** Preenchido ao editar um item que já está no carrinho. */
  initial?: Omit<ProductOptions, "unit_price">
  /** Campo que recebe o foco ao abrir (F4 quantidade, F5 desconto). */
  focus?: "quantity" | "discount"
}

const SUGGESTED_NOTES = ["Sem cebola", "Sem sal", "Bem passado", "Ao ponto", "Mal passado", "Para viagem"]

// Escolhe quantidade, desconto e observação antes do produto entrar no carrinho,
// e edita depois um item que já está lá.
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
  const editing = Boolean(target.initial)
  const [quantityText, setQuantityText] = useState(String(target.initial?.quantity ?? 1))
  const [discountText, setDiscountText] = useState(target.initial?.discount ? String(target.initial.discount) : "")
  const [discountMode, setDiscountMode] = useState<"value" | "percent">("value")
  const [notes, setNotes] = useState(target.initial?.notes ?? "")
  const [priceText, setPriceText] = useState(String(target.unit_price))
  const unitPrice = editing ? Math.max(0, Number(priceText.replace(",", ".")) || 0) : target.unit_price

  const quantity = fractional
    ? Math.max(step, Number(quantityText.replace(",", ".")) || step)
    : Math.max(1, Math.round(Number(quantityText) || 1))
  const gross = quantity * unitPrice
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
    onAdd({ quantity, discount: Math.round(discount * 100) / 100, notes: notes.trim(), unit_price: unitPrice })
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
            autoFocus={target.focus !== "discount"}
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
            autoFocus={target.focus === "discount"}
            onFocus={(event) => event.target.select()}
            className="w-32"
            placeholder={discountMode === "percent" ? "0 %" : "0,00"}
            value={discountText}
            onChange={(event) => setDiscountText(event.target.value)}
            aria-label="Desconto"
          />
          {discount > 0 ? <span className="text-sm text-muted-foreground">− {formatCurrency(discount)}</span> : null}
        </div>
      </div>

      {editing ? (
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Preço unitário (R$)</span>
          <Input
            type="number"
            min="0"
            step="0.01"
            className="w-32"
            value={priceText}
            onChange={(event) => setPriceText(event.target.value)}
          />
        </label>
      ) : null}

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
            {editing ? <Check className="size-4" /> : <ShoppingCart className="size-4" />}
            {editing ? "Salvar" : "Adicionar"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  )
}
