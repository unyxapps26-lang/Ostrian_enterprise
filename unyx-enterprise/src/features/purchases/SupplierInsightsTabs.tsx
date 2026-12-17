// Abas da ficha alimentadas pelos outros módulos: Produtos, Compras, Contas a pagar, Avaliação e Histórico.

import { useState } from "react"
import { ArrowDownRight, ArrowUpRight, Star, Trash2 } from "lucide-react"
import { Link } from "react-router-dom"

import { useConfirmDialog } from "@/components/shared/ConfirmDialog"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/ui/select"
import { useCreateSupplierEvaluation, useDeleteSupplierEvaluation } from "@/hooks/useSuppliers"
import { formatDateBR } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Payable, PurchaseOrder } from "@/services/erpApi"
import type { SupplierEvaluation, SupplierHistoryEntry } from "@/services/suppliersApi"

import { daysUntil, formatBRL, formatQty } from "../erp/helpers"
import { cellClass, DataTable, FormError, rowClass, textareaClass } from "../erp/ui"
import {
  FIELD_LABEL,
  FINANCE_FIELD_LABEL,
  ratingLabel,
  STATUS_LABEL,
  summarizeEvaluations,
  type PurchaseIndicators,
  type SuppliedProduct,
} from "./supplierModel"

const dateOf = (iso: string | null) => (iso ? formatDateBR(iso.slice(0, 10)) : "-")
const fmt1 = (v: number | null) => (v === null ? "—" : v.toFixed(1).replace(".", ","))

const ORDER_STATUS: Record<PurchaseOrder["status"], string> = {
  draft: "Rascunho",
  sent: "Enviado",
  partial: "Recebido em parte",
  received: "Recebido",
  cancelled: "Cancelado",
}

// ---------------------------------------------------------------- Produtos

export function ProdutosTab({ products }: { products: SuppliedProduct[] }) {
  if (products.length === 0) {
    return <StateBlock title="Nenhum produto ainda" description="Os itens aparecem aqui ao comprar ou registrar uma cotação deste fornecedor em Compras." />
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        O que já foi comprado ou cotado deste fornecedor, com o melhor preço de outro fornecedor para comparar.
      </p>
      <DataTable head={["Produto", "Comprado", "Último preço", "Preço médio", "Cotação válida", "Melhor de outro fornecedor"]}>
        {products.map((p) => {
          const trend = p.lastPrice !== null && p.previousPrice !== null ? p.lastPrice - p.previousPrice : 0
          const reference = p.quote?.price ?? p.lastPrice
          const cheaperElsewhere = p.bestOther && reference !== null && p.bestOther.price < reference
          return (
            <tr key={p.productId} className={rowClass}>
              <td className={cn(cellClass, "font-medium")}>{p.name}</td>
              <td className={cn(cellClass, "text-xs")}>
                {p.orders ? (
                  <>
                    <div className="tabular-nums">{formatQty(p.quantity)}</div>
                    <div className="text-muted-foreground">{p.orders} pedido(s)</div>
                  </>
                ) : (
                  <span className="text-muted-foreground">Só cotado</span>
                )}
              </td>
              <td className={cn(cellClass, "text-xs")}>
                {p.lastPrice !== null ? (
                  <>
                    <div className="flex items-center gap-1 font-medium tabular-nums">
                      {formatBRL(p.lastPrice)}
                      {trend > 0 ? (
                        <ArrowUpRight className="size-3.5 text-rose-600" aria-label="Subiu" />
                      ) : trend < 0 ? (
                        <ArrowDownRight className="size-3.5 text-emerald-600" aria-label="Baixou" />
                      ) : null}
                    </div>
                    <div className="text-muted-foreground">{dateOf(p.lastDate)}</div>
                  </>
                ) : (
                  "-"
                )}
              </td>
              <td className={cn(cellClass, "text-xs tabular-nums")}>{p.averagePrice !== null ? formatBRL(p.averagePrice) : "-"}</td>
              <td className={cn(cellClass, "text-xs")}>
                {p.quote ? (
                  <>
                    <div className="font-medium tabular-nums">{formatBRL(p.quote.price)}</div>
                    <div className="text-muted-foreground">até {dateOf(p.quote.validUntil)}</div>
                  </>
                ) : (
                  "-"
                )}
              </td>
              <td className={cn(cellClass, "text-xs")}>
                {p.bestOther ? (
                  <span className={cn(cheaperElsewhere ? "text-rose-700 dark:text-rose-300" : "text-muted-foreground")}>
                    <b className="tabular-nums">{formatBRL(p.bestOther.price)}</b> · {p.bestOther.supplierName} ({p.bestOther.source})
                    {cheaperElsewhere ? <span className="block font-medium">Mais barato em outro fornecedor</span> : null}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Sem comparação</span>
                )}
              </td>
            </tr>
          )
        })}
      </DataTable>
    </div>
  )
}

