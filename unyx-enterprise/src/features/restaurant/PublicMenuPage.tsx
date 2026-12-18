import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useParams, useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { Bike, CalendarClock, ChefHat, Plus, Search, Smartphone, UtensilsCrossed, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { callWaiter, getPublicMenu, getPublicOrders, placePublicOrder, type PublicMenu, type TableCallKind } from "@/services/tablesApi"

import { CartBar, CartSheet, ItemOrderSheet, OrdersSheet, TableActions } from "./PublicMenuOrdering"
import { HomeBranchPicker, HomeCheckoutSheet, HomeInfoBar, HomeOrdersSheet, HomePlacedSheet, HomeProfileSheet, HomeWelcome } from "./PublicHomeOrdering"
import { hasProfile } from "./homeCheckout"
import { useHomeOrdering } from "./useHomeOrdering"
import { PublicPizzaSheet } from "./PublicPizzaSheet"
import {
  addLine,
  buildLine,
  loadCart,
  loadName,
  loadOrderIds,
  money,
  isOnlineFlavor,
  reconcileCart,
  rememberOrder,
  saveCart,
  saveName,
  setLineQty,
  toOrderItems,
  type CartLine,
} from "./publicCart"
import { PRODUCT_NAME } from "@/lib/brand"

import { menuTheme, menuThemeStyle, sectionEmoji } from "./menuThemes"

type MenuItem = PublicMenu["items"][number]

const UUID = /^[0-9a-f-]{36}$/i

/** Cardápio digital (QR Code da mesa): só leitura, sem login, pensado para o celular. */
export function PublicMenuPage() {
  const { orgId = "" } = useParams()
  const [params, setParams] = useSearchParams()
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
  const order = useTableOrdering(ordering ? tableToken : null, menu.data?.items, menu.data?.pizza)
  // Sem mesa no link: pedido de casa (delivery / retirada), se a loja ligou.
  const home = !tableToken ? (menu.data?.home ?? null) : null
  const homeOrder = useHomeOrdering(orgId, home, menu.data?.items, menu.data?.pizza, menu.data?.store ?? "")
  const canOrder = ordering || Boolean(home)
  const cartLines = home ? homeOrder.cart : order.cart
  const addToCart = home ? homeOrder.add : order.add
  const pizza = menu.data?.pizza ?? null
  const flavors = useMemo(() => (menu.data?.items ?? []).filter((i) => isOnlineFlavor(pizza, i)), [menu.data?.items, pizza])
  const inCart = useMemo(() => {
    const map = new Map<string, number>()
    for (const line of cartLines) map.set(line.product_id, (map.get(line.product_id) ?? 0) + line.quantity)
    return map
  }, [cartLines])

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

  // Link de acompanhamento (?pedido=...), que vai nas mensagens de WhatsApp.
  const trackParam = params.get("pedido")
  const { track } = homeOrder
  useEffect(() => {
    if (!trackParam || !UUID.test(trackParam)) return
    track(trackParam)
    setParams((current) => {
      const next = new URLSearchParams(current)
      next.delete("pedido")
      return next
    }, { replace: true })
  }, [trackParam, track, setParams])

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

  // Pedido de casa: cadastro rápido (nome e WhatsApp) antes de ver o cardápio. Quem chega pelo
  // link de acompanhamento ou já tem pedido neste celular entra direto.
  if (home && !hasProfile(homeOrder.profile) && homeOrder.orderIds.length === 0 && !trackParam) {
    return (
      <Shell theme={data.theme}>
        <MenuHeader menu={data} total={total} ordering={false} emojis={sections.map((s) => sectionEmoji(s.name))} />
        <main className="px-4 pb-6 sm:px-6">
          <HomeWelcome orgId={orgId} profile={homeOrder.profile} onSave={homeOrder.setProfile} onSignIn={homeOrder.signIn} />
        </main>
      </Shell>
    )
  }

  return (
    <Shell padBottom={cartLines.length > 0} theme={data.theme}>
      <MenuHeader menu={data} total={total} ordering={ordering} emojis={sections.map((s) => sectionEmoji(s.name))} />

      <nav className="sticky top-0 z-20 border-b border-stone-200/80 bg-[var(--m-page)]/95 backdrop-blur">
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
        {home ? (
          <div className="pt-4">
            <HomeInfoBar
              home={home}
              ordersCount={homeOrder.orderIds.length}
              profileName={homeOrder.profile.name.trim() || null}
              onOrders={() => homeOrder.setOrdersOpen(true)}
              onProfile={() => homeOrder.setProfileOpen(true)}
            />
          </div>
        ) : !tableToken && !branchId && data.home_branches && data.home_branches.length > 1 ? (
          <div className="pt-4">
            <HomeBranchPicker branches={data.home_branches} onPick={(id) => setParams({ filial: id })} />
          </div>
        ) : null}
        {data.reserved ? (
          <div role="status" className="menu-pop mt-4 flex items-start gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
            <CalendarClock className="mt-0.5 size-5 shrink-0 text-[var(--m-accent)]" />
            <div>
              <p className="font-bold text-stone-900">Esta mesa está reservada agora</p>
              <p className="text-sm text-stone-600">Dá para ver o cardápio, mas os pedidos por esta mesa estão fechados. Fale com o garçom para escolher outra mesa.</p>
            </div>
          </div>
        ) : null}
        {sections.length === 0 ? <EmptyState title="Nenhum item agora" text="Volte daqui a pouco ou fale com o garçom." /> : null}
        {sections.length > 0 && visible.length === 0 ? (
          <EmptyState title="Nada encontrado" text={`Nenhum item com “${query}”.`} />
        ) : null}

        {!term ? <Highlights items={data.items} onOpen={setOpen} /> : null}

        {visible.map((s) => (
          <section key={s.name} id={sectionId(s.name)} data-section={s.name} className="scroll-mt-20 pt-6">
            <div className="flex items-center gap-3 px-1 pb-3">
              <span aria-hidden className="menu-wiggle flex size-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--m-soft)] text-xl shadow-sm">
                {sectionEmoji(s.name)}
              </span>
              <div className="min-w-0">
                <h2 className="text-lg font-extrabold leading-tight tracking-tight text-stone-900 sm:text-xl">{s.name}</h2>
                <span className="mt-1 block h-1 w-8 rounded-full bg-[var(--m-accent)]" />
              </div>
              <span className="h-px flex-1 bg-stone-200" />
              <span className="text-xs font-medium text-stone-400">
                {s.items.length} {s.items.length === 1 ? "item" : "itens"}
              </span>
            </div>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {s.items.map((item, index) => (
                <li key={item.id} className="menu-rise" style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}>
                  <ItemCard
                    item={item}
                    emoji={sectionEmoji(s.name)}
                    quantity={inCart.get(item.id) ?? 0}
                    fromPrice={isOnlineFlavor(pizza, item)}
                    onOpen={() => setOpen(item)}
                    onQuickAdd={
                      canOrder && !item.sold_out && item.options.length === 0 && !isOnlineFlavor(pizza, item)
                        ? () => addToCart(buildLine(item, [], 1, null))
                        : undefined
                    }
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}

        <div className="mx-auto mt-10 max-w-xl rounded-3xl bg-[var(--m-soft)] px-5 py-5 text-center">
          <p className="text-2xl" aria-hidden>😋</p>
          <p className="mt-1 text-sm font-bold text-stone-900">Gostou de algo?</p>
          <p className="text-sm text-stone-600">
            {home
              ? `Monte o pedido e ${home.delivery && home.pickup ? "receba em casa ou retire na loja" : home.delivery ? "receba em casa" : "retire na loja"}.`
              : ordering
                ? "Toque no prato, monte o pedido e envie: ele vai direto para a equipe."
                : "Faça o seu pedido com o garçom."}
          </p>
        </div>
      </main>

      {open && canOrder && pizza && isOnlineFlavor(pizza, open) ? (
        <PublicPizzaSheet
          pizza={pizza}
          flavors={flavors}
          first={open}
          onClose={() => setOpen(null)}
          onAdd={(line) => {
            addToCart(line)
            setOpen(null)
          }}
        />
      ) : open && canOrder ? (
        <ItemOrderSheet
          item={open}
          image={<ItemImage item={open} emoji={sectionEmoji(open.section)} className="h-52 w-full [&>span]:text-7xl" />}
          onClose={() => setOpen(null)}
          onAdd={(line) => {
            addToCart(line)
            setOpen(null)
          }}
        />
      ) : open ? (
        <ItemSheet item={open} pizza={isOnlineFlavor(pizza, open) ? pizza : null} onClose={() => setOpen(null)} />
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
            <div role="status" className="menu-pop fixed inset-x-0 top-4 z-[60] mx-auto w-fit rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-xl">
              Pedido enviado!
            </div>
          ) : null}
        </>
      ) : null}

      {home ? (
        <>
          <CartBar cart={homeOrder.cart} onOpen={() => homeOrder.setCheckoutOpen(true)} />
          {homeOrder.checkoutOpen ? (
            <HomeCheckoutSheet
              home={home}
              cart={homeOrder.cart}
              profile={homeOrder.profile}
              sending={homeOrder.sending}
              error={homeOrder.sendError}
              onQty={homeOrder.setQty}
              onPlace={(input) => void homeOrder.place(input)}
              onClose={() => {
                homeOrder.clearError()
                homeOrder.setCheckoutOpen(false)
              }}
            />
          ) : null}
          {homeOrder.placed ? (
            <HomePlacedSheet
              placed={homeOrder.placed}
              home={home}
              onTrack={() => {
                homeOrder.closePlaced()
                homeOrder.setOrdersOpen(true)
              }}
              onClose={homeOrder.closePlaced}
            />
          ) : null}
          {homeOrder.profileOpen ? (
            <HomeProfileSheet
              orgId={orgId}
              profile={homeOrder.profile}
              signedIn={homeOrder.signedIn}
              onSave={homeOrder.setProfile}
              onSignIn={homeOrder.signIn}
              onSignOut={homeOrder.signOut}
              onClose={() => homeOrder.setProfileOpen(false)}
            />
          ) : null}
        </>
      ) : null}
      {homeOrder.ordersOpen ? (
        <HomeOrdersSheet
          orders={homeOrder.orders}
          loading={homeOrder.ordersLoading}
          home={home}
          onChanged={() => void homeOrder.refetchOrders()}
          onClose={() => homeOrder.setOrdersOpen(false)}
        />
      ) : null}
    </Shell>
  )
}

/** Topo: capa (foto da casa ou degradê), logo, nome, frase e a mesa do QR. */
function MenuHeader({ menu, total, ordering, emojis }: { menu: PublicMenu; total: number; ordering: boolean; emojis: string[] }) {
  const home = menu.table ? null : (menu.home ?? null)
  const floating = [...new Set(emojis)].slice(0, 4)
  return (
    <header
      className={cn("relative overflow-hidden rounded-b-[2rem] text-white shadow-lg sm:rounded-b-[2.5rem]", !menu.cover && "menu-hero-gradient")}
      style={{ backgroundImage: "linear-gradient(135deg, var(--m-hero-1), var(--m-hero-2) 55%, var(--m-hero-3))" }}
    >
      {menu.cover ? (
        <>
          <img src={menu.cover} alt="" className="absolute inset-0 size-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/10" />
        </>
      ) : (
        <>
          {/* Textura de pontinhos + emojis das seções: dá personalidade sem foto. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-25"
            style={{ backgroundImage: "radial-gradient(rgba(255,255,255,.35) 1px, transparent 1.5px)", backgroundSize: "18px 18px" }}
          />
          <div className="pointer-events-none absolute -right-16 -top-16 size-72 rounded-full bg-white/10 blur-2xl" />
          <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-1/2 select-none">
            {floating.map((e, i) => (
              <span
                key={e}
                className={cn("menu-float absolute text-5xl opacity-90 drop-shadow-xl sm:text-6xl lg:text-7xl", i >= 2 && "hidden sm:block")}
                style={
                  {
                    right: `${[6, 30, 18, 42][i]}%`,
                    top: `${[10, 5, 40, 36][i]}%`,
                    transform: `rotate(${[-14, 10, 8, -8][i]}deg)`,
                    "--tilt": `${[-6, 16, 2, -14][i]}deg`,
                    "--float-duration": `${[5, 6.5, 5.8, 7][i]}s`,
                    animationDelay: `${i * -1.3}s`,
                  } as React.CSSProperties
                }
              >
                {e}
              </span>
            ))}
          </div>
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
        </>
      )}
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
        {menu.reserved && menu.table ? (
          <p className="menu-pop relative inline-flex w-fit items-center gap-1.5 self-start rounded-full bg-white px-3 py-1.5 text-sm font-bold text-stone-900 shadow-lg sm:self-end">
            <CalendarClock className="size-4" />
            Mesa {menu.table} · reservada
          </p>
        ) : ordering ? (
          <p className="menu-pop relative inline-flex w-fit items-center gap-1.5 self-start rounded-full bg-[var(--m-hl)] px-3 py-1.5 text-sm font-bold text-[var(--m-hl-ink)] shadow-lg sm:self-end">
            <Smartphone className="size-4" />
            Mesa {menu.table} · peça pelo celular
          </p>
        ) : home ? (
          <p className="menu-pop relative inline-flex w-fit items-center gap-1.5 self-start rounded-full bg-[var(--m-hl)] px-3 py-1.5 text-sm font-bold text-[var(--m-hl-ink)] shadow-lg sm:self-end">
            <Bike className="size-4" />
            {home.delivery && home.pickup ? "Delivery e retirada" : home.delivery ? "Delivery" : "Retirada na loja"}
          </p>
        ) : null}
      </div>
    </header>
  )
}

function StoreLogo({ name, logo }: { name: string; logo?: string | null }) {
  return (
    <div className="menu-pop flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-xl ring-4 ring-white/90 sm:size-28">
      {logo ? (
        <img src={logo} alt={`Logo ${name}`} className="size-full object-contain p-1" />
      ) : (
        <span className="text-3xl font-black text-[var(--m-accent)] sm:text-5xl" aria-hidden>
          {name.trim().charAt(0).toUpperCase() || <ChefHat className="size-9" />}
        </span>
      )}
    </div>
  )
}

function SectionChip({ name, count, active }: { name: string; count: number; active: boolean }) {
  const emoji = sectionEmoji(name)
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
        active
          ? "bg-[var(--m-accent)] text-[var(--m-ink)] shadow-md"
          : "bg-white text-stone-700 ring-1 ring-stone-200 hover:ring-[var(--m-accent)]"
      )}
    >
      <span aria-hidden>{emoji}</span>
      {name}
      <span className={cn("text-xs tabular-nums", active ? "opacity-70" : "text-stone-400")}>{count}</span>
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
          "items-center gap-2 rounded-full bg-white px-3.5 py-2 text-stone-900 ring-1 ring-stone-200 focus-within:ring-2 focus-within:ring-[var(--m-accent)]",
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
  emoji,
  quantity,
  onOpen,
  onQuickAdd,
  fromPrice,
}: {
  item: MenuItem
  emoji: string
  quantity: number
  /** Sabor de pizza: o preço mostrado é o do menor tamanho. */
  fromPrice?: boolean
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
          "flex h-full w-full gap-3 rounded-2xl bg-white p-3 text-left shadow-sm ring-1 ring-stone-200/70 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:ring-stone-300 active:scale-[0.98]",
          quantity > 0 && "ring-2 ring-[var(--m-accent)] hover:ring-[var(--m-accent)]",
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
              <span className="text-base font-extrabold tabular-nums text-[var(--m-price)]">{fromPrice ? <span className="text-xs font-semibold text-stone-500">a partir de </span> : null}
                {money(item.price)}
              </span>
            )}
            {extras > 0 && !item.sold_out ? (
              <span className="rounded-full bg-[var(--m-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--m-price)]">
                + adicionais
              </span>
            ) : null}
          </span>
        </div>
        <ItemImage item={item} emoji={emoji} className="size-24 rounded-xl" />
      </button>
      {quantity > 0 ? (
        <span key={quantity} className="menu-bump absolute -left-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-[var(--m-hl)] px-1.5 text-xs font-bold tabular-nums text-[var(--m-hl-ink)] shadow ring-2 ring-white">
          {quantity}
        </span>
      ) : null}
      {onQuickAdd ? (
        <button
          type="button"
          aria-label={`Adicionar ${item.name} ao pedido`}
          onClick={onQuickAdd}
          className="absolute bottom-1.5 right-1.5 flex size-9 items-center justify-center rounded-full bg-[var(--m-accent)] text-[var(--m-ink)] shadow-lg ring-2 ring-white transition hover:scale-105 active:scale-95"
        >
          <Plus className="size-5" />
        </button>
      ) : null}
    </div>
  )
}

function ItemImage({ item, emoji, className }: { item: MenuItem; emoji?: string; className?: string }) {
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
  // Sem foto: emoji da seção num fundo da cor da casa (com leve variação por item).
  const tilt = (hash(item.name) % 5) * 4 - 8
  return (
    <div
      aria-hidden
      className={cn("relative flex shrink-0 items-center justify-center overflow-hidden bg-[var(--m-soft)]", item.sold_out && "grayscale", className)}
    >
      <span
        className="pointer-events-none absolute inset-0 opacity-[0.12]"
        style={{ backgroundImage: "radial-gradient(var(--m-accent) 0.8px, transparent 1.2px)", backgroundSize: "10px 10px" }}
      />
      <span className="relative text-4xl drop-shadow-sm" style={{ transform: `rotate(${tilt}deg)` }}>
        {emoji ?? sectionEmoji(item.section)}
      </span>
    </div>
  )
}

/** Destaques: os itens com foto, em faixa horizontal (só aparece se a casa tiver fotos). */
function Highlights({ items, onOpen }: { items: MenuItem[]; onOpen: (item: MenuItem) => void }) {
  const list = items.filter((i) => i.image_url && !i.sold_out).slice(0, 10)
  if (list.length < 2) return null
  return (
    <section className="pt-6">
      <div className="flex items-center gap-2 px-1 pb-3">
        <span aria-hidden className="text-xl">⭐</span>
        <h2 className="text-lg font-extrabold tracking-tight text-stone-900 sm:text-xl">Destaques da casa</h2>
      </div>
      <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:-mx-6 sm:px-6">
        {list.map((item) => (
          <li key={item.id} className="menu-pop w-44 shrink-0 snap-start sm:w-56">
            <button
              type="button"
              onClick={() => onOpen(item)}
              className="group relative block aspect-[4/5] w-full overflow-hidden rounded-3xl text-left shadow-md active:scale-[0.98]"
            >
              <img src={item.image_url ?? ""} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition duration-300 group-hover:scale-105" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
              <span className="absolute inset-x-0 bottom-0 p-3 text-white">
                <span className="line-clamp-2 text-sm font-bold leading-tight">{item.name}</span>
                <span className="mt-1.5 inline-block rounded-full bg-[var(--m-hl)] px-2 py-0.5 text-xs font-extrabold tabular-nums text-[var(--m-hl-ink)]">
                  {money(item.price)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ItemSheet({ item, pizza, onClose }: { item: MenuItem; pizza: PublicMenu["pizza"]; onClose: () => void }) {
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
      <div className="menu-slide-up relative max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white pb-6 shadow-2xl sm:rounded-3xl">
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
          <p className="mt-4 text-2xl font-extrabold tabular-nums text-[var(--m-price)]">
            {item.sold_out ? <span className="text-red-600">Esgotado hoje</span> : pizza ? `a partir de ${money(item.price)}` : money(item.price)}
          </p>

          {pizza && !item.sold_out ? (
            <div className="mt-6">
              <div className="flex items-baseline justify-between gap-2 rounded-xl bg-stone-100 px-3 py-2">
                <span className="text-sm font-bold text-stone-800">Tamanhos</span>
                <span className="text-xs text-stone-500">dá para pedir meio a meio</span>
              </div>
              <ul className="divide-y divide-stone-100">
                {pizza.sizes
                  .filter((sz) => item.pizza_prices?.[sz.id] != null)
                  .map((sz) => (
                    <li key={sz.id} className="flex items-center justify-between gap-3 px-3 py-3 text-[15px]">
                      <span className="text-stone-800">
                        {sz.name}{" "}
                        <span className="text-xs text-stone-500">
                          · {sz.slices} fatias · {sz.max_flavors === 1 ? "1 sabor" : `até ${sz.max_flavors} sabores`}
                        </span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-stone-600">{money(Number(item.pizza_prices?.[sz.id]))}</span>
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}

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

          <p className="mt-6 rounded-xl bg-[var(--m-soft)] px-4 py-3 text-center text-sm font-medium text-stone-800">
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

function Shell({ children, padBottom, theme }: { children: React.ReactNode; padBottom?: boolean; theme?: string | null }) {
  return (
    <div className="min-h-screen bg-[var(--m-page)] text-stone-900 antialiased" style={menuThemeStyle(menuTheme(theme))}>
      {children}
      <div className={cn("flex items-center justify-center gap-1 pt-2 text-[11px] text-stone-400", padBottom ? "pb-28" : "pb-8")}>
        <UtensilsCrossed className="size-3" />
        {PRODUCT_NAME}
      </div>
    </div>
  )
}

/** Estado do pedido pelo celular de uma mesa: carrinho, envio, acompanhamento e chamadas. */
function useTableOrdering(token: string | null, items: MenuItem[] | undefined, pizza: PublicMenu["pizza"]) {
  const [rawCart, setCart] = useState<CartLine[]>(() => (token ? loadCart(token) : []))
  // O cardápio mudou (esgotou, saiu, mudou o preço): o carrinho acompanha.
  const cart = useMemo(() => (items ? reconcileCart(rawCart, items, pizza) : rawCart), [items, rawCart, pizza])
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
