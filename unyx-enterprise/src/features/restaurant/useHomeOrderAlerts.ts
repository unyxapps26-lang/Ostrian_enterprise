import { useEffect, useRef } from "react"
import { toast } from "sonner"

import { useHomeSettings, usePendingHomeOrders } from "@/hooks/useHomeOrders"

import { playChime } from "./chime"

/**
 * Pedido de casa novo: toca o aviso e mostra a mensagem, em qualquer aba do PDV.
 * Devolve quantos estão aguardando (vai no botão Delivery). Na primeira carga só memoriza.
 */
export function useHomeOrderAlerts(branchId: string | null, enabled: boolean, onOpen?: () => void) {
  const settings = useHomeSettings(enabled ? branchId : null)
  const on = enabled && Boolean(settings.data?.home_orders)
  const pending = usePendingHomeOrders(branchId, on)
  const seen = useRef<Set<string> | null>(null)
  const openRef = useRef(onOpen)
  useEffect(() => {
    openRef.current = onOpen
  }, [onOpen])

  useEffect(() => {
    if (!pending.data) return
    const ids = pending.data.map((o) => o.id)
    if (seen.current === null) {
      seen.current = new Set(ids)
      return
    }
    const fresh = pending.data.filter((o) => !seen.current?.has(o.id))
    for (const o of fresh) seen.current.add(o.id)
    if (fresh.length === 0) return
    playChime()
    const first = fresh[0]
    toast.info(`Pedido online #${first.home_code} · ${first.channel === "delivery" ? "Delivery" : "Retirada"} · ${first.customer_name}`, {
      duration: 15_000,
      action: openRef.current ? { label: "Ver", onClick: () => openRef.current?.() } : undefined,
    })
  }, [pending.data])

  return on ? (pending.data?.length ?? 0) : 0
}
