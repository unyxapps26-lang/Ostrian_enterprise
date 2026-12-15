import { useEffect, useMemo, useRef, useState } from "react"
import {
  BellRing,
  Bike,
  Check,
  ChefHat,
  Clock,
  GlassWater,
  Maximize,
  Minimize,
  Play,
  Printer,
  RefreshCw,
  ShoppingBag,
  Store,
  Undo2,
  UtensilsCrossed,
  Volume2,
  VolumeX,
} from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { printHtml } from "@/features/frontstore/formPrint"
import { useOpenTableOrders, useRestaurantBranch, useSetTableItemStatus } from "@/hooks/useTables"
import { cn } from "@/lib/utils"
import type { PrepStation, TableOrder, TableOrderItem } from "@/services/tablesApi"

import { useRefresh } from "../erp/helpers"
import { buildKitchenTicketsHtml } from "./kitchenTicketPrint"
import { optionsLabel } from "./menuOptions"
import { useNow } from "./useNow"
import { elapsedLabel, kitchenPending, minutesSince, minutesUntil, orderTitle, unseenKitchenItems, waitTone } from "./tableMath"

type StationFilter = Exclude<PrepStation, "none"> | "all"

const toneCard = {
  "": "border-slate-200 dark:border-slate-700",
  warning: "border-amber-400 dark:border-amber-500/60",
  danger: "border-red-500 dark:border-red-500/70",
} as const

const AUTO_PRINT_KEY = "unyx.kitchen.autoprint"
const SOUND_KEY = "unyx.kitchen.sound"

function readFlag(key: string, fallback: boolean) {
  try {
    const value = window.localStorage.getItem(key)
    return value === null ? fallback : value === "1"
  } catch {
    return fallback
  }
}

function saveFlag(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, value ? "1" : "0")
  } catch {
    // Sem armazenamento: vale só enquanto a tela estiver aberta.
  }
}

// Itens que esta tela já viu (e imprimiu), por loja. Fica salvo no aparelho para
// que um pedido lançado com a Cozinha fechada ou recarregando saia ao abrir.
const seenKey = (branchId: string) => `unyx.kitchen.seen:${branchId}`

function readSeen(branchId: string): Set<string> | null {
  try {
    const raw = window.localStorage.getItem(seenKey(branchId))
    const ids: unknown = raw ? JSON.parse(raw) : null
    return Array.isArray(ids) ? new Set(ids.filter((id): id is string => typeof id === "string")) : null
  } catch {
    return null
  }
}

function saveSeen(branchId: string, ids: string[]) {
  try {
    window.localStorage.setItem(seenKey(branchId), JSON.stringify(ids))
  } catch {
    // Sem armazenamento: vale só enquanto a tela estiver aberta.
  }
}

/** Dois bipes curtos: pedido novo chegou. */
function playChime() {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    ;[0, 0.22].forEach((offset) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset)
      gain.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + offset + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.18)
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + offset)
      osc.stop(ctx.currentTime + offset + 0.2)
    })
    window.setTimeout(() => void ctx.close(), 800)
  } catch {
    // Navegador sem áudio: segue sem som.
  }
}

