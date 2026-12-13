import { useEffect, useMemo, useRef, useState } from "react"
import { ChefHat, Flame, GlassWater, Hand, Printer, RefreshCw, Undo2, UtensilsCrossed } from "lucide-react"

import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { printHtml } from "@/features/frontstore/formPrint"
import { useOpenTableOrders, useRestaurantBranch, useSetTableItemStatus } from "@/hooks/useTables"
import { cn } from "@/lib/utils"
import type { PrepStation, TableOrderItem } from "@/services/tablesApi"

import { useRefresh } from "../erp/helpers"
import { MetricGrid, ViewTabs } from "../erp/ui"
import { buildKitchenTicketsHtml } from "./kitchenTicketPrint"
import { optionsLabel } from "./menuOptions"
import { elapsedLabel, kitchenPending, minutesSince, unseenKitchenItems, waitTone } from "./tableMath"

type StationFilter = Exclude<PrepStation, "none"> | "all"

const toneCard = {
  "": "border-slate-200 dark:border-slate-700",
  warning: "border-amber-400 dark:border-amber-500/60",
  danger: "border-red-500 dark:border-red-500/70",
} as const

/** Atualiza o relógio da tela a cada 30 s (tempo de espera dos pedidos). */
function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  return now
}

const AUTO_PRINT_KEY = "unyx.kitchen.autoprint"

function readAutoPrint() {
  try {
    return window.localStorage.getItem(AUTO_PRINT_KEY) === "1"
  } catch {
    return false
  }
}

