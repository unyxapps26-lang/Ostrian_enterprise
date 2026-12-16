import { useEffect, useMemo, useState } from "react"
import type { FormEvent } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  AlertTriangle,
  Bot,
  BrainCircuit,
  CheckCircle2,
  ClipboardCheck,
  BarChart3,
  Clock,
  Boxes,
  Database,
  FileText,
  BellRing,
  ListChecks,
  Lightbulb,
  MessageSquare,
  PlayCircle,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

import { BentoGrid } from "@/components/bento/BentoGrid"
import { MetricCard } from "@/components/bento/MetricCard"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useAuth } from "@/app/providers/auth-context"
import { MissingSchedulesPrompt } from "@/features/schedules/components/MissingSchedulesPrompt"
import {
  useAiAgent,
  useAiAgentQueuedActions,
  useAllEmployees,
  useCreateOperationalNote,
  useLatestAiAgentSnapshot,
  useOperationalStatuses,
  useReportEvents,
  useSchedules,
  useUpdateAiAgentQueuedActionStatus,
} from "@/hooks/useUnyxData"
import { formatDateTimeBR, todayISO } from "@/lib/format"
import { supabase } from "@/lib/supabase"
import { statusMeta } from "@/lib/status"
import { useAppStore } from "@/store/useAppStore"
import type {
  AiAgentActionArguments,
  AiAgentActionTool,
  AiAgentInsight,
  AiAgentQueuedAction,
  AiAgentQueuedActionStatus,
  AiAgentSeverity,
  AiAgentTarget,
} from "@/services/unyxApi"
import type { OperationalStatusRecord } from "@/types/domain"

const AI_AGENT_CACHE_VERSION = 1

type CachedAiAgentInsight = {
  version: number
  saved_at: string
  data: AiAgentInsight
}

type ChatEntry = {
  id: string
  question: string
  answer: string
  createdAt: string
}

type PendingActionConfirmation = {
  toolName: AiAgentActionTool
  title: string
  description: string
  arguments: Partial<AiAgentActionArguments> | null
}

function aiAgentCacheKey(organizationId: string | null | undefined, branchId: string | null) {
  return `unyx-ai-agent:v${AI_AGENT_CACHE_VERSION}:${organizationId ?? "anon"}:${branchId ?? "all"}`
}

function readCachedAiAgentInsight(key: string) {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null

    const parsed = JSON.parse(raw) as Partial<CachedAiAgentInsight>
    if (parsed.version !== AI_AGENT_CACHE_VERSION || !parsed.data) return null
    return parsed as CachedAiAgentInsight
  } catch {
    return null
  }
}

function writeCachedAiAgentInsight(key: string, data: AiAgentInsight) {
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        version: AI_AGENT_CACHE_VERSION,
        saved_at: new Date().toISOString(),
        data,
      } satisfies CachedAiAgentInsight)
    )
  } catch {
    // Cache local e descartavel; se o navegador bloquear storage, o agente segue normal.
  }
}

function isRecent(dateISO: string, days: number) {
  const date = new Date(dateISO)
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days)
  return date >= cutoff
}

function minutesSince(dateISO: string | null | undefined) {
  if (!dateISO) return null
  const date = new Date(dateISO)
  if (Number.isNaN(date.getTime())) return null
  return Math.max(0, Math.round((Date.now() - date.getTime()) / 60_000))
}

