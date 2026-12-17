import { useEffect, useMemo, useState } from "react"
import { ArrowRightLeft, BellRing, Check, ChefHat, Combine, GlassWater, ListChecks, Minus, Plus, Printer, Search, Send, Split, Trash2, Undo2, Wallet, X } from "lucide-react"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useAddTableOrderPizzas, usePizzaConfig } from "@/hooks/usePizza"
import { useProductCategories, useProducts } from "@/hooks/useUnyxData"
import {
  useAddTableOrderItems,
  useCancelTableItem,
  useCancelTableOrder,
  useSetTableItemStatus,
  useUpdateTableOrder,
} from "@/hooks/useTables"
import { canAccessUser } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import type { RestaurantTable, TableItemStatus, TableOrder, TableOrderItem } from "@/services/tablesApi"

import { formatBRL, parseDecimal } from "../erp/helpers"
import { Field, FormError } from "../erp/ui"
import {
  choiceError,
  chosenOptions,
  displayName,
  optionsExtra,
  optionsLabel,
  productGroups,
  toggleChoice,
} from "./menuOptions"
import { printHtml } from "../frontstore/formPrint"
import { buildBillCheckHtml } from "./billPrint"
import { isSoldOutToday, todayInSaoPaulo } from "./menuView"
import { MoveItemsDialog, type MoveMode } from "./MoveItemsDialog"
import { PizzaBuilder, type BuiltPizza } from "./PizzaBuilder"
import { flavorFromPrice, isPizzaFlavor, pizzaReady } from "./pizzaMath"
import { loadDraft, saveDraft, type DraftItem } from "./tableDraft"
import { useBillStore } from "./useBillStore"
import { activeItems, elapsedLabel, minutesSince, orderSubtotal, orderTitle, serviceFee } from "./tableMath"

const STATUS_LABEL: Record<TableItemStatus, string> = {
  pending: "Aguardando",
  preparing: "Preparando",
  ready: "Pronto",
  delivered: "Entregue",
  cancelled: "Cancelado",
}

const STATUS_CLASS: Record<TableItemStatus, string> = {
  pending: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  preparing: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
  ready: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200",
  delivered: "bg-slate-50 text-slate-500 dark:bg-slate-900 dark:text-slate-400",
  cancelled: "bg-red-50 text-red-700 line-through dark:bg-red-500/10 dark:text-red-300",
}

type Draft = DraftItem

const sectionOf = (product: { category?: string | null }) => product.category?.trim() || "Outros"

/** Minúsculas e sem acento, para a busca do cardápio. */
const normalizeText = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")

// ================================================================ comanda

export type TableDialogMode = "order" | "details"

