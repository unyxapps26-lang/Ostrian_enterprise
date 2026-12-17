// Cadastro de fornecedores (Cadastros > Fornecedores). Compras e cotações escolhem daqui;
// a lista mostra quanto já se comprou de cada um para ajudar na negociação.

import { useMemo, useState, type FormEvent } from "react"
import { Ban, CalendarClock, Pencil, Plus, RefreshCw, Search, ShoppingBag, Tags, Trash2, Truck, Wallet } from "lucide-react"
import { Link } from "react-router-dom"

import { useConfirmDialog } from "@/components/shared/ConfirmDialog"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useDeleteSupplier, usePurchaseOrders, useSaveSupplier, useSupplierQuotes, useSuppliers } from "@/hooks/useErp"
import { formatDateBR } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Supplier } from "@/services/erpApi"

import { formatBRL, useRefresh } from "../erp/helpers"
import { cellClass, DataTable, Field, FormError, MetricGrid, rowClass, SectionCard, textareaClass } from "../erp/ui"

const emptySupplier = { name: "", document: "", contact_name: "", phone: "", email: "", notes: "", active: true }

type StatusFilter = "active" | "inactive" | "all"

interface SupplierStats {
  orders: number
  total: number
  lastOrder: string | null
  openOrders: number
  quotes: number
}

const emptyStats: SupplierStats = { orders: 0, total: 0, lastOrder: null, openOrders: 0, quotes: 0 }

