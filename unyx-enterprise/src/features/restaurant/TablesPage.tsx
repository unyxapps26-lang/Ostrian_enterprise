import { useMemo, useState } from "react"
import { toast } from "sonner"
import {
  BellRing,
  Bike,
  CalendarClock,
  ChefHat,
  Clock,
  ListChecks,
  Megaphone,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Settings2,
  ShoppingBag,
  Store,
  Trash2,
  Users,
  UtensilsCrossed,
} from "lucide-react"

import { useAuth } from "@/app/providers/auth-context"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  useArchiveRestaurantTable,
  useOpenDeliveryOrder,
  useOpenTableOrder,
  useOpenTableOrders,
  useReservations,
  useRestaurantBranch,
  useRestaurantTables,
  useSaveRestaurantTable,
  useSetDeliveryDispatched,
  useSetTableItemStatus,
} from "@/hooks/useTables"
import { canAccessUser } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import type { RestaurantTable, TableOrder, TableServiceType } from "@/services/tablesApi"

import { formatBRL, useRefresh } from "../erp/helpers"
import { Field, FormError } from "../erp/ui"
import { OnlineOrdersPanel } from "./OnlineOrdersPanel"
import { ReservationsDialog } from "./ReservationsDialog"
import { TableOrderDialog, type TableDialogMode } from "./TableOrderDialog"
import { dayRange, localDateInput, timeOf, upcomingByTable } from "./reservations"
import { draftCount } from "./tableDraft"
import {
  elapsedLabel,
  kitchenPending,
  minutesSince,
  minutesUntil,
  orderSubtotal,
  orderTitle,
  tableState,
  type TableState,
} from "./tableMath"
import { useNow } from "./useNow"

const STATE_STYLE: Record<TableState, { card: string; label: string }> = {
  free: { card: "border-dashed bg-white dark:bg-[color:var(--bg-surface)]", label: "Livre" },
  occupied: { card: "border-sky-300 bg-sky-50 dark:border-sky-500/40 dark:bg-sky-500/10", label: "Ocupada" },
  ready: { card: "border-emerald-400 bg-emerald-50 dark:border-emerald-500/50 dark:bg-emerald-500/10", label: "Pedido pronto" },
  bill: { card: "border-amber-400 bg-amber-50 dark:border-amber-500/50 dark:bg-amber-500/10", label: "Conta pedida" },
}

type Filter = "all" | TableServiceType

const LATE_STYLE = "border-red-400 bg-red-50 dark:border-red-500/50 dark:bg-red-500/10"

