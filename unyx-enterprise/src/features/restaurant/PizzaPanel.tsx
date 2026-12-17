import { useState } from "react"
import { ArrowDown, ArrowUp, Pencil, Pizza, Plus, Save, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { usePizzaConfig, useSavePizzaConfig } from "@/hooks/usePizza"
import { cn } from "@/lib/utils"
import type { PizzaConfig } from "@/services/pizzaApi"
import type { Product } from "@/types/domain"

import { formatBRL, parseDecimal } from "../erp/helpers"
import { EntityPicker } from "../erp/ui"
import { flavorPrice, isPizzaFlavor } from "./pizzaMath"

interface SizeDraft {
  key: string
  id: string | null
  name: string
  slices: string
  max_flavors: string
  recipe_factor: string
}

interface CrustDraft {
  key: string
  id: string | null
  name: string
  /** Preço por chave de tamanho (key do SizeDraft); vazio = não serve. */
  prices: Record<string, string>
  /** Recheio da borda (baixa no estoque ao fechar a conta) e quanto vai por tamanho. */
  ingredientId: string
  amounts: Record<string, string>
}

const STARTER: Array<Omit<SizeDraft, "key" | "id">> = [
  { name: "Broto", slices: "4", max_flavors: "1", recipe_factor: "0,4" },
  { name: "Média", slices: "6", max_flavors: "2", recipe_factor: "0,7" },
  { name: "Grande", slices: "8", max_flavors: "2", recipe_factor: "1" },
  { name: "Família", slices: "12", max_flavors: "3", recipe_factor: "1,4" },
]

const newKey = () => Math.random().toString(36).slice(2, 10)
const decimalText = (value: number) => String(value).replace(".", ",")

function toDrafts(config: PizzaConfig): { sizes: SizeDraft[]; crusts: CrustDraft[] } {
  const sizes = config.sizes.map((s) => ({
    key: s.id,
    id: s.id,
    name: s.name,
    slices: String(s.slices),
    max_flavors: String(s.max_flavors),
    recipe_factor: decimalText(s.recipe_factor),
  }))
  const crusts = config.crusts.map((c) => ({
    key: c.id,
    id: c.id,
    name: c.name,
    prices: Object.fromEntries(Object.entries(c.prices).map(([k, v]) => [k, decimalText(v)])),
    ingredientId: c.ingredient_id ?? "",
    amounts: Object.fromEntries(Object.entries(c.amounts ?? {}).map(([k, v]) => [k, decimalText(v)])),
  }))
  return { sizes, crusts }
}

/**
 * Aba Pizzas do Cardápio: tamanhos (fatias, sabores, fator da ficha), bordas com preço por tamanho
 * e a tabela de preços dos sabores.
 */
export function PizzaPanel({
  flavors,
  onCreateFlavor,
  onEditFlavor,
}: {
  flavors: Product[]
  onCreateFlavor: () => void
  onEditFlavor: (product: Product) => void
}) {
  const config = usePizzaConfig()
  const save = useSavePizzaConfig()
  const [draft, setDraft] = useState<{ sizes: SizeDraft[]; crusts: CrustDraft[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (config.isLoading) return <p className="py-6 text-center text-sm text-muted-foreground">Carregando pizzaria...</p>
  if (config.data === null) {
    return (
      <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        A pizzaria ainda não foi liberada no banco: rode o script <b>restaurant_pizza.sql</b> no Supabase.
      </div>
    )
  }
  if (config.isError || !config.data) {
    return <p className="py-6 text-center text-sm text-red-600">{(config.error as Error | null)?.message ?? "Erro ao carregar."}</p>
  }

  const saved = config.data
  const editing = draft !== null
  const pizzaFlavors = flavors.filter(isPizzaFlavor).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))

  function start() {
    setError(null)
    const current = toDrafts(saved)
    setDraft(
      current.sizes.length > 0
        ? current
        : { sizes: STARTER.map((s) => ({ ...s, key: newKey(), id: null })), crusts: current.crusts }
    )
  }

  function patchSize(key: string, values: Partial<SizeDraft>) {
    setDraft((d) => d && { ...d, sizes: d.sizes.map((s) => (s.key === key ? { ...s, ...values } : s)) })
  }

  function moveSize(index: number, delta: number) {
    setDraft((d) => {
      if (!d) return d
      const next = [...d.sizes]
      const target = index + delta
      if (target < 0 || target >= next.length) return d
      ;[next[index], next[target]] = [next[target], next[index]]
      return { ...d, sizes: next }
    })
  }

  function patchCrust(key: string, values: Partial<CrustDraft>) {
    setDraft((d) => d && { ...d, crusts: d.crusts.map((c) => (c.key === key ? { ...c, ...values } : c)) })
  }

  async function submit() {
    if (!draft) return
    setError(null)
    const sizes = []
    for (const s of draft.sizes) {
      const name = s.name.trim()
      const slices = Math.round(parseDecimal(s.slices))
      const maxFlavors = Math.round(parseDecimal(s.max_flavors))
      const factor = parseDecimal(s.recipe_factor)
      if (!name) return setError("Dê um nome para cada tamanho.")
      if (!(slices >= 1 && slices <= 32)) return setError(`${name}: fatias de 1 a 32.`)
      if (!(maxFlavors >= 1 && maxFlavors <= 4)) return setError(`${name}: de 1 a 4 sabores.`)
      if (!(factor > 0 && factor <= 5)) return setError(`${name}: fator da ficha entre 0,1 e 5.`)
      sizes.push({ id: s.id, name, slices, max_flavors: maxFlavors, recipe_factor: factor })
    }
    if (sizes.length === 0) return setError("Cadastre pelo menos um tamanho.")
    // Tamanho novo ainda não tem id: a borda aponta para ele por "new:<posição>".
    const ref = new Map(draft.sizes.map((s, index) => [s.key, s.id ?? `new:${index}`]))
    const crusts = []
    for (const c of draft.crusts) {
      const name = c.name.trim()
      if (!name) return setError("Dê um nome para cada borda.")
      const prices: Record<string, number> = {}
      for (const [key, text] of Object.entries(c.prices)) {
        if (!text.trim() || !ref.has(key)) continue
        const value = parseDecimal(text)
        if (!(value >= 0 && value <= 999)) return setError(`${name}: preço inválido.`)
        prices[ref.get(key) as string] = value
      }
      if (Object.keys(prices).length === 0) return setError(`${name}: informe o preço em pelo menos um tamanho.`)
      const amounts: Record<string, number> = {}
      if (c.ingredientId) {
        for (const [key, text] of Object.entries(c.amounts)) {
          if (!text.trim() || !ref.has(key)) continue
          const value = parseDecimal(text)
          if (!(value > 0 && value <= 100)) return setError(`${name}: quantidade de recheio inválida.`)
          amounts[ref.get(key) as string] = value
        }
      }
      crusts.push({ id: c.id, name, prices, ingredient_id: c.ingredientId || null, amounts })
    }
    try {
      await save.mutateAsync({ sizes, crusts })
      toast.success("Pizzaria atualizada.")
      setDraft(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const sizes = editing ? draft.sizes : toDrafts(saved).sizes
  const crusts = editing ? draft.crusts : toDrafts(saved).crusts
  // Recheio da borda: insumos e preparos (fora do cardápio).
  const ingredients = flavors.filter((p) => p.menu_item === false && p.active !== false)

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-xl border bg-[color:var(--bg-surface)] p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex flex-1 items-center gap-2 text-sm font-semibold">
            <Pizza className="size-4" />
            Tamanhos e bordas
          </h3>
          {editing ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => setDraft(null)}>
                Cancelar
              </Button>
              <Button type="button" size="sm" disabled={save.isPending} onClick={() => void submit()}>
                <Save className="size-4" />
                {save.isPending ? "Salvando..." : "Salvar"}
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={start}>
              <Pencil className="size-4" />
              {saved.sizes.length ? "Editar" : "Configurar tamanhos"}
            </Button>
          )}
        </div>

        {sizes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum tamanho ainda. Toque em <b>Configurar tamanhos</b>: já vem com Broto, Média, Grande e Família para você ajustar.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Tamanho</th>
                  <th className="px-2 py-1.5 text-left font-medium">Fatias</th>
                  <th className="px-2 py-1.5 text-left font-medium" title="Quantos sabores cabem: 2 = meio a meio">
                    Até quantos sabores
                  </th>
                  <th
                    className="px-2 py-1.5 text-left font-medium"
                    title="Quanto da ficha técnica do sabor vai neste tamanho. Cadastre a ficha no tamanho de fator 1."
                  >
                    Fator da ficha
                  </th>
                  {editing ? <th className="w-24" /> : null}
                </tr>
              </thead>
              <tbody className="divide-y">
                {sizes.map((s, index) => (
                  <tr key={s.key}>
                    {editing ? (
                      <>
                        <td className="px-2 py-1">
                          <Input aria-label="Nome do tamanho" value={s.name} maxLength={30} onChange={(e) => patchSize(s.key, { name: e.target.value })} />
                        </td>
                        <td className="px-2 py-1">
                          <Input aria-label={`Fatias ${s.name}`} className="w-20" inputMode="numeric" value={s.slices} onChange={(e) => patchSize(s.key, { slices: e.target.value })} />
                        </td>
                        <td className="px-2 py-1">
                          <Input aria-label={`Sabores ${s.name}`} className="w-20" inputMode="numeric" value={s.max_flavors} onChange={(e) => patchSize(s.key, { max_flavors: e.target.value })} />
                        </td>
                        <td className="px-2 py-1">
                          <Input aria-label={`Fator ${s.name}`} className="w-20" inputMode="decimal" value={s.recipe_factor} onChange={(e) => patchSize(s.key, { recipe_factor: e.target.value })} />
                        </td>
                        <td className="px-1 py-1 text-right">
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Subir ${s.name}`} disabled={index === 0} onClick={() => moveSize(index, -1)}>
                            <ArrowUp className="size-4" />
                          </Button>
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Descer ${s.name}`} disabled={index === sizes.length - 1} onClick={() => moveSize(index, 1)}>
                            <ArrowDown className="size-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remover ${s.name}`}
                            onClick={() => setDraft((d) => d && { ...d, sizes: d.sizes.filter((x) => x.key !== s.key) })}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-2 py-1.5 font-medium">{s.name}</td>
                        <td className="px-2 py-1.5">{s.slices}</td>
                        <td className="px-2 py-1.5">{s.max_flavors === "1" ? "Inteira" : `Até ${s.max_flavors}`}</td>
                        <td className="px-2 py-1.5">× {s.recipe_factor}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {editing ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={draft.sizes.length >= 8}
            title={draft.sizes.length >= 8 ? "No máximo 8 tamanhos" : undefined}
            onClick={() =>
              setDraft((d) => d && { ...d, sizes: [...d.sizes, { key: newKey(), id: null, name: "", slices: "8", max_flavors: "2", recipe_factor: "1" }] })
            }
          >
            <Plus className="size-4" />
            Tamanho
          </Button>
        ) : null}

        <div className="space-y-2 border-t pt-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bordas (preço por tamanho)</h4>
          {crusts.length === 0 && !editing ? (
            <p className="text-sm text-muted-foreground">Sem bordas recheadas. Em Editar você cadastra (Catupiry, Cheddar, Chocolate...).</p>
          ) : null}
          {crusts.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[34rem] text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1.5 text-left font-medium">Borda</th>
                    {sizes.map((s) => (
                      <th key={s.key} className="px-2 py-1.5 text-left font-medium">
                        {s.name || "Novo"}
                      </th>
                    ))}
                    {editing ? <th className="w-10" /> : null}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {crusts.flatMap((c) => [
                    <tr key={c.key}>
                      <td className="px-2 py-1">
                        {editing ? (
                          <Input aria-label="Nome da borda" value={c.name} maxLength={40} onChange={(e) => patchCrust(c.key, { name: e.target.value })} />
                        ) : (
                          <span className="font-medium">{c.name}</span>
                        )}
                      </td>
                      {sizes.map((s) => (
                        <td key={s.key} className="px-2 py-1">
                          {editing ? (
                            <Input
                              aria-label={`Borda ${c.name} ${s.name}`}
                              className="w-24"
                              inputMode="decimal"
                              placeholder="não serve"
                              value={c.prices[s.key] ?? ""}
                              onChange={(e) => patchCrust(c.key, { prices: { ...c.prices, [s.key]: e.target.value } })}
                            />
                          ) : c.prices[s.key] != null ? (
                            `+ ${formatBRL(parseDecimal(c.prices[s.key]))}`
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      ))}
                      {editing ? (
                        <td className="px-1 py-1 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remover borda ${c.name}`}
                            onClick={() => setDraft((d) => d && { ...d, crusts: d.crusts.filter((x) => x.key !== c.key) })}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </td>
                      ) : null}
                    </tr>,
                    <CrustFillingRow
                      key={`${c.key}-fill`}
                      crust={c}
                      sizes={sizes}
                      editing={editing}
                      ingredients={ingredients}
                      onChange={(values) => patchCrust(c.key, values)}
                    />,
                  ])}
                </tbody>
              </table>
            </div>
          ) : null}
          {editing ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDraft((d) => d && { ...d, crusts: [...d.crusts, { key: newKey(), id: null, name: "", prices: {}, ingredientId: "", amounts: {} }] })}
            >
              <Plus className="size-4" />
              Borda
            </Button>
          ) : null}
        </div>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </section>

      <section className="space-y-3 rounded-xl border bg-[color:var(--bg-surface)] p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex-1 text-sm font-semibold">Sabores ({pizzaFlavors.length})</h3>
          <Button
            type="button"
            size="sm"
            disabled={saved.sizes.length === 0}
            title={saved.sizes.length === 0 ? "Configure os tamanhos primeiro" : undefined}
            onClick={onCreateFlavor}
          >
            <Plus className="size-4" />
            Novo sabor
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Meio a meio cobra a <b>média</b> dos sabores no tamanho, mais a borda. A ficha técnica de cada sabor é a da pizza de fator 1; nos
          outros tamanhos vale o fator, e no meio a meio cada sabor entra com a sua fração.
        </p>
        {saved.sizes.length === 0 ? null : pizzaFlavors.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Nenhum sabor ainda. Cadastre Calabresa, Marguerita...</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[30rem] text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Sabor</th>
                  {saved.sizes.map((s) => (
                    <th key={s.id} className="px-2 py-1.5 text-right font-medium">
                      {s.name}
                    </th>
                  ))}
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {pizzaFlavors.map((f) => (
                  <tr key={f.id} className={cn(!f.active && "opacity-60")}>
                    <td className="px-2 py-1.5">
                      <div className="font-medium">{f.name}</div>
                      {f.description ? <div className="line-clamp-1 text-xs text-muted-foreground">{f.description}</div> : null}
                    </td>
                    {saved.sizes.map((s) => {
                      const price = flavorPrice(f, s.id)
                      return (
                        <td key={s.id} className="px-2 py-1.5 text-right tabular-nums">
                          {price === undefined ? <span className="text-muted-foreground">—</span> : formatBRL(price)}
                        </td>
                      )
                    })}
                    <td className="px-1 py-1 text-right">
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Editar ${f.name}`} onClick={() => onEditFlavor(f)}>
                        <Pencil className="size-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

/** Linha do recheio da borda: insumo e quanto vai em cada tamanho (baixa no estoque ao fechar a conta). */
function CrustFillingRow({
  crust,
  sizes,
  editing,
  ingredients,
  onChange,
}: {
  crust: CrustDraft
  sizes: SizeDraft[]
  editing: boolean
  ingredients: Product[]
  onChange: (values: Partial<CrustDraft>) => void
}) {
  const ingredient = ingredients.find((p) => p.id === crust.ingredientId) ?? null
  if (!editing && !ingredient) return null
  return (
    <tr className="bg-muted/20 text-xs">
      <td className="px-2 py-1 text-muted-foreground">
        {editing ? (
          <EntityPicker
            items={ingredients.map((p) => ({ id: p.id, label: p.name, hint: p.unit }))}
            value={crust.ingredientId}
            onChange={(id) => onChange({ ingredientId: id })}
            placeholder="Recheio (insumo)"
          />
        ) : (
          <>Recheio: {ingredient?.name}</>
        )}
      </td>
      {sizes.map((s) => (
        <td key={s.key} className="px-2 py-1 text-muted-foreground">
          {editing ? (
            ingredient ? (
              <label className="flex items-center gap-1">
                <Input
                  aria-label={`Recheio ${crust.name} ${s.name}`}
                  className="h-7 w-20 text-xs"
                  inputMode="decimal"
                  placeholder="0"
                  value={crust.amounts[s.key] ?? ""}
                  onChange={(e) => onChange({ amounts: { ...crust.amounts, [s.key]: e.target.value } })}
                />
                {ingredient.unit}
              </label>
            ) : null
          ) : crust.amounts[s.key] ? (
            `${crust.amounts[s.key]} ${ingredient?.unit ?? ""}`
          ) : (
            "—"
          )}
        </td>
      ))}
      {editing ? <td /> : null}
    </tr>
  )
}
