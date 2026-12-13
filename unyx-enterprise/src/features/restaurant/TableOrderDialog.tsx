import { useEffect, useMemo, useState } from "react"
import { BellRing, Check, ChefHat, GlassWater, ListChecks, Minus, Plus, Receipt, Search, Send, Trash2, Undo2, X } from "lucide-react"
import { Link } from "react-router-dom"
import { toast } from "sonner"

import { useAuth } from "@/app/providers/auth-context"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useCashSessions, useProducts } from "@/hooks/useUnyxData"
import {
  useAddTableOrderItems,
  useCancelTableItem,
  useCancelTableOrder,
  useCloseTableOrder,
  useSetTableItemStatus,
  useUpdateTableOrder,
} from "@/hooks/useTables"
import { canAccessUser } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import type { RestaurantTable, TableItemStatus, TableOrder, TableOrderItem } from "@/services/tablesApi"
import type { PaymentMethod } from "@/types/domain"

import { formatBRL, parseDecimal } from "../erp/helpers"
import { Field, FormError, Notice } from "../erp/ui"
import {
  choiceError,
  chosenOptions,
  displayName,
  optionsExtra,
  optionsLabel,
  productGroups,
  toggleChoice,
} from "./menuOptions"
import { loadDraft, saveDraft, type DraftItem } from "./tableDraft"
import { activeItems, billTotal, elapsedLabel, minutesSince, orderSubtotal, perPerson, serviceFee } from "./tableMath"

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

const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: "Dinheiro",
  pix: "Pix",
  debit_card: "Débito",
  credit_card: "Crédito",
  voucher: "Vale-refeição",
  other: "Outro",
}

