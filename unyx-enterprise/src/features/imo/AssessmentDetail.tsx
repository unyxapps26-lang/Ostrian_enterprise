import { useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { AlertTriangle, ArrowLeft, ChevronDown, ExternalLink, Gauge, ListChecks, Paperclip, Plus, ShieldAlert, Trash2, X } from "lucide-react"

import { useAuth } from "@/app/providers/auth-context"
import { useConfirmDialog } from "@/components/shared/ConfirmDialog"
import { StateBlock } from "@/components/shared/StateBlock"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { MetricGrid, SectionCard, ViewTabs, textareaClass } from "@/features/erp/ui"
import { Pill } from "@/features/reports/reportKit"
import { useCompleteAssessment, useDeleteAssessment, useImoAssessment, useImoItems, useImoSummary, useUpdateImoItem } from "@/hooks/useImo"
import { useOrganization } from "@/hooks/useUnyxData"
import { formatDateTimeBR } from "@/lib/format"
import { isPathInSegment } from "@/lib/segmentFeatures"
import { cn } from "@/lib/utils"
import { evidenceUrl, removeEvidence, uploadEvidence, type ImoApplicability, type ImoItem, type ImoItemStatus } from "@/services/imoApi"

import { ActionDialog, type ActionDraft } from "./ActionDialog"
import {
  applicabilityLabel,
  classificationLabel,
  classificationTone,
  filterItems,
  formatScore,
  groupByArea,
  priorityLabel,
  priorityTone,
  STATUS_OPTIONS,
  statusLabel,
  statusTone,
  suggestedActionPriority,
  type ItemFilter,
} from "./imoLabels"
import { useBranchName, useCanManageBranch } from "./imoScope"

const applicabilityOptions = (Object.keys(applicabilityLabel) as ImoApplicability[]).map((value) => ({
  value,
  label: applicabilityLabel[value],
}))
const statusOptions = [{ value: "", label: "Sem resposta" }, ...STATUS_OPTIONS.map((o) => ({ value: o.value, label: `${o.label} (${o.score})` }))]

function ItemRow({
  item,
  editable,
  onCreateAction,
}: {
  item: ImoItem
  editable: boolean
  onCreateAction: (item: ImoItem) => void
}) {
  const { profile } = useAuth()
  const update = useUpdateImoItem(item.assessment_id)
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState(item.notes ?? "")
  const [responsible, setResponsible] = useState(item.responsible ?? "")
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const r = item.requirement
  const na = item.applicability === "not_applicable"
  // Requisito que aponta para tela fora do segmento (ex.: escalas no Atacado/Varejo) não mostra o link.
  const segment = useOrganization().data?.segment ?? null
  const appRoute = r.app_route && isPathInSegment(segment, r.app_route) ? r.app_route : null

  function patch(values: Parameters<typeof update.mutate>[0]["patch"]) {
    update.mutate({ id: item.id, patch: values })
  }

  async function addEvidence(file: File | undefined) {
    if (!file || !profile) return
    setUploading(true)
    try {
      const path = await uploadEvidence(item, profile.organization_id, file)
      patch({ evidence_paths: [...item.evidence_paths, path] })
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Não foi possível enviar o arquivo.")
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  async function openEvidence(path: string) {
    try {
      window.open(await evidenceUrl(path), "_blank", "noopener,noreferrer")
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Não foi possível abrir o arquivo.")
    }
  }

  async function dropEvidence(path: string) {
    await removeEvidence(path).catch(() => undefined)
    patch({ evidence_paths: item.evidence_paths.filter((p) => p !== path) })
  }

  return (
    <li className={cn("py-2.5", na && "opacity-60")}>
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <button type="button" className="flex min-w-0 flex-1 items-start gap-2 text-left" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] text-muted-foreground">{r.code}</span>
              <span className="text-sm font-medium">{r.title}</span>
              {r.critical ? (
                <span title="Requisito crítico: gera alerta próprio">
                  <ShieldAlert className="size-3.5 text-red-600 dark:text-red-400" />
                </span>
              ) : null}
            </span>
            <span className="flex flex-wrap gap-1 pt-0.5">
              <Pill tone={priorityTone[r.priority]}>{priorityLabel[r.priority]}</Pill>
              {!editable && item.status ? <Pill tone={statusTone(item.status)}>{statusLabel[item.status]}</Pill> : null}
              {!editable && na ? <Pill tone="neutral">Não se aplica</Pill> : null}
              {item.evidence_paths.length ? <Pill tone="neutral">{item.evidence_paths.length} evidência(s)</Pill> : null}
            </span>
          </span>
        </button>
        {editable ? (
          <div className="grid shrink-0 gap-2 sm:grid-cols-[10rem_17rem]">
            <Select
              aria-label={`Aplicabilidade de ${r.code}`}
              value={item.applicability}
              onValueChange={(value) => patch({ applicability: value as ImoApplicability })}
              options={applicabilityOptions}
            />
            <Select
              aria-label={`Situação de ${r.code}`}
              value={item.status ?? ""}
              disabled={na}
              onValueChange={(value) => patch({ status: (value || null) as ImoItemStatus | null })}
              options={statusOptions}
            />
          </div>
        ) : null}
      </div>

      {open ? (
        <div className="mt-2 space-y-2 rounded-lg border bg-slate-50/60 p-3 text-sm dark:bg-slate-800/40">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>Aplicabilidade padrão: {applicabilityLabel[r.applicability]}</span>
            <span>Área: {r.area}</span>
            {appRoute ? (
              <Link to={appRoute} className="inline-flex items-center gap-1 font-medium text-[color:var(--primary)] hover:underline">
                Onde comprovar no app <ExternalLink className="size-3" />
              </Link>
            ) : null}
          </div>
          {editable ? (
            <>
              <div className="grid gap-2 sm:grid-cols-[1fr_14rem_10rem]">
                <textarea
                  aria-label="Observações"
                  className={textareaClass}
                  rows={2}
                  maxLength={2000}
                  placeholder="Observações: o que foi visto, onde está o registro..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  onBlur={() => notes !== (item.notes ?? "") && patch({ notes: notes.trim() || null })}
                />
                <Input
                  aria-label="Responsável"
                  placeholder="Responsável"
                  maxLength={120}
                  value={responsible}
                  onChange={(e) => setResponsible(e.target.value)}
                  onBlur={() => responsible !== (item.responsible ?? "") && patch({ responsible: responsible.trim() || null })}
                />
                <Input
                  aria-label="Data da verificação"
                  type="date"
                  value={item.verified_on ?? ""}
                  onChange={(e) => patch({ verified_on: e.target.value || null })}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input ref={fileRef} type="file" className="hidden" onChange={(e) => void addEvidence(e.target.files?.[0])} />
                <Button type="button" size="sm" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  <Paperclip className="size-3.5" />
                  {uploading ? "Enviando..." : "Anexar evidência"}
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => onCreateAction(item)}>
                  <Plus className="size-3.5" />
                  Criar ação
                </Button>
              </div>
            </>
          ) : (
            <div className="space-y-1 text-xs text-muted-foreground">
              {item.notes ? <p>Observações: {item.notes}</p> : null}
              {item.responsible ? <p>Responsável: {item.responsible}</p> : null}
              {item.verified_on ? <p>Verificado em: {item.verified_on.split("-").reverse().join("/")}</p> : null}
            </div>
          )}
          {item.evidence_paths.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {item.evidence_paths.map((path) => (
                <li key={path} className="flex items-center gap-1 rounded-full border bg-white px-2 py-0.5 text-xs dark:bg-slate-900">
                  <button type="button" className="max-w-48 truncate hover:underline" onClick={() => void openEvidence(path)}>
                    {path.split("/").pop()?.replace(/^[^-]+-[^-]+-[^-]+-[^-]+-[^-]+-\d+-/, "")}
                  </button>
                  {editable ? (
                    <button type="button" aria-label="Remover evidência" onClick={() => void dropEvidence(path)}>
                      <X className="size-3" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

export function AssessmentDetail({ id }: { id: string }) {
  const navigate = useNavigate()
  const assessment = useImoAssessment(id)
  const items = useImoItems(id)
  const summary = useImoSummary(id)
  const complete = useCompleteAssessment()
  const remove = useDeleteAssessment()
  const canManage = useCanManageBranch()
  const branchName = useBranchName()
  const { confirm, confirmDialog } = useConfirmDialog()
  const [filter, setFilter] = useState<ItemFilter>("all")
  const [draft, setDraft] = useState<ActionDraft | null>(null)

  if (assessment.isLoading || items.isLoading) return <StateBlock type="loading" title="Carregando avaliação" />
  if (assessment.isError) return <StateBlock type="error" title="Erro ao carregar" description={assessment.error.message} />
  const a = assessment.data
  if (!a) return <StateBlock title="Avaliação não encontrada" />

  const open = a.status === "in_progress"
  const editable = open && canManage(a.branch_id)
  const s = open ? summary.data : (a.summary ?? summary.data)
  const list = filterItems(items.data ?? [], filter)
  const pending = s?.pending ?? 0

  async function askComplete() {
    const ok = await confirm({
      title: "Concluir avaliação?",
      description: "As notas ficam registradas e a avaliação não pode mais ser alterada. Para reavaliar depois, inicie uma nova.",
      confirmLabel: "Concluir",
    })
    if (ok) complete.mutate(id)
  }

  async function askDelete() {
    const ok = await confirm({ title: "Excluir avaliação em andamento?", description: a?.title, confirmLabel: "Excluir", destructive: true })
    if (ok) remove.mutate(id, { onSuccess: () => void navigate("/app/imo/avaliacoes") })
  }

  function createAction(item: ImoItem) {
    setDraft({
      mode: "new",
      branchId: item.branch_id,
      assessmentId: item.assessment_id,
      requirementId: item.requirement_id,
      problem: `${item.requirement.code} — ${item.requirement.title}${item.status ? `: ${statusLabel[item.status].toLowerCase()}` : ""}`,
      priority: suggestedActionPriority(item),
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => void navigate("/app/imo/avaliacoes")}>
          <ArrowLeft className="size-3.5" />
          Avaliações
        </Button>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{a.title}</div>
          <div className="text-xs text-muted-foreground">
            {branchName(a.branch_id)} · {a.kind === "audit" ? "Auditoria operacional" : "Diagnóstico"} · matriz{" "}
            {a.matrix ? `${a.matrix.title} v${a.matrix.version}` : "—"} · iniciada {formatDateTimeBR(a.started_at)}
            {a.completed_at ? ` · concluída ${formatDateTimeBR(a.completed_at)}` : ""}
          </div>
        </div>
        {editable ? (
          <>
            <Button type="button" size="sm" variant="outline" disabled={remove.isPending} onClick={() => void askDelete()}>
              <Trash2 className="size-3.5" />
              Excluir
            </Button>
            {pending === 0 ? (
              <Button type="button" size="sm" disabled={complete.isPending} onClick={() => void askComplete()}>
                Concluir avaliação
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">Responda os {pending} requisito(s) pendentes para concluir.</span>
            )}
          </>
        ) : null}
      </div>

      <MetricGrid
        metrics={[
          {
            title: "Nota de estrutura (EO)",
            value: formatScore(s?.structural_score),
            detail: "Média ponderada dos requisitos respondidos: básico 1, essencial 2, indispensável 3",
            icon: <Gauge />,
          },
          {
            title: "Classificação",
            value: s?.classification ? classificationLabel[s.classification] : "—",
            detail: "0–39 crítico · 40–59 baixo · 60–74 em desenvolvimento · 75–89 controlado · 90–100 alto desempenho",
            icon: <Gauge />,
            tone: s?.classification ? (classificationTone[s.classification] === "neutral" ? "" : classificationTone[s.classification] as "danger" | "warning" | "success") : "",
          },
          {
            title: "Respondidos",
            value: s ? `${s.evaluated} de ${s.applicable}` : "—",
            detail: `${s?.not_applicable ?? 0} marcado(s) como não se aplica`,
            icon: <ListChecks />,
          },
          {
            title: "Pendências críticas",
            value: s?.critical.length ?? 0,
            detail: "Requisitos críticos sem comprovação. Aparecem mesmo com nota geral alta.",
            icon: <AlertTriangle />,
            tone: (s?.critical.length ?? 0) > 0 ? "danger" : "",
          },
        ]}
      />

      {s && s.critical.length > 0 ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm dark:border-red-500/30 dark:bg-red-500/10">
          <div className="mb-1 flex items-center gap-2 font-medium text-red-800 dark:text-red-200">
            <ShieldAlert className="size-4" />
            Pendências críticas
          </div>
          <ul className="space-y-0.5 text-red-900 dark:text-red-100">
            {s.critical.map((c) => (
              <li key={c.requirement_id}>
                <span className="font-mono text-[10px]">{c.code}</span> {c.title} —{" "}
                {c.status ? statusLabel[c.status].toLowerCase() : "sem resposta"}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ViewTabs<ItemFilter>
        tabs={[
          { key: "all", label: "Todos" },
          { key: "pending", label: "Sem resposta", badge: pending },
          { key: "weak", label: "Até 50 pontos" },
          { key: "critical", label: "Críticos" },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {list.length === 0 ? (
        <StateBlock title="Nada neste filtro" />
      ) : (
        groupByArea(list).map((group) => (
          <SectionCard key={group.area} title={group.area}>
            <ul className="divide-y">
              {group.items.map((item) => (
                <ItemRow key={item.id} item={item} editable={editable} onCreateAction={createAction} />
              ))}
            </ul>
          </SectionCard>
        ))
      )}

      <ActionDialog draft={draft} onClose={() => setDraft(null)} />
      {confirmDialog}
    </div>
  )
}
