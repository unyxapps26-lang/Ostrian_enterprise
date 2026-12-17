// Adicionais e opções do cardápio (products.option_groups). O banco confere tudo de novo
// (supabase/restaurant_options.sql); aqui ficam as regras para a tela avisar antes.

import type { ProductOption, ProductOptionGroup } from "@/types/domain"

export type { ProductOption, ProductOptionGroup }

/** Opção já escolhida, como fica gravada no item da comanda. */
export interface ChosenOption {
  group: string
  name: string
  price: number
}

// ---------------------------------------------------------------- cadastro (formulário)

export interface OptionDraft {
  id: string
  name: string
  price: string
  /** Insumo que o adicional gasta (opcional) e quanto, na unidade do insumo. */
  ingredientId?: string
  amount?: string
}

export interface OptionGroupDraft {
  id: string
  name: string
  required: boolean
  max: string
  options: OptionDraft[]
}

export function newId() {
  return Math.random().toString(36).slice(2, 10)
}

export function emptyGroupDraft(): OptionGroupDraft {
  return { id: newId(), name: "", required: false, max: "1", options: [{ id: newId(), name: "", price: "" }] }
}

export function toGroupDrafts(groups: ProductOptionGroup[] | null | undefined): OptionGroupDraft[] {
  return (groups ?? []).map((group) => ({
    id: group.id,
    name: group.name,
    required: group.min > 0,
    max: String(group.max),
    options: group.options.map((option) => ({
      id: option.id,
      name: option.name,
      price: option.price ? String(option.price).replace(".", ",") : "",
      ingredientId: option.ingredient_id ?? "",
      amount: option.amount ? String(option.amount).replace(".", ",") : "",
    })),
  }))
}

/** Vazio = sem custo extra. Aceita "4,50" e "4.50". */
function parsePrice(value: string) {
  const text = value.trim()
  if (!text) return 0
  const number = Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text)
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : NaN
}

/** Converte o formulário para o formato do banco. Linhas de opção sem nome são ignoradas. */
export function fromGroupDrafts(drafts: OptionGroupDraft[]): { groups: ProductOptionGroup[] } | { error: string } {
  const groups: ProductOptionGroup[] = []
  for (const draft of drafts) {
    const name = draft.name.trim()
    const filled = draft.options.filter((option) => option.name.trim())
    if (!name && filled.length === 0) continue
    if (!name) return { error: "Dê um nome para cada grupo de opções (ex.: Ponto da carne)." }
    if (name.length > 40) return { error: `O nome do grupo "${name}" passa de 40 letras.` }
    if (filled.length === 0) return { error: `Cadastre ao menos uma opção em "${name}".` }
    if (filled.length > 30) return { error: `"${name}" tem mais de 30 opções.` }
    const options: ProductOption[] = []
    for (const option of filled) {
      const optionName = option.name.trim()
      if (optionName.length > 40) return { error: `A opção "${optionName}" passa de 40 letras.` }
      const price = parsePrice(option.price)
      if (!Number.isFinite(price) || price < 0 || price > 9999) {
        return { error: `Preço inválido em "${optionName}".` }
      }
      if (option.ingredientId) {
        const text = (option.amount ?? "").trim()
        const amount = text ? Math.round(Number(text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text) * 10000) / 10000 : 0
        if (!(amount > 0 && amount <= 100)) return { error: `Informe quanto "${optionName}" gasta do insumo.` }
        options.push({ id: option.id, name: optionName, price, ingredient_id: option.ingredientId, amount })
      } else {
        options.push({ id: option.id, name: optionName, price })
      }
    }
    const max = Math.trunc(Number(draft.max))
    if (!Number.isFinite(max) || max < 1) return { error: `Em "${name}", informe até quantas opções o cliente escolhe.` }
    groups.push({ id: draft.id, name, min: draft.required ? 1 : 0, max: Math.min(max, options.length), options })
  }
  if (groups.length > 15) return { error: "No máximo 15 grupos de opções por produto." }
  return { groups }
}

// ---------------------------------------------------------------- comanda (escolha do garçom)

/** Primeiro problema da escolha (para avisar antes de enviar) ou null se está tudo certo. */
export function choiceError(groups: ProductOptionGroup[], chosen: string[]) {
  for (const group of groups) {
    const count = group.options.filter((option) => chosen.includes(option.id)).length
    if (count < group.min) {
      return group.min === 1 ? `Escolha uma opção em "${group.name}".` : `Escolha ${group.min} opções em "${group.name}".`
    }
    if (count > group.max) return `No máximo ${group.max} em "${group.name}".`
  }
  return null
}

/** Marca ou desmarca uma opção. Grupo de escolha única troca a anterior. */
export function toggleChoice(groups: ProductOptionGroup[], chosen: string[], optionId: string) {
  const group = groups.find((g) => g.options.some((option) => option.id === optionId))
  if (!group) return chosen
  if (chosen.includes(optionId)) return chosen.filter((id) => id !== optionId)
  const inGroup = group.options.map((option) => option.id)
  if (group.max === 1) return [...chosen.filter((id) => !inGroup.includes(id)), optionId]
  const count = chosen.filter((id) => inGroup.includes(id)).length
  return count >= group.max ? chosen : [...chosen, optionId]
}

/** Opções escolhidas na ordem do cadastro (a mesma que o banco grava). */
export function chosenOptions(groups: ProductOptionGroup[], chosen: string[]): ChosenOption[] {
  return groups.flatMap((group) =>
    group.options
      .filter((option) => chosen.includes(option.id))
      .map((option) => ({ group: group.name, name: option.name, price: option.price }))
  )
}

export function optionsExtra(options: ChosenOption[]) {
  return options.reduce((sum, option) => sum + Number(option.price || 0), 0)
}

/** "Ao ponto, Bacon" — o que a cozinha precisa ler. */
export function optionsLabel(options: ChosenOption[] | null | undefined) {
  return (options ?? []).map((option) => option.name).join(", ")
}

/** "X-Burguer (Ao ponto, Bacon)", igual ao nome do item na venda. */
export function displayName(name: string, options: ChosenOption[] | null | undefined) {
  const label = optionsLabel(options)
  return label ? `${name} (${label})` : name
}

/** Lê o campo do produto com segurança (pode vir vazio de instalações antigas). */
export function productGroups(product: { option_groups?: unknown } | null | undefined): ProductOptionGroup[] {
  return Array.isArray(product?.option_groups) ? (product.option_groups as ProductOptionGroup[]) : []
}