export function TableOrderDialog({
  order,
  tables,
  busyTableIds,
  initialMode = "details",
  orders = [],
  onSwitchOrder,
  onClose,
}: {
  order: TableOrder
  tables: RestaurantTable[]
  /** Comandas abertas da filial: destino ao transferir ou juntar. */
  orders?: TableOrder[]
  /** Depois de dividir ou juntar, abre a comanda que ficou (ou fecha, com null). */
  onSwitchOrder?: (orderId: string | null) => void
  busyTableIds: Set<string>
  /** "order": abre no cardápio para lançar; "details": o que já foi pedido e as ações da mesa. */
  initialMode?: TableDialogMode
  onClose: () => void
}) {
  const { profile } = useAuth()
  const products = useProducts(order.branch_id)
  const categories = useProductCategories(order.branch_id)
  const addItems = useAddTableOrderItems()
  const setStatus = useSetTableItemStatus()
  const cancelItem = useCancelTableItem()
  const updateOrder = useUpdateTableOrder()
  const cancelOrder = useCancelTableOrder()
  const pizzaConfig = usePizzaConfig()
  const addPizzas = useAddTableOrderPizzas()
  const pizzas = pizzaReady(pizzaConfig.data) ? pizzaConfig.data : null
  // Montagem de pizza aberta: guarda o sabor tocado (e uma chave para recomeçar do zero).
  const [building, setBuilding] = useState<{ flavorId: string | null; key: number } | null>(null)

  const [mode, setMode] = useState<TableDialogMode>(initialMode)
  const [productId, setProductId] = useState("")
  const [quantity, setQuantity] = useState("1")
  const [notes, setNotes] = useState("")
  const [chosen, setChosen] = useState<string[]>([])
  const [section, setSection] = useState("")
  const [search, setSearch] = useState("")
  // Pedido montado e ainda não enviado fica guardado no aparelho até ser enviado.
  const [draft, setDraft] = useState<Draft[]>(() => loadDraft(order.id))
  useEffect(() => saveDraft(order.id, draft), [draft, order.id])
  const [error, setError] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<{ item: TableOrderItem | null } | null>(null)
  const [moving, setMoving] = useState<MoveMode | null>(null)

  function close() {
    if (draft.length > 0) {
      toast.info(
        `${orderTitle(order)}: ${draft.length} ${draft.length === 1 ? "item ficou guardado" : "itens ficaram guardados"} sem enviar para a cozinha.`
      )
    }
    onClose()
  }

  const canCash = Boolean(profile && canAccessUser(profile, "pos_cash"))
  const billStore = useBillStore(order.branch_id)
  const menu = useMemo(
    () =>
      (products.data ?? [])
        .filter(
          (p) =>
            p.active !== false &&
            p.menu_item !== false &&
            Number(p.price) > 0 &&
            (!p.branch_id || p.branch_id === order.branch_id)
        )
        .sort((a, b) => (a.menu_sort ?? 0) - (b.menu_sort ?? 0) || a.name.localeCompare(b.name, "pt-BR")),
    [order.branch_id, products.data]
  )
  // Seções na ordem do Cardápio (depois alfabética); item sem seção vai para "Outros".
  const sections = useMemo(() => {
    const sortOf = new Map((categories.data ?? []).map((c) => [c.name, c.sort_order ?? 0]))
    return [...new Set(menu.map(sectionOf))].sort((a, b) =>
      a === "Outros" ? 1 : b === "Outros" ? -1 : (sortOf.get(a) ?? 0) - (sortOf.get(b) ?? 0) || a.localeCompare(b, "pt-BR")
    )
  }, [categories.data, menu])
  const today = todayInSaoPaulo()
  const visibleMenu = useMemo(() => {
    const term = normalizeText(search)
    const order = new Map(sections.map((name, index) => [name, index]))
    return menu
      .filter((p) => (!section || sectionOf(p) === section) && (!term || normalizeText(p.name).includes(term)))
      .sort((a, b) => (order.get(sectionOf(a)) ?? 0) - (order.get(sectionOf(b)) ?? 0))
  }, [menu, search, section, sections])

  // Couvert: item do cardápio chamado "Couvert..." (ex.: Couvert artístico), lançado por pessoa.
  const couvert = menu.find((p) => /^couvert/i.test(p.name.trim()) && !isSoldOutToday(p, today)) ?? null
  const selected = menu.find((p) => p.id === productId) ?? null
  const groups = productGroups(selected)
  const items = order.table_order_items
  const live = activeItems(order)
  const subtotal = orderSubtotal(order)
  const draftTotal = draft.reduce((sum, d) => sum + d.price * d.quantity, 0)
  const draftCount = draft.reduce((sum, d) => sum + d.quantity, 0)
  const freeTables = tables.filter((t) => t.id === order.table_id || !busyTableIds.has(t.id))
  const minutes = minutesSince(order.opened_at)
  const flavors = useMemo(() => menu.filter(isPizzaFlavor), [menu])

  function clearPick() {
    setProductId("")
    setChosen([])
    setQuantity("1")
    setNotes("")
  }

  /**
   * Toque no item do cardápio: sem opções entra direto no pedido (tocar de novo soma 1);
   * com opções abre a escolha logo abaixo.
   */
  function tapItem(product: (typeof menu)[number]) {
    setError(null)
    if (isPizzaFlavor(product)) {
      clearPick()
      if (!pizzas) return setError("Cadastre os tamanhos da pizza em Cardápio → Pizzas para vender este sabor.")
      setBuilding((prev) => ({ flavorId: product.id, key: (prev?.key ?? 0) + 1 }))
      return
    }
    setBuilding(null)
    if (productGroups(product).length > 0) {
      if (productId === product.id) return clearPick()
      clearPick()
      setProductId(product.id)
      return
    }
    clearPick()
    setDraft((prev) => {
      const same = prev.find((d) => d.productId === product.id && d.optionIds.length === 0 && !d.notes)
      if (same) return prev.map((d) => (d === same ? { ...d, quantity: d.quantity + 1 } : d))
      return [
        ...prev,
        {
          key: `${product.id}-${Date.now()}`,
          productId: product.id,
          name: product.name,
          price: Number(product.price),
          quantity: 1,
          notes: "",
          optionIds: [],
          options: [],
        },
      ]
    })
  }

  function stepQuantity(delta: number) {
    const current = parseDecimal(quantity)
    setQuantity(String(Math.max(1, Math.round((Number.isFinite(current) ? current : 1) + delta))))
  }

  /** Item com opções escolhidas vai para o pedido (confere obrigatórios e quantidade). */
  function addPicked() {
    setError(null)
    if (!selected) return
    const qty = parseDecimal(quantity)
    if (!Number.isFinite(qty) || qty <= 0) return setError("Quantidade inválida.")
    if (!selected.allow_fractional_quantity && !Number.isInteger(qty)) {
      return setError(`${selected.name} só aceita quantidade inteira.`)
    }
    const problem = choiceError(groups, chosen)
    if (problem) return setError(problem)
    const options = chosenOptions(groups, chosen)
    setDraft((prev) => [
      ...prev,
      {
        key: `${selected.id}-${Date.now()}`,
        productId: selected.id,
        name: displayName(selected.name, options),
        price: Number(selected.price) + optionsExtra(options),
        quantity: qty,
        notes: notes.trim(),
        optionIds: chosen,
        options,
      },
    ])
    clearPick()
  }

  function addPizza(pizza: BuiltPizza) {
    setDraft((prev) => [
      ...prev,
      {
        key: `pizza-${Date.now()}`,
        productId: pizza.flavorIds[0],
        name: pizza.name,
        price: pizza.price,
        quantity: pizza.quantity,
        notes: pizza.notes,
        optionIds: [],
        options: [],
        pizza: { sizeId: pizza.sizeId, flavorIds: pizza.flavorIds, crustId: pizza.crustId },
      },
    ])
    setBuilding(null)
  }

  function changeDraft(key: string, patch: Partial<Draft>) {
    setDraft((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)))
  }

  function stepDraft(item: Draft, delta: number) {
    const next = Math.round(item.quantity + delta)
    if (next <= 0) setDraft((prev) => prev.filter((d) => d.key !== item.key))
    else changeDraft(item.key, { quantity: next })
  }

  async function placeOrder() {
    setError(null)
    if (draft.length === 0) return setError("Toque nos itens do cardápio para montar o pedido.")
    const pizzaLines = draft.filter((d) => d.pizza)
    const plain = draft.filter((d) => !d.pizza)
    try {
      // Pizzas vão primeiro (o banco recalcula o preço); se o resto falhar, elas já saíram do rascunho.
      if (pizzaLines.length > 0) {
        await addPizzas.mutateAsync({
          orderId: order.id,
          pizzas: pizzaLines.map((d) => ({
            size_id: d.pizza!.sizeId,
            flavors: d.pizza!.flavorIds,
            crust_id: d.pizza!.crustId,
            quantity: d.quantity,
            notes: d.notes.trim() || null,
          })),
        })
        setDraft(plain)
      }
      if (plain.length > 0) await addItems.mutateAsync({
        orderId: order.id,
        items: plain.map((d) => ({
          product_id: d.productId,
          variant_id: null,
          quantity: d.quantity,
          notes: d.notes.trim() || null,
          options: d.optionIds,
        })),
      })
      toast.success(`${orderTitle(order)}: pedido enviado para a cozinha.`)
      setDraft([])
      saveDraft(order.id, [])
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && close()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {orderTitle(order)}
              <span className="text-sm font-normal text-muted-foreground">
                Comanda {order.code}
                {order.service_type === "table" ? ` · ${order.guests} ${order.guests === 1 ? "pessoa" : "pessoas"}` : ""}
                {order.customer_phone ? ` · ${order.customer_phone}` : ""} · aberta há {elapsedLabel(minutes)}
              </span>
              {order.status === "bill_requested" ? <Badge variant="secondary">Conta pedida</Badge> : null}
            </DialogTitle>
            <DialogDescription className="sr-only">Novo pedido da mesa ou detalhes do que já foi pedido.</DialogDescription>
          </DialogHeader>

          <div role="tablist" aria-label="Comanda" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                ["order", `Novo pedido${draftCount ? ` (${draftCount})` : ""}`, Plus],
                ["details", `Detalhes${live.length ? ` (${live.length})` : ""}`, ListChecks],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={mode === key}
                onClick={() => {
                  setError(null)
                  setMode(key)
                }}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-sm font-medium",
                  mode === key ? "bg-white shadow-sm dark:bg-[color:var(--bg-surface)]" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="size-4" />
                {label}
              </button>
            ))}
          </div>

          {mode === "order" ? (
            <>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative sm:w-56">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    aria-label="Buscar no cardápio"
                    className="pl-8"
                    placeholder="Buscar no cardápio"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div role="tablist" aria-label="Seções do cardápio" className="flex flex-wrap gap-1">
                  {["", ...sections].map((name) => (
                    <button
                      key={name || "all"}
                      type="button"
                      role="tab"
                      aria-selected={section === name}
                      onClick={() => setSection(name)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-xs font-medium",
                        section === name ? "border-primary bg-primary text-primary-foreground" : "hover:bg-slate-100 dark:hover:bg-slate-800"
                      )}
                    >
                      {name || "Tudo"}
                    </button>
                  ))}
                </div>
              </div>

              {visibleMenu.length === 0 ? (
                <p className="py-2 text-center text-sm text-muted-foreground">Nenhum item encontrado.</p>
              ) : (
                <div className="grid max-h-60 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4">
                  {visibleMenu.map((p) => {
                    const flavor = isPizzaFlavor(p)
                    const from = flavor && pizzas ? flavorFromPrice(p, pizzas.sizes) : undefined
                    const price = from !== undefined ? `a partir de ${formatBRL(from)}` : formatBRL(Number(p.price))
                    const inDraft = draft
                      .filter((d) => (d.pizza ? d.pizza.flavorIds.includes(p.id) : d.productId === p.id))
                      .reduce((sum, d) => sum + d.quantity, 0)
                    const on = p.id === productId
                    const soldOut = isSoldOutToday(p, today)
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-label={soldOut ? `${p.name} · esgotado hoje` : `${p.name} · ${price}`}
                        aria-pressed={on}
                        onClick={() => (soldOut ? setError(`${p.name} está esgotado hoje.`) : tapItem(p))}
                        className={cn(
                          "relative flex min-h-12 flex-col justify-between rounded-lg border px-2 py-1.5 text-left text-sm",
                          soldOut
                            ? "cursor-not-allowed border-dashed bg-muted/50 text-muted-foreground"
                            : on || inDraft
                              ? "border-primary bg-primary/10 ring-1 ring-primary"
                              : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800"
                        )}
                      >
                        <span className={cn("line-clamp-2 pr-5 font-medium leading-tight", soldOut && "line-through")}>{p.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {soldOut ? "Esgotado hoje" : price}
                          {!soldOut && flavor ? " · montar" : !soldOut && productGroups(p).length > 0 ? " · opções" : ""}
                        </span>
                        {inDraft ? (
                          <span className="absolute right-1.5 top-1.5 rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                            {inDraft}
                          </span>
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              )}

              {building && pizzas ? (
                <PizzaBuilder
                  key={building.key}
                  config={pizzas}
                  flavors={flavors}
                  initialFlavorId={building.flavorId}
                  isSoldOut={(f) => isSoldOutToday(f, today)}
                  onAdd={addPizza}
                  onCancel={() => setBuilding(null)}
                />
              ) : null}

              {selected ? (
                <div className="space-y-2 rounded-lg border bg-slate-50 p-2.5 dark:bg-slate-900">
                  <div className="text-sm font-semibold">{selected.name}</div>
                  {groups.map((group) => (
                    <div key={group.id} role="group" aria-label={group.name} className="space-y-1">
                      <div className="text-xs font-medium">
                        {group.name}
                        <span className="font-normal text-muted-foreground">
                          {group.min > 0 ? " · obrigatório" : ""}
                          {group.max > 1 ? ` · até ${group.max}` : ""}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {group.options.map((option) => {
                          const on = chosen.includes(option.id)
                          return (
                            <button
                              key={option.id}
                              type="button"
                              aria-pressed={on}
                              onClick={() => setChosen((prev) => toggleChoice(groups, prev, option.id))}
                              className={cn(
                                "rounded-full border px-2.5 py-1 text-xs",
                                on
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700"
                              )}
                            >
                              {on ? <Check className="mr-1 inline size-3" /> : null}
                              {option.name}
                              {option.price > 0 ? ` +${formatBRL(option.price)}` : ""}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-1">
                      <Button type="button" variant="outline" size="icon" aria-label="Diminuir quantidade" onClick={() => stepQuantity(-1)}>
                        <Minus className="size-4" />
                      </Button>
                      <Input
                        aria-label="Quantidade"
                        className="w-14 text-center"
                        inputMode="decimal"
                        value={quantity}
                        onChange={(e) => setQuantity(e.target.value)}
                      />
                      <Button type="button" variant="outline" size="icon" aria-label="Aumentar quantidade" onClick={() => stepQuantity(1)}>
                        <Plus className="size-4" />
                      </Button>
                    </div>
                    <Input
                      aria-label="Observação"
                      className="flex-1"
                      placeholder="Obs.: sem cebola, bem passado..."
                      maxLength={200}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addPicked()}
                    />
                    <Button type="button" onClick={addPicked}>
                      <Plus className="size-4" />
                      Adicionar ao pedido
                    </Button>
                  </div>
                </div>
              ) : null}

              {draft.length > 0 ? (
                <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-2 dark:border-amber-500/40 dark:bg-amber-500/10">
                  <div className="text-xs font-medium text-amber-800 dark:text-amber-200">
                    Pedido ainda não enviado. Fica guardado aqui até você tocar em Realizar pedido.
                  </div>
                  {draft.map((d) => (
                    <div key={d.key} className="flex flex-wrap items-center gap-2 rounded-md bg-white px-2 py-1 text-sm dark:bg-slate-900">
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={`Menos ${d.name}`} onClick={() => stepDraft(d, -1)}>
                          <Minus className="size-3.5" />
                        </Button>
                        <span className="w-6 text-center font-semibold tabular-nums">{d.quantity}</span>
                        <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={`Mais ${d.name}`} onClick={() => stepDraft(d, 1)}>
                          <Plus className="size-3.5" />
                        </Button>
                      </div>
                      <span className="min-w-32 flex-1">{d.name}</span>
                      <Input
                        aria-label={`Observação de ${d.name}`}
                        className="h-7 w-full text-xs sm:w-44"
                        placeholder="Obs."
                        maxLength={200}
                        value={d.notes}
                        onChange={(e) => changeDraft(d.key, { notes: e.target.value })}
                      />
                      <span className="w-20 text-right tabular-nums">{formatBRL(d.price * d.quantity)}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        aria-label={`Tirar ${d.name}`}
                        onClick={() => setDraft((prev) => prev.filter((x) => x.key !== d.key))}
                      >
                        <X className="size-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : !selected && !building ? (
                <p className="text-center text-xs text-muted-foreground">Toque nos itens do cardápio para montar o pedido.</p>
              ) : null}

              <FormError message={error} />

              <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm">
                  {draft.length > 0 ? (
                    <>
                      <span className="text-muted-foreground">Pedido </span>
                      <span className="font-semibold">{formatBRL(draftTotal)}</span>
                      <span className="text-muted-foreground"> · {draftCount} {draftCount === 1 ? "item" : "itens"}</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">Consumo da mesa: {formatBRL(subtotal)}</span>
                  )}
                </div>
                {draft.length > 0 ? (
                  <Button type="button" onClick={() => void placeOrder()} disabled={addItems.isPending || addPizzas.isPending}>
                    <Send className="size-4" />
                    {addItems.isPending || addPizzas.isPending ? "Enviando..." : `Realizar pedido (${formatBRL(draftTotal)})`}
                  </Button>
                ) : null}
              </DialogFooter>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-2 text-sm">
                {tables.length > 0 ? (
                  <Field label="Mesa" className="w-40">
                    <Select
                      aria-label="Mesa"
                      value={order.table_id ?? ""}
                      onValueChange={(tableId) => tableId && updateOrder.mutate({ orderId: order.id, tableId })}
                      placeholder="Sem mesa"
                      options={freeTables.map((t) => ({ value: t.id, label: `Mesa ${t.label}` }))}
                    />
                  </Field>
                ) : null}
                <Field label="Pessoas" className="w-24">
                  <Input
                    type="number"
                    min={1}
                    max={99}
                    defaultValue={order.guests}
                    onBlur={(e) => {
                      const guests = Number(e.target.value)
                      if (guests >= 1 && guests !== order.guests) updateOrder.mutate({ orderId: order.id, guests })
                    }}
                  />
                </Field>
                <Field label="Cliente" className="min-w-40 flex-1">
                  <Input
                    defaultValue={order.customer_name ?? ""}
                    placeholder="Opcional"
                    onBlur={(e) => {
                      if (e.target.value.trim() !== (order.customer_name ?? "")) {
                        updateOrder.mutate({ orderId: order.id, customerName: e.target.value })
                      }
                    }}
                  />
                </Field>
              </div>

              {draft.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setMode("order")}
                  className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-left text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
                >
                  {draftCount} {draftCount === 1 ? "item montado" : "itens montados"} e ainda não {draftCount === 1 ? "enviado" : "enviados"}. Toque
                  para ver o pedido.
                </button>
              ) : null}

              {items.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">Nenhum item pedido ainda.</p>
              ) : (
                <div className="divide-y rounded-lg border">
                  {items.map((item) => (
                    <div key={item.id} className={cn("flex items-center gap-2 px-3 py-2 text-sm", item.status === "cancelled" && "opacity-60")}>
                      {item.station === "kitchen" ? (
                        <ChefHat className="size-4 shrink-0 text-muted-foreground" aria-label="Cozinha" />
                      ) : item.station === "bar" ? (
                        <GlassWater className="size-4 shrink-0 text-muted-foreground" aria-label="Bar" />
                      ) : (
                        <span className="size-4 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className={cn("truncate", item.status === "cancelled" && "line-through")}>
                          {item.quantity}× {item.product_name}
                        </div>
                        {item.options.length > 0 ? <div className="truncate text-xs">{optionsLabel(item.options)}</div> : null}
                        {item.notes || item.cancel_reason ? (
                          <div className="truncate text-xs text-muted-foreground">
                            {item.cancel_reason ? `Cancelado: ${item.cancel_reason}` : item.notes}
                          </div>
                        ) : null}
                      </div>
                      {item.station !== "none" || item.status === "cancelled" ? (
                        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS_CLASS[item.status])}>
                          {STATUS_LABEL[item.status]}
                        </span>
                      ) : null}
                      {canCash ? <span className="w-20 text-right tabular-nums">{formatBRL(item.quantity * item.unit_price)}</span> : null}
                      {item.status === "ready" ? (
                        <Button type="button" size="sm" variant="outline" onClick={() => setStatus.mutate({ itemId: item.id, status: "delivered" })}>
                          <Check className="size-4" />
                          Entregue
                        </Button>
                      ) : null}
                      {item.status !== "cancelled" && ((item.status !== "ready" && item.status !== "delivered") || canCash) ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Cancelar ${item.product_name}`}
                          onClick={() => setCancelling({ item })}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      ) : (
                        <span className="size-8" />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {couvert && order.service_type === "table" && !live.some((item) => item.product_id === couvert.id) ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={addItems.isPending || addPizzas.isPending}
                  onClick={() =>
                    addItems.mutate(
                      { orderId: order.id, items: [{ product_id: couvert.id, variant_id: null, quantity: order.guests, notes: null }] },
                      { onError: (e) => setError(e.message) }
                    )
                  }
                >
                  <Plus className="size-4" />
                  Lançar {couvert.name.toLowerCase()} ({order.guests} {order.guests === 1 ? "pessoa" : "pessoas"})
                </Button>
              ) : null}

              {live.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {live.length > 1 ? (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setMoving("split")}>
                      <Split className="size-4" />
                      Dividir conta
                    </Button>
                  ) : null}
                  <Button type="button" variant="ghost" size="sm" onClick={() => setMoving("move")}>
                    <ArrowRightLeft className="size-4" />
                    Transferir itens
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setMoving("merge")}>
                    <Combine className="size-4" />
                    Juntar com outra mesa
                  </Button>
                </div>
              ) : null}

              <FormError message={error} />

              <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                {canCash ? (
                  <div className="text-sm">
                    <span className="text-muted-foreground">Consumo </span>
                    <span className="font-semibold">{formatBRL(subtotal)}</span>
                    <span className="text-muted-foreground"> · com 10%: {formatBRL(subtotal + serviceFee(subtotal, 10))}</span>
                  </div>
                ) : (
                  <span />
                )}
                <div className="flex flex-wrap gap-2">
                  {live.length > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      title="Imprime a conta para o cliente conferir (com 10% de serviço; não é documento fiscal)"
                      onClick={() => {
                        const fee = order.service_type === "table" ? serviceFee(subtotal, 10) : 0
                        printHtml(
                          buildBillCheckHtml(
                            order,
                            {
                              subtotal,
                              feePct: order.service_type === "table" ? 10 : 0,
                              fee,
                              discount: 0,
                              total: subtotal + fee,
                              people: order.guests,
                            },
                            billStore
                          )
                        )
                      }}
                    >
                      <Printer className="size-4" />
                      Conferência
                    </Button>
                  ) : null}
                  {live.length === 0 ? (
                    <Button type="button" variant="outline" onClick={() => setCancelling({ item: null })}>
                      <X className="size-4" />
                      Cancelar comanda
                    </Button>
                  ) : null}
                  {order.status === "bill_requested" ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-3 text-sm font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                        <Wallet className="size-4" />
                        Aguardando o caixa
                      </span>
                      <Button type="button" variant="outline" onClick={() => updateOrder.mutate({ orderId: order.id, billRequested: false })}>
                        <Undo2 className="size-4" />
                        Reabrir
                      </Button>
                    </>
                  ) : live.length > 0 ? (
                    <Button
                      type="button"
                      onClick={() =>
                        draft.length > 0
                          ? setError("Há itens montados que não foram enviados. Realize o pedido ou tire os itens antes de pedir a conta.")
                          : updateOrder.mutate(
                              { orderId: order.id, billRequested: true },
                              { onSuccess: () => toast.success(`${orderTitle(order)}: conta enviada para o caixa.`) }
                            )
                      }
                    >
                      <BellRing className="size-4" />
                      Pedir conta
                    </Button>
                  ) : null}
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {moving ? (
        <MoveItemsDialog
          order={order}
          orders={orders}
          mode={moving}
          showValues={canCash}
          onCancel={() => setMoving(null)}
          onDone={(next) => {
            setMoving(null)
            if (next && next !== order.id && onSwitchOrder) onSwitchOrder(next)
            else if (next !== order.id) onClose()
          }}
        />
      ) : null}

      {cancelling ? (
        <ReasonDialog
          title={cancelling.item ? `Cancelar ${cancelling.item.product_name}` : `Cancelar ${orderTitle(order)}`}
          hint={
            cancelling.item && (cancelling.item.status === "ready" || cancelling.item.status === "delivered")
              ? "Item já preparado: o cancelamento fica registrado na auditoria."
              : undefined
          }
          pending={cancelItem.isPending || cancelOrder.isPending}
          onCancel={() => setCancelling(null)}
          onConfirm={async (reason) => {
            if (cancelling.item) await cancelItem.mutateAsync({ itemId: cancelling.item.id, reason })
            else {
              await cancelOrder.mutateAsync({ orderId: order.id, reason })
              saveDraft(order.id, [])
              onClose()
            }
            setCancelling(null)
          }}
        />
      ) : null}

    </>
  )
}

// ================================================================ motivo do cancelamento

function ReasonDialog({
  title,
  hint,
  pending,
  onCancel,
  onConfirm,
}: {
  title: string
  hint?: string
  pending: boolean
  onCancel: () => void
  onConfirm: (reason: string) => Promise<void>
}) {
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{hint ?? "Informe o motivo. Ele fica salvo junto da comanda."}</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          aria-label="Motivo"
          placeholder="Ex.: cliente desistiu, lançado errado"
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <FormError message={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Voltar
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={async () => {
              if (reason.trim().length < 3) return setError("Escreva o motivo (pelo menos 3 letras).")
              try {
                await onConfirm(reason.trim())
              } catch (e) {
                setError((e as Error).message)
              }
            }}
          >
            {pending ? "Cancelando..." : "Confirmar cancelamento"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
