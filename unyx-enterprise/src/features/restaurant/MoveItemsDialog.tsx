import { useState } from "react"
import { ArrowRightLeft, Split } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useMoveTableOrderItems, useSplitTableOrder } from "@/hooks/useTables"
import { cn } from "@/lib/utils"
import type { TableOrder } from "@/services/tablesApi"

import { formatBRL } from "../erp/helpers"
import { Field, FormError } from "../erp/ui"
import { optionsLabel } from "./menuOptions"
import { activeItems, orderTitle } from "./tableMath"

export type MoveMode = "split" | "move" | "merge"

const TITLE: Record<MoveMode, string> = {
  split: "Dividir a conta",
  move: "Transferir itens",
  merge: "Juntar com outra mesa",
}

const HINT: Record<MoveMode, string> = {
  split: "Marque o que vai para uma conta separada. Cada conta é paga e fechada à parte.",
  move: "Marque os itens e escolha para qual comanda eles vão.",
  merge: "Todos os itens desta comanda vão para a escolhida, e esta comanda é encerrada.",
}

/**
 * Separar itens de uma comanda: dividir (conta nova à parte), transferir (para outra
 * comanda aberta) ou juntar (tudo para outra comanda; esta fecha sozinha).
 */
export function MoveItemsDialog({
  order,
  orders,
  mode,
  showValues,
  onDone,
  onCancel,
}: {
  order: TableOrder
  /** Comandas abertas da filial (destinos possíveis). */
  orders: TableOrder[]
  mode: MoveMode
  showValues: boolean
  /** Chamado depois de mover; recebe a comanda que deve ficar aberta na tela. */
  onDone: (openOrderId: string | null) => void
  onCancel: () => void
}) {
  const split = useSplitTableOrder()
  const move = useMoveTableOrderItems()
  const items = activeItems(order)
  const [selected, setSelected] = useState<string[]>(() => (mode === "merge" ? items.map((item) => item.id) : []))
  const [target, setTarget] = useState("")
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const targets = orders.filter((o) => o.id !== order.id && (o.status === "open" || o.status === "bill_requested"))
  const pending = split.isPending || move.isPending
  const chosenTotal = items.filter((item) => selected.includes(item.id)).reduce((sum, item) => sum + item.quantity * item.unit_price, 0)

  function toggle(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]))
  }

  async function confirm() {
    setError(null)
    if (selected.length === 0) return setError("Marque pelo menos um item.")
    try {
      if (mode === "split") {
        if (selected.length === items.length) return setError("Deixe pelo menos um item na conta original.")
        const created = await split.mutateAsync({ orderId: order.id, itemIds: selected, customerName: name.trim() || null })
        onDone(created)
        return
      }
      if (!target) return setError("Escolha a comanda de destino.")
      const destination = targets.find((o) => o.id === target)
      await move.mutateAsync({ itemIds: selected, targetOrderId: target })
      if (mode === "merge") toast.success(`${orderTitle(order)} juntada com ${destination ? orderTitle(destination) : "a comanda escolhida"}.`)
      onDone(mode === "merge" ? target : order.id)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {TITLE[mode]} · {orderTitle(order)}
          </DialogTitle>
          <DialogDescription>{HINT[mode]}</DialogDescription>
        </DialogHeader>

        {mode !== "merge" ? (
          <div className="max-h-[45vh] divide-y overflow-y-auto rounded-lg border">
            {items.map((item) => {
              const checked = selected.includes(item.id)
              return (
                <label
                  key={item.id}
                  className={cn("flex cursor-pointer items-center gap-3 px-3 py-2 text-sm", checked && "bg-primary/5")}
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-[color:var(--primary)]"
                    checked={checked}
                    onChange={() => toggle(item.id)}
                    aria-label={`${item.quantity}× ${item.product_name}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      {item.quantity}× {item.product_name}
                    </span>
                    {item.options.length > 0 ? (
                      <span className="block truncate text-xs text-muted-foreground">{optionsLabel(item.options)}</span>
                    ) : null}
                  </span>
                  {showValues ? <span className="tabular-nums">{formatBRL(item.quantity * item.unit_price)}</span> : null}
                </label>
              )
            })}
          </div>
        ) : (
          <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
            {items.length} {items.length === 1 ? "item" : "itens"} de {orderTitle(order)}
            {showValues ? ` · ${formatBRL(chosenTotal)}` : ""}
          </p>
        )}

        {mode === "split" ? (
          <Field label="Nome na conta separada (opcional)">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: João" maxLength={60} />
          </Field>
        ) : (
          <Field label="Para qual comanda">
            {targets.length === 0 ? (
              <p className="text-sm text-muted-foreground">Não há outra comanda aberta. Abra a mesa de destino primeiro.</p>
            ) : (
              <Select
                aria-label="Comanda de destino"
                value={target}
                onValueChange={setTarget}
                placeholder="Escolha a mesa ou comanda"
                options={targets.map((o) => ({ value: o.id, label: `${orderTitle(o)} · comanda ${o.code}` }))}
              />
            )}
          </Field>
        )}

        <FormError message={error} />
        <DialogFooter className="items-center">
          {mode !== "merge" && selected.length > 0 ? (
            <span className="mr-auto text-sm text-muted-foreground">
              {selected.length} {selected.length === 1 ? "item marcado" : "itens marcados"}
              {showValues ? ` · ${formatBRL(chosenTotal)}` : ""}
            </span>
          ) : null}
          <Button type="button" variant="outline" onClick={onCancel}>
            Voltar
          </Button>
          <Button type="button" disabled={pending} onClick={() => void confirm()}>
            {mode === "split" ? <Split className="size-4" /> : <ArrowRightLeft className="size-4" />}
            {pending ? "Salvando..." : mode === "split" ? "Separar conta" : mode === "merge" ? "Juntar" : "Transferir"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
