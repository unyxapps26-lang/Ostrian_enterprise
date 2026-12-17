// Cadastro de fornecedores (Cadastros > Fornecedores). Compras e cotações escolhem daqui;
// a lista mostra quanto já se comprou de cada um para ajudar na negociação.

import { useMemo, useState } from "react"
import { CalendarClock, ChevronRight, Plus, RefreshCw, Search, ShoppingBag, Star, Tags, Trash2, Truck, Wallet } from "lucide-react"
import { Link, useNavigate } from "react-router-dom"

import { useConfirmDialog } from "@/components/shared/ConfirmDialog"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { useDeleteSupplier, usePurchaseOrders, useSupplierQuotes, useSuppliers } from "@/hooks/useErp"
import { useSupplierEvaluations } from "@/hooks/useSuppliers"
import type { SupplierEvaluation } from "@/services/suppliersApi"
import { formatDateBR } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Supplier } from "@/services/erpApi"

import { formatBRL, useRefresh } from "../erp/helpers"
import { cellClass, DataTable, MetricGrid, rowClass, SectionCard } from "../erp/ui"
import { STATUS_LABEL, STATUS_TONE, summarizeEvaluations } from "./supplierModel"

type StatusFilter = "active" | "inactive" | "blocked" | "review" | "all"

const statusOf = (s: Supplier) => s.status ?? (s.active ? "active" : "inactive")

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
  const evaluations = useSupplierEvaluations(null)
  const navigate = useNavigate()
  const remove = useDeleteSupplier()
  const refresh = useRefresh(["suppliers", "purchase-orders", "supplier-quotes"])
  const { confirm, confirmDialog } = useConfirmDialog()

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
    .filter((s) => status === "all" || statusOf(s) === status)
    .filter((s) => {
      const q = search.trim().toLowerCase()
      const digits = q.replace(/\D/g, "")
      const text = [s.name, s.document, s.contact_name, s.phone, s.email, s.category, s.city, s.code].filter(Boolean).join(" ").toLowerCase()
      return !q || text.includes(q) || (digits.length >= 3 && (s.document ?? "").replace(/\D/g, "").includes(digits))
    })

  // Nota de cada fornecedor (avaliações de entrega).
  const ratings = useMemo(() => {
    const byId = new Map<string, SupplierEvaluation[]>()
    for (const e of evaluations.data ?? []) byId.set(e.supplier_id, [...(byId.get(e.supplier_id) ?? []), e])
    return new Map([...byId].map(([key, list]) => [key, summarizeEvaluations(list).overall]))
  }, [evaluations.data])

  const activeCount = list.filter((s) => statusOf(s) === "active").length
  const totalBought = [...stats.values()].reduce((sum, row) => sum + row.total, 0)
  const openOrders = [...stats.values()].reduce((sum, row) => sum + row.openOrders, 0)
  const topSupplier = list
    .map((s) => ({ s, total: stats.get(s.id)?.total ?? 0 }))
    .sort((a, b) => b.total - a.total)[0]

  async function handleDelete(s: Supplier) {
    const used = stats.get(s.id)
    if (used && (used.orders > 0 || used.quotes > 0)) {
      setNotice(`${s.name} tem pedidos ou cotações registrados. Para não perder o histórico, abra a ficha e use "Inativar".`)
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
            <Button type="button" onClick={() => navigate("/app/suppliers/novo")}>
              <Plus className="size-4" />
              Novo fornecedor
            </Button>
          </div>
        }
      />
      <div className="space-y-4 p-6">
        <MetricGrid
          metrics={[
            { title: "Fornecedores ativos", value: activeCount, detail: `${list.length - activeCount} inativo(s), bloqueado(s) ou em análise`, icon: <Truck /> },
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
                  { value: "review", label: "Em análise" },
                  { value: "blocked", label: "Bloqueados" },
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
                      <Link to={`/app/suppliers/${s.id}`} className="font-medium hover:text-[color:var(--primary)] hover:underline">
                        {s.name}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {[s.code ? `#${s.code}` : null, s.document ?? "Sem documento", s.category].filter(Boolean).join(" · ")}
                      </div>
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
                    <td className={cn(cellClass, "text-xs")}>
                      <span className={cn("rounded-full px-2 py-0.5 font-medium", STATUS_TONE[statusOf(s)])}>{STATUS_LABEL[statusOf(s)]}</span>
                      {ratings.get(s.id) != null ? (
                        <span className="mt-1 flex items-center gap-1 text-muted-foreground">
                          <Star className="size-3 fill-amber-400 text-amber-400" />
                          {ratings.get(s.id)?.toFixed(1).replace(".", ",")}
                        </span>
                      ) : null}
                    </td>
                    <td className={cellClass}>
                      <div className="flex justify-end gap-1">
                        <Button type="button" size="icon-sm" variant="outline" aria-label={`Abrir ficha de ${s.name}`} title="Abrir ficha" onClick={() => navigate(`/app/suppliers/${s.id}`)}>
                          <ChevronRight className="size-3.5" />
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

      {confirmDialog}
    </>
  )
}