export function KitchenPage() {
  const { branchId, loading } = useRestaurantBranch()
  const orders = useOpenTableOrders(branchId)
  const setStatus = useSetTableItemStatus()
  const refresh = useRefresh(["table-orders"])
  const now = useNow()
  const [station, setStation] = useState<StationFilter>("kitchen")
  // Impressão automática vale para este aparelho (cada cozinha liga na sua tela).
  const [autoPrint, setAutoPrint] = useState(readAutoPrint)
  // Itens já vistos nesta tela: o que já estava na fila ao abrir não é impresso de novo.
  const seen = useRef<{ branch: string; ids: Set<string> } | null>(null)

  useEffect(() => {
    const data = orders.data
    if (!data || !branchId) return
    const allIds = data.flatMap((order) => order.table_order_items.map((item) => item.id))
    if (!seen.current || seen.current.branch !== branchId) {
      seen.current = { branch: branchId, ids: new Set(allIds) }
      return
    }
    const fresh = unseenKitchenItems(data, seen.current.ids, station)
    for (const id of allIds) seen.current.ids.add(id)
    if (autoPrint && fresh.length > 0) {
      printHtml(buildKitchenTicketsHtml(fresh.map((group) => ({ ...group, heading: "NOVO PEDIDO" }))))
    }
  }, [autoPrint, branchId, orders.data, station])

  function toggleAutoPrint() {
    const next = !autoPrint
    setAutoPrint(next)
    try {
      window.localStorage.setItem(AUTO_PRINT_KEY, next ? "1" : "0")
    } catch {
      // Sem armazenamento: vale só enquanto a tela estiver aberta.
    }
  }

  // Um cartão por comanda, com os itens ainda na cozinha; o mais antigo primeiro.
  const tickets = useMemo(() => {
    return (orders.data ?? [])
      .map((order) => {
        const items = order.table_order_items.filter(
          (item) => kitchenPending(item) && (station === "all" || item.station === station)
        )
        const oldest = items.reduce<string | null>((min, i) => (!min || i.created_at < min ? i.created_at : min), null)
        return { order, items, oldest }
      })
      .filter((ticket) => ticket.items.length > 0)
      .sort((a, b) => (a.oldest ?? "").localeCompare(b.oldest ?? ""))
  }, [orders.data, station])

  const all = tickets.flatMap((t) => t.items)
  const waiting = all.filter((i) => i.status === "pending").length
  const preparing = all.filter((i) => i.status === "preparing").length
  const ready = all.filter((i) => i.status === "ready").length
  const late = all.filter((i) => i.status !== "ready" && waitTone(minutesSince(i.created_at, now)) === "danger").length

  function advance(item: TableOrderItem) {
    const next = item.status === "pending" ? "preparing" : item.status === "preparing" ? "ready" : "delivered"
    setStatus.mutate({ itemId: item.id, status: next })
  }

  return (
    <>
      <PageHeader
        large
        title="Cozinha"
        description="Pedidos das mesas chegando na hora. Toque no item para avançar: aguardando → preparando → pronto."
        action={
          <div className="flex gap-2">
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
            <Button variant="outline" size="icon" type="button" aria-label="Atualizar" onClick={refresh}>
              <RefreshCw className="size-4" />
            </Button>
          </div>
        }
      />
      <div className="space-y-4 p-6">
        <ViewTabs
          tabs={[
            { key: "kitchen", label: "Cozinha", icon: ChefHat },
            { key: "bar", label: "Bar", icon: GlassWater },
            { key: "all", label: "Tudo", icon: UtensilsCrossed },
          ]}
          value={station}
          onChange={setStation}
        />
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
            <MetricGrid
              metrics={[
                { title: "Aguardando", value: waiting, detail: "Itens ainda não iniciados", icon: <Hand /> },
                { title: "Preparando", value: preparing, detail: "Itens em preparo", icon: <Flame /> },
                { title: "Prontos", value: ready, detail: "Esperando o garçom levar", icon: <UtensilsCrossed />, tone: ready ? "success" : "" },
                { title: "Atrasados", value: late, detail: "Mais de 25 min desde o pedido", icon: <ChefHat />, tone: late ? "danger" : "" },
              ]}
            />
            {tickets.length === 0 ? (
              <StateBlock title="Nenhum pedido na fila" description="Os itens lançados nas mesas aparecem aqui na hora." />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {tickets.map(({ order, items, oldest }) => {
                  const minutes = oldest ? minutesSince(oldest, now) : 0
                  const tone = items.every((i) => i.status === "ready") ? "" : waitTone(minutes)
                  return (
                    <div key={order.id} className={cn("rounded-xl border-2 bg-white shadow-sm dark:bg-[color:var(--bg-surface)]", toneCard[tone])}>
                      <div className="flex items-center justify-between border-b px-3 py-2">
                        <span className="text-base font-semibold">
                          {order.label} <span className="text-xs font-normal text-muted-foreground">#{order.code}</span>
                        </span>
                        <span
                          className={cn(
                            "text-sm font-medium tabular-nums",
                            tone === "danger" && "text-red-700 dark:text-red-300",
                            tone === "warning" && "text-amber-700 dark:text-amber-300"
                          )}
                        >
                          {elapsedLabel(minutes)}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="ml-1 size-7"
                            aria-label={`Imprimir ${order.label}`}
                            title="Imprimir este pedido"
                            onClick={() =>
                              printHtml(buildKitchenTicketsHtml([{ order, items, heading: "REIMPRESSÃO" }]))
                            }
                          >
                            <Printer className="size-3.5" />
                          </Button>
                        </span>
                      </div>
                      <div className="divide-y">
                        {items.map((item) => (
                          <div key={item.id} className="flex items-center gap-2 px-3 py-2">
                            <button
                              type="button"
                              onClick={() => advance(item)}
                              className={cn(
                                "flex min-w-0 flex-1 flex-col rounded-md px-1 text-left hover:bg-slate-50 dark:hover:bg-slate-800",
                                item.status === "ready" && "opacity-70"
                              )}
                              aria-label={`${item.product_name}: ${
                                item.status === "pending" ? "iniciar preparo" : item.status === "preparing" ? "marcar pronto" : "marcar entregue"
                              }`}
                            >
                              <span className={cn("font-medium", item.status === "ready" && "line-through")}>
                                {item.quantity}× {item.product_name}
                              </span>
                              {item.options.length > 0 ? <span className="text-sm">{optionsLabel(item.options)}</span> : null}
                              {item.notes ? <span className="text-sm font-semibold text-red-700 dark:text-red-300">{item.notes}</span> : null}
                              {station === "all" && item.station === "bar" ? <span className="text-[11px] text-muted-foreground">Bar</span> : null}
                            </button>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                                item.status === "pending" && "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
                                item.status === "preparing" && "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
                                item.status === "ready" && "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200"
                              )}
                            >
                              {item.status === "pending" ? "Aguardando" : item.status === "preparing" ? "Preparando" : "Pronto"}
                            </span>
                            {item.status !== "pending" ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Voltar ${item.product_name}`}
                                title="Voltar uma etapa"
                                onClick={() =>
                                  setStatus.mutate({ itemId: item.id, status: item.status === "ready" ? "preparing" : "pending" })
                                }
                              >
                                <Undo2 className="size-4" />
                              </Button>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}
