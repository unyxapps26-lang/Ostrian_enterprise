import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Printer,
  RefreshCw,
  ReceiptText,
  ShoppingBag,
} from "lucide-react"

import { useAuth } from "@/app/providers/auth-context"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useFiscalBranchStatus, useSaleFiscalGaps } from "@/hooks/useFiscal"
import {
  useBranches,
  useCancelFiscalDocument,
  useCreateFiscalDocument,
  useFiscalDocuments,
  useSaleItems,
  useSalePayments,
  useSales,
} from "@/hooks/useUnyxData"
import { formatCurrency, formatDateTimeBR, todayISO } from "@/lib/format"
import type { FiscalDocument, FiscalDocumentStatus, FiscalDocumentType, Sale } from "@/types/domain"
import { printCurrentPage } from "@/lib/desktop"
import type { SaleProductGap } from "@/services/fiscalApi"
import { useAppStore } from "@/store/useAppStore"

import { DataTable, MetricGrid, Notice, SectionCard } from "../erp/ui"
import { fiscalPreflight, isRealInvoice, nfceState, nfceStateLabel, type NfceState } from "./fiscalDocsModel"

const documentTypeLabel: Record<FiscalDocumentType, string> = {
  internal_coupon: "Cupom interno",
  nfce_draft: "Rascunho NFC-e",
  nfce: "NFC-e",
  nfse: "NFS-e",
}

const documentStatusLabel: Record<FiscalDocumentStatus, string> = {
  draft: "Rascunho",
  ready_to_print: "Pronto para impressao",
  cancelled: "Cancelado",
}

const paymentMethodLabel: Record<string, string> = {
  cash: "Dinheiro",
  pix: "PIX",
  debit_card: "Cartão de débito",
  credit_card: "Cartão de crédito",
  voucher: "Vale / voucher",
  other: "Outro",
}

function documentNumber(document: FiscalDocument) {
  return `${document.series}-${String(document.number).padStart(6, "0")}`
}

function getSnapshotValue(snapshot: Record<string, unknown>, key: string) {
  const value = snapshot[key]
  if (typeof value === "string" || typeof value === "number") return String(value)
  return ""
}

function getSnapshotNumber(snapshot: Record<string, unknown>, key: string) {
  const value = snapshot[key]
  if (typeof value === "number") return value
  if (typeof value === "string") return Number(value) || 0
  return 0
}

function statusVariant(status: FiscalDocumentStatus) {
  if (status === "cancelled") return "destructive"
  if (status === "draft") return "secondary"
  return "default"
}

export type FiscalCouponPrintItem = {
  id: string
  product_name: string
  quantity: number
  unit_price: number
  total_amount: number
}

export type FiscalCouponPrintPayment = {
  id: string
  method: string
  amount: number
  /** Troco devolvido nesta forma (só dinheiro). */
  change_amount?: number
}

