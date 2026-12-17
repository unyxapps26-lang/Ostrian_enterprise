// Ficha do fornecedor (Cadastros > Fornecedores > um fornecedor). Cadastro, comercial, financeiro e fiscal
// são digitados; produtos, compras, contas, avaliação e histórico vêm dos outros módulos.

import { useMemo, useState } from "react"
import {
  ArrowLeft,
  Ban,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  History,
  Landmark,
  Package,
  Pencil,
  Receipt,
  ShoppingBag,
  Star,
  Truck,
  Wallet,
} from "lucide-react"
import { Link, useNavigate, useParams } from "react-router-dom"

import { useAuth } from "@/app/providers/auth-context"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { usePayables, usePurchaseOrders, useSupplierQuotes, useSuppliers } from "@/hooks/useErp"
import {
  useSaveSupplierRecord,
  useSetSupplierStatus,
  useSupplier,
  useSupplierEvaluations,
  useSupplierFinance,
  useSupplierHistory,
} from "@/hooks/useSuppliers"
import { formatDateBR, todayISO } from "@/lib/format"
import { canAccessUser } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import type { SupplierRecord, SupplierStatus } from "@/services/suppliersApi"

import { formatBRL } from "../erp/helpers"
import { FormError, MetricGrid, textareaClass, ViewTabs } from "../erp/ui"
import { CadastroTab, ComercialTab, FinanceiroFields, FiscalTab } from "./SupplierFormTabs"
import { AvaliacaoTab, ComprasTab, HistoricoTab, PayablesBlock, ProdutosTab } from "./SupplierInsightsTabs"
import {
  emptySupplierForm,
  FIELD_TAB,
  financeIsEmpty,
  financeToForm,
  formToInput,
  purchaseIndicators,
  ratingLabel,
  recordToForm,
  STATUS_LABEL,
  STATUS_TONE,
  summarizeEvaluations,
  suppliedProducts,
  supplierWarnings,
  type FinanceForm,
  type SupplierForm,
} from "./supplierModel"

type Tab = "cadastro" | "comercial" | "financeiro" | "fiscal" | "produtos" | "compras" | "avaliacao" | "historico"

export function SupplierDetailPage() {
  const { id: param } = useParams()
  const isNew = param === "novo"
  const id = isNew ? null : (param ?? null)
  const { profile } = useAuth()
  const canFinance = Boolean(profile && canAccessUser(profile, "pos_sales"))

  const record = useSupplier(id)
  if (!isNew && record.isLoading) {
    return <StateBlock type="loading" title="Carregando fornecedor" />
  }
  if (!isNew && (record.isError || !record.data)) {
    return (
      <div className="p-6">
        <StateBlock
          type={record.isError ? "error" : "empty"}
          title={record.isError ? "Erro ao carregar o fornecedor" : "Fornecedor não encontrado"}
          description={record.isError ? record.error.message : "Ele pode ter sido excluído."}
        />
        <div className="mt-3 text-center">
          <Link to="/app/suppliers" className="text-sm font-medium text-[color:var(--primary)] hover:underline">
            Voltar para Fornecedores
          </Link>
        </div>
      </div>
    )
  }
  // A key remonta a ficha ao trocar de fornecedor (o formulário nasce do registro carregado).
  return <SupplierSheet key={id ?? "novo"} record={record.data ?? null} canFinance={canFinance} />
}