function ageLabel(minutes: number | null) {
  if (minutes === null) return "agora"
  if (minutes < 1) return "agora"
  if (minutes < 60) return `${minutes}min`
  return `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}min` : ""}`
}

function severityBadgeVariant(severity: AiAgentSeverity) {
  if (severity === "critico" || severity === "alto") return "destructive"
  if (severity === "medio") return "outline"
  return "default"
}

function isPrioritySeverity(severity: AiAgentSeverity) {
  return severity === "alto" || severity === "critico"
}

function severityFromStatus(status: OperationalStatusRecord): AiAgentSeverity {
  if (status.current_status === "alerta_critico" || status.priority_level >= 90) {
    return "critico"
  }

  if (status.priority_level >= 70) return "alto"
  if (status.priority_level >= 40 || status.delay_minutes > 0) return "medio"
  return "normal"
}

function targetFromStatus(status: OperationalStatusRecord): AiAgentTarget {
  const employee = status.employees?.name ?? "Colaborador"
  const branch = status.branches?.name ?? "Filial"
  const statusLabel = statusMeta[status.current_status]?.label ?? status.current_status

  return {
    id: status.id,
    branch_id: status.branch_id,
    title: `${employee} - ${statusLabel}`,
    severity: severityFromStatus(status),
    evidence: [
      `Filial: ${branch}`,
      `Prioridade: ${status.priority_level}`,
      status.delay_minutes > 0 ? `Atraso: ${status.delay_minutes} min` : null,
      status.status_reason ? `Motivo: ${status.status_reason}` : null,
    ]
      .filter(Boolean)
      .join(" | "),
    action:
      status.status_reason ??
      "Validar o alerta com o responsavel e registrar a acao operacional.",
  }
}

const queuedActionStatusLabel: Record<AiAgentQueuedActionStatus, string> = {
  suggested: "sugerida",
  ready: "pronta",
  pending_approval: "confirmacao",
  executed: "executada",
  blocked: "bloqueada",
  failed: "falhou",
  dismissed: "descartada",
}

type AiCapabilityCard = {
  title: string
  objective: string
  execution: string
  icon: LucideIcon
  signals: string[]
  outputs: string[]
  requiresConfirmation: boolean
}

const aiCapabilityCards: AiCapabilityCard[] = [
  {
    title: "Gestão de escalas semanais",
    objective:
      "Organiza turnos, evita sobrecarga e protege horarios criticos.",
    execution:
      "Cruza escalas, status do dia, cobertura e apontamentos para sugerir ajustes e trocas.",
    icon: ListChecks,
    signals: ["Escalas", "Status do dia", "Cobertura"],
    outputs: ["Troca sugerida", "Cobertura em risco"],
    requiresConfirmation: false,
  },
  {
    title: "Controle de entregas",
    objective:
      "Acompanha pedidos, prazos e falhas de despacho.",
    execution:
      "Lê pedidos, prazos e pendencias para emitir alertas e priorizar despachos atrasados.",
    icon: Truck,
    signals: ["Entregas", "Filas", "Pendencias"],
    outputs: ["Atraso detectado", "Despacho prioritario"],
    requiresConfirmation: false,
  },
  {
    title: "Monitoramento de colaboradores",
    objective:
      "Verifica presenca, desempenho e cumprimento das rotinas.",
    execution:
      "Cruza ponto, eventos recentes e escala do dia para mostrar faltas, atrasos e reincidencias.",
    icon: Users,
    signals: ["Ponto", "Eventos", "Escala"],
    outputs: ["Resumo de presenca", "Reincidencia"],
    requiresConfirmation: false,
  },
  {
    title: "Gestão de estoque",
    objective:
      "Evita ruptura e excesso com leitura dos itens mais sensiveis.",
    execution:
      "Cruza vendas, pedidos e produtos com baixo estoque para sugerir reposicao e alerta critico.",
    icon: Boxes,
    signals: ["Vendas", "Pedidos", "Estoque baixo"],
    outputs: ["Ruptura em risco", "Reposicao sugerida"],
    requiresConfirmation: false,
  },
  {
    title: "Alertas e notificações",
    objective:
      "Destaca o que exige acao imediata do gestor.",
    execution:
      "Prioriza pendencias, filas, intervalos e cobertura para avisar antes que o problema cresca.",
    icon: BellRing,
    signals: ["Pendencias", "Filas", "Cobertura"],
    outputs: ["Alerta critico", "Pendencia priorizada"],
    requiresConfirmation: false,
  },
  {
    title: "Relatórios e análises",
    objective:
      "Consolida dados para leitura semanal e mensal.",
    execution:
      "Gera sinteses com contagens, evidencias e proximos passos para apoio ao gestor.",
    icon: BarChart3,
    signals: ["Dashboard", "Eventos", "Auditoria"],
    outputs: ["Resumo executivo", "Top riscos"],
    requiresConfirmation: false,
  },
  {
    title: "Previsão de demanda",
    objective:
      "Antecipar picos de movimento para ajustar escala e estoque.",
    execution:
      "Analisa vendas, eventos e filas para apontar sinais de pico e necessidade de preparacao.",
    icon: TrendingUp,
    signals: ["Vendas", "Filas", "Eventos"],
    outputs: ["Pico previsto", "Ajuste preventivo"],
    requiresConfirmation: false,
  },
  {
    title: "Comunicacao interna",
    objective:
      "Facilita o alinhamento entre gestor e equipe.",
    execution:
      "Transforma notas, comunicados e orientacoes em mensagens curtas e acionaveis.",
    icon: MessageSquare,
    signals: ["Comunicados", "Notas", "Checklists"],
    outputs: ["Mensagem pronta", "Alinhamento da equipe"],
    requiresConfirmation: true,
  },
]

function queuedActionBadgeVariant(status: AiAgentQueuedActionStatus) {
  if (status === "blocked" || status === "failed") return "destructive"
  if (status === "pending_approval" || status === "ready") return "outline"
  return "default"
}

export function AiPage() {
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const statuses = useOperationalStatuses()
  const events = useReportEvents()
  const employees = useAllEmployees()
  const aiAgent = useAiAgent()
  const queuedActions = useAiAgentQueuedActions()
  const updateQueuedAction = useUpdateAiAgentQueuedActionStatus()
  const latestSnapshot = useLatestAiAgentSnapshot()
  const createNote = useCreateOperationalNote()
  const today = useMemo(() => todayISO(), [])
  const schedulesToday = useSchedules(today)
  const [question, setQuestion] = useState("")
  const [resolutionTarget, setResolutionTarget] = useState<AiAgentTarget | null>(null)
  const [chatHistory, setChatHistory] = useState<ChatEntry[]>([])
  const [pendingAction, setPendingAction] =
    useState<PendingActionConfirmation | null>(null)
  const cacheKey = useMemo(
    () => aiAgentCacheKey(profile?.organization_id, selectedBranchId),
    [profile?.organization_id, selectedBranchId]
  )
  const latestAgentInsight = latestSnapshot.data?.result ?? null
  const cachedAgentInsight = useMemo(
    () => readCachedAiAgentInsight(cacheKey),
    [cacheKey]
  )
  const agentInsight =
    aiAgent.data ??
    latestAgentInsight ??
    cachedAgentInsight?.data
  const agentInsightSource = aiAgent.data
    ? "Nova analise"
    : latestAgentInsight
      ? "Snapshot"
      : cachedAgentInsight
        ? "Cache local"
        : null
  const agentInsightAgeMinutes = aiAgent.data
    ? 0
    : latestSnapshot.data?.created_at
      ? minutesSince(latestSnapshot.data.created_at)
      : minutesSince(cachedAgentInsight?.saved_at)
  const isAgentInsightStale =
    agentInsightAgeMinutes !== null && agentInsightAgeMinutes > 15

  useEffect(() => {
    if (!latestAgentInsight) return
    writeCachedAiAgentInsight(cacheKey, latestAgentInsight)
  }, [cacheKey, latestAgentInsight, latestSnapshot.data?.id])

  useEffect(() => {
    if (!aiAgent.data) return
    writeCachedAiAgentInsight(cacheKey, aiAgent.data)
  }, [aiAgent.data, cacheKey])

  useEffect(() => {
    if (!profile) return

    const channel = supabase
      .channel(`ai-agent-snapshots:${profile.organization_id}:${selectedBranchId ?? "all"}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "ai_agent_snapshots",
          filter: `organization_id=eq.${profile.organization_id}`,
        },
        (payload) => {
          const snapshot = payload.new as { branch_id?: string | null }
          if ((snapshot.branch_id ?? null) !== (selectedBranchId ?? null)) return
          void queryClient.invalidateQueries({ queryKey: ["ai-agent-snapshot"] })
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "ai_agent_actions",
          filter: `organization_id=eq.${profile.organization_id}`,
        },
        (payload) => {
          const action = payload.new as { branch_id?: string | null }
          if ((action.branch_id ?? null) !== (selectedBranchId ?? null)) return
          void queryClient.invalidateQueries({ queryKey: ["ai-agent-actions"] })
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [profile, queryClient, selectedBranchId])

  const insights = useMemo(() => {
    const currentStatuses = (statuses.data ?? []).filter(
      (status) => status.schedules?.work_date === today
    )
    const recentEvents = (events.data ?? []).filter((event) =>
      isRecent(event.event_time, 30)
    )
    const delays = recentEvents.filter(
      (event) => event.event_type === "atraso_detectado"
    )
    const absences = recentEvents.filter(
      (event) => event.event_type === "falta_detectada"
    )
    const critical = currentStatuses.filter(
      (status) =>
        status.current_status === "alerta_critico" || status.priority_level >= 70
    )
    const priorityTargets = critical
      .slice()
      .sort((a, b) => b.priority_level - a.priority_level)
      .slice(0, 6)
    const working = currentStatuses.filter(
      (status) => status.current_status === "trabalhando"
    )
    const breakCandidate = working
      .slice()
      .sort((a, b) => {
        const aTime = a.schedules?.start_time ?? "99:99"
        const bTime = b.schedules?.start_time ?? "99:99"
        return aTime.localeCompare(bTime)
      })[0]

    const employeeIssues: Record<string, { name: string; count: number }> = {}
    for (const event of [...delays, ...absences]) {
      if (!employeeIssues[event.employee_id]) {
        employeeIssues[event.employee_id] = {
          name: event.employees?.name ?? "Colaborador",
          count: 0,
        }
      }
      employeeIssues[event.employee_id].count += 1
    }
    const recurringEmployee = Object.values(employeeIssues).sort(
      (a, b) => b.count - a.count
    )[0]

    const activeEmployees = (employees.data ?? []).filter(
      (employee) => employee.active
    ).length

    const recommendations = [
      {
        title: "Risco operacional",
        severity: critical.length > 0 ? "alto" : "normal",
        description:
          critical.length > 0
            ? `${critical.length} status critico(s) precisam de acao no turno atual.`
            : "Nenhum status critico ativo no momento.",
      },
      {
        title: "Previsão de atraso",
        severity: delays.length >= 3 ? "medio" : "normal",
        description:
          delays.length >= 3
            ? `${delays.length} atraso(s) nos ultimos 30 dias indicam padrao para acompanhar.`
            : "Historico recente de atrasos ainda esta baixo.",
      },
      {
        title: "Sugestao de intervalo",
        severity: breakCandidate ? "normal" : "medio",
        description: breakCandidate
          ? `${breakCandidate.employees?.name ?? "Colaborador"} pode ser priorizado para intervalo pela ordem de entrada.`
          : "Sem colaborador trabalhando para sugerir intervalo agora.",
      },
      {
        title: "Pessoa recorrente",
        severity: recurringEmployee?.count >= 2 ? "medio" : "normal",
        description: recurringEmployee
          ? `${recurringEmployee.name} aparece em ${recurringEmployee.count} evento(s) de risco recente.`
          : "Nenhum colaborador com reincidencia relevante.",
      },
      {
        title: "Cobertura de equipe",
        severity: activeEmployees < 3 ? "medio" : "normal",
        description:
          activeEmployees < 3
            ? "Equipe ativa pequena para absorver falta ou atraso sem impacto."
            : "Base ativa suficiente para cobrir variacoes comuns.",
      },
    ]

    return {
      activeEmployees,
      absences: absences.length,
      breakCandidate,
      critical: critical.length,
      delays: delays.length,
      priorityTargets,
      recommendations,
    }
  }, [employees.data, events.data, statuses.data, today])

  const isDataLoading = statuses.isLoading || events.isLoading || employees.isLoading

  function runAgent(nextQuestion?: string | null) {
    setResolutionTarget(null)
    aiAgent.mutate({
      intent: "analyze",
      question: nextQuestion?.trim() || null,
    })
  }

  function resolveWithAi(target: AiAgentTarget) {
    setResolutionTarget(target)
    aiAgent.mutate({
      intent: "resolve",
      target,
      question: `Gerar plano de resolucao para: ${target.title ?? "prioridade operacional"}`,
    })
  }

  function runActiveAction(
    toolName: AiAgentActionTool,
    confirmed = false,
    actionArguments?: Partial<AiAgentActionArguments> | null
  ) {
    setResolutionTarget(null)
    aiAgent.mutate({
      intent: "act",
      question:
        toolName === "generate_delay_report"
          ? "Gerar relatorio de atrasos recente."
          : "Propor alocacao operacional segura.",
      action: {
        tool_name: toolName,
        arguments: actionArguments ?? null,
        confirmed,
      },
    })
  }

  function requestPendingActionConfirmation(
    toolName: AiAgentActionTool,
    title: string,
    description: string,
    actionArguments?: Partial<AiAgentActionArguments> | null
  ) {
    setPendingAction({
      toolName,
      title,
      description,
      arguments: actionArguments ?? null,
    })
  }

  function confirmPendingActionExecution() {
    if (!pendingAction) return
    runActiveAction(pendingAction.toolName, true, pendingAction.arguments)
    setPendingAction(null)
  }

  function runSuggestedAction() {
    const plan = agentInsight?.action_plan
    if (!plan?.tool_name) return

    if (plan.tool_name === "allocate_post") {
      requestPendingActionConfirmation(
        plan.tool_name,
        plan.title,
        plan.description,
        plan.arguments
      )
      return
    }

    runActiveAction(
      plan.tool_name,
      plan.tool_name === "generate_delay_report",
      plan.arguments
    )
  }

  function confirmPendingAction() {
    const plan = agentInsight?.action_plan
    if (!plan?.tool_name) return
    if (plan.tool_name === "allocate_post") {
      requestPendingActionConfirmation(
        plan.tool_name,
        plan.title,
        plan.description,
        plan.arguments
      )
      return
    }
    runActiveAction(plan.tool_name, true, plan.arguments)
  }

  function runQueuedAction(action: AiAgentQueuedAction) {
    if (!action.tool_name) return

    if (
      action.tool_name === "allocate_post" &&
      (action.status === "pending_approval" || action.confirmation_required)
    ) {
      requestPendingActionConfirmation(
        action.tool_name,
        action.title,
        action.description,
        action.arguments
      )
      return
    }

    aiAgent.mutate(
      {
        intent: "act",
        question:
          action.tool_name === "generate_delay_report"
            ? "Executar acao da fila: relatorio de atrasos."
            : "Executar acao da fila: alocacao operacional segura.",
        action: {
          tool_name: action.tool_name,
          arguments: action.arguments,
          confirmed: action.status === "pending_approval" || action.confirmation_required,
        },
      },
      {
        onSuccess: (data) => {
          const status =
            data.action_result.status === "executed"
              ? "executed"
              : data.action_result.status === "blocked"
                ? "blocked"
                : data.action_result.status === "failed"
                  ? "failed"
                  : action.status
          if (status !== action.status) {
            updateQueuedAction.mutate({ actionId: action.id, status })
          }
        },
      }
    )
  }

  async function applyResolutionAsNote() {
    const resolution = agentInsight?.resolution
    if (!resolution || resolution.status !== "drafted") return

    await createNote.mutateAsync({
      branch_id: resolutionTarget?.branch_id ?? null,
      sector_id: null,
      title: resolution.apply_note.title,
      content: resolution.apply_note.content,
      category: resolution.apply_note.category,
      priority: resolution.apply_note.priority,
      status: resolution.apply_note.status,
      due_at: null,
    })
  }

  function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextQuestion = question.trim()
    if (!nextQuestion) {
      runAgent(null)
      return
    }

    aiAgent.mutate(
      {
        intent: "analyze",
        question: nextQuestion,
      },
      {
        onSuccess: (data) => {
          setChatHistory((current) =>
            [
              {
                id: `${Date.now()}`,
                question: nextQuestion,
                answer: data.chat_answer || data.summary,
                createdAt: new Date().toISOString(),
              },
              ...current,
            ].slice(0, 5)
          )
          setQuestion("")
        },
      }
    )
  }

  const contextHealth = [
    {
      label: "Status",
      value: statuses.data?.length ?? 0,
      state: statuses.isError ? "erro" : statuses.isLoading ? "carregando" : "ok",
    },
    {
      label: "Eventos",
      value: events.data?.length ?? 0,
      state: events.isError ? "erro" : events.isLoading ? "carregando" : "ok",
    },
    {
      label: "Colaboradores",
      value: employees.data?.length ?? 0,
      state: employees.isError ? "erro" : employees.isLoading ? "carregando" : "ok",
    },
    {
      label: "Escalas hoje",
      value: schedulesToday.data?.length ?? 0,
      state: schedulesToday.isError
        ? "erro"
        : schedulesToday.isLoading
          ? "carregando"
          : "ok",
    },
  ]
  const aiPrinciples = [
    "Proatividade",
    "Integracao",
    "Adaptabilidade",
    "Transparencia",
    "Colaboracao",
  ]

  return (
    <>
      <PageHeader
        large
        title="Ostrian AI"
        description="Leitura automática dos dados operacionais para antecipar riscos e sugerir ações."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => runActiveAction("generate_delay_report", true)}
              disabled={isDataLoading || aiAgent.isPending}
            >
              <FileText className="size-4" />
              Relatório de atrasos
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => runActiveAction("allocate_post", false)}
              disabled={isDataLoading || aiAgent.isPending}
            >
              <UserPlus className="size-4" />
              Propor alocacao
            </Button>
            <Button
              type="button"
              onClick={() => runAgent(null)}
              disabled={isDataLoading || aiAgent.isPending}
            >
              <RefreshCw className={`size-4 ${aiAgent.isPending ? "animate-spin" : ""}`} />
              {aiAgent.isPending ? "Analisando..." : "Executar agente"}
            </Button>
          </div>
        }
      />

      <div className="space-y-6 p-6">
        <MissingSchedulesPrompt
          date={today}
          currentScheduleCount={schedulesToday.data?.length ?? 0}
          isLoading={schedulesToday.isLoading}
          onCopied={() => {
            void schedulesToday.refetch()
            runAgent(null)
          }}
        />

        <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
          <CardHeader className="pb-3">
            <CardTitle className="flex flex-wrap items-center gap-2">
              <ListChecks className="size-5" />
              <span className="flex-1">Fila de ações da IA</span>
              <Badge variant="outline">
                {(queuedActions.data ?? []).length} aberta(s)
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {queuedActions.isLoading ? (
              <StateBlock type="loading" title="Carregando fila da IA" />
            ) : (queuedActions.data ?? []).length === 0 ? (
              <div className="rounded-lg border bg-slate-50 px-3 py-2 text-sm text-muted-foreground dark:bg-slate-800/60">
                Nenhuma ação pendente. Ao executar o agente, sugestoes e bloqueios passam a ficar salvos aqui.
              </div>
            ) : (
              <div className="grid gap-2 lg:grid-cols-2">
                {(queuedActions.data ?? []).slice(0, 8).map((action) => (
                  <div
                    key={action.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:bg-slate-800/60 dark:border-slate-700"
                  >
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">
                          {action.title}
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                          {action.description}
                        </p>
                      </div>
                      <Badge variant={queuedActionBadgeVariant(action.status)}>
                        {queuedActionStatusLabel[action.status]}
                      </Badge>
                    </div>
                    {action.reason ? (
                      <div className="mt-2 rounded-md border bg-white px-2 py-1.5 text-xs text-muted-foreground dark:bg-[color:var(--bg-surface)]">
                        {action.reason}
                      </div>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                        {action.tool_name ? (
                          <Badge variant="outline">{action.tool_name}</Badge>
                        ) : null}
                        <Badge variant="outline">
                          {Math.round(action.confidence * 100)}%
                        </Badge>
                        {action.confirmation_required ? (
                          <Badge variant="destructive">confirmar</Badge>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {action.tool_name &&
                        (action.status === "ready" ||
                          action.status === "pending_approval") ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={aiAgent.isPending || updateQueuedAction.isPending}
                            onClick={() => runQueuedAction(action)}
                          >
                            <PlayCircle className="size-3.5" />
                            {action.status === "pending_approval"
                              ? "Confirmar"
                              : "Executar"}
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={updateQueuedAction.isPending}
                          onClick={() =>
                            updateQueuedAction.mutate({
                              actionId: action.id,
                              status: "dismissed",
                            })
                          }
                        >
                          Descartar
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
          <CardHeader className="pb-3">
            <CardTitle className="flex flex-wrap items-center gap-2">
              <Database className="size-5" />
              <span className="flex-1">Contexto usado pela IA</span>
              {agentInsightSource ? (
                <Badge variant={isAgentInsightStale ? "destructive" : "outline"}>
                  {agentInsightSource} - {ageLabel(agentInsightAgeMinutes)}
                </Badge>
              ) : null}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {isAgentInsightStale ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300">
                A última leitura da IA tem mais de 15 minutos. Execute o agente para atualizar a decisao.
              </div>
            ) : null}
            <div className="grid gap-2 md:grid-cols-4">
              {contextHealth.map((item) => (
                <div key={item.label} className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                  <div className="text-xs text-muted-foreground">{item.label}</div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-xl font-semibold">{item.value}</span>
                    <Badge
                      variant={
                        item.state === "erro"
                          ? "destructive"
                          : item.state === "carregando"
                            ? "outline"
                            : "default"
                      }
                    >
                      {item.state}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
            {agentInsight?.tools_used?.length ? (
              <div className="flex flex-wrap gap-1.5">
                {agentInsight.tools_used.slice(0, 18).map((tool) => (
                  <Badge key={tool} variant="outline">
                    {tool}
                  </Badge>
                ))}
                {agentInsight.tools_used.length > 18 ? (
                  <Badge variant="outline">
                    +{agentInsight.tools_used.length - 18}
                  </Badge>
                ) : null}
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">
                Execute o agente para registrar quais fontes entraram na análise.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
          <CardHeader className="pb-3">
            <CardTitle className="flex flex-wrap items-center gap-2">
              <Sparkles className="size-5" />
              <span className="flex-1">Base da IA</span>
              <Badge variant="outline">9 capacidades</Badge>
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Esta e a base operacional que orienta análises, alertas e sugerencias.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 xl:grid-cols-2 2xl:grid-cols-3">
              {aiCapabilityCards.map((capability) => (
                <div key={capability.title} className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                  <div className="flex items-start gap-3">
                    <div className="rounded-md border bg-white p-2 text-slate-700 dark:bg-[color:var(--bg-surface)] dark:text-slate-200">
                      <capability.icon className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">{capability.title}</div>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        {capability.objective}
                      </p>
                    </div>
                    <Badge variant={capability.requiresConfirmation ? "outline" : "secondary"}>
                      {capability.requiresConfirmation ? "confirma" : "auto"}
                    </Badge>
                  </div>
                  <p className="mt-3 text-xs leading-5 text-muted-foreground">
                    {capability.execution}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {capability.signals.map((signal) => (
                      <Badge key={`${capability.title}-${signal}`} variant="outline">
                        {signal}
                      </Badge>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {capability.outputs.map((output) => (
                      <Badge key={`${capability.title}-${output}`} variant="secondary">
                        {output}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {aiPrinciples.map((principle) => (
                <Badge key={principle} variant="outline">
                  {principle}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>

        {isDataLoading ? (
          <StateBlock type="loading" title="Gerando insights" />
        ) : statuses.isError ? (
          <StateBlock
            type="error"
            title="Erro ao carregar status"
            description={statuses.error.message}
          />
        ) : events.isError ? (
          <StateBlock
            type="error"
            title="Erro ao carregar eventos"
            description={events.error.message}
          />
        ) : employees.isError ? (
          <StateBlock
            type="error"
            title="Erro ao carregar colaboradores"
            description={employees.error.message}
          />
        ) : (
          <>
            <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <CardTitle className="flex items-center gap-2">
                    <Bot className="size-5" />
                    Agente operacional
                  </CardTitle>
                  <div className="flex flex-wrap gap-2">
                    {agentInsight?.provider ? (
                      <Badge variant="secondary">
                        {agentInsight.provider === "openai"
                          ? "OpenAI"
                          : agentInsight.provider === "local"
                            ? "Local"
                            : "Fallback"}
                      </Badge>
                    ) : null}
                    {agentInsight?.overall_severity ? (
                      <Badge variant={severityBadgeVariant(agentInsight.overall_severity)}>
                        {agentInsight.overall_severity}
                      </Badge>
                    ) : null}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {agentInsight ? (
                  <>
                    {agentInsight.warning ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300">
                        {agentInsight.warning}
                      </div>
                    ) : null}
                    <div className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                      <div className="text-sm font-medium">Resumo do agente</div>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">
                        {agentInsight.summary}
                      </p>
                    </div>

                    {insights.priorityTargets.length > 0 ? (
                      <div className="rounded-lg border border-red-100 bg-red-50/60 p-3 dark:border-red-500/30">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-sm font-semibold text-red-900 dark:text-red-300">
                            <ShieldAlert className="size-4" />
                            Prioridades para resolver
                          </div>
                          <Badge variant="destructive">
                            {insights.priorityTargets.length} prioridade(s)
                          </Badge>
                        </div>
                        <div className="mt-3 grid gap-2 lg:grid-cols-2">
                          {insights.priorityTargets.map((status) => {
                            const target = targetFromStatus(status)
                            const severity = target.severity ?? "alto"
                            return (
                              <div key={status.id} className="rounded-lg border bg-white p-3 dark:bg-[color:var(--bg-surface)]">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <div className="font-medium">
                                      {status.employees?.name ?? "Colaborador"}
                                    </div>
                                    <div className="mt-1 text-xs text-muted-foreground">
                                      {status.branches?.name ?? "Filial"} |{" "}
                                      {statusMeta[status.current_status]?.label ??
                                        status.current_status}
                                    </div>
                                  </div>
                                  <Badge variant={severityBadgeVariant(severity)}>
                                    {severity}
                                  </Badge>
                                </div>
                                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                                  {status.status_reason ??
                                    `Prioridade ${status.priority_level} no painel operacional.`}
                                </p>
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  <Badge variant="outline">
                                    Prioridade {status.priority_level}
                                  </Badge>
                                  {status.delay_minutes > 0 ? (
                                    <Badge variant="outline">
                                      Atraso {status.delay_minutes} min
                                    </Badge>
                                  ) : null}
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => resolveWithAi(target)}
                                    disabled={aiAgent.isPending}
                                  >
                                    <Sparkles className="size-3.5" />
                                    Resolver com IA
                                  </Button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ) : null}

                    <div className="grid gap-3 lg:grid-cols-2">
                      <div className="space-y-3">
                        <div className="text-sm font-semibold">Riscos detectados</div>
                        {agentInsight.risks.length > 0 ? (
                          agentInsight.risks.map((risk) => (
                            <div key={`${risk.title}-${risk.evidence}`} className="rounded-lg border p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="font-medium">{risk.title}</div>
                                <Badge variant={severityBadgeVariant(risk.severity)}>
                                  {risk.severity}
                                </Badge>
                              </div>
                              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                                {risk.reason}
                              </p>
                              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                                Evidencia: {risk.evidence}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                <p className="min-w-0 flex-1 text-sm font-medium">
                                  {risk.action}
                                </p>
                                {isPrioritySeverity(risk.severity) ? (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                      resolveWithAi({
                                        title: risk.title,
                                        severity: risk.severity,
                                        evidence: risk.evidence,
                                        action: risk.action,
                                      })
                                    }
                                    disabled={aiAgent.isPending}
                                  >
                                    <Sparkles className="size-3.5" />
                                    Resolver
                                  </Button>
                                ) : null}
                              </div>
                            </div>
                          ))
                        ) : (
                          <StateBlock
                            title="Sem riscos destacados"
                            description="O agente não apontou risco operacional relevante."
                          />
                        )}
                      </div>

                      <div className="space-y-3">
                        <div className="text-sm font-semibold">Recomendacoes</div>
                        {agentInsight.recommendations.map((recommendation) => (
                          <div key={recommendation.title} className="rounded-lg border p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-medium">{recommendation.title}</div>
                              <Badge variant={recommendation.priority === "alta" ? "destructive" : "outline"}>
                                {recommendation.priority}
                              </Badge>
                            </div>
                            <p className="mt-2 text-sm leading-6 text-muted-foreground">
                              {recommendation.description}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                              <span>{recommendation.owner}</span>
                              {recommendation.requires_confirmation ? (
                                <span>Requer confirmação</span>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold">
                            {agentInsight.next_action.title}
                          </div>
                          <p className="mt-2 text-sm leading-6 text-muted-foreground">
                            {agentInsight.next_action.description}
                          </p>
                        </div>
                        {agentInsight.next_action.can_execute &&
                        agentInsight.action_plan.tool_name ? (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={runSuggestedAction}
                            disabled={aiAgent.isPending}
                          >
                            <PlayCircle className="size-4" />
                            Executar ação
                          </Button>
                        ) : null}
                      </div>
                    </div>

                    {agentInsight.action_plan.mode !== "none" ? (
                      <div className="rounded-lg border border-sky-200 bg-sky-50/70 p-3 dark:border-sky-500/30">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 text-sm font-semibold text-sky-950 dark:text-sky-300">
                              <Sparkles className="size-4" />
                              Plano ativo
                            </div>
                            <p className="mt-2 text-sm leading-6 text-sky-900 dark:text-sky-300">
                              {agentInsight.action_plan.description}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Badge variant="outline">
                              {agentInsight.action_plan.tool_name}
                            </Badge>
                            <Badge variant="outline">
                              {Math.round(agentInsight.action_plan.confidence * 100)}%
                            </Badge>
                            {agentInsight.action_plan.confirmation_required ? (
                              <Badge variant="destructive">Confirmação</Badge>
                            ) : null}
                          </div>
                        </div>
                        {agentInsight.action_plan.arguments_summary ? (
                          <div className="mt-3 rounded-lg border bg-white p-3 text-sm text-muted-foreground dark:bg-[color:var(--bg-surface)]">
                            {agentInsight.action_plan.arguments_summary}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {agentInsight.action_result.status !== "none" ? (
                      <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-500/30">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 text-sm font-semibold text-indigo-950 dark:text-indigo-300">
                              <ClipboardCheck className="size-4" />
                              Resultado da ação
                            </div>
                            <p className="mt-2 text-sm leading-6 text-indigo-900 dark:text-indigo-300">
                              {agentInsight.action_result.message}
                            </p>
                          </div>
                          <Badge
                            variant={
                              agentInsight.action_result.status === "failed" ||
                              agentInsight.action_result.status === "blocked"
                                ? "destructive"
                                : "outline"
                            }
                          >
                            {agentInsight.action_result.status}
                          </Badge>
                        </div>

                        {agentInsight.action_result.artifact_markdown ? (
                          <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border bg-white p-3 text-xs leading-5 text-slate-700 dark:bg-[color:var(--bg-surface)] dark:text-slate-200">
                            {agentInsight.action_result.artifact_markdown}
                          </pre>
                        ) : null}

                        {agentInsight.action_result.status === "pending_confirmation" &&
                        agentInsight.action_plan.tool_name ? (
                          <div className="mt-3 flex justify-end">
                            <Button
                              type="button"
                              onClick={confirmPendingAction}
                              disabled={aiAgent.isPending}
                            >
                              <CheckCircle2 className="size-4" />
                              Confirmar ação
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {agentInsight.resolution.status === "drafted" ? (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-500/30">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-950 dark:text-emerald-300">
                              <ClipboardCheck className="size-4" />
                              Plano de resolucao
                            </div>
                            <p className="mt-2 text-sm leading-6 text-emerald-900 dark:text-emerald-300">
                              {agentInsight.resolution.diagnosis}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Badge variant={severityBadgeVariant(agentInsight.resolution.severity)}>
                              {agentInsight.resolution.severity}
                            </Badge>
                            {agentInsight.resolution.confirmation_required ? (
                              <Badge variant="outline">Confirmar antes de concluir</Badge>
                            ) : null}
                          </div>
                        </div>

                        <div className="mt-3 grid gap-3 lg:grid-cols-2">
                          <div className="rounded-lg border bg-white p-3 dark:bg-[color:var(--bg-surface)]">
                            <div className="text-sm font-medium">Passos imediatos</div>
                            <ol className="mt-2 list-decimal space-y-1 pl-4 text-sm leading-6 text-muted-foreground">
                              {agentInsight.resolution.immediate_steps.map((step) => (
                                <li key={step}>{step}</li>
                              ))}
                            </ol>
                          </div>
                          <div className="rounded-lg border bg-white p-3 dark:bg-[color:var(--bg-surface)]">
                            <div className="text-sm font-medium">Mensagem pronta</div>
                            <p className="mt-2 text-sm leading-6 text-muted-foreground">
                              {agentInsight.resolution.recommended_message}
                            </p>
                          </div>
                        </div>

                        {agentInsight.resolution.preventive_actions.length > 0 ? (
                          <div className="mt-3 rounded-lg border bg-white p-3 dark:bg-[color:var(--bg-surface)]">
                            <div className="text-sm font-medium">Prevencao</div>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {agentInsight.resolution.preventive_actions.map((action) => (
                                <Badge key={action} variant="outline">
                                  {action}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        <div className="mt-3 flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              if (resolutionTarget) resolveWithAi(resolutionTarget)
                            }}
                            disabled={!resolutionTarget || aiAgent.isPending}
                          >
                            <RefreshCw className={`size-4 ${aiAgent.isPending ? "animate-spin" : ""}`} />
                            Atualizar proposta
                          </Button>
                          <Button
                            type="button"
                            onClick={applyResolutionAsNote}
                            disabled={createNote.isPending}
                          >
                            <CheckCircle2 className="size-4" />
                            {createNote.isPending
                              ? "Registrando..."
                              : "Aplicar como tarefa"}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <StateBlock
                    title="Agente pronto"
                    description="Execute uma análise para gerar riscos, recomendacoes e próxima ação sugerida com IA."
                  />
                )}

                <form className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]" onSubmit={submitQuestion}>
                  <textarea
                    className="min-h-20 rounded-lg border bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-[color:var(--bg-surface)]"
                    placeholder="Pergunte ao agente: o que esta critico agora?"
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                  />
                  <Button type="submit" disabled={aiAgent.isPending}>
                    <Send className="size-4" />
                    Perguntar
                  </Button>
                </form>

                {agentInsight?.chat_answer ? (
                  <div className="rounded-lg border bg-white p-3 text-sm leading-6 dark:bg-[color:var(--bg-surface)]">
                    {agentInsight.chat_answer}
                  </div>
                ) : null}

                {chatHistory.length > 0 ? (
                  <div className="space-y-2 rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <MessageSquare className="size-4" />
                      Conversa recente
                    </div>
                    {chatHistory.map((entry) => (
                      <div key={entry.id} className="rounded-lg border bg-white p-3 text-sm dark:bg-[color:var(--bg-surface)]">
                        <div className="font-medium">{entry.question}</div>
                        <p className="mt-2 leading-6 text-muted-foreground">
                          {entry.answer}
                        </p>
                        <div className="mt-2 text-xs text-muted-foreground">
                          {formatDateTimeBR(entry.createdAt)}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
              <CardHeader>
                <CardTitle className="text-base">
                  Indicadores automaticos locais
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  Calculos rápidos feitos na tela, separados da resposta gerada pelo agente.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <BentoGrid>
                  <MetricCard
                    title="Riscos ativos"
                    value={insights.critical}
                    detail="Status criticos no agora"
                    icon={<AlertTriangle className="size-5" />}
                    className={insights.critical > 0 ? "border-red-200 dark:border-red-500/30" : undefined}
                  />
                  <MetricCard
                    title="Atrasos recentes"
                    value={insights.delays}
                    detail="Últimos 30 dias"
                    icon={<Clock className="size-5" />}
                  />
                  <MetricCard
                    title="Faltas recentes"
                    value={insights.absences}
                    detail="Últimos 30 dias"
                    icon={<BrainCircuit className="size-5" />}
                  />
                  <MetricCard
                    title="Equipe ativa"
                    value={insights.activeEmployees}
                    detail="Colaboradores disponiveis"
                    icon={<Sparkles className="size-5" />}
                  />
                </BentoGrid>
              </CardContent>
            </Card>

            <div className="grid gap-4 xl:grid-cols-[1fr_0.7fr]">
              <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
                <CardHeader>
                  <CardTitle>Insights automaticos</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {insights.recommendations.map((recommendation) => (
                    <div
                      key={recommendation.title}
                      className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-medium">{recommendation.title}</div>
                        <Badge
                          variant={
                            recommendation.severity === "alto"
                              ? "destructive"
                              : recommendation.severity === "medio"
                                ? "outline"
                                : "default"
                          }
                        >
                          {recommendation.severity}
                        </Badge>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">
                        {recommendation.description}
                      </p>
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card className="border bg-white shadow-sm dark:bg-[color:var(--bg-surface)]">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Lightbulb className="size-4" />
                    Próxima ação sugerida
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {insights.breakCandidate ? (
                    <div className="rounded-lg border bg-slate-50 p-3 dark:bg-slate-800/60">
                      <div className="font-medium">
                        {insights.breakCandidate.employees?.name ?? "Colaborador"}
                      </div>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">
                        Priorize o acompanhamento deste colaborador para intervalo ou
                        validação de status, pois ele aparece como trabalhando ha mais tempo.
                      </p>
                      <div className="mt-3 text-xs text-muted-foreground">
                        Atualizado em{" "}
                        {formatDateTimeBR(insights.breakCandidate.updated_at)}
                      </div>
                    </div>
                  ) : (
                    <StateBlock
                      title="Sem ação imediata"
                      description="Quando houver status ativo, a recomendacao aparece aqui."
                    />
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>

      <Dialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar ação da IA</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/30 dark:text-amber-300">
              Revise antes de confirmar. Esta ação pode gravar uma alocacao operacional real.
            </div>
            <div className="rounded-lg border bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
              <div className="font-medium">{pendingAction?.title}</div>
              <p className="mt-2 leading-6 text-muted-foreground">
                {pendingAction?.description}
              </p>
            </div>
            {pendingAction?.arguments ? (
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <div className="rounded-lg border bg-white p-2 dark:bg-[color:var(--bg-surface)]">
                  <div className="text-xs text-muted-foreground">Posto</div>
                  <div className="truncate">{pendingAction.arguments.post_id ?? "-"}</div>
                </div>
                <div className="rounded-lg border bg-white p-2 dark:bg-[color:var(--bg-surface)]">
                  <div className="text-xs text-muted-foreground">Colaborador</div>
                  <div className="truncate">{pendingAction.arguments.employee_id ?? "-"}</div>
                </div>
                <div className="rounded-lg border bg-white p-2 dark:bg-[color:var(--bg-surface)]">
                  <div className="text-xs text-muted-foreground">Escala</div>
                  <div className="truncate">{pendingAction.arguments.schedule_id ?? "-"}</div>
                </div>
                <div className="rounded-lg border bg-white p-2 dark:bg-[color:var(--bg-surface)]">
                  <div className="text-xs text-muted-foreground">Filial</div>
                  <div className="truncate">{pendingAction.arguments.branch_id ?? "-"}</div>
                </div>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingAction(null)}>
              Cancelar
            </Button>
            <Button onClick={confirmPendingActionExecution} disabled={aiAgent.isPending}>
              <CheckCircle2 className="size-4" />
              Confirmar e executar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
