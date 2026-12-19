import { useEffect, useMemo, useState } from "react"
import type { FormEvent } from "react"
import {
  Download,
  FileSpreadsheet,
  History,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserRoundCheck,
  UserRoundX,
} from "lucide-react"

import { StatusBadge } from "@/components/bento/StatusBadge"
import { PlanLimitBadge } from "@/features/billing/PlanLimit"
import { usePlanLimit } from "@/hooks/useBilling"
import { PageHeader } from "@/components/shared/PageHeader"
import { StateBlock } from "@/components/shared/StateBlock"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import {
  useAttendanceEvents,
  useBranches,
  useCreateEmployee,
  useCreateSector,
  useOrganization,
  useDeleteEmployees,
  useEmployees,
  useImportEmployees,
  useOperationalStatuses,
  useSectors,
  useUpdateEmployee,
} from "@/hooks/useUnyxData"
import { buildCsv, downloadCsv } from "@/lib/exportCsv"
import { formatDateTimeBR } from "@/lib/format"
import { eventLabel, statusMeta } from "@/lib/status"
import {
  cellToText,
  getCell,
  normalizeColumn,
  parseSpreadsheet,
} from "@/lib/spreadsheet"
import { sectorExamples } from "@/lib/segmentConfig"
import { useAppStore } from "@/store/useAppStore"
import { PosAuthorizerToggle } from "./PosAuthorizerToggle"
import type { EmployeeImportInput } from "@/services/unyxApi"
import type { Branch, EmployeeWithRelations, Sector } from "@/types/domain"

const PAGE_SIZE = 12


interface EmployeeFormState {
  branch_id: string
  sector_id: string
  name: string
  role: string
  phone: string
  document: string
  pos_password: string
  notes: string
}

const initialForm: EmployeeFormState = {
  branch_id: "",
  sector_id: "",
  name: "",
  role: "",
  phone: "",
  document: "",
  pos_password: "",
  notes: "",
}

function formatPhone(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 11)
  if (digits.length <= 2) return digits
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  if (digits.length <= 10)
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

function normalizeEmployeeDocumentForImport(value: string) {
  const raw = value.trim()
  if (!raw || raw.includes("@")) return ""

  const digits = raw.replace(/\D/g, "")
  if (!digits) return ""

  return digits.length === 11 || digits.length === 14 ? digits : null
}

function normalizeLookup(value: string) {
  return normalizeColumn(value).replace(/_/g, " ")
}

function EmployeeStatusBadge({ active }: { active: boolean }) {
  return (
    <Badge
      variant="outline"
      className={
        active
          ? "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "border-zinc-200 bg-zinc-50 text-zinc-600 dark:bg-slate-800/60 dark:border-slate-700"
      }
    >
      {active ? "Ativo" : "Inativo"}
    </Badge>
  )
}