function SupplierSheet({ record, canFinance }: { record: SupplierRecord | null; canFinance: boolean }) {
  const navigate = useNavigate()
  const id = record?.id ?? null
  const isNew = !record

  const suppliers = useSuppliers()
  const orders = usePurchaseOrders()
  const quotes = useSupplierQuotes()
  const payables = usePayables()
  const finance = useSupplierFinance(id, canFinance)
  const evaluations = useSupplierEvaluations(id)
  const history = useSupplierHistory(id)
  const save = useSaveSupplierRecord()
  const setStatus = useSetSupplierStatus()

  const [tab, setTab] = useState<Tab>("cadastro")
  const [editing, setEditing] = useState(isNew)
  const [form, setForm] = useState<SupplierForm>(() => (record ? recordToForm(record) : emptySupplierForm()))
  const [financeForm, setFinanceForm] = useState<FinanceForm | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState<string | null>(null)
  const [statusDialog, setStatusDialog] = useState<"inactive" | "blocked" | null>(null)
  const [reason, setReason] = useState("")

  // O formulário financeiro só existe ao editar; fora disso mostra o que veio do banco.
  const financeView = financeForm ?? financeToForm(finance.data ?? null)

  const myOrders = useMemo(() => (orders.data ?? []).filter((o) => o.supplier_id === id), [orders.data, id])
  const myPayables = useMemo(() => (payables.data ?? []).filter((p) => p.supplier_id === id), [payables.data, id])
  const indicators = useMemo(() => purchaseIndicators(myOrders), [myOrders])
  const products = useMemo(
    () => (id ? suppliedProducts(id, orders.data ?? [], quotes.data ?? [], todayISO()) : []),
    [id, orders.data, quotes.data]
  )
  const evalList = useMemo(() => evaluations.data ?? [], [evaluations.data])
  const rating = useMemo(() => summarizeEvaluations(evalList), [evalList])
  const openPayable = myPayables.filter((p) => p.status === "open").reduce((sum, p) => sum + Number(p.amount), 0)
  const warnings = record ? supplierWarnings(record, canFinance && finance.isSuccess ? Boolean(finance.data) : null) : []

  function setField<K extends keyof SupplierForm>(key: K, value: SupplierForm[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }
  function setFinanceField<K extends keyof FinanceForm>(key: K, value: FinanceForm[K]) {
    setFinanceForm((current) => ({ ...(current ?? financeToForm(finance.data ?? null)), [key]: value }))
  }

  function startEdit() {
    setForm(record ? recordToForm(record) : emptySupplierForm())
    setFinanceForm(financeToForm(finance.data ?? null))
    setErrors({})
    setMessage(null)
    setEditing(true)
  }

  function cancelEdit() {
    if (isNew) return navigate("/app/suppliers")
    setForm(record ? recordToForm(record) : emptySupplierForm())
    setFinanceForm(null)
    setErrors({})
    setMessage(null)
    setEditing(false)
  }

  async function submit() {
    setMessage(null)
    const financeInput = canFinance && financeForm && !(financeIsEmpty(financeForm) && !finance.data) ? financeForm : null
    const result = formToInput(form, financeInput, suppliers.data ?? [], id)
    setErrors(result.errors)
    const first = Object.keys(result.errors)[0]
    if (first || !result.data) {
      setTab(FIELD_TAB[first] ?? "cadastro")
      setMessage("Confira os campos marcados.")
      return
    }
    try {
      const savedId = await save.mutateAsync({ id, data: result.data, finance: result.finance })
      setFinanceForm(null)
      setEditing(false)
      if (isNew) navigate(`/app/suppliers/${savedId}`, { replace: true })
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Não foi possível salvar.")
    }
  }

  async function changeStatus(status: SupplierStatus, why: string | null) {
    if (!id) return
    try {
      await setStatus.mutateAsync({ id, status, reason: why })
      setStatusDialog(null)
      setReason("")
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Não foi possível mudar a situação.")
    }
  }

  const tabs: Array<{ key: Tab; label: string; icon: typeof Truck; badge?: number }> = [
    { key: "cadastro", label: "Cadastro", icon: Building2 },
    { key: "comercial", label: "Comercial", icon: ClipboardList },
    ...(canFinance ? [{ key: "financeiro" as const, label: "Financeiro", icon: Landmark }] : []),
    { key: "fiscal", label: "Fiscal", icon: Receipt },
    ...(isNew
      ? []
      : [
          { key: "produtos" as const, label: "Produtos", icon: Package, badge: products.length || undefined },
          { key: "compras" as const, label: "Compras", icon: ShoppingBag, badge: myOrders.length || undefined },
          { key: "avaliacao" as const, label: "Avaliação", icon: Star },
          { key: "historico" as const, label: "Histórico", icon: History },
        ]),
  ]

  const ctx = { form, set: setField, editing, errors }
  const status = record?.status ?? "active"
  const title = isNew ? "Novo fornecedor" : (record?.name ?? "")

  return (
    <>
      <PageHeader
        large
        title={title}
        description={
          isNew
            ? "Preencha o essencial agora (nome e documento); o resto pode ser completado depois."
            : [record?.code ? `Código ${record.code}` : null, record?.legal_name && record.legal_name !== record.name ? record.legal_name : null, record?.category]
                .filter(Boolean)
                .join(" · ") || "Fornecedor"
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon" type="button" aria-label="Voltar para Fornecedores" title="Voltar" onClick={() => navigate("/app/suppliers")}>
              <ArrowLeft className="size-4" />
            </Button>
            {editing ? (
              <>
                <Button type="button" variant="outline" onClick={cancelEdit}>
                  Cancelar
                </Button>
                <Button type="button" disabled={save.isPending} onClick={() => void submit()}>
                  {save.isPending ? "Salvando..." : isNew ? "Cadastrar" : "Salvar"}
                </Button>
              </>
            ) : (
              <>
                {status === "review" ? (
                  <Button type="button" variant="outline" disabled={setStatus.isPending} onClick={() => void changeStatus("active", null)}>
                    <CheckCircle2 className="size-4" />
                    Aprovar
                  </Button>
                ) : null}
                {status === "inactive" || status === "blocked" ? (
                  <Button type="button" variant="outline" disabled={setStatus.isPending} onClick={() => void changeStatus("active", null)}>
                    <CheckCircle2 className="size-4" />
                    Reativar
                  </Button>
                ) : (
                  <>
                    <Button type="button" variant="outline" onClick={() => setStatusDialog("inactive")}>
                      Inativar
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setStatusDialog("blocked")}>
                      <Ban className="size-4" />
                      Bloquear
                    </Button>
                  </>
                )}
                <Button type="button" onClick={startEdit}>
                  <Pencil className="size-4" />
                  Editar
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="space-y-4 p-6">
        {record ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={cn("rounded-full px-2 py-0.5 font-medium", STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>
            {record.status_reason && (status === "inactive" || status === "blocked") ? (
              <span className="text-muted-foreground">Motivo: {record.status_reason}</span>
            ) : null}
            {record.preferred ? <Chip>Preferencial</Chip> : null}
            {record.homologated ? <Chip>Homologado</Chip> : null}
            {record.strategic ? <Chip>Estratégico</Chip> : null}
            {record.exclusive ? <Chip>Exclusivo</Chip> : null}
            {record.temporary ? <Chip>Temporário</Chip> : null}
            <span className="ml-auto text-muted-foreground">
              Cadastrado em {formatDateBR(record.created_at.slice(0, 10))}
              {record.updated_at ? ` · alterado em ${formatDateBR(record.updated_at.slice(0, 10))}` : ""}
            </span>
          </div>
        ) : null}

        {record && !editing ? (
          <MetricGrid
            metrics={[
              { title: "Total comprado", value: formatBRL(indicators.total), detail: `${indicators.orders} pedido(s), sem os cancelados`, icon: <Wallet /> },
              {
                title: "Último pedido",
                value: indicators.lastOrder ? formatDateBR(indicators.lastOrder.slice(0, 10)) : "—",
                detail: indicators.orders ? `Ticket médio ${formatBRL(indicators.average)}` : "Ainda sem pedidos",
                icon: <CalendarClock />,
              },
              {
                title: "Nota",
                value: rating.overall === null ? "—" : rating.overall.toFixed(1).replace(".", ","),
                detail: `${ratingLabel(rating.overall)} · ${rating.occurrences} ocorrência(s)`,
                icon: <Star />,
                tone: rating.overall !== null && rating.overall < 2.5 ? "danger" : "",
              },
              {
                title: "A pagar em aberto",
                value: formatBRL(openPayable),
                detail: "Contas deste fornecedor no Financeiro",
                icon: <Receipt />,
                tone: openPayable > 0 ? "warning" : "",
              },
            ]}
          />
        ) : null}

        {!editing && warnings.length ? (
          <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : null}

        <FormError message={message} />

        <ViewTabs tabs={tabs} value={tab} onChange={setTab} />

        {tab === "cadastro" ? <CadastroTab ctx={ctx} onError={setMessage} /> : null}
        {tab === "comercial" ? <ComercialTab ctx={ctx} /> : null}
        {tab === "financeiro" && canFinance ? (
          finance.isLoading ? (
            <StateBlock type="loading" title="Carregando dados bancários" />
          ) : (
            <div className="space-y-3">
              <FinanceiroFields ctx={{ form: editing ? (financeForm ?? financeView) : financeView, set: setFinanceField, editing, errors }} />
              {record ? (
                <section className="rounded-xl border bg-white p-4 shadow-sm dark:bg-[color:var(--bg-surface)]">
                  <h3 className="mb-2 text-sm font-semibold">Contas a pagar</h3>
                  <PayablesBlock payables={myPayables} />
                </section>
              ) : null}
            </div>
          )
        ) : null}
        {tab === "fiscal" ? <FiscalTab ctx={ctx} /> : null}
        {tab === "produtos" ? <ProdutosTab products={products} /> : null}
        {tab === "compras" ? <ComprasTab orders={myOrders} indicators={indicators} /> : null}
        {tab === "avaliacao" && id ? <AvaliacaoTab supplierId={id} evaluations={evalList} orders={myOrders} /> : null}
        {tab === "historico" ? (
          history.isLoading ? <StateBlock type="loading" title="Carregando histórico" /> : <HistoricoTab entries={history.data ?? []} />
        ) : null}
      </div>

      <Dialog open={statusDialog !== null} onOpenChange={(open) => !open && setStatusDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{statusDialog === "blocked" ? "Bloquear fornecedor" : "Inativar fornecedor"}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {statusDialog === "blocked"
              ? "Bloqueado não recebe pedidos de compra até ser reativado. O motivo fica no histórico."
              : "Inativo sai das listas de compra, mas o histórico continua aqui."}
          </p>
          <textarea
            className={textareaClass}
            autoFocus
            placeholder="Motivo (obrigatório)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setStatusDialog(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant={statusDialog === "blocked" ? "destructive" : "default"}
              disabled={!reason.trim() || setStatus.isPending}
              onClick={() => statusDialog && void changeStatus(statusDialog, reason.trim())}
            >
              {statusDialog === "blocked" ? "Bloquear" : "Inativar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function Chip({ children }: { children: string }) {
  return <span className="rounded-full border px-2 py-0.5 text-muted-foreground">{children}</span>
}