const money = (value: number) => value.toFixed(2).replace(".", ",")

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
  onClose,
}: {
  order: TableOrder
  tables: RestaurantTable[]
  busyTableIds: Set<string>
  /** "order": abre no cardápio para lançar; "details": o que já foi pedido e as ações da mesa. */
  initialMode?: TableDialogMode
  onClose: () => void
}) {
  const { profile } = useAuth()
  const products = useProducts(order.branch_id)
  const addItems = useAddTableOrderItems()
  const setStatus = useSetTableItemStatus()
  const cancelItem = useCancelTableItem()
  const updateOrder = useUpdateTableOrder()
  const cancelOrder = useCancelTableOrder()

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
  const [closing, setClosing] = useState(false)

  function close() {
    if (draft.length > 0) {
      toast.info(
        `${order.label}: ${draft.length} ${draft.length === 1 ? "item ficou guardado" : "itens ficaram guardados"} sem enviar para a cozinha.`
      )
    }
    onClose()
  }

  const canCash = Boolean(profile && canAccessUser(profile, "pos_cash"))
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
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [order.branch_id, products.data]
  )
  // Seções do cardápio na ordem alfabética; item sem seção vai para "Outros".
  const sections = useMemo(
    () => [...new Set(menu.map(sectionOf))].sort((a, b) => (a === "Outros" ? 1 : b === "Outros" ? -1 : a.localeCompare(b, "pt-BR"))),
    [menu]
  )
  const visibleMenu = useMemo(() => {
    const term = normalizeText(search)
    return menu.filter((p) => (!section || sectionOf(p) === section) && (!term || normalizeText(p.name).includes(term)))
  }, [menu, search, section])

  const selected = menu.find((p) => p.id === productId) ?? null
  const groups = productGroups(selected)
  const items = order.table_order_items
  const live = activeItems(order)
  const subtotal = orderSubtotal(order)
  const draftTotal = draft.reduce((sum, d) => sum + d.price * d.quantity, 0)
  const draftCount = draft.reduce((sum, d) => sum + d.quantity, 0)
  const freeTables = tables.filter((t) => t.id === order.table_id || !busyTableIds.has(t.id))
  const minutes = minutesSince(order.opened_at)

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
    try {
      await addItems.mutateAsync({
        orderId: order.id,
        items: draft.map((d) => ({
          product_id: d.productId,
          variant_id: null,
          quantity: d.quantity,
          notes: d.notes.trim() || null,
          options: d.optionIds,
        })),
      })
      toast.success(`${order.label}: pedido enviado para a cozinha.`)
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
              {order.label}
              <span className="text-sm font-normal text-muted-foreground">
                Comanda {order.code} · {order.guests} {order.guests === 1 ? "pessoa" : "pessoas"} · aberta há {elapsedLabel(minutes)}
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
                    const price = formatBRL(Number(p.price))
                    const inDraft = draft.filter((d) => d.productId === p.id).reduce((sum, d) => sum + d.quantity, 0)
                    const on = p.id === productId
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-label={`${p.name} · ${price}`}
                        aria-pressed={on}
                        onClick={() => tapItem(p)}
                        className={cn(
                          "relative flex min-h-12 flex-col justify-between rounded-lg border px-2 py-1.5 text-left text-sm",
                          on || inDraft
                            ? "border-primary bg-primary/10 ring-1 ring-primary"
                            : "bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800"
                        )}
                      >
                        <span className="line-clamp-2 pr-5 font-medium leading-tight">{p.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {price}
                          {productGroups(p).length > 0 ? " · opções" : ""}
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
              ) : !selected ? (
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
                  <Button type="button" onClick={() => void placeOrder()} disabled={addItems.isPending}>
                    <Send className="size-4" />
                    {addItems.isPending ? "Enviando..." : `Realizar pedido (${formatBRL(draftTotal)})`}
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
                      <span className="w-20 text-right tabular-nums">{formatBRL(item.quantity * item.unit_price)}</span>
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

              <FormError message={error} />

              <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm">
                  <span className="text-muted-foreground">Consumo </span>
                  <span className="font-semibold">{formatBRL(subtotal)}</span>
                  <span className="text-muted-foreground"> · com 10%: {formatBRL(subtotal + serviceFee(subtotal, 10))}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {live.length === 0 ? (
                    <Button type="button" variant="outline" onClick={() => setCancelling({ item: null })}>
                      <X className="size-4" />
                      Cancelar comanda
                    </Button>
                  ) : null}
                  {order.status === "bill_requested" ? (
                    <Button type="button" variant="outline" onClick={() => updateOrder.mutate({ orderId: order.id, billRequested: false })}>
                      <Undo2 className="size-4" />
                      Reabrir
                    </Button>
                  ) : live.length > 0 ? (
                    <Button type="button" variant="outline" onClick={() => updateOrder.mutate({ orderId: order.id, billRequested: true })}>
                      <BellRing className="size-4" />
                      Pedir conta
                    </Button>
                  ) : null}
                  {live.length > 0 ? (
                    <Button
                      type="button"
                      onClick={() =>
                        draft.length > 0
                          ? setError("Há itens montados que não foram enviados. Realize o pedido ou tire os itens antes de fechar a conta.")
                          : setClosing(true)
                      }
                    >
                      <Receipt className="size-4" />
                      Fechar conta
                    </Button>
                  ) : null}
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {cancelling ? (
        <ReasonDialog
          title={cancelling.item ? `Cancelar ${cancelling.item.product_name}` : `Cancelar ${order.label}`}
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

      {closing ? (
        <CloseBillDialog
          order={order}
          subtotal={subtotal}
          onCancel={() => setClosing(false)}
          onDone={() => {
            setClosing(false)
            saveDraft(order.id, [])
            onClose()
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

// ================================================================ fechar conta

type PaymentRow = { key: number; method: PaymentMethod; amount: string }

function CloseBillDialog({
  order,
  subtotal,
  onCancel,
  onDone,
}: {
  order: TableOrder
  subtotal: number
  onCancel: () => void
  onDone: () => void
}) {
  const sessions = useCashSessions(order.branch_id)
  const close = useCloseTableOrder()
  const openSessions = useMemo(
    () => (sessions.data ?? []).filter((s) => s.status === "open" && s.branch_id === order.branch_id && s.employee_id),
    [order.branch_id, sessions.data]
  )

  const [sessionId, setSessionId] = useState("")
  const [pin, setPin] = useState("")
  const [feeText, setFeeText] = useState("10")
  const [discountText, setDiscountText] = useState("")
  const [people, setPeople] = useState(order.guests)
  const [rows, setRows] = useState<PaymentRow[]>([{ key: 1, method: "pix", amount: "" }])
  const [error, setError] = useState<string | null>(null)

  const session = openSessions.find((s) => s.id === sessionId) ?? openSessions[0]
  const feePct = feeText.trim() === "" ? 0 : parseDecimal(feeText)
  const discount = discountText.trim() === "" ? 0 : parseDecimal(discountText)
  const fee = serviceFee(subtotal, feePct)
  const total = billTotal(subtotal, feePct, discount)
  const amounts = rows.map((r) => (r.amount.trim() === "" ? 0 : parseDecimal(r.amount)))
  const paid = Math.round(amounts.reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0) * 100) / 100
  const cashIndex = rows.findIndex((r) => r.method === "cash")
  const change = Math.max(0, Math.round((paid - total) * 100) / 100)
  const missing = Math.max(0, Math.round((total - paid) * 100) / 100)

  function fillRest(index: number) {
    const others = amounts.reduce((s, v, i) => (i === index ? s : s + (Number.isFinite(v) ? v : 0)), 0)
    const rest = Math.max(0, Math.round((total - others) * 100) / 100)
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, amount: money(rest) } : r)))
  }

  async function submit() {
    setError(null)
    if (!session) return setError("Abra o caixa antes de fechar a conta.")
    if (!pin.trim()) return setError("Digite a senha do PDV do operador do caixa.")
    if (!Number.isFinite(feePct) || feePct < 0 || feePct > 20) return setError("A taxa de serviço vai de 0 a 20%.")
    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal + fee) return setError("Desconto inválido.")
    if (amounts.some((v) => !Number.isFinite(v) || v < 0)) return setError("Confira os valores dos pagamentos.")
    if (missing > 0) return setError(`Faltam ${formatBRL(missing)} para fechar a conta.`)
    if (change > 0 && cashIndex < 0) return setError("Troco só em dinheiro: o valor pago passou do total.")
    if (change > 0 && amounts[cashIndex] < change) return setError("O troco é maior que o valor recebido em dinheiro.")

    try {
      await close.mutateAsync({
        orderId: order.id,
        sessionId: session.id,
        operatorEmployeeId: session.employee_id as string,
        operatorPassword: pin,
        serviceFeePct: feePct,
        discountAmount: discount,
        payments: rows
          .map((r, i) => ({
            method: r.method,
            amount: amounts[i],
            change_amount: i === cashIndex ? change : 0,
          }))
          .filter((p) => p.amount > 0),
      })
      onDone()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Fechar conta · {order.label}</DialogTitle>
          <DialogDescription>A conta vira uma venda no caixa escolhido e dá baixa no estoque e nas fichas técnicas.</DialogDescription>
        </DialogHeader>

        {sessions.isLoading ? null : openSessions.length === 0 ? (
          <Notice>
            Nenhum caixa aberto nesta filial com operador. Abra um em{" "}
            <Link className="font-medium underline" to="/app/pos/cash">
              Vendas → Caixa
            </Link>{" "}
            e volte aqui.
          </Notice>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Caixa">
              <Select
                aria-label="Caixa"
                value={session?.id ?? ""}
                onValueChange={setSessionId}
                options={openSessions.map((s) => ({
                  value: s.id,
                  label: `${s.operational_posts?.name ?? "Caixa"} · ${s.employees?.name ?? "operador"}`,
                }))}
              />
            </Field>
            <Field label={`Senha do PDV (${session?.employees?.name ?? "operador"})`}>
              <Input type="password" autoComplete="off" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} />
            </Field>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <Field label="Taxa de serviço (%)">
            <Input inputMode="decimal" value={feeText} onChange={(e) => setFeeText(e.target.value)} />
          </Field>
          <Field label="Desconto (R$)">
            <Input inputMode="decimal" placeholder="0,00" value={discountText} onChange={(e) => setDiscountText(e.target.value)} />
          </Field>
          <Field label="Dividir por">
            <Input type="number" min={1} max={99} value={people} onChange={(e) => setPeople(Math.max(1, Number(e.target.value) || 1))} />
          </Field>
        </div>

        <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-900">
          <div className="flex justify-between">
            <span>Consumo</span>
            <span>{formatBRL(subtotal)}</span>
          </div>
          <div className="flex justify-between">
            <span>Taxa de serviço</span>
            <span>{formatBRL(fee)}</span>
          </div>
          {discount > 0 ? (
            <div className="flex justify-between">
              <span>Desconto</span>
              <span>- {formatBRL(discount)}</span>
            </div>
          ) : null}
          <div className="flex justify-between border-t pt-1 text-base font-semibold">
            <span>Total</span>
            <span>{formatBRL(total)}</span>
          </div>
          {people > 1 ? (
            <div className="flex justify-between text-muted-foreground">
              <span>Por pessoa ({people})</span>
              <span>{formatBRL(perPerson(total, people))}</span>
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <div className="text-sm font-medium">Pagamento</div>
          {rows.map((row, index) => (
            <div key={row.key} className="flex items-center gap-2">
              <Select
                aria-label={`Forma de pagamento ${index + 1}`}
                className="w-40"
                value={row.method}
                onValueChange={(method) =>
                  setRows((prev) => prev.map((r, i) => (i === index ? { ...r, method: method as PaymentMethod } : r)))
                }
                options={(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => ({ value: m, label: PAYMENT_LABEL[m] }))}
              />
              <Input
                aria-label={`Valor ${index + 1}`}
                inputMode="decimal"
                placeholder="0,00"
                value={row.amount}
                onChange={(e) => setRows((prev) => prev.map((r, i) => (i === index ? { ...r, amount: e.target.value } : r)))}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => fillRest(index)}>
                Restante
              </Button>
              {rows.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Tirar pagamento ${index + 1}`}
                  onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}
                >
                  <X className="size-4" />
                </Button>
              ) : null}
            </div>
          ))}
          <div className="flex items-center justify-between text-sm">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setRows((prev) => [...prev, { key: Date.now(), method: "cash", amount: "" }])}
            >
              <Plus className="size-4" />
              Outra forma
            </Button>
            <span className={cn(missing > 0 ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>
              {missing > 0 ? `Falta ${formatBRL(missing)}` : change > 0 ? `Troco ${formatBRL(change)}` : "Pagamento completo"}
            </span>
          </div>
        </div>

        <FormError message={error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Voltar
          </Button>
          <Button type="button" onClick={submit} disabled={close.isPending || openSessions.length === 0}>
            <Receipt className="size-4" />
            {close.isPending ? "Fechando..." : `Receber ${formatBRL(total)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
