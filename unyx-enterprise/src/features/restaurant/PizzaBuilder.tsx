import { useMemo, useState } from "react"
import { Check, Minus, Pizza, Plus, Search, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import type { PizzaConfig } from "@/services/pizzaApi"
import type { Product } from "@/types/domain"

import { formatBRL } from "../erp/helpers"
import { crustsForSize, flavorPrice, pizzaName, pizzaPrice } from "./pizzaMath"

export interface BuiltPizza {
  sizeId: string
  flavorIds: string[]
  crustId: string | null
  quantity: number
  notes: string
  name: string
  price: number
  crustName: string | null
}

const normalize = (value: string) => value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")

/**
 * Montagem da pizza na comanda: tamanho → sabores (até o máximo do tamanho) → borda.
 * Preço = média dos sabores no tamanho + borda (o banco confere ao enviar).
 */
export function PizzaBuilder({
  config,
  flavors,
  initialFlavorId,
  isSoldOut,
  onAdd,
  onCancel,
}: {
  config: PizzaConfig
  flavors: Product[]
  initialFlavorId: string | null
  isSoldOut: (product: Product) => boolean
  onAdd: (pizza: BuiltPizza) => void
  onCancel: () => void
}) {
  // Começa no maior tamanho em que o sabor tocado é feito (o mais pedido costuma ser o grande).
  const initialSize = useMemo(() => {
    const flavor = flavors.find((f) => f.id === initialFlavorId)
    const sizes = flavor ? config.sizes.filter((s) => flavorPrice(flavor, s.id) !== undefined) : config.sizes
    return (sizes.length > 0 ? sizes[sizes.length - 1] : config.sizes[0])?.id ?? ""
  }, [config.sizes, flavors, initialFlavorId])
  const [sizeId, setSizeId] = useState(initialSize)
  const [picked, setPicked] = useState<string[]>(initialFlavorId ? [initialFlavorId] : [])
  const [crustId, setCrustId] = useState<string | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [notes, setNotes] = useState("")
  const [search, setSearch] = useState("")
  const [error, setError] = useState<string | null>(null)

  const size = config.sizes.find((s) => s.id === sizeId) ?? null
  const crusts = size ? crustsForSize(config, size.id) : []
  const crust = crusts.find((c) => c.id === crustId) ?? null
  const chosen = picked.map((id) => flavors.find((f) => f.id === id)).filter((f): f is Product => Boolean(f))
  const price = size ? pizzaPrice(size, chosen, crust) : null
  const max = size?.max_flavors ?? 1
  const term = normalize(search)
  const list = flavors.filter((f) => !term || normalize(f.name).includes(term))

  function chooseSize(id: string) {
    setError(null)
    setSizeId(id)
    const next = config.sizes.find((s) => s.id === id)
    if (!next) return
    // Ao trocar de tamanho: sai o que não é feito nele e o que passa do máximo; borda sem preço no tamanho também.
    setPicked((prev) => prev.filter((fid) => {
      const f = flavors.find((x) => x.id === fid)
      return f && flavorPrice(f, id) !== undefined
    }).slice(0, next.max_flavors))
    if (crustId && config.crusts.find((c) => c.id === crustId)?.prices[id] == null) setCrustId(null)
  }

  function toggleFlavor(flavor: Product) {
    setError(null)
    if (!size) return setError("Escolha o tamanho.")
    if (isSoldOut(flavor)) return setError(`${flavor.name} está esgotada hoje.`)
    if (flavorPrice(flavor, size.id) === undefined) return setError(`${flavor.name} não é feita na ${size.name}.`)
    setPicked((prev) => {
      if (prev.includes(flavor.id)) return prev.filter((id) => id !== flavor.id)
      if (max === 1) return [flavor.id]
      if (prev.length >= max) {
        setError(`A ${size.name} aceita até ${max} sabores. Tire um para trocar.`)
        return prev
      }
      return [...prev, flavor.id]
    })
  }

  function add() {
    setError(null)
    if (!size) return setError("Escolha o tamanho.")
    if (chosen.length === 0) return setError("Escolha pelo menos um sabor.")
    if (price === null) return setError("Algum sabor ou a borda não é servido neste tamanho.")
    onAdd({
      sizeId: size.id,
      flavorIds: chosen.map((f) => f.id),
      crustId: crust?.id ?? null,
      quantity,
      notes: notes.trim(),
      name: pizzaName(size.name, chosen.map((f) => f.name)) + (crust ? ` · Borda ${crust.name}` : ""),
      price,
      crustName: crust?.name ?? null,
    })
  }

  const fraction = chosen.length > 1 ? `1/${chosen.length} de cada` : null

  return (
    <div className="space-y-3 rounded-xl border-2 border-primary/40 bg-[color:var(--bg-surface)] p-3" role="group" aria-label="Montar pizza">
      <div className="flex items-center gap-2">
        <Pizza className="size-5 text-primary" />
        <span className="flex-1 text-sm font-semibold">Montar pizza</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Fechar montagem da pizza" onClick={onCancel}>
          <X className="size-4" />
        </Button>
      </div>

      <div className="space-y-1">
        <div className="text-xs font-medium text-muted-foreground">1. Tamanho</div>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tamanho da pizza">
          {config.sizes.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={s.id === sizeId}
              onClick={() => chooseSize(s.id)}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-left text-sm transition",
                s.id === sizeId ? "border-primary bg-primary text-primary-foreground shadow-sm" : "hover:bg-muted"
              )}
            >
              <span className="block font-semibold leading-tight">{s.name}</span>
              <span className={cn("block text-[11px]", s.id === sizeId ? "opacity-80" : "text-muted-foreground")}>
                {s.slices} fatias · {s.max_flavors === 1 ? "1 sabor" : `até ${s.max_flavors} sabores`}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            2. Sabores {size ? `(${chosen.length}/${max})` : ""} {fraction ? `· ${fraction} · cobra a média` : ""}
          </span>
          {flavors.length > 8 ? (
            <div className="relative ml-auto w-44">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Buscar sabor" className="h-7 pl-7 text-xs" placeholder="Buscar sabor" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          ) : null}
        </div>
        <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
          {list.map((f) => {
            const on = picked.includes(f.id)
            const value = size ? flavorPrice(f, size.id) : undefined
            const off = value === undefined || isSoldOut(f)
            const order = picked.indexOf(f.id)
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={on}
                aria-label={`Sabor ${f.name}`}
                onClick={() => toggleFlavor(f)}
                className={cn(
                  "relative flex flex-col rounded-lg border px-2 py-1.5 text-left text-sm transition",
                  on ? "border-primary bg-primary/10 ring-1 ring-primary" : off ? "border-dashed text-muted-foreground opacity-60" : "hover:bg-muted"
                )}
              >
                <span className="line-clamp-1 pr-5 font-medium">{f.name}</span>
                <span className="text-xs text-muted-foreground">
                  {isSoldOut(f) ? "Esgotada hoje" : value === undefined ? "Não faz neste tamanho" : formatBRL(value)}
                </span>
                {on ? (
                  <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                    {max > 1 ? order + 1 : <Check className="size-3" />}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-1">
        <div className="text-xs font-medium text-muted-foreground">3. Borda</div>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Borda">
          {[{ id: null as string | null, name: "Sem borda", price: 0 }, ...crusts.map((c) => ({ id: c.id, name: c.name, price: size ? c.prices[size.id] : 0 }))].map(
            (c) => (
              <button
                key={c.id ?? "none"}
                type="button"
                role="radio"
                aria-checked={crustId === c.id}
                onClick={() => setCrustId(c.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition",
                  crustId === c.id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                )}
              >
                {c.name}
                {c.price > 0 ? ` +${formatBRL(c.price)}` : ""}
              </button>
            )
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1">
          <Button type="button" variant="outline" size="icon" aria-label="Menos uma pizza" onClick={() => setQuantity((q) => Math.max(1, q - 1))}>
            <Minus className="size-4" />
          </Button>
          <span className="w-8 text-center text-sm font-semibold tabular-nums" aria-label="Quantidade de pizzas">
            {quantity}
          </span>
          <Button type="button" variant="outline" size="icon" aria-label="Mais uma pizza" onClick={() => setQuantity((q) => Math.min(99, q + 1))}>
            <Plus className="size-4" />
          </Button>
        </div>
        <Input
          aria-label="Observação da pizza"
          className="flex-1"
          placeholder="Obs.: sem cebola, bem assada..."
          maxLength={200}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <Button type="button" onClick={add} disabled={!size || chosen.length === 0} title={chosen.length === 0 ? "Escolha pelo menos um sabor" : undefined}>
          <Plus className="size-4" />
          Adicionar {price !== null ? formatBRL(price * quantity) : ""}
        </Button>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </div>
  )
}
