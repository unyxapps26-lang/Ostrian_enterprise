import { useMemo, useState } from "react"
import { toast } from "sonner"
import { BellRing, ChefHat, CircleDollarSign, ListChecks, Pencil, Plus, RefreshCw, Settings2, Trash2, Users, UtensilsCrossed } from "lucide-react"

import { useAuth } from "@/app/providers/auth-context"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  useArchiveRestaurantTable,
  useOpenTableOrder,
  useOpenTableOrders,
  useRestaurantBranch,
  useRestaurantTables,
  useSaveRestaurantTable,
} from "@/hooks/useTables"
import { canAccessUser } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import type { RestaurantTable, TableOrder } from "@/services/tablesApi"

import { formatBRL, useRefresh } from "../erp/helpers"
import { Field, FormError, MetricGrid, SectionCard } from "../erp/ui"
import { TableOrderDialog, type TableDialogMode } from "./TableOrderDialog"
import { draftCount } from "./tableDraft"
import { elapsedLabel, kitchenPending, minutesSince, orderSubtotal, tableState, type TableState } from "./tableMath"

const STATE_STYLE: Record<TableState, { card: string; label: string }> = {
  free: { card: "border-dashed bg-white dark:bg-[color:var(--bg-surface)]", label: "Livre" },
  occupied: { card: "border-sky-300 bg-sky-50 dark:border-sky-500/40 dark:bg-sky-500/10", label: "Ocupada" },
  ready: { card: "border-emerald-400 bg-emerald-50 dark:border-emerald-500/50 dark:bg-emerald-500/10", label: "Pedido pronto" },
  bill: { card: "border-amber-400 bg-amber-50 dark:border-amber-500/50 dark:bg-amber-500/10", label: "Conta pedida" },
}

