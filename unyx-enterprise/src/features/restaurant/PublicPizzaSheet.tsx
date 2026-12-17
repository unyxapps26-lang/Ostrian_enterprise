import { useMemo, useState } from "react"
import { Check } from "lucide-react"

import { cn } from "@/lib/utils"
import type { PublicMenuItem, PublicPizza } from "@/services/tablesApi"

import { flavorPrice } from "./pizzaMath"
import { buildPizzaLine, money, pricePizza, type CartLine } from "./publicCart"
import { BottomSheet, QtyStepper } from "./PublicMenuOrdering"

/**
 * Cliente monta a pizza pelo celular: tamanho → sabores (até o máximo) → borda.
 * Preço = média dos sabores no tamanho + borda (o banco confere ao enviar).
 */
export function PublicPizzaSheet({
  pizza,
  flavors,
  first,
  onAdd,
  onClose,
}: {
  pizza: PublicPizza
  flavors: PublicMenuItem[]
  first: PublicMenuItem
  onAdd: (line: CartLine) => void
  onClose: () => void
}) {
  // Começa no maior tamanho em que o sabor tocado é feito.
  const initialSize = useMemo(() => {
    const sizes = pizza.sizes.filter((s) => flavorPrice(first, s.id) !== undefined)
    return (sizes[sizes.length - 1] ?? pizza.sizes[0])?.id ?? ""
  }, [pizza.sizes, first])
  const [sizeId, setSizeId] = useState(initialSize)
  const [picked, setPicked] = useState<string[]>(first.sold_out ? [] : [first.id])
  const [crustId, setCrustId] = useState<string | null>(null)
  const [qty, setQty] = useState(1)
  const [notes, setNotes] = useState("")
  const [message, setMessage] = useState<string | null>(null)

  const size = pizza.sizes.find((s) => s.id === sizeId) ?? null
  const max = size?.max_flavors ?? 1
  const crusts = size ? pizza.crusts.filter((c) => c.prices[size.id] != null) : []
  const priced = pricePizza(pizza, flavors, { sizeId, flavorIds: picked, crustId })
  const total = typeof priced === "string" ? null : priced.price * qty

  function chooseSize(id: string) {
    setMessage(null)
    setSizeId(id)
    const next = pizza.sizes.find((s) => s.id === id)
    if (!next) return
    setPicked((prev) =>
      prev.filter((fid) => {
        const f = flavors.find((x) => x.id === fid)
        return f && flavorPrice(f, id) !== undefined
      }).slice(0, next.max_flavors)
    )
    if (crustId && pizza.crusts.find((c) => c.id === crustId)?.prices[id] == null) setCrustId(null)
  }

  function toggle(flavor: PublicMenuItem) {
    setMessage(null)
    if (!size) return
    if (flavor.sold_out) return setMessage(`${flavor.name} esgotou hoje.`)
    if (flavorPrice(flavor, size.id) === undefined) return setMessage(`${flavor.name} não é feita na ${size.name}.`)
    if (picked.includes(flavor.id)) return setPicked(picked.filter((id) => id !== flavor.id))
    if (max === 1) return setPicked([flavor.id])
    if (picked.length >= max) return setMessage(`A ${size.name} aceita até ${max} sabores. Toque num sabor escolhido para tirar.`)
    setPicked([...picked, flavor.id])
  }

  function add() {
    const line = buildPizzaLine(pizza, flavors, { sizeId, flavorIds: picked, crustId }, qty, notes)
    if (typeof line === "string") return setMessage(line)
    onAdd(line)
  }

  return (
    <BottomSheet
      label="Montar pizza"
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {message ? <p className="text-center text-sm font-medium text-red-600">{message}</p> : null}
          <div className="flex items-center gap-3">
            <QtyStepper value={qty} onChange={(v) => setQty(Math.max(1, v))} label="pizza" />
            <button type="button" onClick={add} className="flex h-12 flex-1 items-center justify-between rounded-2xl bg-[var(--m-accent)] px-5 font-bold text-[var(--m-ink)] active:scale-[0.99]">
              <span>Adicionar</span>
              <span className="tabular-nums">{total !== null ? money(total) : ""}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="px-5 pb-6 pt-6">
        <h3 className="pr-10 text-2xl font-bold leading-tight text-stone-900">Monte sua pizza 🍕</h3>
        <p className="mt-1 text-sm text-stone-500">
          {typeof priced === "string" ? "Escolha o tamanho, os sabores e a borda." : priced.name}
        </p>

        <fieldset className="mt-5">
          <legend className="w-full rounded-xl bg-stone-100 px-3 py-2 text-sm font-bold text-stone-800">1. Tamanho</legend>
          <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tamanho da pizza">
            {pizza.sizes.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={s.id === sizeId}
                onClick={() => chooseSize(s.id)}
                className={cn(
                  "rounded-2xl border-2 px-3 py-2.5 text-left transition",
                  s.id === sizeId ? "border-[var(--m-accent)] bg-[var(--m-soft)]" : "border-stone-200"
                )}
              >
                <span className="block font-bold text-stone-900">{s.name}</span>
                <span className="block text-xs text-stone-500">
                  {s.slices} fatias · {s.max_flavors === 1 ? "1 sabor" : `até ${s.max_flavors} sabores`}
                </span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-6">
          <legend className="flex w-full items-baseline justify-between gap-2 rounded-xl bg-stone-100 px-3 py-2">
            <span className="text-sm font-bold text-stone-800">2. Sabores</span>
            <span className="text-xs text-stone-500">
              {picked.length}/{max} {picked.length > 1 ? "· cobra a média" : ""}
            </span>
          </legend>
          <div className="divide-y divide-stone-100">
            {flavors.map((f) => {
              const on = picked.includes(f.id)
              const value = size ? flavorPrice(f, size.id) : undefined
              const off = f.sold_out || value === undefined
              const order = picked.indexOf(f.id)
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  aria-label={`Sabor ${f.name}`}
                  onClick={() => toggle(f)}
                  className={cn("flex w-full items-center gap-3 px-3 py-3 text-left text-[15px]", off && "opacity-50")}
                >
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold",
                      on ? "border-[var(--m-accent)] bg-[var(--m-accent)] text-[var(--m-ink)]" : "border-stone-300"
                    )}
                  >
                    {on ? max > 1 ? order + 1 : <Check className="size-3.5" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-stone-800">{f.name}</span>
                    {f.description ? <span className="line-clamp-1 text-xs text-stone-500">{f.description}</span> : null}
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-stone-600">
                    {f.sold_out ? "Esgotado" : value === undefined ? "Não tem" : money(value)}
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>

        {crusts.length > 0 ? (
          <fieldset className="mt-6">
            <legend className="w-full rounded-xl bg-stone-100 px-3 py-2 text-sm font-bold text-stone-800">3. Borda</legend>
            <div className="divide-y divide-stone-100" role="radiogroup" aria-label="Borda">
              {[{ id: null as string | null, name: "Sem borda", price: 0 }, ...crusts.map((c) => ({ id: c.id, name: c.name, price: size ? c.prices[size.id] : 0 }))].map((c) => (
                <label key={c.id ?? "none"} className="flex cursor-pointer items-center gap-3 px-3 py-3 text-[15px]">
                  <input type="radio" name="crust" checked={crustId === c.id} onChange={() => setCrustId(c.id)} className="size-5 accent-[var(--m-accent)]" />
                  <span className="flex-1 text-stone-800">{c.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-stone-600">{c.price > 0 ? `+ ${money(c.price)}` : ""}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        <label className="mt-6 block">
          <span className="text-sm font-bold text-stone-800">Alguma observação?</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value.slice(0, 140))}
            rows={2}
            placeholder="Ex.: sem cebola, bem assada"
            className="mt-2 w-full resize-none rounded-xl border border-stone-200 px-3 py-2 text-base outline-none focus:border-stone-400"
          />
        </label>
      </div>
    </BottomSheet>
  )
}