// ---------------------------------------------------------------- Compras

export function ComprasTab({ orders, indicators }: { orders: PurchaseOrder[]; indicators: PurchaseIndicators }) {
  if (orders.length === 0) {
    return <StateBlock title="Nenhum pedido de compra" description="Os pedidos feitos em Compras para este fornecedor aparecem aqui." />
  }
  const cancelRate = orders.length ? Math.round((indicators.cancelled / orders.length) * 100) : 0
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {indicators.orders} pedido(s) · ticket médio {formatBRL(indicators.average)} · {indicators.partial} recebido(s) em parte ·{" "}
        {indicators.cancelled} cancelado(s) ({cancelRate}%) · cliente desde {dateOf(indicators.firstOrder)}
      </p>
      <DataTable head={["Nº", "Data", "Itens", "Total", "Previsão", "Situação"]}>
        {[...orders]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map((o) => (
            <tr key={o.id} className={rowClass}>
              <td className={cn(cellClass, "font-medium tabular-nums")}>
                <Link to="/app/purchases" className="hover:underline">
                  {o.number}
                </Link>
              </td>
              <td className={cn(cellClass, "text-xs")}>{dateOf(o.created_at)}</td>
              <td className={cn(cellClass, "max-w-xs text-xs")}>
                <span className="line-clamp-2">
                  {(o.purchase_order_items ?? []).map((i) => `${formatQty(i.quantity)} ${i.product_name}`).join(", ")}
                </span>
              </td>
              <td className={cn(cellClass, "text-xs font-medium tabular-nums")}>{formatBRL(o.total_amount)}</td>
              <td className={cn(cellClass, "text-xs")}>{o.expected_date ? formatDateBR(o.expected_date) : "-"}</td>
              <td className={cellClass}>
                <Badge variant={o.status === "cancelled" ? "secondary" : "outline"}>{ORDER_STATUS[o.status]}</Badge>
              </td>
            </tr>
          ))}
      </DataTable>
    </div>
  )
}

// ---------------------------------------------------------------- Contas a pagar

export function PayablesBlock({ payables }: { payables: Payable[] }) {
  if (payables.length === 0) {
    return <p className="text-xs text-muted-foreground">Nenhuma conta a pagar deste fornecedor. Elas nascem ao receber um pedido de compra.</p>
  }
  const open = payables.filter((p) => p.status === "open")
  const overdue = open.filter((p) => (daysUntil(p.due_date) ?? 0) < 0)
  const sum = (list: Payable[]) => list.reduce((acc, p) => acc + Number(p.amount), 0)
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Em aberto <b className="text-foreground">{formatBRL(sum(open))}</b>
        {overdue.length ? (
          <span className="text-rose-700 dark:text-rose-300">
            {" "}
            · {overdue.length} vencida(s): {formatBRL(sum(overdue))}
          </span>
        ) : null}{" "}
        · pago {formatBRL(sum(payables.filter((p) => p.status === "paid")))}
      </p>
      <DataTable head={["Descrição", "Parcela", "Vencimento", "Valor", "Situação"]}>
        {[...payables]
          .sort((a, b) => a.due_date.localeCompare(b.due_date))
          .map((p) => {
            const late = p.status === "open" && (daysUntil(p.due_date) ?? 0) < 0
            return (
              <tr key={p.id} className={rowClass}>
                <td className={cn(cellClass, "text-xs")}>{p.description}</td>
                <td className={cn(cellClass, "text-xs tabular-nums")}>
                  {p.installment_no}/{p.installments_total}
                </td>
                <td className={cn(cellClass, "text-xs", late && "font-medium text-rose-700 dark:text-rose-300")}>{formatDateBR(p.due_date)}</td>
                <td className={cn(cellClass, "text-xs font-medium tabular-nums")}>{formatBRL(p.amount)}</td>
                <td className={cellClass}>
                  <Badge variant={p.status === "paid" ? "outline" : late ? "destructive" : "secondary"}>
                    {p.status === "paid" ? "Pago" : late ? "Vencida" : p.status === "open" ? "Em aberto" : "Cancelada"}
                  </Badge>
                </td>
              </tr>
            )
          })}
      </DataTable>
      <Link to="/app/finance" className="text-xs font-medium text-[color:var(--primary)] hover:underline">
        Pagar no Financeiro
      </Link>
    </div>
  )
}

