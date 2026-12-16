import { useMemo, useState } from "react"
import { toast } from "sonner"
import {
  BellRing,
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  useArchiveRestaurantTable,
  useOpenTableOrder,
  useOpenTableOrders,
  useReservations,
  useSetReservationStatus,
  useRestaurantBranch,
  useRestaurantTables,
  useSaveRestaurantTable,
  useSetTableItemStatus,
} from "@/hooks/useTables"
import { canAccessUser } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import type { Reservation, RestaurantTable, TableOrder, TableServiceType } from "@/services/tablesApi"

import { formatBRL, useRefresh } from "../erp/helpers"
import { Field, FormError } from "../erp/ui"
import { OnlineOrdersPanel } from "./OnlineOrdersPanel"
import { OpenOrderDialog, type OpenInput } from "./OpenOrderDialog"
import { ReservationsDialog } from "./ReservationsDialog"
import { TableOrderDialog, type TableDialogMode } from "./TableOrderDialog"
import { dayRange, holdStartsAt, isHoldingTable, localDateInput, seatReservation, timeOf, upcomingByTable } from "./reservations"
import { draftCount } from "./tableDraft"
import {
  elapsedLabel,
  kitchenPending,
  minutesSince,
  minutesUntil,
  orderSubtotal,
  orderTitle,
  tableState,
  takeawayStatus,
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

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

export function TablesPage() {
  const { profile } = useAuth()
  const { branchId, loading } = useRestaurantBranch()
  const tables = useRestaurantTables(branchId)
  const orders = useOpenTableOrders(branchId)
  const openOrder = useOpenTableOrder()
  const setReservation = useSetReservationStatus()
  const [seatingId, setSeatingId] = useState<string | null>(null)

  /** Mesa reservada: só a própria reserva senta nela ("Chegou"). */
  async function seatHere(reservation: Reservation, tableId: string) {
    if (!branchId) return
    setSeatingId(reservation.id)
    try {
      const orderId = await seatReservation({
        reservation,
        branchId,
        tableId,
        openOrder: openOrder.mutateAsync,
        setStatus: setReservation.mutateAsync,
      })
      toast.success(`${reservation.customer_name} chegou.`)
      setSelection({ id: orderId, mode: "order" })
    } catch {
      // O erro já aparece no aviso do próprio pedido.
    } finally {
      setSeatingId(null)
    }
  }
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
  ]
  const show = (type: TableServiceType) => filter === "all" || filter === type

  return (
    <>
      <PageHeader
        large
        title="Mesas"
        description="Salão, balcão e retirada em tempo real: os pedidos vão direto para a cozinha e a conta fecha no caixa. O delivery fica no PDV, aba Delivery."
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
            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="inline-flex max-w-full overflow-x-auto rounded-full border bg-[color:var(--bg-surface)] p-1 shadow-sm [scrollbar-width:none]" role="tablist" aria-label="Filtrar comandas">
                {filters.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="tab"
                    aria-selected={filter === item.value}
                    onClick={() => setFilter(item.value)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-medium transition-colors sm:px-3.5",
                      filter === item.value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {item.label}
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-xs tabular-nums",
                        filter === item.value ? "bg-white/20" : "bg-muted"
                      )}
                    >
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs sm:text-sm">
                <StatChip icon={<ChefHat className="size-4" />} value={inKitchen} label="na cozinha" />
                <StatChip
                  icon={<UtensilsCrossed className="size-4" />}
                  value={ready}
                  label={ready === 1 ? "pronto" : "prontos"}
                  tone={ready > 0 ? "green" : undefined}
                />
                <StatChip
                  icon={<BellRing className="size-4" />}
                  value={bills}
                  label={bills === 1 ? "conta pedida" : "contas pedidas"}
                  tone={bills > 0 ? "amber" : undefined}
                />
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
                      const reservation = order ? undefined : nextReservation.get(table.id)
                      const held = reservation ? isHoldingTable(reservation, now) : false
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
                          ) : reservation ? (
                            <div
                              className={cn(
                                "mt-auto rounded px-1.5 py-0.5 text-xs font-medium",
                                held
                                  ? "bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950"
                                  : "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200"
                              )}
                            >
                              <CalendarClock className="mr-1 inline size-3" />
                              Reservada {timeOf(reservation.reserved_for)} · {reservation.customer_name}
                              <span className="block text-[11px] font-normal opacity-85">
                                {held
                                  ? "Mesa guardada: não aceita outros pedidos"
                                  : `Livre para outros até ${timeOf(holdStartsAt(reservation).toISOString())}`}
                              </span>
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
                          ) : held && reservation ? (
                            <Button
                              type="button"
                              size="sm"
                              className="mt-2 h-8 w-full"
                              aria-label={`Chegou ${reservation.customer_name} na mesa ${table.label}`}
                              disabled={seatingId !== null}
                              onClick={() => void seatHere(reservation, table.id)}
                            >
                              <CalendarClock className="size-4" />
                              {seatingId === reservation.id ? "Abrindo..." : `Chegou ${reservation.customer_name.split(" ")[0]}`}
                            </Button>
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
          pending={openOrder.isPending}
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

/** Indicador compacto da barra de filtros (cozinha, prontos, contas). */
function StatChip({ icon, value, label, tone }: { icon: React.ReactNode; value: number; label: string; tone?: "green" | "amber" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-muted-foreground sm:gap-1.5 sm:px-3 sm:py-1.5",
        tone === "green" && "border-emerald-300 bg-emerald-50 font-medium text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300",
        tone === "amber" && "border-amber-300 bg-amber-50 font-medium text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300",
        !tone && "bg-[color:var(--bg-surface)]"
      )}
    >
      {icon}
      <b className={cn("tabular-nums", !tone && "text-foreground")}>{value}</b>
      {label}
    </span>
  )
}