export function TablesPage() {
  const { profile } = useAuth()
  const { branchId, loading } = useRestaurantBranch()
  const tables = useRestaurantTables(branchId)
  const orders = useOpenTableOrders(branchId)
  const openOrder = useOpenTableOrder()
  const refresh = useRefresh(["table-orders", "restaurant-tables"])
  const canManage = Boolean(profile && canAccessUser(profile, "pos_cash"))

  const [selection, setSelection] = useState<{ id: string; mode: TableDialogMode } | null>(null)
  const [opening, setOpening] = useState<{ table: RestaurantTable | null } | null>(null)
  const [managing, setManaging] = useState(false)

  const orderList = useMemo(() => orders.data ?? [], [orders.data])
  const byTable = useMemo(() => {
    const map = new Map<string, TableOrder>()
    for (const order of orderList) if (order.table_id) map.set(order.table_id, order)
    return map
  }, [orderList])
  const loose = orderList.filter((order) => !order.table_id || !(tables.data ?? []).some((t) => t.id === order.table_id))
  const selected = orderList.find((order) => order.id === selection?.id) ?? null

  const allItems = orderList.flatMap((order) => order.table_order_items)
  const inKitchen = allItems.filter((item) => kitchenPending(item) && item.status !== "ready").length
  const ready = allItems.filter((item) => item.status === "ready").length
  const bills = orderList.filter((order) => order.status === "bill_requested").length
  const openValue = orderList.reduce((sum, order) => sum + orderSubtotal(order), 0)
  const tableCount = tables.data?.length ?? 0
  const occupied = (tables.data ?? []).filter((t) => byTable.has(t.id)).length

  async function startOrder(table: RestaurantTable | null, guests: number, label: string | null) {
    if (!branchId) return
    const id = await openOrder.mutateAsync({ branchId, tableId: table?.id ?? null, label, guests, customerName: null })
    setOpening(null)
    // Mesa recém-aberta vai direto para o cardápio.
    setSelection({ id, mode: "order" })
  }

  return (
    <>
      <PageHeader
        large
        title="Mesas"
        description="Salão em tempo real: abra a comanda, lance os pedidos (vão direto para a cozinha) e feche a conta no caixa."
        action={
          <>
            <Button type="button" variant="outline" disabled={!branchId} onClick={() => setOpening({ table: null })}>
              <Plus className="size-4" />
              Comanda avulsa
            </Button>
            {canManage ? (
              <Button type="button" variant="outline" disabled={!branchId} onClick={() => setManaging(true)}>
                <Settings2 className="size-4" />
                Cadastrar mesas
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
            <MetricGrid
              metrics={[
                {
                  title: "Mesas ocupadas",
                  value: `${occupied} de ${tableCount}`,
                  detail: "Mesas com comanda aberta",
                  icon: <Users />,
                },
                { title: "Na cozinha", value: inKitchen, detail: "Itens aguardando ou em preparo", icon: <ChefHat /> },
                {
                  title: "Prontos para levar",
                  value: ready,
                  detail: "Itens prontos esperando o garçom",
                  icon: <UtensilsCrossed />,
                  tone: ready > 0 ? "success" : "",
                },
                {
                  title: "Contas pedidas",
                  value: bills,
                  detail: `Consumo em aberto: ${formatBRL(openValue)}`,
                  icon: bills > 0 ? <BellRing /> : <CircleDollarSign />,
                  tone: bills > 0 ? "warning" : "",
                },
              ]}
            />

            {tableCount === 0 ? (
              <div className="space-y-3 rounded-xl border border-dashed p-6 text-center">
                <StateBlock
                  title="Nenhuma mesa cadastrada"
                  description={
                    canManage
                      ? "Cadastre as mesas do salão. Enquanto isso, dá para usar comandas avulsas (balcão, viagem)."
                      : "Peça ao gerente para cadastrar as mesas. Enquanto isso, use comandas avulsas."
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
                {(tables.data ?? []).map((table) => {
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
                            <span>{elapsedLabel(minutesSince(order.opened_at))}</span>
                          </div>
                          <div className="flex justify-between font-medium">
                            <span>{readyCount > 0 ? `${readyCount} pronto${readyCount > 1 ? "s" : ""}` : ""}</span>
                            <span>{formatBRL(orderSubtotal(order))}</span>
                          </div>
                          {unsent > 0 ? (
                            <div className="rounded bg-amber-100 px-1 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                              {unsent} não enviado{unsent > 1 ? "s" : ""}
                            </div>
                          ) : null}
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
                          onClick={() => setOpening({ table })}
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

            {loose.length > 0 ? (
              <SectionCard title="Comandas avulsas">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                  {loose.map((order) => (
                    <div key={order.id} className={cn("rounded-xl border-2 p-2.5 text-left text-sm", STATE_STYLE[tableState(order)].card)}>
                      <div className="font-semibold">
                        {order.label} <span className="font-normal text-muted-foreground">#{order.code}</span>
                      </div>
                      <div className="text-xs text-muted-foreground">{order.customer_name ?? STATE_STYLE[tableState(order)].label}</div>
                      <div className="text-right text-xs font-medium">{formatBRL(orderSubtotal(order))}</div>
                      {draftCount(order.id) > 0 ? (
                        <div className="rounded bg-amber-100 px-1 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                          {draftCount(order.id)} não enviado{draftCount(order.id) > 1 ? "s" : ""}
                        </div>
                      ) : null}
                      <OrderCardActions
                        label={`${order.label} ${order.code}`}
                        onOrder={() => setSelection({ id: order.id, mode: "order" })}
                        onDetails={() => setSelection({ id: order.id, mode: "details" })}
                      />
                    </div>
                  ))}
                </div>
              </SectionCard>
            ) : null}
          </>
        )}
      </div>

      {opening ? (
        <OpenOrderDialog
          table={opening.table}
          pending={openOrder.isPending}
          onCancel={() => setOpening(null)}
          onConfirm={(guests, label) => startOrder(opening.table, guests, label)}
        />
      ) : null}

      {selected ? (
        <TableOrderDialog
          key={selected.id}
          order={selected}
          tables={tables.data ?? []}
          busyTableIds={new Set(byTable.keys())}
          initialMode={selection?.mode}
          onClose={() => setSelection(null)}
        />
      ) : null}

      {managing && branchId ? (
        <ManageTablesDialog branchId={branchId} tables={tables.data ?? []} busy={new Set(byTable.keys())} onClose={() => setManaging(false)} />
      ) : null}
    </>
  )
}

// ================================================================ abrir comanda

/** Botões do card de mesa ocupada: lançar pedido ou ver o que já foi pedido. */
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

function OpenOrderDialog({
  table,
  pending,
  onCancel,
  onConfirm,
}: {
  table: RestaurantTable | null
  pending: boolean
  onCancel: () => void
  onConfirm: (guests: number, label: string | null) => Promise<void>
}) {
  const [guests, setGuests] = useState(table ? Math.min(table.seats, 2) : 1)
  const [label, setLabel] = useState("")
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setError(null)
    try {
      await onConfirm(Math.max(1, guests), table ? null : label.trim() || null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{table ? `Abrir mesa ${table.label}` : "Comanda avulsa"}</DialogTitle>
          <DialogDescription>
            {table ? "Abre a comanda da mesa para lançar os pedidos." : "Para balcão, viagem ou cliente sem mesa."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {table ? null : (
            <Field label="Identificação">
              <Input autoFocus placeholder="Ex.: Balcão, Viagem, nome do cliente" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} />
            </Field>
          )}
          <Field label="Pessoas">
            <Input
              autoFocus={Boolean(table)}
              type="number"
              min={1}
              max={99}
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value) || 1)}
            />
          </Field>
          <FormError message={error} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Voltar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Abrindo..." : "Abrir comanda"}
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
