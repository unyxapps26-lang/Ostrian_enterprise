import { useEffect, useState, type ReactNode } from "react"
import { Check, Clock, HandPlatter, Minus, Plus, ReceiptText, ShoppingBag, Trash2, X } from "lucide-react"

import { cn } from "@/lib/utils"
import type { PublicMenuItem, PublicOrderStatus, TableItemStatus } from "@/services/tablesApi"

import { buildLine, cartCount, cartTotal, MAX_QTY, money, optionsProblem, toggleOption, unitPrice, type CartLine } from "./publicCart"

/** Janela que sobe de baixo (celular) ou fica no meio (computador). */
export function BottomSheet({ label, onClose, children, footer }: { label: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    const overflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener("keydown", onKey)
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={label}>
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className="menu-slide-up relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <button
          type="button"
          aria-label="Fechar"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 flex size-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur"
        >
          <X className="size-5" />
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer ? <div className="border-t border-stone-100 bg-white p-4">{footer}</div> : null}
      </div>
    </div>
  )
}

export function QtyStepper({ value, onChange, label, small }: { value: number; onChange: (v: number) => void; label: string; small?: boolean }) {
  const size = small ? "size-8" : "size-11"
  return (
    <div className="flex items-center gap-1 rounded-full bg-stone-100 p-1">
      <button type="button" aria-label={`Menos ${label}`} onClick={() => onChange(value - 1)} className={cn("flex items-center justify-center rounded-full bg-white text-stone-700 shadow-sm", size)}>
        {small && value === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
      </button>
      <span className={cn("text-center font-bold tabular-nums", small ? "w-6 text-sm" : "w-8 text-lg")}>{value}</span>
      <button
        type="button"
        aria-label={`Mais ${label}`}
        disabled={value >= MAX_QTY}
        onClick={() => onChange(value + 1)}
        className={cn("flex items-center justify-center rounded-full bg-white text-stone-700 shadow-sm disabled:opacity-40", size)}
      >
        <Plus className="size-4" />
      </button>
    </div>
  )
}

/** Escolher opções, quantidade e observação e pôr no pedido. */
export function ItemOrderSheet({ item, image, onAdd, onClose }: { item: PublicMenuItem; image: ReactNode; onAdd: (line: CartLine) => void; onClose: () => void }) {
  const [chosen, setChosen] = useState<string[]>([])
  const [qty, setQty] = useState(1)
  const [notes, setNotes] = useState("")
  const [tried, setTried] = useState(false)
  const problem = optionsProblem(item, chosen)
  const total = unitPrice(item, chosen) * qty

  function add() {
    setTried(true)
    if (problem || item.sold_out) return
    onAdd(buildLine(item, chosen, qty, notes))
  }

  return (
    <BottomSheet
      label={item.name}
      onClose={onClose}
      footer={
        item.sold_out ? (
          <p className="text-center font-bold text-red-600">Esgotado hoje</p>
        ) : (
          <div className="space-y-2">
            {tried && problem ? <p className="text-center text-sm font-medium text-red-600">{problem}</p> : null}
            <div className="flex items-center gap-3">
              <QtyStepper value={qty} onChange={(v) => setQty(Math.max(1, v))} label={item.name} />
              <button type="button" onClick={add} className="flex h-12 flex-1 items-center justify-between rounded-2xl bg-[var(--m-accent)] px-5 font-bold text-[var(--m-ink)] active:scale-[0.99]">
                <span>Adicionar</span>
                <span className="tabular-nums">{money(total)}</span>
              </button>
            </div>
          </div>
        )
      }
    >
      {image}
      <div className="px-5 pb-6 pt-5">
        <h3 className="text-2xl font-bold leading-tight text-stone-900">{item.name}</h3>
        {item.description ? <p className="mt-2 text-[15px] leading-relaxed text-stone-600">{item.description}</p> : null}
        <p className="mt-3 text-xl font-extrabold tabular-nums text-[var(--m-price)]">{money(item.price)}</p>

        {item.options.map((group) => {
          const single = group.max === 1
          const count = group.options.filter((o) => chosen.includes(o.id)).length
          const missing = tried && count < group.min
          return (
            <fieldset key={group.id} className="mt-6">
              <legend className={cn("flex w-full items-baseline justify-between gap-2 rounded-xl px-3 py-2", missing ? "bg-red-50" : "bg-stone-100")}>
                <span className="text-sm font-bold text-stone-800">{group.name}</span>
                <span className={cn("text-xs", missing ? "font-semibold text-red-600" : "text-stone-500")}>
                  {group.min > 0 ? (group.min === group.max ? `Escolha ${group.min}` : `Obrigatório · até ${group.max}`) : `Opcional · até ${group.max}`}
                </span>
              </legend>
              <div className="divide-y divide-stone-100">
                {group.options.map((option) => {
                  const on = chosen.includes(option.id)
                  return (
                    <label key={option.id} className="flex cursor-pointer items-center gap-3 px-3 py-3 text-[15px]">
                      <input
                        type={single ? "radio" : "checkbox"}
                        name={group.id}
                        checked={on}
                        onChange={() => setChosen((c) => toggleOption(item, c, group.id, option.id))}
                        className="size-5 accent-[var(--m-accent)]"
                      />
                      <span className="flex-1 text-stone-800">{option.name}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-stone-600">{option.price > 0 ? `+ ${money(option.price)}` : ""}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
          )
        })}

        {!item.sold_out ? (
          <label className="mt-6 block">
            <span className="text-sm font-bold text-stone-800">Alguma observação?</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value.slice(0, 140))}
              rows={2}
              placeholder="Ex.: sem cebola, molho à parte"
              className="mt-2 w-full resize-none rounded-xl border border-stone-200 px-3 py-2 text-base outline-none focus:border-stone-400"
            />
          </label>
        ) : null}
      </div>
    </BottomSheet>
  )
}

/** Revisar o pedido e enviar. */
export function CartSheet({
  cart,
  table,
  name,
  sending,
  error,
  onName,
  onQty,
  onSend,
  onClose,
}: {
  cart: CartLine[]
  table: string
  name: string
  sending: boolean
  error: string | null
  onName: (name: string) => void
  onQty: (key: string, qty: number) => void
  onSend: () => void
  onClose: () => void
}) {
  return (
    <BottomSheet
      label="Seu pedido"
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {error ? <p className="rounded-xl bg-red-50 px-3 py-2 text-center text-sm font-medium text-red-700">{error}</p> : null}
          <button
            type="button"
            disabled={sending || cart.length === 0}
            onClick={onSend}
            className="flex h-12 w-full items-center justify-between rounded-2xl bg-[var(--m-accent)] px-5 font-bold text-[var(--m-ink)] disabled:opacity-60"
          >
            <span>{sending ? "Enviando..." : "Enviar pedido"}</span>
            <span className="tabular-nums">{money(cartTotal(cart))}</span>
          </button>
        </div>
      }
    >
      <div className="px-5 pb-4 pt-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--m-price)]">Mesa {table}</p>
        <h3 className="text-2xl font-bold text-stone-900">Seu pedido</h3>
        {cart.length === 0 ? <p className="py-10 text-center text-stone-500">Seu pedido está vazio.</p> : null}
        <ul className="mt-3 divide-y divide-stone-100">
          {cart.map((line) => (
            <li key={line.key} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-stone-900">{line.name}</p>
                {line.option_names.length ? <p className="text-sm text-stone-500">{line.option_names.join(", ")}</p> : null}
                {line.notes ? <p className="text-sm italic text-[var(--m-price)]">“{line.notes}”</p> : null}
                <p className="mt-0.5 text-sm font-semibold tabular-nums text-stone-700">{money(line.unit_price * line.quantity)}</p>
              </div>
              <QtyStepper small value={line.quantity} onChange={(v) => onQty(line.key, v)} label={line.name} />
            </li>
          ))}
        </ul>
        <label className="mt-4 block">
          <span className="text-sm font-bold text-stone-800">Seu nome (opcional)</span>
          <input
            value={name}
            onChange={(e) => onName(e.target.value.slice(0, 60))}
            placeholder="Para o garçom saber de quem é"
            className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5 text-base outline-none focus:border-stone-400"
          />
        </label>
        <p className="mt-3 text-xs text-stone-500">O pagamento é feito no fim, com o garçom ou no caixa.</p>
      </div>
    </BottomSheet>
  )
}

const ITEM_STATUS: Record<TableItemStatus, { label: string; tone: string }> = {
  pending: { label: "Na fila", tone: "bg-stone-100 text-stone-700" },
  preparing: { label: "Preparando", tone: "bg-amber-100 text-amber-800" },
  ready: { label: "Pronto", tone: "bg-emerald-100 text-emerald-800" },
  delivered: { label: "Entregue", tone: "bg-emerald-600 text-white" },
  cancelled: { label: "Cancelado", tone: "bg-red-100 text-red-700" },
}

/** Pedidos que este celular enviou, com a situação de cada item. */
export function OrdersSheet({ orders, loading, onClose }: { orders: PublicOrderStatus[]; loading: boolean; onClose: () => void }) {
  return (
    <BottomSheet label="Meus pedidos" onClose={onClose}>
      <div className="px-5 pb-6 pt-6">
        <h3 className="text-2xl font-bold text-stone-900">Meus pedidos</h3>
        <p className="text-sm text-stone-500">Atualiza sozinho.</p>
        {loading && orders.length === 0 ? <p className="py-10 text-center text-stone-500">Carregando...</p> : null}
        {!loading && orders.length === 0 ? <p className="py-10 text-center text-stone-500">Nenhum pedido enviado deste celular.</p> : null}
        <div className="mt-4 space-y-3">
          {orders.map((order) => (
            <article key={order.id} className="rounded-2xl border border-stone-200 p-4">
              <header className="flex items-center justify-between gap-2">
                <span className="text-sm text-stone-500">
                  {new Date(order.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                </span>
                {order.status === "pending" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                    <Clock className="size-3.5" />
                    Aguardando o garçom confirmar
                  </span>
                ) : order.status === "accepted" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                    <Check className="size-3.5" />
                    Confirmado
                  </span>
                ) : (
                  <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700">Recusado</span>
                )}
              </header>
              {order.status === "rejected" && order.reject_reason ? (
                <p className="mt-2 text-sm text-red-700">Motivo: {order.reject_reason}</p>
              ) : null}
              <ul className="mt-3 space-y-2">
                {order.items.map((item, index) => (
                  <li key={index} className="flex items-center justify-between gap-2 text-[15px]">
                    <span className="text-stone-800">
                      <b className="tabular-nums">{Number(item.quantity)}×</b> {item.name}
                    </span>
                    {item.status ? (
                      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold", ITEM_STATUS[item.status].tone)}>
                        {ITEM_STATUS[item.status].label}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-right text-sm font-bold tabular-nums text-stone-700">{money(order.total)}</p>
            </article>
          ))}
        </div>
      </div>
    </BottomSheet>
  )
}

/** Atalhos da mesa: chamar o garçom, pedir a conta e ver os pedidos. */
export function TableActions({
  ordersCount,
  calling,
  called,
  onCall,
  onOrders,
}: {
  ordersCount: number
  calling: "waiter" | "bill" | null
  called: "waiter" | "bill" | null
  onCall: (kind: "waiter" | "bill") => void
  onOrders: () => void
}) {
  const action = "flex flex-1 flex-col items-center gap-1 rounded-2xl bg-white px-2 py-3 text-xs font-semibold sm:flex-row sm:justify-center sm:gap-2 sm:py-2.5 sm:text-sm text-stone-700 shadow-sm ring-1 ring-stone-200/70 active:scale-[0.98] disabled:opacity-60"
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button type="button" className={action} disabled={calling !== null} onClick={() => onCall("waiter")}>
          <HandPlatter className="size-5 text-[var(--m-accent)]" />
          Chamar garçom
        </button>
        <button type="button" className={action} disabled={calling !== null} onClick={() => onCall("bill")}>
          <ReceiptText className="size-5 text-[var(--m-accent)]" />
          Pedir a conta
        </button>
        <button type="button" className={action} onClick={onOrders}>
          <span className="relative">
            <ShoppingBag className="size-5 text-[var(--m-accent)]" />
            {ordersCount > 0 ? (
              <span className="absolute -right-2.5 -top-1.5 rounded-full bg-[var(--m-hl)] px-1.5 text-[10px] font-bold text-[var(--m-hl-ink)]">{ordersCount}</span>
            ) : null}
          </span>
          Meus pedidos
        </button>
      </div>
      {called ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-center text-sm font-semibold text-emerald-800">
          {called === "bill" ? "Pronto! A conta já vai até a sua mesa." : "Pronto! Já avisamos o garçom."}
        </p>
      ) : null}
    </div>
  )
}

/** Barra fixa embaixo com o pedido em montagem. */
export function CartBar({ cart, onOpen }: { cart: CartLine[]; onOpen: () => void }) {
  if (cart.length === 0) return null
  return (
    <div className="menu-slide-up fixed inset-x-0 bottom-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <button
        type="button"
        onClick={onOpen}
        className="mx-auto flex h-14 w-full max-w-md items-center gap-3 rounded-2xl bg-[var(--m-accent)] px-5 font-bold text-[var(--m-ink)] shadow-2xl active:scale-[0.99]"
      >
        <span key={cartCount(cart)} className="menu-bump flex size-8 items-center justify-center rounded-full bg-[var(--m-hl)] text-sm tabular-nums text-[var(--m-hl-ink)]">{cartCount(cart)}</span>
        <span className="flex-1 text-left">Ver pedido</span>
        <span className="tabular-nums">{money(cartTotal(cart))}</span>
      </button>
    </div>
  )
}
