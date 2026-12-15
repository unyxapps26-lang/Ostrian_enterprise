import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { BellRing, Check, HandPlatter, ReceiptText, Smartphone, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  useAcceptOnlineOrder,
  useOnlineOrdersMode,
  useOpenTableCalls,
  usePendingOnlineOrders,
  useRejectOnlineOrder,
  useResolveTableCall,
} from "@/hooks/useTables"
import type { OnlineOrder } from "@/services/tablesApi"

import { formatBRL } from "../erp/helpers"
import { playChime } from "./chime"

function minutesAgo(iso: string, now: number) {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000))
  return min === 0 ? "agora" : `há ${min} min`
}

/**
 * Pedidos feitos pelo celular (QR Code da mesa) e chamadas das mesas.
 * No modo "auto", esta tela aceita sozinha os pedidos que chegam.
 */
export function OnlineOrdersPanel({ branchId, showValues, now }: { branchId: string; showValues: boolean; now: number }) {
  const mode = useOnlineOrdersMode(branchId)
  const enabled = mode.data === "approve" || mode.data === "auto"
  const pending = usePendingOnlineOrders(branchId, enabled)
  const calls = useOpenTableCalls(branchId, enabled)
  const accept = useAcceptOnlineOrder()
  const reject = useRejectOnlineOrder()
  const resolve = useResolveTableCall()
  const [busy, setBusy] = useState<string | null>(null)
  const seen = useRef<Set<string> | null>(null)
  const tried = useRef(new Set<string>())

  const orders = pending.data ?? []
  const callList = calls.data ?? []

  // Aviso (som + mensagem) quando chega pedido ou chamada nova; na primeira carga só memoriza.
  useEffect(() => {
    if (!pending.data || !calls.data) return
    const ids = [...pending.data.map((o) => o.id), ...calls.data.map((c) => c.id)]
    if (seen.current === null) {
      seen.current = new Set(ids)
      return
    }
    const fresh = ids.filter((id) => !seen.current?.has(id))
    for (const id of fresh) seen.current.add(id)
    if (fresh.length === 0) return
    playChime()
    const order = pending.data.find((o) => fresh.includes(o.id))
    const call = calls.data.find((c) => fresh.includes(c.id))
    if (order && mode.data !== "auto") toast.info(`Pedido pelo celular · Mesa ${order.table_label}`)
    if (call) toast.warning(`Mesa ${call.table_label} ${call.kind === "bill" ? "pediu a conta" : "chamou o garçom"}`)
  }, [calls.data, mode.data, pending.data])

  // Aceite automático: cada pedido é tentado uma vez; se falhar fica no painel para alguém resolver.
  useEffect(() => {
    if (mode.data !== "auto" || !pending.data) return
    for (const order of pending.data) {
      if (tried.current.has(order.id)) continue
      tried.current.add(order.id)
      accept.mutate(order.id, {
        onSuccess: () => toast.success(`Pedido da mesa ${order.table_label} foi para a cozinha.`),
        onError: (error) => toast.error(`Mesa ${order.table_label}: ${error.message}`),
      })
    }
  }, [accept, mode.data, pending.data])

  if (!enabled || (orders.length === 0 && callList.length === 0)) return null

  async function run(id: string, fn: () => Promise<unknown>) {
    setBusy(id)
    try {
      await fn()
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="space-y-2 rounded-xl border-2 border-violet-400 bg-violet-50 p-3 dark:border-violet-500/50 dark:bg-violet-500/10">
      <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-800 dark:text-violet-300">
        <Smartphone className="size-4" />
        Pelo celular · {orders.length > 0 ? `${orders.length} ${orders.length === 1 ? "pedido aguardando" : "pedidos aguardando"}` : "chamadas"}
      </h2>

      {callList.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {callList.map((call) => (
            <div
              key={call.id}
              className="flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-sm shadow-sm dark:bg-[color:var(--bg-surface)]"
            >
              {call.kind === "bill" ? <ReceiptText className="size-4 text-amber-600" /> : <HandPlatter className="size-4 text-amber-600" />}
              <span>
                <b>Mesa {call.table_label}</b> {call.kind === "bill" ? "pediu a conta" : "chamou o garçom"}
              </span>
              <span className="text-xs text-muted-foreground">{minutesAgo(call.created_at, now)}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                disabled={busy === call.id}
                onClick={() => void run(call.id, () => resolve.mutateAsync(call.id))}
              >
                <Check className="size-3.5" />
                Atendido
              </Button>
            </div>
          ))}
        </div>
      ) : null}

      {orders.length > 0 ? (
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              now={now}
              showValues={showValues}
              busy={busy === order.id}
              onAccept={() =>
                void run(order.id, async () => {
                  await accept.mutateAsync(order.id)
                  toast.success(`Pedido da mesa ${order.table_label} foi para a cozinha.`)
                })
              }
              onReject={() => {
                const reason = window.prompt(`Recusar o pedido da mesa ${order.table_label}? Motivo (o cliente vê):`, "")
                if (reason === null) return
                void run(order.id, () => reject.mutateAsync({ id: order.id, reason: reason.trim() || null }))
              }}
            />
          ))}
        </div>
      ) : null}
    </section>
  )
}

function OrderCard({
  order,
  now,
  showValues,
  busy,
  onAccept,
  onReject,
}: {
  order: OnlineOrder
  now: number
  showValues: boolean
  busy: boolean
  onAccept: () => void
  onReject: () => void
}) {
  return (
    <article className="flex flex-col gap-2 rounded-lg border bg-white p-3 text-sm shadow-sm dark:bg-[color:var(--bg-surface)]">
      <header className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">
          Mesa {order.table_label}
          {order.customer_name ? <span className="font-normal text-muted-foreground"> · {order.customer_name}</span> : null}
        </span>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <BellRing className="size-3" />
          {minutesAgo(order.created_at, now)}
        </span>
      </header>
      <ul className="space-y-0.5">
        {order.items.map((item, index) => (
          <li key={index}>
            <span className="font-medium tabular-nums">{item.quantity}×</span> {item.name}
            {item.option_names?.length ? <span className="text-muted-foreground"> ({item.option_names.join(", ")})</span> : null}
            {item.notes ? <div className="pl-5 text-xs italic text-amber-700 dark:text-amber-300">Obs.: {item.notes}</div> : null}
          </li>
        ))}
      </ul>
      <footer className="mt-auto flex items-center gap-2 pt-1">
        {showValues ? <span className="flex-1 font-semibold tabular-nums">{formatBRL(order.total)}</span> : <span className="flex-1" />}
        <Button type="button" size="sm" variant="outline" className="h-8" disabled={busy} onClick={onReject}>
          <X className="size-4" />
          Recusar
        </Button>
        <Button type="button" size="sm" className="h-8" disabled={busy} onClick={onAccept}>
          <Check className="size-4" />
          Aceitar
        </Button>
      </footer>
    </article>
  )
}