function EmployeesImportDialog({
  branches,
  sectors,
  selectedBranchId,
}: {
  branches: Branch[]
  sectors: Sector[]
  selectedBranchId: string | null
}) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<EmployeeImportInput[]>([])
  const [errors, setErrors] = useState<string[]>([])
  const [fileName, setFileName] = useState("")
  const importEmployees = useImportEmployees()

  const activeBranches = useMemo(
    () => branches.filter((branch) => branch.active),
    [branches]
  )

  async function handleFile(file: File | null) {
    setRows([])
    setErrors([])
    setFileName(file?.name ?? "")

    if (!file) return

    try {
      const parsed = await parseSpreadsheet(file)
      const branchByName = new Map(
        activeBranches.map((branch) => [normalizeLookup(branch.name), branch.id])
      )
      const sectorByBranchAndName = new Map(
        sectors
          .filter((sector) => sector.active)
          .map((sector) => [
            `${sector.branch_id}:${normalizeLookup(sector.name)}`,
            sector.id,
          ])
      )
      const fallbackBranchId =
        selectedBranchId && activeBranches.some((branch) => branch.id === selectedBranchId)
          ? selectedBranchId
          : activeBranches[0]?.id ?? ""
      const nextRows: EmployeeImportInput[] = []
      const nextErrors: string[] = []

      parsed.forEach((row, index) => {
        const name = cellToText(getCell(row, ["nome", "colaborador", "funcionario"]))
        const branchName = cellToText(getCell(row, ["filial", "loja", "unidade"]))
        const sectorName = cellToText(getCell(row, ["setor", "departamento"]))
        const branchId = branchName
          ? branchByName.get(normalizeLookup(branchName)) ?? ""
          : fallbackBranchId
        const sectorId = sectorName
          ? sectorByBranchAndName.get(`${branchId}:${normalizeLookup(sectorName)}`) ?? ""
          : ""

        if (!name) {
          nextErrors.push(`Linha ${index + 2}: nome obrigatorio.`)
          return
        }

        if (!branchId) {
          nextErrors.push(`Linha ${index + 2}: filial não encontrada.`)
          return
        }

        if (sectorName && !sectorId) {
          nextErrors.push(`Linha ${index + 2}: setor não encontrado na filial.`)
          return
        }

        const documentRaw = cellToText(getCell(row, ["documento", "cpf"]))
        const document = normalizeEmployeeDocumentForImport(documentRaw)
        if (document === null) {
          nextErrors.push(`Linha ${index + 2}: CPF/documento invalido.`)
          return
        }

        nextRows.push({
          branch_id: branchId,
          sector_id: sectorId || null,
          name,
          role: cellToText(getCell(row, ["cargo", "funcao"])) || null,
          phone: formatPhone(cellToText(getCell(row, ["telefone", "celular"]))),
          document,
          notes: cellToText(getCell(row, ["observacoes", "obs", "notas"])) || null,
        })
      })

      setRows(nextRows)
      setErrors(nextErrors)
    } catch (error) {
      setErrors([error instanceof Error ? error.message : "Não foi possível ler a planilha."])
    }
  }

  async function handleImport() {
    const result = await importEmployees.mutateAsync(rows)
    setErrors(result.errors)

    if (result.created > 0) {
      setRows([])
      setFileName("")
      if (result.errors.length === 0) setOpen(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FileSpreadsheet className="size-4" />
          Importar
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Importar colaboradores</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-lg border bg-slate-50 dark:bg-slate-800/60 p-3 text-sm text-slate-700 dark:text-slate-300">
            Colunas aceitas: nome, filial, setor, cargo, telefone, cpf/documento e
            observações. Use arquivos .xlsx ou .csv.
          </div>
          <Input
            type="file"
            accept=".xlsx,.csv"
            onChange={(event) => void handleFile(event.target.files?.[0] ?? null)}
          />
          {fileName ? (
            <div className="text-sm text-muted-foreground">
              {fileName}: {rows.length} linha(s) validas.
            </div>
          ) : null}
          {errors.length > 0 ? (
            <div className="max-h-40 overflow-auto rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
              {errors.slice(0, 12).map((error) => (
                <div key={error}>{error}</div>
              ))}
              {errors.length > 12 ? <div>...mais {errors.length - 12}</div> : null}
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            disabled={rows.length === 0 || importEmployees.isPending}
            onClick={() => void handleImport()}
          >
            {importEmployees.isPending ? "Importando..." : "Importar colaboradores"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// Setor do colaborador: escolhe um existente ou cria na hora, sem precisar sair do cadastro.
function SectorField({
  branchId,
  sectors,
  value,
  onChange,
}: {
  branchId: string
  sectors: Sector[]
  value: string
  onChange: (sectorId: string) => void
}) {
  const createSector = useCreateSector()
  const segment = useOrganization().data?.segment ?? null
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pendingSectorId, setPendingSectorId] = useState<string | null>(null)
  const activeSectors = branchId
    ? sectors.filter((sector) => sector.active && sector.branch_id === branchId)
    : []

  useEffect(() => {
    if (pendingSectorId && sectors.some((sector) => sector.active && sector.id === pendingSectorId)) {
      onChange(pendingSectorId)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPendingSectorId(null)
    }
  }, [pendingSectorId, sectors, onChange])

  function closeCreator() {
    setCreating(false)
    setName("")
    setError(null)
  }

  async function handleCreate() {
    const trimmed = name.trim()
    if (!trimmed) {
      setError("Informe o nome do setor.")
      return
    }
    // Evita setor duplicado: se já existe com esse nome na filial, só seleciona.
    const existing = activeSectors.find(
      (sector) => sector.name.trim().toLowerCase() === trimmed.toLowerCase()
    )
    if (existing) {
      onChange(existing.id)
      closeCreator()
      return
    }
    try {
      const created = await createSector.mutateAsync({
        branch_id: branchId,
        name: trimmed,
        description: null,
      })
      // Seleciona só quando o setor já está na lista: antes disso o Select volta para "Sem setor".
      setPendingSectorId(created.id)
      closeCreator()
    } catch {
      // O aviso de erro já é mostrado pelo próprio hook.
    }
  }

  return (
    <div className="space-y-1 text-sm">
      <span className="font-medium">Setor</span>
      <Select
        value={value}
        onValueChange={onChange}
        disabled={!branchId}
        options={[
          { value: "", label: "Sem setor" },
          ...activeSectors.map((sector) => ({ value: sector.id, label: sector.name })),
        ]}
      />
      {!branchId ? (
        <p className="text-xs text-muted-foreground">Selecione a filial acima para escolher ou criar um setor.</p>
      ) : creating ? (
        <div className="space-y-1.5 rounded-lg border border-[color:var(--border-soft)] p-2">
          <div className="flex gap-2">
            <Input
              autoFocus
              value={name}
              placeholder={sectorExamples(segment)}
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  void handleCreate()
                }
                if (event.key === "Escape") closeCreator()
              }}
            />
            <Button type="button" size="sm" disabled={createSector.isPending} onClick={() => void handleCreate()}>
              Criar
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={closeCreator}>
              Cancelar
            </Button>
          </div>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {activeSectors.length === 0 ? (
            <span className="text-xs text-muted-foreground">Esta filial ainda não tem setores.</span>
          ) : null}
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="text-xs font-medium text-[color:var(--primary)] hover:underline"
          >
            + Criar novo setor
          </button>
        </div>
      )}
    </div>
  )
}

function EmployeeEditInlineDialog({
  employee,
  branches,
  open,
  onClose,
}: {
  employee: EmployeeWithRelations
  branches: Branch[]
  open: boolean
  onClose: () => void
}) {
  const [formError, setFormError] = useState<string | null>(null)
  const [form, setForm] = useState<EmployeeFormState>({
    branch_id: employee.branch_id,
    sector_id: employee.sector_id ?? "",
    name: employee.name,
    role: employee.role ?? "",
    phone: employee.phone ?? "",
    document: employee.document ?? "",
    pos_password: "",
    notes: employee.notes ?? "",
  })
  const sectors = useSectors(form.branch_id)
  const updateEmployee = useUpdateEmployee()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    if (!form.branch_id) { setFormError("Selecione uma filial."); return }
    if (!form.name.trim()) { setFormError("Informe o nome do colaborador."); return }

    await updateEmployee.mutateAsync({
      employeeId: employee.id,
      values: {
        branch_id: form.branch_id,
        sector_id: form.sector_id || null,
        name: form.name.trim(),
        role: form.role.trim() || null,
        phone: form.phone.trim() || null,
        document: form.document.trim() || null,
        pos_password: form.pos_password.trim() || null,
        notes: form.notes.trim() || null,
      },
    })
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Editar colaborador</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="font-medium">Nome</span>
              <Input
                value={form.name}
                onChange={(e) => setForm((c) => ({ ...c, name: e.target.value }))}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Cargo</span>
              <Input
                value={form.role}
                onChange={(e) => setForm((c) => ({ ...c, role: e.target.value }))}
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="font-medium">Filial</span>
              <Select
                value={form.branch_id}
                onValueChange={(value) => setForm((c) => (c.branch_id === value ? c : { ...c, branch_id: value, sector_id: "" }))}
                placeholder="Selecione"
                options={[
                  { value: "", label: "Selecione" },
                  ...branches.filter((b) => b.active).map((b) => ({ value: b.id, label: b.name })),
                ]}
              />
            </label>
            <SectorField
              branchId={form.branch_id}
              sectors={sectors.data ?? []}
              value={form.sector_id}
              onChange={(sectorId) => setForm((c) => ({ ...c, sector_id: sectorId }))}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="font-medium">Telefone</span>
              <Input
                value={form.phone}
                placeholder="(11) 99999-9999"
                onChange={(e) =>
                  setForm((c) => ({ ...c, phone: formatPhone(e.target.value) }))
                }
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Documento (CPF)</span>
              <Input
                value={form.document}
                placeholder="000.000.000-00"
                onChange={(e) =>
                  setForm((c) => ({ ...c, document: e.target.value }))
                }
              />
            </label>
          </div>

          <label className="space-y-1 text-sm">
            <span className="font-medium">Senha PDV</span>
            <Input
              type="password"
              value={form.pos_password}
              placeholder="Deixe vazio para manter"
              onChange={(e) =>
                setForm((c) => ({ ...c, pos_password: e.target.value }))
              }
            />
          </label>

          <PosAuthorizerToggle employeeId={employee.id} branchId={employee.branch_id} />

          <label className="space-y-1 text-sm">
            <span className="font-medium">Observações</span>
            <Input
              value={form.notes}
              onChange={(e) => setForm((c) => ({ ...c, notes: e.target.value }))}
            />
          </label>

          {form.branch_id !== employee.branch_id ||
          form.sector_id !== (employee.sector_id ?? "") ? (
            <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
              Verifique escalas futuras deste colaborador depois de alterar filial ou setor.
            </div>
          ) : null}

          {formError || updateEmployee.error ? (
            <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
              {formError ?? updateEmployee.error?.message}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="submit" disabled={updateEmployee.isPending}>
              {updateEmployee.isPending ? "Salvando..." : "Salvar alterações"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type EmployeeAction = "history" | "edit" | "toggle" | "delete" | null

function EmployeeActionsMenu({
  employee,
  branches,
  attendanceEvents,
}: {
  employee: EmployeeWithRelations
  branches: Branch[]
  attendanceEvents: ReturnType<typeof useAttendanceEvents>
}) {
  const [dialog, setDialog] = useState<EmployeeAction>(null)
  const updateEmployee = useUpdateEmployee()
  const deleteEmployees = useDeleteEmployees()

  const employeeEvents = useMemo(
    () =>
      (attendanceEvents.data ?? [])
        .filter((e) => e.employee_id === employee.id)
        .slice(0, 50),
    [attendanceEvents.data, employee.id]
  )

  async function handleToggleActive() {
    await updateEmployee.mutateAsync({
      employeeId: employee.id,
      values: { active: !employee.active },
    })
    setDialog(null)
  }

  async function handleDelete() {
    try {
      await deleteEmployees.mutateAsync([employee.id])
      setDialog(null)
    } catch {
      // erro exibido no diálogo e em toast
    }
  }

  return (
    <>
      {/* modal={false}: o menu abre diálogos; em modo modal o Radix deixa
          pointer-events:none no body e os botões do diálogo não respondem. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setDialog("history")}>
            <History className="mr-2 size-4" />
            Histórico
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("edit")}>
            <Pencil className="mr-2 size-4" />
            Editar
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setDialog("toggle")}>
            {employee.active
              ? <UserRoundX className="mr-2 size-4 text-amber-600 dark:text-amber-300" />
              : <UserRoundCheck className="mr-2 size-4 text-emerald-600 dark:text-emerald-300" />}
            {employee.active ? "Desativar" : "Ativar"}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-red-600 dark:text-red-300 focus:text-red-600"
            onClick={() => setDialog("delete")}
          >
            <Trash2 className="mr-2 size-4" />
            Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Histórico */}
      <Dialog open={dialog === "history"} onOpenChange={(o) => { if (!o) setDialog(null) }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Histórico — {employee.name}</DialogTitle>
          </DialogHeader>
          {attendanceEvents.isLoading ? (
            <div className="py-4 text-center text-sm text-muted-foreground">Carregando...</div>
          ) : employeeEvents.length === 0 ? (
            <div className="py-4 text-center text-sm text-muted-foreground">
              Nenhum evento registrado para este colaborador.
            </div>
          ) : (
            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {employeeEvents.map((e) => (
                <div
                  key={e.id}
                  className="flex items-start justify-between gap-3 rounded-lg border bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-sm"
                >
                  <div>
                    <div className="font-medium">
                      {eventLabel[e.event_type as keyof typeof eventLabel] ?? e.event_type}
                    </div>
                    {e.notes ? (
                      <div className="text-xs text-muted-foreground">{e.notes}</div>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-xs text-muted-foreground">
                    {formatDateTimeBR(e.event_time)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Editar */}
      {dialog === "edit" && (
        <EmployeeEditInlineDialog
          employee={employee}
          branches={branches}
          open
          onClose={() => setDialog(null)}
        />
      )}

      {/* Desativar / Ativar */}
      <Dialog open={dialog === "toggle"} onOpenChange={(o) => { if (!o) setDialog(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {employee.active ? "Desativar" : "Ativar"} colaborador — {employee.name}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {employee.active
              ? "O colaborador não aparecerá em novas escalas, mas pode ser reativado."
              : "O colaborador voltará a aparecer em escalas."}
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialog(null)}>Cancelar</Button>
            <Button
              variant={employee.active ? "destructive" : "default"}
              disabled={updateEmployee.isPending}
              onClick={() => void handleToggleActive()}
            >
              {updateEmployee.isPending
                ? "Processando..."
                : employee.active ? "Desativar" : "Ativar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Excluir */}
      <Dialog open={dialog === "delete"} onOpenChange={(o) => { if (!o) setDialog(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir colaborador — {employee.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              O colaborador e todos os seus dados serão removidos permanentemente.
            </p>
            <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
              Esta ação não pode ser desfeita. Tem certeza?
            </div>
            {deleteEmployees.error && (
              <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
                {deleteEmployees.error.message}
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialog(null)}>Cancelar</Button>
            <Button
              variant="destructive"
              disabled={deleteEmployees.isPending}
              onClick={() => void handleDelete()}
            >
              {deleteEmployees.isPending ? "Excluindo..." : "Excluir colaborador"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}


export function EmployeesPage() {
  const selectedBranchId = useAppStore((state) => state.selectedBranchId)
  const { data: branches = [] } = useBranches()
  const allSectors = useSectors(null)
  const activeBranches = useMemo(
    () => branches.filter((branch) => branch.active),
    [branches]
  )
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<EmployeeFormState>({
    ...initialForm,
    branch_id: selectedBranchId ?? "",
  })
  const [formError, setFormError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [sectorFilter, setSectorFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState<"" | "active" | "inactive">("active")
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [pageIndex, setPageIndex] = useState(0)

  const employees = useEmployees()
  const operationalStatuses = useOperationalStatuses()
  const attendanceEventsQuery = useAttendanceEvents()
  const formSectors = useSectors(form.branch_id || selectedBranchId)
  const onlyBranchId = activeBranches.length === 1 ? activeBranches[0].id : ""

  // Com uma única filial ativa não há o que escolher: já vem selecionada.
  useEffect(() => {
    if (onlyBranchId && !form.branch_id) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm((current) => (current.branch_id ? current : { ...current, branch_id: onlyBranchId }))
    }
  }, [onlyBranchId, form.branch_id])
  const createEmployee = useCreateEmployee()
  const deleteEmployeesBulk = useDeleteEmployees()

  const statusMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const s of operationalStatuses.data ?? []) {
      map.set(s.employee_id, s.current_status)
    }
    return map
  }, [operationalStatuses.data])

  const sectorOptions = useMemo(() => {
    const names = new Set(
      (employees.data ?? []).map((e) => e.sectors?.name).filter(Boolean) as string[]
    )
    return Array.from(names).sort()
  }, [employees.data])

  const activeCount = useMemo(
    () => (employees.data ?? []).filter((e) => e.active).length,
    [employees.data]
  )
  const inactiveCount = useMemo(
    () => (employees.data ?? []).filter((e) => !e.active).length,
    [employees.data]
  )
  const withoutSectorCount = useMemo(
    () => (employees.data ?? []).filter((e) => e.active && !e.sector_id).length,
    [employees.data]
  )
  const withOperationalStatusCount = useMemo(
    () => (employees.data ?? []).filter((e) => statusMap.has(e.id)).length,
    [employees.data, statusMap]
  )

  const filteredEmployees = useMemo(() => {
    let list = employees.data ?? []
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      list = list.filter((e) =>
        [
          e.name,
          e.role,
          e.branches?.name,
          e.sectors?.name,
          e.document,
          e.phone,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q)
      )
    }
    if (sectorFilter) list = list.filter((e) => e.sectors?.name === sectorFilter)
    if (statusFilter === "active") list = list.filter((e) => e.active)
    if (statusFilter === "inactive") list = list.filter((e) => !e.active)
    return list
  }, [employees.data, search, sectorFilter, statusFilter])

  const pageCount = Math.ceil(filteredEmployees.length / PAGE_SIZE)
  const pagedEmployees = useMemo(
    () => filteredEmployees.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE),
    [filteredEmployees, pageIndex]
  )

  const filteredEmployeeIds = useMemo(
    () => filteredEmployees.map((employee) => employee.id),
    [filteredEmployees]
  )

  const selectedCount = selectedIds.size
  const selectedFilteredCount = useMemo(
    () => filteredEmployeeIds.filter((id) => selectedIds.has(id)).length,
    [filteredEmployeeIds, selectedIds]
  )
  const allFilteredSelected =
    filteredEmployeeIds.length > 0 &&
    selectedFilteredCount === filteredEmployeeIds.length

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPageIndex(0)
  }, [search, sectorFilter, statusFilter])

  useEffect(() => {
    const currentEmployeeIds = new Set((employees.data ?? []).map((employee) => employee.id))

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedIds((current) => {
      let changed = false
      const next = new Set<string>()

      for (const id of current) {
        if (currentEmployeeIds.has(id)) {
          next.add(id)
        } else {
          changed = true
        }
      }

      return changed ? next : current
    })
  }, [employees.data])

  function setFilteredSelection(checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current)

      for (const id of filteredEmployeeIds) {
        if (checked) next.add(id)
        else next.delete(id)
      }

      return next
    })
  }

  function toggleEmployeeSelection(employeeId: string, checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current)

      if (checked) next.add(employeeId)
      else next.delete(employeeId)

      return next
    })
  }

  async function handleBulkDelete() {
    try {
      await deleteEmployeesBulk.mutateAsync(Array.from(selectedIds))
      setSelectedIds(new Set())
      setBulkDeleteOpen(false)
    } catch {
      // erro exibido em toast
    }
  }

  function handleExport() {
    const headers = [
      { key: "name", label: "Nome" },
      { key: "branch", label: "Filial" },
      { key: "sector", label: "Setor" },
      { key: "role", label: "Cargo" },
      { key: "status", label: "Status" },
      { key: "op_status", label: "Status Operacional" },
      { key: "document", label: "Documento" },
      { key: "phone", label: "Telefone" },
    ]
    const rows = filteredEmployees.map((e) => {
      const opStatus = statusMap.get(e.id)
      return {
        name: e.name,
        branch: e.branches?.name ?? "",
        sector: e.sectors?.name ?? "",
        role: e.role ?? "",
        status: e.active ? "Ativo" : "Inativo",
        op_status: opStatus ? (statusMeta[opStatus as keyof typeof statusMeta]?.label ?? opStatus) : "",
        document: e.document ?? "",
        phone: e.phone ?? "",
      }
    })
    downloadCsv(buildCsv(rows, headers), "colaboradores.csv")
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    if (!form.branch_id) { setFormError("Selecione uma filial."); return }
    if (!form.name.trim()) { setFormError("Informe o nome do colaborador."); return }

    await createEmployee.mutateAsync({
      branch_id: form.branch_id,
      sector_id: form.sector_id || null,
      name: form.name.trim(),
      role: form.role.trim() || null,
      phone: form.phone.trim() || null,
      document: form.document.trim() || null,
      pos_password: form.pos_password.trim() || null,
      notes: form.notes.trim() || null,
    })

    setForm({ ...initialForm, branch_id: selectedBranchId ?? "" })
    setOpen(false)
  }

  const employeeLimit = usePlanLimit("employees")

  return (
    <>
      <PageHeader
        large
        title="Colaboradores"
        description={`${activeCount} ativos na operação`}
        action={
          <div className="flex flex-wrap gap-2">
            <EmployeesImportDialog
              branches={branches}
              sectors={allSectors.data ?? []}
              selectedBranchId={selectedBranchId}
            />
            <PlanLimitBadge kind="employees" />
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button disabled={employeeLimit.reached}>
                  <Plus className="size-4" />
                  Novo colaborador
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
              <DialogHeader>
                <DialogTitle>Cadastrar colaborador</DialogTitle>
              </DialogHeader>
              <form className="space-y-4" onSubmit={handleSubmit}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Nome</span>
                    <Input
                      value={form.name}
                      onChange={(e) => setForm((c) => ({ ...c, name: e.target.value }))}
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Cargo</span>
                    <Input
                      value={form.role}
                      onChange={(e) => setForm((c) => ({ ...c, role: e.target.value }))}
                    />
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Filial</span>
                    <Select
                      value={form.branch_id}
                      onValueChange={(value) => setForm((c) => (c.branch_id === value ? c : { ...c, branch_id: value, sector_id: "" }))}
                      placeholder="Selecione"
                      options={[
                        { value: "", label: "Selecione" },
                        ...activeBranches.map((b) => ({ value: b.id, label: b.name })),
                      ]}
                    />
                  </label>
                  <SectorField
                    branchId={form.branch_id}
                    sectors={formSectors.data ?? []}
                    value={form.sector_id}
                    onChange={(sectorId) => setForm((c) => ({ ...c, sector_id: sectorId }))}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Telefone</span>
                    <Input
                      value={form.phone}
                      placeholder="(11) 99999-9999"
                      onChange={(e) =>
                        setForm((c) => ({ ...c, phone: formatPhone(e.target.value) }))
                      }
                    />
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="font-medium">Documento (CPF)</span>
                    <Input
                      value={form.document}
                      placeholder="000.000.000-00"
                      onChange={(e) =>
                        setForm((c) => ({ ...c, document: e.target.value }))
                      }
                    />
                  </label>
                </div>

                <label className="space-y-1 text-sm">
                  <span className="font-medium">Senha PDV</span>
                  <Input
                    type="password"
                    value={form.pos_password}
                    placeholder="Opcional, mínimo 4 caracteres"
                    onChange={(e) =>
                      setForm((c) => ({ ...c, pos_password: e.target.value }))
                    }
                  />
                </label>

                <label className="space-y-1 text-sm">
                  <span className="font-medium">Observações</span>
                  <Input
                    value={form.notes}
                    onChange={(e) => setForm((c) => ({ ...c, notes: e.target.value }))}
                  />
                </label>

                {formError || createEmployee.error ? (
                  <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
                    {formError ?? createEmployee.error?.message}
                  </div>
                ) : null}

                <DialogFooter>
                  <Button type="submit" disabled={createEmployee.isPending}>
                    {createEmployee.isPending ? "Salvando..." : "Salvar"}
                  </Button>
                </DialogFooter>
              </form>
              </DialogContent>
            </Dialog>
          </div>
        }
      />

      <div className="space-y-4 p-6">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {[
            { title: "Ativos", value: activeCount, icon: <UserRoundCheck className="text-emerald-600 dark:text-emerald-300" />, tone: "" },
            { title: "Com status operacional", value: withOperationalStatusCount, icon: <History className="text-sky-600 dark:text-sky-300" />, tone: "" },
            {
              title: "Sem setor",
              value: withoutSectorCount,
              icon: <UserRoundX className="text-amber-600 dark:text-amber-300" />,
              tone: withoutSectorCount > 0 ? "border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10" : "",
            },
            { title: "Inativos", value: inactiveCount, icon: <UserRoundX className="text-zinc-500" />, tone: "" },
          ].map((metric) => (
            <div
              key={metric.title}
              className={`flex items-center gap-2 rounded-lg border bg-white dark:bg-[color:var(--bg-surface)] px-2.5 py-1.5 shadow-sm ${metric.tone}`}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 [&_svg]:size-3.5">
                {metric.icon}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[10px] font-medium leading-tight text-muted-foreground">
                  {metric.title}
                </div>
                <div className="text-base font-semibold leading-tight">{metric.value}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Buscar por nome, cargo ou filial..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {sectorOptions.length > 0 ? (
            <Select
              aria-label="Filtrar por setor"
              className="w-44"
              value={sectorFilter}
              onValueChange={setSectorFilter}
              options={[
                { value: "", label: "Todos os setores" },
                ...sectorOptions.map((sector) => ({ value: sector, label: sector })),
              ]}
            />
          ) : null}
          <Select
            aria-label="Filtrar por status"
            className="w-44"
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value as "" | "active" | "inactive")}
            options={[
              { value: "", label: "Todos os status" },
              { value: "active", label: "Ativos" },
              { value: "inactive", label: "Inativos" },
            ]}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => setFilteredSelection(!allFilteredSelected)}
            disabled={filteredEmployees.length === 0}
          >
            {allFilteredSelected ? "Limpar seleção" : "Selecionar todos"}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={filteredEmployees.length === 0}
          >
            <Download className="mr-1.5 size-4" />
            Exportar CSV
          </Button>
        </div>

        {selectedCount > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-sm">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {selectedCount} colaborador(es) selecionado(s)
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedIds(new Set())}
              >
                Limpar seleção
              </Button>
              <Dialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
                <DialogTrigger asChild>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={deleteEmployeesBulk.isPending}
                  >
                    <Trash2 className="size-4" />
                    {allFilteredSelected && selectedCount === filteredEmployees.length
                      ? "Excluir todos"
                      : "Excluir selecionados"}
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Excluir colaboradores</DialogTitle>
                  </DialogHeader>
                  <p className="text-sm text-muted-foreground">
                    Deseja excluir permanentemente {selectedCount} colaborador(es)?
                    Esta ação não pode ser desfeita.
                  </p>
                  <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={() => setBulkDeleteOpen(false)}>
                      Cancelar
                    </Button>
                    <Button
                      variant="destructive"
                      disabled={deleteEmployeesBulk.isPending}
                      onClick={() => void handleBulkDelete()}
                    >
                      {deleteEmployeesBulk.isPending ? "Excluindo..." : "Confirmar"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        ) : null}

        {employees.isLoading ? (
          <StateBlock type="loading" title="Carregando colaboradores" />
        ) : employees.isError ? (
          <StateBlock
            type="error"
            title="Erro ao carregar colaboradores"
            description={employees.error.message}
          />
        ) : filteredEmployees.length === 0 ? (
          <StateBlock
            title={
              (employees.data ?? []).length === 0
                ? "Nenhum colaborador cadastrado"
                : "Nenhum resultado encontrado"
            }
            description={
              (employees.data ?? []).length === 0
                ? "Crie os primeiros registros para alimentar escalas e operação."
                : "Ajuste os filtros de busca."
            }
          />
        ) : (
          <>
          <div className="grid gap-3 sm:grid-cols-2">
            {pagedEmployees.map((employee) => {
              const initials = employee.name
                .trim()
                .split(" ")
                .filter(Boolean)
                .reduce<string>(
                  (acc, w, i, arr) =>
                    i === 0 || i === arr.length - 1 ? acc + (w[0] ?? "") : acc,
                  ""
                )
                .toUpperCase()
                .slice(0, 2)

              const opStatus = statusMap.get(employee.id) as
                | Parameters<typeof StatusBadge>[0]["status"]
                | undefined

              const subtitle = [employee.role, employee.sectors?.name]
                .filter(Boolean)
                .join(" · ")

              return (
                <div
                  key={employee.id}
                  className="group flex items-center gap-4 rounded-lg border bg-white dark:bg-[color:var(--bg-surface)] p-4 shadow-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 rounded border-slate-300 accent-slate-950 dark:border-slate-700"
                    aria-label={`Selecionar ${employee.name}`}
                    checked={selectedIds.has(employee.id)}
                    onChange={(e) => toggleEmployeeSelection(employee.id, e.target.checked)}
                  />

                  <div
                    className={`flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                      employee.active
                        ? "bg-indigo-100 text-indigo-700"
                        : "bg-zinc-100 text-zinc-500"
                    }`}
                  >
                    {initials}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-indigo-600">
                      {employee.name}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {subtitle || employee.branches?.name || "—"}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <EmployeeStatusBadge active={employee.active} />
                      {opStatus ? (
                        <StatusBadge status={opStatus} />
                      ) : null}
                    </div>
                  </div>

                  <div className="shrink-0">
                    <EmployeeActionsMenu
                      employee={employee}
                      branches={branches}
                      attendanceEvents={attendanceEventsQuery}
                    />
                  </div>
                </div>
              )
            })}
          </div>

          {pageCount > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm text-slate-600 dark:text-slate-300">
              <span>
                {pageIndex * PAGE_SIZE + 1}–{Math.min((pageIndex + 1) * PAGE_SIZE, filteredEmployees.length)} de {filteredEmployees.length} colaboradores
              </span>
              <div className="flex items-center gap-1">
                <button
                  className="rounded-md border bg-white dark:bg-[color:var(--bg-surface)] px-3 py-1.5 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                  onClick={() => setPageIndex((p) => p - 1)}
                  disabled={pageIndex === 0}
                >
                  Anterior
                </button>
                {Array.from({ length: pageCount }, (_, i) => {
                  const show =
                    pageCount <= 7 ||
                    i === 0 ||
                    i === pageCount - 1 ||
                    Math.abs(i - pageIndex) <= 1
                  const showEllipsisBefore = i === pageIndex - 2 && pageIndex - 2 > 1
                  const showEllipsisAfter = i === pageIndex + 2 && pageIndex + 2 < pageCount - 2
                  if (showEllipsisBefore || showEllipsisAfter) {
                    return (
                      <span key={i} className="px-1 text-slate-400">…</span>
                    )
                  }
                  if (!show) return null
                  return (
                    <button
                      key={i}
                      className={`min-w-[32px] rounded-md border px-2 py-1.5 text-sm transition-colors ${
                        i === pageIndex
                          ? "border-indigo-600 bg-indigo-600 font-semibold text-white"
                          : "bg-white dark:bg-[color:var(--bg-surface)] hover:bg-slate-50 dark:hover:bg-slate-800"
                      }`}
                      onClick={() => setPageIndex(i)}
                    >
                      {i + 1}
                    </button>
                  )
                })}
                <button
                  className="rounded-md border bg-white dark:bg-[color:var(--bg-surface)] px-3 py-1.5 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                  onClick={() => setPageIndex((p) => p + 1)}
                  disabled={pageIndex === pageCount - 1}
                >
                  Próximo
                </button>
              </div>
            </div>
          ) : null}
          </>
        )}
      </div>
    </>
  )
}
