import { useState } from "react"
import { CalendarClock, Check, Pencil, Phone, Plus, Undo2, UserX, Users, X } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useOpenTableOrder, useReservations, useSaveReservation, useSetReservationStatus } from "@/hooks/useTables"
import { cn } from "@/lib/utils"
import type { Reservation, RestaurantTable } from "@/services/tablesApi"

import { Field, FormError } from "../erp/ui"
import { dayRange, localDateInput, reservationIso, timeOf } from "./reservations"

const STATUS: Record<Reservation["status"], { label: string; className: string }> = {
  booked: { label: "Reservada", className: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200" },
  seated: { label: "Chegou", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200" },
  no_show: { label: "Não veio", className: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200" },
  cancelled: { label: "Cancelada", className: "bg-muted text-muted-foreground" },
}

type Draft = { id: string | null; name: string; phone: string; party: number; date: string; time: string; tableId: string; notes: string }

const emptyDraft = (date: string): Draft => ({ id: null, name: "", phone: "", party: 2, date, time: "20:00", tableId: "", notes: "" })

/**
 * Reservas do salão: anotar (nome, telefone, pessoas, dia, hora, mesa), e no dia
 * marcar quem chegou (abre a comanda na mesa), quem não veio ou cancelou.
 */
export function ReservationsDialog({
  branchId,
  tables,
  busyTableIds,
  onSeated,
  onClose,
}: {
  branchId: string
  tables: RestaurantTable[]
  busyTableIds: Set<string>
  /** Comanda aberta ao sentar a reserva. */
  onSeated: (orderId: string) => void
  onClose: () => void
}) {
  const [day, setDay] = useState(() => localDateInput(new Date()))
  const range = dayRange(day)
  const reservations = useReservations(branchId, range.from, range.to)
  const save = useSaveReservation()
  const setStatus = useSetReservationStatus()
  const openOrder = useOpenTableOrder()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [seating, setSeating] = useState<Reservation | null>(null)
  const [seatTable, setSeatTable] = useState("")
  const [error, setError] = useState<string | null>(null)

  const list = reservations.data ?? []
  const active = list.filter((r) => r.status === "booked")
  const people = active.reduce((sum, r) => sum + r.party_size, 0)
  const tableLabel = (id: string | null) => (id ? tables.find((t) => t.id === id)?.label : null)
  const freeTables = tables.filter((t) => !busyTableIds.has(t.id))

  function edit(reservation: Reservation | null) {
    setError(null)
    setDraft(
      reservation
        ? {
            id: reservation.id,
            name: reservation.customer_name,
            phone: reservation.customer_phone ?? "",
            party: reservation.party_size,
            date: localDateInput(new Date(reservation.reserved_for)),
            time: timeOf(reservation.reserved_for),
            tableId: reservation.table_id ?? "",
            notes: reservation.notes ?? "",
          }
        : emptyDraft(day)
    )
  }

  async function submit() {
    if (!draft) return
    setError(null)
    if (!draft.name.trim()) return setError("Informe o nome da reserva.")
    try {
      await save.mutateAsync({
        id: draft.id,
        branchId,
        customerName: draft.name.trim(),
        customerPhone: draft.phone.trim() || null,
        partySize: Math.max(1, draft.party),
        reservedFor: reservationIso(draft.date, draft.time),
        tableId: draft.tableId || null,
        notes: draft.notes.trim() || null,
      })
      setDay(draft.date)
      setDraft(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function startSeat(reservation: Reservation) {
    setError(null)
    const preferred = reservation.table_id && !busyTableIds.has(reservation.table_id) ? reservation.table_id : ""
    setSeatTable(preferred)
    setSeating(reservation)
  }

  async function seat() {
    if (!seating) return
    setError(null)
    if (!seatTable) return setError("Escolha a mesa livre para sentar a reserva.")
    try {
      const orderId = await openOrder.mutateAsync({
        branchId,
        tableId: seatTable,
        label: null,
        guests: seating.party_size,
        customerName: seating.customer_name,
        serviceType: "table",
      })
      await setStatus.mutateAsync({ id: seating.id, status: "seated", orderId })
      toast.success(`${seating.customer_name} na mesa ${tableLabel(seatTable) ?? ""}.`)
      setSeating(null)
      onSeated(orderId)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="size-5" />
            Reservas
          </DialogTitle>
          <DialogDescription>
            {active.length > 0
              ? `${active.length} ${active.length === 1 ? "reserva" : "reservas"} para ${people} ${people === 1 ? "pessoa" : "pessoas"} neste dia.`
              : "Anote as reservas e, quando o cliente chegar, sente na mesa com um toque."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-end gap-2">
          <Field label="Dia" className="w-44">
            <Input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </Field>
          <Button type="button" className="ml-auto" onClick={() => edit(null)}>
            <Plus className="size-4" />
            Nova reserva
          </Button>
        </div>

        {draft ? (
          <form
            className="grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-6"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <Field label="Nome" className="sm:col-span-3">
              <Input autoFocus maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            <Field label="Telefone" className="sm:col-span-2">
              <Input type="tel" maxLength={30} value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
            </Field>
            <Field label="Pessoas" className="sm:col-span-1">
              <Input type="number" min={1} max={99} value={draft.party} onChange={(e) => setDraft({ ...draft, party: Number(e.target.value) || 1 })} />
            </Field>
            <Field label="Dia" className="sm:col-span-2">
              <Input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
            </Field>
            <Field label="Horário" className="sm:col-span-1">
              <Input type="time" value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} />
            </Field>
            <Field label="Mesa (opcional)" className="sm:col-span-3">
              <Select
                aria-label="Mesa da reserva"
                value={draft.tableId}
                onValueChange={(tableId) => setDraft({ ...draft, tableId })}
                options={[{ value: "", label: "Escolher na hora" }, ...tables.map((t) => ({ value: t.id, label: `Mesa ${t.label} · ${t.seats} lugares` }))]}
              />
            </Field>
            <Field label="Observação" className="sm:col-span-6">
              <Input maxLength={200} placeholder="Ex.: aniversário, cadeirinha de bebê" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2 sm:col-span-6">
              <Button type="button" variant="outline" onClick={() => setDraft(null)}>
                Voltar
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? "Salvando..." : draft.id ? "Salvar reserva" : "Anotar reserva"}
              </Button>
            </div>
          </form>
        ) : null}

        <FormError message={error ?? (reservations.isError ? reservations.error.message : null)} />

        {reservations.isLoading ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Carregando reservas...</p>
        ) : list.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma reserva neste dia.</p>
        ) : (
          <div className="divide-y rounded-lg border">
            {list.map((r) => (
              <div key={r.id} className={cn("flex flex-wrap items-center gap-3 px-3 py-2 text-sm", r.status === "cancelled" && "opacity-60")}>
                <span className="w-12 text-base font-semibold tabular-nums">{timeOf(r.reserved_for)}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.customer_name}</span>
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Users className="size-3" />
                      {r.party_size}
                    </span>
                    {tableLabel(r.table_id) ? <span className="text-xs text-muted-foreground">Mesa {tableLabel(r.table_id)}</span> : null}
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS[r.status].className)}>{STATUS[r.status].label}</span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    {r.customer_phone ? (
                      <a href={`tel:${r.customer_phone}`} className="inline-flex items-center gap-1 hover:underline">
                        <Phone className="size-3" />
                        {r.customer_phone}
                      </a>
                    ) : null}
                    {r.notes ? <span>{r.notes}</span> : null}
                  </div>
                </div>
                {r.status === "booked" ? (
                  <div className="flex flex-wrap gap-1">
                    <Button type="button" size="sm" className="h-7" onClick={() => startSeat(r)} aria-label={`Chegou ${r.customer_name}`}>
                      <Check className="size-3.5" />
                      Chegou
                    </Button>
                    <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => setStatus.mutate({ id: r.id, status: "no_show" })}>
                      <UserX className="size-3.5" />
                      Não veio
                    </Button>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Editar reserva de ${r.customer_name}`} onClick={() => edit(r)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Cancelar reserva de ${r.customer_name}`}
                      onClick={() => setStatus.mutate({ id: r.id, status: "cancelled" })}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                ) : r.status !== "seated" ? (
                  <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => setStatus.mutate({ id: r.id, status: "booked" })}>
                    <Undo2 className="size-3.5" />
                    Desfazer
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}

        {seating ? (
          <div className="space-y-2 rounded-lg border-2 border-primary/40 bg-primary/5 p-3">
            <div className="text-sm font-medium">
              Sentar {seating.customer_name} ({seating.party_size} {seating.party_size === 1 ? "pessoa" : "pessoas"})
            </div>
            {freeTables.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma mesa livre agora.</p>
            ) : (
              <Select
                aria-label="Mesa para sentar"
                value={seatTable}
                onValueChange={setSeatTable}
                placeholder="Escolha a mesa livre"
                options={freeTables.map((t) => ({ value: t.id, label: `Mesa ${t.label} · ${t.seats} lugares` }))}
              />
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSeating(null)}>
                Voltar
              </Button>
              <Button type="button" disabled={openOrder.isPending || setStatus.isPending} onClick={() => void seat()}>
                {openOrder.isPending ? "Abrindo..." : "Abrir a mesa"}
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
