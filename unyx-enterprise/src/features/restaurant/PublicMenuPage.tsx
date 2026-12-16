import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useParams, useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { ChefHat, Plus, Search, Smartphone, UtensilsCrossed, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { callWaiter, getPublicMenu, getPublicOrders, placePublicOrder, type PublicMenu, type TableCallKind } from "@/services/tablesApi"

import { CartBar, CartSheet, ItemOrderSheet, OrdersSheet, TableActions } from "./PublicMenuOrdering"
import {
  addLine,
  buildLine,
  loadCart,
  loadName,
  loadOrderIds,
  money,
  reconcileCart,
  rememberOrder,
  saveCart,
  saveName,
  setLineQty,
  toOrderItems,
  type CartLine,
} from "./publicCart"
import { PRODUCT_NAME } from "@/lib/brand"

type MenuItem = PublicMenu["items"][number]

const UUID = /^[0-9a-f-]{36}$/i

/** Cardápio digital (QR Code da mesa): só leitura, sem login, pensado para o celular. */
export function PublicMenuPage() {
  const { orgId = "" } = useParams()
  const [params] = useSearchParams()
  const branchId = params.get("filial")
  const tableParam = params.get("mesa")
  const tableToken = tableParam && UUID.test(tableParam) ? tableParam : null
  const menu = useQuery({
    queryKey: ["public-menu", orgId, branchId, tableToken],
    queryFn: () => getPublicMenu(orgId, branchId, tableToken),
    enabled: UUID.test(orgId),
    staleTime: 60_000,
    retry: 1,
  })
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState<MenuItem | null>(null)

  const sections = useMemo(() => groupSections(menu.data), [menu.data])
  const ordering = Boolean(tableToken && menu.data?.ordering && menu.data.table)
  const order = useTableOrdering(ordering ? tableToken : null, menu.data?.items)
  const inCart = useMemo(() => {
    const map = new Map<string, number>()
    for (const line of order.cart) map.set(line.product_id, (map.get(line.product_id) ?? 0) + line.quantity)
    return map
  }, [order.cart])

  const term = normalize(query.trim())
  const visible = useMemo(
    () =>
      sections
        .map((s) => ({
          ...s,
          items: term ? s.items.filter((i) => normalize(`${i.name} ${i.description ?? ""}`).includes(term)) : s.items,
        }))
        .filter((s) => s.items.length > 0),
    [sections, term]
  )
  const active = useActiveSection(visible.map((s) => s.name))

  useEffect(() => {
    if (menu.data?.store) document.title = `Cardápio · ${menu.data.store}`
  }, [menu.data?.store])

  if (menu.isLoading) return <Shell><LoadingState /></Shell>
  if (menu.isError || !menu.data) {
    return (
      <Shell>
        <EmptyState title="Cardápio indisponível" text="Peça o cardápio ao garçom." />
      </Shell>
    )
  }

  const data = menu.data
  const total = data.items.length

  return (
    <Shell padBottom={order.cart.length > 0}>
      <MenuHeader menu={data} total={total} ordering={ordering} />

      <nav className="sticky top-0 z-20 border-b border-stone-200/80 bg-[#faf7f2]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5 sm:px-6">
          {visible.length > 1 ? (
            <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none]" role="tablist" aria-label="Seções do cardápio">
              {visible.map((s) => (
                <SectionChip key={s.name} name={s.name} count={s.items.length} active={active === s.name} />
              ))}
            </div>
          ) : (
            <div className="flex-1" />
          )}
          {total > 4 ? <SearchField value={query} onChange={setQuery} /> : null}
        </div>
      </nav>

      <main className="mx-auto max-w-6xl px-4 pb-6 sm:px-6">
        {ordering ? (
          <div className="pt-4">
            <TableActions
              ordersCount={order.orderIds.length}
              calling={order.calling}
              called={order.called}
              onCall={(kind) => void order.call(kind)}
              onOrders={() => order.setOrdersOpen(true)}
            />
            {order.notice ? <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-center text-sm font-medium text-red-700">{order.notice}</p> : null}
          </div>
        ) : null}
        {sections.length === 0 ? <EmptyState title="Nenhum item agora" text="Volte daqui a pouco ou fale com o garçom." /> : null}
        {sections.length > 0 && visible.length === 0 ? (
          <EmptyState title="Nada encontrado" text={`Nenhum item com “${query}”.`} />
        ) : null}

        {visible.map((s) => (
          <section key={s.name} id={sectionId(s.name)} data-section={s.name} className="scroll-mt-20 pt-6">
            <div className="flex items-baseline gap-3 px-1 pb-3">
              <h2 className="text-lg font-bold tracking-tight text-stone-900 sm:text-xl">{s.name}</h2>
              <span className="h-px flex-1 bg-stone-200" />
              <span className="text-xs font-medium text-stone-400">
                {s.items.length} {s.items.length === 1 ? "item" : "itens"}
              </span>
            </div>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {s.items.map((item) => (
                <li key={item.id}>
                  <ItemCard
                    item={item}
                    quantity={inCart.get(item.id) ?? 0}
                    onOpen={() => setOpen(item)}
                    onQuickAdd={ordering && !item.sold_out && item.options.length === 0 ? () => order.add(buildLine(item, [], 1, null)) : undefined}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}

        <div className="mx-auto mt-10 max-w-xl rounded-2xl border border-stone-200 bg-white px-5 py-4 text-center">
          <p className="text-sm font-semibold text-stone-900">Gostou de algo?</p>
          <p className="text-sm text-stone-500">
            {ordering ? "Toque no prato, monte o pedido e envie: ele vai direto para a equipe." : "Faça o seu pedido com o garçom."}
          </p>
        </div>
      </main>

      {open && ordering ? (
        <ItemOrderSheet
          item={open}
          image={<ItemImage item={open} className="h-52 w-full [&>span]:text-7xl" />}
          onClose={() => setOpen(null)}
          onAdd={(line) => {
            order.add(line)
            setOpen(null)
          }}
        />
      ) : open ? (
        <ItemSheet item={open} onClose={() => setOpen(null)} />
      ) : null}

      {ordering ? (
        <>
          <CartBar cart={order.cart} onOpen={() => order.setCartOpen(true)} />
          {order.cartOpen ? (
            <CartSheet
              cart={order.cart}
              table={menu.data.table ?? ""}
              name={order.name}
              sending={order.sending}
              error={order.sendError}
              onName={order.setName}
              onQty={order.setQty}
              onSend={() => void order.send()}
              onClose={() => order.setCartOpen(false)}
            />
          ) : null}
          {order.ordersOpen ? (
            <OrdersSheet orders={order.orders} loading={order.ordersLoading} onClose={() => order.setOrdersOpen(false)} />
          ) : null}
          {order.justSent ? (
            <div role="status" className="fixed inset-x-0 top-4 z-[60] mx-auto w-fit rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-xl">
              Pedido enviado!
            </div>
          ) : null}
        </>
      ) : null}
    </Shell>
  )
}

/** Topo: capa (foto da casa ou degradê), logo, nome, frase e a mesa do QR. */
function MenuHeader({ menu, total, ordering }: { menu: PublicMenu; total: number; ordering: boolean }) {
  return (
    <header className="relative overflow-hidden bg-gradient-to-br from-stone-900 via-stone-800 to-amber-900 text-white">
      {menu.cover ? (
        <img src={menu.cover} alt="" className="absolute inset-0 size-full object-cover" />
      ) : (
        <>
          <div className="pointer-events-none absolute -right-10 -top-10 size-56 rounded-full bg-amber-400/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 left-1/4 size-56 rounded-full bg-orange-500/20 blur-3xl" />
        </>
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/10" />
      <div className="relative mx-auto flex max-w-6xl flex-col gap-4 px-4 pb-5 pt-12 sm:flex-row sm:items-end sm:px-6 sm:pb-6 sm:pt-20">
        <StoreLogo name={menu.store} logo={menu.logo} />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight drop-shadow sm:text-4xl">{menu.store}</h1>
          {menu.tagline ? <p className="mt-1 text-sm text-white/85 sm:text-base">{menu.tagline}</p> : null}
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/70 sm:text-sm">
            {menu.branch ? <span>{menu.branch}</span> : null}
            {menu.branch ? <span aria-hidden>·</span> : null}
            <span>
              {total} {total === 1 ? "item" : "itens"} no cardápio
            </span>
          </p>
        </div>
        {ordering ? (
          <p className="inline-flex w-fit items-center gap-1.5 self-start rounded-full bg-amber-400 px-3 py-1.5 text-sm font-bold text-stone-900 shadow-lg sm:self-end">
            <Smartphone className="size-4" />
            Mesa {menu.table} · peça pelo celular
          </p>
        ) : null}
      </div>
    </header>
  )
}

function StoreLogo({ name, logo }: { name: string; logo?: string | null }) {
  return (
    <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-xl ring-4 ring-white/90 sm:size-28">
      {logo ? (
        <img src={logo} alt={`Logo ${name}`} className="size-full object-contain p-1" />
      ) : (
        <span className="text-3xl font-black text-stone-800 sm:text-5xl" aria-hidden>
          {name.trim().charAt(0).toUpperCase() || <ChefHat className="size-9 text-amber-600" />}
        </span>
      )}
    </div>
  )
}

function SectionChip({ name, count, active }: { name: string; count: number; active: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" })
  }, [active])
  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      aria-selected={active}
      onClick={() => document.getElementById(sectionId(name))?.scrollIntoView({ behavior: "smooth", block: "start" })}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition",
        active ? "bg-stone-900 text-white shadow" : "bg-white text-stone-700 ring-1 ring-stone-200 hover:ring-stone-300"
      )}
    >
      {name}
      <span className={cn("text-xs tabular-nums", active ? "text-white/60" : "text-stone-400")}>{count}</span>
    </button>
  )
}

/** Busca: campo fixo no computador; no celular abre por cima das seções. */
function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [expanded, setExpanded] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const open = expanded || value.length > 0
  return (
    <>
      <button
        type="button"
        aria-label="Buscar no cardápio"
        onClick={() => {
          setExpanded(true)
          window.setTimeout(() => input.current?.focus(), 0)
        }}
        className={cn("flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-stone-600 ring-1 ring-stone-200 sm:hidden", open && "hidden")}
      >
        <Search className="size-4" />
      </button>
      <label
        className={cn(
          "items-center gap-2 rounded-full bg-white px-3.5 py-2 text-stone-900 ring-1 ring-stone-200 focus-within:ring-2 focus-within:ring-amber-500",
          open ? "absolute inset-x-4 flex sm:static sm:w-72" : "hidden sm:flex sm:w-72"
        )}
      >
        <Search className="size-4 shrink-0 text-stone-400" />
        <input
          ref={input}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setExpanded(false)}
          placeholder="Buscar no cardápio"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-stone-400"
        />
        {value || expanded ? (
          <button
            type="button"
            aria-label="Limpar busca"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange("")
              setExpanded(false)
            }}
            className="text-stone-400 hover:text-stone-600"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </label>
    </>
  )
}

function sectionId(name: string) {
  return `secao-${normalize(name).replace(/[^a-z0-9]+/g, "-")}`
}

/** Qual seção está no topo da tela (destaca o botão dela na barra). */
function useActiveSection(names: string[]) {
  const [active, setActive] = useState<string | null>(null)
  const key = names.join("|")
  useEffect(() => {
    const list = key ? key.split("|") : []
    if (list.length === 0) return
    const onScroll = () => {
      let current = list[0]
      for (const name of list) {
        const el = document.getElementById(sectionId(name))
        if (el && el.getBoundingClientRect().top <= 120) current = name
      }
      // No fim da página a última seção pode não chegar ao topo.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = list[list.length - 1]
      setActive(current)
    }
    const frame = window.requestAnimationFrame(onScroll)
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener("scroll", onScroll)
    }
  }, [key])
  return active && names.includes(active) ? active : (names[0] ?? null)
}

function ItemCard({
  item,
  quantity,
  onOpen,
  onQuickAdd,
}: {
  item: MenuItem
  quantity: number
  onOpen: () => void
  onQuickAdd?: () => void
}) {
  const extras = item.options.reduce((n, g) => n + g.options.length, 0)
  return (
    <div className="relative h-full">
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "flex h-full w-full gap-3 rounded-2xl bg-white p-3 text-left shadow-sm ring-1 ring-stone-200/70 transition hover:shadow-md hover:ring-stone-300 active:scale-[0.99]",
          quantity > 0 && "ring-2 ring-amber-400 hover:ring-amber-400",
          item.sold_out && "opacity-60"
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col py-0.5">
          <span className="text-[15px] font-semibold leading-snug text-stone-900">{item.name}</span>
          {item.description ? (
            <span className="mt-1 line-clamp-2 text-sm leading-snug text-stone-500">{item.description}</span>
          ) : null}
          <span className="mt-auto flex flex-wrap items-center gap-2 pt-2">
            {item.sold_out ? (
              <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-red-600">
                Esgotado
              </span>
            ) : (
              <span className="text-base font-bold tabular-nums text-amber-700">{money(item.price)}</span>
            )}
            {extras > 0 && !item.sold_out ? (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                + adicionais
              </span>
            ) : null}
          </span>
        </div>
        <ItemImage item={item} className="size-24 rounded-xl" />
      </button>
      {quantity > 0 ? (
        <span className="absolute -left-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-500 px-1.5 text-xs font-bold tabular-nums text-stone-900 shadow ring-2 ring-white">
          {quantity}
        </span>
      ) : null}
      {onQuickAdd ? (
        <button
          type="button"
          aria-label={`Adicionar ${item.name} ao pedido`}
          onClick={onQuickAdd}
          className="absolute bottom-1.5 right-1.5 flex size-9 items-center justify-center rounded-full bg-stone-900 text-white shadow-lg ring-2 ring-white active:scale-95"
        >
          <Plus className="size-5" />
        </button>
      ) : null}
    </div>
  )
}

function ItemImage({ item, className }: { item: MenuItem; className?: string }) {
  if (item.image_url) {
    return (
      <img
        src={item.image_url}
        alt=""
        loading="lazy"
        className={cn("shrink-0 object-cover", item.sold_out && "grayscale", className)}
      />
    )
  }
  // Sem foto: bloco discreto com a inicial (não compete com os pratos que têm foto).
  const [from, to] = PLACEHOLDER_TONES[hash(item.name) % PLACEHOLDER_TONES.length]
  return (
    <div
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center bg-gradient-to-br", from, to, item.sold_out && "grayscale", className)}
    >
      <span className="text-3xl font-black text-stone-900/25">{item.name.trim().charAt(0).toUpperCase()}</span>
    </div>
  )
}

function ItemSheet({ item, onClose }: { item: MenuItem; onClose: () => void }) {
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
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={item.name}>
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white pb-6 shadow-2xl sm:rounded-3xl">
        <button
          type="button"
          aria-label="Fechar"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 flex size-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur"
        >
          <X className="size-5" />
        </button>
        <ItemImage item={item} className="h-56 w-full rounded-t-3xl sm:rounded-t-3xl [&>span]:text-7xl" />
        <div className="px-5 pt-5">
          <h3 className="text-2xl font-bold leading-tight text-stone-900">{item.name}</h3>
          {item.description ? <p className="mt-2 text-[15px] leading-relaxed text-stone-600">{item.description}</p> : null}
          <p className="mt-4 text-2xl font-extrabold tabular-nums text-amber-700">
            {item.sold_out ? <span className="text-red-600">Esgotado hoje</span> : money(item.price)}
          </p>

          {item.options.map((group) => (
            <div key={group.id} className="mt-6">
              <div className="flex items-baseline justify-between gap-2 rounded-xl bg-stone-100 px-3 py-2">
                <span className="text-sm font-bold text-stone-800">{group.name}</span>
                <span className="text-xs text-stone-500">{optionRule(group.min, group.max)}</span>
              </div>
              <ul className="divide-y divide-stone-100">
                {group.options.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-3 text-[15px]">
                    <span className="text-stone-800">{o.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-stone-600">
                      {o.price > 0 ? `+ ${money(o.price)}` : "grátis"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <p className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-center text-sm font-medium text-amber-900">
            Peça ao garçom informando o nome do prato.
          </p>
        </div>
      </div>
    </div>
  )
}

function optionRule(min: number, max: number) {
  if (min > 0 && max === min) return `Escolha ${min}`
  if (min > 0) return `Obrigatório · até ${max}`
  return max > 0 ? `Opcional · até ${max}` : "Opcional"
}

function LoadingState() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse px-4 pt-10 sm:px-6">
      <div className="h-8 w-2/3 rounded-lg bg-stone-200" />
      <div className="mt-2 h-4 w-1/3 rounded bg-stone-200" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="mt-4 flex gap-3 rounded-2xl bg-white p-3 ring-1 ring-stone-200/70">
          <div className="flex-1 space-y-2 py-1">
            <div className="h-4 w-1/2 rounded bg-stone-200" />
            <div className="h-3 w-5/6 rounded bg-stone-100" />
            <div className="h-4 w-1/4 rounded bg-stone-200" />
          </div>
          <div className="size-24 rounded-xl bg-stone-200" />
        </div>
      ))}
      <p className="sr-only">Carregando o cardápio...</p>
    </div>
  )
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-20 text-center">
      <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-stone-200/70">
        <UtensilsCrossed className="size-7 text-stone-500" />
      </div>
      <p className="text-lg font-bold text-stone-800">{title}</p>
      <p className="mt-1 text-sm text-stone-500">{text}</p>
    </div>
  )
}