export function PrintableCoupon({
  document,
  items,
  payments,
}: {
  document: FiscalDocument
  items: FiscalCouponPrintItem[]
  payments: FiscalCouponPrintPayment[]
}) {
  const issuerName =
    getSnapshotValue(document.issuer_snapshot, "trade_name") ||
    getSnapshotValue(document.issuer_snapshot, "name") ||
    "Empresa"
  const issuerDocument = getSnapshotValue(document.issuer_snapshot, "document")
  const customerName =
    getSnapshotValue(document.customer_snapshot, "name") ||
    document.sales?.customer_name ||
    "Consumidor final"
  const subtotal = getSnapshotNumber(document.totals_snapshot, "subtotal")
  const discount = getSnapshotNumber(document.totals_snapshot, "discount_amount")
  const total =
    getSnapshotNumber(document.totals_snapshot, "total_amount") ||
    document.sales?.total_amount ||
    0
  const paid = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
  const change = payments.reduce((max, payment) => Math.max(max, Number(payment.change_amount || 0)), 0)

  return (
    <div className="fiscal-print-root">
      <div className="fiscal-coupon">
        <div className="fiscal-coupon-center fiscal-coupon-strong">
          {issuerName}
        </div>
        {issuerDocument ? (
          <div className="fiscal-coupon-center">CNPJ/CPF: {issuerDocument}</div>
        ) : null}
        <div className="fiscal-coupon-separator" />
        <div className="fiscal-coupon-center fiscal-coupon-strong">
          CUPOM NÃO FISCAL
        </div>
        <div className="fiscal-coupon-center">
          Documento local sem autorização SEFAZ
        </div>
        <div className="fiscal-coupon-separator" />

        <div className="fiscal-coupon-row">
          <span>{documentTypeLabel[document.doc_type]} {documentNumber(document)}</span>
          <span>{formatDateTimeBR(document.issued_at)}</span>
        </div>
        <div>Cliente: {customerName}</div>
        <div className="fiscal-coupon-separator" />

        {items.map((item) => (
          <div key={item.id} className="fiscal-coupon-item">
            <div className="fiscal-coupon-row">
              <span>
                {item.quantity}x {item.product_name}
              </span>
              <span>{formatCurrency(item.total_amount)}</span>
            </div>
            {item.quantity !== 1 ? (
              <div className="fiscal-coupon-sub">
                {item.quantity} x {formatCurrency(item.unit_price)}
              </div>
            ) : null}
          </div>
        ))}
        {items.length === 0 ? <div>Sem itens.</div> : null}
        <div className="fiscal-coupon-separator" />

        {discount > 0 ? (
          <>
            <div className="fiscal-coupon-row">
              <span>Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="fiscal-coupon-row">
              <span>Desconto</span>
              <span>- {formatCurrency(discount)}</span>
            </div>
          </>
        ) : null}
        <div className="fiscal-coupon-row fiscal-coupon-total">
          <span>TOTAL</span>
          <span>{formatCurrency(total)}</span>
        </div>
        <div className="fiscal-coupon-separator" />

        <div>PAGAMENTO</div>
        {payments.map((payment) => (
          <div key={payment.id} className="fiscal-coupon-row">
            <span>{paymentMethodLabel[payment.method] ?? payment.method}</span>
            <span>{formatCurrency(payment.amount)}</span>
          </div>
        ))}
        {payments.length === 0 ? <div>Sem pagamentos.</div> : null}
        {payments.length > 1 || change > 0 ? (
          <div className="fiscal-coupon-row">
            <span>Total pago</span>
            <span>{formatCurrency(paid)}</span>
          </div>
        ) : null}
        {change > 0 ? (
          <div className="fiscal-coupon-row fiscal-coupon-total">
            <span>TROCO</span>
            <span>{formatCurrency(change)}</span>
          </div>
        ) : null}
        <div className="fiscal-coupon-separator" />

        <div className="fiscal-coupon-center fiscal-coupon-small">
          Documento auxiliar interno. Não substitui NFC-e, NF-e ou outro documento fiscal autorizado.
        </div>
        <div className="fiscal-coupon-center fiscal-coupon-small">Chave local: {document.fiscal_key}</div>
        <div className="fiscal-coupon-center fiscal-coupon-thanks">Obrigado e volte sempre!</div>
      </div>
    </div>
  )
}