/** Situação do pedido de balcão/retirada (o card não é de mesa, então o texto muda). */
function takeawayStatus(order: TableOrder) {
  const items = order.table_order_items.filter((item) => item.status !== "cancelled")
  if (order.status === "bill_requested") return "Conta pedida"
  if (items.length === 0) return "Sem itens"
  if (items.some((item) => item.status === "ready")) return "Pronto"
  if (items.some((item) => kitchenPending(item))) return "Na cozinha"
  return "Entregue"
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

export function TablesPage() {
  const { profile } = useAuth()
  const { branchId, loading } = useRestaurantBranch()
  const tables = useRestaurantTables(branchId)
  const orders = useOpenTableOrders(branchId)
  const openOrder = useOpenTableOrder()
  const openDelivery = useOpenDeliveryOrder()
  const dispatch = useSetDeliveryDispatched()
  const today = dayRange(localDateInput(new Date()))
  const reservations = useReservations(branchId, today.from, today.to)
  const setItemStatus = useSetTableItemStatus()
  const refresh = useRefresh(["table-orders", "restaurant-tables"])
  const canManage = Boolean(profile && canAccessUser(profile, "pos_cash"))
  // Valores só para caixa e gerência; o garçom vê o salão sem dinheiro.
  const showValues = canManage
  const now = useNow()

  const [selection, setSelection] = useState<{ id: string; mode: TableDialogMode } | null>(null)
  const [opening, setOpening] = useState<{ type: TableServiceType; table: RestaurantTable | null } | null>(null)
  const [managing, setManaging] = useState(false)
  const [booking, setBooking] = useState(false)
  const [filter, setFilter] = useState<Filter>("all")

  const orderList = useMemo(() => orders.data ?? [], [orders.data])
  const tableList = useMemo(() => tables.data ?? [], [tables.data])
  const byTable = useMemo(() => {
    const map = new Map<string, TableOrder>()
    for (const order of orderList) if (order.table_id) map.set(order.table_id, order)
    return map
  }, [orderList])
  // Comanda sem mesa (ou de mesa que saiu do cadastro) é de balcão ou retirada.
  const counter = orderList.filter(
    (order) =>
      order.service_type !== "pickup" &&
      order.service_type !== "delivery" &&
      (!order.table_id || !tableList.some((t) => t.id === order.table_id))
  )
  const delivery = orderList
    .filter((order) => order.service_type === "delivery")
    .sort((a, b) => (a.pickup_at ?? a.opened_at).localeCompare(b.pickup_at ?? b.opened_at))
  const reservationList = reservations.data ?? []
  const nextReservation = upcomingByTable(reservationList, now)
  const bookedToday = reservationList.filter((r) => r.status === "booked").length
  const pickup = orderList
    .filter((order) => order.service_type === "pickup")
    .sort((a, b) => (a.pickup_at ?? a.opened_at).localeCompare(b.pickup_at ?? b.opened_at))
  const selected = orderList.find((order) => order.id === selection?.id) ?? null

  const allItems = orderList.flatMap((order) => order.table_order_items)
  const inKitchen = allItems.filter((item) => kitchenPending(item) && item.status !== "ready").length
  const ready = allItems.filter((item) => item.status === "ready").length
  const bills = orderList.filter((order) => order.status === "bill_requested").length
  const openValue = orderList.reduce((sum, order) => sum + orderSubtotal(order), 0)
  const occupied = tableList.filter((t) => byTable.has(t.id)).length
  // Pratos prontos esperando o garçom buscar na cozinha (passe ou janela).
  const readyToPick = orderList
    .map((order) => ({ order, items: order.table_order_items.filter((item) => item.status === "ready") }))
    .filter((group) => group.items.length > 0)
    .sort((a, b) =>
      (a.items[0].ready_at ?? a.items[0].created_at).localeCompare(b.items[0].ready_at ?? b.items[0].created_at)
    )

  async function startOrder(
    type: TableServiceType,
    table: RestaurantTable | null,
    input: OpenInput
  ) {
    if (!branchId) return
    if (type === "delivery") {
      const id = await openDelivery.mutateAsync({
        branchId,
        customerName: input.customerName ?? "",
        customerPhone: input.customerPhone ?? "",
        address: input.address ?? "",
        fee: input.deliveryFee ?? 0,
        eta: input.pickupAt,
      })
      setOpening(null)
      setSelection({ id, mode: "order" })
      return
    }
    const id = await openOrder.mutateAsync({
      branchId,
      tableId: table?.id ?? null,
      label: null,
      guests: input.guests,
      customerName: input.customerName,
      serviceType: type,
      customerPhone: input.customerPhone,
      pickupAt: input.pickupAt,
    })
    setOpening(null)
    // Comanda recém-aberta vai direto para o cardápio.
    setSelection({ id, mode: "order" })
  }

  const filters: Array<{ value: Filter; label: string; count: string }> = [
    { value: "all", label: "Tudo", count: String(orderList.length) },
    { value: "table", label: "Salão", count: `${occupied}/${tableList.length}` },
    { value: "counter", label: "Balcão", count: String(counter.length) },
    { value: "pickup", label: "Retirada", count: String(pickup.length) },
    { value: "delivery", label: "Delivery", count: String(delivery.length) },
  ]
  const show = (type: TableServiceType) => filter === "all" || filter === type

  return (
    <>
      <PageHeader
        large
        title="Mesas"
        description="Salão, balcão, retirada e delivery em tempo real: os pedidos vão direto para a cozinha e a conta fecha no caixa."
        action={
          <>
            <Button type="button" disabled={!branchId} onClick={() => setOpening({ type: "counter", table: null })}>
              <Store className="size-4" />
              Balcão
            </Button>
            <Button type="button" disabled={!branchId} onClick={() => setOpening({ type: "pickup", table: null })}>
              <ShoppingBag className="size-4" />
              Retirada
            </Button>
            <Button type="button" disabled={!branchId} onClick={() => setOpening({ type: "delivery", table: null })}>
              <Bike className="size-4" />
              Delivery
            </Button>
            <Button type="button" variant="outline" disabled={!branchId} onClick={() => setBooking(true)}>
              <CalendarClock className="size-4" />
              Reservas
              {bookedToday > 0 ? <span className="rounded-full bg-sky-600 px-1.5 text-[11px] text-white">{bookedToday}</span> : null}
            </Button>
            {canManage ? (
              <Button type="button" variant="outline" disabled={!branchId} onClick={() => setManaging(true)}>
                <Settings2 className="size-4" />
                Mesas
              </Button>
            ) : null}
            <Button variant="outline" size="icon" type="button" aria-label="Atualizar" onClick={refresh}>
              <RefreshCw className="size-4" />
            </Button>
          </>
        }
      />
      <div className="space-y-4 p-6">
        {loading ? (
          <StateBlock type="loading" title="Carregando" />
        ) : !branchId ? (
          <StateBlock
            title="Escolha a filial"
            description="Selecione no topo da tela a filial do salão. Cada filial tem as próprias mesas e comandas."
          />
        ) : tables.isLoading || orders.isLoading ? (
          <StateBlock type="loading" title="Carregando mesas" />
        ) : tables.isError ? (
          <StateBlock type="error" title="Erro ao carregar mesas" description={tables.error.message} />
        ) : orders.isError ? (
          <StateBlock type="error" title="Erro ao carregar comandas" description={orders.error.message} />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border bg-white p-1 dark:bg-[color:var(--bg-surface)]">
                {filters.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setFilter(item.value)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                      filter === item.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {item.label}
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-xs",
                        filter === item.value ? "bg-white/20" : "bg-muted"
                      )}
                    >
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <ChefHat className="size-4" />
                  <b className="text-foreground">{inKitchen}</b> na cozinha
                </span>
                <span className={cn("inline-flex items-center gap-1", ready > 0 && "font-medium text-emerald-600 dark:text-emerald-400")}>
                  <UtensilsCrossed className="size-4" />
                  <b>{ready}</b> {ready === 1 ? "pronto" : "prontos"}
                </span>
                <span className={cn("inline-flex items-center gap-1", bills > 0 && "font-medium text-amber-600 dark:text-amber-400")}>
                  <BellRing className="size-4" />
                  <b>{bills}</b> {bills === 1 ? "conta pedida" : "contas pedidas"}
                </span>
                {showValues ? (
                  <span>
                    <b className="text-foreground">{formatBRL(openValue)}</b> em aberto
                  </span>
                ) : null}
              </div>
            </div>

            <OnlineOrdersPanel branchId={branchId} showValues={showValues} now={now} />

            {readyToPick.length > 0 ? (
              <section className="space-y-2 rounded-xl border-2 border-emerald-400 bg-emerald-50 p-3 dark:border-emerald-500/50 dark:bg-emerald-500/10">
                <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                  <BellRing className="size-4" />
                  Prontos na cozinha · busque e confirme
                </h2>
                <div className="flex flex-wrap gap-2">
                  {readyToPick.map(({ order, items }) => {
                    const since = items.reduce((min, i) => ((i.ready_at ?? i.created_at) < min ? (i.ready_at ?? i.created_at) : min), items[0].ready_at ?? items[0].created_at)
                    return (
                      <div
                        key={order.id}
                        className="flex items-center gap-3 rounded-lg border bg-white px-3 py-2 text-sm shadow-sm dark:bg-[color:var(--bg-surface)]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold">{orderTitle(order)}</div>
                          <div className="max-w-64 truncate text-xs text-muted-foreground">
                            {items.map((item) => `${item.quantity}× ${item.product_name}`).join(", ")}
                          </div>
                          <div className="text-[11px] text-muted-foreground">pronto há {elapsedLabel(minutesSince(since, now))}</div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          className="bg-emerald-600 text-white hover:bg-emerald-500"
                          aria-label={`Peguei ${orderTitle(order)}`}
                          disabled={setItemStatus.isPending}
                          onClick={() => {
                            for (const item of items) setItemStatus.mutate({ itemId: item.id, status: "delivered" })
                          }}
                        >
                          Peguei
                        </Button>
                      </div>
                    )
                  })}
                </div>
              </section>
            ) : null}

            {show("table") ? (
              <section className="space-y-2">
                <SectionTitle icon={<Users className="size-4" />} title="Salão" detail={`${occupied} de ${tableList.length} ocupadas`} />
                {tableList.length === 0 ? (
                  <div className="space-y-3 rounded-xl border border-dashed p-6 text-center">
                    <StateBlock
                      title="Nenhuma mesa cadastrada"
                      description={
                        canManage
                          ? "Cadastre as mesas do salão. Enquanto isso, use Balcão ou Retirada."
                          : "Peça ao gerente para cadastrar as mesas. Enquanto isso, use Balcão ou Retirada."
                      }
                    />
                    {canManage ? (
                      <Button type="button" onClick={() => setManaging(true)}>
                        <Plus className="size-4" />
                        Cadastrar mesas
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                    {tableList.map((table) => {
                      const order = byTable.get(table.id)
                      const state = tableState(order)
                      const readyCount = order?.table_order_items.filter((i) => i.status === "ready").length ?? 0
                      const unsent = order ? draftCount(order.id) : 0
                      return (
                        <div
                          key={table.id}
                          className={cn("flex min-h-24 flex-col rounded-xl border-2 p-2.5 text-left transition hover:shadow-md", STATE_STYLE[state].card)}
                        >
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="text-lg font-semibold">{table.label}</span>
                            <span className="text-[11px] text-muted-foreground">{STATE_STYLE[state].label}</span>
                          </div>
                          {order ? (
                            <div className="mt-auto space-y-0.5 text-xs">
                              <div className="flex justify-between">
                                <span>
                                  <Users className="mr-1 inline size-3" />
                                  {order.guests}
                                </span>
                                <span>{elapsedLabel(minutesSince(order.opened_at, now))}</span>
                              </div>
                              <div className="flex justify-between font-medium">
                                <span>{readyCount > 0 ? `${readyCount} pronto${readyCount > 1 ? "s" : ""}` : ""}</span>
                                {showValues ? <span>{formatBRL(orderSubtotal(order))}</span> : null}
                              </div>
                              <UnsentBadge count={unsent} />
                            </div>
                          ) : nextReservation.get(table.id) ? (
                            <div className="mt-auto rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">
                              <CalendarClock className="mr-1 inline size-3" />
                              Reservada {timeOf(nextReservation.get(table.id)!.reserved_for)} · {nextReservation.get(table.id)!.customer_name}
                            </div>
                          ) : (
                            <div className="mt-auto text-xs text-muted-foreground">
                              {table.area ? `${table.area} · ` : ""}
                              {table.seats} lugares
                            </div>
                          )}
                          {order ? (
                            <OrderCardActions
                              label={`Mesa ${table.label}`}
                              onOrder={() => setSelection({ id: order.id, mode: "order" })}
                              onDetails={() => setSelection({ id: order.id, mode: "details" })}
                            />
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="mt-2 h-8 w-full bg-white/70 dark:bg-slate-900/60"
                              aria-label={`Abrir mesa ${table.label}`}
                              onClick={() => setOpening({ type: "table", table })}
                            >
                              <Plus className="size-4" />
                              Abrir mesa
                            </Button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            ) : null}

            {show("counter") ? (
              <section className="space-y-2">
                <SectionTitle icon={<Store className="size-4" />} title="Balcão" detail="Cliente pede, aguarda a senha e retira no balcão" />
                {counter.length === 0 ? (
                  <EmptyLane text="Nenhum pedido de balcão." action="Novo balcão" onAction={() => setOpening({ type: "counter", table: null })} />
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                    {counter.map((order) => {
                      const status = takeawayStatus(order)
                      const isReady = status === "Pronto"
                      return (
                        <div
                          key={order.id}
                          className={cn("flex min-h-24 flex-col rounded-xl border-2 p-2.5 text-sm", STATE_STYLE[tableState(order)].card)}
                        >
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="text-lg font-semibold">Senha {order.code}</span>
                            <span className="text-[11px] text-muted-foreground">{status}</span>
                          </div>
                          <div className="truncate text-xs text-muted-foreground">{order.customer_name ?? "Sem nome"}</div>
                          <div className="mt-auto flex justify-between text-xs font-medium">
                            <span>{elapsedLabel(minutesSince(order.opened_at, now))}</span>
                            {showValues ? <span>{formatBRL(orderSubtotal(order))}</span> : null}
                          </div>
                          {isReady ? (
                            <div className="mt-1 inline-flex items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 text-xs font-bold text-white">
                              <Megaphone className="size-3" />
                              Chamar senha {order.code}
                            </div>
                          ) : null}
                          <UnsentBadge count={draftCount(order.id)} />
                          <OrderCardActions
                            label={`Senha ${order.code}`}
                            onOrder={() => setSelection({ id: order.id, mode: "order" })}
                            onDetails={() => setSelection({ id: order.id, mode: "details" })}
                          />
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            ) : null}

            {show("pickup") ? (
              <section className="space-y-2">
                <SectionTitle icon={<ShoppingBag className="size-4" />} title="Retirada" detail="Cliente encomendou e passa para buscar no horário" />
                {pickup.length === 0 ? (
                  <EmptyLane text="Nenhum pedido para retirada." action="Nova retirada" onAction={() => setOpening({ type: "pickup", table: null })} />
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                    {pickup.map((order) => {
                      const status = takeawayStatus(order)
                      const left = order.pickup_at ? minutesUntil(order.pickup_at, now) : null
                      const late = left !== null && left < 0 && status !== "Entregue"
                      return (
                        <div
                          key={order.id}
                          className={cn(
                            "flex flex-col rounded-xl border-2 p-2.5 text-sm",
                            late ? LATE_STYLE : STATE_STYLE[tableState(order)].card
                          )}
                        >
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="truncate text-base font-semibold">{order.customer_name ?? "Cliente"}</span>
                            <span className="shrink-0 text-[11px] text-muted-foreground">{status}</span>
                          </div>
                          {order.customer_phone ? (
                            <a href={`tel:${order.customer_phone}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline">
                              <Phone className="size-3" />
                              {order.customer_phone}
                            </a>
                          ) : null}
                          <div className="mt-1 flex items-center justify-between text-xs font-medium">
                            <span className={cn("inline-flex items-center gap-1", late && "font-bold text-red-600 dark:text-red-400")}>
                              <Clock className="size-3" />
                              {order.pickup_at ? `Retira ${timeLabel(order.pickup_at)}` : "Sem horário"}
                              {left === null ? "" : late ? ` · atrasado ${elapsedLabel(-left)}` : ` · faltam ${elapsedLabel(left)}`}
                            </span>
                            {showValues ? <span>{formatBRL(orderSubtotal(order))}</span> : null}
                          </div>
                          <UnsentBadge count={draftCount(order.id)} />
                          <OrderCardActions
                            label={`Retirada ${order.customer_name ?? order.code}`}
                            onOrder={() => setSelection({ id: order.id, mode: "order" })}
                            onDetails={() => setSelection({ id: order.id, mode: "details" })}
                          />
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            ) : null}

            {show("delivery") ? (
              <section className="space-y-2">
                <SectionTitle icon={<Bike className="size-4" />} title="Delivery" detail="Entrega no endereço do cliente" />
                {delivery.length === 0 ? (
                  <EmptyLane text="Nenhum pedido de delivery." action="Novo delivery" onAction={() => setOpening({ type: "delivery", table: null })} />
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                    {delivery.map((order) => {
                      const status = order.dispatched_at ? "Saiu para entrega" : takeawayStatus(order)
                      const left = order.pickup_at ? minutesUntil(order.pickup_at, now) : null
                      const late = left !== null && left < 0 && !order.dispatched_at
                      return (
                        <div
                          key={order.id}
                          className={cn("flex flex-col rounded-xl border-2 p-2.5 text-sm", late ? LATE_STYLE : STATE_STYLE[tableState(order)].card)}
                        >
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="truncate text-base font-semibold">{order.customer_name ?? "Cliente"}</span>
                            <span className="shrink-0 text-[11px] text-muted-foreground">{status}</span>
                          </div>
                          {order.delivery_address ? <div className="line-clamp-2 text-xs">{order.delivery_address}</div> : null}
                          {order.customer_phone ? (
                            <a href={`tel:${order.customer_phone}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline">
                              <Phone className="size-3" />
                              {order.customer_phone}
                            </a>
                          ) : null}
                          <div className="mt-1 flex items-center justify-between text-xs font-medium">
                            <span className={cn("inline-flex items-center gap-1", late && "font-bold text-red-600 dark:text-red-400")}>
                              <Clock className="size-3" />
                              {order.dispatched_at
                                ? `Saiu ${timeLabel(order.dispatched_at)}`
                                : order.pickup_at
                                  ? `Entregar até ${timeLabel(order.pickup_at)}`
                                  : "Sem previsão"}
                              {order.dispatched_at || left === null ? "" : late ? ` · atrasado ${elapsedLabel(-left)}` : ` · faltam ${elapsedLabel(left)}`}
                            </span>
                            {showValues ? <span>{formatBRL(orderSubtotal(order))}</span> : null}
                          </div>
                          <UnsentBadge count={draftCount(order.id)} />
                          <Button
                            type="button"
                            size="sm"
                            variant={order.dispatched_at ? "outline" : "default"}
                            className="mt-2 h-8"
                            aria-label={order.dispatched_at ? `Voltou ${orderTitle(order)}` : `Saiu para entrega ${orderTitle(order)}`}
                            onClick={() => dispatch.mutate({ orderId: order.id, dispatched: !order.dispatched_at })}
                          >
                            <Bike className="size-4" />
                            {order.dispatched_at ? "Desfazer saída" : "Saiu para entrega"}
                          </Button>
                          <OrderCardActions
                            label={`Delivery ${order.customer_name ?? order.code}`}
                            onOrder={() => setSelection({ id: order.id, mode: "order" })}
                            onDetails={() => setSelection({ id: order.id, mode: "details" })}
                          />
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            ) : null}
          </>
        )}
      </div>

      {booking && branchId ? (
        <ReservationsDialog
          branchId={branchId}
          tables={tableList}
          busyTableIds={new Set(byTable.keys())}
          onClose={() => setBooking(false)}
          onSeated={(orderId) => {
            setBooking(false)
            setSelection({ id: orderId, mode: "order" })
          }}
        />
      ) : null}

      {opening ? (
        <OpenOrderDialog
          type={opening.type}
          table={opening.table}
          pending={openOrder.isPending || openDelivery.isPending}
          onCancel={() => setOpening(null)}
          onConfirm={(input) => startOrder(opening.type, opening.table, input)}
        />
      ) : null}

      {selected ? (
        <TableOrderDialog
          key={selected.id}
          order={selected}
          tables={tableList}
          busyTableIds={new Set(byTable.keys())}
          initialMode={selection?.mode}
          orders={orderList}
          onSwitchOrder={(orderId) => setSelection(orderId ? { id: orderId, mode: "details" } : null)}
          onClose={() => setSelection(null)}
        />
      ) : null}

      {managing && branchId ? (
        <ManageTablesDialog branchId={branchId} tables={tableList} busy={new Set(byTable.keys())} onClose={() => setManaging(false)} />
      ) : null}
    </>
  )
}

function SectionTitle({ icon, title, detail }: { icon: React.ReactNode; title: string; detail: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide">
        {icon}
        {title}
      </h2>
      <span className="text-xs text-muted-foreground">{detail}</span>
    </div>
  )
}

function EmptyLane({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
      {text}
      <Button type="button" size="sm" variant="outline" onClick={onAction}>
        <Plus className="size-4" />
        {action}
      </Button>
    </div>
  )
}

function UnsentBadge({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <div className="mt-1 rounded bg-amber-100 px-1 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
      {count} não enviado{count > 1 ? "s" : ""}
    </div>
  )
}

// ================================================================ abrir comanda

/** Botões do card de comanda aberta: lançar pedido ou ver o que já foi pedido. */
function OrderCardActions({ label, onOrder, onDetails }: { label: string; onOrder: () => void; onDetails: () => void }) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-1">
      <Button type="button" size="sm" className="h-8 px-1" aria-label={`Novo pedido ${label}`} onClick={onOrder}>
        <Plus className="size-4" />
        Pedido
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-8 bg-white/70 px-1 dark:bg-slate-900/60"
        aria-label={`Detalhes ${label}`}
        onClick={onDetails}
      >
        <ListChecks className="size-4" />
        Detalhes
      </Button>
    </div>
  )
}

/** Horário padrão da retirada (30 min) ou da entrega (45 min), no formato do campo time (HH:MM). */
function defaultPickupTime(minutes = 30) {
  const date = new Date(Date.now() + minutes * 60000)
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

/** Hoje no horário escolhido; se o horário já passou há mais de 1 h, entende que é amanhã. */
function pickupIso(time: string) {
  const [h, m] = time.split(":").map(Number)
  const date = new Date()
  date.setHours(h || 0, m || 0, 0, 0)
  if (date.getTime() < Date.now() - 60 * 60000) date.setDate(date.getDate() + 1)
  return date.toISOString()
}

type OpenInput = {
  guests: number
  customerName: string | null
  customerPhone: string | null
  pickupAt: string | null
  address?: string | null
  deliveryFee?: number
}

function OpenOrderDialog({
  type,
  table,
  pending,
  onCancel,
  onConfirm,
}: {
  type: TableServiceType
  table: RestaurantTable | null
  pending: boolean
  onCancel: () => void
  onConfirm: (input: OpenInput) => Promise<void>
}) {
  const isDelivery = type === "delivery"
  const [address, setAddress] = useState("")
  const [fee, setFee] = useState("")
  const [guests, setGuests] = useState(table ? Math.min(table.seats, 2) : 1)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [time, setTime] = useState(() => defaultPickupTime(type === "delivery" ? 45 : 30))
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setError(null)
    if ((type === "pickup" || isDelivery) && (!name.trim() || !phone.trim())) {
      setError(isDelivery ? "Informe o nome e o telefone do cliente." : "Informe o nome e o telefone de quem vai retirar.")
      return
    }
    if (isDelivery && address.trim().length < 5) {
      setError("Informe o endereço de entrega.")
      return
    }
    const feeValue = fee.trim() ? Number(fee.replace(",", ".")) : 0
    if (isDelivery && (!Number.isFinite(feeValue) || feeValue < 0)) {
      setError("Taxa de entrega inválida.")
      return
    }
    try {
      await onConfirm({
        guests: type === "table" ? Math.max(1, guests) : 1,
        customerName: name.trim() || null,
        customerPhone: type === "pickup" || isDelivery ? phone.trim() : null,
        pickupAt: type === "pickup" || isDelivery ? pickupIso(time) : null,
        address: isDelivery ? address.trim() : null,
        deliveryFee: isDelivery ? feeValue : 0,
      })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const title =
    type === "table"
      ? `Abrir mesa ${table?.label ?? ""}`
      : type === "pickup"
        ? "Pedido para retirada"
        : isDelivery
          ? "Pedido de delivery"
          : "Pedido de balcão"
  const description =
    type === "table"
      ? "Abre a comanda da mesa para lançar os pedidos."
      : type === "pickup"
        ? "Cliente encomenda agora e passa para buscar no horário combinado."
        : isDelivery
          ? "Entrega no endereço do cliente. A taxa de entrega já entra na conta."
          : "Gera uma senha do dia. Quando ficar pronto, chame a senha no balcão."

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {type === "table" ? (
            <Field label="Pessoas">
              <Input autoFocus type="number" min={1} max={99} value={guests} onChange={(e) => setGuests(Number(e.target.value) || 1)} />
            </Field>
          ) : (
            <Field label={type === "pickup" || isDelivery ? "Nome do cliente" : "Nome do cliente (opcional)"}>
              <Input autoFocus placeholder="Ex.: João" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          )}
          {type === "pickup" || isDelivery ? (
            <>
              <Field label="Telefone">
                <Input type="tel" placeholder="(11) 90000-0000" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} />
              </Field>
              {isDelivery ? (
                <>
                  <Field label="Endereço de entrega">
                    <Input
                      placeholder="Rua, número, bairro, complemento"
                      maxLength={300}
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </Field>
                  <Field label="Taxa de entrega (R$)">
                    <Input inputMode="decimal" placeholder="0,00" value={fee} onChange={(e) => setFee(e.target.value)} />
                  </Field>
                </>
              ) : null}
              <Field label={isDelivery ? "Entregar até" : "Horário da retirada"}>
                <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </Field>
            </>
          ) : null}
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Voltar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Abrindo..." : type === "table" ? "Abrir comanda" : "Abrir pedido"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ================================================================ cadastro de mesas

function ManageTablesDialog({
  branchId,
  tables,
  busy,
  onClose,
}: {
  branchId: string
  tables: RestaurantTable[]
  busy: Set<string>
  onClose: () => void
}) {
  const save = useSaveRestaurantTable()
  const archive = useArchiveRestaurantTable()
  const [editing, setEditing] = useState<RestaurantTable | null>(null)
  const [label, setLabel] = useState("")
  const [area, setArea] = useState("")
  const [seats, setSeats] = useState(4)
  const [bulk, setBulk] = useState("")
  const [error, setError] = useState<string | null>(null)

  function edit(table: RestaurantTable | null) {
    setEditing(table)
    setLabel(table?.label ?? "")
    setArea(table?.area ?? "")
    setSeats(table?.seats ?? 4)
    setError(null)
  }

  async function submit() {
    setError(null)
    try {
      await save.mutateAsync({ branchId, id: editing?.id ?? null, label, area, seats })
      toast.success(editing ? "Mesa atualizada." : "Mesa adicionada.")
      edit(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  /** "1-10" cria as mesas 1 a 10 de uma vez (pula as que já existem). */
  async function createRange() {
    setError(null)
    const match = bulk.trim().match(/^(\d{1,3})\s*-\s*(\d{1,3})$/)
    if (!match) return setError("Use o formato início-fim, por exemplo 1-12.")
    const [from, to] = [Number(match[1]), Number(match[2])]
    if (to < from || to - from > 99) return setError("Faixa inválida (até 100 mesas por vez).")
    const existing = new Set(tables.map((t) => t.label.trim().toLowerCase()))
    let created = 0
    try {
      for (let n = from; n <= to; n += 1) {
        if (existing.has(String(n))) continue
        await save.mutateAsync({ branchId, id: null, label: String(n), area, seats })
        created += 1
      }
      setBulk("")
      toast.success(created ? `${created} mesa(s) criada(s).` : "Essas mesas já existiam.")
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Mesas do salão</DialogTitle>
          <DialogDescription>Cadastre uma por uma ou uma faixa de números de uma vez.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_90px_auto] sm:items-end">
          <Field label={editing ? `Editar mesa ${editing.label}` : "Mesa"}>
            <Input placeholder="Ex.: 7, Varanda 2" maxLength={30} value={label} onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <Field label="Área (opcional)">
            <Input placeholder="Ex.: Salão, Varanda" maxLength={40} value={area} onChange={(e) => setArea(e.target.value)} />
          </Field>
          <Field label="Lugares">
            <Input type="number" min={1} max={99} value={seats} onChange={(e) => setSeats(Number(e.target.value) || 1)} />
          </Field>
          <div className="flex gap-1">
            <Button type="button" onClick={submit} disabled={save.isPending}>
              {editing ? "Salvar" : "Adicionar"}
            </Button>
            {editing ? (
              <Button type="button" variant="ghost" onClick={() => edit(null)}>
                Cancelar
              </Button>
            ) : null}
          </div>
        </div>
        <div className="flex items-end gap-2">
          <Field label="Criar várias (números)" className="flex-1">
            <Input placeholder="Ex.: 1-12" value={bulk} onChange={(e) => setBulk(e.target.value)} />
          </Field>
          <Button type="button" variant="outline" onClick={createRange} disabled={save.isPending}>
            Criar faixa
          </Button>
        </div>
        <FormError message={error} />

        {tables.length === 0 ? (
          <p className="py-3 text-center text-sm text-muted-foreground">Nenhuma mesa ainda.</p>
        ) : (
          <div className="divide-y rounded-lg border">
            {tables.map((table) => (
              <div key={table.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <span className="w-24 font-medium">Mesa {table.label}</span>
                <span className="flex-1 text-muted-foreground">
                  {table.area ? `${table.area} · ` : ""}
                  {table.seats} lugares
                </span>
                <Button type="button" variant="ghost" size="icon" aria-label={`Editar mesa ${table.label}`} onClick={() => edit(table)}>
                  <Pencil className="size-4" />
                </Button>
                {busy.has(table.id) ? (
                  <span className="w-8 text-center text-[10px] text-muted-foreground" title="Mesa com comanda aberta">
                    em uso
                  </span>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remover mesa ${table.label}`}
                    onClick={() => archive.mutate(table.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