const PLACEHOLDER_TONES: Array<[string, string]> = [
  ["from-amber-100", "to-orange-200"],
  ["from-rose-100", "to-red-200"],
  ["from-emerald-100", "to-teal-200"],
  ["from-orange-100", "to-amber-200"],
  ["from-lime-100", "to-green-200"],
  ["from-stone-100", "to-stone-200"],
]

function hash(text: string) {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}

function normalize(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

function groupSections(menu: PublicMenu | null | undefined) {
  const map = new Map<string, MenuItem[]>()
  for (const item of menu?.items ?? []) {
    const list = map.get(item.section) ?? []
    list.push(item)
    map.set(item.section, list)
  }
  return [...map.entries()].map(([name, items]) => ({ name, items }))
}

function Shell({ children, padBottom }: { children: React.ReactNode; padBottom?: boolean }) {
  return (
    <div className="min-h-screen bg-[#faf7f2] text-stone-900 antialiased">
      {children}
      <div className={cn("flex items-center justify-center gap-1 pt-2 text-[11px] text-stone-400", padBottom ? "pb-28" : "pb-8")}>
        <UtensilsCrossed className="size-3" />
        {PRODUCT_NAME}
      </div>
    </div>
  )
}

/** Estado do pedido pelo celular de uma mesa: carrinho, envio, acompanhamento e chamadas. */
function useTableOrdering(token: string | null, items: MenuItem[] | undefined) {
  const [rawCart, setCart] = useState<CartLine[]>(() => (token ? loadCart(token) : []))
  // O cardápio mudou (esgotou, saiu, mudou o preço): o carrinho acompanha.
  const cart = useMemo(() => (items ? reconcileCart(rawCart, items) : rawCart), [items, rawCart])
  const [orderIds, setOrderIds] = useState(() => (token ? loadOrderIds(token).map((o) => o.id) : []))
  const [name, setNameState] = useState(loadName)
  const [cartOpen, setCartOpen] = useState(false)
  const [ordersOpen, setOrdersOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [justSent, setJustSent] = useState(false)
  const [calling, setCalling] = useState<TableCallKind | null>(null)
  const [called, setCalled] = useState<TableCallKind | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (token) saveCart(token, cart)
  }, [cart, token])

  const orders = useQuery({
    queryKey: ["public-orders", token, orderIds],
    queryFn: () => getPublicOrders(orderIds),
    enabled: Boolean(token) && orderIds.length > 0,
    refetchInterval: 10_000,
  })

  const add = useCallback((line: CartLine) => setCart((current) => addLine(current, line)), [])
  const setQty = useCallback((key: string, qty: number) => setCart((current) => setLineQty(current, key, qty)), [])
  const setName = useCallback((value: string) => {
    setNameState(value)
    saveName(value)
  }, [])

  async function send() {
    if (!token || cart.length === 0) return
    setSending(true)
    setSendError(null)
    try {
      const id = await placePublicOrder({ tableToken: token, customerName: name.trim() || null, items: toOrderItems(cart) })
      setOrderIds(rememberOrder(token, id).map((o) => o.id))
      setCart([])
      setCartOpen(false)
      setOrdersOpen(true)
      setJustSent(true)
      window.setTimeout(() => setJustSent(false), 3000)
    } catch (error) {
      setSendError((error as Error).message)
    } finally {
      setSending(false)
    }
  }

  async function call(kind: TableCallKind) {
    if (!token) return
    setCalling(kind)
    setNotice(null)
    try {
      await callWaiter({ tableToken: token, kind })
      setCalled(kind)
      window.setTimeout(() => setCalled(null), 6000)
    } catch (error) {
      setNotice((error as Error).message)
    } finally {
      setCalling(null)
    }
  }

  return {
    cart,
    add,
    setQty,
    name,
    setName,
    cartOpen,
    setCartOpen,
    ordersOpen,
    setOrdersOpen,
    sending,
    sendError,
    send,
    justSent,
    orderIds,
    orders: orders.data ?? [],
    ordersLoading: orders.isLoading,
    calling,
    called,
    call,
    notice,
  }
}