function FiscalDocumentDialog({
  document,
  onClose,
}: {
  document: FiscalDocument | null
  onClose: () => void
}) {
  const items = useSaleItems(document?.sale_id)
  const payments = useSalePayments(document?.sale_id)

  if (!document) return null

  const customerName =
    getSnapshotValue(document.customer_snapshot, "name") ||
    document.sales?.customer_name ||
    "Consumidor final"
  const loadedItems = items.data ?? []
  const loadedPayments = payments.data ?? []
  const canPrint = !items.isLoading && !payments.isLoading

  function printCoupon() {
    window.setTimeout(() => printCurrentPage(true), 0)
  }

  return (
    <Dialog open={Boolean(document)} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ReceiptText className="size-5" />
            {documentTypeLabel[document.doc_type]} {documentNumber(document)}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <div className="font-semibold">
              {getSnapshotValue(document.issuer_snapshot, "trade_name") ||
                getSnapshotValue(document.issuer_snapshot, "name") ||
                "Empresa"}
            </div>
            <div className="text-xs text-muted-foreground">
              {document.access_key ? `Chave de acesso: ${document.access_key}` : `Chave local: ${document.fiscal_key}`}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {documentStateBadge(document)}
              {isRealInvoice(document) ? (
                <Badge variant="outline">{document.environment === "producao" ? "Produção" : "Homologação"}</Badge>
              ) : (
                <Badge variant="outline">Sem valor fiscal</Badge>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">Emissão</div>
              <div className="text-sm font-medium">{formatDateTimeBR(document.issued_at)}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">Cliente</div>
              <div className="text-sm font-medium">{customerName}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">Total</div>
              <div className="text-sm font-medium">
                {formatCurrency(document.sales?.total_amount ?? 0)}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-2 text-sm font-medium">Itens</div>
            {items.isLoading ? (
              <StateBlock type="loading" title="Carregando itens" className="min-h-24" />
            ) : (
              <div className="space-y-1 rounded-lg border p-3">
                {(items.data ?? []).map((item) => (
                  <div key={item.id} className="flex justify-between gap-4 text-sm">
                    <span>{item.quantity}x {item.product_name}</span>
                    <span className="font-medium">{formatCurrency(item.total_amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 text-sm font-medium">Pagamentos</div>
            {payments.isLoading ? (
              <StateBlock type="loading" title="Carregando pagamentos" className="min-h-24" />
            ) : (
              <div className="space-y-1 rounded-lg border p-3">
                {(payments.data ?? []).map((payment) => (
                  <div key={payment.id} className="flex justify-between gap-4 text-sm">
                    <span>{paymentMethodLabel[payment.method] ?? payment.method}</span>
                    <span className="font-medium">{formatCurrency(payment.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Fechar
          </Button>
          <Button type="button" disabled={!canPrint} onClick={printCoupon}>
            <Printer className="size-4" />
            Imprimir
          </Button>
        </DialogFooter>
      </DialogContent>
      {canPrint ? (
        <PrintableCoupon
          document={document}
          items={loadedItems}
          payments={loadedPayments}
        />
      ) : null}
    </Dialog>
  )
}

/** Filial cuja situação fiscal aparece no topo: a escolhida, a do usuário ou a única da empresa. */
function useFiscalBranch() {
  const { profile } = useAuth()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const branches = useBranches()
  const list = (branches.data ?? []).filter((branch) => branch.active)
  const branchId = selectedBranchId ?? profile?.branch_id ?? (list.length === 1 ? list[0].id : null)
  return { branchId, branchName: list.find((branch) => branch.id === branchId)?.name ?? null }
}

function BranchFiscalBanner({ branchId, branchName }: { branchId: string | null; branchName: string | null }) {
  const status = useFiscalBranchStatus(branchId)
  if (!branchId) {
    return <Notice>Escolha a filial no topo da tela para ver se ela já pode emitir NFC-e.</Notice>
  }
  if (status.isLoading) return null
  const where = branchName ? ` ${branchName}` : ""
  if (!status.data) {
    return (
      <Notice tone="danger">
        A emissão fiscal não está instalada no banco. Rode supabase/fiscal_emission_setup.sql no Supabase.
      </Notice>
    )
  }
  if (status.data.configured) {
    return (
      <Notice tone="success">
        <span className="flex flex-wrap items-center gap-2">
          <CheckCircle2 className="size-4" />
          Filial{where} configurada para emitir em{" "}
          {status.data.environment === "producao" ? "produção" : "homologação (teste, sem valor fiscal)"}. O envio
          pelo provedor ainda não foi ligado no Ostrian.
        </span>
      </Notice>
    )
  }
  return (
    <Notice>
      <span className="flex flex-wrap items-center gap-2">
        <AlertTriangle className="size-4" />
        Para emitir NFC-e na filial{where} falta: {status.data.missing.join(", ")}.
        <Link className="font-medium underline" to="/app/settings?aba=fiscal">
          Configurar
        </Link>
      </span>
    </Notice>
  )
}

/** Conferência antes de emitir: mostra o que impede e quais produtos corrigir. */
function EmitNfceDialog({
  sale,
  gaps,
  hasInvoice,
  onClose,
}: {
  sale: Sale | null
  gaps: SaleProductGap[]
  hasInvoice: boolean
  onClose: () => void
}) {
  const status = useFiscalBranchStatus(sale?.branch_id ?? null)
  if (!sale) return null
  const check = fiscalPreflight({
    branchMissing: status.data?.missing ?? [],
    branchInstalled: status.isLoading || Boolean(status.data),
    products: gaps,
    hasInvoice,
    connectorReady: false,
  })
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="size-5" />
            Emitir NFC-e · {formatCurrency(sale.total_amount)}
          </DialogTitle>
          <DialogDescription>
            {formatDateTimeBR(sale.sold_at)} · {sale.customer_name ?? "Consumidor final"}
          </DialogDescription>
        </DialogHeader>
        {status.isLoading ? (
          <StateBlock type="loading" title="Conferindo a venda" className="min-h-24" />
        ) : (
          <div className="space-y-3 text-sm">
            <ul className="space-y-1.5">
              {check.blockers.map((blocker) => (
                <li key={blocker} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-300" />
                  {blocker}
                </li>
              ))}
            </ul>
            {check.products.length > 0 ? (
              <div className="rounded-lg border p-3">
                <div className="mb-1 font-medium">Produtos para corrigir no cadastro</div>
                <ul className="space-y-1">
                  {check.products.map((product) => (
                    <li key={product.name} className="flex justify-between gap-3">
                      <span>{product.name}</span>
                      <span className="text-muted-foreground">falta {product.missing.join(", ")}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
        <DialogFooter>
          {check.products.length > 0 ? (
            <Button asChild variant="outline">
              <Link to="/app/pos/products">Abrir produtos</Link>
            </Button>
          ) : null}
          <Button type="button" onClick={onClose}>
            Entendi
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function documentStateBadge(document: FiscalDocument) {
  if (!isRealInvoice(document)) {
    return <Badge variant={statusVariant(document.status)}>{documentStatusLabel[document.status]}</Badge>
  }
  const state = nfceState(document)
  const variant = state === "authorized" ? "default" : state === "pending" ? "secondary" : "destructive"
  return <Badge variant={variant}>{nfceStateLabel[state]}</Badge>
}

export function FiscalDocumentsPage() {
  const [date, setDate] = useState(todayISO())
  const [selectedDocument, setSelectedDocument] = useState<FiscalDocument | null>(null)
  const [emitSale, setEmitSale] = useState<Sale | null>(null)
  const { branchId, branchName } = useFiscalBranch()
  const fiscalDocuments = useFiscalDocuments(undefined, date)
  const sales = useSales(undefined, date)
  const createDocument = useCreateFiscalDocument()
  const cancelDocument = useCancelFiscalDocument()

  const documents = useMemo(() => fiscalDocuments.data ?? [], [fiscalDocuments.data])
  const completedSales = useMemo(
    () => (sales.data ?? []).filter((sale) => sale.status === "completed"),
    [sales.data]
  )
  const documentsBySale = useMemo(() => {
    const grouped = new Map<string, FiscalDocument[]>()
    documents.forEach((document) => {
      grouped.set(document.sale_id, [...(grouped.get(document.sale_id) ?? []), document])
    })
    return grouped
  }, [documents])

  function invoiceOf(saleId: string) {
    return (documentsBySale.get(saleId) ?? []).find(
      (document) => isRealInvoice(document) && nfceState(document) !== "cancelled"
    )
  }
  function couponOf(saleId: string) {
    return (documentsBySale.get(saleId) ?? []).find(
      (document) => document.doc_type === "internal_coupon" && document.status !== "cancelled"
    )
  }

  const salesWithoutInvoice = completedSales.filter((sale) => !invoiceOf(sale.id))
  const gaps = useSaleFiscalGaps(salesWithoutInvoice.map((sale) => sale.id))
  const gapsBySale = gaps.data ?? {}

  const invoices = documents.filter(isRealInvoice)
  const countState = (state: NfceState) => invoices.filter((document) => nfceState(document) === state).length
  const pendingCount = countState("pending") + countState("rejected")

  function handleCreateCoupon(sale: Sale) {
    void createDocument.mutateAsync({
      sale_id: sale.id,
      doc_type: "internal_coupon",
      series: "1",
      notes: "Cupom interno, sem valor fiscal.",
    })
  }

  function handleCancelDocument(document: FiscalDocument) {
    const reason = window.prompt("Informe o motivo do cancelamento do documento local:")
    if (reason === null) return
    void cancelDocument.mutateAsync({ documentId: document.id, reason: reason.trim() || null })
  }

  const isLoading = fiscalDocuments.isLoading || sales.isLoading
  const hasError = fiscalDocuments.error || sales.error

  return (
    <>
      <PageHeader
        large
        title="Cupons / NFC-e"
        description="Notas fiscais das vendas, situação de cada uma e cupons internos."
        action={
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => {
              void fiscalDocuments.refetch()
              void sales.refetch()
              void gaps.refetch()
            }}
            aria-label="Atualizar documentos fiscais"
          >
            <RefreshCw className="size-4" />
          </Button>
        }
      />

      <div className="space-y-4 p-6">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-[color:var(--bg-surface)] p-3 shadow-sm">
          <span className="text-sm font-medium">Dia</span>
          <Input className="w-40" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>

        <BranchFiscalBanner branchId={branchId} branchName={branchName} />

        {isLoading ? (
          <StateBlock type="loading" title="Carregando documentos fiscais" />
        ) : hasError ? (
          <StateBlock
            type="error"
            title="Erro ao carregar módulo fiscal"
            description="Rode supabase/fiscal_documents_setup.sql no SQL Editor do Supabase e recarregue o app."
          />
        ) : (
          <>
            <MetricGrid
              metrics={[
                { title: "NFC-e autorizadas", value: countState("authorized"), detail: "Notas válidas do dia", icon: <CheckCircle2 />, tone: "" },
                { title: "Processando / rejeitadas", value: pendingCount, detail: "Notas que precisam de atenção", icon: <AlertTriangle />, tone: pendingCount > 0 ? "warning" : "" },
                { title: "Canceladas", value: countState("cancelled"), detail: "NFC-e canceladas no dia", icon: <Ban />, tone: "" },
                { title: "Vendas sem NFC-e", value: salesWithoutInvoice.length, detail: "Vendas concluídas ainda sem nota", icon: <ShoppingBag />, tone: "" },
              ]}
            />

            <SectionCard title="Vendas do dia">
              {completedSales.length === 0 ? (
                <StateBlock
                  title="Nenhuma venda concluída"
                  description="As vendas concluídas no PDV e as contas fechadas aparecem aqui."
                />
              ) : (
                <DataTable head={["Data / hora", "Cliente", "Total", "Nota fiscal", { label: "", className: "text-right" }]}>
                  {completedSales.map((sale) => {
                    const invoice = invoiceOf(sale.id)
                    const coupon = couponOf(sale.id)
                    const saleGaps = gapsBySale[sale.id] ?? []
                    return (
                      <tr key={sale.id} className="border-b last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800">
                        <td className="px-3 py-2">{formatDateTimeBR(sale.sold_at)}</td>
                        <td className="px-3 py-2">{sale.customer_name ?? "Consumidor final"}</td>
                        <td className="px-3 py-2 font-medium">{formatCurrency(sale.total_amount)}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {invoice ? (
                              documentStateBadge(invoice)
                            ) : (
                              <span className="text-muted-foreground">Sem NFC-e</span>
                            )}
                            {coupon ? <Badge variant="outline">Cupom interno</Badge> : null}
                            {!invoice && saleGaps.length > 0 ? (
                              <span
                                className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300"
                                title={saleGaps.map((gap) => `${gap.name}: falta ${gap.missing.join(", ")}`).join("\n")}
                              >
                                <AlertTriangle className="size-3.5" />
                                {saleGaps.length === 1 ? "1 produto sem dados fiscais" : `${saleGaps.length} produtos sem dados fiscais`}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-2">
                            {invoice ? null : (
                              <Button type="button" size="sm" onClick={() => setEmitSale(sale)}>
                                <FileText className="size-4" />
                                Emitir NFC-e
                              </Button>
                            )}
                            {coupon ? null : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={createDocument.isPending}
                                onClick={() => handleCreateCoupon(sale)}
                              >
                                <FilePlus2 className="size-4" />
                                Cupom
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </DataTable>
              )}
            </SectionCard>

            <SectionCard title="Documentos do dia">
              {documents.length === 0 ? (
                <StateBlock
                  title="Nenhum documento no dia"
                  description="As NFC-e emitidas e os cupons internos aparecem aqui."
                />
              ) : (
                <DataTable head={["Número", "Tipo", "Cliente", "Total", "Situação", "Emissão", { label: "", className: "text-right" }]}>
                  {documents.map((document) => {
                    const state = isRealInvoice(document) ? nfceState(document) : null
                    return (
                      <tr key={document.id} className="border-b last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800">
                        <td className="px-3 py-2 font-medium">{documentNumber(document)}</td>
                        <td className="px-3 py-2">{documentTypeLabel[document.doc_type]}</td>
                        <td className="px-3 py-2">
                          {getSnapshotValue(document.customer_snapshot, "name") ||
                            document.sales?.customer_name ||
                            "Consumidor final"}
                        </td>
                        <td className="px-3 py-2">{formatCurrency(document.sales?.total_amount ?? 0)}</td>
                        <td className="px-3 py-2">
                          {documentStateBadge(document)}
                          {state === "rejected" && document.sefaz_rejection_reason ? (
                            <div className="mt-1 max-w-xs text-xs text-red-700 dark:text-red-300">{document.sefaz_rejection_reason}</div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">{formatDateTimeBR(document.issued_at)}</td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-2">
                            {document.danfe_url ? (
                              <Button asChild size="sm" variant="outline">
                                <a href={document.danfe_url} target="_blank" rel="noreferrer">
                                  <Printer className="size-4" />
                                  DANFE
                                </a>
                              </Button>
                            ) : null}
                            {document.xml_url ? (
                              <Button asChild size="sm" variant="outline">
                                <a href={document.xml_url} target="_blank" rel="noreferrer">
                                  <Download className="size-4" />
                                  XML
                                </a>
                              </Button>
                            ) : null}
                            <Button type="button" size="sm" variant="outline" onClick={() => setSelectedDocument(document)}>
                              <Eye className="size-4" />
                              Ver
                            </Button>
                            {!isRealInvoice(document) && document.status !== "cancelled" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={cancelDocument.isPending}
                                onClick={() => handleCancelDocument(document)}
                              >
                                <Ban className="size-4" />
                                Cancelar
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </DataTable>
              )}
            </SectionCard>
          </>
        )}
      </div>

      <FiscalDocumentDialog document={selectedDocument} onClose={() => setSelectedDocument(null)} />
      <EmitNfceDialog
        key={emitSale?.id ?? "none"}
        sale={emitSale}
        gaps={emitSale ? gapsBySale[emitSale.id] ?? [] : []}
        hasInvoice={Boolean(emitSale && invoiceOf(emitSale.id))}
        onClose={() => setEmitSale(null)}
      />
    </>
  )
}
