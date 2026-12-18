import { useCallback, useEffect, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"

import {
  getHomeOrder,
  getMenuProfile,
  menuLogout,
  placeHomeOrder,
  saveMenuProfile,
  type HomeOrderType,
  type HomePayment,
  type MenuAccountProfile,
  type PublicHome,
} from "@/services/homeOrdersApi"
import type { PublicMenu } from "@/services/tablesApi"

import type { DeliveryDetails } from "./deliveryInfo"
import {
  addressSummary,
  EMPTY_PROFILE,
  hasProfile,
  loadHomeOrders,
  loadMenuSession,
  loadProfile,
  normalizeProfile,
  rememberHomeOrder,
  saveMenuSession,
  saveProfile,
  upsertAddress,
  type HomeProfile,
} from "./homeCheckout"
import { homeTrackUrl } from "./menuLinks"
import { addLine, loadCart, reconcileCart, saveCart, setLineQty, toOrderItems, type CartLine } from "./publicCart"
import { orderToStoreMessage } from "./whatsapp"

type MenuItem = PublicMenu["items"][number]

export interface PlaceInput {
  type: HomeOrderType
  name: string
  phone: string
  address: DeliveryDetails | null
  addressLabel?: string
  payment: HomePayment
  changeFor: number | null
  notes: string | null
}

/** Pedido que acabou de ser enviado: o que a tela de "pedido feito" precisa (WhatsApp e Pix). */
export interface PlacedOrder {
  id: string
  code: number
  total: number
  type: HomeOrderType
  payment: HomePayment
  customerName: string
  whatsappText: string
}

/** Estado do pedido de casa: carrinho, cadastro do cliente, envio e acompanhamento. */
export function useHomeOrdering(orgId: string, home: PublicHome | null, items: MenuItem[] | undefined, pizza: PublicMenu["pizza"], store: string) {
  const token = home ? `home:${home.branch_id}` : null
  const [rawCart, setCart] = useState<CartLine[]>(() => (token ? loadCart(token) : []))
  const cart = useMemo(() => (items ? reconcileCart(rawCart, items, pizza) : rawCart), [items, rawCart, pizza])
  const [profile, setProfileState] = useState<HomeProfile>(loadProfile)
  // Cadastro confirmado por e-mail: token deste celular para o cadastro guardado na loja.
  const [session, setSession] = useState<string | null>(() => loadMenuSession(orgId))
  const [orderIds, setOrderIds] = useState(() => loadHomeOrders(orgId).map((o) => o.id))
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [ordersOpen, setOrdersOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [placed, setPlaced] = useState<PlacedOrder | null>(null)

  // O carrinho certo quando a filial muda (cliente escolheu outra unidade).
  const [cartToken, setCartToken] = useState(token)
  if (token !== cartToken) {
    setCartToken(token)
    setCart(token ? loadCart(token) : [])
  }

  useEffect(() => {
    if (token) saveCart(token, cart)
  }, [cart, token])

  const orders = useQuery({
    queryKey: ["public-home-orders", orderIds],
    queryFn: async () => (await Promise.all(orderIds.map((id) => getHomeOrder(id).catch(() => null)))).filter((o) => o !== null).reverse(),
    enabled: orderIds.length > 0,
    refetchInterval: 10_000,
  })

  const add = useCallback((line: CartLine) => setCart((current) => addLine(current, line)), [])
  const setQty = useCallback((key: string, qty: number) => setCart((current) => setLineQty(current, key, qty)), [])
  const dropSession = useCallback(() => {
    saveMenuSession(orgId, null)
    setSession(null)
  }, [orgId])

  const setProfile = useCallback(
    (next: HomeProfile) => {
      setProfileState(next)
      saveProfile(next)
      if (session) {
        saveMenuProfile(session, next).catch((e: Error) => {
          if (/Entre de novo/.test(e.message)) dropSession()
        })
      }
    },
    [session, dropSession]
  )

  // Ao abrir: o cadastro guardado na loja vence o do celular (pode ter mudado em outro aparelho).
  useEffect(() => {
    if (!session) return
    let alive = true
    getMenuProfile(session)
      .then((server) => {
        if (!alive) return
        if (!server) return dropSession()
        const next = normalizeProfile(server as Partial<HomeProfile>)
        if (hasProfile(next)) {
          setProfileState(next)
          saveProfile(next)
        }
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [session, dropSession])

  /** Código do e-mail conferido: guarda o token e junta o cadastro da loja com o deste celular. */
  const signIn = useCallback(
    (result: { token: string; profile: MenuAccountProfile }, local: HomeProfile) => {
      saveMenuSession(orgId, result.token)
      setSession(result.token)
      const server = normalizeProfile(result.profile as Partial<HomeProfile>)
      // Cadastro novo na loja: leva o que já estava neste celular. Já existente: vale o da loja,
      // somando os endereços deste celular que ainda não estavam lá.
      let next: HomeProfile = hasProfile(server) ? server : { ...local, email: server.email }
      if (hasProfile(server)) {
        for (const a of [...local.addresses].reverse()) {
          if (!next.addresses.some((b) => addressSummary(b.address) === addressSummary(a.address))) next = upsertAddress(next, a.address, a.label).profile
        }
      }
      setProfileState(next)
      saveProfile(next)
      saveMenuProfile(result.token, next).catch(() => undefined)
      return next
    },
    [orgId]
  )

  /** "Sair deste celular": apaga o cadastro do aparelho (o da loja continua guardado). */
  const signOut = useCallback(() => {
    if (session) menuLogout(session).catch(() => undefined)
    dropSession()
    setProfileState(EMPTY_PROFILE)
    saveProfile(EMPTY_PROFILE)
  }, [session, dropSession])

  /** Abre um pedido recebido por link (?pedido=): guarda no celular e mostra o acompanhamento. */
  const track = useCallback(
    (id: string) => {
      setOrderIds(rememberHomeOrder(orgId, id).map((o) => o.id))
      setOrdersOpen(true)
    },
    [orgId]
  )

  async function place(input: PlaceInput) {
    if (!home || cart.length === 0) return
    setSending(true)
    setSendError(null)
    try {
      const result = await placeHomeOrder({
        orgId,
        branchId: home.branch_id,
        type: input.type,
        name: input.name.trim(),
        phone: input.phone,
        address: input.type === "delivery" ? input.address : null,
        payment: input.payment,
        changeFor: input.payment === "cash" ? input.changeFor : null,
        notes: input.notes?.trim() || null,
        items: toOrderItems(cart),
      })
      // Cadastro do cliente: fica no celular para o próximo pedido.
      let next: HomeProfile = { ...profile, name: input.name.trim(), phone: input.phone }
      if (input.type === "delivery" && input.address) next = upsertAddress(next, input.address, input.addressLabel).profile
      setProfile(next)

      const reference = input.address?.reference?.trim() || null
      const address = input.address
        ? [[input.address.street, input.address.number].filter((v) => v.trim()).join(", "), input.address.complement, input.address.district, input.address.city]
            .map((v) => v.trim())
            .filter(Boolean)
            .join(" - ")
        : null
      setPlaced({
        id: result.id,
        code: result.code,
        total: result.total,
        type: input.type,
        payment: input.payment,
        customerName: input.name.trim(),
        whatsappText: orderToStoreMessage({
          code: result.code,
          type: input.type,
          store,
          customerName: input.name.trim(),
          items: cart.map((l) => ({ name: l.name, quantity: l.quantity, unit_price: l.unit_price, notes: l.notes, option_names: l.option_names })),
          fee: result.fee,
          total: result.total,
          payment: input.payment,
          changeFor: input.payment === "cash" ? input.changeFor : null,
          address,
          reference,
          notes: input.notes?.trim() || null,
          trackUrl: homeTrackUrl(orgId, result.id),
        }),
      })
      setOrderIds(rememberHomeOrder(orgId, result.id).map((o) => o.id))
      setCart([])
      setCheckoutOpen(false)
    } catch (error) {
      setSendError((error as Error).message)
    } finally {
      setSending(false)
    }
  }

  return {
    cart,
    add,
    setQty,
    profile,
    setProfile,
    signedIn: Boolean(session),
    signIn,
    signOut,
    checkoutOpen,
    setCheckoutOpen,
    ordersOpen,
    setOrdersOpen,
    profileOpen,
    setProfileOpen,
    sending,
    sendError,
    clearError: () => setSendError(null),
    place,
    placed,
    closePlaced: () => setPlaced(null),
    orderIds,
    orders: orders.data ?? [],
    ordersLoading: orders.isLoading,
    refetchOrders: orders.refetch,
    track,
  }
}

export type HomeOrdering = ReturnType<typeof useHomeOrdering>