function ServiceIcon({ order }: { order: TableOrder }) {
  if (order.service_type === "pickup") return <ShoppingBag className="size-4 shrink-0" />
  if (order.service_type === "delivery") return <Bike className="size-4 shrink-0" />
  if (order.service_type === "counter") return <Store className="size-4 shrink-0" />
  return <UtensilsCrossed className="size-4 shrink-0" />
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

export function KitchenPage() {
  const { branchId, loading } = useRestaurantBranch()
  const orders = useOpenTableOrders(branchId)
  const setStatus = useSetTableItemStatus()
  const refresh = useRefresh(["table-orders"])
  const now = useNow()
  const [station, setStation] = useState<StationFilter>("kitchen")
  // Impressão e som valem para este aparelho (cada cozinha liga na sua tela).
  const [autoPrint, setAutoPrint] = useState(() => readFlag(AUTO_PRINT_KEY, false))
  const [sound, setSound] = useState(() => readFlag(SOUND_KEY, true))
  const [fullscreen, setFullscreen] = useState(false)
  // Itens já vistos nesta tela: o que já estava na fila ao abrir não é impresso nem apita de novo.
  const seen = useRef<{ branch: string; ids: Set<string> } | null>(null)

  useEffect(() => {
    const data = orders.data
    if (!data || !branchId) return
    const allIds = data.flatMap((order) => order.table_order_items.map((item) => item.id))
    if (!seen.current || seen.current.branch !== branchId) {
      const stored = readSeen(branchId)
      seen.current = { branch: branchId, ids: stored ?? new Set(allIds) }
      // Primeira vez neste aparelho: o que já está na fila não é impresso.
      if (!stored) {
        saveSeen(branchId, allIds)
        return
      }
    }
    const fresh = unseenKitchenItems(data, seen.current.ids, station)
    // Guarda só os itens das comandas abertas: a lista não cresce sem fim.
    seen.current.ids = new Set(allIds)
    saveSeen(branchId, allIds)
    if (fresh.length === 0) return
    if (sound) playChime()
    if (autoPrint) printHtml(buildKitchenTicketsHtml(fresh.map((group) => ({ ...group, heading: "NOVO PEDIDO" }))))
  }, [autoPrint, branchId, orders.data, sound, station])

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [])

  function toggleAutoPrint() {
    setAutoPrint(!autoPrint)
    saveFlag(AUTO_PRINT_KEY, !autoPrint)
  }

  function toggleSound() {
    if (!sound) playChime() // toca uma vez para a pessoa ouvir como é
    setSound(!sound)
    saveFlag(SOUND_KEY, !sound)
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.()
  }

  // Na fila: o que ainda falta fazer (aguardando ou preparando), por comanda, o mais antigo primeiro.
  const queue = useMemo(() => {
    const inStation = (item: TableOrderItem) => kitchenPending(item) && (station === "all" || item.station === station)
    return (orders.data ?? [])
      .map((order) => {
        const items = order.table_order_items.filter((item) => inStation(item) && item.status !== "ready")
        const oldest = items.reduce<string | null>((min, i) => (!min || i.created_at < min ? i.created_at : min), null)
        return { order, items, oldest }
      })
      .filter((ticket) => ticket.items.length > 0)
      .sort((a, b) => (a.oldest ?? "").localeCompare(b.oldest ?? ""))
  }, [orders.data, station])

  // Prontos: esperando o garçom levar ou o cliente retirar.
  const readyGroups = useMemo(() => {
    const inStation = (item: TableOrderItem) => kitchenPending(item) && (station === "all" || item.station === station)
    return (orders.data ?? [])
      .map((order) => {
        const items = order.table_order_items.filter((item) => inStation(item) && item.status === "ready")
        const readySince = items.reduce<string | null>(
          (min, i) => (!min || (i.ready_at ?? i.created_at) < min ? (i.ready_at ?? i.created_at) : min),
          null
        )
        return { order, items, readySince }
      })
      .filter((group) => group.items.length > 0)
      .sort((a, b) => (a.readySince ?? "").localeCompare(b.readySince ?? ""))
  }, [orders.data, station])

  const stationCount = (filter: StationFilter) =>
    (orders.data ?? [])
      .flatMap((order) => order.table_order_items)
      .filter((item) => kitchenPending(item) && item.status !== "ready" && (filter === "all" || item.station === filter)).length

  const queued = queue.flatMap((t) => t.items)
  const waiting = queued.filter((i) => i.status === "pending").length
  const preparing = queued.filter((i) => i.status === "preparing").length
  const ready = readyGroups.reduce((sum, group) => sum + group.items.length, 0)
  const late = queued.filter((i) => waitTone(minutesSince(i.created_at, now)) === "danger").length

  function move(items: TableOrderItem[], status: "pending" | "preparing" | "ready" | "delivered") {
    for (const item of items) setStatus.mutate({ itemId: item.id, status })
  }

  const stationTabs: Array<{ key: StationFilter; label: string; icon: typeof ChefHat }> = [
    { key: "kitchen", label: "Cozinha", icon: ChefHat },
    { key: "bar", label: "Bar", icon: GlassWater },
    { key: "all", label: "Tudo", icon: UtensilsCrossed },
  ]

  return (
    <>
      <PageHeader
        large
        title="Cozinha"
        description="Pedidos chegando na hora. Inicie o preparo e marque pronto: o garçom é avisado para buscar no passe."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant={sound ? "default" : "outline"}
              type="button"
              aria-pressed={sound}
              title="Apita quando chega pedido novo nesta tela"
              onClick={toggleSound}
            >
              {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              {sound ? "Som ligado" : "Som desligado"}
            </Button>
            <Button
              variant={autoPrint ? "default" : "outline"}
              type="button"
              aria-pressed={autoPrint}
              title="Imprime sozinho cada pedido novo que chegar nesta tela"
              onClick={toggleAutoPrint}
            >
              <Printer className="size-4" />
              {autoPrint ? "Impressão automática ligada" : "Imprimir pedidos novos"}
            </Button>
            <Button
              variant="outline"
              size="icon"
              type="button"
              aria-label={fullscreen ? "Sair da tela cheia" : "Tela cheia"}
              title={fullscreen ? "Sair da tela cheia" : "Tela cheia (TV da cozinha)"}
              onClick={toggleFullscreen}
            >
              {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
            </Button>
            <Button variant="outline" size="icon" type="button" aria-label="Atualizar" onClick={refresh}>
              <RefreshCw className="size-4" />
            </Button>
          </div>
        }
      />
      <div className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border bg-white p-1 dark:bg-[color:var(--bg-surface)]">
            {stationTabs.map(({ key, label, icon: Icon }) => {
              const count = stationCount(key)
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={station === key}
                  onClick={() => setStation(key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                    station === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Icon className="size-4" />
                  {label}
                  <span className={cn("rounded-full px-1.5 text-xs", station === key ? "bg-white/20" : "bg-muted")}>{count}</span>
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>
              <b className="text-foreground">{waiting}</b> aguardando
            </span>
            <span className={cn(preparing > 0 && "text-amber-600 dark:text-amber-400")}>
              <b>{preparing}</b> preparando
            </span>
            <span className={cn(ready > 0 && "font-medium text-emerald-600 dark:text-emerald-400")}>
              <b>{ready}</b> {ready === 1 ? "pronto" : "prontos"}
            </span>
            <span className={cn(late > 0 && "font-bold text-red-600 dark:text-red-400")}>
              <b>{late}</b> {late === 1 ? "atrasado" : "atrasados"}
            </span>
          </div>
        </div>
        {autoPrint ? (
          <p className="text-xs text-muted-foreground">
            Cada pedido novo desta aba sai na impressora deste aparelho. Para imprimir sem a janela de confirmação, abra o
            Chrome da cozinha com a opção --kiosk-printing e deixe a impressora térmica como padrão.
          </p>
        ) : null}

        {loading ? (
          <StateBlock type="loading" title="Carregando" />
        ) : !branchId ? (
          <StateBlock title="Escolha a filial" description="Selecione no topo da tela a filial desta cozinha." />
        ) : orders.isLoading ? (
          <StateBlock type="loading" title="Carregando pedidos" />
        ) : orders.isError ? (
          <StateBlock type="error" title="Erro ao carregar pedidos" description={orders.error.message} />
        ) : (
          <>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide">Na fila</h2>
              {queue.length === 0 ? (
                <StateBlock title="Nada para preparar" description="Os itens lançados nas mesas, no balcão e na retirada aparecem aqui na hora." />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {queue.map(({ order, items, oldest }) => {
                    const minutes = oldest ? minutesSince(oldest, now) : 0
                    const tone = waitTone(minutes)
                    const pending = items.filter((i) => i.status === "pending")
                    const cooking = items.filter((i) => i.status === "preparing")
                    const waiter = items.find((i) => i.added_by_name)?.added_by_name ?? order.opened_by_name
                    const pickupLeft = order.service_type === "pickup" && order.pickup_at ? minutesUntil(order.pickup_at, now) : null
                    return (
                      <div
                        key={order.id}
                        className={cn("flex flex-col rounded-xl border-2 bg-white shadow-sm dark:bg-[color:var(--bg-surface)]", toneCard[tone])}
                      >
                        <div className="border-b px-3 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex min-w-0 items-center gap-1.5 text-base font-semibold">
                              <ServiceIcon order={order} />
                              <span className="truncate">{orderTitle(order)}</span>
                              {order.service_type === "counter" ? null : (
                                <span className="text-xs font-normal text-muted-foreground">#{order.code}</span>
                              )}
                            </span>
                            <span className="flex shrink-0 items-center">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums",
                                  tone === "danger" && "bg-red-600 text-white",
                                  tone === "warning" && "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
                                  tone === "" && "text-muted-foreground"
                                )}
                                title="Tempo desde o pedido mais antigo da comanda"
                              >
                                <Clock className="size-3.5" />
                                {elapsedLabel(minutes)}
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="ml-1 size-7"
                                aria-label={`Imprimir ${orderTitle(order)}`}
                                title="Imprimir este pedido"
                                onClick={() => printHtml(buildKitchenTicketsHtml([{ order, items, heading: "REIMPRESSÃO" }]))}
                              >
                                <Printer className="size-3.5" />
                              </Button>
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                            {waiter ? <span>Garçom: {waiter}</span> : null}
                            {pickupLeft !== null && order.pickup_at ? (
                              <span className={cn(pickupLeft < 0 && "font-bold text-red-600 dark:text-red-400")}>
                                Retira {timeLabel(order.pickup_at)}
                                {pickupLeft < 0 ? ` · atrasado ${elapsedLabel(-pickupLeft)}` : ` · faltam ${elapsedLabel(pickupLeft)}`}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex-1 divide-y">
                          {items.map((item) => (
                            <div key={item.id} className="flex items-start gap-2 px-3 py-2">
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold">
                                  <span className="mr-1 text-lg tabular-nums">{item.quantity}×</span>
                                  {item.product_name}
                                </div>
                                {item.options.length > 0 ? <div className="text-sm">{optionsLabel(item.options)}</div> : null}
                                {item.notes ? (
                                  <div className="mt-0.5 rounded bg-red-50 px-1.5 py-0.5 text-sm font-bold uppercase text-red-700 dark:bg-red-500/10 dark:text-red-300">
                                    {item.notes}
                                  </div>
                                ) : null}
                                <div className="text-[11px] text-muted-foreground">
                                  {station === "all" && item.station === "bar" ? "Bar · " : ""}
                                  pedido há {elapsedLabel(minutesSince(item.created_at, now))}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {item.status === "preparing" ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="size-8"
                                    aria-label={`Voltar ${item.product_name}`}
                                    title="Voltar para aguardando"
                                    onClick={() => move([item], "pending")}
                                  >
                                    <Undo2 className="size-4" />
                                  </Button>
                                ) : null}
                                {item.status === "pending" ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-9 min-w-24"
                                    aria-label={`${item.product_name}: iniciar preparo`}
                                    onClick={() => move([item], "preparing")}
                                  >
                                    <Play className="size-4" />
                                    Iniciar
                                  </Button>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="h-9 min-w-24 bg-emerald-600 text-white hover:bg-emerald-500"
                                    aria-label={`${item.product_name}: marcar pronto`}
                                    onClick={() => move([item], "ready")}
                                  >
                                    <Check className="size-4" />
                                    Pronto
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                        {items.length > 1 ? (
                          <div className="flex gap-2 border-t p-2">
                            {pending.length > 0 ? (
                              <Button type="button" size="sm" variant="outline" className="flex-1" onClick={() => move(pending, "preparing")}>
                                <Play className="size-4" />
                                Iniciar todos ({pending.length})
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              size="sm"
                              className="flex-1 bg-emerald-600 text-white hover:bg-emerald-500"
                              onClick={() => move([...pending, ...cooking], "ready")}
                            >
                              <Check className="size-4" />
                              Tudo pronto
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {readyGroups.length > 0 ? (
              <section className="space-y-2">
                <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  <BellRing className="size-4" />
                  Prontos · aguardando o garçom
                </h2>
                <p className="text-xs text-muted-foreground">
                  O garçom vê o aviso na tela de Mesas e dá baixa quando buscar. Se marcou pronto por engano, volte o item.
                </p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {readyGroups.map(({ order, items, readySince }) => (
                    <div
                      key={order.id}
                      className="rounded-xl border-2 border-emerald-400 bg-emerald-50 p-2.5 text-sm dark:border-emerald-500/50 dark:bg-emerald-500/10"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
                          <ServiceIcon order={order} />
                          <span className="truncate">{orderTitle(order)}</span>
                        </span>
                        {readySince ? (
                          <span className="shrink-0 text-xs text-muted-foreground">pronto há {elapsedLabel(minutesSince(readySince, now))}</span>
                        ) : null}
                      </div>
                      <ul className="mt-1 space-y-0.5">
                        {items.map((item) => (
                          <li key={item.id} className="flex items-center justify-between gap-2">
                            <span className="min-w-0">
                              <span className="block truncate">
                                {item.quantity}× {item.product_name}
                              </span>
                              {item.options.length > 0 ? (
                                <span className="block truncate text-xs text-muted-foreground">{optionsLabel(item.options)}</span>
                              ) : null}
                              {item.notes ? (
                                <span className="block truncate text-xs font-semibold text-red-700 dark:text-red-300">{item.notes}</span>
                              ) : null}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7"
                              aria-label={`Voltar ${item.product_name}`}
                              title="Voltar para preparando"
                              onClick={() => move([item], "preparing")}
                            >
                              <Undo2 className="size-3.5" />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </>
        )}
      </div>
    </>
  )
}