// ---------------------------------------------------------------- Avaliação

const CRITERIA = [
  ["quality", "Qualidade dos produtos"],
  ["punctuality", "Pontualidade na entrega"],
  ["price", "Preço e condições"],
  ["service", "Atendimento e solução de problemas"],
] as const

type Criterion = (typeof CRITERIA)[number][0]

function Stars({ value, onChange, label }: { value: number; onChange?: (v: number) => void; label: string }) {
  return (
    <div className="flex items-center gap-0.5" role={onChange ? "radiogroup" : "img"} aria-label={`${label}: ${value} de 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!onChange}
          aria-label={`${n} de 5`}
          aria-checked={onChange ? value === n : undefined}
          role={onChange ? "radio" : undefined}
          onClick={() => onChange?.(n)}
          className={cn("disabled:cursor-default", onChange && "transition hover:scale-110")}
        >
          <Star className={cn("size-4", n <= value ? "fill-amber-400 text-amber-400" : "text-slate-300 dark:text-slate-600")} />
        </button>
      ))}
    </div>
  )
}

export function AvaliacaoTab({ supplierId, evaluations, orders }: { supplierId: string; evaluations: SupplierEvaluation[]; orders: PurchaseOrder[] }) {
  const create = useCreateSupplierEvaluation()
  const remove = useDeleteSupplierEvaluation()
  const { confirm, confirmDialog } = useConfirmDialog()
  const [kind, setKind] = useState<"evaluation" | "occurrence">("evaluation")
  const [scores, setScores] = useState<Record<Criterion, number>>({ quality: 0, punctuality: 0, price: 0, service: 0 })
  const [orderId, setOrderId] = useState("")
  const [notes, setNotes] = useState("")
  const [error, setError] = useState<string | null>(null)
  const summary = summarizeEvaluations(evaluations)

  async function submit() {
    setError(null)
    if (kind === "evaluation" && CRITERIA.some(([key]) => !scores[key])) return setError("Dê uma nota de 1 a 5 em cada critério.")
    if (kind === "occurrence" && !notes.trim()) return setError("Descreva a ocorrência.")
    try {
      await create.mutateAsync({
        supplier_id: supplierId,
        purchase_order_id: orderId || null,
        kind,
        quality: kind === "evaluation" ? scores.quality : null,
        punctuality: kind === "evaluation" ? scores.punctuality : null,
        price: kind === "evaluation" ? scores.price : null,
        service: kind === "evaluation" ? scores.service : null,
        notes: notes.trim() || null,
      })
      setScores({ quality: 0, punctuality: 0, price: 0, service: 0 })
      setNotes("")
      setOrderId("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível registrar.")
    }
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-3">
        <section className="rounded-xl border bg-white p-4 shadow-sm dark:bg-[color:var(--bg-surface)]">
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="text-xs text-muted-foreground">Nota geral</p>
              <p className="text-3xl font-semibold tabular-nums">{fmt1(summary.overall)}</p>
            </div>
            <p className="text-right text-xs text-muted-foreground">
              <b className="text-foreground">{ratingLabel(summary.overall)}</b>
              <br />
              {summary.count} avaliação(ões) · {summary.occurrences} ocorrência(s)
            </p>
          </div>
          <ul className="mt-3 space-y-1.5 text-xs">
            {CRITERIA.map(([key, label]) => {
              const value = summary[key]
              return (
                <li key={key} className="grid grid-cols-[1fr_6rem_2rem] items-center gap-2">
                  <span className="truncate">{label}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <span className="block h-full rounded-full bg-amber-400" style={{ width: `${((value ?? 0) / 5) * 100}%` }} />
                  </span>
                  <span className="text-right tabular-nums">{fmt1(value)}</span>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm dark:bg-[color:var(--bg-surface)]">
          <div className="flex gap-1 rounded-lg border p-1">
            {(["evaluation", "occurrence"] as const).map((value) => (
              <Button key={value} type="button" size="sm" variant={kind === value ? "default" : "ghost"} className="h-7 flex-1 text-xs" onClick={() => setKind(value)}>
                {value === "evaluation" ? "Avaliar entrega" : "Registrar ocorrência"}
              </Button>
            ))}
          </div>
          {kind === "evaluation" ? (
            <div className="space-y-1.5">
              {CRITERIA.map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-2 text-sm">
                  <span>{label}</span>
                  <Stars label={label} value={scores[key]} onChange={(v) => setScores((s) => ({ ...s, [key]: v }))} />
                </div>
              ))}
            </div>
          ) : null}
          {orders.length ? (
            <Select
              aria-label="Pedido relacionado"
              value={orderId}
              onValueChange={setOrderId}
              options={[
                { value: "", label: "Sem pedido relacionado" },
                ...[...orders]
                  .sort((a, b) => b.created_at.localeCompare(a.created_at))
                  .map((o) => ({ value: o.id, label: `Pedido ${o.number} · ${dateOf(o.created_at)} · ${formatBRL(o.total_amount)}` })),
              ]}
            />
          ) : null}
          <textarea
            className={textareaClass}
            placeholder={kind === "evaluation" ? "Comentário (opcional)" : "O que aconteceu? Ex.: carne fora da temperatura, nota com valor errado..."}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <FormError message={error} />
          <Button type="button" className="w-full" disabled={create.isPending} onClick={() => void submit()}>
            {kind === "evaluation" ? "Registrar avaliação" : "Registrar ocorrência"}
          </Button>
        </section>
      </div>

      <section className="rounded-xl border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
        <h3 className="border-b px-4 py-2 text-sm font-semibold">Histórico de avaliações e ocorrências</h3>
        {evaluations.length === 0 ? (
          <p className="p-4 text-xs text-muted-foreground">Ainda nada registrado. Avalie depois de cada entrega para formar a nota.</p>
        ) : (
          <ul className="divide-y">
            {evaluations.map((e) => {
              const order = orders.find((o) => o.id === e.purchase_order_id)
              return (
                <li key={e.id} className="flex items-start gap-3 px-4 py-2.5 text-xs">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={e.kind === "occurrence" ? "destructive" : "outline"}>{e.kind === "occurrence" ? "Ocorrência" : "Avaliação"}</Badge>
                      {e.kind === "evaluation" ? (
                        <Stars label="Média" value={Math.round(((e.quality ?? 0) + (e.punctuality ?? 0) + (e.price ?? 0) + (e.service ?? 0)) / 4)} />
                      ) : null}
                      <span className="text-muted-foreground">
                        {dateOf(e.created_at)} · {e.created_by_name ?? "—"}
                        {order ? ` · pedido ${order.number}` : ""}
                      </span>
                    </div>
                    {e.notes ? <p className="whitespace-pre-line">{e.notes}</p> : null}
                  </div>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Excluir registro"
                    title="Excluir"
                    onClick={async () => {
                      if (await confirm({ title: "Excluir este registro?", confirmLabel: "Excluir", destructive: true })) remove.mutate(e.id)
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {confirmDialog}
    </div>
  )
}

// ---------------------------------------------------------------- Histórico

function show(key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return "vazio"
  if (typeof value === "boolean") return value ? "sim" : "não"
  if (key === "status" && typeof value === "string") return STATUS_LABEL[value as keyof typeof STATUS_LABEL] ?? value
  if (Array.isArray(value)) return value.length ? value.join(", ") : "vazio"
  return String(value)
}

export function HistoricoTab({ entries }: { entries: SupplierHistoryEntry[] }) {
  if (entries.length === 0) {
    return <StateBlock title="Sem histórico ainda" description="Cada cadastro, alteração, bloqueio e aprovação fica registrado aqui, com quem fez e quando." />
  }
  return (
    <ul className="divide-y rounded-xl border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
      {entries.map((entry) => {
        const changes = Object.entries(entry.changes).filter(
          (pair): pair is [string, { old: unknown; new: unknown }] => pair[0] !== "fields" && !Array.isArray(pair[1]),
        )
        return (
          <li key={entry.id} className="space-y-1 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <b className="text-sm">{entry.action}</b>
              <span className="text-muted-foreground">
                {new Date(entry.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {entry.user_name ?? "Sistema"}
              </span>
            </div>
            {entry.reason ? <p>Motivo: {entry.reason}</p> : null}
            {entry.changes.fields ? (
              <p className="text-muted-foreground">
                Campos: {entry.changes.fields.map((f) => FINANCE_FIELD_LABEL[f] ?? f).join(", ")} (valores não ficam no histórico)
              </p>
            ) : entry.action !== "Cadastrado" && entry.action !== "Excluído" ? (
              <ul className="space-y-0.5 text-muted-foreground">
                {changes.map(([key, change]) => (
                  <li key={key}>
                    <span className="text-foreground">{FIELD_LABEL[key] ?? key}:</span> {show(key, change.old)} → {show(key, change.new)}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