export function SuppliersPage() {
  const suppliers = useSuppliers()
  const orders = usePurchaseOrders()
  const quotes = useSupplierQuotes()
  const save = useSaveSupplier()
  const remove = useDeleteSupplier()
  const refresh = useRefresh(["suppliers", "purchase-orders", "supplier-quotes"])
  const { confirm, confirmDialog } = useConfirmDialog()

  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [form, setForm] = useState(emptySupplier)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState<StatusFilter>("active")
  const [notice, setNotice] = useState<string | null>(null)

  const list = useMemo(() => suppliers.data ?? [], [suppliers.data])

  // Compras de cada fornecedor (pedidos cancelados não entram no total).
  const stats = useMemo(() => {
    const map = new Map<string, SupplierStats>()
    for (const order of orders.data ?? []) {
      const row = map.get(order.supplier_id) ?? { ...emptyStats }
      if (order.status !== "cancelled") {
        row.orders += 1
        row.total += Number(order.total_amount ?? 0)
        if (!row.lastOrder || order.created_at > row.lastOrder) row.lastOrder = order.created_at
        if (order.status === "sent" || order.status === "partial" || order.status === "draft") row.openOrders += 1
      }
      map.set(order.supplier_id, row)
    }
    for (const quote of quotes.data ?? []) {
      const row = map.get(quote.supplier_id) ?? { ...emptyStats }
      row.quotes += 1
      map.set(quote.supplier_id, row)
    }
    return map
  }, [orders.data, quotes.data])

  const filtered = list
    .filter((s) => (status === "all" ? true : status === "active" ? s.active : !s.active))
    .filter((s) => {
      const q = search.trim().toLowerCase()
      return !q || [s.name, s.document, s.contact_name, s.phone, s.email].filter(Boolean).join(" ").toLowerCase().includes(q)
    })

  const activeCount = list.filter((s) => s.active).length
  const totalBought = [...stats.values()].reduce((sum, row) => sum + row.total, 0)
  const openOrders = [...stats.values()].reduce((sum, row) => sum + row.openOrders, 0)
  const topSupplier = list
    .map((s) => ({ s, total: stats.get(s.id)?.total ?? 0 }))
    .sort((a, b) => b.total - a.total)[0]

  function openForm(s: Supplier | null) {
    setEditing(s)
    setForm(
      s
        ? { name: s.name, document: s.document ?? "", contact_name: s.contact_name ?? "", phone: s.phone ?? "", email: s.email ?? "", notes: s.notes ?? "", active: s.active }
        : emptySupplier
    )
    setError(null)
    setOpen(true)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form.name.trim()) return setError("Informe o nome.")
    const duplicate = list.find(
      (s) => s.id !== editing?.id && s.name.trim().toLowerCase() === form.name.trim().toLowerCase()
    )
    if (duplicate) return setError(`Já existe um fornecedor chamado ${duplicate.name}.`)
    try {
      await save.mutateAsync({
        id: editing?.id,
        name: form.name.trim(),
        document: form.document.trim() || null,
        contact_name: form.contact_name.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        notes: form.notes.trim() || null,
        active: form.active,
      })
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.")
    }
  }

  async function handleDelete(s: Supplier) {
    const used = stats.get(s.id)
    if (used && (used.orders > 0 || used.quotes > 0)) {
      setNotice(`${s.name} tem pedidos ou cotações registrados. Para não perder o histórico, edite e desmarque "Ativo".`)
      return
    }
    const ok = await confirm({ title: `Excluir ${s.name}?`, description: "O cadastro será apagado.", confirmLabel: "Excluir", destructive: true })
    if (!ok) return
    try {
      await remove.mutateAsync(s.id)
    } catch {
      setNotice(`Não foi possível excluir ${s.name}: ele já foi usado em compras. Marque-o como inativo.`)
    }
  }

  return (
    <>
      <PageHeader
        large
        title="Fornecedores"
        description="Quem vende para a empresa: contatos, documentos e o histórico de compras de cada um."
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" type="button" aria-label="Atualizar" onClick={refresh}>
              <RefreshCw className="size-4" />
            </Button>
            <Button type="button" onClick={() => openForm(null)}>
              <Plus className="size-4" />
              Novo fornecedor
            </Button>
          </div>
        }
      />
      <div className="space-y-4 p-6">
        <MetricGrid
          metrics={[
            { title: "Fornecedores ativos", value: activeCount, detail: `${list.length - activeCount} inativo(s)`, icon: <Truck /> },
            { title: "Total comprado", value: formatBRL(totalBought), detail: "Soma dos pedidos de compra (sem os cancelados)", icon: <Wallet /> },
            { title: "Pedidos em andamento", value: openOrders, detail: "Rascunho, enviados ou recebidos em parte", icon: <ShoppingBag /> },
            {
              title: "Maior fornecedor",
              value: topSupplier && topSupplier.total > 0 ? topSupplier.s.name : "—",
              detail: topSupplier && topSupplier.total > 0 ? formatBRL(topSupplier.total) : "Ainda sem pedidos de compra",
              icon: <Tags />,
            },
          ]}
        />

        {notice ? (
          <div className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
            <span>{notice}</span>
            <button type="button" className="text-xs font-medium underline" onClick={() => setNotice(null)}>
              Fechar
            </button>
          </div>
        ) : null}

        <SectionCard
          title="Cadastro"
          footer={`Exibindo ${filtered.length} de ${list.length} fornecedor(es).`}
          actions={
            <>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="w-full pl-9 sm:w-60" placeholder="Nome, CNPJ, contato" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <Select
                className="w-full sm:w-36"
                value={status}
                aria-label="Situação"
                onValueChange={(value) => setStatus(value as StatusFilter)}
                options={[
                  { value: "active", label: "Ativos" },
                  { value: "inactive", label: "Inativos" },
                  { value: "all", label: "Todos" },
                ]}
              />
            </>
          }
        >
          {suppliers.isLoading ? (
            <StateBlock type="loading" title="Carregando fornecedores" />
          ) : suppliers.isError ? (
            <StateBlock type="error" title="Erro ao carregar fornecedores" description={suppliers.error.message} />
          ) : filtered.length === 0 ? (
            <StateBlock
              title="Nenhum fornecedor"
              description={list.length ? "Ajuste a busca ou o filtro." : "Cadastre quem vende para você: carnes, bebidas, hortifrúti, embalagens."}
            />
          ) : (
            <DataTable head={["Fornecedor", "Contato", "Compras", "Último pedido", "Situação", ""]}>
              {filtered.map((s) => {
                const row = stats.get(s.id) ?? emptyStats
                return (
                  <tr key={s.id} className={rowClass}>
                    <td className={cellClass}>
                      <div className="font-medium">{s.name}</div>
                      <div className="text-xs text-muted-foreground">{s.document ?? "Sem documento"}</div>
                    </td>
                    <td className={cn(cellClass, "text-xs")}>
                      <div>{s.contact_name ?? "-"}</div>
                      <div className="text-muted-foreground">{[s.phone, s.email].filter(Boolean).join(" · ") || "Sem telefone ou e-mail"}</div>
                    </td>
                    <td className={cn(cellClass, "text-xs")}>
                      {row.orders ? (
                        <>
                          <div className="font-medium tabular-nums">{formatBRL(row.total)}</div>
                          <div className="text-muted-foreground">
                            {row.orders} pedido(s){row.openOrders ? ` · ${row.openOrders} em andamento` : ""}
                            {row.quotes ? ` · ${row.quotes} cotação(ões)` : ""}
                          </div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">{row.quotes ? `${row.quotes} cotação(ões)` : "Nenhuma compra"}</span>
                      )}
                    </td>
                    <td className={cn(cellClass, "text-xs")}>
                      {row.lastOrder ? (
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="size-3.5 text-muted-foreground" />
                          {formatDateBR(row.lastOrder.slice(0, 10))}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className={cellClass}>
                      <Badge variant={s.active ? "outline" : "secondary"}>
                        {s.active ? "Ativo" : (
                          <span className="inline-flex items-center gap-1">
                            <Ban className="size-3" />
                            Inativo
                          </span>
                        )}
                      </Badge>
                    </td>
                    <td className={cellClass}>
                      <div className="flex justify-end gap-1">
                        <Button type="button" size="icon-sm" variant="outline" aria-label={`Editar ${s.name}`} title="Editar" onClick={() => openForm(s)}>
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="destructive"
                          aria-label={`Excluir ${s.name}`}
                          title="Excluir"
                          disabled={remove.isPending}
                          onClick={() => void handleDelete(s)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </DataTable>
          )}
        </SectionCard>

        <p className="text-xs text-muted-foreground">
          Pedidos, solicitações e cotações ficam em{" "}
          <Link to="/app/purchases" className="font-medium text-[color:var(--primary)] hover:underline">
            Compras
          </Link>
          .
        </p>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar fornecedor" : "Novo fornecedor"}</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => void submit(e)}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nome *">
                <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </Field>
              <Field label="CNPJ / CPF">
                <Input value={form.document} onChange={(e) => setForm((f) => ({ ...f, document: e.target.value }))} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Contato">
                <Input value={form.contact_name} onChange={(e) => setForm((f) => ({ ...f, contact_name: e.target.value }))} />
              </Field>
              <Field label="Telefone">
                <Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
              </Field>
              <Field label="E-mail">
                <Input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
              </Field>
            </div>
            <Field label="Observações">
              <textarea
                className={textareaClass}
                placeholder="Dias de entrega, pedido mínimo, condições de pagamento..."
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </Field>
            <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} />
              Ativo (aparece para escolher em pedidos e cotações)
            </label>
            <FormError message={error} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={save.isPending}>
                Salvar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  )
}
