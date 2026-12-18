import { useMemo, useState } from "react"
import { Banknote, Bike, ChefHat, Clock, CreditCard, ListChecks, MapPin, MessageCircle, Pause, Phone, Play, Plus, ShoppingBag, UtensilsCrossed } from "lucide-react"

import { useAuth } from "@/app/providers/auth-context"
import { Button } from "@/components/ui/button"
import { useHomeSettings, usePendingHomeOrders, useSetHomePaused } from "@/hooks/useHomeOrders"
import { useOrganization } from "@/hooks/useUnyxData"
import {
  useOpenDeliveryOrder,
  useOpenTableOrder,
  useOpenTableOrders,
  useRestaurantTables,
  useSetDeliveryDispatched,
  useSetDeliveryPayment,
} from "@/hooks/useTables"
import { cn } from "@/lib/utils"
import type { TableOrder } from "@/services/tablesApi"

import { formatBRL } from "../erp/helpers"
import { DeliveryOrderDialog } from "./DeliveryOrderDialog"
import { DELIVERY_PAYMENTS, paymentLine, readDetails, type DeliveryPayment } from "./deliveryInfo"
import { HomeOrdersInbox } from "./HomeOrdersInbox"
import { OpenOrderDialog, type OpenInput } from "./OpenOrderDialog"
import { TableOrderDialog, type TableDialogMode } from "./TableOrderDialog"
import { activeItems, elapsedLabel, kitchenPending, minutesUntil, orderSubtotal, orderTitle, takeawayStatus } from "./tableMath"
import { useNow } from "./useNow"
import { dispatchedMessage, helloMessage, readyForPickupMessage, waLink } from "./whatsapp"

// Aba "Delivery" do PDV do restaurante: o caixa atende o telefone/WhatsApp, abre o pedido de
// entrega ou retirada, lança os itens (vão para a cozinha e a impressora), despacha e cobra.

type Lane = "all" | "delivery" | "pickup"

const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })

export function DeliveryWorkspace({ branchId, onCharge }: { branchId: string; onCharge: (orderId: string) => void }) {
  const orders = useOpenTableOrders(branchId || null)
  const tables = useRestaurantTables(branchId || null)
  const openDelivery = useOpenDeliveryOrder()
  const openOrder = useOpenTableOrder()
  const dispatch = useSetDeliveryDispatched()
  const setPayment = useSetDeliveryPayment()
  const now = useNow()
  const [lane, setLane] = useState<Lane>("all")
  const [opening, setOpening] = useState<"delivery" | "pickup" | null>(null)
  const [selection, setSelection] = useState<{ id: string; mode: TableDialogMode } | null>(null)
  const { profile } = useAuth()
  const organization = useOrganization()
  const store = organization.data?.trade_name || organization.data?.name || "nossa loja"
  const homeSettings = useHomeSettings(branchId || null)
  const homeOn = Boolean(homeSettings.data?.home_orders)
  const pendingHome = usePendingHomeOrders(branchId || null, homeOn)
  const pauseHome = useSetHomePaused()

  const all = useMemo(() => orders.data ?? [], [orders.data])
  const list = all
    .filter((o) => o.service_type === "delivery" || o.service_type === "pickup")
    .sort((a, b) => (a.pickup_at ?? a.opened_at).localeCompare(b.pickup_at ?? b.opened_at))
  const visible = list.filter((o) => lane === "all" || o.service_type === lane)
  const items = list.flatMap((o) => activeItems(o))
  const inKitchen = items.filter((i) => kitchenPending(i) && i.status !== "ready").length
  const ready = list.filter((o) => activeItems(o).some((i) => i.status === "ready")).length
  const out = list.filter((o) => o.dispatched_at).length
  const selected = all.find((o) => o.id === selection?.id) ?? null

  async function start(type: "delivery" | "pickup", input: OpenInput) {
    const id =
      type === "delivery"
        ? await openDelivery.mutateAsync({
            branchId,
            customerName: input.customerName ?? "",
            customerPhone: input.customerPhone ?? "",
            address: input.address ?? "",
            fee: input.deliveryFee ?? 0,
            eta: input.pickupAt,
          })
        : await openOrder.mutateAsync({
            branchId,
            tableId: null,
            label: null,
            guests: 1,
            customerName: input.customerName,
            serviceType: "pickup",
            customerPhone: input.customerPhone,
            pickupAt: input.pickupAt,
          })
    setOpening(null)
    // Pedido recém-aberto vai direto para o cardápio.
    setSelection({ id, mode: "order" })
  }

  const lanes: Array<{ value: Lane; label: string; count: number }> = [
    { value: "all", label: "Todos", count: list.length },
    { value: "delivery", label: "Delivery", count: list.filter((o) => o.service_type === "delivery").length },
    { value: "pickup", label: "Retirada", count: list.filter((o) => o.service_type === "pickup").length },
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-gray-950 text-white">
      <div className="grid gap-2 border-b border-gray-800 p-3 sm:grid-cols-3">
        <Metric icon={<ChefHat className="size-4" />} label="Itens na cozinha" value={inKitchen} tone="text-yellow-300" />
        <Metric icon={<UtensilsCrossed className="size-4" />} label="Pedidos prontos" value={ready} tone="text-green-300" />
        <Metric icon={<Bike className="size-4" />} label="Saíram para entrega" value={out} tone="text-blue-300" />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-gray-800 px-3 py-2">
        <div className="inline-flex rounded-lg bg-gray-900 p-1">
          {lanes.map((l) => (
            <button
              key={l.value}
              type="button"
              aria-pressed={lane === l.value}
              onClick={() => setLane(l.value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-semibold",
                lane === l.value ? "bg-white text-gray-950" : "text-gray-300 hover:text-white"
              )}
            >
              {l.label}
              <span className={cn("rounded-full px-1.5 text-xs", lane === l.value ? "bg-gray-200" : "bg-gray-800")}>{l.count}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {homeOn && homeSettings.data ? (
            <Button
              type="button"
              variant="outline"
              className={cn("border-gray-700 bg-gray-900 text-white hover:bg-gray-800", homeSettings.data.home_paused && "border-amber-500 text-amber-300")}
              disabled={pauseHome.isPending}
              title={homeSettings.data.home_paused ? "O cardápio volta a aceitar pedidos de casa" : "O cardápio avisa o cliente e não aceita pedidos de casa até você liberar"}
              onClick={() => pauseHome.mutate({ branchId, paused: !homeSettings.data?.home_paused })}
            >
              {homeSettings.data.home_paused ? <Play className="size-4" /> : <Pause className="size-4" />}
              {homeSettings.data.home_paused ? "Retomar pedidos online" : "Pausar pedidos online"}
            </Button>
          ) : null}
          <Button type="button" className="bg-sky-600 hover:bg-sky-500" disabled={!branchId} onClick={() => setOpening("delivery")}>
            <Bike className="size-4" />
            Novo delivery
          </Button>
          <Button type="button" className="bg-amber-500 hover:bg-amber-400" disabled={!branchId} onClick={() => setOpening("pickup")}>
            <ShoppingBag className="size-4" />
            Nova retirada
          </Button>
        </div>
      </div>

      {homeOn && profile ? (
        <HomeOrdersInbox
          orders={pendingHome.data ?? []}
          orgId={profile.organization_id}
          store={store}
          now={now}
          etaDefaults={{ delivery: homeSettings.data?.delivery_eta_min ?? 45, pickup: homeSettings.data?.pickup_eta_min ?? 20 }}
        />
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {orders.isLoading ? (
          <p className="py-10 text-center text-sm text-gray-400">Carregando pedidos...</p>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center text-gray-400">
            <Bike className="size-10" />
            <p className="text-sm">Nenhum pedido de {lane === "pickup" ? "retirada" : lane === "delivery" ? "delivery" : "delivery ou retirada"} em aberto.</p>
            <p className="max-w-md text-xs text-gray-500">
              Cliente ligou ou mandou mensagem? Abra o pedido, lance os itens e eles vão direto para a cozinha.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {visible.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                now={now}
                store={store}
                onItems={() => setSelection({ id: order.id, mode: "order" })}
                onDetails={() => setSelection({ id: order.id, mode: "details" })}
                onDispatch={() => dispatch.mutate({ orderId: order.id, dispatched: !order.dispatched_at })}
                onCharge={() => onCharge(order.id)}
                onPayment={(payment) => {
                  // Troca a forma; o troco só fica se continuar em dinheiro.
                  const changeFor = payment === "cash" ? (order.delivery_change_for ?? null) : null
                  setPayment.mutate({ orderId: order.id, payment, changeFor })
                }}
              />
            ))}
          </div>
        )}
      </div>

      {opening === "delivery" ? (
        <DeliveryOrderDialog
          branchId={branchId}
          pending={openDelivery.isPending}
          onCancel={() => setOpening(null)}
          onConfirm={async (input) => {
            const id = await openDelivery.mutateAsync({
              branchId,
              customerName: input.customerName,
              customerPhone: input.customerPhone,
              address: input.address,
              fee: input.deliveryFee,
              eta: input.pickupAt,
              details: { ...input.details },
              payment: input.payment,
              changeFor: input.changeFor,
              notes: input.notes,
            })
            setOpening(null)
            setSelection({ id, mode: "order" })
          }}
        />
      ) : opening ? (
        <OpenOrderDialog
          type={opening}
          table={null}
          pending={openDelivery.isPending || openOrder.isPending}
          onCancel={() => setOpening(null)}
          onConfirm={(input) => start(opening, input)}
        />
      ) : null}

      {selected ? (
        <TableOrderDialog
          key={selected.id}
          order={selected}
          tables={tables.data ?? []}
          busyTableIds={new Set(all.flatMap((o) => (o.table_id ? [o.table_id] : [])))}
          initialMode={selection?.mode}
          orders={all}
          onSwitchOrder={(orderId) => setSelection(orderId ? { id: orderId, mode: "details" } : null)}
          onClose={() => setSelection(null)}
        />
      ) : null}
    </div>
  )
}

function Metric({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone: string }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-gray-800 bg-gray-900 px-3 py-2">
      <span className="inline-flex items-center gap-2 text-sm text-gray-300">
        {icon}
        {label}
      </span>
      <span className={cn("text-2xl font-black tabular-nums", tone)}>{value}</span>
    </div>
  )
}

function OrderCard({
  order,
  now,
  store,
  onItems,
  onDetails,
  onDispatch,
  onCharge,
  onPayment,
}: {
  order: TableOrder
  now: number
  store: string
  onPayment: (payment: DeliveryPayment | null) => void
  onItems: () => void
  onDetails: () => void
  onDispatch: () => void
  onCharge: () => void
}) {
  const isDelivery = order.service_type === "delivery"
  const left = order.pickup_at ? minutesUntil(order.pickup_at, now) : null
  const late = left !== null && left < 0 && !order.dispatched_at
  const status = order.dispatched_at ? "Saiu para entrega" : takeawayStatus(order)
  const lines = activeItems(order)
  const hasItems = lines.length > 0
  const reference = readDetails(order.delivery_details)?.reference
  const payLine = paymentLine(order.delivery_payment, order.delivery_change_for, orderSubtotal(order))
  // WhatsApp com a mensagem certa para o momento: saiu para entrega, pronto para retirar ou uma conversa.
  const who = { code: order.online_code ?? order.code, store, customerName: order.customer_name ?? "cliente" }
  const whatsapp = waLink(
    order.customer_phone,
    isDelivery && order.dispatched_at
      ? dispatchedMessage({ ...who, total: orderSubtotal(order), paymentLine: payLine })
      : !isDelivery && status === "Pronto"
        ? readyForPickupMessage(who)
        : helloMessage(who)
  )

  return (
    <article
      className={cn(
        "flex flex-col gap-2 rounded-xl border-2 bg-gray-900 p-3 text-sm",
        late ? "border-red-500" : status === "Pronto" ? "border-emerald-500" : order.dispatched_at ? "border-sky-600" : "border-gray-800"
      )}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-gray-400">
            {isDelivery ? <Bike className="size-3.5 text-blue-300" /> : <ShoppingBag className="size-3.5 text-yellow-300" />}
            {isDelivery ? "Delivery" : "Retirada"} · nº {order.code}
            {order.online_code ? <span className="rounded bg-violet-500/20 px-1 text-violet-300">Online #{order.online_code}</span> : null}
          </div>
          <div className="truncate text-base font-bold">{order.customer_name ?? orderTitle(order)}</div>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-bold",
            status === "Pronto"
              ? "bg-emerald-500 text-gray-950"
              : status === "Na cozinha"
                ? "bg-amber-500/20 text-yellow-300"
                : order.dispatched_at
                  ? "bg-sky-500/20 text-blue-300"
                  : "bg-gray-800 text-gray-300"
          )}
        >
          {status}
        </span>
      </header>

      {order.customer_phone ? (
        <div className="flex flex-wrap items-center gap-2">
          <a href={`tel:${order.customer_phone}`} className="inline-flex items-center gap-1.5 text-gray-300 hover:underline">
            <Phone className="size-3.5" />
            {order.customer_phone}
          </a>
          {whatsapp ? (
            <a
              href={whatsapp}
              target="_blank"
              rel="noreferrer"
              aria-label={`WhatsApp ${orderTitle(order)}`}
              title={isDelivery && order.dispatched_at ? "Avisar que saiu para entrega" : !isDelivery && status === "Pronto" ? "Avisar que está pronto para retirar" : "Conversar com o cliente"}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <MessageCircle className="size-3.5" />
              {isDelivery && order.dispatched_at ? "Avisar: saiu" : !isDelivery && status === "Pronto" ? "Avisar: pronto" : "WhatsApp"}
            </a>
          ) : null}
        </div>
      ) : null}
      {order.delivery_address ? (
        <p className="flex items-start gap-1.5 text-gray-300">
          <MapPin className="mt-0.5 size-3.5 shrink-0" />
          <span className="line-clamp-2">
            {order.delivery_address}
            {reference ? <span className="text-gray-500"> · Ref.: {reference}</span> : null}
          </span>
        </p>
      ) : null}
      {isDelivery ? (
        <label className="flex items-center gap-1.5 text-gray-300">
          <Banknote className="size-3.5 shrink-0" />
          <select
            aria-label={`Pagamento ${orderTitle(order)}`}
            value={order.delivery_payment ?? ""}
            onChange={(e) => onPayment((e.target.value || null) as DeliveryPayment | null)}
            className="rounded border border-gray-700 bg-gray-800 px-1.5 py-0.5 text-xs text-white"
          >
            <option value="">Pagamento não informado</option>
            {DELIVERY_PAYMENTS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          {payLine && order.delivery_payment !== "cash" ? null : payLine ? <span className="text-xs font-semibold text-yellow-300">{payLine.replace(/^Dinheiro · /, "")}</span> : null}
        </label>
      ) : null}
      {!isDelivery && payLine ? (
        <p className="flex items-center gap-1.5 text-xs text-gray-300">
          <Banknote className="size-3.5 shrink-0" />
          {payLine.replace("na entrega", "na retirada")}
        </p>
      ) : null}
      {order.notes ? <p className="text-xs italic text-yellow-300">Obs.: {order.notes}</p> : null}

      {hasItems ? (
        <ul className="space-y-0.5 rounded-lg bg-gray-950/60 px-2 py-1.5 text-xs text-gray-300">
          {lines.slice(0, 4).map((item) => (
            <li key={item.id} className="flex justify-between gap-2">
              <span className="truncate">
                {Number(item.quantity)}× {item.product_name}
              </span>
              <span className={cn("shrink-0", item.status === "ready" ? "text-green-300" : item.status === "preparing" ? "text-yellow-300" : "text-gray-500")}>
                {item.status === "ready" ? "pronto" : item.status === "preparing" ? "preparando" : item.status === "delivered" ? "ok" : item.station === "none" ? "" : "na fila"}
              </span>
            </li>
          ))}
          {lines.length > 4 ? <li className="text-gray-500">+ {lines.length - 4} item(ns)</li> : null}
        </ul>
      ) : (
        <p className="rounded-lg bg-gray-950/60 px-2 py-1.5 text-xs text-yellow-300">Sem itens ainda: lance o pedido.</p>
      )}

      <div className="flex items-center justify-between text-xs">
        <span className={cn("inline-flex items-center gap-1", late ? "font-bold text-red-500" : "text-gray-400")}>
          <Clock className="size-3.5" />
          {order.dispatched_at
            ? `Saiu ${timeLabel(order.dispatched_at)}`
            : order.pickup_at
              ? `${isDelivery ? "Entregar" : "Retirar"} até ${timeLabel(order.pickup_at)}`
              : "Sem horário"}
          {order.dispatched_at || left === null ? "" : late ? ` · atrasado ${elapsedLabel(-left)}` : ` · faltam ${elapsedLabel(left)}`}
        </span>
        <span className="text-base font-bold tabular-nums">{formatBRL(orderSubtotal(order))}</span>
      </div>

      <div className="mt-auto grid grid-cols-2 gap-1.5 pt-1">
        <Button type="button" size="sm" className="h-8" aria-label={`Lançar itens ${orderTitle(order)}`} onClick={onItems}>
          <Plus className="size-4" />
          Lançar itens
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8"
          aria-label={`Detalhes ${orderTitle(order)}`}
          onClick={onDetails}
        >
          <ListChecks className="size-4" />
          Detalhes
        </Button>
        {isDelivery ? (
          <Button
            type="button"
            size="sm"
            variant={order.dispatched_at ? "outline" : "default"}
            className={cn("h-8", !order.dispatched_at && "bg-sky-600 hover:bg-sky-500")}
            aria-label={order.dispatched_at ? `Desfazer saída ${orderTitle(order)}` : `Saiu para entrega ${orderTitle(order)}`}
            disabled={!hasItems}
            title={!hasItems ? "Lance os itens antes de despachar" : undefined}
            onClick={onDispatch}
          >
            <Bike className="size-4" />
            {order.dispatched_at ? "Desfazer saída" : "Saiu"}
          </Button>
        ) : (
          <span />
        )}
        <Button
          type="button"
          size="sm"
          className="h-8 bg-emerald-600 hover:bg-emerald-500"
          aria-label={`Cobrar ${orderTitle(order)}`}
          disabled={!hasItems}
          title={!hasItems ? "Sem itens para cobrar" : undefined}
          onClick={onCharge}
        >
          <CreditCard className="size-4" />
          Cobrar
        </Button>
      </div>
    </article>
  )
}
